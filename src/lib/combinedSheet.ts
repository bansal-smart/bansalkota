// Pure helpers for the N-paper Combined Result (page, exports). No React/Supabase
// here so everything is unit-testable. Server counterpart:
// public.admin_combined_result_sheet (supabase/migrations/20261218100000_*).

export const MIN_COMBINED_TESTS = 2;
export const MAX_COMBINED_TESTS = 10;

export type CombinedCell = {
  status: "present" | "absent";
  total_score: number | null;
  subjects: Record<string, number>;
  rank: number | null;
};

/** One row of admin_combined_result_sheet. */
export type CombinedSheetRow = {
  merge_key: string;
  user_id: string;
  roll_number: string | null;
  full_name: string | null;
  batch_name: string | null;
  batch_code: string | null;
  per_test: Record<string, unknown> | null;
  rank_combined: number | null;
  grand_total: number | string | null;
  max_marks: number | string | null;
  pct: number | string | null;
};

export type CombinedStudent = {
  key: string;
  user_id: string;
  roll_number: string | null;
  full_name: string | null;
  batch_label: string;
  /** Aligned with the tests array; undefined = student not on that paper's roster. */
  cells: (CombinedCell | undefined)[];
  rankCombined: number | null;
  grandTotal: number;
  maxMarks: number;
  pct: number | null;
};

export type Agg = { max: number; min: number; avg: number };

export const num = (n: unknown): number => {
  if (n === null || n === undefined || n === "") return 0;
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
};

/**
 * Slugs for the combined view: the page's own slug first (it is always paper 1),
 * then every `?with=` value. Accepts repeated params and comma-separated lists,
 * drops blanks/duplicates (including the primary slug) and caps the total.
 */
export function parseCombinedSlugs(
  primary: string | undefined,
  withParams: string[],
  max = MAX_COMBINED_TESTS,
): { slugs: string[]; truncated: boolean } {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (s: string | undefined) => {
    const v = (s ?? "").trim();
    if (!v || seen.has(v)) return;
    seen.add(v);
    out.push(v);
  };
  push(primary);
  withParams.forEach((p) => p.split(",").forEach(push));
  return { slugs: out.slice(0, max), truncated: out.length > max };
}

const toCell = (v: unknown): CombinedCell | undefined => {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const subjects: Record<string, number> = {};
  if (o.subjects && typeof o.subjects === "object") {
    Object.entries(o.subjects as Record<string, unknown>).forEach(([k, val]) => {
      subjects[k] = num(val);
    });
  }
  return {
    status: o.status === "present" ? "present" : "absent",
    total_score: o.total_score === null || o.total_score === undefined ? null : num(o.total_score),
    subjects,
    rank: o.rank === null || o.rank === undefined ? null : num(o.rank),
  };
};

export function buildCombinedStudents(rows: CombinedSheetRow[], testIds: string[]): CombinedStudent[] {
  const seen = new Set<string>();
  const out: CombinedStudent[] = [];
  for (const r of rows ?? []) {
    // Defensive: a page boundary overlap must never produce a duplicate student.
    if (seen.has(r.merge_key)) continue;
    seen.add(r.merge_key);
    const per = (r.per_test ?? {}) as Record<string, unknown>;
    const maxMarks = num(r.max_marks);
    out.push({
      key: r.merge_key,
      user_id: r.user_id,
      roll_number: r.roll_number,
      full_name: r.full_name,
      batch_label: r.batch_code || r.batch_name || "",
      cells: testIds.map((id) => toCell(per[id])),
      rankCombined: r.rank_combined === null || r.rank_combined === undefined ? null : num(r.rank_combined),
      grandTotal: num(r.grand_total),
      maxMarks,
      pct: maxMarks > 0 ? (r.pct === null || r.pct === undefined ? (num(r.grand_total) / maxMarks) * 100 : num(r.pct)) : null,
    });
  }
  return out;
}

const SUBJECT_ORDER = ["Physics", "Chemistry", "Mathematics", "Maths", "Biology"];

export function sortSubjects(set: Iterable<string>): string[] {
  return Array.from(set).sort((a, b) => {
    const ia = SUBJECT_ORDER.indexOf(a);
    const ib = SUBJECT_ORDER.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    return a.localeCompare(b);
  });
}

export function collectSubjects(
  testSubjects: Array<string[] | null | undefined>,
  students: CombinedStudent[],
): string[] {
  const set = new Set<string>();
  testSubjects.forEach((l) => Array.isArray(l) && l.forEach((s) => s && set.add(s)));
  students.forEach((st) =>
    st.cells.forEach((c) => c && Object.keys(c.subjects).forEach((s) => set.add(s))),
  );
  return sortSubjects(set);
}

const isPresent = (c: CombinedCell | undefined): c is CombinedCell => !!c && c.status === "present";

export const paperLabel = (i: number) => `P${i + 1}`;

/** Per-paper rank text. "—" = not on that paper's roster, "ABS" = absent. */
export function paperRankText(s: CombinedStudent, i: number): string {
  const c = s.cells[i];
  if (!c) return "—";
  return c.rank !== null && c.status === "present" ? String(c.rank) : "ABS";
}

