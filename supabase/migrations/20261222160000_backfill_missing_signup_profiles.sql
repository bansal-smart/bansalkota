-- Backfill profiles for self-signups created while the signup trigger was
-- missing in production (see 20261222150000). Those accounts (224 when this was
-- written, all from the signup form, none with a role, none centre staff) have
-- been using the app as students, so they are grandfathered: profile marked
-- 'approved' and given the 'student' role. Only accounts created from now on
-- go through the approval queue.
--
-- Profile fields are mapped from signup metadata the same way handle_new_user
-- does. centre_id is only kept when it is a valid uuid of an existing centre,
-- so one bad value cannot abort the backfill. created_at copies the auth
-- account's, so the Users list sorts them by real signup date.
-- No free-course enrollment is added: this keeps their current access as is.

WITH created AS (
  INSERT INTO public.profiles (
    user_id, full_name, phone, phone_e164, phone_verified, avatar_url,
    target_exam, class_level, city, country, centre_id, is_bansal_offline_student,
    approval_status, created_at
  )
  SELECT
    u.id,
    COALESCE(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', ''),
    u.raw_user_meta_data ->> 'phone',
    CASE WHEN u.raw_user_meta_data ->> 'phone' ~ '^\+91[6-9][0-9]{9}$' THEN u.raw_user_meta_data ->> 'phone' END,
    false,
    u.raw_user_meta_data ->> 'avatar_url',
    u.raw_user_meta_data ->> 'target_exam',
    NULLIF(trim(u.raw_user_meta_data ->> 'class_level'), ''),
    u.raw_user_meta_data ->> 'city',
    u.raw_user_meta_data ->> 'country',
    c.id,
    COALESCE(u.raw_user_meta_data ->> 'is_bansal_offline_student', '') = 'true',
    'approved',
    u.created_at
  FROM auth.users u
  CROSS JOIN LATERAL (
    SELECT COALESCE(u.raw_user_meta_data ->> 'centre_id', u.raw_user_meta_data ->> 'center_id') AS raw_centre
  ) m
  LEFT JOIN public.centres c
    ON c.id = CASE
      WHEN m.raw_centre ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        THEN m.raw_centre::uuid
    END
  WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = u.id)
  ON CONFLICT (user_id) DO NOTHING
  RETURNING user_id
)
INSERT INTO public.user_roles (user_id, role)
SELECT cr.user_id, 'student'::app_role
FROM created cr
WHERE NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = cr.user_id)
ON CONFLICT (user_id, role) DO NOTHING;
