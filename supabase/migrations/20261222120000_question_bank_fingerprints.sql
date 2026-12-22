-- Duplicate detection for the Question Bank.
--
-- content_hash = fingerprint of stem + options  → "already in the bank"
-- stem_hash    = fingerprint of the stem only   → "same question, options differ"
--
-- Both are computed in TypeScript (src/lib/questionFingerprint.ts) — the single
-- source of truth — by every insert path and by
-- scripts/backfill-question-fingerprints.ts for existing rows. They are plain,
-- nullable, NON-unique columns: the bank already holds duplicates, and admins
-- may deliberately "Import anyway".

alter table public.question_bank
  add column if not exists content_hash text,
  add column if not exists stem_hash text;

comment on column public.question_bank.content_hash is
  'Versioned fingerprint of canonical stem + options (src/lib/questionFingerprint.ts). Used to warn about duplicates on import.';
comment on column public.question_bank.stem_hash is
  'Versioned fingerprint of the canonical stem only (src/lib/questionFingerprint.ts).';

create index if not exists question_bank_content_hash_idx on public.question_bank (content_hash);
create index if not exists question_bank_stem_hash_idx on public.question_bank (stem_hash);

-- Batch writer for the backfill: one round trip per few hundred rows instead
-- of one UPDATE request per row. SECURITY INVOKER, so RLS still decides which
-- rows the caller may touch (the backfill runs with the service role).
create or replace function public.set_question_fingerprints(_rows jsonb)
returns integer
language sql
security invoker
set search_path = public
as $$
  with updated as (
    update public.question_bank q
       set content_hash = r.content_hash,
           stem_hash    = r.stem_hash
      from jsonb_to_recordset(_rows) as r(id uuid, content_hash text, stem_hash text)
     where q.id = r.id
    returning 1
  )
  select count(*)::integer from updated;
$$;

revoke all on function public.set_question_fingerprints(jsonb) from public, anon;
grant execute on function public.set_question_fingerprints(jsonb) to authenticated, service_role;
