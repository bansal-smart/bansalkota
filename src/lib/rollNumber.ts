// Client-side roll-number helpers. The DATABASE is the authority
// (see supabase/migrations/20261218120000_roll_number_namespace.sql); this
// module only gives instant feedback and a live "is it free?" check so a centre
// admin finds out before submitting. Format:
//   [centre prefix: 3 digits][academic year: 2 digits][serial: 3 digits]  e.g. 16026001
import { supabase } from "@/integrations/supabase/client";

/** Mirror of SQL normalize_roll_number(): strip all whitespace, upper-case, ''→null. */
export function normalizeRoll(raw: unknown): string | null {
  const s = String(raw ?? "")
    .replace(/[\s\u200b-\u200d\ufeff]/g, "")
    .toUpperCase();
  return s === "" ? null : s;
}

/** Academic session starts in April (IST): Dec 2026 and Jan 2027 are both "26". */
export function currentAcademicYearYY(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
  const year = ist.getUTCFullYear() - (ist.getUTCMonth() < 3 ? 1 : 0);
  return String(year % 100).padStart(2, "0");
}

/** Example roll for a centre prefix, e.g. "16026001". */
export function exampleRoll(prefix: string, now?: Date): string {
  return `${prefix}${currentAcademicYearYY(now)}001`;
}

/**
 * Quick shape check mirroring the SQL rules. Returns an error message, or null
 * when the roll looks acceptable (the DB still has the final say).
 * `prefix` = the centre's roll_prefix for a franchise centre, else null.
 */
export function validateRollShape(raw: unknown, prefix: string | null): string | null {
  const v = normalizeRoll(raw);
  if (!v) return null;
  if (v.length > 30) return "Roll number is too long (max 30 characters)";
  if (/^\d+(\.\d+)?E[+-]?\d+$/.test(v) || /^\d+\.\d+$/.test(v)) {
    return "This looks like a spreadsheet-converted number. Format the column as Text and re-enter it";
  }
  if (!/^[A-Z0-9][A-Z0-9._/-]*$/.test(v)) return "Use only letters, digits and . _ / -";
  if (prefix) {
    if (!new RegExp(`^${prefix}\\d{5}$`).test(v)) {
      return `Roll number must be ${prefix} + 2-digit year + 3-digit serial (e.g. ${exampleRoll(prefix)})`;
    }
    if (v.slice(5, 8) === "000") return "Serial must be between 001 and 999";
  }
  return null;
}

// (Not a discriminated union: the app compiles without strictNullChecks.)
export type RollAvailability = { ok: boolean; message?: string };

/** Ask the DB whether this roll is free and allowed for the centre. Never throws. */
export async function checkRollAvailable(
  roll: string,
  centreId: string | null,
  excludeUserId: string | null = null,
): Promise<RollAvailability> {
  try {
    const { data, error } = await supabase.rpc("check_roll_number", {
      _roll: roll,
      _centre_id: centreId,
      _exclude_user: excludeUserId,
    });
    if (error) return { ok: false, message: "Couldn't verify the roll number. It will be checked again on save" };
    const res = data as { ok: boolean; message?: string } | null;
    return res?.ok ? { ok: true } : { ok: false, message: res?.message ?? "Roll number is not available" };
  } catch {
    return { ok: false, message: "Couldn't verify the roll number. It will be checked again on save" };
  }
}
