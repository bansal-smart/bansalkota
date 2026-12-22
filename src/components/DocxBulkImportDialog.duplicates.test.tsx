// @vitest-environment jsdom
// End-to-end (UI + save) test of duplicate detection in the Word import, with a
// fake Supabase client: parse → bank lookup → pop-up → skip → what gets inserted.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import type { ParsedDocxQuestion, ParseResult } from "@/lib/docxImport/parseDocx";
import { fingerprintQuestion } from "@/lib/questionFingerprint";

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  bank: [] as Row[],
  inserted: {} as Record<string, Row[]>,
  result: null as unknown as ParseResult,
}));

vi.mock("@/integrations/supabase/client", () => {
  const resolve = (table: string, ops: [string, unknown[]][]) => {
    const insert = ops.find(([op]) => op === "insert");
    if (insert) {
      const rows = ([] as Row[]).concat(insert[1][0] as Row[]);
      (db.inserted[table] ??= []).push(...rows);
      if (table === "question_import_batches") return { data: { id: "batch-1" }, error: null };
      return { data: rows, error: null, count: rows.length };
    }
    if (ops.some(([op]) => op === "update")) return { data: null, error: null };
    const filter = ops.find(([op]) => op === "in");
    if (table === "question_bank" && filter) {
      const [col, values] = filter[1] as [string, string[]];
      return { data: db.bank.filter((r) => values.includes(r[col] as string)), error: null };
    }
    return { data: [], error: null, count: 0 };
  };
  const builder = (table: string) => {
    const ops: [string, unknown[]][] = [];
    const b: Record<string, unknown> = new Proxy(
      {},
      {
        get(_t, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) =>
              Promise.resolve(resolve(table, ops)).then(ok, bad);
          }
          return (...args: unknown[]) => {
            ops.push([prop, args]);
            return b;
          };
        },
      },
    );
    return b;
  };
  return { supabase: { from: (t: string) => builder(t) } };
});

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "user-1" } }) }));

vi.mock("@/lib/docxImport/parseDocx", async (orig) => ({
  ...(await orig<typeof import("@/lib/docxImport/parseDocx")>()),
  parseDocxQuestionsRemote: vi.fn(async () => db.result),
}));

vi.mock("@/lib/docxImport/uploadImages", async (orig) => ({
  ...(await orig<typeof import("@/lib/docxImport/uploadImages")>()),
  uploadParsedImages: vi.fn(async () => ({ failed: 0 })),
}));

vi.mock("@/lib/tests/syncTestStats", () => ({ syncTestStats: vi.fn(async () => undefined) }));

import DocxBulkImportDialog from "./DocxBulkImportDialog";

const q = (number: number, stemHtml: string, options: string[]): ParsedDocxQuestion => ({
  number,
  type: "mcq-single",
  stemHtml,
  stemText: stemHtml,
  options: options.map((text, id) => ({ id, text })),
  images: [],
  correctAnswer: 0,
  correctRaw: "1",
  sourceHtml: `<p>${stemHtml}</p>`,
});

const bankRow = (id: string, question_text: string, options: string[]): Row => {
  const row = { id, subject: "Physics", topic: "Units", class_level: "XI", stream: "NEET", question_type: "mcq-single",
    question_text, question_image_url: null, options: options.map((text, i) => ({ id: i, text })), created_at: "2026-11-02T10:00:00Z" };
  const f = fingerprintQuestion(row);
  return { ...row, content_hash: f.contentHash, stem_hash: f.stemHash };
};

const upload = async () => {
  render(
    <DocxBulkImportDialog open onClose={vi.fn()} onImported={vi.fn()} defaultSubject="Physics" defaultClassLevel="XI" examPattern="neet" />,
  );
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(["x"], "paper.docx")] } });
};

