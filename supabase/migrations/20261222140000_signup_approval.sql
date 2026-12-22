-- Signup approval: self-registered accounts wait in the Users list until an
-- admin (super admin, admin, or the centre admin of the centre they picked)
-- approves them. Only then do they get the student role, appear in the
-- Students list, and get their free class courses.
--
-- Source of truth: profiles.approval_status ('pending' | 'approved' | 'rejected').
--   * Existing accounts are backfilled to 'approved' (column default), so nobody
--     already on the platform is affected.
--   * handle_new_user() now creates self-signups as 'pending' with NO role and
--     NO auto-enrollment.
--   * Granting ANY role (user_roles INSERT) approves a non-approved profile.
--     Every admin creation path (bulk-import, cbt-bulk-setup, school onboarding,
--     center-create-student, manage-admin, centre staff) already inserts a role
--     right after creating the user, so admin-created accounts stay approved
--     with no edge-function changes, and the Users page "change role" button
--     works as an approve button too.
--   * Students can update their own profile row, so a guard trigger stops anyone
--     but admins / the student's centre staff / the service role from changing
--     approval fields (no self-approval through the API).

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS approval_status text NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS approval_decided_by uuid,
  ADD COLUMN IF NOT EXISTS approval_decided_at timestamptz;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_approval_status_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_approval_status_check
  CHECK (approval_status IN ('pending', 'approved', 'rejected'));

-- Small partial index: the approval queue is tiny next to the approved set.
CREATE INDEX IF NOT EXISTS profiles_approval_queue_idx
  ON public.profiles (approval_status, created_at DESC)
  WHERE approval_status <> 'approved';

-- ---------------------------------------------------------------------------
-- 2. Who may decide on a signup
-- ---------------------------------------------------------------------------
-- Admin / super admin: anyone. Centre staff: only signups that picked their
-- centre, and only with 'students' edit permission at that centre (a centre
-- admin without a custom sub-role has it; e.g. a view-only Frontdesk does not).
CREATE OR REPLACE FUNCTION public.can_decide_signup(_caller uuid, _student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _caller IS NOT NULL AND (
    public.is_admin_or_super(_caller)
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = _student_id
        AND p.centre_id IS NOT NULL
        AND public.has_permission(_caller, 'students', 'edit', p.centre_id)
    )
  );
$$;

