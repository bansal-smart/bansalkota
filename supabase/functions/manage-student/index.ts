import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { checkRoll, friendlyRollError, normalizeRoll } from "../_shared/roll.ts";
import { withAuthRetry } from "../_shared/retry.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json(401, { error: "Unauthorized" });
    const token = authHeader.replace("Bearer ", "").trim();

    // Decode JWT payload (no signature verification — service-role role check below is the gate)
    let callerId: string | null = null;
    try {
      const part = token.split(".")[1];
      const padded = part + "=".repeat((4 - (part.length % 4)) % 4);
      const payload = JSON.parse(atob(padded.replace(/-/g, "+").replace(/_/g, "/")));
      callerId = payload?.sub ?? null;
    } catch {
      return json(401, { error: "Unauthorized" });
    }
    if (!callerId) return json(401, { error: "Unauthorized" });

    const admin = createClient(supabaseUrl, serviceKey);
    // Confirm the user still exists
    const { data: authUser, error: authUserErr } = await withAuthRetry(() => admin.auth.admin.getUserById(callerId));
    if (authUserErr || !authUser?.user) return json(401, { error: "Unauthorized" });
    const userData = { user: authUser.user };

    const { data: isAdmin } = await admin.rpc("has_role", { _user_id: callerId, _role: "admin" });
    const { data: isSuper } = await admin.rpc("has_role", { _user_id: callerId, _role: "super_admin" });
    const isPlatformAdmin = !!isAdmin || !!isSuper;

    // Centre admins run the same Students screen as platform admins, so they
    // need this function too (emails, edit, delete) — but strictly limited to
    // students of the centre(s) they staff. Without this they got a blanket
    // 403: no email column, and Edit/Delete silently failed.
    let staffCentreIds: string[] = [];
    if (!isPlatformAdmin) {
      const { data: staffRows } = await admin
        .from("centre_staff")
        .select("centre_id")
        .eq("user_id", callerId);
      staffCentreIds = (staffRows ?? [])
        .map((r: { centre_id: string | null }) => r.centre_id)
        .filter((x): x is string => !!x);
      if (!staffCentreIds.length) return json(403, { error: "Only admins can manage students" });
    }

    /** True when the target student belongs to a centre the caller may act on. */
    const inCallerScope = async (uid: string) => {
      if (isPlatformAdmin) return true;
      const { data: p } = await admin
        .from("profiles")
        .select("centre_id")
        .eq("user_id", uid)
        .maybeSingle();
      return !!p?.centre_id && staffCentreIds.includes(p.centre_id);
    };

    const body = await req.json();
    const action: string = body?.action;

    // Ensure target user is a student (not admin/super_admin/teacher/mentor)
    const ensureStudent = async (uid: string) => {
      const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", uid);
      const set = new Set((roles ?? []).map((r) => r.role));
      if (set.has("super_admin") || set.has("admin")) return false;
      return true;
    };

    if (action === "get_emails") {
      let ids: string[] = Array.isArray(body?.user_ids) ? body.user_ids : [];
      if (!ids.length) return json(200, { emails: {} });
      if (!isPlatformAdmin) {
        // Never hand a centre admin an email for a student outside their centre.
        const { data: scoped } = await admin
          .from("profiles")
          .select("user_id")
          .in("user_id", ids)
          .in("centre_id", staffCentreIds);
        const allowedIds = new Set((scoped ?? []).map((r: { user_id: string }) => r.user_id));
        ids = ids.filter((id) => allowedIds.has(id));
        if (!ids.length) return json(200, { emails: {} });
      }
      const { data: usersList } = await admin.auth.admin.listUsers({ perPage: 1000 });
      const map: Record<string, string | null> = {};
      ids.forEach((id) => {
        const u = usersList?.users.find((x) => x.id === id);
        map[id] = u?.email ?? null;
      });
      return json(200, { emails: map });
    }

    if (action === "update") {
      const user_id = String(body?.user_id ?? "");
      if (!user_id) return json(400, { error: "user_id required" });
      if (!(await ensureStudent(user_id))) return json(403, { error: "Target is not a student" });
      if (!(await inCallerScope(user_id))) return json(403, { error: "Student is not in your centre" });

      const allowed = ["full_name", "father_name", "roll_number", "dob", "phone", "parent_phone", "target_exam", "class_level", "city", "country", "plan", "goal", "centre_id", "batch_id", "batch_label"];
      const update: Record<string, unknown> = { user_id };
      for (const k of allowed) {
        if (body?.[k] !== undefined) update[k] = body[k];
      }
      // A centre admin must not be able to move a student into another centre.
      if (!isPlatformAdmin && update.centre_id !== undefined) {
        if (!staffCentreIds.includes(String(update.centre_id))) {
          return json(403, { error: "Cannot move a student to another centre" });
        }
      }

      // Roll number: canonicalise, then enforce ownership + uniqueness rules.
      if (update.roll_number !== undefined) {
        const { data: cur } = await admin
          .from("profiles")
          .select("roll_number, centre_id")
          .eq("user_id", user_id)
          .maybeSingle();
        const curRoll = normalizeRoll(cur?.roll_number);
        const newRoll = normalizeRoll(update.roll_number);
        if (newRoll === curRoll) {
          // Not a change (e.g. the edit modal re-sends the roll): leave the
          // stored value alone so legacy rolls stay editable.
          delete update.roll_number;
        } else {
          // An assigned roll is an identity (CBT login, result sheets). Centre
          // staff may set a missing one, but only a platform admin may change
          // or clear an existing one.
          if (!isPlatformAdmin && curRoll) {
            return json(403, { error: "Only a super admin can change an assigned roll number" });
          }
          const effectiveCentre = (update.centre_id !== undefined ? String(update.centre_id || "") : (cur?.centre_id as string | null)) || null;
          const check = await checkRoll(admin, newRoll, effectiveCentre, user_id);
          if (!check.ok) return json(check.code === "taken" ? 409 : 400, { error: check.message });
          update.roll_number = check.roll;
        }
      }

      // Multi-batch membership (student_batches). profiles.batch_id is kept as
      // the deprecated "primary" batch: keep the current primary while it's
      // still selected, otherwise prefer a classroom batch over a
      // test-series-only one (AITS etc.) so a test series never becomes the
      // student's home batch.
      let batchIds: string[] | null = null;
      if (Array.isArray(body?.batch_ids)) {
        batchIds = Array.from(new Set(
          (body.batch_ids as unknown[])
            .map((x) => String(x ?? "").trim())
            .filter((x) => x.length > 0),
        ));
        const { data: cur } = await admin
          .from("profiles")
          .select("batch_id")
          .eq("user_id", user_id)
          .maybeSingle();
        if (!isPlatformAdmin && batchIds.length) {
          const [{ data: owned }, { data: existing }] = await Promise.all([
            admin.from("course_batches").select("id, centre_id").in("id", batchIds),
            admin.from("student_batches").select("batch_id").eq("user_id", user_id),
          ]);
          const alreadyHas = new Set((existing ?? []).map((r: { batch_id: string }) => r.batch_id));
          const foreign = (owned ?? []).some(
            (b: { id: string; centre_id: string | null }) =>
              b.centre_id !== null && !staffCentreIds.includes(b.centre_id) && !alreadyHas.has(b.id),
          );
          if (foreign || (owned ?? []).length !== batchIds.length) {
            return json(403, { error: "Cannot assign a batch from another centre" });
          }
        }
        const currentPrimary = (cur?.batch_id as string | null) ?? null;
        let primary: string | null = null;
        if (currentPrimary && batchIds.includes(currentPrimary)) {
          primary = currentPrimary;
        } else if (batchIds.length) {
          const { data: bRows } = await admin
            .from("course_batches")
            .select("id, course:courses(included_services)")
            .in("id", batchIds);
          const testSeriesOnly = new Set(
            (bRows ?? [])
              .filter((b: any) => {
                const svc = b.course?.included_services;
                return Array.isArray(svc) && svc.length > 0 && svc.every((s: string) => s === "test_series");
              })
              .map((b: any) => b.id as string),
          );
          primary = batchIds.find((id) => !testSeriesOnly.has(id)) ?? batchIds[0];
        }
        update.batch_id = primary;
      }
      if (Object.keys(update).length > 1) {
        const { error: pErr } = await admin
          .from("profiles")
          .upsert(update, { onConflict: "user_id" });
        if (pErr) {
          const friendly = friendlyRollError(pErr);
          if (friendly) return json(409, { error: friendly });
          throw pErr;
        }
      }

      // Sync batch memberships if provided. Runs after the profile write: the
      // trg_sync_primary_batch trigger has already mirrored the primary, and
      // only batches explicitly deselected in the UI are removed here.
      if (batchIds) {
        if (batchIds.length > 0) {
          const rows = batchIds.map((batch_id) => ({ user_id, batch_id }));
          const { error: sbErr } = await admin
            .from("student_batches")
            .upsert(rows, { onConflict: "user_id,batch_id", ignoreDuplicates: true });
          if (sbErr) throw sbErr;
        }
        let dq = admin.from("student_batches").delete().eq("user_id", user_id);
        if (batchIds.length > 0) dq = dq.not("batch_id", "in", `(${batchIds.join(",")})`);
        const { error: sdErr } = await dq;
        if (sdErr) throw sdErr;
      }

      // Sync course enrollments if provided
      if (Array.isArray(body?.course_ids)) {
        const courseIds: string[] = (body.course_ids as unknown[])
          .map((x) => String(x ?? "").trim())
          .filter((x) => x.length > 0);

        if (courseIds.length > 0) {
          const rows = courseIds.map((course_id) => ({ user_id, course_id, is_active: true }));
          const { error: eErr } = await admin
            .from("enrollments")
            .upsert(rows, { onConflict: "user_id,course_id" });
          if (eErr) throw eErr;
        }

        // Deactivate any active enrollments not in the new set
        let q = admin
          .from("enrollments")
          .update({ is_active: false })
          .eq("user_id", user_id)
          .eq("is_active", true);
        if (courseIds.length > 0) {
          q = q.not("course_id", "in", `(${courseIds.join(",")})`);
        }
        const { error: dErr } = await q;
        if (dErr) throw dErr;
      }

      return json(200, { success: true });
    }

    if (action === "delete") {
      const user_id = String(body?.user_id ?? "");
      if (!user_id) return json(400, { error: "user_id required" });
      if (user_id === userData.user.id) return json(400, { error: "Cannot delete yourself" });
      if (!(await ensureStudent(user_id))) return json(403, { error: "Target is not a student" });
      if (!(await inCallerScope(user_id))) return json(403, { error: "Student is not in your centre" });
      // Cleanup roles then delete auth user (profile cascades via FK)
      await admin.from("user_roles").delete().eq("user_id", user_id);
      const { error: dErr } = await withAuthRetry(() => admin.auth.admin.deleteUser(user_id));
      if (dErr) throw dErr;
      return json(200, { success: true });
    }

    return json(400, { error: "Unknown action" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return json(500, { error: msg });
  }
});
