import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, FileSpreadsheet, Loader2, Lock, Unlock, X, User2, UserX, UserCheck, Send, GitMerge, Search, MessageSquare } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import type jsPDF from "jspdf";
import { supabase } from "@/integrations/supabase/client";
import bansalLogo from "@/assets/bansal-logo.webp";
import useDebouncedValue from "@/hooks/useDebouncedValue";
import { optionLabel, resolveOptionStyle } from "@/lib/optionLabel";
import { examPatternLabel } from "@/lib/examPattern";
import { MAX_COMBINED_TESTS } from "@/lib/combinedSheet";

type TestRow = {
  id: string;
  title: string;
  slug: string;
  exam_pattern: string;
  option_label_style?: string | null;
  subjects: string[] | null;
  total_marks: number;
  duration_minutes: number;
  starts_at: string | null;
  ends_at: string | null;
  results_released_at: string | null;
  auto_release: boolean;
  cbt_allowed_batch_ids: string[] | null;
};

type ResultRow = {
  user_id: string;
  roll_number: string | null;
  full_name: string | null;
  batch_id: string | null;
  batch_name: string | null;
  batch_code: string | null;
  subjects: Record<string, number>;
  total_score: number | null;
  percentage: number | null;
  rank_label: string;
  rank_num: number | null;
  status: "present" | "absent";
};

type PartnerCandidate = { id: string; title: string; slug: string; starts_at: string | null; exam_pattern: string };

const safeFmt = (d: string | null | undefined, fmt = "dd/MM/yyyy") => {
  if (!d) return "—";
  try {
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return "—";
    return format(dt, fmt);
  } catch {
    return "—";
  }
};

const num = (n: any) => (n === null || n === undefined ? 0 : Number(n));

const loadLogoDataUrl = async (): Promise<string | null> => {
  try {
    const res = await fetch(bansalLogo);
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result as string);
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
};

// Resolve each student's allocated centre (profiles.centre_id -> centres).
// Chunked so the `.in()` filter never exceeds URL limits on large tests.
// Failure is non-fatal: the sheet still renders, the Centre column shows "—".
const fetchCentreLabels = async (userIds: string[]): Promise<Record<string, string>> => {
  const out: Record<string, string> = {};
  try {
    const ids = Array.from(new Set(userIds));
    const centreOf: Record<string, string> = {};
    for (let i = 0; i < ids.length; i += 150) {
      const { data } = await supabase
        .from("profiles")
        .select("user_id, centre_id")
        .in("user_id", ids.slice(i, i + 150));
      (data ?? []).forEach((p: any) => { if (p.centre_id) centreOf[p.user_id] = p.centre_id; });
    }
    const cIds = Array.from(new Set(Object.values(centreOf)));
    const label: Record<string, string> = {};
    for (let i = 0; i < cIds.length; i += 150) {
      const { data } = await supabase
        .from("centres")
        .select("id, city, area")
        .in("id", cIds.slice(i, i + 150));
      (data ?? []).forEach((c: any) => { label[c.id] = c.area ? `${c.city} (${c.area})` : c.city; });
    }
    for (const [uid, cid] of Object.entries(centreOf)) if (label[cid]) out[uid] = label[cid];
  } catch (e) {
    console.error("centre lookup failed (non-fatal)", e);
  }
  return out;
};