REVOKE ALL ON FUNCTION public.can_decide_signup(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_decide_signup(uuid, uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Guard: no self-approval
-- ---------------------------------------------------------------------------
-- auth.uid() is NULL for the service role and for the auth signup trigger, which
-- are trusted. Any signed-in caller must be an admin or the student's centre staff.
CREATE OR REPLACE FUNCTION public.guard_profile_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  -- Fast path for ordinary profile edits: approval fields untouched.
  IF TG_OP = 'UPDATE'
     AND NEW.approval_status IS NOT DISTINCT FROM OLD.approval_status
     AND NEW.approval_decided_by IS NOT DISTINCT FROM OLD.approval_decided_by
     AND NEW.approval_decided_at IS NOT DISTINCT FROM OLD.approval_decided_at THEN
    RETURN NEW;
  END IF;

  IF v_caller IS NULL OR public.can_decide_signup(v_caller, NEW.user_id) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- A user creating their own profile row always starts in the queue.
    NEW.approval_status := 'pending';
    NEW.approval_decided_by := NULL;
    NEW.approval_decided_at := NULL;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Not allowed to change account approval' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_guard_approval ON public.profiles;
CREATE TRIGGER trg_profiles_guard_approval
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_approval();

-- ---------------------------------------------------------------------------
-- 4. Free class courses (moved out of signup; runs at approval time)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enroll_free_class_courses(_user_ids uuid[])
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.enrollments (user_id, course_id, expires_at)
  SELECT p.user_id, c.id, c.end_date::timestamptz
  FROM public.profiles p
  JOIN public.courses c
    ON lower(trim(c.education_level)) = lower(trim(p.class_level))
  WHERE p.user_id = ANY(_user_ids)
    AND NULLIF(trim(p.class_level), '') IS NOT NULL
    AND c.is_published = true
    AND c.is_private = false
    AND c.price = 0
  ON CONFLICT (user_id, course_id) DO NOTHING;
$$;

-- Internal helper only: callable from the definer functions below, not by clients.
REVOKE ALL ON FUNCTION public.enroll_free_class_courses(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enroll_free_class_courses(uuid[]) TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Granting a role approves the account
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approve_on_role_grant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
     SET approval_status = 'approved',
         approval_decided_by = auth.uid(),
         approval_decided_at = now()
   WHERE user_id = NEW.user_id
     AND approval_status <> 'approved';

  IF FOUND AND NEW.role = 'student'::app_role THEN
    PERFORM public.enroll_free_class_courses(ARRAY[NEW.user_id]);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_roles_approve_profile ON public.user_roles;
CREATE TRIGGER trg_user_roles_approve_profile
  AFTER INSERT ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.approve_on_role_grant();

-- ---------------------------------------------------------------------------
-- 6. Approve / reject RPC (Users page + centre admin's Students page)
-- ---------------------------------------------------------------------------
-- Approve: pending or rejected -> approved, grants 'student' if the account has
-- no role yet, enrolls free class courses.
-- Reject: pending -> rejected (account kept; can be approved later).
-- Raises 'forbidden' if any requested account is outside the caller's reach.
-- Returns how many accounts changed.
CREATE OR REPLACE FUNCTION public.set_signup_approval(_user_ids uuid[], _approve boolean)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_ids uuid[];
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(cardinality(_user_ids), 0) = 0 THEN
    RETURN 0;
  END IF;
  IF cardinality(_user_ids) > 1000 THEN
    RAISE EXCEPTION 'too_many_users' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM unnest(_user_ids) AS t(id)
    WHERE NOT public.can_decide_signup(v_caller, t.id)
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF _approve THEN
    WITH changed AS (
      UPDATE public.profiles
         SET approval_status = 'approved',
             approval_decided_by = v_caller,
             approval_decided_at = now()
       WHERE user_id = ANY(_user_ids)
         AND approval_status <> 'approved'
      RETURNING user_id
    )
    SELECT array_agg(user_id) INTO v_ids FROM changed;

    IF v_ids IS NULL THEN
      RETURN 0;
    END IF;

    -- Only role-less accounts become students; never demote/alter staff.
    INSERT INTO public.user_roles (user_id, role)
    SELECT t.id, 'student'::app_role
    FROM unnest(v_ids) AS t(id)
    WHERE NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = t.id)
    ON CONFLICT (user_id, role) DO NOTHING;

    PERFORM public.enroll_free_class_courses(v_ids);
  ELSE
    WITH changed AS (
      UPDATE public.profiles
         SET approval_status = 'rejected',
             approval_decided_by = v_caller,
             approval_decided_at = now()
       WHERE user_id = ANY(_user_ids)
         AND approval_status = 'pending'
      RETURNING user_id
    )
    SELECT array_agg(user_id) INTO v_ids FROM changed;
  END IF;

  RETURN COALESCE(cardinality(v_ids), 0);
END;
$$;

REVOKE ALL ON FUNCTION public.set_signup_approval(uuid[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_signup_approval(uuid[], boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Signup trigger: queue self-signups instead of making them students
-- ---------------------------------------------------------------------------
-- Same as 20261210100000 except: approval_status = 'pending', and the student
-- role + free-course enrollment are no longer granted here (see sections 5/6).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_centre_id uuid := NULL;
  v_is_offline boolean := false;
  v_class_level text := NULLIF(trim(NEW.raw_user_meta_data ->> 'class_level'), '');
BEGIN
  BEGIN
    v_centre_id := NULLIF(
      COALESCE(NEW.raw_user_meta_data ->> 'centre_id', NEW.raw_user_meta_data ->> 'center_id'),
      ''
    )::uuid;
  EXCEPTION WHEN OTHERS THEN
    v_centre_id := NULL;
  END;
  v_is_offline := COALESCE((NEW.raw_user_meta_data ->> 'is_bansal_offline_student')::boolean, false);

  INSERT INTO public.profiles (
    user_id, full_name, phone, phone_e164, phone_verified, avatar_url,
    target_exam, class_level, city, country, centre_id, is_bansal_offline_student,
    approval_status
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', ''),
    NEW.raw_user_meta_data ->> 'phone',
    CASE WHEN NEW.raw_user_meta_data ->> 'phone' ~ '^\\+91[6-9][0-9]{9}$' THEN NEW.raw_user_meta_data ->> 'phone' END,
    false,
    NEW.raw_user_meta_data ->> 'avatar_url',
    NEW.raw_user_meta_data ->> 'target_exam', v_class_level,
    NEW.raw_user_meta_data ->> 'city', NEW.raw_user_meta_data ->> 'country',
    v_centre_id, v_is_offline,
    'pending'
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;
