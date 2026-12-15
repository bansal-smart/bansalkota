// Settings chosen BEFORE a Word file is uploaded. They are applied to every
// question the import saves; a `Topic:` / `Subtopic:` / `Difficulty:` line inside
// the Word file overrides them for that one question.

import type { OptionLabelStyle } from "@/lib/optionLabel";

export type Difficulty = "easy" | "medium" | "hard";
export type OptionStyleChoice = "auto" | OptionLabelStyle;

export type ImportSetup = {
  subject: string;
  classLevel: string;
  stream: string;
  topic: string;
  subtopic: string;
  difficulty: Difficulty;
  testType: string;
  /** Comma separated, e.g. "PYQ 2023, HC Verma". */
  tags: string;
  /** "" = automatic (+4 / −1 by question type). Otherwise a number as typed. */
  marksCorrect: string;
  marksWrong: string;
  optionStyle: OptionStyleChoice;
};

export const emptySetup = (over: Partial<ImportSetup> = {}): ImportSetup => ({
  subject: "",
  classLevel: "",
  stream: "",
  topic: "",
  subtopic: "",
  difficulty: "medium",
  testType: "",
  tags: "",
  marksCorrect: "",
  marksWrong: "",
  optionStyle: "auto",
  ...over,
});

/** NEET papers use 1-2-3-4; JEE (and Foundation) use A-B-C-D. */
export const styleFromStream = (stream: string | null | undefined): OptionLabelStyle | null => {
  if (stream === "NEET") return "numeric";
  if (stream === "JEE" || stream === "Foundation") return "alpha";
  return null;
};

/**
 * Which labels the import shows / the test will use. Order of authority:
 * explicit choice in the dialog → the parent test's own setting → Stream →
 * exam pattern → what the Word file used → A-B-C-D.
 */
export const resolveImportOptionStyle = (args: {
  choice: OptionStyleChoice;
  testStyle?: "auto" | OptionLabelStyle;
  stream: string;
  examPattern?: string;
  detected?: OptionLabelStyle | null;
}): OptionLabelStyle => {
  if (args.choice !== "auto") return args.choice;
  if (args.testStyle === "numeric" || args.testStyle === "alpha") return args.testStyle;
  const fromStream = styleFromStream(args.stream);
  if (fromStream) return fromStream;
  if ((args.examPattern ?? "").toLowerCase().includes("neet")) return "numeric";
  return args.detected ?? "alpha";
};

/** What must still be chosen before a file can be uploaded. */
export const missingRequired = (s: ImportSetup): string[] => {
  const out: string[] = [];
  if (!s.subject) out.push("Subject");
  if (!s.classLevel) out.push("Class");
  if (!s.stream) out.push("Stream");
  return out;
};

export const parseTags = (raw: string): string[] => {
  const seen = new Set<string>();
  for (const t of raw.split(/[,;\n]/)) {
    const v = t.trim().slice(0, 40);
    if (v) seen.add(v);
  }
  return [...seen].slice(0, 10);
};

/** "" → null; "-1" and "1" both mean −1 for `negative`; garbage → null. */
export const parseMarks = (raw: string, negative: boolean): number | null => {
  const v = raw.trim();
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) > 100) return null;
  return negative ? -Math.abs(n) : Math.abs(n);
};

// ---------------------------------------------------------------------------
// Remember the last choices (class / stream / test type / difficulty) so an
// admin uploading ten chapter files in a row picks them once. Subject, topic and
// subtopic change per file, so they are NOT remembered.
// ---------------------------------------------------------------------------
const KEY = "bansal-import-setup-v1";

export const loadSavedSetup = (): Partial<ImportSetup> => {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return {};
    const p = JSON.parse(raw) as Partial<ImportSetup>;
    const out: Partial<ImportSetup> = {};
    if (typeof p.classLevel === "string") out.classLevel = p.classLevel;
    if (typeof p.stream === "string") out.stream = p.stream;
    if (typeof p.testType === "string") out.testType = p.testType;
    if (p.difficulty === "easy" || p.difficulty === "medium" || p.difficulty === "hard") out.difficulty = p.difficulty;
    return out;
  } catch {
    return {};
  }
};

export const saveSetup = (s: ImportSetup): void => {
  try {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ classLevel: s.classLevel, stream: s.stream, testType: s.testType, difficulty: s.difficulty }),
    );
  } catch {
    /* private mode / quota — remembering is a convenience only */
  }
};
