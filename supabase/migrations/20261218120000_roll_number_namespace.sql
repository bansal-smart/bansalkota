-- Roll-number namespace: one roll can never belong to two students, and a
-- franchise centre can only issue rolls from its own range.
--
-- New PAN-India format:  [Centre prefix: 3 digits][Academic year: 2 digits][Serial: 3 digits]
--   e.g. 16026001 = centre 160, academic year 2026, student 001.
--
-- Rules (enforced HERE, in the database, so no code path — super admin, centre
-- admin, bulk import, service role — can bypass them):
--   1. Rolls are canonicalised (whitespace stripped, upper-cased) before any
--      comparison, so "kolh0001", "KOLH0001 " and "KOLH0001" are the same roll.
--   2. A canonical roll is unique across ALL centres.
--   3. A franchise centre with a roll_prefix may only write rolls of the form
--      <its prefix><YY><001-999>.
--   4. Any 8-digit roll whose first 3 digits are some centre's prefix is
--      RESERVED for that centre (HQ / other centres / centre-less students
--      cannot take it).
-- Legacy rolls are untouched: rules fire only when a roll is inserted/changed.

-- ---------------------------------------------------------------------------
-- 1. Centre roll prefix + per-year counters
-- ---------------------------------------------------------------------------
ALTER TABLE public.centres
  ADD COLUMN IF NOT EXISTS roll_prefix text;

ALTER TABLE public.centres
  DROP CONSTRAINT IF EXISTS centres_roll_prefix_format_check;
ALTER TABLE public.centres
  ADD CONSTRAINT centres_roll_prefix_format_check
  CHECK (roll_prefix IS NULL OR roll_prefix ~ '^[0-9]{3}$');

CREATE UNIQUE INDEX IF NOT EXISTS centres_roll_prefix_uniq
  ON public.centres (roll_prefix) WHERE roll_prefix IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.centre_roll_counters (
  centre_id uuid NOT NULL REFERENCES public.centres(id) ON DELETE CASCADE,
  year      smallint NOT NULL CHECK (year BETWEEN 0 AND 99),
  last_seq  integer  NOT NULL DEFAULT 0,
  PRIMARY KEY (centre_id, year)
);
-- Service role only: RLS on, deliberately no policies.
ALTER TABLE public.centre_roll_counters ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 2. Canonical form + academic year helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalize_roll_number(_roll text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT NULLIF(
    upper(regexp_replace(coalesce(_roll, ''), '[[:space:]\u00a0\u200b\u200c\u200d\ufeff]', '', 'g')),
    ''
  )
$$;

-- Academic session starts in April (IST): Dec 2026 and Jan 2027 are both "26".
CREATE OR REPLACE FUNCTION public.current_academic_year_yy()
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT ((extract(year FROM d)::int - CASE WHEN extract(month FROM d) < 4 THEN 1 ELSE 0 END) % 100)
  FROM (SELECT (now() AT TIME ZONE 'Asia/Kolkata') AS d) s
$$;

-- ---------------------------------------------------------------------------
-- 3. Single source of truth for validation
-- Returns {"ok":true,"roll":<canonical|null>} or
--         {"ok":false,"code":"format|range|taken","message":"..."}.
-- SECURITY DEFINER so the uniqueness check sees every centre's students
-- regardless of the caller's RLS visibility. Messages never reveal WHO owns it.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_roll_number(
  _roll text,
  _centre_id uuid,
  _exclude_user uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v text := public.normalize_roll_number(_roll);
  c record;
  owner_id uuid;
BEGIN
  IF v IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'roll', NULL);
  END IF;

  IF length(v) > 30 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'format',
      'message', 'Roll number is too long (max 30 characters)');
  END IF;

  -- Excel mangling: 1.6026E+7, 16026001.0
  IF v ~ '^[0-9]+(\.[0-9]+)?E[+-]?[0-9]+$' OR v ~ '^[0-9]+\.[0-9]+$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'format',
      'message', 'Roll number "' || v || '" looks like a spreadsheet-converted number. Format the roll column as Text and re-enter it');
  END IF;

  IF v !~ '^[A-Z0-9][A-Z0-9._/-]*$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'format',
      'message', 'Roll number may contain only letters, digits and . _ / -');
  END IF;

  IF _centre_id IS NOT NULL THEN
    SELECT is_hq, roll_prefix INTO c FROM public.centres WHERE id = _centre_id;
    IF FOUND AND NOT c.is_hq AND c.roll_prefix IS NOT NULL THEN
      IF v !~ ('^' || c.roll_prefix || '[0-9]{5}$') THEN
        RETURN jsonb_build_object('ok', false, 'code', 'format',
          'message', 'Roll number for this centre must be ' || c.roll_prefix ||
                     ' + 2-digit year + 3-digit serial (e.g. ' || c.roll_prefix || '26001)');
      END IF;
      IF substr(v, 6, 3) = '000' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'format',
          'message', 'Serial must be between 001 and 999');
      END IF;
      IF substr(v, 4, 2)::int < 20 THEN
        RETURN jsonb_build_object('ok', false, 'code', 'format',
          'message', 'Academic year in the roll number is invalid');
      END IF;
    END IF;
  END IF;

  -- Reserved range: an 8-digit roll starting with another centre's prefix.
  IF v ~ '^[0-9]{8}$' THEN
    SELECT id INTO owner_id FROM public.centres WHERE roll_prefix = substr(v, 1, 3);
    IF owner_id IS NOT NULL AND owner_id IS DISTINCT FROM _centre_id THEN
      RETURN jsonb_build_object('ok', false, 'code', 'range',
        'message', 'Roll number ' || v || ' belongs to another centre''s reserved range');
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE public.normalize_roll_number(p.roll_number) = v
      AND (_exclude_user IS NULL OR p.user_id <> _exclude_user)
  ) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'taken',
      'message', 'Roll number ' || v || ' is already assigned to another student');
  END IF;

  RETURN jsonb_build_object('ok', true, 'roll', v);
