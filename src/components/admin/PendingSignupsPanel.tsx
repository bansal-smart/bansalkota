import { useCallback, useEffect, useState } from "react";
import { Check, Clock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { setSignupApproval } from "@/lib/signupApproval";
import { useConfirm } from "@/components/ConfirmDialog";

type PendingRow = {
  user_id: string;
  full_name: string | null;
  phone: string | null;
  class_level: string | null;
  target_exam: string | null;
  city: string | null;
  created_at: string;
};

/**
 * Approval queue for a centre admin: self-signups that picked this centre and
 * are waiting for approval. (Admins use the Users page's "Pending approval"
 * filter instead.) Hidden when the queue is empty.
 */
const PendingSignupsPanel = ({ centreId, onDecided }: { centreId: string; onDecided: () => void }) => {
  const [rows, setRows] = useState<PendingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const { confirm, ConfirmDialog } = useConfirm();

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("profiles")
      .select("user_id, full_name, phone, class_level, target_exam, city, created_at")
      .eq("approval_status", "pending")
      .eq("centre_id", centreId)
      .order("created_at", { ascending: true })
      .limit(500);
    setLoading(false);
    if (error) {
      toast.error("Could not load pending signups", { description: error.message });
      return;
    }
    setRows((data ?? []) as PendingRow[]);
    setSelected([]);
  }, [centreId]);

  useEffect(() => { void load(); }, [load]);

  const decide = async (ids: string[], approve: boolean) => {
    if (!ids.length) return;
    if (!approve) {
      const ok = await confirm({
        title: ids.length === 1 ? "Reject this registration?" : `Reject ${ids.length} registrations?`,
        description: "They will not get student access. The account is kept and can still be approved later by an admin.",
        confirmLabel: "Reject",
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const n = await setSignupApproval(ids, approve);
      toast.success(approve
        ? `${n} student${n === 1 ? "" : "s"} approved`
        : `${n} registration${n === 1 ? "" : "s"} rejected`);
      await load();
      onDecided();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not update approval");
    } finally {
      setBusy(false);
    }
  };

  if (loading || rows.length === 0) return ConfirmDialog;

  const allSelected = rows.every((r) => selected.includes(r.user_id));

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50/60 dark:bg-amber-500/10 animate-fade-in-up">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 p-3">
        <p className="flex items-center gap-1.5 text-sm font-bold text-amber-900 dark:text-amber-200">
          <Clock className="h-4 w-4" /> {rows.length} new signup{rows.length === 1 ? "" : "s"} awaiting approval
        </p>
        {selected.length > 0 && (
          <div className="flex gap-2">
            <button
              onClick={() => decide(selected, true)}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg bg-secondary px-3 py-1.5 text-xs font-bold text-secondary-foreground disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Approve {selected.length}
            </button>
            <button
              onClick={() => decide(selected, false)}
              disabled={busy}
              className="rounded-lg border border-destructive/40 bg-background px-3 py-1.5 text-xs font-semibold text-destructive disabled:opacity-50"
            >
              Reject
            </button>
          </div>
        )}
      </div>
      <div className="max-h-72 overflow-y-auto">
        <table className="w-full text-xs">
          <thead className="text-left text-muted-foreground">
            <tr>
              <th className="p-2 w-8">
                <input
                  type="checkbox"
                  className="rounded"
                  checked={allSelected}
                  onChange={(e) => setSelected(e.target.checked ? rows.map((r) => r.user_id) : [])}
                />
              </th>
              <th className="p-2">Name</th>
              <th className="p-2 hidden sm:table-cell">Phone</th>
              <th className="p-2 hidden md:table-cell">Class · Exam</th>
              <th className="p-2 hidden lg:table-cell">Signed up</th>
              <th className="p-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.user_id} className="border-t border-amber-200/70">
                <td className="p-2">
                  <input
                    type="checkbox"
                    className="rounded"
                    checked={selected.includes(r.user_id)}
                    onChange={(e) =>
                      setSelected(e.target.checked ? [...selected, r.user_id] : selected.filter((id) => id !== r.user_id))
                    }
                  />
                </td>
                <td className="p-2 font-medium text-foreground">
                  {r.full_name || "Unnamed"}
                  {r.city && <span className="ml-1 text-muted-foreground">· {r.city}</span>}
                </td>
                <td className="p-2 hidden sm:table-cell text-muted-foreground">{r.phone || "—"}</td>
                <td className="p-2 hidden md:table-cell text-muted-foreground">
                  {[r.class_level, r.target_exam].filter(Boolean).join(" · ") || "—"}
                </td>
                <td className="p-2 hidden lg:table-cell text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}</td>
                <td className="p-2">
                  <div className="flex justify-end gap-1.5">
                    <button
                      onClick={() => decide([r.user_id], true)}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-1 text-[11px] font-bold text-secondary-foreground disabled:opacity-50"
                    >
                      <Check className="h-3 w-3" /> Approve
                    </button>
                    <button
                      onClick={() => decide([r.user_id], false)}
                      disabled={busy}
                      className="rounded-md border border-destructive/40 bg-background px-2 py-1 text-[11px] font-semibold text-destructive disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ConfirmDialog}
    </div>
  );
};

export default PendingSignupsPanel;
