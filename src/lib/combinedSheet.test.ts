import { describe, it, expect } from "vitest";
import {
  MAX_COMBINED_TESTS,
  buildCombinedStudents,
  buildSheetData,
  collectSubjects,
  combinedRankText,
  computeStats,
  exportBaseName,
  paperRankText,
  parseCombinedSlugs,
  subjectTotal,
  type CombinedSheetRow,
} from "./combinedSheet";

const A = "aaaa";
const B = "bbbb";
const C = "cccc";

const cell = (status: "present" | "absent", score: number | null, subjects: Record<string, number>, rank: number | null) => ({
  status, total_score: score, subjects, rank,
});

const row = (over: Partial<CombinedSheetRow>): CombinedSheetRow => ({
  merge_key: "R:1", user_id: "u1", roll_number: "1", full_name: "Asha", batch_name: null, batch_code: "B1",
  per_test: {}, rank_combined: null, grand_total: 0, max_marks: 0, pct: null, ...over,
});

describe("parseCombinedSlugs", () => {
  it("puts the primary first and accepts comma lists and repeated params", () => {
    expect(parseCombinedSlugs("t1", ["t2,t3", "t4"]).slugs).toEqual(["t1", "t2", "t3", "t4"]);
  });
  it("keeps the old single ?with= link working", () => {
    expect(parseCombinedSlugs("t1", ["t2"]).slugs).toEqual(["t1", "t2"]);
  });
  it("drops blanks, whitespace and duplicates (including the primary)", () => {
    expect(parseCombinedSlugs("t1", [" t2 ,, t1,t2 ,"]).slugs).toEqual(["t1", "t2"]);
  });
  it("caps the number of papers and reports truncation", () => {
    const many = Array.from({ length: 15 }, (_, i) => `x${i}`).join(",");
    const r = parseCombinedSlugs("t1", [many]);
    expect(r.slugs).toHaveLength(MAX_COMBINED_TESTS);
    expect(r.truncated).toBe(true);
  });
  it("returns no slugs without a primary and no partners", () => {
    expect(parseCombinedSlugs(undefined, []).slugs).toEqual([]);
  });
});

describe("buildCombinedStudents", () => {
  const ids = [A, B, C];

  it("aligns per-paper cells with the test order and tolerates missing papers", () => {
    const [s] = buildCombinedStudents([
      row({
        per_test: { [B]: cell("present", 40, { Physics: 40 }, 2), [A]: cell("absent", null, {}, null) },
        rank_combined: 3, grand_total: "40", max_marks: "100", pct: "40.00",
      }),
    ], ids);
    expect(s.cells[0]?.status).toBe("absent");
    expect(s.cells[1]?.total_score).toBe(40);
    expect(s.cells[2]).toBeUndefined();
    expect(paperRankText(s, 0)).toBe("ABS");
    expect(paperRankText(s, 1)).toBe("2");
    expect(paperRankText(s, 2)).toBe("—");
    expect(s.grandTotal).toBe(40);
    expect(s.pct).toBe(40);
  });

  it("ABS combined rank and no percentage when absent everywhere", () => {
    const [s] = buildCombinedStudents([
      row({ per_test: { [A]: cell("absent", null, {}, null), [B]: cell("absent", null, {}, null) } }),
    ], ids);
    expect(combinedRankText(s)).toBe("ABS");
    expect(s.pct).toBeNull();
    expect(s.maxMarks).toBe(0);
  });

  it("ignores duplicate merge keys and non-numeric garbage", () => {
    const out = buildCombinedStudents([
      row({ merge_key: "R:9", per_test: { [A]: cell("present", "x" as any, { Physics: "oops" as any }, null) } }),
      row({ merge_key: "R:9" }),
    ], ids);
    expect(out).toHaveLength(1);
    expect(out[0].cells[0]?.total_score).toBe(0);
    expect(out[0].cells[0]?.subjects.Physics).toBe(0);
  });

  it("handles null/undefined input", () => {
    expect(buildCombinedStudents(undefined as any, ids)).toEqual([]);
  });
});