END $$;

REVOKE ALL ON FUNCTION public.validate_roll_number(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_roll_number(text, uuid, uuid) TO service_role;

-- Read-only check for the UI (live "is this roll free?"). Staff/admins only so
-- it can't be used by students to probe which rolls exist.
CREATE OR REPLACE FUNCTION public.check_roll_number(
  _roll text,
  _centre_id uuid DEFAULT NULL,
  _exclude_user uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT (
       public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'super_admin')
    OR EXISTS (SELECT 1 FROM public.centre_staff s WHERE s.user_id = auth.uid())
  ) THEN
    RAISE EXCEPTION 'Not authorised' USING ERRCODE = '42501';
  END IF;
  RETURN public.validate_roll_number(_roll, _centre_id, _exclude_user);
END $$;

REVOKE ALL ON FUNCTION public.check_roll_number(text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_roll_number(text, uuid, uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Enforcement trigger on profiles
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_roll_number_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v text;
  r jsonb;
BEGIN
  IF NEW.roll_number IS NULL THEN
    RETURN NEW;
  END IF;

  -- Unchanged roll on UPDATE: legacy data must stay editable.
  IF TG_OP = 'UPDATE' AND NEW.roll_number IS NOT DISTINCT FROM OLD.roll_number THEN
    RETURN NEW;
  END IF;

  -- INSERT that is really an upsert onto this user's existing row with the
  -- same roll (PostgREST upsert fires BEFORE INSERT first): not a change.
  IF TG_OP = 'INSERT' AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = NEW.user_id AND p.roll_number IS NOT DISTINCT FROM NEW.roll_number
  ) THEN
    RETURN NEW;
  END IF;

  v := public.normalize_roll_number(NEW.roll_number);
  IF v IS NULL THEN
    NEW.roll_number := NULL;
    RETURN NEW;
  END IF;

  -- Serialise concurrent writers of the same roll (race-safe even if the
  -- unique index could not be created because of legacy duplicates).
  PERFORM pg_advisory_xact_lock(hashtext('roll:' || v));

  r := public.validate_roll_number(NEW.roll_number, NEW.centre_id, NEW.user_id);
  IF NOT (r->>'ok')::boolean THEN
    RAISE EXCEPTION '%', r->>'message'
      USING ERRCODE = CASE r->>'code' WHEN 'taken' THEN '23505' ELSE '22023' END,
            HINT = 'roll_' || (r->>'code');
  END IF;

  NEW.roll_number := r->>'roll';
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_profiles_enforce_roll_number ON public.profiles;
CREATE TRIGGER trg_profiles_enforce_roll_number
  BEFORE INSERT OR UPDATE OF roll_number ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_roll_number_rules();

-- ---------------------------------------------------------------------------
-- 5. Canonical unique index (only when existing data is clean)
-- Legacy duplicates are NOT rewritten here. Run scripts/roll-number-audit.sql,
-- fix them by hand, then re-run this block. Until then the trigger above
-- already blocks every NEW clash.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE roll_number IS NOT NULL
    GROUP BY public.normalize_roll_number(roll_number)
    HAVING count(*) > 1
  ) THEN
    RAISE WARNING 'Duplicate roll numbers (after normalisation) exist; canonical unique index NOT created. Run scripts/roll-number-audit.sql.';
    CREATE INDEX IF NOT EXISTS profiles_roll_number_canonical_idx
      ON public.profiles (public.normalize_roll_number(roll_number))
      WHERE roll_number IS NOT NULL;
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS profiles_roll_number_canonical_unique
      ON public.profiles (public.normalize_roll_number(roll_number))
      WHERE roll_number IS NOT NULL;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 6. Generator: new format when the centre has a roll_prefix, else legacy.
-- Skips any roll already taken (e.g. one a super admin assigned manually).
-- The counter is atomic per (centre, year); the candidate is re-checked so a
-- manual assignment can never make auto-assign fail.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assign_roll_number(_centre_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _is_hq boolean;
  _city_code text;
  _centre_code text;
  _prefix text;
  _yy integer;
  _seq integer;
  _candidate text;
  _tries integer := 0;
BEGIN
  SELECT is_hq, city_code, centre_code, roll_prefix
    INTO _is_hq, _city_code, _centre_code, _prefix
    FROM public.centres
    WHERE id = _centre_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Centre % not found', _centre_id;
  END IF;

  -- HQ (Kota) keeps manual roll numbers — no auto-generation.
  IF _is_hq THEN
    RETURN NULL;
  END IF;

  IF _prefix IS NOT NULL THEN
    _yy := public.current_academic_year_yy();
    LOOP
      INSERT INTO public.centre_roll_counters AS k (centre_id, year, last_seq)
        VALUES (_centre_id, _yy, 1)
        ON CONFLICT (centre_id, year) DO UPDATE SET last_seq = k.last_seq + 1
        RETURNING k.last_seq INTO _seq;

      IF _seq > 999 THEN
        RAISE EXCEPTION 'Roll number capacity reached: centre % has used all 999 serials for academic year 20%', _prefix, lpad(_yy::text, 2, '0')
          USING ERRCODE = 'P0001';
      END IF;

      _candidate := _prefix || lpad(_yy::text, 2, '0') || lpad(_seq::text, 3, '0');
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE public.normalize_roll_number(p.roll_number) = _candidate
      );
    END LOOP;
    RETURN _candidate;
  END IF;

  -- Legacy {CITY}{CENTRE}{SEQ4} for centres that have no roll_prefix yet.
  IF _city_code IS NULL OR _centre_code IS NULL THEN
    RAISE EXCEPTION 'Centre % has no roll prefix (or city/centre code) set — assign one before enrolling students', _centre_id;
  END IF;

  LOOP
    UPDATE public.centres
      SET roll_seq = roll_seq + 1
      WHERE id = _centre_id
      RETURNING roll_seq INTO _seq;

    _candidate := upper(_city_code) || _centre_code || lpad(_seq::text, 4, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE public.normalize_roll_number(p.roll_number) = _candidate
    );
    _tries := _tries + 1;
    IF _tries > 1000 THEN
      RAISE EXCEPTION 'Could not find a free roll number for centre %', _centre_id;
    END IF;
  END LOOP;
  RETURN _candidate;
END $$;

REVOKE ALL ON FUNCTION public.assign_roll_number(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_roll_number(uuid) TO service_role;