beforeEach(() => {
  localStorage.clear();
  db.inserted = {};
  // In the bank, written differently from the Word file (\frac vs \over, ^{} vs <sup>, plain vs $…$).
  db.bank = [
    bankRow("bank-1", "Find the value of $\\frac{\\sqrt{3}}{2}$ times $10^{-3}$", ["1", "2", "3", "4"]),
    bankRow("bank-2", "Which of the following statements about friction is correct", ["p", "q", "r", "s"]),
  ];
  db.result = {
    questions: [
      q(1, "Find the value of ${{\\sqrt 3 } \\over 2}$ times 10<sup>–3</sup>", ["$1$", "$2$", "$3$", "$4$"]),
      q(2, "A ball is thrown upward with speed u. Find the maximum height", ["a", "b", "c", "d"]),
      q(3, "A ball is thrown upward with speed u. Find the maximum height", ["a", "b", "c", "d"]),
      q(4, "Which of the following statements about friction is correct?", ["w", "x", "y", "z"]),
    ],
    warnings: [],
    totalImages: 0,
    detectedOptionStyle: "numeric",
  };
});

describe("Word import — duplicate detection", () => {
  it("pops up the duplicates, skips them by default and does not insert them again", async () => {
    await upload();

    const popup = await screen.findByRole("alertdialog", { name: "Duplicate questions found" });
    expect(within(popup).getByText("1 of 4 questions is already in the Question Bank")).toBeTruthy();
    expect(within(popup).getByText(/1 repeated within this file/)).toBeTruthy();
    expect(within(popup).getByText(/1 with the same question text but different options/)).toBeTruthy();
    fireEvent.click(within(popup).getByRole("button", { name: "Skip duplicates" }));

    // Q1 (in bank) and Q3 (repeat of Q2) skipped; Q4 (options differ) still imported.
    expect(screen.getByText("Already in the Question Bank")).toBeTruthy();
    expect(screen.getByText("Repeated in this file — same as question #2")).toBeTruthy();
    const importBtn = screen.getByRole("button", { name: /Import 2 questions/ });

    fireEvent.click(importBtn);
    const confirm = await screen.findByRole("alertdialog", { name: "Confirm import" });
    expect(within(confirm).getByText(/2 duplicates will not be added to the Question Bank/)).toBeTruthy();
    fireEvent.click(within(confirm).getByRole("button", { name: "Import anyway" }));

    await waitFor(() => expect(db.inserted.question_bank?.length).toBe(2));
    const saved = db.inserted.question_bank;
    expect(saved.map((r) => r.question_text)).toEqual([
      "A ball is thrown upward with speed u. Find the maximum height",
      "Which of the following statements about friction is correct?",
    ]);
    for (const r of saved) expect(String(r.content_hash)).toMatch(/^v1:/);
    expect(await screen.findByText(/2 duplicates were not added again to the Question Bank/)).toBeTruthy();
  });

  it("pushing into a test: bank duplicates still go into the test, in-file repeats go nowhere", async () => {
    render(
      <DocxBulkImportDialog
        open
        onClose={vi.fn()}
        onImported={vi.fn()}
        testId="test-1"
        defaultSubject="Physics"
        defaultClassLevel="XI"
        examPattern="neet"
      />,
    );
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "paper.docx")] } });
    const popup = await screen.findByRole("alertdialog", { name: "Duplicate questions found" });
    fireEvent.click(within(popup).getByRole("button", { name: "Skip duplicates" }));

    fireEvent.click(screen.getByRole("button", { name: /Import 3 questions/ }));
    const confirm = await screen.findByRole("alertdialog", { name: "Confirm import" });
    expect(within(confirm).getByText(/still go into the test/)).toBeTruthy();
    fireEvent.click(within(confirm).getByRole("button", { name: "Import anyway" }));

    await waitFor(() => expect(db.inserted.test_questions?.length).toBe(3));
    expect(db.inserted.question_bank?.length).toBe(2);
    expect(db.inserted.test_questions.map((r) => r.position)).toEqual([0, 1, 2]);
  });

  it("'Import anyway' on a card brings that question back", async () => {
    await upload();
    const popup = await screen.findByRole("alertdialog", { name: "Duplicate questions found" });
    fireEvent.click(within(popup).getByRole("button", { name: "Review them" }));

    const card = screen.getByRole("article", { name: "Question 1" });
    fireEvent.click(within(card).getByRole("button", { name: "Import anyway" }));
    expect(screen.getByRole("button", { name: /Import 3 questions/ })).toBeTruthy();
    // the comparison shows the question already in the bank
    expect(within(card).getByText(/In the bank:/)).toBeTruthy();
  });
});
