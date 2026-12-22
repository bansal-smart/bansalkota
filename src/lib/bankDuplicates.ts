// Question-bank duplicate lookup + fingerprint-aware writes.
//
// Every path that writes question_bank rows goes through `withFingerprint` /
// `insertBankRows` / `updateBankRow`, so new rows always carry content_hash and
// stem_hash. The lookup is a plain indexed SELECT under the caller's RLS: an
// admin is only ever told about questions they can actually see.
import { supabase } from "@/integrations/supabase/client";
import {
  fingerprintQuestion,
  hashBytes,
  type Fingerprint,
  type FingerprintInput,
  type FingerprintOptions,
} from "./questionFingerprint";

export type BankMatch = {
  id: string;
  subject: string;
  topic: string | null;
  class_level: string | null;
  stream: string | null;
  question_type: string | null;
  question_text: string;
  question_image_url: string | null;
  options: unknown;
  created_at: string;
  content_hash: string | null;
  stem_hash: string | null;
};

const MATCH_COLUMNS =
  "id, subject, topic, class_level, stream, question_type, question_text, question_image_url, options, created_at, content_hash, stem_hash";

/** Hashes per request — keeps the `in (...)` filter well inside URL limits. */
const CHUNK = 150;

export type DuplicateLookup = {
  byContent: Map<string, BankMatch[]>;
  byStem: Map<string, BankMatch[]>;
  /** Set when the check could not run; callers warn but never block on it. */
  error?: string;
};

const groupBy = (rows: BankMatch[], key: "content_hash" | "stem_hash") => {
  const map = new Map<string, BankMatch[]>();
  for (const r of rows) {
    const k = r[key];
    if (!k) continue;
    const list = map.get(k);
    if (list) list.push(r);
    else map.set(k, [r]);
  }
  return map;
};

const chunks = <T,>(list: T[]): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK));
  return out;
};

const isMissingColumn = (message: string) =>
  /content_hash|stem_hash/i.test(message) && /column|schema cache/i.test(message);

/** Find bank rows sharing a content or stem fingerprint with any of `fps`. */
export const lookupBankDuplicates = async (
  fps: Pick<Fingerprint, "contentHash" | "stemHash">[],
  opts: { excludeIds?: string[] } = {},
): Promise<DuplicateLookup> => {
  const empty: DuplicateLookup = { byContent: new Map(), byStem: new Map() };
  const contentHashes = [...new Set(fps.map((f) => f.contentHash))];
  const stemHashes = [...new Set(fps.map((f) => f.stemHash))];
  if (!contentHashes.length) return empty;

  const run = (column: "content_hash" | "stem_hash", values: string[]) =>
    supabase
      .from("question_bank")
      .select(MATCH_COLUMNS)
      .in(column, values)
      .order("created_at", { ascending: true })
      .limit(1000);

  try {
    const results = await Promise.all([
      ...chunks(contentHashes).map((c) => run("content_hash", c)),
      ...chunks(stemHashes).map((c) => run("stem_hash", c)),
    ]);
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      return {
        ...empty,
        error: isMissingColumn(failed.error.message)
          ? "Duplicate check is not available yet — the database update for it has not been applied."
          : `Could not check the Question Bank for duplicates: ${failed.error.message}`,
      };
    }
    const exclude = new Set(opts.excludeIds ?? []);
    const seen = new Set<string>();
    const rows: BankMatch[] = [];
    for (const r of results) {
      for (const row of (r.data ?? []) as unknown as BankMatch[]) {
        if (exclude.has(row.id) || seen.has(row.id)) continue;
        seen.add(row.id);
        rows.push(row);
      }
    }
    return { byContent: groupBy(rows, "content_hash"), byStem: groupBy(rows, "stem_hash") };
  } catch (e) {
    return { ...empty, error: `Could not check the Question Bank for duplicates: ${(e as Error).message}` };
  }
};

export type DuplicateInfo =
  /** Same stem + options already in the bank. */
  | { kind: "exact"; matches: BankMatch[]; weak: boolean }
  /** Same question appears earlier in this upload. */
  | { kind: "in-file"; firstIndex: number; weak: boolean }
  /** Same stem in the bank, different options — probably an edited version. */
  | { kind: "similar"; matches: BankMatch[]; weak: boolean };

/** Per-question duplicate status, in input order (null = new question). */
export const classifyDuplicates = (fps: Fingerprint[], lookup: DuplicateLookup | null): (DuplicateInfo | null)[] => {
  const firstSeen = new Map<string, number>();
  return fps.map((f, i) => {
    const exact = lookup?.byContent.get(f.contentHash);
    if (exact?.length) return { kind: "exact", matches: exact, weak: f.weak };
    const earlier = firstSeen.get(f.contentHash);
    if (earlier !== undefined) return { kind: "in-file", firstIndex: earlier, weak: f.weak };
    firstSeen.set(f.contentHash, i);
    // A short stem ("See figure") shares its text with too many questions for a
    // stem-only match to mean anything.
    const similar = f.weak ? undefined : lookup?.byStem.get(f.stemHash);
    if (similar?.length) return { kind: "similar", matches: similar, weak: f.weak };
    return null;
  });
};

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------
type RowLike = FingerprintInput & Record<string, unknown>;

