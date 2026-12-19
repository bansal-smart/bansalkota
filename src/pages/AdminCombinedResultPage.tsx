import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Download, FileSpreadsheet, Loader2, MessageSquare, User2, X } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  buildCombinedStudents,
  buildSheetData,
  cellSubject,
  cellTotal,
  collectSubjects,
  combinedRankText,
  computeStats,
  exportBaseName,
  hasAnyAttempt,
  MIN_COMBINED_TESTS,
  num,
  paperLabel,
  paperRankText,
  parseCombinedSlugs,
  subjectTotal,
  type CombinedSheetRow,
} from "@/lib/combinedSheet";
// Pure counters shared with the edge function (single source of truth).
import { addTotals, buildSmsTestName, emptyTotals, SMS_TEST_NAME_MAX, type ChunkTotals } from "../../supabase/functions/_shared/combinedSms";

type SmsState = "idle" | "running" | "paused" | "done";
const SMS_CHUNK = 40; // students (plus parents) per request — ~1 min, well under the 150 s edge timeout
const SMS_MAX_RETRIES = 2;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// supabase-js hides the real reason behind "Edge Function returned a non-2xx
// status code"; the actual message is in the response body.
const readFnError = async (e: any): Promise<{ message: string; status: number | null }> => {
  const status: number | null = typeof e?.context?.status === "number" ? e.context.status : null;
  try {
    const body = await e?.context?.json?.();
    if (body?.error) return { message: String(body.error), status };
  } catch { /* body was not JSON (e.g. a gateway 504 page) */ }
  if (status === 504 || status === 546) return { message: "The server timed out on this batch", status };
  return { message: e?.message ?? "Unknown error", status };
};

type TestRow = {
  id: string;
  title: string;
  slug: string;
  exam_pattern: string;
  subjects: string[] | null;
  total_marks: number;
  starts_at: string | null;
  ends_at: string | null;
  results_released_at: string | null;
  auto_release: boolean | null;
};

const TEST_COLS = "id, title, slug, exam_pattern, subjects, total_marks, starts_at, ends_at, results_released_at, auto_release";
const PAGE_SIZE = 1000; // PostgREST default max rows per request
const MAX_PAGES = 50;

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

const isReleased = (t: TestRow) => {
  if (!t.ends_at) return true;
  if (t.results_released_at && new Date(t.results_released_at) <= new Date()) return true;
  if (t.auto_release && new Date(t.ends_at) <= new Date()) return true;
  return false;
};

// The RPC returns one row per student but PostgREST still caps a response at
// 1000 rows, so page through it. Ordering is deterministic server-side.
const fetchCombinedRows = async (testIds: string[]): Promise<CombinedSheetRow[]> => {
  const out: CombinedSheetRow[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const { data, error } = await (supabase.rpc as any)("admin_combined_result_sheet", { _test_ids: testIds })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as CombinedSheetRow[];
    out.push(...batch);
    if (batch.length < PAGE_SIZE) return out;
  }
  throw new Error("Too many students to load in one combined sheet.");
};

