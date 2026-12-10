-- "Enrolled students only" courses.
--
-- Problem: unpublishing a course (is_published = false) hid it from enrolled
-- students too, because the only public read rule on courses was
-- `USING (is_published = TRUE)`. Admins need a third state: published (so
-- enrolled students keep full access) but NOT listed/purchasable on the website.
--
--   is_published = true,  is_private = false -> public (catalog, store, sales page)
--   is_published = true,  is_private = true  -> enrolled students only
--   is_published = false                     -> draft, hidden from everyone but staff
--
-- is_published keeps its meaning, so every other policy that checks
-- `courses.is_published` (chapters, lessons, pdfs, resources...) is unchanged
-- and inherits this rule through its subquery on courses.

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS is_private boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_courses_public_listing
  ON public.courses (sort_order) WHERE is_published AND NOT is_private;

-- Read rule: private courses are visible only to staff (admin policies below
-- are separate permissive policies) and to students with live access
-- (active, non-expired enrollment).
DROP POLICY IF EXISTS "Published courses are viewable by everyone" ON public.courses;
CREATE POLICY "Published courses are viewable by everyone"
  ON public.courses FOR SELECT
  USING (
    is_published = TRUE
    AND (
      is_private = FALSE
      OR (auth.uid() IS NOT NULL AND public.has_course_access(auth.uid(), id))
    )
  );

-- Only a super admin may change the flag (centre admins can edit their own
-- courses otherwise). auth.uid() is NULL for service-role/SQL callers: allowed.
CREATE OR REPLACE FUNCTION public.guard_course_is_private()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  IF (TG_OP = 'INSERT' AND NEW.is_private)
     OR (TG_OP = 'UPDATE' AND NEW.is_private IS DISTINCT FROM OLD.is_private) THEN
    IF NOT public.has_role(auth.uid(), 'super_admin'::public.app_role) THEN
      RAISE EXCEPTION 'Only a super admin can change course visibility'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_course_is_private ON public.courses;
CREATE TRIGGER trg_guard_course_is_private
  BEFORE INSERT OR UPDATE OF is_private ON public.courses
  FOR EACH ROW EXECUTE FUNCTION public.guard_course_is_private();

-- Signup auto-enrollment into free class courses must never pull a new
-- student into an enrolled-only course. Same function as
-- 20260825110000 with one extra predicate.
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
    target_exam, class_level, city, country, centre_id, is_bansal_offline_student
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
    v_centre_id, v_is_offline
  )
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'student'::app_role)
  ON CONFLICT (user_id, role) DO NOTHING;

  IF v_class_level IS NOT NULL THEN
    INSERT INTO public.enrollments (user_id, course_id, expires_at)
    SELECT NEW.id, c.id, c.end_date::timestamptz
    FROM public.courses c
    WHERE c.is_published = true
      AND c.is_private = false
      AND c.price = 0
      AND lower(trim(c.education_level)) = lower(v_class_level)
    ON CONFLICT (user_id, course_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

-- Bulk-enroll helper for super admins: enroll existing students (by user id)
-- into a course, copying the course end date as expiry. Idempotent; re-activates
-- a previously suspended row only if it was missing, never overrides a suspension.
CREATE OR REPLACE FUNCTION public.admin_enroll_students(_course_id uuid, _user_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF NOT public.is_admin_or_super(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.enrollments (user_id, course_id, expires_at)
  SELECT p.user_id, c.id, c.end_date::timestamptz
  FROM public.courses c
  JOIN public.profiles p ON p.user_id = ANY(_user_ids)
  WHERE c.id = _course_id
  ON CONFLICT (user_id, course_id) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_enroll_students(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_enroll_students(uuid, uuid[]) TO authenticated;
