import { describe, expect, it } from "vitest";
import { currentAcademicYearYY, exampleRoll, normalizeRoll, validateRollShape } from "./rollNumber";

describe("normalizeRoll", () => {
  it("strips whitespace (incl. NBSP/zero-width) and upper-cases", () => {
    expect(normalizeRoll(" kolh 0001\u00a0")).toBe("KOLH0001");
    expect(normalizeRoll("16026001\u200b")).toBe("16026001");
  });
  it("returns null for blank / nullish", () => {
    expect(normalizeRoll("   ")).toBeNull();
    expect(normalizeRoll(null)).toBeNull();
    expect(normalizeRoll(undefined)).toBeNull();
  });
  it("treats variants of one roll as equal", () => {
    expect(normalizeRoll("kolh0001")).toBe(normalizeRoll("KOLH0001 "));
  });
});

describe("currentAcademicYearYY", () => {
  it("rolls over in April (IST)", () => {
    expect(currentAcademicYearYY(new Date("2026-12-18T10:00:00Z"))).toBe("26");
    expect(currentAcademicYearYY(new Date("2027-01-10T10:00:00Z"))).toBe("26");
    expect(currentAcademicYearYY(new Date("2027-03-31T19:00:00Z"))).toBe("27"); // already Apr 1 in IST
    expect(currentAcademicYearYY(new Date("2027-04-02T10:00:00Z"))).toBe("27");
  });
});

describe("validateRollShape", () => {
  it("accepts blank (auto-assign) and legacy rolls with no prefix", () => {
    expect(validateRollShape("", "160")).toBeNull();
    expect(validateRollShape("1001", null)).toBeNull();
    expect(validateRollShape("BLR010001", null)).toBeNull();
  });
  it("accepts a roll in the centre's own range", () => {
    expect(validateRollShape("16026001", "160")).toBeNull();
    expect(validateRollShape(" 16026999 ", "160")).toBeNull();
  });
  it("rejects another centre's prefix, bad length and serial 000", () => {
    expect(validateRollShape("16126001", "160")).toMatch(/must be 160/);
    expect(validateRollShape("1602601", "160")).toMatch(/must be 160/);
    expect(validateRollShape("16026000", "160")).toMatch(/Serial/);
  });
  it("rejects spreadsheet-mangled numbers and odd characters", () => {
    expect(validateRollShape("1.6026E+7", "160")).toMatch(/spreadsheet/);
    expect(validateRollShape("16026001.0", null)).toMatch(/spreadsheet/);
    expect(validateRollShape("12#4", null)).toMatch(/only letters/);
  });
});

describe("exampleRoll", () => {
  it("builds prefix + year + 001", () => {
    expect(exampleRoll("160", new Date("2026-12-18T10:00:00Z"))).toBe("16026001");
  });
});
