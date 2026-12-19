// Pure helpers for the chunked combined-result SMS send. No Deno / network APIs
// so they can be unit-tested from vitest (src/lib/combinedSms.test.ts).

export const DEFAULT_CHUNK = 40;
export const MAX_CHUNK = 100;

// The "test name" is a single DLT template variable. Long values (several paper
// titles joined together) make the message too long / fail template validation,
// so the combined SMS shows ONE short name. Single-test Result SMS have been
// accepted with names up to ~53 chars; stay comfortably inside that.
export const SMS_TEST_NAME_MAX = 40;
export const SMS_TEST_NAME_FALLBACK = "Combined Result";

/** Strip control chars, collapse whitespace, and cut to `max` (ending ".." — plain ASCII so the SMS stays GSM-7). */
export function clampSmsName(value: unknown, max = SMS_TEST_NAME_MAX): string {
  const t = String(value ?? "")
    // eslint-disable-next-line no-control-regex -- stripping control characters is the point
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(t); // code points, never splits an emoji / surrogate pair
  if (chars.length <= max) return t;
  return chars.slice(0, max - 2).join("").trimEnd() + "..";
}

/**
 * Name shown in the combined-result SMS: an admin-supplied custom name if given,
 * otherwise the FIRST paper's title. Always non-empty and <= SMS_TEST_NAME_MAX.
 */
export function buildSmsTestName(titles: string[], custom?: unknown): string {
  return clampSmsName(custom) || clampSmsName(titles[0]) || SMS_TEST_NAME_FALLBACK;
}

/** Recipients per request. Bad / missing input falls back to the default. */
export function clampChunk(limit: unknown): number {
  const n = Math.floor(Number(limit));
  if (!Number.isFinite(n) || n < 1) return DEFAULT_CHUNK;
  return Math.min(n, MAX_CHUNK);
}

export function clampOffset(offset: unknown): number {
  const n = Math.floor(Number(offset));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Stable order for paging: the roster must come back in the same order on every
 * chunk request, whatever the ranking does between calls.
 */
export function stableOrder<T extends { merge_key: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.merge_key < b.merge_key ? -1 : a.merge_key > b.merge_key ? 1 : 0));
}

/** A message is "the same" when it goes to the same number with the same text. */
export const dedupKey = (toPhone: string, body: string) => `${toPhone}|${body}`;

/** Number of leading items that are finished (everything before the first gap). */
export function contiguousDone(done: boolean[]): number {
  let i = 0;
  while (i < done.length && done[i]) i++;
  return i;
}

/**
 * Run `fn` over items with bounded concurrency. Workers take items in order and
 * stop taking new ones once `shouldStop()` is true; items already started finish.
 * Returns which items completed, in item order.
 */
export async function runPool<T>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<void>,
  shouldStop: () => boolean = () => false,
): Promise<boolean[]> {
  const done = new Array<boolean>(items.length).fill(false);
  let next = 0;
  const worker = async () => {
    while (true) {
      if (shouldStop()) return;
      const i = next++;
      if (i >= items.length) return;
      await fn(items[i], i);
      done[i] = true;
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, items.length || 1)) }, worker));
  return done;
}

export type SkipReason = "no_profile" | "no_phone" | "invalid_phone";

export type ChunkTotals = {
  sent: number;
  failed: number;
  skipped: number;
  already_sent: number;
  absent_sent: number;
  parent_sent: number;
  parent_failed: number;
  skipped_reasons: Record<SkipReason, number>;
  errors: string[];
};

export const emptyTotals = (): ChunkTotals => ({
  sent: 0, failed: 0, skipped: 0, already_sent: 0, absent_sent: 0, parent_sent: 0, parent_failed: 0,
  skipped_reasons: { no_profile: 0, no_phone: 0, invalid_phone: 0 },
  errors: [],
});

/** Fold one chunk's counters into the running totals (used by the page). */
export function addTotals(a: ChunkTotals, b: Partial<ChunkTotals> | null | undefined): ChunkTotals {
  const r = b ?? {};
  const sr = r.skipped_reasons ?? ({} as Partial<Record<SkipReason, number>>);
  return {
    sent: a.sent + (r.sent ?? 0),
    failed: a.failed + (r.failed ?? 0),
    skipped: a.skipped + (r.skipped ?? 0),
    already_sent: a.already_sent + (r.already_sent ?? 0),
    absent_sent: a.absent_sent + (r.absent_sent ?? 0),
    parent_sent: a.parent_sent + (r.parent_sent ?? 0),
    parent_failed: a.parent_failed + (r.parent_failed ?? 0),
    skipped_reasons: {
      no_profile: a.skipped_reasons.no_profile + (sr.no_profile ?? 0),
      no_phone: a.skipped_reasons.no_phone + (sr.no_phone ?? 0),
      invalid_phone: a.skipped_reasons.invalid_phone + (sr.invalid_phone ?? 0),
    },
    errors: [...a.errors, ...(r.errors ?? [])].slice(0, 5),
  };
}
