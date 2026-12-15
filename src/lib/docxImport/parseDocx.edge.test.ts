// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { parseDocxQuestionsFromHtml } from "./parseDocx";

const parse = (html: string) => parseDocxQuestionsFromHtml(html).questions;

describe("parser edge cases", () => {
  it("splits options written on one line: (1) a (2) b (3) c (4) d", () => {
    const [q] = parse(`<p>Q.1 Pick one</p><p>(1) red (2) green (3) blue (4) pink</p><p>Ans. (3)</p>`);
    expect(q.options.map((o) => o.text)).toEqual(["red", "green", "blue", "pink"]);
    expect(q.correctAnswer).toBe(2);
  });

  it("splits lettered one-line options too", () => {
    const [q] = parse(`<p>Q.1 Pick one</p><p>(A) 1 (B) 2 (C) 3 (D) 4</p><p>Ans. (B)</p>`);
    expect(q.options.map((o) => o.text)).toEqual(["1", "2", "3", "4"]);
  });

  it("does not split a number that merely appears inside an option", () => {
    const [q] = parse(
      `<p>Q.1 x</p><p>(1) between (2) and 3</p><p>(2) b</p><p>(3) c</p><p>(4) d</p><p>Ans. (1)</p>`,
    );
    expect(q.options).toHaveLength(4);
    expect(q.options[0].text).toBe("between (2) and 3");
  });

  it("accepts an option with no space after the marker: (1)5", () => {
    const [q] = parse(`<p>Q.1 x</p><p>(1)5</p><p>(2)6</p><p>(3)7</p><p>(4)8</p><p>Ans. (2)</p>`);
    expect(q.options.map((o) => o.text)).toEqual(["5", "6", "7", "8"]);
  });

  it("keeps a numbered solution step inside the solution", () => {
    const qs = parse(
      `<p>Q.1 first</p><p>(1) a</p><p>(2) b</p><p>Ans. (1)</p><p>Sol. Steps:</p><p>3. add them</p><p>Q.2 second</p><p>(1) a</p><p>(2) b</p><p>Ans. (2)</p>`,
    );
    expect(qs).toHaveLength(2);
    expect(qs[0].solutionHtml).toContain("add them");
  });

  it("reads Subtopic: and Difficulty: lines for the question that follows", () => {
    const qs = parse(
      `<p>Topic: Kinematics</p><p>Subtopic: Projectile</p><p>Difficulty: Hard</p><p>Q.1 x</p><p>(1) a</p><p>(2) b</p><p>Ans. (1)</p>` +
        `<p>Q.2 y</p><p>(1) a</p><p>(2) b</p><p>Ans. (2)</p>`,
    );
    expect(qs[0].topic).toBe("Kinematics");
    expect(qs[0].subtopic).toBe("Projectile");
    expect(qs[0].difficulty).toBe("hard");
  });

  it("decodes entities so & and < are stored as typed", () => {
    const [q] = parse(`<p>Q.1 Using I &amp; II, is a &lt; b?</p><p>(1) yes</p><p>(2) no</p><p>Ans. (1)</p>`);
    expect(q.stemHtml).toBe("Using I & II, is a < b?");
  });

  it("keeps bold / italic / underline in a hint instead of flattening it", () => {
    const [q] = parse(
      `<p>Q.1 x</p><p>(1) a</p><p>(2) b</p><p>Ans. (1)</p><p>Sol. <em>Remember</em> the <strong>rule</strong> and <u>units</u></p>`,
    );
    expect(q.solutionHtml).toBe("<i>Remember</i> the <b>rule</b> and <u>units</u>");
  });

  it("removes tags that Word put inside an equation", () => {
    const [q] = parse(`<p>Q.1 Find $x<sub>1</sub> + <em>y</em>$</p><p>(1) a</p><p>(2) b</p><p>Ans. (1)</p>`);
    expect(q.stemHtml).toBe("Find $x_{1} + y$");
  });

  it("flags more than four options instead of silently dropping one", () => {
    const r = parseDocxQuestionsFromHtml(
      `<p>Q.1 x</p><p>(1) a</p><p>(2) b</p><p>(3) c</p><p>(4) d</p><p>(A) e</p><p>Ans. (1)</p>`,
    );
    expect(r.warnings.join(" ")).toMatch(/only the first 4/);
  });

  it("flags an answer that points past the last option", async () => {
    const { validateQuestion } = await import("./validate");
    const [q] = parse(`<p>Q.1 x</p><p>(1) a</p><p>(2) b</p><p>Ans. (4)</p>`);
    expect(validateQuestion(q).some((i) => i.blocking)).toBe(true);
  });

  it("does not choke on an empty document", () => {
    expect(parse("")).toEqual([]);
  });
});
