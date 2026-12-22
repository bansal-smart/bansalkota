import { useEffect, useRef, useState } from "react";
import { Loader2, X, Sigma, FlaskConical, Upload, Image as ImageIcon, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/context/AuthContext";
import type { BankQuestion } from "@/hooks/useQuestionBank";
import { extractImageRefs, fingerprintQuestion } from "@/lib/questionFingerprint";
import { hashImageUrls, insertBankRows, lookupBankDuplicates, updateBankRow } from "@/lib/bankDuplicates";

// Limits keep payload small and prevent broken markdown from blowing up KaTeX.
const MAX_TEXT = 4000;
const MAX_OPTION = 1000;
const MAX_TOPIC = 120;
const MAX_EXPLANATION = 4000;

const sanitize = (s: string) =>
  s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").normalize("NFC");

const validateLatex = (s: string): string | null => {
  const dollars = (s.match(/(?<!\\)\$/g) || []).length;
  if (dollars % 2 !== 0) return "Unbalanced '$' delimiters in LaTeX";
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\") { i++; continue; }
    if (s[i] === "{") depth++;
    else if (s[i] === "}") { depth--; if (depth < 0) return "Unbalanced '{}' braces in LaTeX"; }
  }
  if (depth !== 0) return "Unbalanced '{}' braces in LaTeX";
  return null;
};

import MathRenderer from "@/components/MathRenderer";

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  initial?: BankQuestion | null;
  /** When set, new questions are stamped with this centre_id (ignored on update). */
  centreId?: string | null;
};

import { SUBJECTS, QUESTION_BANK_CLASSES, STREAMS, TEST_TYPES } from "@/lib/constants";
const DIFFICULTIES = ["easy", "medium", "hard"];

type QType = "mcq-single" | "mcq-multi" | "numerical" | "integer" | "assertion-reason";

