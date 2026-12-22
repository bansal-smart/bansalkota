import { memo } from "react";
import { Copy, Layers } from "lucide-react";
import MathRenderer from "@/components/MathRenderer";
import { optionLabel, type OptionLabelStyle } from "@/lib/optionLabel";
import type { BankMatch, DuplicateInfo } from "@/lib/bankDuplicates";

type Props = {
  info: DuplicateInfo;
  skipped: boolean;
  optionStyle: OptionLabelStyle;
  onSkipChange: (skip: boolean) => void;
};

const imgFix = "[&_img]:inline-block [&_img]:max-h-32 [&_img]:rounded";

const optionTexts = (options: unknown): string[] =>
  Array.isArray(options)
    ? options.map((o) => (typeof o === "string" ? o : o && typeof o === "object" && "text" in o ? String((o as { text: unknown }).text ?? "") : ""))
    : [];

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

/** The existing bank question, rendered exactly like the student view. */
const ExistingQuestion = ({ m, optionStyle }: { m: BankMatch; optionStyle: OptionLabelStyle }) => {
  const opts = optionTexts(m.options);
  const meta = [m.subject, m.class_level && `Class ${m.class_level}`, m.stream, m.topic].filter(Boolean).join(" · ");
  return (
    <div className="space-y-1.5 rounded-md border border-border bg-background p-2">
      <p className="text-[10px] text-muted-foreground">
        In the bank: <span className="font-semibold text-foreground">{meta || "—"}</span>
        {m.created_at && ` · added ${formatDate(m.created_at)}`}
      </p>
      <MathRenderer className={`text-sm text-foreground ${imgFix}`} content={m.question_text ?? ""} />
      {m.question_image_url && <img src={m.question_image_url} alt="" className="max-h-32 rounded" />}
      {opts.length > 0 && (
        <ul className="space-y-0.5 text-sm">
          {opts.map((t, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="font-bold text-foreground">{optionLabel(i, optionStyle)}.</span>
              <MathRenderer inline className={`flex-1 ${imgFix}`} content={t} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const DuplicateNotice = ({ info, skipped, optionStyle, onSkipChange }: Props) => {
  const strong = info.kind !== "similar";
  const title =
    info.kind === "exact"
      ? `Already in the Question Bank${info.matches.length > 1 ? ` (${info.matches.length} copies)` : ""}`
      : info.kind === "in-file"
        ? `Repeated in this file — same as question #${info.firstIndex + 1}`
        : "Similar question in the bank — same question text, different options";

  const tone = strong ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-900";
  const matches = info.kind === "in-file" ? [] : info.matches;

  return (
    <div className={`border-t px-3 py-2 text-xs ${tone}`} role="status">
      <div className="flex flex-wrap items-center gap-2">
        {strong ? <Copy className="h-3.5 w-3.5 shrink-0" /> : <Layers className="h-3.5 w-3.5 shrink-0" />}
        <span className="font-semibold">{title}</span>
        <div className="ml-auto inline-flex overflow-hidden rounded-md border border-foreground/20 text-[11px] font-semibold" role="group" aria-label="Duplicate action">
          <button
            type="button"
            aria-pressed={skipped}
            onClick={() => onSkipChange(true)}
            className={`px-2 py-0.5 ${skipped ? "bg-foreground text-background" : "bg-background text-foreground hover:bg-muted"}`}
          >
            Skip
          </button>
          <button
            type="button"
            aria-pressed={!skipped}
            onClick={() => onSkipChange(false)}
            className={`border-l border-foreground/20 px-2 py-0.5 ${!skipped ? "bg-foreground text-background" : "bg-background text-foreground hover:bg-muted"}`}
          >
            Import anyway
          </button>
        </div>
      </div>
      {info.weak && (
        <p className="mt-1">
          This question has very little text (mostly a picture), so the match may be a different question — compare the picture before
          skipping.
        </p>
      )}
      {matches.length > 0 && (
        <details className="mt-1.5">
          <summary className="cursor-pointer font-semibold">Compare with the question already in the bank</summary>
          <div className="mt-1.5 space-y-1.5">
            {matches.slice(0, 3).map((m) => (
              <ExistingQuestion key={m.id} m={m} optionStyle={optionStyle} />
            ))}
            {matches.length > 3 && <p>… and {matches.length - 3} more copies.</p>}
          </div>
        </details>
      )}
    </div>
  );
};

export default memo(DuplicateNotice);
