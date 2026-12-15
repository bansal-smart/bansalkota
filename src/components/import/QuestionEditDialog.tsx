import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import RichMathEditor from "./RichMathEditor";
import { convertType, derivedText } from "./questionOps";
import { optionLabel, type OptionLabelStyle } from "@/lib/optionLabel";
import { validateQuestion } from "@/lib/docxImport/validate";
import type { ParsedQuestionType } from "@/lib/docxImport/parseDocx";
import type { ImportItem } from "./ImportQuestionCard";

type Props = {
  item: ImportItem;
  optionStyle: OptionLabelStyle;
  onSave: (uid: string, patch: Partial<ImportItem>) => void;
  onClose: () => void;
};

const TYPES: { v: ParsedQuestionType; l: string }[] = [
  { v: "mcq-single", l: "MCQ (single correct)" },
  { v: "mcq-multi", l: "MCQ (multiple correct)" },
  { v: "integer", l: "Integer" },
  { v: "numerical", l: "Numerical" },
  { v: "match-following", l: "Match the Following" },
];

const inputCls =
  "w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none focus:ring-2 focus:ring-primary/30";
const lbl = "mb-1 block text-xs font-semibold text-foreground";

const QuestionEditDialog = ({ item, optionStyle, onSave, onClose }: Props) => {
  const [d, setD] = useState<ImportItem>(item);
  const issues = useMemo(() => validateQuestion(d), [d]);
  const errors = issues.filter((i) => i.level === "error");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Every edit goes through the *latest* state (functional update): the rich editors keep
  // their onChange for a long time, so a closure over `d` would overwrite other fields.
  const update = (fn: (prev: ImportItem) => Partial<ImportItem>) => setD((prev) => ({ ...prev, ...fn(prev) }));
  const patch = (p: Partial<ImportItem>) => update(() => p);
  const isMcq = d.type === "mcq-single" || d.type === "mcq-multi";
  const isNumeric = d.type === "integer" || d.type === "numerical";
  const isMatch = d.type === "match-following";

  // ---- MCQ options ------------------------------------------------------
  const setOptionText = (i: number, text: string) =>
    update((p) => ({ options: p.options.map((o, k) => (k === i ? { ...o, text } : o)) }));

  const toggleCorrect = (i: number) =>
    update((p) => {
      if (p.type === "mcq-multi") {
        const cur = Array.isArray(p.correctAnswer) ? p.correctAnswer : typeof p.correctAnswer === "number" ? [p.correctAnswer] : [];
        return { correctAnswer: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i].sort((a, b) => a - b) };
      }
      return { correctAnswer: i };
    });

  const isCorrect = (i: number) =>
    Array.isArray(d.correctAnswer) ? d.correctAnswer.includes(i) : d.correctAnswer === i;

  const addOption = () =>
    update((p) => (p.options.length >= 4 ? {} : { options: [...p.options, { id: p.options.length, text: "" }] }));

  const removeOption = (i: number) =>
    update((p) => {
      if (p.options.length <= 2) return {};
      const options = p.options.filter((_, k) => k !== i).map((o, k) => ({ ...o, id: k }));
      let ca = p.correctAnswer;
      if (typeof ca === "number") ca = ca === i ? null : ca > i ? ca - 1 : ca;
      else if (Array.isArray(ca)) ca = ca.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x));
      return { options, correctAnswer: ca };
    });

  // ---- numeric ----------------------------------------------------------
  const numeric = d.correctAnswer && typeof d.correctAnswer === "object" && !Array.isArray(d.correctAnswer) ? d.correctAnswer : null;
  const isRange = !!numeric && "min" in numeric;
  const num = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));
  const setValue = (s: string) => {
    const v = num(s);
    patch({ correctAnswer: v == null ? null : { value: v } });
  };
  const setRange = (which: "min" | "max", s: string) =>
    update((p) => {
      const a = p.correctAnswer;
      const cur = a && typeof a === "object" && !Array.isArray(a) && "min" in a ? a : { min: NaN, max: NaN };
      const v = num(s);
      const next = { ...cur, [which]: v == null ? NaN : v };
      return { correctAnswer: Number.isNaN(next.min) && Number.isNaN(next.max) ? null : next };
    });

  // ---- match ------------------------------------------------------------
  const setMatchLeft = (i: number, text: string) =>
    update((p) => ({ matchLeft: (p.matchLeft ?? []).map((m, k) => (k === i ? { ...m, text } : m)) }));
  const setMap = (key: string, val: string) =>
    update((p) => {
      const clean = val.toUpperCase().replace(/[^A-Z0-9,]/g, "");
      const map = { ...(p.correctMap ?? {}) };
      if (clean) map[key] = clean;
      else delete map[key];
      return { correctMap: map };
    });

  const save = () => {
    const fixed: Partial<ImportItem> = { ...d, ...derivedText(d) };
    if (isNumeric) fixed.options = [];
    onSave(d.uid, fixed);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3" role="dialog" aria-modal="true" aria-label={`Edit question ${d.number}`}>
      <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border p-3">
          <h3 className="text-sm font-bold text-foreground">Edit Q{d.number}</h3>
          <button type="button" onClick={onClose} aria-label="Close editor" className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-auto p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className={lbl}>Question type</label>
              <select value={d.type} onChange={(e) => patch(convertType(d, e.target.value as ParsedQuestionType))} className={inputCls}>
                {TYPES.map((t) => (
                  <option key={t.v} value={t.v}>
                    {t.l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={lbl}>Topic (this question)</label>
              <input value={d.topic ?? ""} onChange={(e) => patch({ topic: e.target.value || undefined })} className={inputCls} />
            </div>
            <div>
              <label className={lbl}>Difficulty</label>
              <select value={d.difficulty ?? ""} onChange={(e) => patch({ difficulty: (e.target.value || undefined) as ImportItem["difficulty"] })} className={inputCls}>
                <option value="">Use import setting</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
          </div>

          <div>
            <label className={lbl}>Question</label>
            <RichMathEditor value={d.stemHtml} onChange={(v) => patch({ stemHtml: v })} ariaLabel="Question text" minHeightClass="min-h-[6rem]" />
          </div>

          {isMcq && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className={lbl}>
                  Options — tick the correct {d.type === "mcq-multi" ? "ones" : "one"}
                </label>
                {d.options.length < 4 && (
                  <button type="button" onClick={addOption} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-semibold hover:bg-muted">
                    <Plus className="h-3 w-3" /> Add option
                  </button>
                )}
              </div>
              {d.options.map((o, i) => (
                <div key={o.id} className="flex items-start gap-2">
                  <label className="mt-2 flex w-14 shrink-0 cursor-pointer items-center gap-1 text-xs font-bold text-foreground">
                    <input
                      type={d.type === "mcq-multi" ? "checkbox" : "radio"}
                      name={`correct-${d.uid}`}
                      checked={isCorrect(i)}
                      onChange={() => toggleCorrect(i)}
                      aria-label={`Option ${optionLabel(i, optionStyle)} is correct`}
                    />
                    {optionLabel(i, optionStyle)}
                  </label>
                  <div className="min-w-0 flex-1">
                    <RichMathEditor singleLine value={o.text} onChange={(v) => setOptionText(i, v)} ariaLabel={`Option ${optionLabel(i, optionStyle)}`} />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeOption(i)}
                    disabled={d.options.length <= 2}
                    aria-label={`Remove option ${optionLabel(i, optionStyle)}`}
                    className="mt-1.5 rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {isNumeric && (
            <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex gap-4 text-xs font-semibold">
                <label className="inline-flex items-center gap-1">
                  <input type="radio" checked={!isRange} onChange={() => patch({ correctAnswer: null })} /> Single value
                </label>
                <label className="inline-flex items-center gap-1">
                  <input type="radio" checked={isRange} onChange={() => patch({ correctAnswer: { min: 0, max: 0 } })} /> Range
                </label>
              </div>
              {isRange && numeric && "min" in numeric ? (
                <div className="grid grid-cols-2 gap-2">
                  <input inputMode="decimal" aria-label="Minimum" placeholder="Min" value={Number.isNaN(numeric.min) ? "" : numeric.min} onChange={(e) => setRange("min", e.target.value)} className={inputCls} />
                  <input inputMode="decimal" aria-label="Maximum" placeholder="Max" value={Number.isNaN(numeric.max) ? "" : numeric.max} onChange={(e) => setRange("max", e.target.value)} className={inputCls} />
                </div>
              ) : (
                <input
                  inputMode="decimal"
                  aria-label="Correct value"
                  placeholder="Correct value"
                  value={numeric && "value" in numeric ? numeric.value : ""}
                  onChange={(e) => setValue(e.target.value)}
                  className={inputCls}
                />
              )}
            </div>
          )}

          {isMatch && (
            <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
              <div>
                <p className={lbl}>Column A</p>
                {(d.matchLeft ?? []).map((m, i) => (
                  <div key={m.key} className="mb-1 flex items-start gap-2">
                    <span className="mt-2 w-6 text-xs font-bold">({m.key})</span>
                    <div className="min-w-0 flex-1">
                      <RichMathEditor singleLine value={m.text} onChange={(v) => setMatchLeft(i, v)} ariaLabel={`Column A item ${m.key}`} />
                    </div>
                    <input
                      aria-label={`Matches for ${m.key}`}
                      placeholder="e.g. Q or P,R"
                      value={d.correctMap?.[m.key] ?? ""}
                      onChange={(e) => setMap(m.key, e.target.value)}
                      className={`${inputCls} mt-1 w-28`}
                    />
                  </div>
                ))}
              </div>
              <div>
                <p className={lbl}>Column B</p>
                {d.options.map((o, i) => (
                  <div key={o.id} className="mb-1 flex items-start gap-2">
                    <span className="mt-2 w-6 text-xs font-bold">({String.fromCharCode(80 + i)})</span>
                    <div className="min-w-0 flex-1">
                      <RichMathEditor singleLine value={o.text} onChange={(v) => setOptionText(i, v)} ariaLabel={`Column B item ${String.fromCharCode(80 + i)}`} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className={lbl}>Solution / hint (optional)</label>
            <RichMathEditor value={d.solutionHtml ?? ""} onChange={(v) => patch({ solutionHtml: v || undefined })} ariaLabel="Solution" minHeightClass="min-h-[5rem]" />
          </div>

          {issues.length > 0 && (
            <ul className="space-y-0.5 rounded-lg border border-border bg-muted/30 p-2 text-[11px]">
              {issues.map((it, i) => (
                <li key={i} className={it.level === "error" ? "text-destructive" : "text-amber-800"}>
                  {it.level === "error" ? "✕" : "⚠"} {it.message}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/30 p-3">
          <p className="text-[11px] text-muted-foreground">
            {errors.length > 0 ? `${errors.length} problem${errors.length === 1 ? "" : "s"} left — you can still save and fix later.` : "Equations: click one to edit it, or use Σ to insert."}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted">
              Cancel
            </button>
            <button type="button" onClick={save} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
              Save changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QuestionEditDialog;
