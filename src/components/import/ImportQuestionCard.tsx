import { memo, useMemo } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Pencil, X } from "lucide-react";
import MathRenderer from "@/components/MathRenderer";
import { optionLabel, type OptionLabelStyle } from "@/lib/optionLabel";
import type { ParsedDocxQuestion } from "@/lib/docxImport/parseDocx";
import type { QuestionIssue } from "@/lib/docxImport/validate";
import { sourceToSafeHtml, withImageUrls } from "./previewUtils";
import { answerSummary } from "./questionOps";
import DuplicateNotice from "./DuplicateNotice";
import type { DuplicateInfo } from "@/lib/bankDuplicates";

export type ImportItem = ParsedDocxQuestion & { uid: string };

type Props = {
  q: ImportItem;
  index: number;
  issues: QuestionIssue[];
  reviewed: boolean;
  optionStyle: OptionLabelStyle;
  onToggleReviewed: (uid: string) => void;
  onEdit: (uid: string) => void;
  onRemove: (uid: string) => void;
  onTypeChange: (uid: string, type: ParsedDocxQuestion["type"]) => void;
  /** Set when this question is already in the bank / repeated in the file. */
  duplicate?: DuplicateInfo | null;
  /** True when the duplicate will not be imported. */
  skipped?: boolean;
  onSkipChange?: (uid: string, skip: boolean) => void;
};

const TYPE_LABEL: Record<ParsedDocxQuestion["type"], string> = {
  "mcq-single": "MCQ (single)",
  "mcq-multi": "MCQ (multi-correct)",
  integer: "Integer",
  numerical: "Numerical",
  "match-following": "Match the Following",
};

const correctIndexes = (q: ParsedDocxQuestion): Set<number> => {
  const a = q.correctAnswer;
  if (typeof a === "number") return new Set([a]);
  if (Array.isArray(a)) return new Set(a);
  return new Set();
};

const imgFix = "[&_img]:inline-block [&_img]:max-h-40 [&_img]:rounded";

