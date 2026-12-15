import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ommlToLatex, rewriteOmmlInXml, OMML_OPEN, OMML_CLOSE } from "./omml";

const r = (t: string) => `<m:r><m:t>${t}</m:t></m:r>`;
const e = (inner: string) => `<m:e>${inner}</m:e>`;

describe("ommlToLatex", () => {
  it("fraction", () => {
    expect(ommlToLatex(`<m:f><m:num>${r("a")}</m:num><m:den>${r("b")}</m:den></m:f>`)).toBe("\\frac{a}{b}");
  });
  it("power and subscript", () => {
    expect(ommlToLatex(`<m:sSup>${e(r("x"))}<m:sup>${r("2")}</m:sup></m:sSup>`)).toBe("{x}^{2}");
    expect(ommlToLatex(`<m:sSub>${e(r("v"))}<m:sub>${r("0")}</m:sub></m:sSub>`)).toBe("{v}_{0}");
  });
  it("square root and nth root", () => {
    expect(ommlToLatex(`<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/>${e(r("x"))}</m:rad>`)).toBe("\\sqrt{x}");
    expect(ommlToLatex(`<m:rad><m:deg>${r("3")}</m:deg>${e(r("x"))}</m:rad>`)).toBe("\\sqrt[3]{x}");
  });
  it("log with a base, and trig functions", () => {
    const log = `<m:func><m:fName><m:sSub>${e(r("log"))}<m:sub>${r("2")}</m:sub></m:sSub></m:fName>${e(r("x"))}</m:func>`;
    expect(ommlToLatex(log)).toContain("\\log");
    expect(ommlToLatex(log)).toContain("_{2}");
    const sin = `<m:func><m:fName>${r("sin")}</m:fName>${e(r("θ"))}</m:func>`;
    expect(ommlToLatex(sin)).toBe("\\sin \\theta");
  });
  it("brackets", () => {
    expect(ommlToLatex(`<m:d>${e(r("a+b"))}</m:d>`)).toBe("\\left( a+b \\right)");
  });
  it("sum with limits", () => {
    const s = `<m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub>${r("i=1")}</m:sub><m:sup>${r("n")}</m:sup>${e(r("i"))}</m:nary>`;
    expect(ommlToLatex(s)).toBe("\\sum_{i=1}^{n} i");
  });
  it("maps unicode symbols", () => {
    expect(ommlToLatex(r("2×3"))).toBe("2\\times 3");
    expect(ommlToLatex(r("α≤β"))).toBe("\\alpha \\le \\beta");
  });
  it("keeps raw LaTeX that authoring tools typed into the equation", () => {
    expect(ommlToLatex(r("\\frac{1}{2}"))).toBe("\\frac{1}{2}");
  });
  it("escapes characters that would break the TeX", () => {
    expect(ommlToLatex(r("50%"))).toBe("50\\%");
  });
});

describe("rewriteOmmlInXml", () => {
  it("swaps equations for marked $latex$ text and counts them", () => {
    const warnings: string[] = [];
    const xml = `<w:p><m:oMath><m:f><m:num>${r("1")}</m:num><m:den>${r("2")}</m:den></m:f></m:oMath></w:p>`;
    const out = rewriteOmmlInXml(xml, warnings);
    expect(out).toContain(`${OMML_OPEN}$\\frac{1}{2}$${OMML_CLOSE}`);
    expect(out).not.toContain("<m:oMath");
    expect(warnings.join()).toContain("1 inline");
  });
  it("display equations use $$", () => {
    const xml = `<m:oMathPara><m:oMath>${r("x")}</m:oMath></m:oMathPara>`;
    expect(rewriteOmmlInXml(xml)).toContain("$$x$$");
  });
});

describe("edge-function copy", () => {
  it("is identical to the client file (run `node scripts/sync-omml.mjs` if this fails)", () => {
    const a = readFileSync(resolve(__dirname, "omml.ts"), "utf8");
    const b = readFileSync(resolve(__dirname, "../../../supabase/functions/_shared/omml.ts"), "utf8");
    expect(b).toBe(a);
  });
});
