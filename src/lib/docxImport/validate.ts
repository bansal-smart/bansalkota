// Per-question checks for the import preview. Pure functions — the dialog
// re-runs them after every edit so the badges and the Import button stay honest.

import katex from "katex";
import "katex/contrib/mhchem";
import { hasUnbalancedDollar, splitMath } from "@/lib/richContent";
import { findUnmappedPrivateUse } from "./symbolFont";
import type { ParsedDocxQuestion } from "./parseDocx";

export type IssueLevel = "error" | "warning";
/**
 * `blocking` problems would make the database row invalid (no question text, no
 * answer …) so the import cannot go ahead until they are fixed. Everything else
 * is advisory: the admin is shown it and may import anyway.
 */
export type QuestionIssue = { level: IssueLevel; message: string; blocking?: boolean };

const mathCache = new Map<string, string | null>();

/** null when the TeX renders, otherwise KaTeX's error message. */
export const mathError = (src: string): string | null => {
  const hit = mathCache.get(src);
  if (hit !== undefined) return hit;
  let res: string | null = null;
  try {
    katex.renderToString(src, { throwOnError: true, strict: false, trust: true, output: "html" });
  } catch (e) {
    res = (e as Error).message.replace(/^KaTeX parse error:\s*/i, "").slice(0, 140);
  }
  if (mathCache.size > 5000) mathCache.clear();
  mathCache.set(src, res);
  return res;
};

const hasContent = (s: string | undefined | null) =>
  !!s && (/<img\b/i.test(s) || /<span\b[^>]*data-img/i.test(s) || s.replace(/<[^>]+>/g, "").trim().length > 0);

const checkField = (label: string, value: string | undefined | null, out: QuestionIssue[]) => {
  if (!value) return;
  for (const seg of splitMath(value)) {
    if (seg.type === "text") continue;
    if (!seg.value.trim()) {
      out.push({ level: "warning", message: `${label}: empty equation` });
      continue;
    }
    const err = mathError(seg.value);
    if (err) out.push({ level: "error", message: `${label}: equation can't be rendered — ${err}` });
  }
  if (hasUnbalancedDollar(value)) {
    out.push({
      level: "warning",
      message: `${label}: a stray "$" — an equation may be missing its closing "$"`,
    });
  }
  // LaTeX typed outside $…$ shows up as raw backslash code to students.
  const outsideMath = splitMath(value)
    .filter((s) => s.type === "text")
    .map((s) => s.value)
    .join(" ");
  if (/\\(?:frac|sqrt|over|left|right|times|alpha|beta|theta|pi|sum|int|log|sin|cos|tan)\b/.test(outsideMath)) {
    out.push({ level: "warning", message: `${label}: LaTeX code outside "$ … $" will show as raw text` });
  }
  const pua = findUnmappedPrivateUse(value);
  if (pua.length > 0) {
    out.push({
      level: "warning",
      message: `${label}: ${pua.length} unknown symbol(s) (shown as boxes) — retype them in the editor`,
    });
  }
  if (/<img\b[^>]*\bsrc\s*=\s*(["'])\s*\1/i.test(value)) {
    out.push({ level: "warning", message: `${label}: an image failed to upload` });
  }
};

export const validateQuestion = (q: ParsedDocxQuestion): QuestionIssue[] => {
  const out: QuestionIssue[] = [];

  if (!hasContent(q.stemHtml)) out.push({ level: "error", message: "No question text", blocking: true });
  checkField("Question", q.stemHtml, out);

  if (q.type === "mcq-single" || q.type === "mcq-multi") {
    if (q.options.length < 2) out.push({ level: "error", message: "Needs at least 2 options", blocking: true });
    q.options.forEach((o, i) => {
      if (!hasContent(o.text)) out.push({ level: "error", message: `Option ${i + 1} is empty` });
      checkField(`Option ${i + 1}`, o.text, out);
    });
    const texts = q.options.map((o) => o.text.trim()).filter(Boolean);
    if (new Set(texts).size < texts.length) out.push({ level: "warning", message: "Two options are identical" });

    const ans = q.correctAnswer;
    if (ans == null) out.push({ level: "error", message: "No correct answer detected", blocking: true });
    else if (typeof ans === "number" && (ans < 0 || ans >= q.options.length))
      out.push({ level: "error", message: `Answer points to option ${ans + 1}, but there are only ${q.options.length}`, blocking: true });
    else if (Array.isArray(ans) && ans.length === 0)
      out.push({ level: "error", message: "Pick at least one correct option", blocking: true });
    else if (Array.isArray(ans) && ans.some((a) => a < 0 || a >= q.options.length))
      out.push({ level: "error", message: "A correct answer points past the last option", blocking: true });
    else if (q.type === "mcq-multi" && !Array.isArray(ans))
      out.push({ level: "warning", message: "Multi-correct question has a single answer" });
  } else if (q.type === "match-following") {
    if (!q.matchLeft?.length) out.push({ level: "error", message: "Match: Column A items missing", blocking: true });
    if (!q.options.length) out.push({ level: "error", message: "Match: Column B items missing", blocking: true });
    if (!q.correctMap || Object.keys(q.correctMap).length === 0)
      out.push({ level: "error", message: 'Match: answer mapping missing (e.g. "A-Q, B-S")', blocking: true });
    q.matchLeft?.forEach((m) => checkField(`Column A (${m.key})`, m.text, out));
    q.options.forEach((o, i) => checkField(`Column B (${String.fromCharCode(80 + i)})`, o.text, out));
  } else {
    const a = q.correctAnswer;
    if (a == null || Array.isArray(a) || typeof a === "number") {
      out.push({ level: "error", message: "No numerical answer detected", blocking: true });
    } else if ("value" in a) {
      if (!Number.isFinite(a.value)) out.push({ level: "error", message: "The numerical answer is not a number", blocking: true });
    } else if (!Number.isFinite(a.min) || !Number.isFinite(a.max) || a.min > a.max) {
      out.push({ level: "error", message: "The answer range is invalid (min must be ≤ max)", blocking: true });
    }
  }

  checkField("Solution", q.solutionHtml, out);
  return out;
};

export const summarize = (issues: QuestionIssue[]): { errors: number; warnings: number; blocking: number } => ({
  blocking: issues.filter((i) => i.blocking).length,
  errors: issues.filter((i) => i.level === "error").length,
  warnings: issues.filter((i) => i.level === "warning").length,
});
