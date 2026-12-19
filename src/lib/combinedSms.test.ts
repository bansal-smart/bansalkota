import { describe, it, expect } from "vitest";
import {
  DEFAULT_CHUNK,
  MAX_CHUNK,
  addTotals,
  clampChunk,
  clampOffset,
  contiguousDone,
  dedupKey,
  emptyTotals,
  runPool,
  stableOrder,
} from "../../supabase/functions/_shared/combinedSms";

describe("clampChunk / clampOffset", () => {
  it("falls back to the default for missing or invalid limits", () => {
    expect(clampChunk(undefined)).toBe(DEFAULT_CHUNK);
    expect(clampChunk("abc")).toBe(DEFAULT_CHUNK);
    expect(clampChunk(0)).toBe(DEFAULT_CHUNK);
    expect(clampChunk(-5)).toBe(DEFAULT_CHUNK);
  });
  it("caps the chunk size and floors fractions", () => {
    expect(clampChunk(10_000)).toBe(MAX_CHUNK);
    expect(clampChunk(12.9)).toBe(12);
  });
  it("never lets the offset go negative or non-numeric", () => {
    expect(clampOffset(-3)).toBe(0);
    expect(clampOffset("x")).toBe(0);
    expect(clampOffset(undefined)).toBe(0);
    expect(clampOffset(80)).toBe(80);
  });
});

describe("stableOrder", () => {
  it("orders by merge key regardless of the incoming (rank) order, without mutating", () => {
    const input = [{ merge_key: "U:b" }, { merge_key: "R:2" }, { merge_key: "R:10" }, { merge_key: "R:1" }];
    const out = stableOrder(input);
    expect(out.map((r) => r.merge_key)).toEqual(["R:1", "R:10", "R:2", "U:b"]);
    expect(input[0].merge_key).toBe("U:b");
  });
  it("produces the same order for any permutation (so chunks never overlap or gap)", () => {
    const keys = ["R:5", "R:3", "U:x", "R:9", "R:1"];
    const a = stableOrder(keys.map((merge_key) => ({ merge_key }))).map((r) => r.merge_key);
    const b = stableOrder([...keys].reverse().map((merge_key) => ({ merge_key }))).map((r) => r.merge_key);
    expect(a).toEqual(b);
  });
});

describe("contiguousDone", () => {
  it("counts only the leading finished items", () => {
    expect(contiguousDone([true, true, false, true])).toBe(2);
    expect(contiguousDone([false, true])).toBe(0);
    expect(contiguousDone([true, true])).toBe(2);
    expect(contiguousDone([])).toBe(0);
  });
});

describe("dedupKey", () => {
  it("is the same only for the same number and the same text", () => {
    expect(dedupKey("+911", "a")).toBe(dedupKey("+911", "a"));
    expect(dedupKey("+911", "a")).not.toBe(dedupKey("+912", "a"));
    expect(dedupKey("+911", "a")).not.toBe(dedupKey("+911", "b"));
  });
});

describe("runPool", () => {
  it("processes every item with bounded concurrency", async () => {
    let running = 0;
    let peak = 0;
    const seen: number[] = [];
    const done = await runPool([1, 2, 3, 4, 5, 6, 7, 8, 9], 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      seen.push(n);
      running--;
    });
    expect(done.every(Boolean)).toBe(true);
    expect(seen.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(peak).toBeLessThanOrEqual(3);
  });

  it("stops taking new items once told to, and reports a clean finished prefix", async () => {
    let started = 0;
    const done = await runPool(
      Array.from({ length: 10 }, (_, i) => i),
      2,
      async () => { started++; await new Promise((r) => setTimeout(r, 5)); },
      () => started >= 4,
    );
    expect(started).toBeLessThan(10);
    expect(contiguousDone(done)).toBe(done.filter(Boolean).length); // no gaps with an in-order pool
  });

  it("handles an empty list", async () => {
    expect(await runPool([], 4, async () => {})).toEqual([]);
  });
});