/** The row plus its content_hash / stem_hash. A row that already carries both
 *  (computed by the caller with image bytes at hand) is left as it is. */
export const withFingerprint = <T extends RowLike>(
  row: T,
  opts?: FingerprintOptions,
): T & { content_hash: string; stem_hash: string } => {
  if (typeof row.content_hash === "string" && typeof row.stem_hash === "string") {
    return row as T & { content_hash: string; stem_hash: string };
  }
  const f = fingerprintQuestion(row, opts);
  return { ...row, content_hash: f.contentHash, stem_hash: f.stemHash };
};

/** Columns added by recent migrations. If the database has not had them
 *  applied yet, the write is retried without them instead of failing. */
const OPTIONAL_COLUMNS = ["content_hash", "stem_hash", "subtopic"] as const;

const missingOptional = (message: string) =>
  /column|schema cache/i.test(message) ? OPTIONAL_COLUMNS.filter((c) => message.includes(c)) : [];

const strip = <T extends Record<string, unknown>>(row: T, cols: readonly string[]) => {
  const copy: Record<string, unknown> = { ...row };
  for (const c of cols) delete copy[c];
  return copy;
};

export type WriteResult<D = unknown> = {
  data: D | null;
  error: { message: string } | null;
  /** Optional columns the database did not have (and that were left out). */
  dropped: string[];
};

/** Insert question_bank rows, adding fingerprints; tolerant of pending migrations. */
export const insertBankRows = async <D = unknown>(
  rows: RowLike[],
  select?: string,
): Promise<WriteResult<D[]>> => {
  let payload: Record<string, unknown>[] = rows.map((r) => withFingerprint(r));
  const dropped: string[] = [];
  for (let attempt = 0; attempt < OPTIONAL_COLUMNS.length + 1; attempt++) {
    const q = supabase.from("question_bank").insert(payload as never);
    const { data, error } = select ? await q.select(select) : await q;
    if (!error) return { data: (data as D[] | null) ?? null, error: null, dropped };
    const missing = missingOptional(error.message).filter((c) => !dropped.includes(c));
    if (!missing.length) return { data: null, error, dropped };
    dropped.push(...missing);
    payload = payload.map((r) => strip(r, dropped));
  }
  return { data: null, error: { message: "Could not save to the Question Bank." }, dropped };
};

/** Update one question_bank row, refreshing its fingerprints. */
export const updateBankRow = async (id: string, row: RowLike): Promise<WriteResult> => {
  let payload: Record<string, unknown> = withFingerprint(row);
  const dropped: string[] = [];
  for (let attempt = 0; attempt < OPTIONAL_COLUMNS.length + 1; attempt++) {
    const { error } = await supabase.from("question_bank").update(payload as never).eq("id", id);
    if (!error) return { data: null, error: null, dropped };
    const missing = missingOptional(error.message).filter((c) => !dropped.includes(c));
    if (!missing.length) return { data: null, error, dropped };
    dropped.push(...missing);
    payload = strip(payload, dropped);
  }
  return { data: null, error: { message: "Could not update the question." }, dropped };
};

/**
 * For flows without a per-question review step (Common import, CSV): drop rows
 * that are already in the bank or repeated earlier in the same batch. If the
 * check itself fails, every row is kept and `error` says why.
 */
export const dropKnownDuplicates = async <T extends RowLike>(
  rows: T[],
): Promise<{ fresh: T[]; skipped: number; error?: string }> => {
  if (!rows.length) return { fresh: rows, skipped: 0 };
  const fps = rows.map((r) => {
    const f = withFingerprint(r);
    return { contentHash: f.content_hash, stemHash: f.stem_hash };
  });
  const lookup = await lookupBankDuplicates(fps);
  if (lookup.error) return { fresh: rows, skipped: 0, error: lookup.error };
  const seen = new Set<string>();
  const fresh = rows.filter((_, i) => {
    const h = fps[i].contentHash;
    if (lookup.byContent.has(h) || seen.has(h)) return false;
    seen.add(h);
    return true;
  });
  return { fresh, skipped: rows.length - fresh.length };
};

/**
 * Content hashes for already-uploaded images (e.g. the question editor's
 * picture), fetched once each. Images that cannot be read are left out, so
 * they fall back to comparing by storage path.
 */
export const hashImageUrls = async (urls: string[]): Promise<Map<string, string>> => {
  const out = new Map<string, string>();
  await Promise.all(
    [...new Set(urls.filter(Boolean))].map(async (url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        out.set(url, hashBytes(new Uint8Array(await res.arrayBuffer())));
      } catch {
        /* fall back to the path */
      }
    }),
  );
  return out;
};