export function combinedRankText(s: CombinedStudent): string {
  return s.rankCombined === null ? "ABS" : String(s.rankCombined);
}

export function cellSubject(s: CombinedStudent, i: number, subject: string): string {
  const c = s.cells[i];
  if (!c) return "—";
  if (c.status === "absent") return "Absent";
  return String(num(c.subjects[subject]));
}

export function cellTotal(s: CombinedStudent, i: number): string {
  const c = s.cells[i];
  if (!c) return "—";
  if (c.status === "absent") return "Absent";
  return String(num(c.total_score));
}

/** Sum of a subject over the papers the student actually sat; null if they sat none. */
export function subjectTotal(s: CombinedStudent, subject: string): number | null {
  const present = s.cells.filter(isPresent);
  if (present.length === 0) return null;
  return present.reduce((acc, c) => acc + num(c.subjects[subject]), 0);
}

export const hasAnyAttempt = (s: CombinedStudent) => s.cells.some(isPresent);

const aggregate = (vals: number[]): Agg => {
  if (vals.length === 0) return { max: 0, min: 0, avg: 0 };
  let max = -Infinity;
  let min = Infinity;
  let sum = 0;
  for (const v of vals) {
    if (v > max) max = v;
    if (v < min) min = v;
    sum += v;
  }
  return { max, min, avg: Math.round(sum / vals.length) };
};

export type CombinedStats = {
  perSubject: Record<string, { tests: Agg[]; tot: Agg }>;
  tests: Agg[];
  grand: Agg;
};

export function computeStats(students: CombinedStudent[], subjects: string[], testCount: number): CombinedStats {
  const idx = Array.from({ length: testCount }, (_, i) => i);
  const perSubject: CombinedStats["perSubject"] = {};
  subjects.forEach((s) => {
    perSubject[s] = {
      tests: idx.map((i) =>
        aggregate(students.filter((st) => isPresent(st.cells[i])).map((st) => num(st.cells[i]!.subjects[s]))),
      ),
      tot: aggregate(
        students.filter(hasAnyAttempt).map((st) => subjectTotal(st, s) ?? 0),
      ),
    };
  });
  return {
    perSubject,
    tests: idx.map((i) =>
      aggregate(students.filter((st) => isPresent(st.cells[i])).map((st) => num(st.cells[i]!.total_score))),
    ),
    grand: aggregate(students.filter((st) => st.maxMarks > 0).map((st) => st.grandTotal)),
  };
}

const subjCode = (s: string) => s.toUpperCase().slice(0, 5);

/** Header / body / footer rows shared by the Excel and PDF exports. */
export function buildSheetData(
  students: CombinedStudent[],
  subjects: string[],
  testCount: number,
  stats: CombinedStats,
  detail: boolean,
) {
  const idx = Array.from({ length: testCount }, (_, i) => i);
  const header: (string | number)[] = [
    ...idx.map((i) => `RANK ${paperLabel(i)}`),
    "RANK COMB",
    "ROLL NO",
    "NAME",
    "BATCH",
  ];
  subjects.forEach((s) => {
    if (detail) idx.forEach((i) => header.push(`${subjCode(s)} ${i + 1}`));
    header.push(`${subjCode(s)} TOT`);
  });
  idx.forEach((i) => header.push(`TOTAL ${i + 1}`));
  header.push("GRAND TOTAL", "%AGE");

  const body = students.map((st) => {
    const row: (string | number)[] = [
      ...idx.map((i) => paperRankText(st, i)),
      combinedRankText(st),
      st.roll_number ?? "",
      st.full_name ?? "",
      st.batch_label,
    ];
    subjects.forEach((s) => {
      if (detail) idx.forEach((i) => row.push(cellSubject(st, i, s)));
      const t = subjectTotal(st, s);
      row.push(t === null ? "—" : t);
    });
    idx.forEach((i) => row.push(cellTotal(st, i)));
    row.push(st.maxMarks > 0 ? st.grandTotal : "—", st.pct !== null ? st.pct.toFixed(2) : "—");
    return row;
  });

  const footerRow = (k: keyof Agg) => {
    const r: (string | number)[] = [...idx.map(() => ""), k.toUpperCase(), "", "", ""];
    subjects.forEach((s) => {
      if (detail) idx.forEach((i) => r.push(stats.perSubject[s].tests[i][k]));
      r.push(stats.perSubject[s].tot[k]);
    });
    idx.forEach((i) => r.push(stats.tests[i][k]));
    r.push(stats.grand[k], "");
    return r;
  };
  return { header, body, footer: [footerRow("max"), footerRow("min"), footerRow("avg")] };
}

/** Filesystem-safe export name that stays short however many papers are combined. */
export function exportBaseName(prefix: string, titles: string[]): string {
  const clean = (t: string) =>
    t.replace(/[\\/:*?"<>|]+/g, " ").trim().replace(/\s+/g, "_").slice(0, 30) || "TEST";
  const head = titles.slice(0, 2).map(clean).join("__");
  const more = titles.length > 2 ? `__plus_${titles.length - 2}_more` : "";
  return `${prefix}_${head}${more}`;
}
