// Sends the "Result" DLT template with a combined-paper breakdown (all selected
// papers summed per subject) to every student on any paper's roster. Mirrors
// prpsms-send-result-sms. The roster merge, totals and combined rank all come
// from the admin_combined_result_sheet RPC — the exact data the combined result
// page shows — so the SMS list can never drift from the screen.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { prpsmsSend, renderTemplate, toDestNumber } from "../_shared/prpsms.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MIN_TESTS = 2;
const MAX_TESTS = 10;
const PAGE_SIZE = 1000; // PostgREST default max rows per request
const MAX_PAGES = 50;
const PROFILE_CHUNK = 150; // keeps the .in() filter well inside URL limits
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A "Result" template variable is a short DLT slot; keep the joined title sane.
const TEST_NAME_MAX = 60;

type PerTest = {
  status?: string;
  total_score?: number | string | null;
  subjects?: Record<string, number | string> | null;
};
type CombinedRow = {
  merge_key: string;
  user_id: string;
  full_name: string | null;
  per_test: Record<string, PerTest> | null;
  rank_combined: number | null;
  grand_total: number | string | null;
  max_marks: number | string | null;
};

const SUBJECT_ORDER = ["Physics", "Chemistry", "Mathematics", "Maths", "Biology"];
const subjectCode = (subject: string): string => subject.trim().charAt(0).toUpperCase() || "?";
const num = (n: unknown): number => {
  if (n === null || n === undefined || n === "") return 0;
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// Same rule the page uses to enable the SMS button — enforced here too so a
// direct call cannot text results for a paper that is not released yet.
const isReleased = (t: { ends_at: string | null; results_released_at: string | null; auto_release: boolean | null }) => {
  if (!t.ends_at) return true;
  if (t.results_released_at && new Date(t.results_released_at) <= new Date()) return true;
  if (t.auto_release && new Date(t.ends_at) <= new Date()) return true;
  return false;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json().catch(() => ({})) as {
      test_id?: string;
      partner_test_id?: string;
      partner_test_ids?: string[];
    };

    // Accept the old single-partner shape and the new list. Order = paper order.
    const requested: unknown[] = [
      body.test_id,
      ...(Array.isArray(body.partner_test_ids) ? body.partner_test_ids : []),
      body.partner_test_id,
    ].filter((v) => v !== undefined && v !== null && v !== "");
    if (requested.some((v) => typeof v !== "string" || !UUID_RE.test(v))) {
      return json({ error: "test ids must be valid UUIDs" }, 400);
    }
    const testIds = Array.from(new Set(requested as string[]));
    if (!body.test_id || testIds.length < MIN_TESTS) {
      return json({ error: `test_id and at least one different partner test are required (min ${MIN_TESTS} tests)` }, 400);
    }
    if (testIds.length > MAX_TESTS) {
      return json({ error: `At most ${MAX_TESTS} tests can be combined` }, 400);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const supabaseAsUser = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const { data: userData, error: userErr } = await supabaseAsUser.auth.getUser();
    if (userErr || !userData.user) return json({ error: "Unauthorized" }, 401);
    const { data: isAllowed, error: roleErr } = await supabaseAsUser.rpc("is_admin_or_super", { _user_id: userData.user.id });
    if (roleErr) throw roleErr;
    if (!isAllowed) return json({ error: "Forbidden" }, 403);

    const { data: testRows, error: testErr } = await supabase
      .from("tests")
      .select("id, title, starts_at, ends_at, total_marks, results_released_at, auto_release")
      .in("id", testIds);
    if (testErr) throw testErr;
    const byId = new Map((testRows || []).map((t: any) => [t.id, t]));
    const tests = testIds.map((id) => byId.get(id)).filter(Boolean) as any[];
    if (tests.length !== testIds.length) return json({ error: "Test not found" }, 404);

    const notReleased = tests.filter((t) => !isReleased(t));
    if (notReleased.length) {
      return json({ error: `Results are not released yet for: ${notReleased.map((t) => t.title).join(", ")}` }, 409);
    }

    // Roster, per-paper marks, combined rank and totals — one source of truth.
    const rows: CombinedRow[] = [];
    for (let page = 0; ; page++) {
      if (page >= MAX_PAGES) throw new Error("Too many students to process in one send");
      const from = page * PAGE_SIZE;
      const { data, error } = await (supabaseAsUser.rpc as any)("admin_combined_result_sheet", { _test_ids: testIds })
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      const batch = (data || []) as CombinedRow[];
      rows.push(...batch);
      if (batch.length < PAGE_SIZE) break;
    }

    if (rows.length === 0) {
      return json({ ok: true, sent: 0, failed: 0, total: 0, message: "No students on any roster" });
    }

    // Per-paper, per-subject max marks. One query per paper so a big question
    // bank never runs into the 1000-row response cap.
    const maxByTest = new Map<string, Map<string, number>>();
    const qResults = await Promise.all(testIds.map((id) =>
      supabase.from("test_questions").select("subject, marks_correct").eq("test_id", id)
    ));
    qResults.forEach((res, i) => {
      if (res.error) throw res.error;
      const m = new Map<string, number>();
      (res.data || []).forEach((q: any) => {
        const subj = String(q.subject ?? "").trim();
        if (!subj) return;
        m.set(subj, (m.get(subj) ?? 0) + num(q.marks_correct));
      });
      maxByTest.set(testIds[i], m);
    });
    const subjectOrder = Array.from(new Set(Array.from(maxByTest.values()).flatMap((m) => Array.from(m.keys())))).sort((a, b) => {
      const ia = SUBJECT_ORDER.indexOf(a);
      const ib = SUBJECT_ORDER.indexOf(b);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      return a.localeCompare(b);
    });

    const buildResultField = (r: CombinedRow): string => {
      if (num(r.max_marks) === 0) return "Absent"; // sat no paper at all
      const per = r.per_test || {};
      const sat = testIds.filter((id) => per[id]?.status === "present");
      const parts: string[] = [];
      for (const s of subjectOrder) {
        // Denominator covers only the papers this student sat, so a student who
        // missed a paper is not shown e.g. 20/200 when only 100 was on offer.
        const max = sat.reduce((acc, id) => acc + (maxByTest.get(id)?.get(s) ?? 0), 0);
        if (!max) continue;
        const score = sat.reduce((acc, id) => acc + num(per[id]?.subjects?.[s]), 0);
        parts.push(`${subjectCode(s)}=${Math.round(score)}/${max}`);
      }
      const rank = r.rank_combined ?? "—";
      return parts.length ? `${parts.join(", ")}, Rank ${rank}` : `Score ${num(r.grand_total)}, Rank ${rank}`;
    };

    const names = tests.map((t) => t.title as string);
    const joined = names.join(" + ");
    const testName = names.length > 2 && joined.length > TEST_NAME_MAX
      ? `${names[0]} + ${names.length - 1} more`
      : joined;
    const dateStr = (() => {
      // Latest paper that has a date; fall back to today.
      const withDate = [...tests].reverse().find((t) => t.starts_at || t.ends_at);
      const d = new Date(withDate?.starts_at || withDate?.ends_at || Date.now());
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      return `${dd}/${mm}/${d.getFullYear()}`;
    })();

    const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));
    const profMap = new Map<string, any>();
    for (let i = 0; i < userIds.length; i += PROFILE_CHUNK) {
      const { data: profiles, error: pErr } = await supabase
        .from("profiles")
        .select("user_id, full_name, phone_e164, phone, parent_phone_e164, parent_phone")
        .in("user_id", userIds.slice(i, i + PROFILE_CHUNK));
      if (pErr) throw pErr;
      (profiles || []).forEach((p: any) => profMap.set(p.user_id, p));
    }

    let sent = 0;
    let failed = 0;
    let absentSent = 0;
    let parentSent = 0;
    let parentFailed = 0;
    const errors: string[] = [];

    for (const m of rows) {
      const profile = profMap.get(m.user_id);
      if (!profile) { failed++; continue; }
      const phoneRaw = profile.phone_e164 || profile.phone;
      if (!phoneRaw) { failed++; continue; }
      let dest: string;
      try { dest = toDestNumber(phoneRaw); } catch { failed++; continue; }

      const name = m.full_name || profile.full_name || "Student";
      const isAbsent = num(m.max_marks) === 0;
      const resultField = buildResultField(m);

      const vars = { name, test_name: testName, date: dateStr, result: resultField };
      const smsBody = renderTemplate("Result", vars);

      const res = await prpsmsSend({ to: dest, body: smsBody });
      await supabase.from("sms_send_log").insert({
        to_phone: `+91${dest}`,
        template_name: "Result",
        vars,
        purpose: "combined_result_release",
        rendered_body: smsBody,
        status: res.ok ? "sent" : "failed",
        provider_msg_id: res.msg_id ?? null,
        error_message: res.ok ? null : res.error,
        sent_by: userData.user.id,
      });
      if (res.ok) {
        sent++;
        if (isAbsent) absentSent++;
      } else {
        failed++;
        if (errors.length < 5 && res.error) errors.push(res.error);
      }

      const parentRaw = profile.parent_phone_e164 || profile.parent_phone;
      if (parentRaw) {
        let parentDest: string | null = null;
        try { parentDest = toDestNumber(parentRaw); } catch { parentDest = null; }
        if (parentDest && parentDest !== dest) {
          const pRes = await prpsmsSend({ to: parentDest, body: smsBody });
          await supabase.from("sms_send_log").insert({
            to_phone: `+91${parentDest}`,
            template_name: "Result",
            vars,
            purpose: "combined_result_release_parent",
            rendered_body: smsBody,
            status: pRes.ok ? "sent" : "failed",
            provider_msg_id: pRes.msg_id ?? null,
            error_message: pRes.ok ? null : pRes.error,
            sent_by: userData.user.id,
          });
          if (pRes.ok) parentSent++;
          else {
            parentFailed++;
            if (errors.length < 5 && pRes.error) errors.push(`parent: ${pRes.error}`);
          }
        }
      }
    }

    return json({ ok: true, sent, failed, total: rows.length, absent_sent: absentSent, parent_sent: parentSent, parent_failed: parentFailed, errors });
  } catch (e) {
    return json({ error: (e as Error).message ?? "Unexpected error" }, 500);
  }
});
