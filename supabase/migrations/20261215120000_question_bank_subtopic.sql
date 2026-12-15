-- Word import: optional sub-topic under a question's topic.
-- Nullable + no default, so existing rows and every existing insert keep working.
alter table public.question_bank
  add column if not exists subtopic text;

comment on column public.question_bank.subtopic is
  'Optional sub-topic under question_bank.topic (set by the Word import setup step or a "Subtopic:" line).';

-- Powers the Topic / Subtopic suggestion lists in the import dialog.
create index if not exists question_bank_subject_topic_idx
  on public.question_bank (subject, topic);
