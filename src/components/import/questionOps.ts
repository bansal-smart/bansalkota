import type { ParsedDocxQuestion, ParsedQuestionType } from "@/lib/docxImport/parseDocx";
import { storageToPlain } from "@/lib/richContent";
import { optionLabel, type OptionLabelStyle } from "@/lib/optionLabel";

type Answer = ParsedDocxQuestion["correctAnswer"];

/** Changing the type keeps whatever part of the answer still makes sense. */
export const convertType = (q: ParsedDocxQuestion, type: ParsedQuestionType): Partial<ParsedDocxQuestion> => {
  const a: Answer = q.correctAnswer;
  let next: Answer = null;
  if (type === "mcq-single") {
    if (typeof a === "number") next = a;
    else if (Array.isArray(a) && a.length > 0) next = a[0];
  } else if (type === "mcq-multi") {
    if (Array.isArray(a)) next = a;
    else if (typeof a === "number") next = [a];
  } else if (type === "integer" || type === "numerical") {
    if (a && typeof a === "object" && !Array.isArray(a)) next = a;
  }
  return { type, correctAnswer: type === "match-following" ? null : next };
};

/** Fields derived from the stored HTML — recompute after the user edits. */
export const derivedText = (q: Pick<ParsedDocxQuestion, "stemHtml" | "solutionHtml">) => ({
  stemText: storageToPlain(q.stemHtml),
  solutionText: q.solutionHtml ? storageToPlain(q.solutionHtml) : undefined,
});

export const answerSummary = (q: ParsedDocxQuestion, style: OptionLabelStyle): string => {
  const a = q.correctAnswer;
  if (q.type === "match-following") {
    return q.correctMap && Object.keys(q.correctMap).length
      ? Object.entries(q.correctMap)
          .map(([k, v]) => `${k}→${v}`)
          .join(", ")
      : "—";
  }
  if (a == null) return "—";
  if (typeof a === "number") return optionLabel(a, style);
  if (Array.isArray(a)) return a.map((i) => optionLabel(i, style)).join(", ");
  if ("value" in a) return String(a.value);
  return `${a.min} – ${a.max}`;
};
