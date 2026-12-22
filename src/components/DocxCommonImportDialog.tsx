import { useEffect, useRef, useState } from "react";
import {
  Upload,
  X,
  FileText,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Trash2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { dropKnownDuplicates, insertBankRows, withFingerprint } from "@/lib/bankDuplicates";
import { docxImageResolver } from "@/lib/docxImport/fingerprintDocx";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import {
  parseCommonDocxQuestions,
} from "@/lib/docxImport/parseCommonDocx";
import type { ParsedDocxQuestion, DocxImage, ParsedQuestionType } from "@/lib/docxImport/parseDocx";
import {
  uploadParsedImages,
  removeOrphanedBatchImages,
  replaceMarkersWithUrls,
  firstImageForSlot,
} from "@/lib/docxImport/uploadImages";
import { SUBJECTS, QUESTION_BANK_CLASSES, STREAMS, TEST_TYPES } from "@/lib/constants";
import { streamFromExamPattern } from "@/lib/examPattern";
import MathRenderer from "@/components/MathRenderer";
import { syncTestStats } from "@/lib/tests/syncTestStats";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Receives the test id that was imported into (null for bank imports). */
  onImported: (targetTestId?: string | null) => void;
  testId?: string;
  defaultSubject?: string;
  /** "test" (default) imports into test_questions; "bank" imports into question_bank. */
  target?: "test" | "bank";
  /** Exam pattern of the target test, used to restrict subject choices (e.g. jee-main → no Biology)
   * and to default the bank rows' Stream (jee-main/jee-advanced → "JEE", etc). */
  examPattern?: string;
  /** Parent test option-label setting. Auto means exam pattern / detected style decides. */
  optionLabelStyle?: "auto" | "numeric" | "alpha";
  /** When set (bank target only), question_bank rows created by this import are stamped with this centre_id. */
  centreId?: string | null;
  /** Parent test's Test Type — defaults the bank rows' Test Type tag so admins don't re-pick what they already chose. */
  defaultTestType?: string;
  /** Parent test's derived batch Class (e.g. "XI", "XII") — defaults the bank rows' Class tag when unambiguous. */
  defaultClassLevel?: string;
};

type Step = "upload" | "preview" | "uploading" | "saving" | "done";
type TestRow = { id: string; title: string; slug: string };

// Default marking scheme requested by the user for Common-method.
const DEFAULT_MARKS: Record<ParsedQuestionType, { c: number; w: number; u: number; partial: boolean }> = {
  "mcq-single": { c: 4, w: -1, u: 0, partial: false },
  "mcq-multi": { c: 4, w: -2, u: 0, partial: true },
  integer: { c: 4, w: 0, u: 0, partial: false },
  numerical: { c: 4, w: 0, u: 0, partial: false },
  "match-following": { c: 4, w: -1, u: 0, partial: false },
};

// A question already in the target test, as the replace is about to delete it.
type ExistingQuestion = { subject: string | null; type: string; c: number; w: number };

// Collapses a per-question list into contiguous `from–to` runs of equal value,
// keyed by the (new) question numbers the values are being mapped onto.
const toRuns = <T,>(nums: number[], values: T[], same: (a: T, b: T) => boolean) => {
  const runs: { from: number; to: number; value: T }[] = [];
  nums.forEach((n, i) => {
    const last = runs[runs.length - 1];
    if (last && last.to === n - 1 && same(last.value, values[i])) last.to = n;
    else runs.push({ from: n, to: n, value: values[i] });
  });
  return runs;
};

const typeLabel = (t: ParsedQuestionType) =>
  t === "mcq-single"
    ? "Single correct"
    : t === "mcq-multi"
      ? "Multiple correct"
      : t === "integer"
        ? "Integer"
        : t === "numerical"
          ? "Numerical"
          : "Match";