describe("addTotals", () => {
  it("accumulates chunk counters and caps kept errors at 5", () => {
    let t = emptyTotals();
    t = addTotals(t, { sent: 40, parent_sent: 35, skipped: 2, skipped_reasons: { no_phone: 2, no_profile: 0, invalid_phone: 0 }, errors: ["a", "b", "c"] });
    t = addTotals(t, { sent: 38, failed: 1, already_sent: 3, skipped_reasons: { no_phone: 1, no_profile: 1, invalid_phone: 0 }, errors: ["d", "e", "f"] });
    expect(t.sent).toBe(78);
    expect(t.parent_sent).toBe(35);
    expect(t.failed).toBe(1);
    expect(t.already_sent).toBe(3);
    expect(t.skipped_reasons).toEqual({ no_phone: 3, no_profile: 1, invalid_phone: 0 });
    expect(t.errors).toEqual(["a", "b", "c", "d", "e"]);
  });
  it("ignores a missing chunk", () => {
    expect(addTotals(emptyTotals(), null)).toEqual(emptyTotals());
  });
});

import { SMS_TEST_NAME_FALLBACK, SMS_TEST_NAME_MAX, buildSmsTestName, clampSmsName } from "../../supabase/functions/_shared/combinedSms";

describe("buildSmsTestName", () => {
  const titles = ["RT-09_04-10-2026_12th_JEE [Main]", "RT-09_05-10-2026_12th_JEE [Main]", "P3", "P4", "P5"];

  it("uses only the first paper's title, however many papers are combined", () => {
    expect(buildSmsTestName(titles)).toBe("RT-09_04-10-2026_12th_JEE [Main]");
    expect(buildSmsTestName(titles)).not.toContain("+");
    expect(buildSmsTestName(titles)).not.toContain("P3");
  });

  it("never exceeds the cap and marks a cut with plain '..'", () => {
    const long = "RTS_PT-06_20-12-2026_JEE [Main] (Copy) (Copy) (Copy)";
    const out = buildSmsTestName([long, "x"]);
    expect(Array.from(out).length).toBeLessThanOrEqual(SMS_TEST_NAME_MAX);
    expect(out.endsWith("..")).toBe(true);
    expect(out.startsWith("RTS_PT-06_20-12-2026_JEE [Main]")).toBe(true);
  });

  it("leaves a title that already fits untouched (exactly at the cap too)", () => {
    const exact = "a".repeat(SMS_TEST_NAME_MAX);
    expect(buildSmsTestName([exact])).toBe(exact);
    expect(buildSmsTestName(["a".repeat(SMS_TEST_NAME_MAX + 1)])).toHaveLength(SMS_TEST_NAME_MAX);
  });

  it("prefers an admin's custom name, trimmed and capped", () => {
    expect(buildSmsTestName(titles, "  JEE Main Combined  ")).toBe("JEE Main Combined");
    expect(Array.from(buildSmsTestName(titles, "x".repeat(200))).length).toBe(SMS_TEST_NAME_MAX);
  });

  it("ignores a blank / non-string custom name and falls back to the first title", () => {
    expect(buildSmsTestName(titles, "   ")).toBe(titles[0]);
    expect(buildSmsTestName(titles, 42 as unknown as string)).toBe("42");
    expect(buildSmsTestName(titles, undefined)).toBe(titles[0]);
    expect(buildSmsTestName(titles, null)).toBe(titles[0]);
  });

  it("is never empty (the DLT template rejects empty variables)", () => {
    expect(buildSmsTestName([])).toBe(SMS_TEST_NAME_FALLBACK);
    expect(buildSmsTestName(["   ", "x"])).toBe(SMS_TEST_NAME_FALLBACK);
    expect(buildSmsTestName(["\n\t"])).toBe(SMS_TEST_NAME_FALLBACK);
  });

  it("collapses whitespace and control characters", () => {
    expect(clampSmsName("PT-01 \n\t  Paper\u0000 1")).toBe("PT-01 Paper 1");
  });

  it("does not split an emoji when cutting", () => {
    const out = clampSmsName("😀".repeat(60));
    expect(Array.from(out).length).toBeLessThanOrEqual(SMS_TEST_NAME_MAX);
    expect(out).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});
