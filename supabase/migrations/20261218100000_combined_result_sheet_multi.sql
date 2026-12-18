-- Combined result for ANY number of tests (2..10), replacing the fixed
-- two-paper admin_combined_result_ranks(_test_a, _test_b) for the page and SMS.
-- The old function is left in place (additive migration, trivial rollback).
--
-- One row per student (merge key = R:<roll_number> when non-blank, else
-- U:<user_id>, the same rule the page and SMS always used). Per-paper data comes
-- from admin_test_result_sheet itself, so audience, exclusions and centre
-- scoping are IDENTICAL to the single-test sheet. The combined rank is computed
-- over the full population (like a single test's All-India rank) and only the
-- returned rows are scoped.
--
-- Returning one row per student (per-paper data in a jsonb) keeps the row count
-- equal to the student count, so PostgREST's 1000-row cap is hit no sooner than
-- for a single test's sheet (the client paginates with .range()).
CREATE OR REPLACE FUNCTION public.admin_combined_result_sheet(_test_ids uuid[])
RETURNS TABLE(
  merge_key text,
  user_id uuid,
  roll_number text,
  full_name text,
  batch_name text,
  batch_code text,
  per_test jsonb,
  rank_combined integer,
  grand_total numeric,
  max_marks numeric,
  pct numeric
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE
  v_ids uuid[];
  v_n integer;
  v_pattern text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT (
    public.is_admin_or_super(auth.uid())
    OR public.has_role(auth.uid(), 'teacher'::app_role)
    OR public.has_role(auth.uid(), 'center_admin'::app_role)
  ) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  -- De-duplicate while keeping the caller's order (paper 1 = first id).
  SELECT array_agg(d.tid ORDER BY d.ord) INTO v_ids
  FROM (
    SELECT DISTINCT ON (u.tid) u.tid, u.ord
    FROM unnest(_test_ids) WITH ORDINALITY AS u(tid, ord)
    WHERE u.tid IS NOT NULL
    ORDER BY u.tid, u.ord
  ) d;
  v_n := COALESCE(array_length(v_ids, 1), 0);

  IF v_n < 2 THEN RAISE EXCEPTION 'Select at least 2 different tests to combine'; END IF;
  IF v_n > 10 THEN RAISE EXCEPTION 'You can combine at most 10 tests'; END IF;
  IF (SELECT count(*) FROM public.tests t WHERE t.id = ANY(v_ids)) <> v_n THEN
    RAISE EXCEPTION 'One or more selected tests were not found';
  END IF;

  -- Tie-break pattern (JEE / NEET subject order) comes from paper 1.
  SELECT t.exam_pattern INTO v_pattern FROM public.tests t WHERE t.id = v_ids[1];

  RETURN QUERY
  WITH sheet AS (
    SELECT u.tid, u.ord,
           s.user_id AS uid,
           NULLIF(btrim(s.roll_number), '') AS roll,
           s.full_name AS fname, s.batch_name AS bname, s.batch_code AS bcode,
           s.status AS st, s.total_score AS score, s.subjects AS subj, s.rank_num AS rnk
    FROM unnest(v_ids) WITH ORDINALITY AS u(tid, ord)
    CROSS JOIN LATERAL public.admin_test_result_sheet(u.tid) AS s
  ),
  keyed AS (
    SELECT sh.*,
           CASE WHEN sh.roll IS NOT NULL THEN 'R:' || sh.roll
                ELSE 'U:' || sh.uid::text END AS mkey
    FROM sheet sh
  ),
  -- One row per (paper, student). Two accounts sharing a roll number collapse to
  -- the one that actually sat the paper, never an absent duplicate.
  picked AS (
    SELECT DISTINCT ON (k.tid, k.mkey) k.*, COALESCE(t.total_marks, 0) AS tmarks
    FROM keyed k
    JOIN public.tests t ON t.id = k.tid
    ORDER BY k.tid, k.mkey, (k.st = 'present') DESC, k.rnk NULLS LAST
  ),
  latest AS (
    SELECT DISTINCT ON (ta.test_id, ta.user_id)
      ta.test_id AS tid, ta.user_id AS uid, ta.score, ta.submitted_at,
      COALESCE(ta.result -> 'subjects', ta.metadata -> 'subjects', '{}'::jsonb) AS subj
    FROM public.test_attempts ta
    WHERE ta.test_id = ANY(v_ids)
      AND ta.status IN ('submitted', 'auto_submitted')
      AND NOT EXISTS (
        SELECT 1 FROM public.test_result_exclusions e
        WHERE e.test_id = ta.test_id AND e.user_id = ta.user_id
      )
    ORDER BY ta.test_id, ta.user_id, ta.submitted_at DESC NULLS LAST
  ),
  lkeyed AS (
    SELECT l.*,
      CASE WHEN p.roll_number IS NOT NULL AND btrim(p.roll_number) <> ''
           THEN 'R:' || btrim(p.roll_number)
           ELSE 'U:' || l.uid::text END AS mkey
    FROM latest l
    LEFT JOIN public.profiles p ON p.user_id = l.uid
  ),
  dedup AS (
    SELECT DISTINCT ON (k.tid, k.mkey) k.*
    FROM lkeyed k
    ORDER BY k.tid, k.mkey, k.submitted_at DESC NULLS LAST
  ),
  -- nta_rank sums scores / subject marks per key across papers.
  pc AS (
    SELECT * FROM public.nta_rank(
      (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                'key', d.mkey,
                'score', COALESCE(d.score, 0),
                'submitted_at', d.submitted_at,
                'subjects', d.subj)), '[]'::jsonb)
       FROM dedup d),
      v_pattern)
  ),
  per_student AS (
    SELECT p.mkey,
      (array_agg(p.uid ORDER BY (p.st = 'present') DESC, p.ord))[1] AS uid,
      (array_agg(p.roll ORDER BY p.ord) FILTER (WHERE p.roll IS NOT NULL))[1] AS roll,
      (array_agg(p.fname ORDER BY p.ord) FILTER (WHERE p.fname IS NOT NULL))[1] AS fname,
      (array_agg(p.bname ORDER BY p.ord) FILTER (WHERE p.bname IS NOT NULL))[1] AS bname,
      (array_agg(p.bcode ORDER BY p.ord) FILTER (WHERE p.bcode IS NOT NULL))[1] AS bcode,
      jsonb_object_agg(
        p.tid::text,
        jsonb_build_object(
          'status', p.st,
          'total_score', p.score,
          'subjects', COALESCE(p.subj, '{}'::jsonb),
          'rank', p.rnk
        )
      ) AS per_test,
      COALESCE(SUM(CASE WHEN p.st = 'present' THEN COALESCE(p.score, 0) END), 0)::numeric AS gtotal,
      COALESCE(SUM(CASE WHEN p.st = 'present' THEN p.tmarks END), 0)::numeric AS mmarks
    FROM picked p
    GROUP BY p.mkey
  )
  SELECT ps.mkey, ps.uid, ps.roll, ps.fname, ps.bname, ps.bcode,
         ps.per_test,
         pc.rank_num,
         ps.gtotal,
         ps.mmarks,
         CASE WHEN ps.mmarks > 0 THEN ROUND(ps.gtotal * 100.0 / ps.mmarks, 2)::numeric END
  FROM per_student ps
  LEFT JOIN pc ON pc.row_key = ps.mkey
  -- Deterministic total order: the client pages through this with .range().
  ORDER BY pc.rank_num NULLS LAST, ps.fname NULLS LAST, ps.mkey;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_combined_result_sheet(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_combined_result_sheet(uuid[]) TO authenticated;
