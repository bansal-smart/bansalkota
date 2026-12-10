import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Search, X, ShieldOff, ShieldCheck, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { TABLE_PAGE_SIZE_ALL, TABLE_PAGE_SIZE_OPTIONS } from "@/lib/tablePageSize";

type StudentRow = {
  enrollment_id: string;
  user_id: string;
  is_active: boolean;
  progress_percent: number | null;
  last_accessed_at: string | null;
  full_name: string | null;
  roll_number: string | null;
  phone: string | null;
  class_level: string | null;
  batch_label: string | null;
  centre_name: string | null;
};

type Props = {
  open: boolean;
  onClose: () => void;
  courseId: string | null;
  courseName: string;
};

const AdminCourseStudentsDialog = ({ open, onClose, courseId, courseName }: Props) => {
  const { isSuperAdmin, isAdmin } = useAuth();
  const canManage = isSuperAdmin || isAdmin;

  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<StudentRow[]>([]);
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);

  // "Add students" panel
  const [addOpen, setAddOpen] = useState(false);
  const [addSearch, setAddSearch] = useState("");
  const [candidates, setCandidates] = useState<{ user_id: string; full_name: string | null; roll_number: string | null; phone: string | null }[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [batches, setBatches] = useState<{ id: string; code: string; name: string }[]>([]);
  const [batchId, setBatchId] = useState("");

  const load = async () => {
    if (!courseId) return;
    setLoading(true);
    const { data: enr, error: eErr } = await supabase
      .from("enrollments")
      .select("id, user_id, is_active, progress_percent, last_accessed_at")
      .eq("course_id", courseId)
      .order("last_accessed_at", { ascending: false, nullsFirst: false });
    if (eErr) {
      toast.error(eErr.message);
      setLoading(false);
      return;
    }
    const ids = (enr ?? []).map((e: any) => e.user_id);
    let profMap = new Map<string, any>();
    let centreMap = new Map<string, string>();
    if (ids.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("user_id, full_name, roll_number, phone, class_level, batch_label, centre_id")
        .in("user_id", ids);
      profMap = new Map((profs ?? []).map((p: any) => [p.user_id, p]));
      const cIds = Array.from(new Set((profs ?? []).map((p: any) => p.centre_id).filter(Boolean)));
      if (cIds.length) {
        const { data: centres } = await supabase
          .from("centres")
          .select("id, name")
          .in("id", cIds as string[]);
        centreMap = new Map((centres ?? []).map((c: any) => [c.id, c.name]));
      }
    }
    const merged: StudentRow[] = (enr ?? []).map((e: any) => {
      const p: any = profMap.get(e.user_id) ?? {};
      return {
        enrollment_id: e.id,
        user_id: e.user_id,
        is_active: !!e.is_active,
        progress_percent: e.progress_percent,
        last_accessed_at: e.last_accessed_at,
        full_name: p.full_name ?? null,
        roll_number: p.roll_number ?? null,
        phone: p.phone ?? null,
        class_level: p.class_level ?? null,
        batch_label: p.batch_label ?? null,
        centre_name: p.centre_id ? centreMap.get(p.centre_id) ?? null : null,
      };
    });
    setRows(merged);
    setLoading(false);
  };

  useEffect(() => {
    if (!open) return;
    setPage(1);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, courseId]);

  useEffect(() => {
    if (!open || !addOpen || batches.length) return;
    supabase
      .from("course_batches")
      .select("id, code, name")
      .eq("is_active", true)
      .order("code")
      .then(({ data }) => setBatches(data ?? []));
  }, [open, addOpen, batches.length]);

  useEffect(() => {
    if (!addOpen) return;
    const q = addSearch.trim().replace(/[,%()]/g, " ");
    if (q.length < 2) {
      setCandidates([]);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from("profiles")
        .select("user_id, full_name, roll_number, phone")
        .or(`full_name.ilike.%${q}%,roll_number.ilike.%${q}%,phone.ilike.%${q}%`)
        .limit(20);
      const enrolled = new Set(rows.map((r) => r.user_id));
      setCandidates((data ?? []).filter((p) => !enrolled.has(p.user_id)));
      setSearching(false);
    }, 300);
    return () => clearTimeout(t);
  }, [addSearch, addOpen, rows]);

  const enrollUsers = async (userIds: string[]) => {
    if (!courseId || userIds.length === 0) return;
    setAdding(true);
    const { data, error } = await supabase.rpc("admin_enroll_students", { _course_id: courseId, _user_ids: userIds });
    setAdding(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`${data ?? 0} student(s) added`);
    setPicked(new Set());
    setAddSearch("");
    setCandidates([]);
    load();
  };

  const enrollBatch = async () => {
    if (!batchId) return;
    setAdding(true);
    const ids: string[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("student_batches")
        .select("user_id")
        .eq("batch_id", batchId)
        .range(from, from + 999);
      if (error) {
        toast.error(error.message);
        setAdding(false);
        return;
      }
      ids.push(...(data ?? []).map((r) => r.user_id));
      if ((data?.length ?? 0) < 1000) break;
    }
    setAdding(false);
    if (ids.length === 0) {
      toast.info("No students in that batch");
      return;
    }
    await enrollUsers(ids);
  };

  const toggleAccess = async (row: StudentRow) => {
    if (!canManage) return;
    setBusyId(row.enrollment_id);
    const next = !row.is_active;
    const { error } = await supabase
      .from("enrollments")
      .update({ is_active: next })
      .eq("id", row.enrollment_id);
    setBusyId(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    setRows((prev) => prev.map((r) => (r.enrollment_id === row.enrollment_id ? { ...r, is_active: next } : r)));
    toast.success(next ? "Access resumed" : "Access suspended");
  };

  const filtered = rows.filter((r) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      (r.full_name ?? "").toLowerCase().includes(q) ||
      (r.roll_number ?? "").toLowerCase().includes(q) ||
      (r.phone ?? "").toLowerCase().includes(q) ||
      (r.centre_name ?? "").toLowerCase().includes(q)
    );
  });
  const size = pageSize === TABLE_PAGE_SIZE_ALL ? Math.max(filtered.length, 1) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filtered.length / size));
  const currentPage = Math.min(page, totalPages);
  const pageRows = pageSize === TABLE_PAGE_SIZE_ALL
    ? filtered
    : filtered.slice((currentPage - 1) * size, currentPage * size);

  if (!open) return null;

  const activeCount = rows.filter((r) => r.is_active).length;
  const suspendedCount = rows.length - activeCount;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-5xl rounded-2xl bg-card shadow-2xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between border-b border-border p-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Manage Enrolled Students</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {courseName} · {rows.length} enrolled · {activeCount} active · {suspendedCount} suspended
            </p>
          </div>
          <button onClick={onClose} className="rounded-md p-1.5 hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        {canManage && (
          <div className="border-b border-border p-4">
            <button
              onClick={() => setAddOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20"
            >
              <UserPlus className="h-3.5 w-3.5" /> {addOpen ? "Hide add students" : "Add students"}
            </button>
            {addOpen && (
              <div className="mt-3 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={batchId}
                    onChange={(e) => setBatchId(e.target.value)}
                    className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs"
                  >
                    <option value="">Add a whole batch…</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
                    ))}
                  </select>
                  <button
                    onClick={enrollBatch}
                    disabled={!batchId || adding}
                    className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    Add all students of batch
                  </button>
                </div>
                <input
                  value={addSearch}
                  onChange={(e) => setAddSearch(e.target.value)}
                  placeholder="Or search students by name, roll number or phone (min 2 characters)…"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
                {searching ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : candidates.length > 0 ? (
                  <div className="max-h-40 overflow-auto rounded-lg border border-border">
                    {candidates.map((c) => (
                      <label key={c.user_id} className="flex cursor-pointer items-center gap-2 border-b border-border px-3 py-1.5 text-xs last:border-0 hover:bg-muted/30">
                        <input
                          type="checkbox"
                          checked={picked.has(c.user_id)}
                          onChange={(e) =>
                            setPicked((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(c.user_id); else next.delete(c.user_id);
                              return next;
                            })
                          }
                        />
                        <span className="font-medium text-foreground">{c.full_name ?? "—"}</span>
                        <span className="text-muted-foreground">{c.roll_number ?? ""} {c.phone ?? ""}</span>
                      </label>
                    ))}
                  </div>
                ) : addSearch.trim().length >= 2 ? (
                  <p className="text-xs text-muted-foreground">No matching students outside this course.</p>
                ) : null}
                {picked.size > 0 && (
                  <button
                    onClick={() => enrollUsers(Array.from(picked))}
                    disabled={adding}
                    className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    {adding ? "Adding…" : `Add ${picked.size} selected`}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="p-4 border-b border-border">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name, roll number, phone or centre..."
              className="w-full rounded-xl border border-border bg-background py-2 pl-10 pr-4 text-sm outline-none focus:border-primary"
            />
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          {loading ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No students enrolled in this course yet.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted/60">
                <tr className="border-b border-border">
                  <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Name</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Roll</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Class</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Batch</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Centre</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Phone</th>
                  <th className="px-4 py-2 text-center text-xs font-semibold text-muted-foreground">Progress</th>
                  <th className="px-4 py-2 text-center text-xs font-semibold text-muted-foreground">Status</th>
                  <th className="px-4 py-2 text-center text-xs font-semibold text-muted-foreground">Action</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r) => (
                  <tr key={r.enrollment_id} className="border-b border-border last:border-0 hover:bg-muted/30">
                    <td className="px-4 py-2 font-medium text-foreground">{r.full_name ?? "—"}</td>
                    <td className="px-4 py-2 text-xs text-muted-foreground">{r.roll_number ?? "—"}</td>
                    <td className="px-4 py-2 text-xs text-muted-foreground">{r.class_level ?? "—"}</td>
                    <td className="px-4 py-2 text-xs text-muted-foreground">{r.batch_label ?? "—"}</td>
                    <td className="px-4 py-2 text-xs text-muted-foreground">{r.centre_name ?? "—"}</td>
                    <td className="px-4 py-2 text-xs text-muted-foreground">{r.phone ?? "—"}</td>
                    <td className="px-4 py-2 text-center text-xs">{r.progress_percent ?? 0}%</td>
                    <td className="px-4 py-2 text-center">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          r.is_active ? "bg-secondary/20 text-secondary" : "bg-amber-500/20 text-amber-600"
                        }`}
                      >
                        {r.is_active ? "Active" : "Suspended"}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-center">
                      {canManage ? (
                        <button
                          onClick={() => toggleAccess(r)}
                          disabled={busyId === r.enrollment_id}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                            r.is_active
                              ? "bg-amber-500/10 text-amber-600 hover:bg-amber-500/20"
                              : "bg-secondary/10 text-secondary hover:bg-secondary/20"
                          }`}
                        >
                          {busyId === r.enrollment_id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : r.is_active ? (
                            <ShieldOff className="h-3 w-3" />
                          ) : (
                            <ShieldCheck className="h-3 w-3" />
                          )}
                          {r.is_active ? "Suspend" : "Resume"}
                        </button>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border p-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <label htmlFor="course-students-page-size">Show</label>
            <select
              id="course-students-page-size"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground"
            >
              {TABLE_PAGE_SIZE_OPTIONS.map((n) => (
                <option key={n} value={n}>{n === TABLE_PAGE_SIZE_ALL ? "All" : n}</option>
              ))}
            </select>
            <span>entries</span>
            {filtered.length > 0 && (
              <span className="hidden sm:inline">· {(currentPage - 1) * size + 1}–{Math.min(currentPage * size, filtered.length)} of {filtered.length}</span>
            )}
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                disabled={currentPage === 1}
                aria-label="Previous page"
                className="rounded-md p-1 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-xs">Page {currentPage} of {totalPages}</span>
              <button
                onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                disabled={currentPage === totalPages}
                aria-label="Next page"
                className="rounded-md p-1 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg bg-muted px-4 py-2 text-sm font-semibold hover:bg-muted/80"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default AdminCourseStudentsDialog;
