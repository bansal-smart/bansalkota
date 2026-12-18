-- Roll-number audit. READ-ONLY: run in the Supabase SQL editor.
-- Use before/after migration 20261218120000_roll_number_namespace.sql.

-- 1. Which unique indexes exist?
select indexname, indexdef from pg_indexes
where tablename = 'profiles' and indexname like 'profiles_roll_number%';

-- 2. Same roll once whitespace/case are ignored (blocks the canonical unique index).
select public.normalize_roll_number(p.roll_number) as canonical_roll,
       count(*) as students,
       array_agg(p.user_id) as user_ids,
       array_agg(p.centre_id) as centre_ids,
       array_agg(p.roll_number) as raw_rolls
from public.profiles p
where p.roll_number is not null
group by 1 having count(*) > 1;

-- 3. Rolls stored with whitespace or lower-case (legacy, still counted as the same roll).
select user_id, centre_id, roll_number
from public.profiles
where roll_number is not null
  and roll_number <> public.normalize_roll_number(roll_number);

-- 4. Student whose 8-digit roll lies in ANOTHER centre's reserved range.
select p.user_id, p.roll_number, p.centre_id as student_centre, c.id as range_owner_centre
from public.profiles p
join public.centres c on c.roll_prefix = substr(p.roll_number, 1, 3)
where p.roll_number ~ '^[0-9]{8}$' and p.centre_id is distinct from c.id;

-- 5. Franchise centres still missing a roll_prefix (they fall back to the legacy format).
select id, city, area, city_code, centre_code from public.centres
where not is_hq and roll_prefix is null;

-- 6. After resolving #2, create the canonical unique index:
-- create unique index if not exists profiles_roll_number_canonical_unique
--   on public.profiles (public.normalize_roll_number(roll_number)) where roll_number is not null;
