import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Upload,
  X,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileWarning,
  Search,
  ChevronLeft,
  ChevronRight,
  Copy,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import {
  parseDocxQuestionsRemote,
  parseDocxQuestions,
  type ParsedDocxQuestion,
  type ParseResult,
} from "@/lib/docxImport/parseDocx";
import {
  uploadParsedImages,
  replaceMarkersWithUrls,
  firstImageForSlot,
} from "@/lib/docxImport/uploadImages";
import { validateQuestion, summarize, type QuestionIssue } from "@/lib/docxImport/validate";
import type { Fingerprint } from "@/lib/questionFingerprint";
import { docxImageResolver, fingerprintParsedQuestion } from "@/lib/docxImport/fingerprintDocx";
import {
  classifyDuplicates,
  insertBankRows,
  lookupBankDuplicates,
  withFingerprint,
  type DuplicateInfo,
  type DuplicateLookup,
} from "@/lib/bankDuplicates";
import { streamFromExamPattern } from "@/lib/examPattern";
import { syncTestStats } from "@/lib/tests/syncTestStats";
import MasterImportInstructions from "@/components/MasterImportInstructions";
import ImportSetupForm from "@/components/import/ImportSetupForm";
import ImportQuestionCard, { type ImportItem } from "@/components/import/ImportQuestionCard";
import QuestionEditDialog from "@/components/import/QuestionEditDialog";
import { convertType } from "@/components/import/questionOps";
import { revokeImageUrls } from "@/components/import/previewUtils";
import {
  emptySetup,
  loadSavedSetup,
  saveSetup,
  missingRequired,
  parseMarks,
  parseTags,
  resolveImportOptionStyle,
  type ImportSetup,
} from "@/components/import/importSetup";

type Props = {
  open: boolean;
  onClose: () => void;
  onImported: (targetTestId?: string | null) => void;
  /** When provided, the test picker is hidden and questions are appended to this test. */
  testId?: string;
  /** Pre-selects the Subject. */
  defaultSubject?: string;
  /** Parent test option-label setting. Auto means stream / exam pattern / detected style decides. */
  optionLabelStyle?: "auto" | "numeric" | "alpha";
  /** Also used to default the bank rows' Stream (jee-main/jee-advanced → "JEE", etc). */
  examPattern?: string;
  /** When set, question_bank rows created by this import are stamped with this centre_id. */
  centreId?: string | null;
  /** Parent test's Test Type — defaults the bank rows' Test Type tag so admins don't re-pick what they already chose. */
  defaultTestType?: string;
  /** Parent test's derived batch Class (e.g. "XI", "XII") — defaults the bank rows' Class tag when unambiguous. */
  defaultClassLevel?: string;
};

type Step = "upload" | "preview" | "uploading" | "saving" | "done";
type Filter = "all" | "attention" | "unreviewed" | "duplicates";

type TestRow = { id: string; title: string; slug: string };

const PAGE_SIZE = 10;
let uidSeq = 0;
const newUid = () => `imp-${Date.now().toString(36)}-${uidSeq++}`;

const fingerprintItem = (q: ParsedDocxQuestion): Fingerprint => fingerprintParsedQuestion(q);

