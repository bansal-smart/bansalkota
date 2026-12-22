import { describe, expect, it } from "vitest";
import {
  canonicalizeRich,
  extractImageRefs,
  fingerprintQuestion,
  FINGERPRINT_VERSION,
  hashBytes,
  stableImageRef,
} from "./questionFingerprint";

const fp = (question_text: string, options: string[] = ["a", "b", "c", "d"], extra = {}) =>
  fingerprintQuestion({ question_text, options: options.map((text, id) => ({ id, text })), ...extra });

const sameStem = (...variants: string[]) => {
  const first = canonicalizeRich(variants[0]);
  for (const v of variants.slice(1)) expect(canonicalizeRich(v), v).toBe(first);
};

describe("canonicalizeRich — spellings of the same thing agree", () => {
  it("fractions: \\over, \\frac, \\dfrac, bare-token args, \\displaystyle, extra braces", () => {
    sameStem(
      "Find ${{\\sqrt 3 } \\over 2}$",
      "Find $\\frac{\\sqrt{3}}{2}$",
      "Find $\\dfrac{\\sqrt3}2$",
      "Find $\\displaystyle \\frac{ \\sqrt{ 3 } }{ 2 }$",
      "Find $$\\frac{\\sqrt{3}}{2}$$",
    );
  });

  it("superscript tags, unicode minus and LaTeX scripts", () => {
    sameStem("2.1 × 10<sup>–3</sup> m", "2.1 $\\times 10^{-3}$ m", "2.1 × $10^{-3}$ m", "2.1 &times; 10<sup>-3</sup> m".replace("&times;", "×"));
    sameStem("H<sub>2</sub>O", "$H_2O$", "$\\rm H_{2}O$");
  });

  it("degrees, function names, \\rm wrappers, numbering, trailing punctuation", () => {
    sameStem(
      "Q.1 The value of cos 30° is",
      "The value of $\\cos 30^\\circ$ is",
      "1. The value of ${\\rm{cos}}\\,30^{\\circ}$ is?",
      "Question 7: The value of $\\cos30^{\\circ}$ is :",
    );
  });

  it("delimiters, spacing commands, greek letters, entities, formatting tags", () => {
    sameStem("$\\left( x \\right)$ and α", "(x) and $\\alpha$", "<b>(x)</b> and&nbsp;<i>α</i>");
    sameStem("A &amp; B", "A & B");
    sameStem("x ≤ 5", "$x \\le 5$", "$x\\leq5$");
  });

  it("ignores OMML sentinels and zero-width characters", () => {
    sameStem("\u27EA$x^2$\u27EB is", "$x^{2}$\u200B is");
  });
});

describe("canonicalizeRich — different content stays different", () => {
  it.each([
    ["$\\frac{1}{2}$", "$\\frac{2}{1}$"],
    ["$x^2$", "$x_2$"],
    ["$\\alpha$", "$\\beta$"],
    ["$\\Delta x$", "$\\delta x$"],
    ["$\\sqrt[3]{8}$", "$\\sqrt{8}$"],
    ["0.5 kg", "05 kg"],
    ["$10^{-3}$", "$10^{3}$"],
  ])("%s ≠ %s", (a, b) => {
    expect(canonicalizeRich(a)).not.toBe(canonicalizeRich(b));
  });
});