const QuestionEditorDialog = ({ open, onClose, onSaved, initial, centreId }: Props) => {
  const { user } = useAuth();
  const [subject, setSubject] = useState("Physics");
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState("medium");
  const [classLevel, setClassLevel] = useState<string>("");
  const [stream, setStream] = useState<string>("");
  const [testType, setTestType] = useState<string>("");
  const [questionType, setQuestionType] = useState<QType>("mcq-single");
  const [text, setText] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [options, setOptions] = useState(["", "", "", ""]);
  const [optionImages, setOptionImages] = useState<string[]>(["", "", "", ""]);
  const [uploadingOpt, setUploadingOpt] = useState<number | null>(null);
  const [correct, setCorrect] = useState(0);
  const [correctMulti, setCorrectMulti] = useState<number[]>([]);
  const [numericalAnswer, setNumericalAnswer] = useState<string>("");
  const [tolerance, setTolerance] = useState<string>("0");
  const [marksCorrect, setMarksCorrect] = useState<number>(4);
  const [marksWrong, setMarksWrong] = useState<number>(-1);
  const [partial, setPartial] = useState(false);
  const [explanation, setExplanation] = useState("");
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    if (initial) {
      setSubject(initial.subject);
      setTopic(initial.topic || "");
      setDifficulty(initial.difficulty);
      setClassLevel(initial.class_level || "");
      setStream(initial.stream || "");
      setTestType(initial.test_type || "");
      setQuestionType((initial.question_type as QType) || "mcq-single");
      setText(initial.question_text);
      setImageUrl(initial.question_image_url || null);
      setOptions(initial.options.map((o) => o.text).concat(["", "", "", ""]).slice(0, 4));
      setOptionImages(((initial as any).option_images ?? []).concat(["", "", "", ""]).slice(0, 4).map((s: any) => String(s ?? "")));
      if (Array.isArray(initial.correct_answer)) {
        setCorrectMulti(initial.correct_answer as number[]);
        setCorrect(0);
      } else if (typeof initial.correct_answer === "number") {
        setCorrect(initial.correct_answer);
        setCorrectMulti([]);
      } else if (initial.correct_answer && typeof (initial.correct_answer as any).value === "number") {
        setCorrect((initial.correct_answer as any).value);
      }
      setNumericalAnswer(initial.numerical_answer != null ? String(initial.numerical_answer) : "");
      setTolerance(String(initial.tolerance ?? 0));
      setMarksCorrect(initial.marks_correct ?? 4);
      setMarksWrong(initial.marks_wrong ?? -1);
      setPartial(!!initial.partial_marking);
      setExplanation(initial.explanation || "");
    } else {
      setSubject("Physics");
      setTopic("");
      setDifficulty("medium");
      setClassLevel("");
      setStream("");
      setTestType("");
      setQuestionType("mcq-single");
      setText("");
      setImageUrl(null);
      setOptions(["", "", "", ""]);
      setOptionImages(["", "", "", ""]);
      setCorrect(0);
      setCorrectMulti([]);
      setNumericalAnswer("");
      setTolerance("0");
      setMarksCorrect(4);
      setMarksWrong(-1);
      setPartial(false);
      setExplanation("");
    }
  }, [initial, open]);

  if (!open) return null;

  const handleImageUpload = async (file: File) => {
    if (!user) return toast.error("Sign in required");
    if (file.size > 5 * 1024 * 1024) return toast.error("Image must be under 5MB");
    if (!file.type.startsWith("image/")) return toast.error("File must be an image");
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "png";
      const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("question-images")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) throw upErr;
      const { data: signed, error: signErr } = await supabase.storage
        .from("question-images")
        .createSignedUrl(path, 60 * 60 * 24 * 365 * 100);
      if (signErr || !signed?.signedUrl) throw signErr ?? new Error("Sign URL failed");
      setImageUrl(signed.signedUrl);
      toast.success("Image uploaded");
    } catch (e: any) {
      toast.error(e?.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const uploadOptionImage = async (oi: number, file: File) => {
    if (!user) return toast.error("Sign in required");
    if (file.size > 5 * 1024 * 1024) return toast.error("Image must be under 5MB");
    if (!file.type.startsWith("image/")) return toast.error("File must be an image");
    setUploadingOpt(oi);
    try {
      const ext = file.name.split(".").pop() || "png";
      const path = `${user.id}/opt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("question-images")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) throw upErr;
      const { data: signed, error: signErr } = await supabase.storage
        .from("question-images")
        .createSignedUrl(path, 60 * 60 * 24 * 365 * 100);
      if (signErr || !signed?.signedUrl) throw signErr ?? new Error("Sign URL failed");
      setOptionImages((prev) => {
        const next = [...prev];
        while (next.length <= oi) next.push("");
        next[oi] = signed.signedUrl;
        return next;
      });
      toast.success("Option image uploaded");
    } catch (e: any) {
      toast.error(e?.message || "Upload failed");
    } finally {
      setUploadingOpt(null);
    }
  };

  const isMcq = questionType === "mcq-single" || questionType === "mcq-multi" || questionType === "assertion-reason";
  const isMulti = questionType === "mcq-multi";
  const isNumeric = questionType === "numerical" || questionType === "integer";

  const save = async () => {
    if (inFlight.current || saving) return;
    if (!user) return toast.error("Sign in required");

    const cleanText = sanitize(text).trim();
    const cleanTopic = sanitize(topic).trim();
    const cleanExplanation = sanitize(explanation).trim();
    const cleanOptions = options.map((o) => sanitize(o).trim());

    if (!cleanText && !imageUrl) return toast.error("Add question text or an image");

    for (const [label, value] of [
      ["Question", cleanText],
      ["Explanation", cleanExplanation],
      ...(isMcq ? cleanOptions.map((o, i) => [`Option ${String.fromCharCode(65 + i)}`, o] as const) : []),
    ] as const) {
      if (!value) continue;
      const err = validateLatex(value);
      if (err) return toast.error(`${label}: ${err}`);
    }

    if (isMcq && cleanOptions.some((o) => !o)) return toast.error("All 4 options required for MCQ");
    if (isMulti && correctMulti.length === 0) return toast.error("Select at least one correct option");
    if (isNumeric && !numericalAnswer.trim()) return toast.error("Numerical answer required");
    // Integer-type questions also accept decimal answers (Bansal exam pattern).
    if (isNumeric && Number.isNaN(Number(numericalAnswer)))
      return toast.error("Answer must be a valid number");

    let correctAnswer: any;
    if (isMulti) correctAnswer = correctMulti.sort();
    else if (isMcq) correctAnswer = correct;
    else correctAnswer = null;

    const payload: any = {
      subject,
      topic: cleanTopic || null,
      difficulty,
      class_level: classLevel || null,
      stream: stream || null,
      test_type: testType || null,
      question_type: questionType,
      question_text: cleanText,
      question_image_url: imageUrl,
      options: isMcq ? cleanOptions.map((t, id) => ({ id, text: t })) : [],
      option_images: isMcq ? optionImages.slice(0, cleanOptions.length).map((s) => s || "") : [],
      correct_answer: correctAnswer,
      numerical_answer: isNumeric ? Number(numericalAnswer) : null,
      tolerance: isNumeric ? Number(tolerance || 0) : 0,
      marks_correct: marksCorrect,
      marks_wrong: marksWrong,
      partial_marking: isMulti ? partial : false,
      explanation: cleanExplanation || null,
    };

    inFlight.current = true;
    setSaving(true);

    try {
      // Fingerprint with pictures compared by content (most bank questions are
      // a single cropped image), then warn — never block — on a duplicate.
      const imageRefs = [
        ...extractImageRefs(payload.question_text),
        ...(payload.options as { text: string }[]).flatMap((o) => extractImageRefs(o.text)),
        ...(payload.question_image_url ? [payload.question_image_url as string] : []),
      ];
      const imageHashes = imageRefs.length ? await hashImageUrls(imageRefs) : new Map<string, string>();
      const next = fingerprintQuestion(payload, { resolveImage: (ref) => imageHashes.get(ref) });
      payload.content_hash = next.contentHash;
      payload.stem_hash = next.stemHash;
      // Editing without touching the question itself does not re-ask.
      const unchanged =
        !!initial &&
        initial.question_text === payload.question_text &&
        (initial.question_image_url ?? null) === (payload.question_image_url ?? null) &&
        JSON.stringify(initial.options ?? []) === JSON.stringify(payload.options);
      if (!unchanged) {
        const lookup = await lookupBankDuplicates([next], { excludeIds: initial ? [initial.id] : [] });
        const twin = lookup.byContent.get(next.contentHash)?.[0];
        if (twin) {
          const where = [twin.subject, twin.class_level && `Class ${twin.class_level}`, twin.topic].filter(Boolean).join(" · ");
          if (!window.confirm(`This question is already in the Question Bank${where ? ` (${where})` : ""}.\n\nSave it anyway?`)) return;
        }
      }

      const res = initial
        ? await updateBankRow(initial.id, payload)
        : await insertBankRows([{ ...payload, created_by: user.id, centre_id: centreId ?? null }]);
      if (res.error) {
        toast.error(res.error.message);
        return;
      }
      toast.success(initial ? "Question updated" : "Question added");
      onSaved();
      onClose();
    } catch (e: any) {
      toast.error(e?.message || "Save failed");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  const toggleMulti = (i: number) => {
    setCorrectMulti((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-card border border-border shadow-xl">
        <div className="sticky top-0 flex items-center justify-between border-b border-border bg-card px-5 py-3 z-10">
          <h2 className="text-base font-bold text-foreground">{initial ? "Edit Question" : "New Question"}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-muted-foreground hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="text-xs font-semibold text-foreground">Subject</label>
              <select value={subject} onChange={(e) => setSubject(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none">
                {SUBJECTS.map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Topic</label>
              <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Kinematics" className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none" />
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Difficulty</label>
              <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none capitalize">
                {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Type</label>
              <select value={questionType} onChange={(e) => setQuestionType(e.target.value as QType)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none">
                <option value="mcq-single">MCQ (single)</option>
                <option value="mcq-multi">MCQ (multi-correct)</option>
                <option value="numerical">Numerical</option>
                <option value="integer">Integer</option>
                <option value="assertion-reason">Assertion–Reason</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-foreground">Class</label>
              <select value={classLevel} onChange={(e) => setClassLevel(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none">
                <option value="">Unclassified</option>
                {QUESTION_BANK_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Stream</label>
              <select value={stream} onChange={(e) => setStream(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none">
                <option value="">Unclassified</option>
                {STREAMS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Test Type</label>
              <select value={testType} onChange={(e) => setTestType(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none">
                <option value="">Unclassified</option>
                {TEST_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground flex items-center gap-3 flex-wrap">
            <span className="font-semibold text-foreground">Equation tips:</span>
            <span className="inline-flex items-center gap-1"><Sigma className="h-3 w-3" /> Inline: <code className="px-1 bg-background rounded">$x^2$</code></span>
            <span className="inline-flex items-center gap-1"><Sigma className="h-3 w-3" /> Block: <code className="px-1 bg-background rounded">$$\frac{`{a}{b}`}$$</code></span>
            <span className="inline-flex items-center gap-1"><FlaskConical className="h-3 w-3" /> Chemistry: <code className="px-1 bg-background rounded">$\ce{`{H2SO4}`}$</code></span>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-foreground">Question</label>
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Live preview ↓</span>
            </div>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Solve $x^2 + 5x + 6 = 0$" className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none resize-none font-mono" />
            {(() => {
              const err = text ? validateLatex(text) : null;
              return (
                <div className={`mt-2 rounded-lg border px-3 py-2 text-sm min-h-[2.25rem] ${err ? "border-destructive/40 bg-destructive/5" : "border-border bg-muted/40"}`}>
                  {text ? (
                    err ? <p className="text-xs text-destructive">⚠ {err}</p> : <MathRenderer content={text} />
                  ) : (
                    <p className="text-xs text-muted-foreground italic">Preview appears here as you type…</p>
                  )}
                </div>
              );
            })()}
          </div>

          {/* QUESTION IMAGE */}
          <div>
            <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <ImageIcon className="h-3.5 w-3.5" /> Question Image (optional — diagrams, circuits, structures)
            </label>
            <div className="mt-1 flex items-start gap-3">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImageUpload(f);
                  e.target.value = "";
                }}
              />
              {imageUrl ? (
                <div className="relative">
                  <img src={imageUrl} alt="Question" className="max-h-40 rounded-lg border border-border" />
                  <button
                    type="button"
                    onClick={() => setImageUrl(null)}
                    className="absolute -top-2 -right-2 rounded-full bg-destructive text-destructive-foreground p-1 shadow"
                    aria-label="Remove image"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="inline-flex items-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-4 py-3 text-xs font-medium text-muted-foreground hover:bg-muted disabled:opacity-50"
                >
                  {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  {uploading ? "Uploading…" : "Upload image (PNG/JPG, ≤5MB)"}
                </button>
              )}
            </div>
          </div>

          {/* MCQ OPTIONS */}
          {isMcq && options.map((opt, oi) => (
            <div key={oi} className="flex items-start gap-2">
              {isMulti ? (
                <input
                  type="checkbox"
                  checked={correctMulti.includes(oi)}
                  onChange={() => toggleMulti(oi)}
                  className="shrink-0 mt-3"
                />
              ) : (
                <input
                  type="radio"
                  checked={correct === oi}
                  onChange={() => setCorrect(oi)}
                  className="shrink-0 mt-3"
                />
              )}
              <span className="text-xs font-bold w-5 mt-3">{String.fromCharCode(65 + oi)}.</span>
              <div className="flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <input
                    value={opt}
                    onChange={(e) => {
                      const next = [...options];
                      next[oi] = e.target.value;
                      setOptions(next);
                    }}
                    placeholder={`Option ${oi + 1} (LaTeX allowed: $x=2$)`}
                    className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none font-mono"
                  />
                  {optionImages[oi] ? (
                    <div className="flex items-center gap-1">
                      <img src={optionImages[oi]} alt="" className="h-9 w-9 rounded border border-border object-cover" />
                      <label className="cursor-pointer rounded bg-primary/10 px-1.5 py-1 text-[10px] font-semibold text-primary" title="Replace">
                        ↻
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadOptionImage(oi, f); e.target.value = ""; }} />
                      </label>
                      <button type="button" onClick={() => setOptionImages((prev) => { const n = [...prev]; n[oi] = ""; return n; })} className="rounded bg-destructive/10 px-1.5 py-1 text-[10px] font-semibold text-destructive">×</button>
                    </div>
                  ) : (
                    <label className="cursor-pointer rounded-md border border-dashed border-border px-2 py-2 text-[10px] font-semibold text-muted-foreground hover:bg-muted" title="Add image to this option">
                      {uploadingOpt === oi ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImageIcon className="h-3 w-3" />}
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadOptionImage(oi, f); e.target.value = ""; }} />
                    </label>
                  )}
                </div>
                {(() => {
                  const err = opt ? validateLatex(opt) : null;
                  return (
                    <div className={`rounded-md border px-2 py-1 text-xs min-h-[1.75rem] ${err ? "border-destructive/40 bg-destructive/5" : "border-border bg-muted/40"}`}>
                      {opt ? (
                        err ? <span className="text-destructive">⚠ {err}</span> : <MathRenderer content={opt} inline />
                      ) : (
                        <span className="text-muted-foreground italic">Live preview…</span>
                      )}
                    </div>
                  );
                })()}
                {optionImages[oi] && (
                  <img src={optionImages[oi]} alt="" className="max-h-28 rounded border border-border" />
                )}
              </div>
            </div>
          ))}

          {/* NUMERIC ANSWER */}
          {isNumeric && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-foreground">
                  Correct Answer (decimal allowed)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. -3.14"
                  value={numericalAnswer}
                  onChange={(e) => {
                    const raw = e.target.value;
                    // digits, one leading minus, one decimal point — allowed for both
                    // numerical and integer types (Bansal exam pattern).
                    let cleaned = raw.replace(/[^0-9.\-]/g, "");
                    const neg = cleaned.startsWith("-");
                    cleaned = cleaned.replace(/-/g, "");
                    const firstDot = cleaned.indexOf(".");
                    if (firstDot !== -1) {
                      cleaned =
                        cleaned.slice(0, firstDot + 1) +
                        cleaned.slice(firstDot + 1).replace(/\./g, "");
                    }
                    cleaned = (neg ? "-" : "") + cleaned;
                    setNumericalAnswer(cleaned);
                  }}
                  className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-foreground">Tolerance (±)</label>
                <input
                  type="number"
                  step="any"
                  value={tolerance}
                  onChange={(e) => setTolerance(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
                />
              </div>
            </div>
          )}

          {/* MARKING SCHEME */}
          <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-3">
            <p className="text-xs font-bold text-foreground uppercase tracking-wider">Marking Scheme</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-foreground">Positive (Correct)</label>
                <input
                  type="number"
                  step="any"
                  value={marksCorrect}
                  onChange={(e) => setMarksCorrect(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-foreground">Negative (Wrong)</label>
                <input
                  type="number"
                  step="any"
                  value={marksWrong}
                  onChange={(e) => setMarksWrong(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
                />
              </div>
            </div>
            {isMulti && (
              <label className="flex items-start gap-2 text-xs text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={partial}
                  onChange={(e) => setPartial(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-semibold">Enable partial marking</span>
                  <span className="block text-muted-foreground mt-0.5">
                    Proportional credit when a subset of correct options is selected and no wrong picks are made (JEE Advanced multi-correct rule).
                  </span>
                </span>
              </label>
            )}
          </div>

          <div>
            <label className="text-xs font-semibold text-foreground">Explanation (optional)</label>
            <textarea value={explanation} onChange={(e) => setExplanation(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none resize-none font-mono" />
            {explanation && (
              <div className="mt-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
                <MathRenderer content={explanation} />
              </div>
            )}
          </div>
        </div>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-border bg-card px-5 py-3">
          <button onClick={onClose} className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground">Cancel</button>
          <button disabled={saving} onClick={save} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50 inline-flex items-center gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save
          </button>
        </div>
      </div>
    </div>
  );
};

export default QuestionEditorDialog;