const ImportQuestionCard = ({
  q,
  index,
  issues,
  reviewed,
  optionStyle,
  onToggleReviewed,
  onEdit,
  onRemove,
  onTypeChange,
  duplicate,
  skipped = false,
  onSkipChange,
}: Props) => {
  const errors = issues.filter((i) => i.level === "error");
  const warnings = issues.filter((i) => i.level === "warning");
  const sourceHtml = useMemo(() => sourceToSafeHtml(q.sourceHtml ?? "", q.images), [q.sourceHtml, q.images]);
  const correct = useMemo(() => correctIndexes(q), [q]);
  const show = (html: string) => withImageUrls(html, q.images);
  const isMatch = q.type === "match-following";
  const isNumeric = q.type === "integer" || q.type === "numerical";

  const tone = errors.length ? "border-destructive/50" : warnings.length ? "border-amber-400/70" : "border-border";

  return (
    <article
      className={`rounded-xl border bg-card ${duplicate && skipped ? "border-red-300" : tone}`}
      aria-label={`Question ${q.number}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">
          #{index + 1} · Q{q.number}
        </span>
        <select
          value={q.type}
          onChange={(e) => onTypeChange(q.uid, e.target.value as ParsedDocxQuestion["type"])}
          aria-label={`Type of question ${q.number}`}
          className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] outline-none"
        >
          {Object.entries(TYPE_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <span className="text-[11px] text-muted-foreground">
          Answer: <span className="font-semibold text-foreground">{answerSummary(q, optionStyle)}</span>
        </span>
        {q.topic && <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">{q.topic}</span>}
        {q.difficulty && (
          <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] capitalize text-muted-foreground">
            {q.difficulty}
          </span>
        )}

        {duplicate && skipped && (
          <span className="inline-flex items-center gap-1 rounded-md bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
            Will be skipped
          </span>
        )}
        {errors.length > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive">
            <AlertCircle className="h-3 w-3" /> {errors.length} error{errors.length === 1 ? "" : "s"}
          </span>
        ) : warnings.length > 0 ? (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
            <AlertTriangle className="h-3 w-3" /> {warnings.length} warning{warnings.length === 1 ? "" : "s"}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
            <CheckCircle2 className="h-3 w-3" /> Looks good
          </span>
        )}

        <div className="ml-auto flex items-center gap-1">
          <label className="mr-1 inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-foreground">
            <input type="checkbox" checked={reviewed} onChange={() => onToggleReviewed(q.uid)} />
            Reviewed
          </label>
          <button
            type="button"
            onClick={() => onEdit(q.uid)}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold hover:bg-muted"
          >
            <Pencil className="h-3 w-3" /> Edit
          </button>
          <button
            type="button"
            onClick={() => onRemove(q.uid)}
            title="Remove from import"
            aria-label={`Remove question ${q.number} from import`}
            className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {duplicate && (
        <DuplicateNotice
          info={duplicate}
          skipped={skipped}
          optionStyle={optionStyle}
          onSkipChange={(skip) => onSkipChange?.(q.uid, skip)}
        />
      )}

      {/* Side by side */}
      <div className={`grid grid-cols-1 divide-border md:grid-cols-2 md:divide-x ${duplicate && skipped ? "opacity-60" : ""}`}>
        {/* Word */}
        <section className="min-w-0 p-3" aria-label="As written in Word">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">As written in Word</p>
          {sourceHtml ? (
            <div
              className={`rounded-md border border-dashed border-border bg-muted/30 p-2 font-serif text-[13px] leading-relaxed text-foreground [&_p]:my-1 [&_sub]:text-[0.75em] [&_sup]:text-[0.75em] [&_table]:my-1 [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:px-1.5 [&_th]:border [&_th]:border-border [&_th]:px-1.5 ${imgFix}`}
              dangerouslySetInnerHTML={{ __html: sourceHtml }}
            />
          ) : (
            <p className="text-xs text-muted-foreground">Original text not available.</p>
          )}
        </section>

        {/* App */}
        <section className="min-w-0 p-3" aria-label="As students will see it">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            As students will see it
          </p>
          <div className="space-y-2 rounded-md border border-border bg-background p-2">
            <MathRenderer className={`text-sm text-foreground ${imgFix}`} content={show(q.stemHtml)} />

            {isMatch && q.matchLeft && (
              <div className="grid grid-cols-2 gap-3 rounded-md border border-border bg-muted/30 p-2 text-xs">
                <div>
                  <p className="mb-1 text-[10px] font-bold text-muted-foreground">Column A</p>
                  <ul className="space-y-1">
                    {q.matchLeft.map((m) => (
                      <li key={m.key} className="flex gap-1">
                        <span className="font-semibold">({m.key})</span>
                        <MathRenderer inline className={imgFix} content={show(m.text)} />
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-bold text-muted-foreground">Column B</p>
                  <ul className="space-y-1">
                    {q.options.map((o, i) => (
                      <li key={o.id} className="flex gap-1">
                        <span className="font-semibold">({String.fromCharCode(80 + i)})</span>
                        <MathRenderer inline className={imgFix} content={show(o.text)} />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {!isMatch && !isNumeric && q.options.length > 0 && (
              <ul className="space-y-1">
                {q.options.map((o, i) => (
                  <li
                    key={o.id}
                    className={`flex items-start gap-2 rounded-md border px-2 py-1 text-sm ${
                      correct.has(i) ? "border-emerald-400 bg-emerald-50" : "border-border"
                    }`}
                  >
                    <span className="font-bold text-foreground">{optionLabel(i, optionStyle)}.</span>
                    <MathRenderer inline className={`flex-1 ${imgFix}`} content={show(o.text)} />
                    {correct.has(i) && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                  </li>
                ))}
              </ul>
            )}

            {isNumeric && (
              <p className="text-xs text-muted-foreground">
                Numerical answer: <span className="font-semibold text-foreground">{answerSummary(q, optionStyle)}</span>
              </p>
            )}

            {q.solutionHtml && (
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer font-semibold">Solution</summary>
                <MathRenderer className={`mt-1 rounded bg-muted/40 p-2 text-foreground ${imgFix}`} content={show(q.solutionHtml)} />
              </details>
            )}
          </div>
        </section>
      </div>

      {issues.length > 0 && (
        <ul className="space-y-0.5 border-t border-border px-3 py-2 text-[11px]">
          {issues.map((it, i) => (
            <li key={i} className={it.level === "error" ? "text-destructive" : "text-amber-800"}>
              {it.level === "error" ? "✕" : "⚠"} {it.message}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
};

export default memo(ImportQuestionCard);