describe("fingerprintQuestion", () => {
  it("is versioned", () => {
    expect(fp("What is x").contentHash.startsWith(`${FINGERPRINT_VERSION}:`)).toBe(true);
  });

  it("same question in different encodings → same content hash", () => {
    const a = fp("Find ${{\\sqrt 3 } \\over 2}$ of 10<sup>–3</sup>", ["$\\displaystyle {1 \\over 2}$", "(2) 3", "4", "5"]);
    const b = fp("Q.4 Find $\\frac{\\sqrt3}{2}$ of $10^{-3}$", ["$\\frac12$", "3", "4", "5"]);
    expect(a.contentHash).toBe(b.contentHash);
    expect(a.stemHash).toBe(b.stemHash);
  });

  it("option order does not matter", () => {
    expect(fp("Pick one value here", ["1", "2", "3", "4"]).contentHash).toBe(fp("Pick one value here", ["4", "3", "2", "1"]).contentHash);
  });

  it("same stem, different options → stem matches, content does not", () => {
    const a = fp("Which of the following is correct", ["p", "q", "r", "s"]);
    const b = fp("Which of the following is correct", ["w", "x", "y", "z"]);
    expect(a.stemHash).toBe(b.stemHash);
    expect(a.contentHash).not.toBe(b.contentHash);
  });

  it("picture-only questions: different pictures never collide (the 21k cropped-question bank)", () => {
    const url = (batch: string, n: number) =>
      `<p><img src="https://x.supabase.co/storage/v1/object/sign/question-images/${batch}/q${n}_stem_a.png?token=T${n}"></p>`;
    const a = fp(url("b1", 1), ["", "", "", ""]);
    const b = fp(url("b1", 2), ["", "", "", ""]);
    expect(a.contentHash).not.toBe(b.contentHash);
    // same stored file behind a different (re-signed) URL → same
    const resigned = fp(url("b1", 1).replace("token=T1", "token=OTHER"), ["", "", "", ""]);
    expect(resigned.contentHash).toBe(a.contentHash);
    expect(a.weak).toBe(false);
  });

  it("images resolved to a content hash match across uploads, placements and markers", () => {
    const sameBytes = hashBytes(new Uint8Array([1, 2, 3, 4, 5]));
    const otherBytes = hashBytes(new Uint8Array([1, 2, 3, 4, 6]));
    expect(sameBytes).not.toBe(otherBytes);
    const resolve = (map: Record<string, string>) => ({ resolveImage: (ref: string) => map[ref] });
    const opts = (["a", "b", "c", "d"] as const).map((text, id) => ({ id, text }));

    const firstUpload = fingerprintQuestion(
      { question_text: 'Find the current <img src="https://x/storage/v1/object/sign/question-images/b1/q1.png?token=1">', options: opts },
      resolve({ "https://x/storage/v1/object/sign/question-images/b1/q1.png?token=1": sameBytes }),
    );
    const reupload = fingerprintQuestion(
      { question_text: 'Find the current <img src="https://x/storage/v1/object/sign/question-images/b9/q4.png?token=2">', options: opts },
      resolve({ "https://x/storage/v1/object/sign/question-images/b9/q4.png?token=2": sameBytes }),
    );
    const separate = fingerprintQuestion(
      { question_text: "Find the current", options: opts, question_image_url: "https://y/z.png" },
      resolve({ "https://y/z.png": sameBytes }),
    );
    const marker = fingerprintQuestion(
      { question_text: 'Find the current <span data-img="im1"></span>', options: opts },
      resolve({ "marker:im1": sameBytes }),
    );
    const differentPicture = fingerprintQuestion(
      { question_text: 'Find the current <span data-img="im1"></span>', options: opts },
      resolve({ "marker:im1": otherBytes }),
    );
    const noPicture = fp("Find the current");
    expect(reupload.contentHash).toBe(firstUpload.contentHash);
    expect(separate.contentHash).toBe(firstUpload.contentHash);
    expect(marker.contentHash).toBe(firstUpload.contentHash);
    expect(differentPicture.contentHash).not.toBe(firstUpload.contentHash);
    expect(noPicture.contentHash).not.toBe(firstUpload.contentHash);
  });

  it("extractImageRefs / stableImageRef", () => {
    expect(extractImageRefs('a <img src="u1?x=1&amp;y=2"> b <span data-img="m2"></span>')).toEqual(["u1?x=1&y=2", "marker:m2"]);
    expect(stableImageRef("https://h/storage/v1/object/sign/question-images/b/q%201.png?token=abc")).toBe("path:question-images/b/q 1.png");
    expect(stableImageRef("https://cdn/x.png?v=2")).toBe("https://cdn/x.png");
  });

  it("flags low-text stems as weak", () => {
    expect(fp('<img src="https://x/1.png">').weak).toBe(false); // the picture identifies it
    expect(fp("See figure").weak).toBe(true);
    expect(fp("A ball is thrown vertically upwards with speed u").weak).toBe(false);
  });

  it("accepts plain-string options, missing options and match columns", () => {
    const a = fingerprintQuestion({ question_text: "Match the columns properly", options: ["x", "y"], match_left: [{ text: "p" }] });
    const b = fingerprintQuestion({ question_text: "Match the columns properly", options: [{ id: 0, text: "x" }, { id: 1, text: "y" }], match_left: [{ text: "q" }] });
    expect(a.contentHash).not.toBe(b.contentHash);
    expect(fingerprintQuestion({ question_text: "Numeric answer question here", options: null }).contentHash).toMatch(/^v1:/);
    expect(fingerprintQuestion({ question_text: null }).weak).toBe(true);
  });
});