const AdminTestResultPage = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [test, setTest] = useState<TestRow | null>(null);
  const [rows, setRows] = useState<ResultRow[]>([]);
  const [batchNames, setBatchNames] = useState<string>("");
  // user_id -> centre label (profiles.centre_id -> centres). Kept out of the
  // admin_test_result_sheet RPC so that shared function is left untouched.
  const [centreByUser, setCentreByUser] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [releasing, setReleasing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeStudent, setActiveStudent] = useState<ResultRow | null>(null);
  const [studentDetail, setStudentDetail] = useState<{
    attempt: any | null;
    questions: any[];
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [exclusions, setExclusions] = useState<Record<string, { reason: string | null; full_name: string | null; roll_number: string | null }>>({});
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [forceSubmitting, setForceSubmitting] = useState(false);
  const [combineOpen, setCombineOpen] = useState(false);
  const [partnerQuery, setPartnerQuery] = useState("");
  const debouncedPartnerQuery = useDebouncedValue(partnerQuery, 300);
  const [partnerCandidates, setPartnerCandidates] = useState<PartnerCandidate[]>([]);
  // Picked partner papers, in pick order (P2, P3, …). Kept apart from the search
  // results so a selection survives changing the search text.
  const [selectedPartners, setSelectedPartners] = useState<PartnerCandidate[]>([]);
  const [partnerLoading, setPartnerLoading] = useState(false);
  const [sendingResultSms, setSendingResultSms] = useState(false);
  const [smsConfirmOpen, setSmsConfirmOpen] = useState(false);

  const load = async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    const { data: t, error: tErr } = await supabase
      .from("tests")
      .select("id, title, slug, exam_pattern, option_label_style, subjects, total_marks, duration_minutes, starts_at, ends_at, results_released_at, auto_release, cbt_allowed_batch_ids")
      .eq("slug", slug)
      .maybeSingle();
    if (tErr || !t) {
      setError(tErr?.message ?? "Test not found");
      setLoading(false);
      return;
    }
    setTest(t as TestRow);
    const { data: r, error: rErr } = await (supabase.rpc as any)("admin_test_result_sheet", { _test_id: (t as any).id });
    if (rErr) {
      setError(rErr.message);
    } else {
      const sheetRows = (r ?? []) as ResultRow[];
      setRows(sheetRows);
      setCentreByUser(await fetchCentreLabels(sheetRows.map((x) => x.user_id)));
    }
    // Fetch current exclusions for this test
    const { data: ex } = await supabase
      .from("test_result_exclusions" as any)
      .select("user_id, reason")
      .eq("test_id", (t as any).id);
    const exList = (ex ?? []) as any[];
    if (exList.length) {
      const ids = exList.map((e) => e.user_id);
      const { data: profs } = await supabase
        .from("profiles")
        .select("user_id, full_name, roll_number")
        .in("user_id", ids);
      const pm: Record<string, any> = {};
      (profs ?? []).forEach((p: any) => (pm[p.user_id] = p));
      const map: Record<string, any> = {};
      exList.forEach((e) => {
        map[e.user_id] = {
          reason: e.reason,
          full_name: pm[e.user_id]?.full_name ?? null,
          roll_number: pm[e.user_id]?.roll_number ?? null,
        };
      });
      setExclusions(map);
    } else {
      setExclusions({});
    }
    // Fetch batch names for header (from allowed batches if present)
    const bIds = (t as any).cbt_allowed_batch_ids ?? [];
    if (Array.isArray(bIds) && bIds.length) {
      const { data: bs } = await supabase.from("course_batches").select("name, code").in("id", bIds);
      setBatchNames(((bs ?? []) as any[]).map((b) => b.code || b.name).filter(Boolean).join(", "));
    } else {
      setBatchNames("");
    }
    // Count attempts still in_progress (started but never submitted)
    const { count: pCount } = await supabase
      .from("test_attempts")
      .select("id", { count: "exact", head: true })
      .eq("test_id", (t as any).id)
      .eq("status", "in_progress");
    setPendingCount(pCount ?? 0);
    setLoading(false);
  };

  const forceSubmitPending = async () => {
    if (!test) return;
    if (pendingCount === 0) {
      toast.info("No pending attempts to submit");
      return;
    }
    const ok = window.confirm(
      `Force-submit ${pendingCount} pending attempt${pendingCount === 1 ? "" : "s"}?\n\n` +
      `Each student's most recently saved answers will be graded as their final submission. ` +
      `This is meant for students who closed the tab without clicking Submit.`,
    );
    if (!ok) return;
    setForceSubmitting(true);
    const { data, error } = await (supabase.rpc as any)("admin_force_submit_pending", { _test_id: test.id });
    setForceSubmitting(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    const n = (data as any)?.submitted_count ?? 0;
    toast.success(n > 0 ? `Submitted ${n} pending attempt${n === 1 ? "" : "s"}` : "No pending attempts found");
    load();
  };

  const toggleExclusion = async (userId: string, exclude: boolean, name?: string | null) => {
    if (!test) return;
    if (exclude) {
      const reason = window.prompt(`Exclude ${name ?? "this student"} from this test's result?\n\nOptional reason:`, "");
      if (reason === null) return;
      setTogglingId(userId);
      const { error } = await (supabase.rpc as any)("admin_toggle_result_exclusion", {
        _test_id: test.id, _user_id: userId, _exclude: true, _reason: reason || null,
      });
      setTogglingId(null);
      if (error) return toast.error(error.message);
      toast.success("Student excluded from result — ranks recomputed");
    } else {
      setTogglingId(userId);
      const { error } = await (supabase.rpc as any)("admin_toggle_result_exclusion", {
        _test_id: test.id, _user_id: userId, _exclude: false, _reason: null,
      });
      setTogglingId(null);
      if (error) return toast.error(error.message);
      toast.success("Student included back in result");
    }
    load();
  };

  useEffect(() => {
    load();
  }, [slug]);

  // Load potential partner tests when picker opens / query changes
  useEffect(() => {
    if (!combineOpen || !test) return;
    let cancelled = false;
    const run = async () => {
      setPartnerLoading(true);
      let q = supabase
        .from("tests")
        .select("id, title, slug, starts_at, exam_pattern")
        .neq("id", test.id)
        .order("starts_at", { ascending: false, nullsFirst: false })
        .limit(50);
      if (debouncedPartnerQuery.trim()) q = q.ilike("title", `%${debouncedPartnerQuery.trim()}%`);
      const { data, error: pErr } = await q;
      if (cancelled) return;
      if (pErr) toast.error(`Could not load tests: ${pErr.message}`);
      setPartnerCandidates((data ?? []) as any);
      setPartnerLoading(false);
    };
    run();
    return () => { cancelled = true; };
  }, [combineOpen, debouncedPartnerQuery, test]);

  const maxPartners = MAX_COMBINED_TESTS - 1;
  const togglePartner = (p: PartnerCandidate) => {
    setSelectedPartners((cur) => {
      if (cur.some((c) => c.id === p.id)) return cur.filter((c) => c.id !== p.id);
      if (cur.length >= maxPartners) return cur;
      return [...cur, p];
    });
  };

  const openCombined = () => {
    if (!test || selectedPartners.length === 0) return;
    const withValue = selectedPartners.map((p) => encodeURIComponent(p.slug)).join(",");
    setCombineOpen(false);
    navigate(`/admin/tests/${test.slug}/combined?with=${withValue}`);
  };


  const subjects = useMemo(() => {
    const set = new Set<string>(Array.isArray(test?.subjects) ? (test!.subjects as string[]) : []);
    for (const r of rows) {
      Object.keys(r.subjects ?? {}).forEach((s) => set.add(s));
    }
    const order = ["Physics", "Chemistry", "Mathematics", "Maths", "Biology"];
    return Array.from(set).sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      return a.localeCompare(b);
    });
  }, [test, rows]);

  const presentRows = rows.filter((r) => r.status === "present");
  const totalStudents = rows.length;
  const attemptedStudents = presentRows.length;

  const stats = useMemo(() => {
    const m: Record<string, { max: number; min: number; avg: number }> = {};
    const tot = { max: 0, min: 0, avg: 0 };
    if (presentRows.length === 0) {
      subjects.forEach((s) => (m[s] = { max: 0, min: 0, avg: 0 }));
      return { perSubject: m, total: tot };
    }
    for (const s of subjects) {
      const vals = presentRows.map((r) => num(r.subjects?.[s]));
      m[s] = {
        max: Math.max(...vals),
        min: Math.min(...vals),
        avg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
      };
    }
    const totals = presentRows.map((r) => num(r.total_score));
    tot.max = Math.max(...totals);
    tot.min = Math.min(...totals);
    tot.avg = Math.round(totals.reduce((a, b) => a + b, 0) / totals.length);
    return { perSubject: m, total: tot };
  }, [subjects, presentRows]);

  const released = useMemo(() => {
    if (!test) return false;
    if (!test.ends_at) return true;
    if (test.results_released_at && new Date(test.results_released_at) <= new Date()) return true;
    if (test.auto_release && new Date(test.ends_at) <= new Date()) return true;
    return false;
  }, [test]);

  const releaseNow = async () => {
    if (!test) return;
    setReleasing(true);
    const { error } = await supabase
      .from("tests")
      .update({ results_released_at: new Date().toISOString() })
      .eq("id", test.id);
    if (error) {
      setReleasing(false);
      return toast.error(error.message);
    }
    toast.success("Results released — students can now view ranks");
    setReleasing(false);
    load();
  };

  const sendResultSms = async () => {
    if (!test) return;
    setSendingResultSms(true);
    const { data, error: sErr } = await supabase.functions
      .invoke("prpsms-send-result-sms", { body: { test_id: test.id } });
    setSendingResultSms(false);
    setSmsConfirmOpen(false);
    if (sErr) {
      toast.error(`Result SMS failed: ${sErr.message}`);
    } else if (data?.error) {
      toast.error(`Result SMS failed: ${data.error}`);
    } else if (data?.sent !== undefined) {
      const parentPart = data.parent_sent || data.parent_failed
        ? ` · Parents: ${data.parent_sent ?? 0} sent, ${data.parent_failed ?? 0} failed`
        : "";
      toast.success(`Result SMS: ${data.sent} sent, ${data.failed} failed (of ${data.total})${parentPart}`);
    } else {
      toast.success("Result SMS dispatched");
    }
  };



  const backRelease = async () => {
    if (!test) return;
    if (!confirm("Back-release results? Students will no longer see ranks/scores until you release again.")) return;
    setReleasing(true);
    const { error } = await supabase
      .from("tests")
      .update({ results_released_at: null, auto_release: false })
      .eq("id", test.id);
    setReleasing(false);
    if (error) return toast.error(error.message);
    toast.success("Results back-released — now locked from students");
    load();
  };

  const examLabel = examPatternLabel(test?.exam_pattern).toUpperCase();
  const dateLabel = safeFmt(test?.starts_at ?? test?.ends_at, "dd/MM/yyyy");
  const timeLabel = test?.starts_at
    ? `${safeFmt(test.starts_at, "HH:mm")}${test.ends_at ? "–" + safeFmt(test.ends_at, "HH:mm") : ""}`
    : "—";

  const buildSheetRows = () => {
    const header = ["RANK", "ROLL NO", "NAME", "BATCH", "CENTRE", ...subjects.map((s) => s.toUpperCase()), "TOTAL", "%AGE"];
    const body = rows.map((r) => {
      const subjMarks = subjects.map((s) =>
        r.status === "present" ? num(r.subjects?.[s]) : "",
      );
      return [
        r.rank_label,
        r.roll_number ?? "",
        r.full_name ?? "",
        r.batch_code || r.batch_name || "",
        centreByUser[r.user_id] ?? "",
        ...subjMarks,
        r.status === "present" ? num(r.total_score) : "",
        r.status === "present" ? `${num(r.percentage).toFixed(2)}` : "",
      ];
    });
    const footer = [
      ["MAX", "", "", "", "", ...subjects.map((s) => stats.perSubject[s]?.max ?? 0), stats.total.max, ""],
      ["MIN", "", "", "", "", ...subjects.map((s) => stats.perSubject[s]?.min ?? 0), stats.total.min, ""],
      ["AVG", "", "", "", "", ...subjects.map((s) => stats.perSubject[s]?.avg ?? 0), stats.total.avg, ""],
    ];
    return { header, body, footer };
  };

  const downloadXLSX = async () => {
    if (!test) return;
    const XLSX = await import("xlsx");
    const { header, body, footer } = buildSheetRows();
    const wsData: any[][] = [
      ["BANSAL CLASSES PVT. LTD."],
      [test.title],
      [`DATE: ${dateLabel}   TIME: ${timeLabel}   PATTERN: ${examLabel}   M.M.: ${test.total_marks}`],
      [`BATCHES: ${batchNames || "—"}   TOTAL STUDENTS: ${totalStudents}   ATTEMPTED: ${attemptedStudents}`],
      [],
      header,
      ...body,
      [],
      ...footer,
    ];
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Result");
    XLSX.writeFile(wb, `RESULT_${test.title.replace(/\s+/g, "_")}_${dateLabel.replace(/\//g, "-")}.xlsx`);
  };

  const downloadMasterPDF = async () => {
    if (!test) return;
    if (!released) {
      toast.error("Results are still locked. Release them first or wait until the scheduled time.");
      return;
    }
    const { default: JsPdf } = await import("jspdf");
    const { default: autoTable } = await import("jspdf-autotable");
    const { header, body, footer } = buildSheetRows();
    const doc = new JsPdf({ orientation: "landscape", unit: "pt", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();

    const drawHeader = () => {
      // Top header band
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(30, 41, 59);
      doc.text("BANSAL CLASSES PVT. LTD.", pageW / 2, 30, { align: "center" });
      doc.setFontSize(11);
      doc.setTextColor(249, 115, 22);
      doc.text(test.title, pageW / 2, 46, { align: "center" });
      doc.setTextColor(60, 60, 60);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.text(`DATE: ${dateLabel}   TIME: ${timeLabel}   PATTERN: ${examLabel}   M.M.: ${test.total_marks}`, pageW / 2, 60, { align: "center" });
      doc.text(`BATCHES: ${batchNames || "—"}    TOTAL: ${totalStudents}    ATTEMPTED: ${attemptedStudents}`, pageW / 2, 73, { align: "center" });
    };

    autoTable(doc, {
      startY: 88,
      margin: { top: 88, left: 24, right: 24, bottom: 30 },
      head: [header],
      body,
      foot: footer,
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 3, halign: "center", textColor: 20 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: "bold" },
      footStyles: { fillColor: [248, 250, 252], textColor: 20, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [253, 250, 245] },
      columnStyles: {
        0: { halign: "center", cellWidth: 40, fontStyle: "bold" },
        1: { halign: "center", cellWidth: 60 },
        2: { halign: "left", cellWidth: 150 },
        3: { halign: "center", cellWidth: 55 },
        4: { halign: "left", cellWidth: 85 },
      },
      didDrawPage: () => {
        drawHeader();
        // Footer
        const pageCount = (doc as any).internal.getNumberOfPages();
        const current = (doc as any).internal.getCurrentPageInfo().pageNumber;
        doc.setFontSize(8);
        doc.setTextColor(120);
        doc.text(
          `Generated ${format(new Date(), "dd MMM yyyy HH:mm")} · Page ${current}/${pageCount}`,
          pageW / 2,
          pageH - 14,
          { align: "center" },
        );
      },
    });

    doc.save(`MASTER_RESULT_${test.title.replace(/\s+/g, "_")}_${dateLabel.replace(/\//g, "-")}.pdf`);
  };

  // ===== Individual student =====
  const openStudent = async (r: ResultRow) => {
    if (!test) return;
    setActiveStudent(r);
    setStudentDetail(null);
    if (r.status === "absent") return;
    setLoadingDetail(true);
    try {
      const [{ data: att }, { data: qs }] = await Promise.all([
        supabase
          .from("test_attempts")
          .select("id, score, percentile, correct_answers, total_questions, time_spent_seconds, status, submitted_at, answers, metadata, question_order")
          .eq("test_id", test.id)
          .eq("user_id", r.user_id)
          .in("status", ["submitted", "auto_submitted"])
          .order("score", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("test_questions")
          .select("id, position, subject, question_text, question_type, marks_correct, marks_wrong")
          .eq("test_id", test.id)
          .order("position"),
      ]);
      const orderIds = (att as { question_order?: string[] | null } | null)?.question_order ?? null;
      const orderedQs = orderIds && orderIds.length
        ? (orderIds.map((id) => (qs ?? []).find((q: any) => q.id === id)).filter(Boolean) as any[])
        : ((qs ?? []) as any[]);
      setStudentDetail({ attempt: att ?? null, questions: orderedQs });
    } finally {
      setLoadingDetail(false);
    }
  };

  // ---- helpers for charts inside jsPDF ----
  const drawBarChart = (
    doc: jsPDF,
    x: number, y: number, w: number, h: number,
    labels: string[], series: { name: string; values: number[]; color: [number, number, number] }[],
    title: string,
  ) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text(title, x, y - 6);

    const padL = 32, padB = 22, padT = 8, padR = 8;
    const plotX = x + padL, plotY = y + padT;
    const plotW = w - padL - padR, plotH = h - padT - padB;
    const allVals = series.flatMap((s) => s.values);
    const maxV = Math.max(1, ...allVals);
    // grid + axes
    doc.setDrawColor(220); doc.setLineWidth(0.4);
    for (let i = 0; i <= 4; i++) {
      const gy = plotY + (plotH * i) / 4;
      doc.line(plotX, gy, plotX + plotW, gy);
      doc.setFontSize(7); doc.setTextColor(120);
      doc.text(String(Math.round((maxV * (4 - i)) / 4)), x + padL - 4, gy + 2, { align: "right" });
    }
    doc.setDrawColor(80); doc.line(plotX, plotY + plotH, plotX + plotW, plotY + plotH);

    const groupW = plotW / labels.length;
    const barW = Math.min(18, (groupW - 6) / series.length);
    labels.forEach((lab, i) => {
      const gx = plotX + groupW * i + (groupW - barW * series.length) / 2;
      series.forEach((s, si) => {
        const v = s.values[i] ?? 0;
        const bh = (v / maxV) * plotH;
        doc.setFillColor(...s.color);
        doc.rect(gx + si * barW, plotY + plotH - bh, barW - 1, bh, "F");
      });
      doc.setFontSize(7); doc.setTextColor(60);
      doc.text(lab, plotX + groupW * i + groupW / 2, plotY + plotH + 10, { align: "center" });
    });
    // legend
    let lx = plotX;
    const ly = y + h + 6;
    series.forEach((s) => {
      doc.setFillColor(...s.color);
      doc.rect(lx, ly - 5, 6, 6, "F");
      doc.setFontSize(8); doc.setTextColor(60);
      doc.text(s.name, lx + 9, ly);
      lx += 9 + doc.getTextWidth(s.name) + 14;
    });
    return ly + 6;
  };

  const drawHistogram = (
    doc: jsPDF, x: number, y: number, w: number, h: number,
    bins: { label: string; count: number; highlight: boolean }[], title: string,
  ) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text(title, x, y - 6);
    const padL = 28, padB = 22, padT = 8, padR = 8;
    const plotX = x + padL, plotY = y + padT;
    const plotW = w - padL - padR, plotH = h - padT - padB;
    const maxC = Math.max(1, ...bins.map((b) => b.count));
    doc.setDrawColor(220); doc.setLineWidth(0.4);
    for (let i = 0; i <= 4; i++) {
      const gy = plotY + (plotH * i) / 4;
      doc.line(plotX, gy, plotX + plotW, gy);
      doc.setFontSize(7); doc.setTextColor(120);
      doc.text(String(Math.round((maxC * (4 - i)) / 4)), x + padL - 4, gy + 2, { align: "right" });
    }
    const bw = plotW / bins.length;
    bins.forEach((b, i) => {
      const bh = (b.count / maxC) * plotH;
      if (b.highlight) doc.setFillColor(249, 115, 22);
      else doc.setFillColor(30, 41, 59);
      doc.rect(plotX + i * bw + 2, plotY + plotH - bh, bw - 4, bh, "F");
      doc.setFontSize(7); doc.setTextColor(60);
      doc.text(b.label, plotX + i * bw + bw / 2, plotY + plotH + 10, { align: "center" });
    });
    // legend
    const ly = y + h + 6;
    doc.setFillColor(249, 115, 22); doc.rect(plotX, ly - 5, 6, 6, "F");
    doc.setFontSize(8); doc.setTextColor(60);
    doc.text("Your band", plotX + 9, ly);
    doc.setFillColor(30, 41, 59); doc.rect(plotX + 70, ly - 5, 6, 6, "F");
    doc.text("Other students (anonymous)", plotX + 79, ly);
    return ly + 6;
  };

  const downloadStudentPDF = async (r: ResultRow) => {
    if (!test) return;
    const tId = toast.loading("Building report…");
    try {
      // 1) Fetch this student's attempt with answers
      const { data: att } = await supabase
        .from("test_attempts")
        .select("id, score, percentile, correct_answers, total_questions, time_spent_seconds, status, submitted_at, answers, metadata, question_order")
        .eq("test_id", test.id)
        .eq("user_id", r.user_id)
        .in("status", ["submitted", "auto_submitted"])
        .order("score", { ascending: false })
        .limit(1)
        .maybeSingle();

      // 2) Fetch questions (answer keys come from secured RPC)
      const [{ data: qsRaw }, { data: qAns }] = await Promise.all([
        supabase
          .from("test_questions")
          .select("id, position, subject, question_text, question_type, options, marks_correct, marks_wrong")
          .eq("test_id", test.id)
          .order("position"),
        supabase.rpc("admin_get_test_questions_full", { _test_id: test.id }),
      ]);
      const ansMap = new Map<string, { correct_answer: unknown }>(
        ((qAns ?? []) as Array<{ id: string; correct_answer: unknown }>).map((a) => [a.id, { correct_answer: a.correct_answer }]),
      );
      const qsCanonical = (qsRaw ?? []).map((q: any) => ({ ...q, correct_answer: ansMap.get(q.id)?.correct_answer ?? null }));
      const orderIds = (att as { question_order?: string[] | null } | null)?.question_order ?? null;
      const qs = orderIds && orderIds.length
        ? (orderIds.map((id) => qsCanonical.find((q: any) => q.id === id)).filter(Boolean) as typeof qsCanonical)
        : qsCanonical;

      // 3) Fetch all submitted attempts for anonymous comparison
      const { data: allAtt } = await supabase
        .from("test_attempts")
        .select("user_id, score, metadata")
        .eq("test_id", test.id)
        .in("status", ["submitted", "auto_submitted"]);

      const { default: JsPdf } = await import("jspdf");
      const { default: autoTable } = await import("jspdf-autotable");
      const doc = new JsPdf({ orientation: "portrait", unit: "pt", format: "a4" });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const logo = await loadLogoDataUrl();

      const drawWatermark = () => {
        if (!logo) return;
        try {
          const anyDoc: any = doc;
          anyDoc.setGState(new (JsPdf as any).GState({ opacity: 0.05 }));
          doc.addImage(logo, "PNG", (pageW - 320) / 2, (pageH - 320) / 2, 320, 320, undefined, "FAST");
          anyDoc.setGState(new (JsPdf as any).GState({ opacity: 1 }));
        } catch { /* noop */ }
      };
      const drawHeader = () => {
        drawWatermark();
        doc.setFont("helvetica", "bold");
        doc.setFontSize(14); doc.setTextColor(30, 41, 59);
        doc.text("BANSAL CLASSES PVT. LTD.", pageW / 2, 32, { align: "center" });
        doc.setFontSize(11); doc.setTextColor(249, 115, 22);
        doc.text(`${test.title} — Student Report`, pageW / 2, 50, { align: "center" });
      };
      const drawFooter = () => {
        const pageCount = (doc as any).internal.getNumberOfPages();
        const current = (doc as any).internal.getCurrentPageInfo().pageNumber;
        doc.setFontSize(8); doc.setTextColor(120);
        doc.text(
          `Generated ${format(new Date(), "dd MMM yyyy HH:mm")} · Page ${current}/${pageCount}`,
          pageW / 2, pageH - 14, { align: "center" },
        );
      };

      drawHeader();

      // Meta block
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10); doc.setTextColor(40);
      const meta = [
        ["Student", r.full_name ?? "—"],
        ["Roll No", r.roll_number ?? "—"],
        ["Batch", r.batch_code || r.batch_name || "—"],
        ["Centre", centreByUser[r.user_id] ?? "—"],
        ["Date", dateLabel],
        ["Pattern", examLabel],
        ["Max Marks", String(test.total_marks)],
        ["Status", r.status === "present" ? "Present" : "Absent"],
      ];
      autoTable(doc, {
        startY: 68,
        body: meta,
        theme: "plain",
        styles: { fontSize: 10, cellPadding: 3 },
        columnStyles: { 0: { fontStyle: "bold", cellWidth: 110 } },
        didDrawPage: () => { drawHeader(); drawFooter(); },
      });

      // Subject-wise score table
      const subjBody = subjects.map((s) => [s, r.status === "present" ? num(r.subjects?.[s]) : "—"]);
      subjBody.push(["TOTAL", r.status === "present" ? num(r.total_score) : "—" as any]);
      subjBody.push(["PERCENTAGE", r.status === "present" ? `${num(r.percentage).toFixed(2)}%` : "—"]);
      subjBody.push(["RANK", r.rank_label]);
      autoTable(doc, {
        startY: ((doc as any).lastAutoTable?.finalY ?? 200) + 10,
        head: [["Subject / Metric", "Marks"]],
        body: subjBody,
        theme: "grid",
        styles: { fontSize: 10, cellPadding: 5 },
        headStyles: { fillColor: [30, 41, 59], textColor: 255 },
        didDrawPage: () => { drawHeader(); drawFooter(); },
      });

      // ===== Subject-wise chart: You vs Class Average =====
      if (r.status === "present" && subjects.length && (allAtt?.length ?? 0) > 0) {
        // Class avg per subject
        const subjAvg: Record<string, { sum: number; n: number }> = {};
        subjects.forEach((s) => (subjAvg[s] = { sum: 0, n: 0 }));
        (allAtt ?? []).forEach((a: any) => {
          const sm = a?.metadata?.subjects ?? {};
          subjects.forEach((s) => {
            const v = Number(sm?.[s]?.score ?? sm?.[s] ?? NaN);
            if (Number.isFinite(v)) { subjAvg[s].sum += v; subjAvg[s].n += 1; }
          });
        });
        const youVals = subjects.map((s) => num(r.subjects?.[s]));
        const avgVals = subjects.map((s) => (subjAvg[s].n ? subjAvg[s].sum / subjAvg[s].n : 0));
        const topVals = subjects.map((s) => {
          let mx = 0;
          (allAtt ?? []).forEach((a: any) => {
            const sm = a?.metadata?.subjects ?? {};
            const v = Number(sm?.[s]?.score ?? sm?.[s] ?? NaN);
            if (Number.isFinite(v) && v > mx) mx = v;
          });
          return mx;
        });

        let y = ((doc as any).lastAutoTable?.finalY ?? 300) + 26;
        if (y + 170 > pageH - 40) { doc.addPage(); drawHeader(); drawFooter(); y = 90; }
        drawBarChart(doc, 40, y, pageW - 80, 150, subjects, [
          { name: "You", values: youVals, color: [249, 115, 22] },
          { name: "Class Avg", values: avgVals.map((v) => +v.toFixed(2)), color: [30, 41, 59] },
          { name: "Topper", values: topVals, color: [16, 185, 129] },
        ], "Subject-wise: You vs Class (anonymous)");
      }

      // ===== Score distribution histogram =====
      if (r.status === "present" && (allAtt?.length ?? 0) > 1 && test.total_marks > 0) {
        const scores = (allAtt ?? []).map((a: any) => Number(a.score ?? 0));
        const max = test.total_marks;
        const min = Math.min(0, ...scores);
        const binCount = 10;
        const step = Math.max(1, Math.ceil((max - min) / binCount));
        const bins = Array.from({ length: binCount }, (_, i) => ({
          lo: min + i * step,
          hi: min + (i + 1) * step,
          count: 0,
          highlight: false,
        }));
        scores.forEach((s) => {
          const idx = Math.min(binCount - 1, Math.max(0, Math.floor((s - min) / step)));
          bins[idx].count += 1;
        });
        const youScore = num(r.total_score);
        const yIdx = Math.min(binCount - 1, Math.max(0, Math.floor((youScore - min) / step)));
        bins[yIdx].highlight = true;
        const histBins = bins.map((b) => ({
          label: `${b.lo}-${b.hi}`,
          count: b.count,
          highlight: b.highlight,
        }));
        let y = ((doc as any).lastAutoTable?.finalY ?? 0);
        y = Math.max(y, 90) + 200;
        if (y + 170 > pageH - 40) { doc.addPage(); drawHeader(); drawFooter(); y = 90; }
        drawHistogram(doc, 40, y, pageW - 80, 150, histBins, "Score Distribution (all students, anonymous)");

        // summary line
        const total = scores.length;
        const avg = scores.reduce((a, b) => a + b, 0) / total;
        const sorted = [...scores].sort((a, b) => a - b);
        const median = sorted[Math.floor(total / 2)];
        const top = sorted[sorted.length - 1];
        const percAtOrBelow = sorted.filter((s) => s <= youScore).length;
        const percentile = ((percAtOrBelow / total) * 100).toFixed(1);
        doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(40);
        const sumY = y + 170;
        doc.text(
          `Your score: ${youScore}   ·   Class Avg: ${avg.toFixed(1)}   ·   Median: ${median}   ·   Topper: ${top}   ·   You beat: ${percentile}% of students`,
          pageW / 2, sumY, { align: "center" },
        );
      }

      // ===== Question-wise answer review =====
      if (att && qs && qs.length) {
        doc.addPage();
        drawHeader();
        drawFooter();
        const answers = (att.answers ?? {}) as Record<string, { selected: any }>;
        const perQ: any[] = ((att as any)?.metadata?.questions as any[]) ?? [];
        const labelStyle = resolveOptionStyle(test);
        const fmtOptionLabel = (val: any, opts: any): string => {
          if (Array.isArray(opts) && typeof val === "number" && opts[val] != null) {
            const o = opts[val];
            const txt = typeof o === "string" ? o : (o?.text ?? "");
            return `${optionLabel(val, labelStyle)}${txt ? ". " + String(txt).slice(0, 60) : ""}`;
          }
          return `${optionLabel(Number(val), labelStyle)}`;
        };
        const fmtAns = (val: any, opts: any, qType: string): string => {
          if (val === null || val === undefined || val === "") return "—";
          // integer/numerical
          if (qType === "integer" || qType === "numerical") {
            if (Array.isArray(val)) {
              const parts = val.map((v) => String(v ?? "").trim()).filter(Boolean);
              return parts.length ? parts.join(" / ") : "—";
            }
            const multi = (val && typeof val === "object" ? (val as { values?: unknown }).values : undefined);
            const joiner = (val && typeof val === "object" && (val as { mode?: unknown }).mode === "any") ? " or " : " / ";
            if (Array.isArray(multi) && multi.length > 1) return multi.join(joiner);
            if (val && typeof val === "object" && "value" in val) return String((val as any).value);
            return String(val);
          }
          // mcq-multi (array of indices)
          if (Array.isArray(val)) {
            return [...val]
              .map((v) => (typeof v === "number" ? optionLabel(v, labelStyle) : String(v)))
              .sort()
              .join(", ");
          }
          if (typeof val === "object") {
            if ("value" in val) return String((val as any).value);
            return JSON.stringify(val);
          }
          if (typeof val === "number") return fmtOptionLabel(val, opts);
          return String(val);
        };
        const rows = (qs as any[]).map((q, idx) => {
          const rec = perQ.find((x) => x?.question_id === q.id);
          const qType = String(q.question_type ?? rec?.question_type ?? "mcq-single");
          const ans = answers[q.id]?.selected ?? rec?.selected;
          const correct = q.correct_answer ?? rec?.correct;
          const yourTxt = fmtAns(ans, q.options, qType);
          const corrTxt = fmtAns(correct, q.options, qType);
          const attempted = rec ? !!rec.attempted : (ans !== null && ans !== undefined && ans !== "");
          const isCorrect = rec ? !!rec.is_correct : false;
          const marks = rec ? Number(rec.marks ?? 0) : 0;
          let result = "Not Attempted";
          if (attempted) {
            if (isCorrect) result = "Correct";
            else if (marks > 0) result = "Partial";
            else result = "Wrong";
          }
          const marksStr = marks > 0 ? `+${marks}` : String(marks);
          return [
            String(idx + 1),
            String(q.subject ?? "—"),
            yourTxt,
            corrTxt,
            result,
            marksStr,
          ];
        });
        autoTable(doc, {
          startY: 70,
          head: [["Q#", "Subject", "Your Answer", "Correct Answer", "Result", "Marks"]],
          body: rows,
          theme: "grid",
          styles: { fontSize: 8, cellPadding: 4, overflow: "linebreak" },
          headStyles: { fillColor: [30, 41, 59], textColor: 255 },
          columnStyles: {
            0: { cellWidth: 26, halign: "center" },
            1: { cellWidth: 56 },
            2: { cellWidth: 150 },
            3: { cellWidth: 150 },
            4: { cellWidth: 60, halign: "center", fontStyle: "bold" },
            5: { cellWidth: 40, halign: "center", fontStyle: "bold" },
          },
          didParseCell: (data) => {
            if (data.section === "body" && data.column.index === 4) {
              const v = String(data.cell.raw);
              if (v === "Correct") data.cell.styles.textColor = [16, 185, 129];
              else if (v === "Wrong") data.cell.styles.textColor = [220, 38, 38];
              else if (v === "Partial") data.cell.styles.textColor = [217, 119, 6];
              else data.cell.styles.textColor = [120, 120, 120];
            }
            if (data.section === "body" && data.column.index === 5) {
              const raw = String(data.cell.raw);
              const n = Number(raw);
              if (n > 0) data.cell.styles.textColor = [16, 185, 129];
              else if (n < 0) data.cell.styles.textColor = [220, 38, 38];
              else data.cell.styles.textColor = [120, 120, 120];
            }
          },
          didDrawPage: () => { drawHeader(); drawFooter(); },
        });

      }

      doc.save(`${(r.roll_number || r.full_name || "student").replace(/\s+/g, "_")}_${test.title.replace(/\s+/g, "_")}.pdf`);
      toast.success("Report ready", { id: tId });
    } catch (e: any) {
      toast.error("Failed to build report", { id: tId, description: e?.message });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-10">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !test) {
    return (
      <div className="p-6">
        <Link to="/admin/tests" className="text-xs font-semibold text-primary">← Back to tests</Link>
        <p className="mt-4 text-sm text-destructive">{error ?? "Test not found"}</p>
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-6 space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Link to={`/admin/tests/${test.slug}`} className="rounded-lg border border-border p-2 hover:bg-muted">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-foreground">{test.title} · Result Sheet</h1>
            <p className="text-xs text-muted-foreground">
              {examLabel} · {dateLabel} {timeLabel !== "—" && `· ${timeLabel}`} · M.M. {test.total_marks}
              {batchNames && ` · ${batchNames}`} · {attemptedStudents}/{totalStudents} attempted
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${released ? "bg-secondary/20 text-secondary" : "bg-amber-500/20 text-amber-700"}`}>
            {released ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
            {released ? "Released" : "Locked"}
          </span>
          {!released && (
            <button onClick={releaseNow} disabled={releasing} className="rounded-lg border border-primary/40 bg-primary/5 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/10 disabled:opacity-50 inline-flex items-center gap-1">
              {releasing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlock className="h-3.5 w-3.5" />}
              Release now
            </button>
          )}
          {released && (
            <button onClick={backRelease} disabled={releasing} className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-1.5 text-xs font-bold text-amber-700 hover:bg-amber-500/10 disabled:opacity-50 inline-flex items-center gap-1">
              {releasing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
              Back release
            </button>
          )}
          <button onClick={downloadXLSX} className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted inline-flex items-center gap-1">
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
          </button>
          <button
            onClick={forceSubmitPending}
            disabled={forceSubmitting || pendingCount === 0}
            title={pendingCount === 0 ? "No pending (in-progress) attempts" : `Force-submit ${pendingCount} pending attempt${pendingCount === 1 ? "" : "s"}`}
            className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-1.5 text-xs font-bold text-amber-700 hover:bg-amber-500/10 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1"
          >
            {forceSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Submit pending{pendingCount > 0 ? ` (${pendingCount})` : ""}
          </button>
          <button
            onClick={() => { setPartnerQuery(""); setSelectedPartners([]); setCombineOpen(true); }}
            title="Combine with one or more tests (e.g. Paper 1 + Paper 2 + Paper 3)"
            className="rounded-lg border border-primary/40 bg-primary/5 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/10 inline-flex items-center gap-1"
          >
            <GitMerge className="h-3.5 w-3.5" /> Combine with…
          </button>
          <button
            onClick={downloadMasterPDF}
            disabled={!released}
            title={released ? "Download branded master result PDF" : "Available after results are released"}
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Download className="h-3.5 w-3.5" /> Master Result PDF
          </button>
          <button
            onClick={() => setSmsConfirmOpen(true)}
            disabled={!released || sendingResultSms}
            title={released ? "Send result SMS to all students (present + absent)" : "Available after results are released"}
            className="rounded-lg border border-primary/40 bg-primary/5 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/10 inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {sendingResultSms ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageSquare className="h-3.5 w-3.5" />}
            Send Result SMS
          </button>
        </div>
      </div>

      {!released && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700">
          Results are locked for students until <span className="font-bold">{safeFmt(test.ends_at, "dd MMM yyyy HH:mm")}</span>. The master PDF unlocks at the same time (or when you click "Release now").
        </div>
      )}

      {Object.keys(exclusions).length > 0 && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/5 p-3">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-bold text-red-700 inline-flex items-center gap-1">
              <UserX className="h-3.5 w-3.5" /> Excluded from result ({Object.keys(exclusions).length})
            </p>
            <p className="text-[10px] text-red-700/70">These students do not count toward rank, topper or average.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(exclusions).map(([uid, e]) => (
              <div key={uid} className="inline-flex items-center gap-2 rounded-full border border-red-500/30 bg-white px-2.5 py-1 text-[11px]">
                <span className="font-semibold text-foreground">{e.full_name ?? "Student"}</span>
                {e.roll_number && <span className="text-muted-foreground">· {e.roll_number}</span>}
                {e.reason && <span className="text-muted-foreground italic">· {e.reason}</span>}
                <button
                  onClick={() => toggleExclusion(uid, false)}
                  disabled={togglingId === uid}
                  className="ml-1 inline-flex items-center gap-1 rounded-full bg-secondary/15 px-2 py-0.5 text-[10px] font-bold text-secondary hover:bg-secondary/25 disabled:opacity-50"
                >
                  {togglingId === uid ? <Loader2 className="h-3 w-3 animate-spin" /> : <UserCheck className="h-3 w-3" />}
                  Include back
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          No students mapped to this test yet. Assign batches (for CBT) or link a course with enrolled students.
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-muted/60 text-foreground">
                <th className="border border-border px-2 py-2 text-center">RANK</th>
                <th className="border border-border px-2 py-2 text-left">ROLL NO</th>
                <th className="border border-border px-2 py-2 text-left">NAME</th>
                <th className="border border-border px-2 py-2 text-left">BATCH</th>
                <th className="border border-border px-2 py-2 text-left">CENTRE</th>
                {subjects.map((s) => (
                  <th key={s} className="border border-border px-2 py-2 text-center">{s.toUpperCase().slice(0, 5)}</th>
                ))}
                <th className="border border-border px-2 py-2 text-center">TOTAL</th>
                <th className="border border-border px-2 py-2 text-center">%AGE</th>
                <th className="border border-border px-2 py-2 text-center">VIEW</th>
                <th className="border border-border px-2 py-2 text-center">EXCLUDE</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.user_id}
                  className={`${r.status === "absent" ? "text-muted-foreground" : "text-foreground hover:bg-muted/30"} cursor-pointer`}
                  onClick={() => openStudent(r)}
                >
                  <td className="border border-border px-2 py-1.5 text-center font-bold">{r.rank_label}</td>
                  <td className="border border-border px-2 py-1.5">{r.roll_number ?? "—"}</td>
                  <td className="border border-border px-2 py-1.5 font-medium">{r.full_name ?? "—"}</td>
                  <td className="border border-border px-2 py-1.5">{r.batch_code || r.batch_name || "—"}</td>
                  <td className="border border-border px-2 py-1.5">{centreByUser[r.user_id] ?? "—"}</td>
                  {subjects.map((s) => (
                    <td key={s} className="border border-border px-2 py-1.5 text-center">
                      {r.status === "present" ? num(r.subjects?.[s]) : ""}
                    </td>
                  ))}
                  <td className="border border-border px-2 py-1.5 text-center font-semibold">
                    {r.status === "present" ? num(r.total_score) : ""}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center">
                    {r.status === "present" ? num(r.percentage).toFixed(2) : ""}
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center">
                    <User2 className="h-3.5 w-3.5 inline text-primary" />
                  </td>
                  <td className="border border-border px-2 py-1.5 text-center" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => toggleExclusion(r.user_id, true, r.full_name)}
                      disabled={togglingId === r.user_id}
                      className="inline-flex items-center gap-1 rounded-md border border-red-500/30 bg-red-500/5 px-2 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-500/10 disabled:opacity-50"
                    >
                      {togglingId === r.user_id ? <Loader2 className="h-3 w-3 animate-spin" /> : <UserX className="h-3 w-3" />}
                      Exclude
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-muted/40 font-bold text-foreground">
              {(["max", "min", "avg"] as const).map((k) => (
                <tr key={k}>
                  <td className="border border-border px-2 py-1.5"></td>
                  <td className="border border-border px-2 py-1.5 uppercase">{k}</td>
                  <td className="border border-border px-2 py-1.5"></td>
                  <td className="border border-border px-2 py-1.5"></td>
                  <td className="border border-border px-2 py-1.5"></td>
                  {subjects.map((s) => (
                    <td key={s} className="border border-border px-2 py-1.5 text-center">
                      {stats.perSubject[s]?.[k] ?? 0}
                    </td>
                  ))}
                  <td className="border border-border px-2 py-1.5 text-center">{stats.total[k]}</td>
                  <td className="border border-border px-2 py-1.5"></td>
                  <td className="border border-border px-2 py-1.5"></td>
                  <td className="border border-border px-2 py-1.5"></td>
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
      )}

      {/* Student detail drawer */}
      {activeStudent && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
          <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-auto rounded-t-2xl sm:rounded-2xl bg-card border border-border shadow-2xl">
            <div className="flex items-center justify-between p-4 border-b border-border sticky top-0 bg-card">
              <div>
                <h3 className="text-base font-bold text-foreground">{activeStudent.full_name ?? "Student"}</h3>
                <p className="text-xs text-muted-foreground">
                  Roll {activeStudent.roll_number ?? "—"} · {activeStudent.batch_code || activeStudent.batch_name || "—"} · {centreByUser[activeStudent.user_id] ?? "—"} · Rank {activeStudent.rank_label}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => downloadStudentPDF(activeStudent)} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 inline-flex items-center gap-1">
                  <Download className="h-3.5 w-3.5" /> PDF
                </button>
                <button onClick={() => setActiveStudent(null)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="p-4 space-y-4">
              {activeStudent.status === "absent" ? (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-center text-sm text-amber-700">
                  This student was absent for the test.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {subjects.map((s) => (
                      <div key={s} className="rounded-lg border border-border bg-muted/30 p-3">
                        <p className="text-[10px] uppercase text-muted-foreground">{s}</p>
                        <p className="text-lg font-bold text-foreground">{num(activeStudent.subjects?.[s])}</p>
                      </div>
                    ))}
                    <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
                      <p className="text-[10px] uppercase text-primary">Total</p>
                      <p className="text-lg font-bold text-primary">{num(activeStudent.total_score)} / {test.total_marks}</p>
                    </div>
                    <div className="rounded-lg border border-secondary/30 bg-secondary/5 p-3">
                      <p className="text-[10px] uppercase text-secondary">Percentage</p>
                      <p className="text-lg font-bold text-secondary">{num(activeStudent.percentage).toFixed(2)}%</p>
                    </div>
                  </div>

                  {loadingDetail && (
                    <div className="flex items-center justify-center py-6">
                      <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    </div>
                  )}

                  {studentDetail?.attempt && (
                    <div className="rounded-lg border border-border bg-card p-3 text-xs space-y-1">
                      <p><span className="font-bold">Correct:</span> {studentDetail.attempt.correct_answers ?? 0}/{studentDetail.attempt.total_questions ?? 0}</p>
                      <p><span className="font-bold">Time spent:</span> {studentDetail.attempt.time_spent_seconds ? `${Math.round(studentDetail.attempt.time_spent_seconds / 60)} min` : "—"}</p>
                      <p><span className="font-bold">Submitted:</span> {safeFmt(studentDetail.attempt.submitted_at, "dd MMM yyyy HH:mm")}</p>
                      <p><span className="font-bold">Status:</span> {studentDetail.attempt.status}</p>
                    </div>
                  )}

                  {studentDetail?.questions && studentDetail.questions.length > 0 && studentDetail.attempt && (
                    <div className="rounded-lg border border-border overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/60">
                          <tr>
                            <th className="px-2 py-1.5 text-left">Q#</th>
                            <th className="px-2 py-1.5 text-left">Subject</th>
                            <th className="px-2 py-1.5 text-center">Status</th>
                            <th className="px-2 py-1.5 text-center">Marks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {studentDetail.questions.map((q: any, idx: number) => {
                            const perQ: any[] = (studentDetail.attempt?.metadata?.questions as any[]) ?? [];
                            const rec = perQ.find((x) => x?.question_id === q.id);
                            const attempted = rec ? !!rec.attempted : false;
                            const isCorrect = rec ? !!rec.is_correct : false;
                            const label = !attempted ? "Not attempted" : isCorrect ? "Correct" : "Wrong";
                            const cls = !attempted
                              ? "text-gray-500"
                              : isCorrect
                                ? "text-green-700"
                                : "text-red-600";
                            const m = rec ? Number(rec.marks ?? 0) : 0;
                            const marksCls = m > 0 ? "text-green-700" : m < 0 ? "text-red-600" : "text-gray-500";
                            return (
                              <tr key={q.id} className="border-t border-border">
                                <td className="px-2 py-1.5">{idx + 1}</td>
                                <td className="px-2 py-1.5">{q.subject ?? "—"}</td>
                                <td className={`px-2 py-1.5 text-center font-semibold ${cls}`}>{label}</td>
                                <td className={`px-2 py-1.5 text-center font-semibold ${marksCls}`}>{m > 0 ? `+${m}` : m}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Combine-with picker */}
      {combineOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-card border border-border shadow-2xl">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <div>
                <h3 className="text-base font-bold text-foreground">Combine with other tests</h3>
                <p className="text-xs text-muted-foreground">Tick one or more papers (up to {maxPartners}) to see a merged ranked sheet. Order of ticking = P2, P3, …</p>
              </div>
              <button onClick={() => setCombineOpen(false)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="relative">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <input
                  autoFocus
                  placeholder="Search by test title…"
                  value={partnerQuery}
                  onChange={(e) => setPartnerQuery(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background pl-7 pr-2 py-1.5 text-sm"
                />
              </div>
              <div className="rounded-lg border border-border bg-muted/30 p-2 flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground" title={test?.title}>
                  P1 · {test?.title}
                </span>
                {selectedPartners.map((p, i) => (
                  <span key={p.id} className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-2 py-0.5 text-[11px] font-semibold text-primary">
                    P{i + 2} · {p.title}
                    <button onClick={() => togglePartner(p)} aria-label={`Remove ${p.title}`} className="hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                {selectedPartners.length === 0 && (
                  <span className="text-[11px] text-muted-foreground">Nothing ticked yet.</span>
                )}
              </div>
              <div className="max-h-72 overflow-auto rounded-lg border border-border divide-y divide-border">
                {partnerLoading ? (
                  <div className="p-6 text-center"><Loader2 className="h-5 w-5 animate-spin inline text-primary" /></div>
                ) : partnerCandidates.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground">No tests found.</div>
                ) : (
                  partnerCandidates.map((p) => {
                    const checked = selectedPartners.some((c) => c.id === p.id);
                    const disabled = !checked && selectedPartners.length >= maxPartners;
                    return (
                      <label
                        key={p.id}
                        className={`w-full px-3 py-2 flex items-center gap-3 ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover:bg-muted/50"} ${checked ? "bg-primary/5" : ""}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => togglePartner(p)}
                          className="h-4 w-4 accent-primary"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold text-foreground truncate">{p.title}</div>
                          <div className="text-[11px] text-muted-foreground">{safeFmt(p.starts_at, "dd MMM yyyy")} · {examPatternLabel(p.exam_pattern)}</div>
                        </div>
                        {checked && <span className="text-[10px] font-bold text-primary">P{selectedPartners.findIndex((c) => c.id === p.id) + 2}</span>}
                      </label>
                    );
                  })
                )}
              </div>
              {selectedPartners.length >= maxPartners && (
                <p className="text-[11px] text-amber-700">Maximum of {MAX_COMBINED_TESTS} papers reached.</p>
              )}
              {test && new Set([test.exam_pattern, ...selectedPartners.map((p) => p.exam_pattern)]).size > 1 && (
                <p className="text-[11px] text-amber-700">
                  Selected papers use different exam patterns. Combined ranks will use P1's pattern for subject tie-breaks.
                </p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button onClick={() => setCombineOpen(false)} className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted">
                  Cancel
                </button>
                <button
                  onClick={openCombined}
                  disabled={selectedPartners.length === 0}
                  className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5"
                >
                  <GitMerge className="h-3.5 w-3.5" />
                  Combine {selectedPartners.length + 1} tests
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {smsConfirmOpen && test && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="w-full max-w-md rounded-2xl bg-card border border-border shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between p-4 border-b border-border">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-primary/10 p-2 text-primary">
                  <MessageSquare className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">Send Result SMS</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Each student — and their registered parent contact, if on file — will receive
                    the score & rank (or "Absent") for this test.
                  </p>
                </div>
              </div>
              <button
                onClick={() => !sendingResultSms && setSmsConfirmOpen(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40"
                disabled={sendingResultSms}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1.5">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Test</div>
                <div className="text-sm font-bold text-foreground">{test.title}</div>
                <div className="text-[11px] text-muted-foreground">
                  {safeFmt(test.starts_at ?? test.ends_at, "dd MMM yyyy")} · M.M. {test.total_marks}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-border bg-card p-2.5 text-center">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Total</div>
                  <div className="text-lg font-bold text-foreground">{rows.length}</div>
                </div>
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5 text-center">
                  <div className="text-[10px] uppercase tracking-wide text-emerald-700 font-semibold">Present</div>
                  <div className="text-lg font-bold text-emerald-700">
                    {rows.filter((r) => r.status === "present").length}
                  </div>
                </div>
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 text-center">
                  <div className="text-[10px] uppercase tracking-wide text-amber-700 font-semibold">Absent</div>
                  <div className="text-lg font-bold text-amber-700">
                    {rows.filter((r) => r.status === "absent").length}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-[11px] text-amber-800">
                SMS will be delivered via PRPSMS DLT route to both the student and parent number
                (if registered). Contacts without a mobile number on file will be skipped.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 p-4 border-t border-border bg-muted/20 rounded-b-2xl">
              <button
                onClick={() => setSmsConfirmOpen(false)}
                disabled={sendingResultSms}
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={sendResultSms}
                disabled={sendingResultSms}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {sendingResultSms ? (
                  <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Sending…</>
                ) : (
                  <><Send className="h-3.5 w-3.5" /> Send Now</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminTestResultPage;
