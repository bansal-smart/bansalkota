-- Re-attach the signup trigger on auth.users.
--
-- Migration 20260508105526 created `on_auth_user_created`, but it is missing in
-- production (removed outside the migration history), so self-signups got NO
-- profile and NO role: they never reached the approval queue added in
-- 20261222140000 and were invisible in the Users list.
--
-- All admin account-creation paths are compatible with a trigger-created
-- profile: bulk-import looks the profile up and updates it; cbt-bulk-setup,
-- center-create-student and manage-center-admin upsert on user_id;
-- manage-admin updates; admin-bulk-cbt-passwords re-creates auth users for
-- existing profiles (ON CONFLICT DO NOTHING keeps them). Each of those grants a
-- role, which approves the account (trg_user_roles_approve_profile).
--
-- Because a failing AFTER INSERT trigger would abort EVERY account creation
-- (signup, Google, admin tools), handle_new_user never raises: if the full
-- profile insert fails it logs a WARNING and falls back to a minimal pending
-- profile.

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
  v_full_name text := COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', '');
BEGIN
  BEGIN
    v_centre_id := NULLIF(
      COALESCE(NEW.raw_user_meta_data ->> 'centre_id', NEW.raw_user_meta_data ->> 'center_id'),
      ''
    )::uuid;
  EXCEPTION WHEN OTHERS THEN
    v_centre_id := NULL;
  END;
  BEGIN
    v_is_offline := COALESCE((NEW.raw_user_meta_data ->> 'is_bansal_offline_student')::boolean, false);
  EXCEPTION WHEN OTHERS THEN
    v_is_offline := false;
  END;

  BEGIN
    INSERT INTO public.profiles (
      user_id, full_name, phone, phone_e164, phone_verified, avatar_url,
      target_exam, class_level, city, country, centre_id, is_bansal_offline_student,
      approval_status
    )
    VALUES (
      NEW.id,
      v_full_name,
      NEW.raw_user_meta_data ->> 'phone',
      CASE WHEN NEW.raw_user_meta_data ->> 'phone' ~ '^\+91[6-9][0-9]{9}$' THEN NEW.raw_user_meta_data ->> 'phone' END,
      false,
      NEW.raw_user_meta_data ->> 'avatar_url',
      NEW.raw_user_meta_data ->> 'target_exam', v_class_level,
      NEW.raw_user_meta_data ->> 'city', NEW.raw_user_meta_data ->> 'country',
      v_centre_id, v_is_offline,
      'pending'
    )
    ON CONFLICT (user_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'handle_new_user: full profile insert failed for %: % (%)', NEW.id, SQLERRM, SQLSTATE;
    BEGIN
      INSERT INTO public.profiles (user_id, full_name, approval_status)
      VALUES (NEW.id, v_full_name, 'pending')
      ON CONFLICT (user_id) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'handle_new_user: minimal profile insert failed for %: % (%)', NEW.id, SQLERRM, SQLSTATE;
    END;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