const DocxCommonImportDialog = ({
  open,
  onClose,
  onImported,
  testId,
  defaultSubject,
  target = "test",
  examPattern,
  optionLabelStyle = "auto",
  centreId,
  defaultTestType,
  defaultClassLevel,
}: Props) => {
  const { user } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);

  // Pattern-aware subject pool
  const patternSubjects = (() => {
    const p = (examPattern ?? "").toLowerCase();
    if (p.includes("neet")) return ["Physics", "Chemistry", "Biology"];
    if (p.includes("jee")) return ["Physics", "Chemistry", "Mathematics"];
    return [...SUBJECTS];
  })();
  const allowedSubjects = patternSubjects;
  const [step, setStep] = useState<Step>("upload");
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [questions, setQuestions] = useState<ParsedDocxQuestion[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [imgProgress, setImgProgress] = useState({ done: 0, total: 0 });
  const [subject, setSubject] = useState<string>(defaultSubject && allowedSubjects.includes(defaultSubject) ? defaultSubject : allowedSubjects[0]);
  // Applied to every question_bank row created by this import (both the
  // target="bank" path and target="test"'s bank mirror) — a single uploaded
  // paper is almost always one class/stream/test type throughout. Class, Stream and
  // Test Type default from the parent test's batch codes / exam pattern / test type
  // (already chosen once when creating the test) rather than asking again.
  const [classLevel, setClassLevel] = useState(() => defaultClassLevel ?? "");
  const [stream, setStream] = useState(() => streamFromExamPattern(examPattern) ?? "");
  const [testType, setTestType] = useState(() => defaultTestType ?? "");

  useEffect(() => {
    if (open) {
      if (defaultClassLevel !== undefined) setClassLevel(defaultClassLevel);
      if (defaultTestType !== undefined) setTestType(defaultTestType);
      if (examPattern) setStream(streamFromExamPattern(examPattern) ?? "");
    }
  }, [open, defaultClassLevel, defaultTestType, examPattern]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imported, setImported] = useState({ ok: 0, failed: 0 });

  // Subject-by-range tagging: e.g. [{from:1,to:30,subject:"Physics"}, ...]
  type SubjectRange = { from: number; to: number; subject: string };
  const [subjectRanges, setSubjectRanges] = useState<SubjectRange[]>([]);

  // Marks-by-range tagging: e.g. [{from:1,to:14,marksCorrect:4,marksWrong:-1}, ...]
  // Optional — uncovered questions fall back to DEFAULT_MARKS[q.type].
  type MarksRange = { from: number; to: number; marksCorrect: number; marksWrong: number };
  const [marksRanges, setMarksRanges] = useState<MarksRange[]>([]);

  const [selectedTestId, setSelectedTestId] = useState<string | null>(testId ?? null);

  // Replace mode deletes the target test's questions, and with them the only
  // record of its marks/subject layout (ranges are dialog-local, never stored).
  // Snapshot that layout up front so it can be carried onto the new questions.
  const replaceTargetId = target === "test" ? (testId ?? selectedTestId) : null;
  const [existingQs, setExistingQs] = useState<ExistingQuestion[] | null>(null);
  const [parseToken, setParseToken] = useState(0);
  const [carryOver, setCarryOver] = useState<
    | { kind: "preserved"; subjectsKept: boolean; typeChanged: number[] }
    | { kind: "mismatch"; existingCount: number; marks: MarksRange[]; subjects: SubjectRange[] }
    | null
  >(null);

  useEffect(() => {
    setExistingQs(null);
    if (!open || !replaceTargetId) return;
    let ignore = false;
    supabase
      .from("test_questions")
      .select("position, subject, question_type, marks_correct, marks_wrong")
      .eq("test_id", replaceTargetId)
      .order("position")
      .then(({ data }) => {
        if (ignore) return;
        setExistingQs(
          (data ?? []).map((r) => ({
            subject: r.subject,
            type: r.question_type,
            c: Number(r.marks_correct),
            w: Number(r.marks_wrong),
          })),
        );
      });
    return () => { ignore = true; };
  }, [open, replaceTargetId]);

  // Once a file is parsed and the snapshot is in, rebuild ranges from the old
  // layout. Same question count → carry it over (warning on any position whose
  // question type changed). Different count → don't guess; show the admin the
  // mismatch and let them apply the old ranges explicitly.
  useEffect(() => {
    if (parseToken === 0 || !existingQs || existingQs.length === 0 || questions.length === 0) {
      setCarryOver(null);
      return;
    }
    const n = Math.min(existingQs.length, questions.length);
    const nums = questions.slice(0, n).map((q) => q.number);
    const old = existingQs.slice(0, n);
    const marks: MarksRange[] = toRuns(nums, old.map((e) => ({ c: e.c, w: e.w })), (a, b) => a.c === b.c && a.w === b.w)
      .map((r) => ({ from: r.from, to: r.to, marksCorrect: r.value.c, marksWrong: r.value.w }));
    const subjects: SubjectRange[] = old.every((e) => e.subject && allowedSubjects.includes(e.subject))
      ? toRuns(nums, old.map((e) => e.subject as string), (a, b) => a === b)
        .map((r) => ({ from: r.from, to: r.to, subject: r.value }))
      : [];
    const numbersContiguous = nums.every((x, i) => i === 0 || x === nums[i - 1] + 1);

    if (existingQs.length === questions.length && numbersContiguous) {
      setMarksRanges(marks);
      if (subjects.length) setSubjectRanges(subjects);
      setCarryOver({
        kind: "preserved",
        subjectsKept: subjects.length > 0,
        typeChanged: questions.filter((q, i) => q.type !== existingQs[i].type).map((q) => q.number),
      });
    } else {
      setCarryOver({ kind: "mismatch", existingCount: existingQs.length, marks, subjects });
    }
    // Only re-run on a new parse or a new target test, never on range edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parseToken, existingQs]);
  const [tests, setTests] = useState<TestRow[]>([]);
  const [detectedOptionStyle, setDetectedOptionStyle] = useState<"numeric" | "alpha" | null>(null);
  const isNeetPattern = (examPattern ?? "").toLowerCase().includes("neet");
  // JEE Main uses a uniform 4/-1 scheme for every question type (unlike the
  // per-type defaults below, where integer/numerical questions default to no
  // negative marking).
  const isJeeMainPattern = /jee.*main/i.test(examPattern ?? "");
  const effectiveOptionStyle: "numeric" | "alpha" =
    optionLabelStyle === "numeric" || optionLabelStyle === "alpha"
      ? optionLabelStyle
      : isNeetPattern
        ? "numeric"
        : detectedOptionStyle ?? "alpha";

  const subjectForNumber = (n: number): string => {
    // Iterate in reverse so the most-recently-added (typically narrower / more
    // specific) range wins over the initial auto-seeded "covers everything"
    // range. Without this, an outer 1–N range always shadows a nested 31–60
    // range and every question ends up tagged with the first subject.
    for (let i = subjectRanges.length - 1; i >= 0; i--) {
      const r = subjectRanges[i];
      if (n >= r.from && n <= r.to) return r.subject;
    }
    return subject;
  };

  // Resolve marks for a given question number + type. Range wins over type defaults.
  const marksForNumber = (n: number, type: ParsedQuestionType): { c: number; w: number } => {
    for (let i = marksRanges.length - 1; i >= 0; i--) {
      const r = marksRanges[i];
      if (n >= r.from && n <= r.to) return { c: r.marksCorrect, w: r.marksWrong };
    }
    if (isJeeMainPattern) return { c: 4, w: -1 };
    const d = DEFAULT_MARKS[type];
    return { c: d.c, w: d.w };
  };

  useEffect(() => {
    if (!open) return;
    if (target === "bank") return;
    if (testId) {
      setSelectedTestId(testId);
      return;
    }
    supabase
      .from("tests")
      .select("id, title, slug")
      .order("created_at", { ascending: false })
      .limit(150)
      .then(({ data }) => setTests((data ?? []) as TestRow[]));
  }, [open, testId, target]);

  if (!open) return null;

  const reset = () => {
    setStep("upload");
    setFileName("");
    setQuestions([]);
    setWarnings([]);
    setImgProgress({ done: 0, total: 0 });
    setErrorMsg(null);
    setImported({ ok: 0, failed: 0 });
    setSubjectRanges([]);
    setMarksRanges([]);
    setParseToken(0);
    setDetectedOptionStyle(null);
    setClassLevel("");
    setStream(streamFromExamPattern(examPattern) ?? "");
    setTestType(defaultTestType ?? "");
    if (!testId) setSelectedTestId(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleClose = () => {
    if (step === "uploading" || step === "saving") return;
    reset();
    onClose();
  };

  const handleFile = async (file: File) => {
    if (!/\.docx$/i.test(file.name)) {
      toast.error("Please upload a .docx file.");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast.error("File too large (max 25 MB).");
      return;
    }
    setParsing(true);
    setFileName(file.name);
    setErrorMsg(null);
    try {
      const result = await parseCommonDocxQuestions(file);
      if (result.questions.length === 0) {
        setErrorMsg(
          "No questions detected. Common-method expects a 3-column table: [number] [question + options together] [answer letter or integer].",
        );
        setStep("upload");
        return;
      }
      setQuestions(result.questions);
      setWarnings(result.warnings);
      setDetectedOptionStyle(result.detectedOptionStyle);
      const nums = result.questions.map((q) => q.number).filter((n) => Number.isFinite(n));
      const minN = nums.length ? Math.min(...nums) : 1;
      const maxN = nums.length ? Math.max(...nums) : result.questions.length;
      setSubjectRanges([{ from: minN, to: maxN, subject: allowedSubjects[0] }]);
      setMarksRanges([]);
      // Triggers carrying the target test's existing marks/subject layout over.
      setParseToken((t) => t + 1);
      setStep("preview");
    } catch (e: any) {
      setErrorMsg(e?.message ?? "Failed to read the document.");
      setStep("upload");
    } finally {
      setParsing(false);
    }
  };

  const updateQ = (idx: number, patch: Partial<ParsedDocxQuestion>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const removeQ = (idx: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const changeType = (idx: number, newType: ParsedQuestionType) => {
    const q = questions[idx];
    let correctAnswer: any = q.correctAnswer;
    let options = q.options;
    if (newType === "mcq-single") {
      const v = Array.isArray(q.correctAnswer)
        ? (q.correctAnswer as number[])[0] ?? null
        : typeof q.correctAnswer === "number"
          ? q.correctAnswer
          : null;
      correctAnswer = v;
      options = options.length ? options : [0, 1, 2, 3].map((id) => ({ id, text: "" }));
    } else if (newType === "mcq-multi") {
      correctAnswer = Array.isArray(q.correctAnswer)
        ? q.correctAnswer
        : typeof q.correctAnswer === "number"
          ? [q.correctAnswer]
          : [];
      options = options.length ? options : [0, 1, 2, 3].map((id) => ({ id, text: "" }));
    } else if (newType === "integer" || newType === "numerical") {
      const v =
        q.correctAnswer && typeof q.correctAnswer === "object" && "value" in q.correctAnswer
          ? q.correctAnswer
          : { value: 0 };
      correctAnswer = v;
      options = [];
    }
    updateQ(idx, { type: newType, correctAnswer, options });
  };

  const setSingleAnswer = (idx: number, letter: string) => {
    const v = letter.charCodeAt(0) - 65;
    updateQ(idx, { correctAnswer: v, correctRaw: letter });
  };

  const toggleMultiAnswer = (idx: number, letter: string) => {
    const v = letter.charCodeAt(0) - 65;
    const q = questions[idx];
    const cur = Array.isArray(q.correctAnswer) ? [...(q.correctAnswer as number[])] : [];
    const i = cur.indexOf(v);
    if (i >= 0) cur.splice(i, 1);
    else cur.push(v);
    cur.sort();
    updateQ(idx, { correctAnswer: cur, correctRaw: cur.map((n) => String.fromCharCode(65 + n)).join(",") });
  };

  const setNumericAnswer = (idx: number, raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      updateQ(idx, { correctAnswer: { value: 0 }, correctRaw: raw });
      return;
    }
    updateQ(idx, { correctAnswer: { value: n }, correctRaw: raw });
  };

  const validate = (): string | null => {
    // Require every parsed question to be covered by a subject range (or have explicit subject)
    const uncovered: number[] = [];
    for (const q of questions) {
      if (q.subject && allowedSubjects.includes(q.subject)) continue;
      const hit = subjectRanges.find((r) => q.number >= r.from && q.number <= r.to);
      if (!hit) uncovered.push(q.number);
    }
    if (uncovered.length) {
      return `Tag a subject for question${uncovered.length === 1 ? "" : "s"} ${uncovered.slice(0, 8).join(", ")}${uncovered.length > 8 ? "…" : ""}. Use "Add range" or "Auto-split equally".`;
    }
    for (const q of questions) {
      if (!q.stemHtml && !q.stemText) return `Q${q.number} has no question content`;
      if (q.type === "mcq-single" && typeof q.correctAnswer !== "number")
        return `Q${q.number} needs a correct option (A-D)`;
      if (q.type === "mcq-multi" && (!Array.isArray(q.correctAnswer) || (q.correctAnswer as number[]).length === 0))
        return `Q${q.number} needs at least one correct option`;
      if ((q.type === "integer" || q.type === "numerical") && (!q.correctAnswer || typeof q.correctAnswer !== "object"))
        return `Q${q.number} needs a numeric answer`;
    }
    return null;
  };

  const autoSplitSubjects = () => {
    const nums = questions.map((q) => q.number).filter((n) => Number.isFinite(n));
    if (!nums.length) return;
    const minN = Math.min(...nums);
    const maxN = Math.max(...nums);
    const total = maxN - minN + 1;
    const k = allowedSubjects.length;
    const per = Math.ceil(total / k);
    const ranges = allowedSubjects.map((s, i) => ({
      from: minN + i * per,
      to: Math.min(maxN, minN + (i + 1) * per - 1),
      subject: s,
    })).filter((r) => r.from <= r.to);
    setSubjectRanges(ranges);
    toast.success(`Split into ${ranges.length} subjects equally`);
  };

  const OPTION_SLOTS: DocxImage["slot"][] = ["optionA", "optionB", "optionC", "optionD"];

  const buildRow = (q: ParsedDocxQuestion, batchId: string) => {
    const stemHtml = replaceMarkersWithUrls(q.stemHtml, q.images);
    const stemImg = firstImageForSlot(q.images, "stem");
    const stemHasInlineImg = /<img\b/i.test(stemHtml);
    // Options can be image-only (cropped-paper imports) — resolve any inline
    // image markers to real URLs, and fall back to the option's own image
    // slot (optionA-D) when the option has no text at all.
    const resolvedOptions = (q.type === "integer" || q.type === "numerical")
      ? q.options
      : q.options.map((o) => ({ ...o, text: replaceMarkersWithUrls(o.text, q.images) }));
    const optionImages = (q.type === "integer" || q.type === "numerical")
      ? []
      : OPTION_SLOTS.map((slot, i) => (resolvedOptions[i]?.text ? "" : firstImageForSlot(q.images, slot) ?? ""));

    return {
      subject: q.subject || subjectForNumber(q.number),
      topic: q.topic || null,
      question_text: stemHtml || q.stemText,
      question_image_url: stemHasInlineImg ? null : stemImg,
      question_type: q.type,
      options: resolvedOptions,
      option_images: optionImages,
      match_left: null,
      correct_answer: q.correctAnswer,
      numerical_answer:
        q.type === "numerical" || q.type === "integer"
          ? (q.correctAnswer as { value: number })?.value ?? null
          : null,
      explanation: null,
      import_batch_id: batchId,
      source_filename: fileName,
    };
  };

  const handleConfirm = async () => {
    if (!user) {
      toast.error("Sign in required");
      return;
    }
    const v = validate();
    if (v) {
      toast.error(v);
      return;
    }
    if (target === "test" && !testId && !selectedTestId) {
      toast.error("Pick a test to import questions into.");
      return;
    }
    const targetTestId = target === "test" ? (testId ?? selectedTestId!) : null;

    setStep("uploading");
    const { data: batch, error: batchErr } = await supabase
      .from("question_import_batches")
      .insert({
        uploaded_by: user.id,
        target_type: target,
        target_id: targetTestId,
        filename: fileName,
        question_count: questions.length,
        image_count: questions.reduce((s, q) => s + q.images.length, 0),
        status: "in_progress",
      })
      .select("id")
      .single();

    if (batchErr || !batch) {
      toast.error(batchErr?.message ?? "Could not create import batch");
      setStep("preview");
      return;
    }
    const batchId = batch.id as string;

    setImgProgress({ done: 0, total: questions.reduce((s, q) => s + q.images.length, 0) });
    const { failed } = await uploadParsedImages(batchId, questions, (done, total) =>
      setImgProgress({ done, total }),
    );
    if (failed > 0) {
      toast.warning(`${failed} image(s) failed to upload — saving without them.`);
    }

    setStep("saving");

    let okCount = 0;
    let failCount = 0;
    // Once an insert has been sent we can no longer prove (RLS-scoped reads, timeouts
    // that commit server-side) that no row references this batch's files, so we never
    // clean them up after that point.
    let insertAttempted = false;

    try {
      if (target === "test" && targetTestId) {

        // Replace mode: importing into a test replaces its existing questions.
        //  - Normal tests: delete the old rows, insert the new ones.
        //  - Tests that students have already attempted: the database forbids deleting their
        //    questions (answers point at the question ids), so we UPDATE the existing rows in
        //    place instead (same ids, new text/images/answer key) and append any extras. This is
        //    what lets an admin repair a past test whose images were lost.
        const { data: existingRows } = await supabase
          .from("test_questions")
          .select("id, position, question_type")
          .eq("test_id", targetTestId)
          .order("position");

        let inPlace = false;
        if (existingRows && existingRows.length > 0) {
          const { error: delErr } = await supabase
            .from("test_questions")
            .delete()
            .eq("test_id", targetTestId);
          if (delErr) {
            if (/already has student attempts/i.test(delErr.message ?? "")) inPlace = true;
            else throw delErr;
          }

          // NOTE: the old images are deliberately NOT deleted from storage.
          // Duplicated tests, the question bank mirror, and earlier imports all
          // keep pointing at these same files (duplicateTest copies the image
          // URLs verbatim). Deleting them here silently broke every other test
          // that shared them — including a live exam (Nov 1 2026). Orphaned
          // files only cost storage; a missing image costs a whole exam.

          if (!inPlace) {
            toast.info(`Replaced ${existingRows.length} existing question${existingRows.length === 1 ? "" : "s"} in this test.`);
          }
        }

        const startPos = 0;

        const rows = questions.map((q, i) => {
          const base = buildRow(q, batchId);
          const baseMarks = DEFAULT_MARKS[q.type];
          const ranged = marksForNumber(q.number, q.type);
          return {
            test_id: targetTestId,
            position: startPos + i,
            marks_correct: ranged.c,
            marks_wrong: ranged.w,
            marks_unanswered: baseMarks.u,
            partial_marking: baseMarks.partial,
            ...base,
          };
        });

        // Pre-flight for in-place mode — BEFORE anything on the live test is modified.
        if (inPlace) {
          const oldRows = existingRows ?? [];
          if (rows.length < oldRows.length) {
            throw new Error(
              `This test already has student attempts, so its ${oldRows.length} questions can't be removed. The uploaded paper has only ${rows.length} questions — upload a paper with at least ${oldRows.length}.`,
            );
          }
          // Wrong-file guard: students' answers stay attached to question ids, so a different
          // paper would silently re-score everyone against unrelated questions. A repaired copy
          // of the same paper keeps its question types; refuse if many positions differ.
          const typeMismatches = oldRows.filter((o, i) => o.question_type && o.question_type !== rows[i].question_type).length;
          if (oldRows.length > 0 && typeMismatches / oldRows.length > 0.1) {
            throw new Error(
              `This doesn't look like the paper originally uploaded to this test: ${typeMismatches} of ${oldRows.length} questions have a different type (MCQ/numerical). Students already attempted this test, so only a corrected copy of the same paper can be uploaded.`,
            );
          }
        }

        // Mark the test as common-method; pin the resolved option label style so NEET + Auto renders 1/2/3/4.
        // (Done only after the pre-flight above, so a refused import never touches the live test.)
        {
          const update: Record<string, unknown> = {
            import_method: "common",
            option_label_style: effectiveOptionStyle,
          };
          await supabase.from("tests").update(update as any).eq("id", targetTestId);
        }

        if (inPlace) {
          const oldRows = existingRows ?? [];
          insertAttempted = true; // rows now reference this batch's images: never clean them up
          // Update the existing rows in place, a few at a time (not 80 at once — that is what
          // saturated the API on Nov 2).
          const CHUNK = 5;
          for (let i = 0; i < oldRows.length; i += CHUNK) {
            const results = await Promise.all(
              oldRows.slice(i, i + CHUNK).map((old, j) => {
                const { test_id: _t, ...fields } = rows[i + j];
                // Same end state as delete + insert: reset every scoring/answer-key column the
                // importer owns so nothing stale (old range, tolerance, multi-answer keys,
                // solution, explanation) survives onto the new question. is_bonus is kept on
                // purpose: it is a deliberate admin decision (logged) about that question slot.
                const fresh = {
                  ...fields,
                  answer_range_min: null,
                  answer_range_max: null,
                  tolerance: null,
                  numerical_answers: null,
                  answer_count: 1,
                  answer_match_mode: "all",
                  answer_order_matters: false,
                  answer_format: null,
                  stem_image_url: null,
                  solution_image_url: null,
                  sub_topic: null,
                };
                return supabase.from("test_questions").update(fresh as any).eq("id", old.id).eq("test_id", targetTestId);
              }),
            );
            const firstErr = results.find((r) => r.error)?.error;
            if (firstErr) throw firstErr;
          }
          const extras = rows.slice(oldRows.length);
          if (extras.length > 0) {
            const { error: addErr } = await supabase.from("test_questions").insert(extras as any);
            if (addErr) throw addErr;
          }
          toast.info(
            `This test already has student attempts, so its ${oldRows.length} question${oldRows.length === 1 ? "" : "s"} were updated in place` +
              (extras.length ? ` and ${extras.length} new one${extras.length === 1 ? " was" : "s were"} added.` : "."),
          );
        } else {
          insertAttempted = true;
          const { error: insErr } = await supabase.from("test_questions").insert(rows as any);
          if (insErr) throw insErr;
        }

        // Verify rows actually landed
        const { count, error: cntErr } = await supabase
          .from("test_questions")
          .select("id", { count: "exact", head: true })
          .eq("test_id", targetTestId)
          .eq("import_batch_id", batchId);
        if (cntErr) throw cntErr;
        if ((count ?? 0) < rows.length) {
          throw new Error(`Only ${count ?? 0}/${rows.length} questions were saved (RLS or permission issue).`);
        }

        okCount = rows.length;
        await syncTestStats(targetTestId);
        if (inPlace) {
          // Marks/answer key may have changed (the pending-rescore trigger does not watch marks),
          // so re-score the already-submitted attempts against the updated questions.
          const { data: rs, error: rsErr } = await supabase.rpc("rescore_test", {
            _test_id: targetTestId,
            _note: "paper re-imported in place",
          });
          if (rsErr) {
            toast.warning(`Questions updated, but re-scoring submitted attempts failed: ${rsErr.message}. Open the test and press Save to retry.`);
          } else {
            const r = rs as { rescored?: number } | null;
            toast.success(`Re-scored ${r?.rescored ?? 0} submitted attempt(s) against the updated questions.`);
          }
        }

        // Also mirror into the Question Bank so imported papers are reusable
        // across tests, matching the Master-method import's behavior.
        const bankRows = questions.map((q) => {
          const base = buildRow(q, batchId);
          const baseMarks = DEFAULT_MARKS[q.type];
          const ranged = marksForNumber(q.number, q.type);
          // Images are uploaded by now: fingerprint them by content, not by URL.
          return withFingerprint({
            created_by: user.id,
            centre_id: centreId ?? null,
            difficulty: "medium",
            class_level: classLevel || null,
            stream: stream || null,
            test_type: testType || null,
            is_public: true,
            tags: [],
            marks_correct: ranged.c,
            marks_wrong: ranged.w,
            partial_marking: baseMarks.partial,
            ...base,
          }, { resolveImage: docxImageResolver(q.images) });
        });
        // Only questions the bank does not already have — re-importing a paper
        // (or a corrected copy of it) must not add the whole set again.
        const mirror = await dropKnownDuplicates(bankRows);
        if (mirror.error) toast.warning(`${mirror.error} Mirroring every question into the bank.`);
        if (mirror.fresh.length > 0) {
          const { error: bankErr } = await insertBankRows(mirror.fresh);
          if (bankErr) {
            toast.warning(`Saved to the test, but could not mirror into the Question Bank (${bankErr.message}).`);
          }
        }
        if (mirror.skipped > 0) {
          toast.info(
            `${mirror.skipped} question${mirror.skipped === 1 ? " was" : "s were"} already in the Question Bank, so ${mirror.skipped === 1 ? "it was" : "they were"} not added again.`,
          );
        }

      } else {
        // target === "bank"
        const rows = questions.map((q) => {
          const base = buildRow(q, batchId);
          const baseMarks = DEFAULT_MARKS[q.type];
          const ranged = marksForNumber(q.number, q.type);
          // Images are uploaded by now: fingerprint them by content, not by URL.
          return withFingerprint({
            created_by: user.id,
            centre_id: centreId ?? null,
            difficulty: "medium",
            class_level: classLevel || null,
            stream: stream || null,
            test_type: testType || null,
            is_public: true,
            tags: [],
            marks_correct: ranged.c,
            marks_wrong: ranged.w,
            partial_marking: baseMarks.partial,
            ...base,
          }, { resolveImage: docxImageResolver(q.images) });
        });

        const dedup = await dropKnownDuplicates(rows);
        if (dedup.error) toast.warning(`${dedup.error} Importing every question.`);
        if (dedup.skipped > 0) {
          toast.info(
            `${dedup.skipped} of ${rows.length} question${rows.length === 1 ? " is" : "s are"} already in the Question Bank and ${dedup.skipped === 1 ? "was" : "were"} skipped.`,
          );
        }

        insertAttempted = true;
        if (dedup.fresh.length > 0) {
          const { error: insErr } = await insertBankRows(dedup.fresh);
          if (insErr) throw insErr;

          const { count, error: cntErr } = await supabase
            .from("question_bank")
            .select("id", { count: "exact", head: true })
            .eq("import_batch_id", batchId);
          if (cntErr) throw cntErr;
          if ((count ?? 0) < dedup.fresh.length) {
            throw new Error(`Only ${count ?? 0}/${dedup.fresh.length} questions were saved (RLS or permission issue).`);
          }
        }

        okCount = dedup.fresh.length;
      }
    } catch (err: any) {
      failCount = questions.length;
      if (!insertAttempted) await removeOrphanedBatchImages(batchId);
      await supabase
        .from("question_import_batches")
        .update({
          status: "failed",
          question_count: 0,
          error_log: { errors: [err?.message ?? String(err)] },
        })
        .eq("id", batchId);
      toast.error(`Failed to import: ${err?.message ?? "unknown error"}`);
      setImported({ ok: 0, failed: failCount });
      setStep("preview");
      return;
    }

    await supabase
      .from("question_import_batches")
      .update({
        status: failCount === 0 ? "completed" : okCount === 0 ? "failed" : "partial",
        question_count: okCount,
      })
      .eq("id", batchId);

    setImported({ ok: okCount, failed: failCount });
    setStep("done");
    if (okCount > 0) {
      toast.success(`Imported ${okCount} question${okCount === 1 ? "" : "s"} (Common method)`);
      onImported(targetTestId);
    }
  };

  const previewHtml = (html: string, images: DocxImage[]) =>
    html.replace(/<span data-img="([^"]+)"><\/span>/g, (_m, id) => {
      const img = images.find((i) => i.id === id);
      if (!img) return "";
      const ab = img.bytes.buffer.slice(
        img.bytes.byteOffset,
        img.bytes.byteOffset + img.bytes.byteLength,
      ) as ArrayBuffer;
      const blob = new Blob([ab], { type: img.contentType });
      const url = URL.createObjectURL(blob);
      return `<img src="${url}" alt="" class="inline-block max-h-40 rounded my-1" />`;
    });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-5xl rounded-2xl bg-card border border-border shadow-2xl max-h-[92vh] overflow-hidden flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-primary/10 p-2">
              <FileText className="h-4 w-4 text-primary" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                Common method — cropped .docx import
              </h2>
              <p className="text-xs text-muted-foreground">
                {step === "upload" && "3-column table: [number] [printed question + options] [answer]"}
                {step === "preview" && `Preview · ${fileName} · ${questions.length} questions`}
                {step === "uploading" && `Uploading images… ${imgProgress.done}/${imgProgress.total}`}
                {step === "saving" && "Saving questions…"}
                {step === "done" && "Import complete"}
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            disabled={step === "uploading" || step === "saving"}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-4">
          {step === "upload" && (
            <div className="space-y-4">
              <div
                className="rounded-xl border-2 border-dashed border-border bg-muted/30 p-10 text-center cursor-pointer hover:border-primary/50 transition"
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleFile(f);
                }}
              >
                <Upload className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
                <p className="text-sm font-semibold text-foreground">
                  Drop the cropped .docx here or click to browse
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Each question = one table row with the printed block in the middle cell.
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                  }}
                />
                {parsing && (
                  <div className="mt-4 inline-flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" /> Parsing…
                  </div>
                )}
              </div>
              {errorMsg && (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground space-y-1">
                <p className="font-semibold text-foreground">Expected format</p>
                <p>• Word table with 3 columns per row.</p>
                <p>• Column 1: question number (1, 2, 3…). Column 2: printed question text + (A)(B)(C)(D) options together. Column 3: correct answer.</p>
                <p>• Answer detection: <code>A</code>/<code>B</code>/<code>C</code>/<code>D</code> → single-correct · <code>AB</code>/<code>A,C</code> → multi-correct · pure number → integer.</p>
                <p>• Embedded figures (diagrams) inside Column 2 are uploaded automatically.</p>
                <p>• You can override the type and answer per question in the preview.</p>
              </div>
            </div>
          )}

          {step === "preview" && (
            <div className="space-y-4">
              {/* Test + subject */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {target === "test" && !testId && (
                  <div>
                    <label className="text-xs font-bold text-foreground">Target test</label>
                    <select
                      value={selectedTestId ?? ""}
                      onChange={(e) => setSelectedTestId(e.target.value || null)}
                      className="mt-1 w-full rounded-md border border-border bg-background p-2 text-xs"
                    >
                      <option value="">— pick a test —</option>
                      {tests.map((t) => (
                        <option key={t.id} value={t.id}>{t.title}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="text-xs font-bold text-foreground">Default subject</label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border bg-background p-2 text-xs"
                  >
                    {allowedSubjects.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Class/Stream/Test Type — applied to every question this import saves to the bank */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg border border-border bg-muted/20 p-3">
                <div>
                  <label className="text-xs font-bold text-foreground">Class</label>
                  <select
                    value={classLevel}
                    onChange={(e) => setClassLevel(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border bg-background p-2 text-xs"
                  >
                    <option value="">Unclassified</option>
                    {QUESTION_BANK_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-foreground">Stream</label>
                  <select
                    value={stream}
                    onChange={(e) => setStream(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border bg-background p-2 text-xs"
                  >
                    <option value="">Unclassified</option>
                    {STREAMS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-foreground">Test Type</label>
                  <select
                    value={testType}
                    onChange={(e) => setTestType(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border bg-background p-2 text-xs"
                  >
                    <option value="">Unclassified</option>
                    {TEST_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
                <p className="sm:col-span-3 text-[10px] text-muted-foreground">
                  Applied to every question this import saves to the Question Bank.
                </p>
              </div>

              {/* Subject-by-range tagger */}
              <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <p className="text-xs font-bold text-foreground">Subject tagging by question range</p>
                    <p className="text-[11px] text-muted-foreground">
                      e.g. Q1–30 Physics, Q31–60 Chemistry, Q61–90 Maths. Required for subject-wise results.
                    </p>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={autoSplitSubjects}
                      className="rounded-md border border-primary/40 bg-primary/5 px-2 py-1 text-[11px] font-bold text-primary hover:bg-primary/10"
                    >
                      Auto-split equally
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const last = subjectRanges[subjectRanges.length - 1];
                        const nextFrom = last ? last.to + 1 : 1;
                        setSubjectRanges([
                          ...subjectRanges,
                          { from: nextFrom, to: nextFrom + 9, subject: allowedSubjects[0] },
                        ]);
                      }}
                      className="rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold hover:bg-muted"
                    >
                      + Add range
                    </button>
                  </div>
                </div>
                <div className="space-y-2">
                  {subjectRanges.map((r, i) => (
                    <div key={i} className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] text-muted-foreground">Q</span>
                      <input
                        type="number"
                        min={1}
                        value={r.from}
                        onChange={(e) => {
                          const v = parseInt(e.target.value || "0", 10);
                          setSubjectRanges((prev) =>
                            prev.map((x, j) => (j === i ? { ...x, from: v } : x)),
                          );
                        }}
                        className="w-20 rounded-md border border-border bg-background px-2 py-1 text-[11px]"
                      />
                      <span className="text-[11px] text-muted-foreground">to Q</span>
                      <input
                        type="number"
                        min={1}
                        value={r.to}
                        onChange={(e) => {
                          const v = parseInt(e.target.value || "0", 10);
                          setSubjectRanges((prev) =>
                            prev.map((x, j) => (j === i ? { ...x, to: v } : x)),
                          );
                        }}
                        className="w-20 rounded-md border border-border bg-background px-2 py-1 text-[11px]"
                      />
                      <span className="text-[11px] text-muted-foreground">→</span>
                      <select
                        value={r.subject}
                        onChange={(e) =>
                          setSubjectRanges((prev) =>
                            prev.map((x, j) => (j === i ? { ...x, subject: e.target.value } : x)),
                          )
                        }
                        className="rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold"
                      >
                        {allowedSubjects.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setSubjectRanges((prev) => prev.filter((_, j) => j !== i))
                        }
                        className="rounded p-1 text-destructive hover:bg-destructive/10"
                        title="Remove range"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {subjectRanges.length === 0 && (
                    <p className="text-[11px] text-muted-foreground italic">
                      No ranges yet — every question will use the default subject "{subject}".
                    </p>
                  )}
                </div>
              </div>

              {/* Marks-by-range tagger (optional) */}
              <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <p className="text-xs font-bold text-foreground">Marks tagging by question range</p>
                    <p className="text-[11px] text-muted-foreground">
                      e.g. Q1–20 +4/−1, Q21–40 +3/−1. Optional — falls back to type defaults.
                    </p>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        const nums = questions.map((q) => q.number).filter((n) => Number.isFinite(n));
                        const minN = nums.length ? Math.min(...nums) : 1;
                        const maxN = nums.length ? Math.max(...nums) : questions.length;
                        const d = DEFAULT_MARKS["mcq-single"];
                        setMarksRanges([{ from: minN, to: maxN, marksCorrect: d.c, marksWrong: d.w }]);
                      }}
                      className="rounded-md border border-primary/40 bg-primary/5 px-2 py-1 text-[11px] font-bold text-primary hover:bg-primary/10"
                    >
                      Seed full range
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const last = marksRanges[marksRanges.length - 1];
                        const nextFrom = last ? last.to + 1 : 1;
                        const c = last ? last.marksCorrect : DEFAULT_MARKS["mcq-single"].c;
                        const w = last ? last.marksWrong : DEFAULT_MARKS["mcq-single"].w;
                        setMarksRanges([
                          ...marksRanges,
                          { from: nextFrom, to: nextFrom + 9, marksCorrect: c, marksWrong: w },
                        ]);
                      }}
                      className="rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold hover:bg-muted"
                    >
                      + Add range
                    </button>
                  </div>
                </div>
                {carryOver?.kind === "preserved" && (
                  <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-800 dark:text-emerald-300 space-y-1">
                    <p>
                      Kept this test's existing marks{carryOver.subjectsKept ? " and subject" : ""} layout for all {questions.length} questions. Edit below if the new paper needs something different.
                    </p>
                    {carryOver.typeChanged.length > 0 && (
                      <p className="font-semibold text-amber-700 dark:text-amber-300">
                        Question type changed for Q{carryOver.typeChanged.slice(0, 10).join(", Q")}
                        {carryOver.typeChanged.length > 10 ? "…" : ""} — please review their marks.
                      </p>
                    )}
                  </div>
                )}
                {carryOver?.kind === "mismatch" && (
                  <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-300 space-y-1.5">
                    <p>
                      This test's existing marks ranges cover {carryOver.existingCount} question{carryOver.existingCount === 1 ? "" : "s"}, but this import has {questions.length}. They weren't applied automatically — please review.
                    </p>
                    <p className="font-mono">
                      Existing: {carryOver.marks.map((r) => `Q${r.from}–${r.to} +${r.marksCorrect}/${r.marksWrong}`).join(" · ")}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setMarksRanges(carryOver.marks);
                        if (carryOver.subjects.length) setSubjectRanges(carryOver.subjects);
                        toast.info(`Applied existing ranges to the first ${Math.min(carryOver.existingCount, questions.length)} questions`);
                      }}
                      className="rounded-md border border-amber-500/50 bg-background px-2 py-1 font-semibold hover:bg-amber-500/10"
                    >
                      Apply existing ranges anyway
                    </button>
                  </div>
                )}
                <div className="space-y-2">
                  {marksRanges.map((r, i) => (
                    <div key={i} className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] text-muted-foreground">Q</span>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={r.from}
                        onChange={(e) => {
                          const v = parseInt(e.target.value || "0", 10);
                          setMarksRanges((prev) => prev.map((x, j) => (j === i ? { ...x, from: v } : x)));
                        }}
                        className="w-20 rounded-md border border-border bg-background px-2 py-1 text-[11px]"
                      />
                      <span className="text-[11px] text-muted-foreground">to Q</span>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={r.to}
                        onChange={(e) => {
                          const v = parseInt(e.target.value || "0", 10);
                          setMarksRanges((prev) => prev.map((x, j) => (j === i ? { ...x, to: v } : x)));
                        }}
                        className="w-20 rounded-md border border-border bg-background px-2 py-1 text-[11px]"
                      />
                      <span className="text-[11px] text-muted-foreground">→ +</span>
                      <input
                        type="number"
                        step={1}
                        value={r.marksCorrect}
                        onChange={(e) => {
                          const v = parseInt(e.target.value || "0", 10);
                          setMarksRanges((prev) => prev.map((x, j) => (j === i ? { ...x, marksCorrect: v } : x)));
                        }}
                        className="w-16 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold"
                        title="Marks for correct answer"
                      />
                      <span className="text-[11px] text-muted-foreground">/</span>
                      <input
                        type="number"
                        step={1}
                        value={r.marksWrong}
                        onChange={(e) => {
                          const v = parseInt(e.target.value || "0", 10);
                          setMarksRanges((prev) => prev.map((x, j) => (j === i ? { ...x, marksWrong: v } : x)));
                        }}
                        className="w-16 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold"
                        title="Marks for wrong answer (use negative, e.g. -1)"
                      />
                      <button
                        type="button"
                        onClick={() => setMarksRanges((prev) => prev.filter((_, j) => j !== i))}
                        className="rounded p-1 text-destructive hover:bg-destructive/10"
                        title="Remove range"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {marksRanges.length === 0 && (
                    <p className="text-[11px] text-muted-foreground italic">
                      No marks ranges — each question uses the default for its type (e.g. Single correct +4/−1).
                    </p>
                  )}
                </div>
              </div>



              {warnings.length > 0 && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 space-y-1">
                  <p className="font-bold">Parser warnings ({warnings.length})</p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {warnings.slice(0, 6).map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                </div>
              )}

              <div className="space-y-3">
                {questions.map((q, idx) => (
                  <div key={idx} className="rounded-xl border border-border bg-card p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-bold">Q{q.number}</span>
                        <select
                          value={q.type}
                          onChange={(e) => changeType(idx, e.target.value as ParsedQuestionType)}
                          className="rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold"
                        >
                          <option value="mcq-single">Single correct</option>
                          <option value="mcq-multi">Multiple correct</option>
                          <option value="integer">Integer</option>
                          <option value="numerical">Numerical</option>
                        </select>
                        <span className="text-[10px] text-muted-foreground">
                          marks {marksForNumber(q.number, q.type).c}/{marksForNumber(q.number, q.type).w}
                        </span>
                        <select
                          value={q.subject || subjectForNumber(q.number)}
                          onChange={(e) => updateQ(idx, { subject: e.target.value })}
                          className="rounded-md border border-primary/40 bg-primary/5 px-2 py-1 text-[11px] font-semibold text-primary"
                          title="Subject for this question"
                        >
                          {allowedSubjects.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </div>
                      <button
                        onClick={() => removeQ(idx)}
                        className="text-destructive hover:bg-destructive/10 rounded p-1"
                        title="Remove this question"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <MathRenderer
                      className="prose prose-sm max-w-none text-[13px] leading-relaxed rounded-md bg-muted/30 p-3 border border-border"
                      content={previewHtml(q.stemHtml, q.images)}
                    />

                    {/* Answer picker */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-bold text-foreground">Answer:</span>
                      {q.type === "mcq-single" &&
                        ["A", "B", "C", "D"].map((L, i) => {
                          const v = L.charCodeAt(0) - 65;
                          const active = q.correctAnswer === v;
                          const display = effectiveOptionStyle === "numeric" ? String(i + 1) : L;
                          return (
                            <button
                              key={L}
                              onClick={() => setSingleAnswer(idx, L)}
                              className={`h-7 w-7 rounded-md text-xs font-bold border ${
                                active
                                  ? "bg-primary text-primary-foreground border-primary"
                                  : "bg-background text-foreground border-border hover:bg-muted"
                              }`}
                            >
                              {display}
                            </button>
                          );
                        })}
                      {q.type === "mcq-multi" &&
                        ["A", "B", "C", "D"].map((L, i) => {
                          const v = L.charCodeAt(0) - 65;
                          const sel = Array.isArray(q.correctAnswer) && (q.correctAnswer as number[]).includes(v);
                          const display = effectiveOptionStyle === "numeric" ? String(i + 1) : L;
                          return (
                            <button
                              key={L}
                              onClick={() => toggleMultiAnswer(idx, L)}
                              className={`h-7 w-7 rounded-md text-xs font-bold border ${
                                sel
                                  ? "bg-primary text-primary-foreground border-primary"
                                  : "bg-background text-foreground border-border hover:bg-muted"
                              }`}
                            >
                              {display}
                            </button>
                          );
                        })}
                      {(q.type === "integer" || q.type === "numerical") && (
                        <input
                          type="number"
                          step={q.type === "integer" ? 1 : "any"}
                          defaultValue={
                            q.correctAnswer && typeof q.correctAnswer === "object" && "value" in q.correctAnswer
                              ? (q.correctAnswer as any).value
                              : ""
                          }
                          onChange={(e) => setNumericAnswer(idx, e.target.value)}
                          className="w-32 rounded-md border border-border bg-background px-2 py-1 text-xs"
                          placeholder="Enter value"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(step === "uploading" || step === "saving") && (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-sm text-muted-foreground">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              {step === "uploading"
                ? `Uploading images… ${imgProgress.done}/${imgProgress.total}`
                : "Saving questions…"}
            </div>
          )}

          {step === "done" && (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
              <CheckCircle2 className="h-10 w-10 text-secondary" />
              <p className="text-base font-bold text-foreground">
                {imported.ok} question{imported.ok === 1 ? "" : "s"} imported
              </p>
              {imported.failed > 0 && (
                <p className="text-xs text-destructive">{imported.failed} failed</p>
              )}
              <button
                onClick={handleClose}
                className="mt-4 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90"
              >
                Done
              </button>
            </div>
          )}
        </div>

        {step === "preview" && (
          <div className="border-t border-border p-3 flex items-center justify-between gap-2">
            <p className="text-[11px] text-muted-foreground">
              {target === "test"
                ? "This replaces all existing questions (and images) in the target test. If students already attempted it, questions are updated in place (the new paper needs at least as many questions)."
                : "Tip: type detection follows the answer cell. Override per question above."}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => { reset(); }}
                className="rounded-lg border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted"
              >
                Start over
              </button>
              <button
                onClick={handleConfirm}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90"
              >
                {target === "test" ? "Replace with" : "Import"} {questions.length} question{questions.length === 1 ? "" : "s"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DocxCommonImportDialog;
