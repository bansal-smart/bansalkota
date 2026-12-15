// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { docxBufferToHtml, parseDocxQuestionsFromHtml } from "@/lib/docxImport/parseDocx";
import { validateQuestion } from "@/lib/docxImport/validate";
import ImportQuestionCard, { type ImportItem } from "./ImportQuestionCard";
import { resolveImportOptionStyle, missingRequired, emptySetup, parseMarks, parseTags } from "./importSetup";

const loadItems = async (): Promise<ImportItem[]> => {
  const buf = readFileSync(resolve(__dirname, "../../lib/docxImport/__fixtures__/physics-inject.docx"));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  const { html } = await docxBufferToHtml(ab);
  return parseDocxQuestionsFromHtml(html).questions.map((q, i) => ({ ...q, uid: `u${i}` }));
};

const noop = vi.fn();

describe("ImportQuestionCard (side by side)", () => {
  it("shows the Word text and the student view, with the right option labels", async () => {
    const items = await loadItems();
    const q = items.find((x) => x.number === 2)!;
    const { container } = render(
      <ImportQuestionCard
        q={q}
        index={1}
        issues={validateQuestion(q)}
        reviewed={false}
        optionStyle="numeric"
        onToggleReviewed={noop}
        onEdit={noop}
        onRemove={noop}
        onTypeChange={noop}
      />,
    );
    expect(screen.getByLabelText("As written in Word")).toBeTruthy();
    expect(screen.getByLabelText("As students will see it")).toBeTruthy();
    // NEET style → 1. 2. 3. 4.
    const student = screen.getByLabelText("As students will see it");
    expect(student.textContent).toContain("1.");
    expect(student.textContent).toContain("4.");
    // the superscript is rendered, not printed as a tag
    expect(student.querySelector("sup")?.textContent).toBe("–3");
    expect(container.textContent).not.toContain("<sup>");
    // Word side shows the original paragraphs, including the Answer line
    expect(screen.getByLabelText("As written in Word").textContent).toContain("Ans.");
  });

  it("uses A B C D for JEE style", async () => {
    const items = await loadItems();
    const q = items[0];
    render(
      <ImportQuestionCard
        q={q}
        index={0}
        issues={[]}
        reviewed
        optionStyle="alpha"
        onToggleReviewed={noop}
        onEdit={noop}
        onRemove={noop}
        onTypeChange={noop}
      />,
    );
    const student = screen.getByLabelText("As students will see it");
    expect(student.textContent).toContain("A.");
    expect(student.textContent).toContain("D.");
    // Q1's answer is (4) → D
    expect(screen.getByText("D", { selector: "span.font-semibold" })).toBeTruthy();
  });
});

describe("import setup rules", () => {
  it("NEET → numeric, JEE → alpha, explicit choice wins", () => {
    expect(resolveImportOptionStyle({ choice: "auto", stream: "NEET" })).toBe("numeric");
    expect(resolveImportOptionStyle({ choice: "auto", stream: "JEE" })).toBe("alpha");
    expect(resolveImportOptionStyle({ choice: "auto", stream: "Foundation" })).toBe("alpha");
    expect(resolveImportOptionStyle({ choice: "alpha", stream: "NEET" })).toBe("alpha");
    expect(resolveImportOptionStyle({ choice: "auto", testStyle: "numeric", stream: "JEE" })).toBe("numeric");
    expect(resolveImportOptionStyle({ choice: "auto", stream: "", detected: "numeric" })).toBe("numeric");
    expect(resolveImportOptionStyle({ choice: "auto", stream: "" })).toBe("alpha");
  });

  it("requires subject, class and stream", () => {
    expect(missingRequired(emptySetup())).toEqual(["Subject", "Class", "Stream"]);
    expect(missingRequired(emptySetup({ subject: "Physics", classLevel: "XI", stream: "JEE" }))).toEqual([]);
  });

  it("parses marks and tags defensively", () => {
    expect(parseMarks("", false)).toBeNull();
    expect(parseMarks("abc", false)).toBeNull();
    expect(parseMarks("1", true)).toBe(-1);
    expect(parseMarks("-1", true)).toBe(-1);
    expect(parseMarks("4", false)).toBe(4);
    expect(parseMarks("9999", false)).toBeNull();
    expect(parseTags(" PYQ 2023 , PYQ 2023, ,HC Verma ")).toEqual(["PYQ 2023", "HC Verma"]);
  });
});