describe("subjects, totals and stats", () => {
  const ids = [A, B, C];
  const students = buildCombinedStudents([
    row({
      merge_key: "R:1", rank_combined: 1, grand_total: 150, max_marks: 300, pct: 50,
      per_test: {
        [A]: cell("present", 100, { Physics: 60, Chemistry: 40 }, 1),
        [B]: cell("absent", null, {}, null),
        [C]: cell("present", 50, { Physics: 20, Chemistry: 30 }, 2),
      },
    }),
    row({
      merge_key: "R:2", rank_combined: 2, grand_total: 40, max_marks: 100, pct: 40,
      per_test: { [A]: cell("present", 40, { Physics: 10, Chemistry: 30 }, 2) },
    }),
    row({ merge_key: "R:3", per_test: { [A]: cell("absent", null, {}, null) } }),
  ], ids);

  it("sums subjects only over papers the student sat", () => {
    expect(subjectTotal(students[0], "Physics")).toBe(80);
    expect(subjectTotal(students[1], "Physics")).toBe(10);
    expect(subjectTotal(students[2], "Physics")).toBeNull();
  });

  it("collects subjects in canonical order from tests and rows", () => {
    expect(collectSubjects([["Chemistry"], null], students)).toEqual(["Physics", "Chemistry"]);
  });

  it("computes per-paper, per-subject and grand stats ignoring absentees", () => {
    const stats = computeStats(students, ["Physics", "Chemistry"], 3);
    expect(stats.tests[0]).toEqual({ max: 100, min: 40, avg: 70 });
    expect(stats.tests[1]).toEqual({ max: 0, min: 0, avg: 0 }); // nobody present
    expect(stats.perSubject.Physics.tests[2]).toEqual({ max: 20, min: 20, avg: 20 });
    expect(stats.perSubject.Physics.tot).toEqual({ max: 80, min: 10, avg: 45 });
    expect(stats.grand).toEqual({ max: 150, min: 40, avg: 95 });
  });

  it("does not blow up on an empty roster", () => {
    const stats = computeStats([], ["Physics"], 2);
    expect(stats.grand).toEqual({ max: 0, min: 0, avg: 0 });
  });
});

describe("buildSheetData", () => {
  const ids = [A, B];
  const students = buildCombinedStudents([
    row({
      rank_combined: 1, grand_total: 150, max_marks: 200, pct: 75,
      per_test: {
        [A]: cell("present", 100, { Physics: 100 }, 1),
        [B]: cell("present", 50, { Physics: 50 }, 1),
      },
    }),
  ], ids);
  const stats = computeStats(students, ["Physics"], 2);

  it("detailed layout: every header, body and footer row has the same width", () => {
    const { header, body, footer } = buildSheetData(students, ["Physics"], 2, stats, true);
    expect(header).toEqual([
      "RANK P1", "RANK P2", "RANK COMB", "ROLL NO", "NAME", "BATCH",
      "PHYSI 1", "PHYSI 2", "PHYSI TOT", "TOTAL 1", "TOTAL 2", "GRAND TOTAL", "%AGE",
    ]);
    expect(body[0]).toHaveLength(header.length);
    footer.forEach((f) => expect(f).toHaveLength(header.length));
    expect(body[0].slice(6, 9)).toEqual(["100", "50", 150]);
  });

  it("compact layout drops per-paper subject cells and stays aligned (5 papers)", () => {
    const five = ["a", "b", "c", "d", "e"];
    const stu = buildCombinedStudents([
      row({ rank_combined: 1, grand_total: 10, max_marks: 100, pct: 10, per_test: { a: cell("present", 10, { Physics: 10 }, 1) } }),
    ], five);
    const st = computeStats(stu, ["Physics"], 5);
    const { header, body, footer } = buildSheetData(stu, ["Physics"], 5, st, false);
    expect(header).toHaveLength(5 + 1 + 3 + 1 + 5 + 2);
    expect(body[0]).toHaveLength(header.length);
    footer.forEach((f) => expect(f).toHaveLength(header.length));
    expect(body[0][0]).toBe("1");
    expect(body[0][1]).toBe("—"); // not on paper 2's roster at all
  });
});

describe("exportBaseName", () => {
  it("strips filesystem-unsafe characters and stays short for many papers", () => {
    const n = exportBaseName("COMBINED", ["JEE/Adv: Paper 1?", "Paper 2", "P3", "P4"]);
    expect(n).not.toMatch(/[\\/:*?"<>|]/);
    expect(n).toContain("plus_2_more");
    expect(n.length).toBeLessThan(100);
  });
  it("falls back for empty titles", () => {
    expect(exportBaseName("COMBINED", ["???", "x"])).toContain("TEST");
  });
});