const DocxBulkImportDialog = ({
  open,
  onClose,
  onImported,
  testId,
  defaultSubject,
  optionLabelStyle = "auto",
  examPattern,
  centreId,
  defaultTestType,
  defaultClassLevel,
}: Props) => {
  const { user } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);

  const initialSetup = useCallback(
    (): ImportSetup => {
      const saved = loadSavedSetup();
      return emptySetup({
        ...saved,
        subject: defaultSubject ?? "",
        classLevel: defaultClassLevel || saved.classLevel || "",
        stream: streamFromExamPattern(examPattern) ?? saved.stream ?? "",
        testType: defaultTestType || saved.testType || "",
      });
    },
    [defaultSubject, defaultClassLevel, examPattern, defaultTestType],
  );

  const [step, setStep] = useState<Step>("upload");
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [questions, setQuestions] = useState<ImportItem[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [imgProgress, setImgProgress] = useState({ done: 0, total: 0 });
  const [setup, setSetup] = useState<ImportSetup>(initialSetup);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imported, setImported] = useState({ ok: 0, failed: 0 });
  const [showInstructions, setShowInstructions] = useState(false);
  const [detectedOptionStyle, setDetectedOptionStyle] = useState<"numeric" | "alpha" | null>(null);
  const [topicSug, setTopicSug] = useState<string[]>([]);
  const [subtopicSug, setSubtopicSug] = useState<string[]>([]);
  const [reviewed, setReviewed] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(0);
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [importedSkipped, setImportedSkipped] = useState(0);
  // Duplicate check against the Question Bank
  const [dupLookup, setDupLookup] = useState<DuplicateLookup | null>(null);
  const [dupChecking, setDupChecking] = useState(false);
  /** Admin's per-question choice; absent = default (skip exact / in-file, keep similar). */
  const [skipOverride, setSkipOverride] = useState<Record<string, boolean>>({});
  const [dupPopup, setDupPopup] = useState(false);
  const dupPopupShown = useRef(false);

  // JEE Main uses a uniform 4/-1 scheme for every question type — otherwise
  // numerical/integer questions default to no negative marking below.
  const isJeeMainPattern = /jee.*main/i.test(examPattern ?? "");
  const optionStyle = resolveImportOptionStyle({
    choice: setup.optionStyle,
    testStyle: optionLabelStyle,
    stream: setup.stream,
    examPattern,
    detected: detectedOptionStyle,
  });

  // Test picker (only when launched without a fixed testId)
  const [alsoPushToTest, setAlsoPushToTest] = useState(false);
  const [selectedTestId, setSelectedTestId] = useState<string | null>(testId ?? null);
  const [tests, setTests] = useState<TestRow[]>([]);
  const [testSearch, setTestSearch] = useState("");

  // Re-seed the setup from the parent's defaults each time the dialog opens.
  // (only on open — a parent re-render must not wipe filters the admin is mid-way through choosing)
  const seeded = useRef(false);
  useEffect(() => {
    if (open && !seeded.current) {
      seeded.current = true;
      setSetup(initialSetup());
    }
    if (!open) seeded.current = false;
  }, [open, initialSetup]);

  useEffect(() => {
    if (!open) return;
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
  }, [open, testId]);

  // Suggestions: topics already used in the bank for this subject (typo guard).
  useEffect(() => {
    if (!open || !setup.subject) {
      setTopicSug([]);
      return;
    }
    let cancelled = false;
    supabase
      .from("question_bank")
      .select("topic")
      .eq("subject", setup.subject)
      .not("topic", "is", null)
      .limit(1000)
      .then(({ data }) => {
        if (cancelled) return;
        const set = new Set<string>();
        for (const r of (data ?? []) as { topic: string | null }[]) if (r.topic) set.add(r.topic);
        setTopicSug([...set].sort((a, b) => a.localeCompare(b)));
      });
    return () => {
      cancelled = true;
    };
  }, [open, setup.subject]);

  useEffect(() => {
    if (!open || !setup.subject || !setup.topic.trim()) {
      setSubtopicSug([]);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      supabase
        .from("question_bank")
        .select("subtopic")
        .eq("subject", setup.subject)
        .eq("topic", setup.topic.trim())
        .not("subtopic", "is", null)
        .limit(500)
        .then(({ data, error }) => {
          if (cancelled || error) return; // column not migrated yet → no suggestions
          const set = new Set<string>();
          for (const r of (data ?? []) as { subtopic: string | null }[]) if (r.subtopic) set.add(r.subtopic);
          setSubtopicSug([...set].sort((a, b) => a.localeCompare(b)));
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [open, setup.subject, setup.topic]);

  // Validation, cached per question object so an edit only re-checks that question.
  const issueCache = useRef(new WeakMap<ParsedDocxQuestion, QuestionIssue[]>());
  const issuesFor = useCallback((q: ImportItem): QuestionIssue[] => {
    let v = issueCache.current.get(q);
    if (!v) {
      v = validateQuestion(q);
      issueCache.current.set(q, v);
    }
    return v;
  }, []);

  // Fingerprints, cached per question object so an edit only re-hashes that question.
  const fpCache = useRef(new WeakMap<ParsedDocxQuestion, Fingerprint>());
  const fps = useMemo(
    () =>
      questions.map((q) => {
        let f = fpCache.current.get(q);
        if (!f) {
          f = fingerprintItem(q);
          fpCache.current.set(q, f);
        }
        return f;
      }),
    [questions],
  );
  // Only re-query when the set of hashes changes (an edit that changes content,
  // not a reviewed-tick or a removal of a question that matched nothing).
  const hashKey = useMemo(() => [...new Set(fps.flatMap((f) => [f.contentHash, f.stemHash]))].sort().join(","), [fps]);
  const fpsRef = useRef(fps);
  fpsRef.current = fps;

  useEffect(() => {
    if (step !== "preview" || !hashKey) return;
    let cancelled = false;
    setDupChecking(true);
    const t = window.setTimeout(() => {
      void lookupBankDuplicates(fpsRef.current).then((res) => {
        if (cancelled) return;
        setDupLookup(res);
        setDupChecking(false);
      });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [step, hashKey]);

  const dupInfos = useMemo(() => classifyDuplicates(fps, dupLookup), [fps, dupLookup]);
  const dupByUid = useMemo(() => {
    const m = new Map<string, DuplicateInfo>();
    questions.forEach((q, i) => {
      const d = dupInfos[i];
      if (d) m.set(q.uid, d);
    });
    return m;
  }, [questions, dupInfos]);
  const isSkipped = useCallback(
    (uid: string) => {
      const d = dupByUid.get(uid);
      if (!d) return false;
      return skipOverride[uid] ?? d.kind !== "similar";
    },
    [dupByUid, skipOverride],
  );
  const setSkip = useCallback((uid: string, skip: boolean) => setSkipOverride((prev) => ({ ...prev, [uid]: skip })), []);

  const dupStats = useMemo(() => {
    let exact = 0;
    let inFile = 0;
    let similar = 0;
    let skipped = 0;
    for (const q of questions) {
      const d = dupByUid.get(q.uid);
      if (!d) continue;
      if (d.kind === "exact") exact += 1;
      else if (d.kind === "in-file") inFile += 1;
      else similar += 1;
      if (isSkipped(q.uid)) skipped += 1;
    }
    return { exact, inFile, similar, skipped, total: exact + inFile + similar };
  }, [questions, dupByUid, isSkipped]);

  // Pop up once per file, as soon as the first check comes back with matches.
  useEffect(() => {
    if (!dupLookup || dupLookup.error || dupPopupShown.current || step !== "preview") return;
    dupPopupShown.current = true;
    if (dupStats.total > 0) setDupPopup(true);
  }, [dupLookup, dupStats.total, step]);

  const stats = useMemo(() => {
    let blocking = 0;
    let errors = 0;
    let warn = 0;
    let attention = 0;
    for (const q of questions) {
      const s = summarize(issuesFor(q));
      blocking += s.blocking;
      errors += s.errors;
      warn += s.warnings;
      if (s.errors + s.warnings > 0) attention += 1;
    }
    return { blocking, errors, warn, attention, reviewed: questions.filter((q) => reviewed.has(q.uid)).length };
  }, [questions, issuesFor, reviewed]);

  const visible = useMemo(() => {
    if (filter === "attention") return questions.filter((q) => issuesFor(q).length > 0);
    if (filter === "unreviewed") return questions.filter((q) => !reviewed.has(q.uid));
    if (filter === "duplicates") return questions.filter((q) => dupByUid.has(q.uid));
    return questions;
  }, [questions, filter, reviewed, issuesFor, dupByUid]);

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageItems = visible.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [page, safePage]);

  if (!open) return null;

  const reset = () => {
    setStep("upload");
    setFileName("");
    setQuestions([]);
    setWarnings([]);
    setImgProgress({ done: 0, total: 0 });
    setErrorMsg(null);
    setImported({ ok: 0, failed: 0 });
    setAlsoPushToTest(false);
    setDetectedOptionStyle(null);
    setReviewed(new Set());
    setFilter("all");
    setPage(0);
    setEditingUid(null);
    setConfirmOpen(false);
    setDupLookup(null);
    setDupChecking(false);
    setSkipOverride({});
    setDupPopup(false);
    setImportedSkipped(0);
    dupPopupShown.current = false;
    revokeImageUrls();
    // keep the filters the admin just chose: re-uploading a fixed file is the common case
    if (!testId) setSelectedTestId(null);
    setTestSearch("");
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleClose = () => {
    if (step === "uploading" || step === "saving") return;
    reset();
    setSetup(initialSetup());
    onClose();
  };

  const missing = missingRequired(setup);

  const handleFile = async (file: File) => {
    if (missing.length > 0) {
      toast.error(`Choose ${missing.join(", ")} first.`);
      return;
    }
    if (!/\.docx$/i.test(file.name)) {
      toast.error("Please upload a .docx file (the older .doc format is not supported).");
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
      let result: ParseResult;
      try {
        result = await parseDocxQuestionsRemote(file, supabase);
      } catch (remoteErr) {
        // Server parser unreachable / not deployed: parse in the browser instead.
        try {
          result = await parseDocxQuestions(file);
          result.warnings.unshift(
            "The server parser was unavailable, so this file was read in your browser. Images are uploaded when you import.",
          );
        } catch {
          throw remoteErr;
        }
      }
      if (result.questions.length === 0) {
        setErrorMsg(
          "No questions detected. Use the Bansal template: numbered questions, (1)–(4) options, and an 'Answer: ...' line under each.",
        );
        setStep("upload");
        return;
      }
      setDupLookup(null);
      setSkipOverride({});
      setDupPopup(false);
      dupPopupShown.current = false;
      setQuestions(result.questions.map((q) => ({ ...q, uid: newUid() })));
      setWarnings(result.warnings);
      setDetectedOptionStyle(result.detectedOptionStyle);
      setReviewed(new Set());
      setFilter("all");
      setPage(0);
      setStep("preview");
    } catch (e: unknown) {
      setErrorMsg((e as Error)?.message ?? "Failed to read the document.");
      setStep("upload");
    } finally {
      setParsing(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const updateQ = (uid: string, patch: Partial<ImportItem>) =>
    setQuestions((prev) => prev.map((q) => (q.uid === uid ? { ...q, ...patch } : q)));
  const removeQ = (uid: string) => {
    setQuestions((prev) => prev.filter((q) => q.uid !== uid));
    setReviewed((prev) => {
      const n = new Set(prev);
      n.delete(uid);
      return n;
    });
  };
  const toggleReviewed = (uid: string) =>
    setReviewed((prev) => {
      const n = new Set(prev);
      if (n.has(uid)) n.delete(uid);
      else n.add(uid);
      return n;
    });
  const changeType = (uid: string, type: ParsedDocxQuestion["type"]) => {
    const q = questions.find((x) => x.uid === uid);
    if (q) updateQ(uid, convertType(q, type));
  };

  const editingItem = editingUid ? questions.find((q) => q.uid === editingUid) ?? null : null;

  // -------------------------------------------------------------------------
  // Saving
  // -------------------------------------------------------------------------
  const buildBaseRow = (q: ImportItem, batchId: string) => {
    const stemHtml = replaceMarkersWithUrls(q.stemHtml, q.images);
    const stemImg = firstImageForSlot(q.images, "stem");
    const stemHasInlineImg = /<img\b/i.test(stemHtml);
    const isNumeric = q.type === "numerical" || q.type === "integer";
    const optionImages: string[] =
      q.type === "match-following"
        ? (["matchP", "matchQ", "matchR", "matchS"] as const).map((s) => firstImageForSlot(q.images, s) ?? "")
        : (["optionA", "optionB", "optionC", "optionD"] as const).map((s) => firstImageForSlot(q.images, s) ?? "");

    const options = isNumeric
      ? []
      : q.options.map((opt, id) => ({ id, text: replaceMarkersWithUrls(opt.text, q.images) }));

    let matchLeft = q.matchLeft ?? null;
    if (matchLeft) matchLeft = matchLeft.map((m) => ({ ...m, text: replaceMarkersWithUrls(m.text, q.images) }));

    const solutionHtml = q.solutionHtml ? replaceMarkersWithUrls(q.solutionHtml, q.images) : null;

    const correctAnswer = q.type === "match-following" ? (q.correctMap ?? {}) : q.correctAnswer;
    const numericAns = q.correctAnswer as { value: number } | { min: number; max: number } | null;
    const isRange = !!numericAns && typeof numericAns === "object" && "min" in numericAns;
    const isValue = !!numericAns && typeof numericAns === "object" && "value" in numericAns;

    return {
      subject: q.subject || setup.subject,
      topic: q.topic || setup.topic.trim() || null,
      question_text: stemHtml || q.stemText,
      question_image_url: stemHasInlineImg ? null : stemImg,
      question_type: q.type,
      options,
      option_images: optionImages,
      match_left: matchLeft,
      correct_answer: correctAnswer,
      numerical_answer: isNumeric && isValue ? (numericAns as { value: number }).value : null,
      answer_range_min: isNumeric && isRange ? (numericAns as { min: number; max: number }).min : null,
      answer_range_max: isNumeric && isRange ? (numericAns as { min: number; max: number }).max : null,
      // Keep the formatting (bold / italic / sub / sup / equations) — not the plain-text copy.
      explanation: solutionHtml ?? q.solutionText ?? null,
      import_batch_id: batchId,
      source_filename: fileName,
    };
  };

  const marksFor = (q: ParsedDocxQuestion) => {
    const wrongAuto = isJeeMainPattern
      ? -1
      : q.type === "mcq-single" || q.type === "mcq-multi" || q.type === "match-following"
        ? -1
        : 0;
    return {
      marks_correct: parseMarks(setup.marksCorrect, false) ?? 4,
      marks_wrong: parseMarks(setup.marksWrong, true) ?? wrongAuto,
    };
  };

  const runImport = async () => {
    if (!user) {
      toast.error("Sign in required");
      return;
    }
    if (stats.blocking > 0) {
      toast.error("Fix the questions marked with errors first.");
      return;
    }
    if (missing.length > 0) {
      toast.error(`Choose ${missing.join(", ")} in the import settings.`);
      return;
    }
    const wantPushToTest = !!testId || (alsoPushToTest && !!selectedTestId);
    if (alsoPushToTest && !selectedTestId) {
      toast.error("Pick a test to push into, or uncheck the test option.");
      return;
    }
    setConfirmOpen(false);

    // Duplicates: a skipped question never gets a second bank copy. When it is
    // also being pushed into a test it still goes into the test (the test needs
    // it) — unless it is repeated inside this very file.
    const bankQs = questions.filter((q) => !isSkipped(q.uid));
    const testQs = wantPushToTest
      ? questions.filter((q) => !(isSkipped(q.uid) && dupByUid.get(q.uid)?.kind === "in-file"))
      : [];
    const savedSet = new Set<ImportItem>([...bankQs, ...testQs]);
    const savedQs = questions.filter((q) => savedSet.has(q));
    const skippedForBank = questions.length - bankQs.length;
    if (savedQs.length === 0) {
      toast.info("Every question is already in the Question Bank — nothing to import.");
      return;
    }

    // 1. Create batch row (the bank import is the canonical batch; if we also
    // push to a test we tag the batch as target_type='test'+target_id for the
    // undo flow).
    setStep("uploading");
    const targetType: "test" | "bank" = wantPushToTest ? "test" : "bank";
    const { data: batch, error: batchErr } = await supabase
      .from("question_import_batches")
      .insert({
        uploaded_by: user.id,
        target_type: targetType,
        target_id: wantPushToTest ? selectedTestId : null,
        filename: fileName,
        question_count: savedQs.length,
        image_count: savedQs.reduce((s, q) => s + q.images.length, 0),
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

    // 2. Upload all images
    setImgProgress({ done: 0, total: savedQs.reduce((s, q) => s + q.images.length, 0) });
    const { failed } = await uploadParsedImages(batchId, savedQs, (done, total) => setImgProgress({ done, total }));
    if (failed > 0) {
      toast.warning(`${failed} image${failed === 1 ? "" : "s"} failed to upload — questions will be saved without them.`);
    }

    // 3. Insert
    setStep("saving");
    let okCount = 0;
    let failCount = 0;
    const tags = parseTags(setup.tags);
    const optionStyleToSave = optionStyle;

    // 3a. Write to question_bank (fingerprinted; duplicates the admin skipped are left out)
    const bankRows = bankQs.map((q) => {
      const base = buildBaseRow(q, batchId);
      const subtopic = (q.subtopic || setup.subtopic).trim();
      // Images are uploaded by now: fingerprint them by content, not by URL.
      return withFingerprint({
        created_by: user.id,
        centre_id: centreId ?? null,
        difficulty: q.difficulty ?? setup.difficulty,
        class_level: setup.classLevel || null,
        stream: setup.stream || null,
        test_type: setup.testType || null,
        is_public: true,
        ...marksFor(q),
        tags,
        partial_marking: q.type === "mcq-multi",
        ...(subtopic ? { subtopic } : {}),
        ...base,
      }, { resolveImage: docxImageResolver(q.images) });
    });

    if (bankRows.length > 0) {
      const { error: bankErr, dropped } = await insertBankRows(bankRows);
      if (dropped.includes("subtopic")) {
        toast.warning("Subtopic could not be saved yet (database update pending). Imported without it.");
      }
      if (bankErr) {
        // Don't abort — pushing into the selected test is the primary goal when one is set.
        if (!wantPushToTest) {
          failCount = bankRows.length;
          toast.error(`Failed to save to question bank: ${bankErr.message}`);
        } else {
          toast.warning(`Question bank save failed (${bankErr.message}). Continuing to push into the test.`);
        }
      } else {
        okCount = bankRows.length;
      }
    }

    // 3b. Optionally also insert into a test (independent of bank result)
    if (wantPushToTest && selectedTestId) {
      try {
        const { data: existing } = await supabase
          .from("test_questions")
          .select("position")
          .eq("test_id", selectedTestId)
          .order("position", { ascending: false })
          .limit(1);
        const startPos = (existing?.[0]?.position ?? -1) + 1;
        const testRows = testQs.map((q, i) => {
          const base = buildBaseRow(q, batchId);
          const numericAns = q.correctAnswer as { value: number } | { min: number; max: number } | null;
          const isRange = !!numericAns && typeof numericAns === "object" && "min" in numericAns;
          return {
            test_id: selectedTestId,
            position: startPos + i,
            ...marksFor(q),
            marks_unanswered: 0,
            partial_marking: q.type === "mcq-multi",
            answer_format: (q.type === "numerical" || q.type === "integer") && isRange ? "range" : null,
            ...base,
          };
        });

        const { error: testErr } = await supabase.from("test_questions").insert(testRows as never);
        if (testErr) throw testErr;

        // Verify the rows actually landed (RLS may silently filter)
        const { count } = await supabase
          .from("test_questions")
          .select("id", { count: "exact", head: true })
          .eq("test_id", selectedTestId)
          .eq("import_batch_id", batchId);
        if ((count ?? 0) < testRows.length) {
          throw new Error(`Only ${count ?? 0}/${testRows.length} questions were saved (permission issue).`);
        }

        okCount = Math.max(okCount, testRows.length);
        toast.success(`Pushed ${testRows.length} question${testRows.length === 1 ? "" : "s"} into the test.`);
        // Persist the resolved option label style so NEET renders 1/2/3/4 and JEE A/B/C/D.
        await supabase
          .from("tests")
          .update({ option_label_style: optionStyleToSave } as never)
          .eq("id", selectedTestId);
        await syncTestStats(selectedTestId);
      } catch (err: unknown) {
        failCount = testQs.length;
        await supabase
          .from("question_import_batches")
          .update({ error_log: { errors: [(err as Error)?.message ?? String(err)] } })
          .eq("id", batchId);
        toast.error(`Failed to push questions to test: ${(err as Error)?.message ?? "unknown error"}`);
      }
    }

    await supabase
      .from("question_import_batches")
      .update({
        status: failCount === 0 ? "completed" : okCount === 0 ? "failed" : "partial",
        question_count: okCount,
      })
      .eq("id", batchId);

    if (okCount > 0) saveSetup(setup);
    setImported({ ok: okCount, failed: failCount });
    setImportedSkipped(skippedForBank);
    setStep("done");
    if (okCount > 0) {
      toast.success(`Imported ${okCount} question${okCount === 1 ? "" : "s"}`);
      onImported(selectedTestId ?? null);
    }
  };

  const handleImportClick = () => {
    if (stats.blocking > 0) {
      toast.error("Fix the questions marked with errors first.");
      return;
    }
    if (dupChecking) {
      toast.info("Still checking the Question Bank for duplicates — one moment.");
      return;
    }
    const unreviewed = questions.length - stats.reviewed;
    if (stats.errors > 0 || stats.warn > 0 || unreviewed > 0 || dupStats.skipped > 0) {
      setConfirmOpen(true);
      return;
    }
    void runImport();
  };

  const pushing = !!testId || (alsoPushToTest && !!selectedTestId);
  const importCount = pushing
    ? questions.filter((q) => !(isSkipped(q.uid) && dupByUid.get(q.uid)?.kind === "in-file")).length
    : questions.length - dupStats.skipped;

  const filteredTests = tests.filter((t) =>
    !testSearch ? true : t.title.toLowerCase().includes(testSearch.toLowerCase()),
  );

  const chip = (f: Filter, label: string) => (
    <button
      type="button"
      onClick={() => {
        setFilter(f);
        setPage(0);
      }}
      aria-pressed={filter === f}
      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
        filter === f ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground hover:bg-muted"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border p-4">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-primary/10 p-2">
              <FileText className="h-4 w-4 text-primary" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">Master method — bulk import from Word (.docx)</h2>
              <p className="text-xs text-muted-foreground">
                {step === "upload" && "Step 1: choose the filters, then upload — they apply to every question in the file"}
                {step === "preview" && `Step 2: compare with Word, fix anything that differs, then import · ${fileName}`}
                {step === "uploading" && `Uploading images… ${imgProgress.done}/${imgProgress.total}`}
                {step === "saving" && "Saving questions…"}
                {step === "done" && "Import complete"}
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            disabled={step === "uploading" || step === "saving"}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-4">
          {step === "upload" && (
            <div className="space-y-4">
              <ImportSetupForm
                value={setup}
                onChange={setSetup}
                topicSuggestions={topicSug}
                subtopicSuggestions={subtopicSug}
                resolvedStyle={optionStyle}
                disabled={parsing}
              />

              {!testId && (
                <PushToTest
                  checked={alsoPushToTest}
                  onChecked={setAlsoPushToTest}
                  search={testSearch}
                  onSearch={setTestSearch}
                  tests={filteredTests}
                  selected={selectedTestId}
                  onSelect={setSelectedTestId}
                />
              )}

              <div
                role="button"
                tabIndex={missing.length ? -1 : 0}
                aria-disabled={missing.length > 0}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !missing.length) fileRef.current?.click();
                }}
                className={`rounded-xl border-2 border-dashed p-10 text-center transition ${
                  missing.length
                    ? "cursor-not-allowed border-border bg-muted/20 opacity-70"
                    : "cursor-pointer border-border bg-muted/30 hover:border-primary/50"
                }`}
                onClick={() => {
                  if (missing.length) {
                    toast.error(`Choose ${missing.join(", ")} first.`);
                    return;
                  }
                  fileRef.current?.click();
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFile(f);
                }}
              >
                <Upload className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
                <p className="text-sm font-semibold text-foreground">
                  {missing.length ? `Choose ${missing.join(", ")} above to enable upload` : "Drop .docx here or click to browse"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Max 25 MB. Images, LaTeX (<code>$x^2$</code>), Word equations, bold, italic, subscripts and superscripts are preserved.
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                  }}
                />
                {parsing && (
                  <div className="mt-4 inline-flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Parsing…
                  </div>
                )}
              </div>
              {errorMsg && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
              <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-foreground">Master Question Template — one block per question</p>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowInstructions(true)}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted"
                    >
                      View instructions
                    </button>
                    <a
                      href="/templates/master-question-template.docx"
                      download
                      className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-[11px] font-bold text-primary-foreground hover:opacity-90"
                    >
                      Download template
                    </a>
                  </div>
                </div>
                <p>
                  Supports <b>SCQ</b>, <b>MCQ</b>, <b>Integer</b> (value or range), <b>Numerical/Decimal</b> (value or range), and{" "}
                  <b>Match the Following</b> — with images and LaTeX in stems, options, and solutions. Click <b>View instructions</b> for the
                  full guide, or download the template and replace the example questions.
                </p>
                {errorMsg && (
                  <p className="text-amber-700">
                    Not detecting questions? Open <b>View instructions</b> and compare your file to the template.
                  </p>
                )}
              </div>
            </div>
          )}

          {step === "preview" && (
            <div className="space-y-3">
              <details className="rounded-lg border border-border bg-muted/30 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-foreground">
                  Import settings: {setup.subject || "—"} · Class {setup.classLevel || "—"} · {setup.stream || "—"}
                  {setup.topic ? ` · ${setup.topic}` : ""}
                  {setup.subtopic ? ` › ${setup.subtopic}` : ""} · {setup.difficulty} ·{" "}
                  {optionStyle === "numeric" ? "options 1 2 3 4" : "options A B C D"} — click to change
                </summary>
                <div className="mt-3">
                  <ImportSetupForm
                    value={setup}
                    onChange={setSetup}
                    topicSuggestions={topicSug}
                    subtopicSuggestions={subtopicSug}
                    resolvedStyle={optionStyle}
                  />
                </div>
              </details>

              {!testId && (
                <PushToTest
                  checked={alsoPushToTest}
                  onChecked={setAlsoPushToTest}
                  search={testSearch}
                  onSearch={setTestSearch}
                  tests={filteredTests}
                  selected={selectedTestId}
                  onSelect={setSelectedTestId}
                />
              )}

              {warnings.length > 0 && (
                <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
                  <div className="flex items-center gap-1 font-semibold">
                    <FileWarning className="h-3.5 w-3.5" /> Parser notes
                  </div>
                  {warnings.slice(0, 8).map((w, i) => (
                    <p key={i}>• {w}</p>
                  ))}
                  {warnings.length > 8 && <p>… and {warnings.length - 8} more</p>}
                </div>
              )}

              {dupLookup?.error && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {dupLookup.error} Questions can still be imported, but they were not checked against the Question Bank.
                  </span>
                </div>
              )}

              {/* Summary + filters */}
              <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card/95 p-2 backdrop-blur">
                <span className="text-xs text-muted-foreground">
                  <b className="text-foreground">{questions.length}</b> question{questions.length === 1 ? "" : "s"} ·{" "}
                  <b className={stats.errors ? "text-destructive" : "text-foreground"}>{stats.errors}</b> error
                  {stats.errors === 1 ? "" : "s"} · <b className={stats.warn ? "text-amber-700" : "text-foreground"}>{stats.warn}</b>{" "}
                  warning{stats.warn === 1 ? "" : "s"} · <b className="text-foreground">{stats.reviewed}</b>/{questions.length} reviewed
                  {" · "}
                  {dupChecking ? (
                    <span className="inline-flex items-center gap-1">
                      <Loader2 className="h-3 w-3 animate-spin" /> checking for duplicates…
                    </span>
                  ) : (
                    <>
                      <b className={dupStats.total ? "text-red-700" : "text-foreground"}>{dupStats.total}</b> duplicate
                      {dupStats.total === 1 ? "" : "s"}
                    </>
                  )}
                </span>
                <div className="ml-auto flex flex-wrap items-center gap-1.5">
                  {chip("all", "All")}
                  {chip("attention", `Needs attention (${stats.attention})`)}
                  {chip("unreviewed", `Not reviewed (${questions.length - stats.reviewed})`)}
                  {dupStats.total > 0 && chip("duplicates", `Duplicates (${dupStats.total})`)}
                  <button
                    type="button"
                    onClick={() => setReviewed(new Set(questions.map((q) => q.uid)))}
                    className="rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-semibold hover:bg-muted"
                  >
                    Mark all reviewed
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {pageItems.length === 0 && (
                  <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    {questions.length === 0 ? "No questions left to import." : "Nothing matches this filter."}
                  </p>
                )}
                {pageItems.map((q) => (
                  <ImportQuestionCard
                    key={q.uid}
                    q={q}
                    index={questions.indexOf(q)}
                    issues={issuesFor(q)}
                    reviewed={reviewed.has(q.uid)}
                    optionStyle={optionStyle}
                    onToggleReviewed={toggleReviewed}
                    onEdit={setEditingUid}
                    onRemove={removeQ}
                    onTypeChange={changeType}
                    duplicate={dupByUid.get(q.uid) ?? null}
                    skipped={isSkipped(q.uid)}
                    onSkipChange={setSkip}
                  />
                ))}
              </div>

              {pageCount > 1 && (
                <div className="flex items-center justify-center gap-3 pt-1 text-xs">
                  <button
                    type="button"
                    disabled={safePage === 0}
                    onClick={() => setPage(safePage - 1)}
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 font-semibold hover:bg-muted disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3 w-3" /> Prev
                  </button>
                  <span className="text-muted-foreground">
                    Page {safePage + 1} of {pageCount}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= pageCount - 1}
                    onClick={() => setPage(safePage + 1)}
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 font-semibold hover:bg-muted disabled:opacity-40"
                  >
                    Next <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          {(step === "uploading" || step === "saving") && (
            <div className="flex flex-col items-center justify-center py-12">
              <Loader2 className="mb-3 h-10 w-10 animate-spin text-primary" />
              <p className="text-sm font-semibold">
                {step === "uploading" ? `Uploading images ${imgProgress.done}/${imgProgress.total}` : "Saving questions…"}
              </p>
              {imgProgress.total > 0 && step === "uploading" && (
                <div className="mt-3 h-2 w-64 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${Math.round((imgProgress.done / Math.max(1, imgProgress.total)) * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {step === "done" && (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <CheckCircle2 className="mb-3 h-12 w-12 text-emerald-500" />
              <p className="text-base font-bold text-foreground">
                {imported.ok} question{imported.ok === 1 ? "" : "s"} imported
              </p>
              {imported.failed > 0 && <p className="mt-1 text-xs text-destructive">{imported.failed} failed</p>}
              {importedSkipped > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {importedSkipped} duplicate{importedSkipped === 1 ? " was" : "s were"} not added again to the Question Bank.
                </p>
              )}
              <p className="mt-2 text-xs text-muted-foreground">
                {testId || alsoPushToTest
                  ? "Questions saved to the bank and pushed into the chosen test."
                  : "Questions saved to the Question Bank."}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/30 p-3">
          {step === "preview" && (
            <>
              {stats.blocking > 0 && (
                <span className="mr-auto text-[11px] font-semibold text-destructive">
                  {stats.blocking} problem{stats.blocking === 1 ? "" : "s"} must be fixed before importing
                </span>
              )}
              <button
                onClick={reset}
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
              >
                Start over
              </button>
              {dupStats.skipped > 0 && (
                <span className="text-[11px] text-muted-foreground">
                  {dupStats.skipped} duplicate{dupStats.skipped === 1 ? "" : "s"} skipped
                </span>
              )}
              <button
                onClick={handleImportClick}
                disabled={importCount === 0 || stats.blocking > 0 || dupChecking}
                className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
              >
                {dupChecking && <Loader2 className="h-3 w-3 animate-spin" />}
                Import {importCount} question{importCount === 1 ? "" : "s"}
              </button>
            </>
          )}
          {step === "done" && (
            <button onClick={handleClose} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
              Close
            </button>
          )}
        </div>
      </div>

      {editingItem && (
        <QuestionEditDialog
          key={editingItem.uid}
          item={editingItem}
          optionStyle={optionStyle}
          onClose={() => setEditingUid(null)}
          onSave={(uid, patch) => {
            updateQ(uid, patch);
            setEditingUid(null);
          }}
        />
      )}

      {confirmOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4" role="alertdialog" aria-modal="true" aria-label="Confirm import">
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-border bg-card p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-foreground">
              Import {importCount} question{importCount === 1 ? "" : "s"}?
            </h3>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {dupStats.skipped > 0 && (
                <li className="text-red-800">
                  • {dupStats.skipped} duplicate{dupStats.skipped === 1 ? "" : "s"} will not be added to the Question Bank
                  {pushing ? " (questions already in the bank still go into the test)" : ""}.
                </li>
              )}
              {stats.errors > 0 && <li className="text-destructive">• {stats.errors} error(s) remain (e.g. equations that cannot be shown).</li>}
              {stats.warn > 0 && <li className="text-amber-800">• {stats.warn} warning(s) remain.</li>}
              {questions.length - stats.reviewed > 0 && <li>• {questions.length - stats.reviewed} question(s) not marked as reviewed.</li>}
            </ul>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  setConfirmOpen(false);
                  setFilter(stats.attention > 0 ? "attention" : "unreviewed");
                  setPage(0);
                }}
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted"
              >
                Go back and review
              </button>
              <button onClick={() => void runImport()} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
                Import anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {dupPopup && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4" role="alertdialog" aria-modal="true" aria-label="Duplicate questions found">
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-border bg-card p-5 shadow-2xl">
            <div className="flex items-center gap-2">
              <div className="rounded-lg bg-red-100 p-2">
                <Copy className="h-4 w-4 text-red-700" />
              </div>
              <h3 className="text-sm font-bold text-foreground">
                {dupStats.exact > 0
                  ? `${dupStats.exact} of ${questions.length} question${questions.length === 1 ? "" : "s"} ${dupStats.exact === 1 ? "is" : "are"} already in the Question Bank`
                  : "Possible duplicates found"}
              </h3>
            </div>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {dupStats.exact > 0 && <li>• {dupStats.exact} already in the bank (same question and options).</li>}
              {dupStats.inFile > 0 && <li>• {dupStats.inFile} repeated within this file.</li>}
              {dupStats.similar > 0 && (
                <li>• {dupStats.similar} with the same question text but different options — these will be imported unless you skip them.</li>
              )}
            </ul>
            <p className="text-xs text-muted-foreground">
              Duplicates are skipped by default. You can compare each one with the question already in the bank and choose
              &ldquo;Import anyway&rdquo;.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  setDupPopup(false);
                  setFilter("duplicates");
                  setPage(0);
                }}
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-muted"
              >
                Review them
              </button>
              <button
                onClick={() => {
                  // back to the defaults: skip exact + in-file, keep "similar"
                  setSkipOverride({});
                  setDupPopup(false);
                }}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
              >
                Skip duplicates
              </button>
            </div>
          </div>
        </div>
      )}

      <MasterImportInstructions open={showInstructions} onClose={() => setShowInstructions(false)} />
    </div>
  );
};

type PushProps = {
  checked: boolean;
  onChecked: (v: boolean) => void;
  search: string;
  onSearch: (v: string) => void;
  tests: TestRow[];
  selected: string | null;
  onSelect: (id: string) => void;
};

const PushToTest = ({ checked, onChecked, search, onSearch, tests, selected, onSelect }: PushProps) => (
  <div className="rounded-lg border border-border bg-muted/30 p-3">
    <label className="flex items-center gap-2 text-xs font-semibold text-foreground">
      <input type="checkbox" checked={checked} onChange={(e) => onChecked(e.target.checked)} />
      Also push imported questions into a test
    </label>
    {checked && (
      <div className="mt-2 space-y-2">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Search tests…"
            className="w-full rounded-lg border border-border bg-background py-1.5 pl-6 pr-2 text-xs outline-none"
          />
        </div>
        <div className="max-h-32 overflow-auto rounded-lg border border-border bg-background">
          {tests.length === 0 ? (
            <p className="p-2 text-xs text-muted-foreground">No tests match.</p>
          ) : (
            tests.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelect(t.id)}
                className={`w-full px-2 py-1.5 text-left text-xs hover:bg-muted ${
                  selected === t.id ? "bg-primary/10 font-semibold text-primary" : "text-foreground"
                }`}
              >
                {t.title}
              </button>
            ))
          )}
        </div>
      </div>
    )}
  </div>
);

export default DocxBulkImportDialog;