const AdminCombinedResultPage = () => {
  const { slug } = useParams<{ slug: string }>();
  const [params] = useSearchParams();
  const withKey = params.getAll("with").join("|");
  const { slugs, truncated } = useMemo(
    () => parseCombinedSlugs(slug, params.getAll("with")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slug, withKey],
  );
  const slugKey = slugs.join(",");

  const [tests, setTests] = useState<TestRow[]>([]);
  const [rawRows, setRawRows] = useState<CombinedSheetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detailOverride, setDetailOverride] = useState<boolean | null>(null);
  const [smsConfirmOpen, setSmsConfirmOpen] = useState(false);
  const [smsState, setSmsState] = useState<SmsState>("idle");
  const [smsProgress, setSmsProgress] = useState({ processed: 0, total: 0 });
  const [smsTotals, setSmsTotals] = useState<ChunkTotals>(emptyTotals());
  const [smsMessage, setSmsMessage] = useState<string | null>(null);
  // Optional override for the name printed in the SMS (default: first paper's title).
  const [smsName, setSmsName] = useState("");
  const smsStopRef = useRef(false);
  const smsResumeRef = useRef<{ offset: number; totals: ChunkTotals } | null>(null);
  const sendingResultSms = smsState === "running";
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    const reqId = ++reqRef.current;
    const stale = () => reqId !== reqRef.current;
    setLoading(true);
    setError(null);
    try {
      if (slugs.length < MIN_COMBINED_TESTS) {
        throw new Error("Pick at least two different tests to combine.");
      }
      const { data, error: tErr } = await supabase.from("tests").select(TEST_COLS).in("slug", slugs);
      if (stale()) return;
      if (tErr) throw new Error(tErr.message);
      const bySlug = new Map((data ?? []).map((t: any) => [t.slug, t as TestRow]));
      const missing = slugs.filter((s) => !bySlug.has(s));
      if (missing.length) throw new Error(`Test not found: ${missing.join(", ")}`);
      const ordered = slugs.map((s) => bySlug.get(s)!);

      const rows = await fetchCombinedRows(ordered.map((t) => t.id));
      if (stale()) return;
      setTests(ordered);
      setRawRows(rows);
    } catch (e) {
      if (stale()) return;
      setTests([]);
      setRawRows([]);
      setError((e as Error).message || "Unable to load combined result");
    } finally {
      if (!stale()) setLoading(false);
    }
  }, [slugKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const n = tests.length;
  const students = useMemo(() => buildCombinedStudents(rawRows, tests.map((t) => t.id)), [rawRows, tests]);
  const subjects = useMemo(() => collectSubjects(tests.map((t) => t.subjects), students), [tests, students]);
  const stats = useMemo(() => computeStats(students, subjects, n), [students, subjects, n]);

  // Detailed (per-subject-per-paper) is readable up to 3 papers; beyond that the
  // table gets very wide, so default to compact. The toggle overrides either way.
  const detail = detailOverride ?? n <= 3;
  const totalMarks = tests.reduce((a, t) => a + num(t.total_marks), 0);
  const mmText = tests.map((t, i) => `${paperLabel(i)} ${num(t.total_marks)}`).join(" + ") + ` = ${totalMarks}`;
  const testLabel = (t: TestRow) => `${safeFmt(t.starts_at ?? t.ends_at, "dd/MM/yy")} · ${t.title}`;

  const unreleased = tests.filter((t) => !isReleased(t));
  const released = n > 0 && unreleased.length === 0;
  const patterns = Array.from(new Set(tests.map((t) => t.exam_pattern).filter(Boolean)));

  // The whole send is far too long for one request (~1,500 messages), so it runs
  // in chunks. Safe to stop, retry or restart: the server skips any number that
  // already got the identical text in the last 24 h, so nobody is texted twice.
  const sendCombinedResultSms = async (resumeFrom?: { offset: number; totals: ChunkTotals }) => {
    if (n < MIN_COMBINED_TESTS || smsState === "running") return;
    smsStopRef.current = false;
    setSmsState("running");
    setSmsMessage(null);
    let offset = resumeFrom?.offset ?? 0;
    let totals = resumeFrom?.totals ?? emptyTotals();
    setSmsTotals(totals);
    setSmsProgress((p) => ({ processed: offset, total: resumeFrom ? p.total : 0 }));

    const fail = (message: string) => {
      setSmsMessage(message);
      setSmsState("paused");
      toast.error(`Combined result SMS paused: ${message}`);
    };

    while (true) {
      let data: any = null;
      for (let attempt = 0; ; attempt++) {
        const { data: d, error: sErr } = await supabase.functions.invoke("prpsms-send-combined-result-sms", {
          body: { test_id: tests[0].id, partner_test_ids: tests.slice(1).map((t) => t.id), offset, limit: SMS_CHUNK, sms_test_name: smsName.trim() || undefined },
        });
        if (!sErr && !d?.error) { data = d; break; }
        const { message, status } = sErr ? await readFnError(sErr) : { message: String(d.error), status: null };
        // 4xx (except timeout / rate limit) is a real refusal — retrying cannot help.
        const retryable = status === null || status >= 500 || status === 408 || status === 429;
        if (!retryable || attempt >= SMS_MAX_RETRIES) { smsResumeRef.current = { offset, totals }; return fail(message); }
        await sleep(2000 * (attempt + 1));
      }

      totals = addTotals(totals, data);
      offset = Number(data.next_offset ?? offset);
      setSmsTotals(totals);
      setSmsProgress({ processed: Math.min(offset, data.total ?? offset), total: data.total ?? 0 });
      smsResumeRef.current = { offset, totals };

      if (data.done) break;
      if (!(data.processed > 0)) { return fail("No progress was made on the last batch"); }
      if (smsStopRef.current) {
        setSmsMessage("Stopped. Resume continues where it left off.");
        setSmsState("paused");
        return;
      }
    }

    setSmsState("done");
    const t = totals;
    const bits = [`${t.sent} sent`, t.failed ? `${t.failed} failed` : null, t.skipped ? `${t.skipped} skipped (no valid number)` : null, t.already_sent ? `${t.already_sent} already sent` : null]
      .filter(Boolean).join(", ");
    const parentPart = t.parent_sent || t.parent_failed ? ` · Parents: ${t.parent_sent} sent, ${t.parent_failed} failed` : "";
    (t.failed || t.parent_failed ? toast.warning : toast.success)(`Combined result SMS: ${bits}${parentPart}`);
  };
  const closeSmsDialog = () => {
    if (smsState === "running") return;
    setSmsConfirmOpen(false);
    if (smsState === "done") { setSmsState("idle"); smsResumeRef.current = null; }
  };

  // Don't let a refresh silently abandon a send in progress.
  useEffect(() => {
    if (smsState !== "running") return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [smsState]);

  // ===== Export helpers =====
  const downloadXLSX = async () => {
    if (n < MIN_COMBINED_TESTS) return;
    try {
      const XLSX = await import("xlsx");
      // Excel scrolls, so it always carries the full per-paper detail.
      const { header, body, footer } = buildSheetData(students, subjects, n, stats, true);
      const wsData: any[][] = [
        ["BANSAL CLASSES PVT. LTD. — COMBINED RESULT"],
        ...tests.map((t, i) => [`${paperLabel(i)}: ${t.title}  (M.M. ${num(t.total_marks)})`]),
        [`M.M.: ${mmText}`],
        [],
        header,
        ...body,
        [],
        ...footer,
      ];
      const ws = XLSX.utils.aoa_to_sheet(wsData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Combined Result");
      XLSX.writeFile(wb, `${exportBaseName("COMBINED", tests.map((t) => t.title))}.xlsx`);
    } catch (e) {
      console.error(e);
      toast.error("Could not generate the Excel file");
    }
  };

  const downloadMasterPDF = async () => {
    if (n < MIN_COMBINED_TESTS) return;
    try {
      const { default: JsPdf } = await import("jspdf");
      const { default: autoTable } = await import("jspdf-autotable");
      const { header, body, footer } = buildSheetData(students, subjects, n, stats, detail);
      const doc = new JsPdf({ orientation: "landscape", unit: "pt", format: "a3" });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      const legendAll = doc.splitTextToSize(
        tests.map((t, i) => `${paperLabel(i)}: ${t.title}`).join("   ·   "),
        pageW - 60,
      ) as string[];
      const legend = legendAll.length > 4 ? [...legendAll.slice(0, 3), `${legendAll[3].slice(0, 120)} …`] : legendAll;
      const mmY = 48 + legend.length * 12;
      const topMargin = mmY + 16;

      const drawHeader = () => {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(13);
        doc.setTextColor(30, 41, 59);
        doc.text("BANSAL CLASSES PVT. LTD. — COMBINED RESULT", pageW / 2, 30, { align: "center" });
        doc.setFontSize(10);
        doc.setTextColor(249, 115, 22);
        legend.forEach((l, i) => doc.text(l, pageW / 2, 48 + i * 12, { align: "center" }));
        doc.setTextColor(60);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.text(`M.M.: ${mmText}    ·    Students: ${students.length}`, pageW / 2, mmY, { align: "center" });
      };

      // Very wide sheets are split across page-wide strips with roll/name repeated.
      const wide = header.length > 28;
      autoTable(doc, {
        startY: topMargin,
        margin: { top: topMargin, left: 20, right: 20, bottom: 28 },
        head: [header],
        body,
        foot: footer,
        theme: "grid",
        styles: { fontSize: wide ? 6 : 7, cellPadding: 2.5, halign: "center", textColor: 20 },
        headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: "bold", fontSize: wide ? 6 : 7 },
        footStyles: { fillColor: [248, 250, 252], textColor: 20, fontStyle: "bold" },
        alternateRowStyles: { fillColor: [253, 250, 245] },
        ...(wide ? { horizontalPageBreak: true, horizontalPageBreakRepeat: [n + 1, n + 2] } : {}),
        didDrawPage: () => drawHeader(),
      });

      // Page numbers need the final page count, so stamp them after layout.
      const pageCount = doc.getNumberOfPages();
      for (let p = 1; p <= pageCount; p++) {
        doc.setPage(p);
        doc.setFontSize(8);
        doc.setTextColor(120);
        doc.text(`Generated ${format(new Date(), "dd MMM yyyy HH:mm")} · Page ${p}/${pageCount}`, pageW / 2, pageH - 14, { align: "center" });
      }
      doc.save(`${exportBaseName("COMBINED_RESULT", tests.map((t) => t.title))}.pdf`);
    } catch (e) {
      console.error(e);
      toast.error("Could not generate the PDF");
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }
  if (error || n < MIN_COMBINED_TESTS) {
    return (
      <div className="p-6">
        <Link to={`/admin/tests/${slug}/result`} className="text-xs font-semibold text-primary">← Back to result</Link>
        <p className="mt-4 text-sm text-destructive">{error ?? "Unable to load combined result"}</p>
        <button onClick={load} className="mt-3 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted">
          Retry
        </button>
      </div>
    );
  }

  const cellCls = "border border-border px-2 py-1.5 text-center";
  const absentClass = (s: string) => (s === "Absent" ? "text-muted-foreground italic" : "");
  const subjSpan = detail ? n + 1 : 1;

  return (
    <div className="p-4 lg:p-6 space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Link to={`/admin/tests/${tests[0].slug}/result`} className="rounded-lg border border-border p-2 hover:bg-muted">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-foreground">
              Combined Result <span className="text-sm font-semibold text-muted-foreground">({n} papers)</span>
            </h1>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
              {tests.map((t, i) => (
                <span key={t.id}><span className="font-semibold">{paperLabel(i)}:</span> {testLabel(t)}</span>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">M.M. {mmText}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-lg border border-border overflow-hidden text-xs font-semibold" role="group" aria-label="Column detail">
            <button
              onClick={() => setDetailOverride(true)}
              className={`px-3 py-1.5 ${detail ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              title="Show every paper's marks per subject"
            >Detailed</button>
            <button
              onClick={() => setDetailOverride(false)}
              className={`px-3 py-1.5 ${!detail ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              title="Show only subject totals — fits many papers on screen"
            >Compact</button>
          </div>
          <button
            onClick={() => setSmsConfirmOpen(true)}
            disabled={!released || sendingResultSms || students.length === 0}
            title={released
              ? "Send combined result SMS to all students (present + absent)"
              : `Available after every paper's result is released (pending: ${unreleased.map((t) => t.title).join(", ")})`}
            className="rounded-lg border border-primary/40 bg-primary/5 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/10 inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {sendingResultSms ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageSquare className="h-3.5 w-3.5" />}
            Send Result SMS
          </button>
          <button onClick={downloadXLSX} className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted inline-flex items-center gap-1">
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
          </button>
          <button onClick={downloadMasterPDF} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 inline-flex items-center gap-1">
            <Download className="h-3.5 w-3.5" /> Combined PDF
          </button>
        </div>
      </div>

      {(truncated || patterns.length > 1 || (!released && unreleased.length > 0)) && (
        <div className="space-y-2">
          {truncated && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5 text-[11px] text-amber-800 flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              Only the first {n} papers are combined — the maximum is 10.
            </div>
          )}
          {patterns.length > 1 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5 text-[11px] text-amber-800 flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              These papers use different exam patterns ({patterns.join(", ")}). Combined ranks use P1's pattern ({tests[0].exam_pattern}) for subject tie-breaks.
            </div>
          )}
          {unreleased.length > 0 && (
            <div className="rounded-lg border border-border bg-muted/30 p-2.5 text-[11px] text-muted-foreground flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              Results not released yet for: {unreleased.map((t) => t.title).join(", ")}. The SMS is disabled until every paper is released.
            </div>
          )}
        </div>
      )}

      {students.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          No students found for any of the selected papers.
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="bg-muted/60 text-foreground">
                {tests.map((_, i) => (
                  <th key={`rk-${i}`} rowSpan={2} className="border border-border px-2 py-2 text-center">RANK {paperLabel(i)}</th>
                ))}
                <th rowSpan={2} className="border border-border px-2 py-2 text-center bg-primary/10">RANK COMB.</th>
                <th rowSpan={2} className="border border-border px-2 py-2 text-left">ROLL NO</th>
                <th rowSpan={2} className="border border-border px-2 py-2 text-left">NAME</th>
                <th rowSpan={2} className="border border-border px-2 py-2 text-left">BATCH</th>
                {subjects.map((s) => (
                  <th key={s} colSpan={subjSpan} className="border border-border px-2 py-1.5 text-center bg-muted/80">{s.toUpperCase().slice(0, 5)}</th>
                ))}
                <th colSpan={n + 1} className="border border-border px-2 py-1.5 text-center bg-primary/10">TOTAL</th>
                <th rowSpan={2} className="border border-border px-2 py-2 text-center bg-primary/10">%AGE</th>
                <th rowSpan={2} className="border border-border px-2 py-2 text-center">VIEW</th>
              </tr>
              <tr className="bg-muted/40 text-foreground">
                {subjects.map((s) => (
                  <Fragment key={s}>
                    {detail && tests.map((_, i) => (
                      <th key={i} className="border border-border px-1 py-1 text-center font-normal">{paperLabel(i)}</th>
                    ))}
                    <th className="border border-border px-1 py-1 text-center">TOT</th>
                  </Fragment>
                ))}
                {tests.map((_, i) => (
                  <th key={i} className="border border-border px-1 py-1 text-center font-normal">{paperLabel(i)}</th>
                ))}
                <th className="border border-border px-1 py-1 text-center bg-primary/10">GRAND</th>
              </tr>
            </thead>
            <tbody>
              {students.map((m) => (
                <tr key={m.key} className="text-foreground hover:bg-muted/30">
                  {tests.map((_, i) => (
                    <td key={i} className={`${cellCls} font-semibold`}>{paperRankText(m, i)}</td>
                  ))}
                  <td className={`${cellCls} font-bold bg-primary/5`}>{combinedRankText(m)}</td>
                  <td className="border border-border px-2 py-1.5">{m.roll_number ?? "—"}</td>
                  <td className="border border-border px-2 py-1.5 font-medium">{m.full_name ?? "—"}</td>
                  <td className="border border-border px-2 py-1.5">{m.batch_label || "—"}</td>
                  {subjects.map((s) => {
                    const t = subjectTotal(m, s);
                    return (
                      <Fragment key={`${m.key}-${s}`}>
                        {detail && tests.map((_, i) => {
                          const v = cellSubject(m, i, s);
                          return <td key={i} className={`${cellCls} ${absentClass(v)}`}>{v}</td>;
                        })}
                        <td className={`${cellCls} font-semibold`}>{t === null ? "—" : t}</td>
                      </Fragment>
                    );
                  })}
                  {tests.map((_, i) => {
                    const v = cellTotal(m, i);
                    return <td key={i} className={`${cellCls} ${absentClass(v)}`}>{v}</td>;
                  })}
                  <td className={`${cellCls} font-bold bg-primary/5`}>{m.maxMarks > 0 ? m.grandTotal : "—"}</td>
                  <td className={`${cellCls} bg-primary/5`}>{m.pct !== null ? m.pct.toFixed(2) : "—"}</td>
                  <td className={cellCls}>
                    <div className="inline-flex items-center gap-1.5">
                      {tests.map((t, i) => m.cells[i]?.status === "present" && (
                        <Link key={t.id} to={`/admin/tests/${t.slug}/result`} title={`${paperLabel(i)} result`} className="text-primary inline-flex items-center">
                          <User2 className="h-3.5 w-3.5" /><span className="text-[9px] font-bold">{i + 1}</span>
                        </Link>
                      ))}
                      {!hasAnyAttempt(m) && <span className="text-muted-foreground">—</span>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-muted/40 font-bold text-foreground">
              {(["max", "min", "avg"] as const).map((k) => (
                <tr key={k}>
                  {tests.map((_, i) => <td key={i} className="border border-border px-2 py-1.5"></td>)}
                  <td className="border border-border px-2 py-1.5 uppercase">{k}</td>
                  <td className="border border-border px-2 py-1.5"></td>
                  <td className="border border-border px-2 py-1.5"></td>
                  <td className="border border-border px-2 py-1.5"></td>
                  {subjects.map((s) => (
                    <Fragment key={`${k}-${s}`}>
                      {detail && tests.map((_, i) => (
                        <td key={i} className={cellCls}>{stats.perSubject[s].tests[i][k]}</td>
                      ))}
                      <td className={cellCls}>{stats.perSubject[s].tot[k]}</td>
                    </Fragment>
                  ))}
                  {tests.map((_, i) => <td key={i} className={cellCls}>{stats.tests[i][k]}</td>)}
                  <td className={`${cellCls} bg-primary/5`}>{stats.grand[k]}</td>
                  <td className="border border-border px-2 py-1.5"></td>
                  <td className="border border-border px-2 py-1.5"></td>
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
      )}

      {smsConfirmOpen && (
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
                  <h3 className="text-base font-bold text-foreground">Send Combined Result SMS</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Each student — and their registered parent contact, if on file — will receive
                    the combined {tests.map((_, i) => paperLabel(i)).join("+")} subject-wise score & rank (or "Absent") for these papers.
                  </p>
                </div>
              </div>
              <button
                onClick={closeSmsDialog}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40"
                disabled={sendingResultSms}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1.5">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Papers</div>
                <div className="max-h-40 overflow-auto space-y-1">
                  {tests.map((t, i) => (
                    <div key={t.id} className="text-sm font-bold text-foreground">{paperLabel(i)} · {t.title}</div>
                  ))}
                </div>
                <div className="text-[11px] text-muted-foreground">M.M. {mmText}</div>
              </div>

              <div className="space-y-1">
                <label htmlFor="sms-test-name" className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">
                  Name shown in the SMS
                </label>
                <input
                  id="sms-test-name"
                  value={smsName}
                  onChange={(e) => setSmsName(e.target.value)}
                  maxLength={SMS_TEST_NAME_MAX}
                  disabled={smsState === "running"}
                  placeholder={buildSmsTestName(tests.map((t) => t.title))}
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm disabled:opacity-60"
                />
                <p className="text-[11px] text-muted-foreground">
                  SMS will say: <b className="text-foreground">“Result of Test {buildSmsTestName(tests.map((t) => t.title), smsName)}”</b>
                  {" "}— only one short name is used, however many papers are combined (max {SMS_TEST_NAME_MAX} characters).
                  Leave blank to use the first paper's title.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <div className="rounded-lg border border-border bg-card p-2.5 text-center">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">Students</div>
                  <div className="text-lg font-bold text-foreground">{students.length}</div>
                </div>
              </div>

              <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-[11px] text-amber-800">
                SMS will be delivered via PRPSMS DLT route to both the student and parent number
                (if registered). Contacts without a valid mobile number are skipped and listed below.
                Large rosters send in batches — keep this page open until it finishes. If it is
                interrupted you can resume or restart: numbers already texted are never texted twice.
              </div>

              {smsState !== "idle" && (
                <div className="rounded-lg border border-border bg-card p-3 space-y-2" aria-live="polite">
                  <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                    <span>
                      {smsState === "running" && "Sending…"}
                      {smsState === "paused" && "Paused"}
                      {smsState === "done" && "Finished"}
                    </span>
                    <span>{smsProgress.processed} / {smsProgress.total || students.length} students</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full transition-all ${smsState === "paused" ? "bg-amber-500" : "bg-primary"}`}
                      style={{ width: `${Math.min(100, Math.round((smsProgress.processed / Math.max(1, smsProgress.total || students.length)) * 100))}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                    <span>Students sent: <b className="text-foreground">{smsTotals.sent}</b></span>
                    <span>Parents sent: <b className="text-foreground">{smsTotals.parent_sent}</b></span>
                    <span>Failed: <b className={smsTotals.failed + smsTotals.parent_failed ? "text-destructive" : "text-foreground"}>{smsTotals.failed + smsTotals.parent_failed}</b></span>
                    <span>Already sent (skipped): <b className="text-foreground">{smsTotals.already_sent}</b></span>
                    <span className="col-span-2">
                      No valid number: <b className="text-foreground">{smsTotals.skipped}</b>
                      {smsTotals.skipped > 0 && (
                        <> (no profile {smsTotals.skipped_reasons.no_profile} · no phone {smsTotals.skipped_reasons.no_phone} · invalid {smsTotals.skipped_reasons.invalid_phone})</>
                      )}
                    </span>
                  </div>
                  {smsMessage && <p className="text-[11px] font-semibold text-amber-700">{smsMessage}</p>}
                  {smsTotals.errors.length > 0 && (
                    <p className="text-[11px] text-destructive break-words">Provider said: {smsTotals.errors.join(" · ")}</p>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 p-4 border-t border-border bg-muted/20 rounded-b-2xl">
              {smsState === "running" ? (
                <button
                  onClick={() => { smsStopRef.current = true; setSmsMessage("Stopping after the current batch…"); }}
                  className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Stop after this batch
                </button>
              ) : (
                <button
                  onClick={closeSmsDialog}
                  className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  {smsState === "done" ? "Close" : "Cancel"}
                </button>
              )}
              {smsState === "paused" && smsResumeRef.current && (
                <button
                  onClick={() => sendCombinedResultSms(smsResumeRef.current ?? undefined)}
                  className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 inline-flex items-center gap-1.5"
                >
                  Resume from {smsResumeRef.current.offset}
                </button>
              )}
              {(smsState === "idle" || smsState === "paused") && (
                <button
                  onClick={() => sendCombinedResultSms()}
                  className="rounded-lg bg-primary/90 px-3 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90 inline-flex items-center gap-1.5"
                >
                  {smsState === "paused" ? "Restart from beginning" : `Send to ${students.length} student${students.length === 1 ? "" : "s"}`}
                </button>
              )}
              {smsState === "running" && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Sending…
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminCombinedResultPage;
