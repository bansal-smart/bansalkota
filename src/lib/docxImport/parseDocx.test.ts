// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { docxBufferToHtml, parseDocxQuestionsFromHtml } from "./parseDocx";
import { validateQuestion } from "./validate";

const load = async () => {
  const buf = readFileSync(resolve(__dirname, "__fixtures__/physics-inject.docx"));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  const { html, warnings } = await docxBufferToHtml(ab);
  return parseDocxQuestionsFromHtml(html, warnings);
};

describe("physics sample .docx", () => {
  it("parses every question with 4 options and an answer", async () => {
    const r = await load();
    expect(r.questions.length).toBe(10);
    for (const q of r.questions) {
      expect(q.options.length, `Q${q.number} options`).toBe(4);
      expect(q.correctAnswer, `Q${q.number} answer`).not.toBeNull();
    }
  });

  it("keeps superscripts as storage tags, not literal HTML or lost text", async () => {
    const r = await load();
    const q2 = r.questions.find((q) => q.number === 2)!;
    expect(q2.stemHtml).toContain("10<sup>–3</sup>");
    expect(q2.stemHtml).not.toContain("&lt;");
  });

  it("maps Symbol-font characters and leaves no private-use boxes", async () => {
    const r = await load();
    const q3 = r.questions.find((q) => q.number === 3)!;
    expect(q3.options[0].text).toContain("∝");
    const all = JSON.stringify(r.questions);
    expect(/[-]/.test(all)).toBe(false);
  });

  it("turns inline $$…$$ in an option into inline math", async () => {
    const r = await load();
    const q3 = r.questions.find((q) => q.number === 3)!;
    expect(q3.options[2].text).not.toContain("$$");
  });

  it("every question passes validation with no errors", async () => {
    const r = await load();
    for (const q of r.questions) {
      const errs = validateQuestion(q).filter((i) => i.level === "error");
      expect(errs, `Q${q.number}: ${JSON.stringify(errs)}`).toEqual([]);
    }
  });

  it("captures the original Word paragraphs for the side-by-side view", async () => {
    const r = await load();
    expect(r.questions[0].sourceHtml).toContain("Find the value of cos 300");
  });
});
