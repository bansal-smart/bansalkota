// Shared roll-number helpers for edge functions.
//
// The authoritative rules live in SQL (public.validate_roll_number + the
// trg_profiles_enforce_roll_number trigger). This module only (a) mirrors the
// canonical form so lookups/maps agree with the DB, (b) asks the DB to
// validate BEFORE side effects (auth-user creation etc.) so callers get a clean
// error instead of orphaned records, and (c) turns raw DB errors into
// friendly messages. See supabase/migrations/20261218120000_roll_number_namespace.sql.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

/** Mirror of SQL normalize_roll_number(): strip all whitespace, upper-case, ''→null. */
export function normalizeRoll(raw: unknown): string | null {
  const s = String(raw ?? "")
    .replace(/[\s\u200b-\u200d\ufeff]/g, "")
    .toUpperCase();
  return s === "" ? null : s;
}

export type RollCheck =
  | { ok: true; roll: string | null }
  | { ok: false; code: "format" | "range" | "taken"; message: string };

/**
 * Ask the DB whether `roll` may be written for a student of `centreId`.
 * `excludeUserId` = the student being edited (their own current roll is fine).
 * Never throws for rule violations; throws only on infrastructure errors.
 */
export async function checkRoll(
  admin: SupabaseClient,
  roll: unknown,
  centreId: string | null,
  excludeUserId: string | null = null,
): Promise<RollCheck> {
  const { data, error } = await admin.rpc("validate_roll_number", {
    _roll: roll == null ? null : String(roll),
    _centre_id: centreId,
    _exclude_user: excludeUserId,
  });
  if (error) throw new Error(`Roll number check failed: ${error.message}`);
  return data as RollCheck;
}

type DbErr = { code?: string; message?: string; hint?: string } | null | undefined;

/** True when a Postgres/PostgREST error is a roll-number rule violation. */
export function isRollError(err: DbErr): boolean {
  if (!err) return false;
  if (typeof err.hint === "string" && err.hint.startsWith("roll_")) return true;
  const msg = String(err.message ?? "");
  return err.code === "23505" && /roll_number/i.test(msg);
}

/** True only for the "someone else got it first" race. */
export function isRollTakenError(err: DbErr): boolean {
  if (!err) return false;
  if (err.hint === "roll_taken") return true;
  return err.code === "23505" && /roll_number/i.test(String(err.message ?? ""));
}

/** Friendly text for a roll error, or null when the error isn't about rolls. */
export function friendlyRollError(err: DbErr): string | null {
  if (!isRollError(err)) return null;
  if (typeof err?.hint === "string" && err.hint.startsWith("roll_")) return String(err?.message);
  return "This roll number is already assigned to another student";
}
