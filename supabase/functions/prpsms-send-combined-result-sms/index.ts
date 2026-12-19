// Sends the "Result" DLT template with a combined-paper breakdown (all selected
// papers summed per subject) to every student on any paper's roster.
//
// A real roster is ~1,500 messages (~35 min at the provider's pace) and an edge
// request is capped (150 s idle timeout / 400 s wall clock), so the send is
// CHUNKED and RESUMABLE: the page calls this function repeatedly with
// { offset, limit } until `done`. Each call handles `limit` students (and their
// parents) in a stable order. Re-sending a chunk is safe: a number that already
// got the identical text in the last 24 h is skipped, never texted twice.
//
// Roster, per-paper marks, combined rank and totals come from the
// admin_combined_result_sheet RPC — the exact data the page shows.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { prpsmsSend, renderTemplate, toDestNumber } from "../_shared/prpsms.ts";
import {
  buildSmsTestName,
  clampChunk,
  clampOffset,
  contiguousDone,
  dedupKey,
  emptyTotals,
  runPool,
  stableOrder,
  type SkipReason,
} from "../_shared/combinedSms.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MIN_TESTS = 2;
const MAX_TESTS = 10;
const PAGE_SIZE = 1000; // PostgREST default max rows per request
const MAX_PAGES = 50;
const IN_CHUNK = 100; // keeps .in() filters well inside URL limits
const SEND_CONCURRENCY = 4; // gentle on the SMS provider
const TIME_BUDGET_MS = 100_000; // stop taking new students well before the 150 s idle timeout
const LEGACY_TIME_BUDGET_MS = 120_000; // one-shot callers (old page) get a bit longer, still < 150 s
const DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PURPOSE_STUDENT = "combined_result_release";
const PURPOSE_PARENT = "combined_result_release_parent";
const PURPOSE_SKIPPED = "combined_result_release_skipped";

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

  const startedAt = Date.now();
  try {
    const body = await req.json().catch(() => ({})) as {
      test_id?: string;
      partner_test_id?: string;
      partner_test_ids?: string[];
      offset?: number;
      limit?: number;
      dry_run?: boolean;
      sms_test_name?: string; // optional admin override for the name shown in the SMS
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
    // Callers that send neither offset nor limit (the pre-chunking page) get the
    // old "everything in one go" behaviour, bounded by the time budget so the
    // request still answers instead of dying at the gateway timeout.
    const legacy = body.offset === undefined && body.limit === undefined;
    const offset = clampOffset(body.offset);
    const limit = legacy ? Number.MAX_SAFE_INTEGER : clampChunk(body.limit);
    const timeBudgetMs = legacy ? LEGACY_TIME_BUDGET_MS : TIME_BUDGET_MS;
    const dryRun = body.dry_run === true;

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
    if (!isAllowed) return json({ error: "Forbidden: only admins can send result SMS" }, 403);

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

    // Whole roster (cheap: one row per student), then this chunk's slice of it.
    const all: CombinedRow[] = [];
    for (let page = 0; ; page++) {
      if (page >= MAX_PAGES) throw new Error("Too many students to process in one send");
      const from = page * PAGE_SIZE;
      const { data, error } = await (supabaseAsUser.rpc as any)("admin_combined_result_sheet", { _test_ids: testIds })
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      const batch = (data || []) as CombinedRow[];
      all.push(...batch);
      if (batch.length < PAGE_SIZE) break;
    }
    const roster = stableOrder(all);
    const total = roster.length;

    const totals = emptyTotals();
    const reply = (processed: number) => {
      const next = offset + processed;
      return json({
        ok: true, dry_run: dryRun, total, offset, processed, next_offset: next, done: next >= total, ...totals,
      });
    };

    const chunk = roster.slice(offset, offset + limit);
    if (chunk.length === 0) return reply(0);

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

    // ONE short name (first paper by default, or the admin's custom text): joining
    // every paper title made the message too long for the DLT template.
    const testName = buildSmsTestName(tests.map((t) => t.title as string), body.sms_test_name);
    const dateStr = (() => {
      // Latest paper that has a date; fall back to today.
      const withDate = [...tests].reverse().find((t) => t.starts_at || t.ends_at);
      const d = new Date(withDate?.starts_at || withDate?.ends_at || Date.now());
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      return `${dd}/${mm}/${d.getFullYear()}`;
    })();

    // Phones for this chunk only.
    const userIds = Array.from(new Set(chunk.map((r) => r.user_id).filter(Boolean)));
    const profMap = new Map<string, any>();
    for (let i = 0; i < userIds.length; i += IN_CHUNK) {
      const { data: profiles, error: pErr } = await supabase
        .from("profiles")
        .select("user_id, full_name, phone_e164, phone, parent_phone_e164, parent_phone")
        .in("user_id", userIds.slice(i, i + IN_CHUNK));
      if (pErr) throw pErr;
      (profiles || []).forEach((p: any) => profMap.set(p.user_id, p));
    }

    // Resolve every destination up front so we can look up what was already sent.
    type Plan = {
      row: CombinedRow;
      name: string;
      vars: Record<string, string>;
      smsBody: string;
      studentDest: string | null;
      parentDest: string | null;
      skip: { reason: SkipReason; raw: string } | null;
    };
    const plans: Plan[] = chunk.map((row) => {
      const profile = profMap.get(row.user_id);
      const name = row.full_name || profile?.full_name || "Student";
      const vars = { name, test_name: testName, date: dateStr, result: buildResultField(row) };
      const smsBody = renderTemplate("Result", vars);
      let studentDest: string | null = null;
      let skip: Plan["skip"] = null;
      const phoneRaw = profile ? (profile.phone_e164 || profile.phone) : null;
      if (!profile) skip = { reason: "no_profile", raw: "" };
      else if (!phoneRaw) skip = { reason: "no_phone", raw: "" };
      else {
        try { studentDest = toDestNumber(phoneRaw); } catch { skip = { reason: "invalid_phone", raw: String(phoneRaw) }; }
      }
      let parentDest: string | null = null;
      const parentRaw = profile ? (profile.parent_phone_e164 || profile.parent_phone) : null;
      if (parentRaw) {
        try { parentDest = toDestNumber(parentRaw); } catch { parentDest = null; }
        if (parentDest && parentDest === studentDest) parentDest = null;
      }
      return { row, name, vars, smsBody, studentDest, parentDest, skip };
    });

    // What has already been sent (same number + same text, last 24 h)?
    const alreadySent = new Set<string>();
    const dests = Array.from(new Set(plans.flatMap((p) => [p.studentDest, p.parentDest]).filter(Boolean) as string[]))
      .map((d) => `+91${d}`);
    const since = new Date(Date.now() - DEDUPE_WINDOW_MS).toISOString();
    for (let i = 0; i < dests.length; i += IN_CHUNK) {
      const { data: logged, error: lErr } = await supabase
        .from("sms_send_log")
        .select("to_phone, rendered_body")
        .in("purpose", [PURPOSE_STUDENT, PURPOSE_PARENT])
        .eq("status", "sent")
        .gte("created_at", since)
        .in("to_phone", dests.slice(i, i + IN_CHUNK));
      if (lErr) throw lErr;
      (logged || []).forEach((l: any) => alreadySent.add(dedupKey(l.to_phone, l.rendered_body ?? "")));
    }

    const sendOne = async (dest: string, plan: Plan, purpose: string, isParent: boolean) => {
      const to = `+91${dest}`;
      if (alreadySent.has(dedupKey(to, plan.smsBody))) { totals.already_sent++; return; }
      if (dryRun) {
        if (isParent) totals.parent_sent++; else { totals.sent++; if (num(plan.row.max_marks) === 0) totals.absent_sent++; }
        return;
      }
      const res = await prpsmsSend({ to: dest, body: plan.smsBody });
      await supabase.from("sms_send_log").insert({
        to_phone: to,
        template_name: "Result",
        vars: plan.vars,
        purpose,
        rendered_body: plan.smsBody,
        status: res.ok ? "sent" : "failed",
        provider_msg_id: res.msg_id ?? null,
        error_message: res.ok ? null : res.error,
        sent_by: userData.user.id,
      });
      if (res.ok) {
        if (isParent) totals.parent_sent++;
        else { totals.sent++; if (num(plan.row.max_marks) === 0) totals.absent_sent++; }
      } else {
        if (isParent) totals.parent_failed++; else totals.failed++;
        if (totals.errors.length < 5 && res.error) totals.errors.push(isParent ? `parent: ${res.error}` : res.error);
      }
    };

    const done = await runPool(
      plans,
      SEND_CONCURRENCY,
      async (plan) => {
        if (plan.skip) {
          totals.skipped++;
          totals.skipped_reasons[plan.skip.reason]++;
          if (!dryRun) {
            await supabase.from("sms_send_log").insert({
              to_phone: plan.skip.raw || "(none)",
              template_name: "Result",
              vars: plan.vars,
              purpose: PURPOSE_SKIPPED,
              rendered_body: plan.smsBody,
              status: "skipped",
              error_message: plan.skip.reason,
              sent_by: userData.user.id,
            });
          }
        } else if (plan.studentDest) {
          await sendOne(plan.studentDest, plan, PURPOSE_STUDENT, false);
        }
        // A parent still gets the result even if the student's own number is missing.
        if (plan.parentDest) await sendOne(plan.parentDest, plan, PURPOSE_PARENT, true);
      },
      () => Date.now() - startedAt > timeBudgetMs,
    );

    // Only the leading finished students count as processed; anything finished
    // beyond a gap is redone next call and is harmless thanks to the dedupe above.
    return reply(contiguousDone(done));
  } catch (e) {
    return json({ error: (e as Error).message ?? "Unexpected error" }, 500);
  }
});
