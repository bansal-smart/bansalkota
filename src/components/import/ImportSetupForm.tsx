import { useId } from "react";
import { SUBJECTS, QUESTION_BANK_CLASSES, STREAMS, TEST_TYPES } from "@/lib/constants";
import { optionLabel } from "@/lib/optionLabel";
import type { ImportSetup, Difficulty, OptionStyleChoice } from "./importSetup";

type Props = {
  value: ImportSetup;
  onChange: (next: ImportSetup) => void;
  /** Existing topics / sub-topics in the bank for the chosen subject (suggestions only). */
  topicSuggestions: string[];
  subtopicSuggestions: string[];
  /** The style the labels will actually use (so "Auto" can say what it resolves to). */
  resolvedStyle: "numeric" | "alpha";
  showMore?: boolean;
  disabled?: boolean;
};

const field =
  "mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60";
const label = "text-xs font-semibold text-foreground";

const Req = () => (
  <span className="text-destructive" aria-hidden>
    {" "}
    *
  </span>
);

const DIFFICULTY: { v: Difficulty; label: string }[] = [
  { v: "easy", label: "Easy" },
  { v: "medium", label: "Medium" },
  { v: "hard", label: "Hard" },
];

const ImportSetupForm = ({
  value,
  onChange,
  topicSuggestions,
  subtopicSuggestions,
  resolvedStyle,
  showMore = true,
  disabled,
}: Props) => {
  const uid = useId();
  const set = <K extends keyof ImportSetup>(k: K, v: ImportSetup[K]) => onChange({ ...value, [k]: v });
  const sample = [0, 1, 2, 3].map((i) => optionLabel(i, resolvedStyle)).join(" ");

  return (
    <div className="space-y-3">
      {/* Required */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-3">
        <div>
          <label className={label} htmlFor={`${uid}-subject`}>
            Subject
            <Req />
          </label>
          <select
            id={`${uid}-subject`}
            value={value.subject}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, subject: e.target.value, topic: "", subtopic: "" })}
            className={field}
          >
            <option value="">Select subject…</option>
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor={`${uid}-class`}>
            Class
            <Req />
          </label>
          <select
            id={`${uid}-class`}
            value={value.classLevel}
            disabled={disabled}
            onChange={(e) => set("classLevel", e.target.value)}
            className={field}
          >
            <option value="">Select class…</option>
            {QUESTION_BANK_CLASSES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor={`${uid}-stream`}>
            Stream
            <Req />
          </label>
          <select
            id={`${uid}-stream`}
            value={value.stream}
            disabled={disabled}
            onChange={(e) => set("stream", e.target.value)}
            className={field}
          >
            <option value="">Select stream…</option>
            {STREAMS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Topic / Subtopic / Difficulty */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-3">
        <div>
          <label className={label} htmlFor={`${uid}-topic`}>
            Chapter / Topic
          </label>
          <input
            id={`${uid}-topic`}
            list={`${uid}-topics`}
            value={value.topic}
            disabled={disabled}
            maxLength={120}
            onChange={(e) => onChange({ ...value, topic: e.target.value, subtopic: "" })}
            placeholder="e.g. Kinematics"
            className={field}
          />
          <datalist id={`${uid}-topics`}>
            {topicSuggestions.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </div>
        <div>
          <label className={label} htmlFor={`${uid}-subtopic`}>
            Subtopic
          </label>
          <input
            id={`${uid}-subtopic`}
            list={`${uid}-subtopics`}
            value={value.subtopic}
            disabled={disabled}
            maxLength={120}
            onChange={(e) => set("subtopic", e.target.value)}
            placeholder="e.g. Projectile motion"
            className={field}
          />
          <datalist id={`${uid}-subtopics`}>
            {subtopicSuggestions.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </div>
        <div>
          <span className={label} id={`${uid}-diff`}>
            Difficulty
          </span>
          <div role="radiogroup" aria-labelledby={`${uid}-diff`} className="mt-1 flex gap-1">
            {DIFFICULTY.map((d) => (
              <button
                key={d.v}
                type="button"
                role="radio"
                aria-checked={value.difficulty === d.v}
                disabled={disabled}
                onClick={() => set("difficulty", d.v)}
                className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                  value.difficulty === d.v
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
        <p className="text-[10px] text-muted-foreground sm:col-span-3">
          Topic, Subtopic and Difficulty apply to every question. Put <code>Topic:</code>, <code>Subtopic:</code> or{" "}
          <code>Difficulty:</code> on its own line in the Word file to override them for the questions that follow.
        </p>
      </div>

      {/* More options */}
      {showMore && (
        <details className="rounded-lg border border-border bg-muted/30 p-3">
          <summary className="cursor-pointer text-xs font-semibold text-foreground">More options</summary>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className={label} htmlFor={`${uid}-tt`}>
                Test type
              </label>
              <select
                id={`${uid}-tt`}
                value={value.testType}
                disabled={disabled}
                onChange={(e) => set("testType", e.target.value)}
                className={field}
              >
                <option value="">Unclassified</option>
                {TEST_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={label} htmlFor={`${uid}-opt`}>
                Option labels
              </label>
              <select
                id={`${uid}-opt`}
                value={value.optionStyle}
                disabled={disabled}
                onChange={(e) => set("optionStyle", e.target.value as OptionStyleChoice)}
                className={field}
              >
                <option value="auto">
                  Auto from stream ({resolvedStyle === "numeric" ? "1 2 3 4" : "A B C D"})
                </option>
                <option value="numeric">1 2 3 4 (NEET style)</option>
                <option value="alpha">A B C D (JEE style)</option>
              </select>
              <p className="mt-1 text-[10px] text-muted-foreground">Shown as: {sample}</p>
            </div>
            <div>
              <label className={label} htmlFor={`${uid}-tags`}>
                Tags
              </label>
              <input
                id={`${uid}-tags`}
                value={value.tags}
                disabled={disabled}
                onChange={(e) => set("tags", e.target.value)}
                placeholder="PYQ 2023, HC Verma"
                className={field}
              />
            </div>
            <div>
              <label className={label} htmlFor={`${uid}-mc`}>
                Marks for correct
              </label>
              <input
                id={`${uid}-mc`}
                inputMode="decimal"
                value={value.marksCorrect}
                disabled={disabled}
                onChange={(e) => set("marksCorrect", e.target.value)}
                placeholder="Auto (4)"
                className={field}
              />
            </div>
            <div>
              <label className={label} htmlFor={`${uid}-mw`}>
                Negative marks
              </label>
              <input
                id={`${uid}-mw`}
                inputMode="decimal"
                value={value.marksWrong}
                disabled={disabled}
                onChange={(e) => set("marksWrong", e.target.value)}
                placeholder="Auto (1 for MCQ)"
                className={field}
              />
            </div>
            <p className="self-end text-[10px] text-muted-foreground">
              Leave marks on Auto to use +4 and −1 for MCQ / match, 0 for numerical (−1 for JEE Main tests).
            </p>
          </div>
        </details>
      )}
    </div>
  );
};

export default ImportSetupForm;
