// Fill question_bank.content_hash / stem_hash for rows that do not have a
// current-version fingerprint (rows created before duplicate detection, or after
// FINGERPRINT_VERSION was bumped). Safe to re-run: rows already up to date are
// skipped, and it only ever writes those two columns.
//
// Pictures are compared by CONTENT (most bank questions are one cropped image),
// so each stored image is downloaded once and hashed. An image that cannot be
// downloaded falls back to its storage path (it then only matches itself).
//
// Usage (secret key: Supabase dashboard → Project Settings → API Keys):
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SECRET_KEY=sb_secret_... \
//     npx vite-node scripts/backfill-question-fingerprints.ts [--dry-run] [--limit 500]
//
// --dry-run  report only, write nothing
// --limit N  stop after N rows (try a sample first)
import { createClient } from "@supabase/supabase-js";
import {
  extractImageRefs,
  fingerprintQuestion,
  FINGERPRINT_VERSION,
  hashBytes,
  stableImageRef,
} from "../src/lib/questionFingerprint";

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
// The secret key (sb_secret_…) or the legacy service_role key — both bypass RLS.
const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const dryRun = process.argv.includes("--dry-run");
const limitArg = process.argv.indexOf("--limit");
const limit = limitArg > -1 ? Number(process.argv[limitArg + 1]) : Infinity;

if (!url || !key) {
  console.error("Set SUPABASE_URL and SUPABASE_SECRET_KEY (the sb_secret_… key, or the legacy service_role key) — it must see every centre's rows.");
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
const PAGE = 500;
const WRITE_BATCH = 250;
const DOWNLOADS_IN_PARALLEL = 16;

type Row = {
  id: string;
  question_text: string | null;
  options: unknown;
  match_left: unknown;
  question_image_url: string | null;
  content_hash: string | null;
  stem_hash: string | null;
};

const texts = (list: unknown): string[] =>
  Array.isArray(list)
    ? list.map((o) => (typeof o === "string" ? o : o && typeof o === "object" && "text" in o ? String((o as { text: unknown }).text ?? "") : ""))
    : [];

const refsOf = (r: Row): string[] => [
  ...extractImageRefs(r.question_text),
  ...texts(r.options).flatMap(extractImageRefs),
  ...texts(r.match_left).flatMap(extractImageRefs),
  ...(r.question_image_url ? [r.question_image_url] : []),
];

// image content hashes, keyed by stable reference (storage path or plain URL)
const imageHash = new Map<string, string | null>();
const stats = { images: 0, failed: 0, bytes: 0 };

const download = async (stable: string, original: string): Promise<string | null> => {
  try {
    let bytes: Uint8Array;
    if (stable.startsWith("path:")) {
      const full = stable.slice(5);
      const slash = full.indexOf("/");
      const { data, error } = await supabase.storage.from(full.slice(0, slash)).download(full.slice(slash + 1));
      if (error || !data) throw error ?? new Error("empty");
      bytes = new Uint8Array(await data.arrayBuffer());
    } else {
      const res = await fetch(original);
      if (!res.ok) throw new Error(String(res.status));
      bytes = new Uint8Array(await res.arrayBuffer());
    }
    stats.images += 1;
    stats.bytes += bytes.length;
    return hashBytes(bytes);
  } catch {
    stats.failed += 1;
    return null;
  }
};

/** Download every not-yet-seen image referenced by `rows`, a few at a time. */
const resolveImages = async (rows: Row[]) => {
  const todo = new Map<string, string>();
  for (const r of rows) {
    for (const ref of refsOf(r)) {
      const stable = stableImageRef(ref);
      if (!imageHash.has(stable) && !todo.has(stable)) todo.set(stable, ref);
    }
  }
  const queue = [...todo];
  await Promise.all(
    Array.from({ length: DOWNLOADS_IN_PARALLEL }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        imageHash.set(next[0], await download(next[0], next[1]));
      }
    }),
  );
};

const main = async () => {
  let last: string | null = null;
  let scanned = 0;
  let changed = 0;
  let written = 0;
  const groups = new Map<string, number>();
  let pending: { id: string; content_hash: string; stem_hash: string }[] = [];

  const flush = async () => {
    if (!pending.length || dryRun) {
      pending = [];
      return;
    }
    const { data, error } = await supabase.rpc("set_question_fingerprints", { _rows: pending });
    if (error) throw new Error(`Write failed: ${error.message}`);
    written += Number(data ?? 0);
    pending = [];
  };

  while (scanned < limit) {
    let q = supabase
      .from("question_bank")
      .select("id, question_text, options, match_left, question_image_url, content_hash, stem_hash")
      .order("id", { ascending: true })
      .limit(Math.min(PAGE, limit - scanned));
    if (last) q = q.gt("id", last);
    const { data, error } = await q;
    if (error) throw new Error(`Read failed: ${error.message}`);
    const rows = (data ?? []) as Row[];
    if (!rows.length) break;

    await resolveImages(rows);
    for (const r of rows) {
      const f = fingerprintQuestion(r, { resolveImage: (ref) => imageHash.get(stableImageRef(ref)) ?? undefined });
      groups.set(f.contentHash, (groups.get(f.contentHash) ?? 0) + 1);
      if (r.content_hash !== f.contentHash || r.stem_hash !== f.stemHash) {
        changed += 1;
        pending.push({ id: r.id, content_hash: f.contentHash, stem_hash: f.stemHash });
        if (pending.length >= WRITE_BATCH) await flush();
      }
    }
    scanned += rows.length;
    last = rows[rows.length - 1].id;
    process.stdout.write(
      `\rscanned ${scanned} · images ${stats.images} (${(stats.bytes / 1e6).toFixed(0)} MB, ${stats.failed} failed) · to update ${changed} · written ${written}`,
    );
  }
  await flush();

  const dupGroups = [...groups.values()].filter((n) => n > 1);
  const extraCopies = dupGroups.reduce((s, n) => s + n - 1, 0);
  const biggest = Math.max(0, ...dupGroups);
  console.log(
    `\nDone (${FINGERPRINT_VERSION}${dryRun ? ", dry run — nothing written" : ""}).` +
      `\n  rows scanned:            ${scanned}` +
      `\n  rows needing a hash:     ${changed}` +
      `\n  rows written:            ${written}` +
      `\n  images hashed:           ${stats.images} (${(stats.bytes / 1e6).toFixed(1)} MB downloaded, ${stats.failed} could not be read)` +
      `\n  duplicate groups found:  ${dupGroups.length} (${extraCopies} extra copies already in the bank; largest group ${biggest})`,
  );
};

main().catch((e) => {
  console.error(`\n${(e as Error).message}`);
  process.exit(1);
});
