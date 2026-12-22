import { useEffect, useMemo, useState, useCallback } from "react";
import { Search, Download, X, ChevronLeft, ChevronRight, Loader2, Trash2, Save, Mail, GraduationCap, UserPlus, Upload, KeyRound, Copy, Check } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { extractEdgeFunctionError } from "@/lib/edgeFunctionError";
import { checkRollAvailable, exampleRoll, normalizeRoll, validateRollShape } from "@/lib/rollNumber";
import { useAuth } from "@/context/AuthContext";
import { useCenterAdmin } from "@/hooks/useCenterAdmin";
import { scopeQueryToCentre } from "@/lib/centreScope";
import { filterBatchesForCentre, type BatchVisibility } from "@/lib/batchVisibility";
import useDebouncedValue from "@/hooks/useDebouncedValue";
import BulkCsvDialog, { type BulkServerResult } from "@/components/BulkCsvDialog";
import TablePagination from "@/components/TablePagination";
import { TABLE_PAGE_SIZE_ALL } from "@/lib/tablePageSize";
import { fetchStaffUserIds, supabaseErrorMessage } from "@/lib/studentListQuery";
import PendingSignupsPanel from "@/components/admin/PendingSignupsPanel";

type StudentRow = {
  user_id: string;
  full_name: string | null;
  father_name: string | null;
  phone: string | null;
  parent_phone: string | null;
  avatar_url: string | null;
  country: string | null;
  city: string | null;
  target_exam: string | null;
  class_level: string | null;
  goal: string | null;
  plan: string;
  is_suspended: boolean;
  onboarding_completed: boolean;
  created_at: string;
  email?: string | null;
  roll_number: string | null;
  dob: string | null;
  centre_id?: string | null;
  centre_name?: string | null;
  /** Deprecated primary batch (profiles.batch_id) — membership lives in batch_ids. */
  batch_id?: string | null;
  batch_ids?: string[];
  batch_name?: string | null;
  batch_label?: string | null;
  cbt_password_set_at?: string | null;
};

type CentreLite = { id: string; city: string; area: string | null; slug: string; is_hq?: boolean; roll_prefix?: string | null };
type BatchLite = { id: string; name: string; code: string | null; centre_id: string | null; visibility: BatchVisibility };
type CourseLite = { id: string; name: string };

const STREAM_OPTIONS = ["JEE", "NEET", "Foundation", "Olympiad"];
const CLASS_OPTIONS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "Dropper"];

const errorMessage = (e: unknown) => supabaseErrorMessage(e);

const centreLabel = (c: { city: string; area: string | null }) =>
  c.area ? `${c.city} — ${c.area}` : c.city;


const exportCsv = (rows: StudentRow[]) => {
  const header = [
    "Roll No", "Student Name", "Father's Name", "Contact No.", "Parent No.",
    "DOB", "Stream", "Class", "Batch", "Centre", "Email", "Plan", "Joined",
  ];
  const lines = rows.map((u) =>
    [
      u.roll_number ?? "", u.full_name ?? "", u.father_name ?? "",
      u.phone ?? "", u.parent_phone ?? "",
      u.dob ?? "", u.target_exam ?? "", u.class_level ?? "",
      u.batch_name ?? u.batch_label ?? "", u.centre_name ?? "",
      u.email ?? "", u.plan,
      new Date(u.created_at).toISOString(),
    ]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(","),
  );
  const csv = [header.join(","), ...lines].join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `students-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
};

const PLAN_OPTIONS = ["Free", "Pro", "Elite"];

function CoursesMultiSelect({
  label,
  courses,
  value,
  onChange,
  placeholder = "Select courses...",
  searchPlaceholder = "Search courses...",
  emptyText = "No courses found",
}: {
  label: string;
  courses: CourseLite[];
  value: string[];
  onChange: (ids: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const selectedSet = new Set(value);
  const filtered = courses.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: string) => {
    if (selectedSet.has(id)) onChange(value.filter((v) => v !== id));
    else onChange([...value, id]);
  };
  const selectedNames = courses.filter((c) => selectedSet.has(c.id)).map((c) => c.name);
  return (
    <div className="text-xs font-semibold text-muted-foreground space-y-1">
      <div className="flex items-center justify-between">
        <span>{label}</span>
        <span className="text-[10px] text-muted-foreground">{value.length} selected</span>
      </div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full text-left rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary hover:bg-muted/40"
      >
        {selectedNames.length
          ? selectedNames.slice(0, 3).join(", ") + (selectedNames.length > 3 ? ` +${selectedNames.length - 3} more` : "")
          : placeholder}
      </button>
      {open && (
        <div className="rounded-lg border border-border bg-background p-2 max-h-56 overflow-y-auto space-y-1">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs outline-none focus:border-primary"
          />
          {filtered.length === 0 && (
            <div className="text-[11px] text-muted-foreground px-2 py-1">{emptyText}</div>
          )}
          {filtered.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-xs font-medium text-foreground px-2 py-1 rounded hover:bg-muted/50 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedSet.has(c.id)}
                onChange={() => toggle(c.id)}
              />
              <span className="truncate">{c.name}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function BatchesMultiSelect({
  batches,
  value,
  onChange,
}: {
  batches: BatchLite[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const selectedSet = new Set(value);
  const filtered = batches.filter((b) =>
    b.name.toLowerCase().includes(q.trim().toLowerCase()) ||
    (b.code && b.code.toLowerCase().includes(q.trim().toLowerCase()))
  );
  const toggle = (id: string) => {
    if (selectedSet.has(id)) onChange(value.filter((v) => v !== id));
    else onChange([...value, id]);
  };
  const selectedNames = batches.filter((b) => selectedSet.has(b.id)).map((b) => b.name);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="rounded-lg border border-border bg-background py-2 px-3 text-sm text-foreground outline-none focus:border-primary hover:bg-muted/40 min-w-[160px] text-left"
      >
        {selectedNames.length
          ? selectedNames.slice(0, 2).join(", ") + (selectedNames.length > 2 ? ` +${selectedNames.length - 2}` : "")
          : "All Batches"}
      </button>
      {open && (
        <div className="absolute z-20 mt-1 w-64 rounded-lg border border-border bg-background p-2 max-h-56 overflow-y-auto space-y-1 shadow-lg">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search batches…"
            className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs outline-none focus:border-primary"
          />
          {filtered.length === 0 && (
            <div className="text-[11px] text-muted-foreground px-2 py-1">No batches found</div>
          )}
          {filtered.map((b) => (
            <label key={b.id} className="flex items-center gap-2 text-xs font-medium text-foreground px-2 py-1 rounded hover:bg-muted/50 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedSet.has(b.id)}
                onChange={() => toggle(b.id)}
              />
              <span className="truncate">{b.name}{b.code ? ` (${b.code})` : ""}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * user_id -> batch ids from student_batches (the multi-batch source of truth).
 * Fetched whole and paged because the student list itself is filtered
 * client-side; RLS already limits a centre admin to their own students.
 */
async function fetchBatchMemberships(): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("student_batches")
      .select("user_id, batch_id")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    const chunk = (data ?? []) as { user_id: string; batch_id: string }[];
    chunk.forEach((r) => map.set(r.user_id, [...(map.get(r.user_id) ?? []), r.batch_id]));
    if (chunk.length < 1000) break;
    from += 1000;
  }
  return map;
}

/** A student matches the batch filter when ANY of their batches is selected. */
const inBatchFilter = (ids: string[] | undefined, filter: string[]) =>
  !filter.length || (ids ?? []).some((id) => filter.includes(id));

const batchNames = (ids: string[] | undefined, batchMap: Map<string, string>) => {
  const names = (ids ?? []).map((id) => batchMap.get(id)).filter((n): n is string => !!n);
  return names.length ? names.join(", ") : null;
};

const AdminStudentsPage = () => {
  const { isCenterAdmin } = useAuth();
  const { primaryCenterId, primaryCenter, loading: centerAdminLoading } = useCenterAdmin();
  const myCentreLabel = primaryCenter ? centreLabel(primaryCenter) : "";

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [rows, setRows] = useState<StudentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [drawer, setDrawer] = useState<StudentRow | null>(null);
  const [edit, setEdit] = useState<Partial<StudentRow>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<StudentRow | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0 });
  const [centres, setCentres] = useState<CentreLite[]>([]);
  const [batches, setBatches] = useState<BatchLite[]>([]);
  const [courses, setCourses] = useState<CourseLite[]>([]);
  const [centreFilter, setCentreFilter] = useState<string>(""); // "", "none", or centre id
  const [classFilter, setClassFilter] = useState<string>(""); // "", or class level
  const [batchFilter, setBatchFilter] = useState<string[]>([]); // selected batch ids
  const [bulkOpen, setBulkOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addSaving, setAddSaving] = useState(false);
  const emptyAdd = {
    roll_number: "", full_name: "", father_name: "", phone: "", parent_phone: "",
    dob: "", target_exam: "", class_level: "", batch_id: "", centre: "",
  };
  const [addForm, setAddForm] = useState<Record<string, string>>(emptyAdd);
  // Live roll-number feedback in the Add Student form.
  const [rollCheck, setRollCheck] = useState<{ state: "idle" | "checking" | "ok" | "bad"; message?: string }>({ state: "idle" });
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});
  const [addCourseIds, setAddCourseIds] = useState<string[]>([]);
  const [editCourseIds, setEditCourseIds] = useState<string[]>([]);
  const [editBatchIds, setEditBatchIds] = useState<string[]>([]);

  // CBT password management
  const [pwdBulkOpen, setPwdBulkOpen] = useState(false);
  const [pwdBulkOverwrite, setPwdBulkOverwrite] = useState(false);
  const [pwdBulkRunning, setPwdBulkRunning] = useState(false);
  const [pwdBulkResults, setPwdBulkResults] = useState<Array<{
    user_id: string; roll_number: string | null; full_name: string | null;
    centre: string | null; batch: string | null; password: string | null; status: string;
  }> | null>(null);
  const [pwdReset, setPwdReset] = useState<{ user_id: string; full_name: string | null } | null>(null);
  const [pwdResetValue, setPwdResetValue] = useState("");
  const [pwdResetRunning, setPwdResetRunning] = useState(false);
  const [pwdResetResult, setPwdResetResult] = useState<string | null>(null);
  const [copiedPwd, setCopiedPwd] = useState<string | null>(null);
  const [pwdBulkProgress, setPwdBulkProgress] = useState({ done: 0, total: 0 });

  const copyToClipboard = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedPwd(val);
      setTimeout(() => setCopiedPwd((c) => (c === val ? null : c)), 1500);
    } catch { /* ignore */ }
  };

  const fetchAllFilteredStudentIds = async (): Promise<string[]> => {
    const staffIds = new Set(await fetchStaffUserIds());
    const effectiveCentreFilter = isCenterAdmin ? (primaryCenterId || "none") : centreFilter;

    // Unapproved self-signups live in the Users list until approved.
    let q = supabase.from("profiles").select("user_id").eq("approval_status", "approved");
    if (isCenterAdmin && primaryCenterId) {
      const centreBatchIds = batches
        .filter((b) => b.centre_id === primaryCenterId)
        .map((b) => b.id);
      q = centreBatchIds.length
        ? q.or(`centre_id.eq.${primaryCenterId},and(centre_id.is.null,batch_id.in.(${centreBatchIds.join(",")}))`)
        : q.eq("centre_id", primaryCenterId);
    } else if (effectiveCentreFilter === "none") q = q.is("centre_id", null);
    else if (effectiveCentreFilter) q = q.eq("centre_id", effectiveCentreFilter);
    if (debouncedSearch.trim()) {
      const s = debouncedSearch.trim();
      q = q.or(`full_name.ilike.%${s}%,phone.ilike.%${s}%,city.ilike.%${s}%,target_exam.ilike.%${s}%,roll_number.ilike.%${s}%`);
    }
    if (classFilter) q = q.eq("class_level", classFilter);
    const memberships = batchFilter.length ? await fetchBatchMemberships() : null;

    const all: string[] = [];
    let from = 0;
    while (true) {
      const { data, error } = await q.range(from, from + 999);
      if (error) throw error;
      const chunk = (data ?? []) as { user_id: string }[];
      chunk.forEach((r) => {
        if (staffIds.has(r.user_id)) return;
        if (memberships && !inBatchFilter(memberships.get(r.user_id), batchFilter)) return;
        all.push(r.user_id);
      });
      if (chunk.length < 1000) break;
      from += 1000;
    }
    return all;
  };

  const runBulkGenerate = async (scope: "selected" | "filtered") => {
    let ids: string[] = [];
    try {
      if (scope === "selected") ids = selected.slice();
      else ids = await fetchAllFilteredStudentIds();
    } catch (e: unknown) {
      toast.error("Failed to gather students", { description: errorMessage(e) });
      return;
    }
    if (!ids.length) { toast.error("No students to process"); return; }
    setPwdBulkRunning(true);
    setPwdBulkResults(null);
    setPwdBulkProgress({ done: 0, total: ids.length });
    try {
      const CHUNK = 20;
      const all: NonNullable<typeof pwdBulkResults> = [];
      let generated = 0;
      let skipped = 0;
      let failed = 0;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const slice = ids.slice(i, i + CHUNK);
        const excludePasswords = all.map((r) => r.password).filter((p): p is string => !!p);
        try {
          const { data, error } = await supabase.functions.invoke("admin-bulk-cbt-passwords", {
            body: { user_ids: slice, overwrite: pwdBulkOverwrite, exclude_passwords: excludePasswords },
          });
          if (error) throw error;
          const res = (data?.results ?? []) as NonNullable<typeof pwdBulkResults>;
          all.push(...res);
          generated += Number(data?.generated ?? 0);
          skipped += Number(data?.skipped ?? 0);
          failed += Number(data?.errors ?? res.filter((r) => r.status !== "generated" && r.status !== "skipped_existing").length);
        } catch (chunkErr: unknown) {
          failed += slice.length;
          all.push(...slice.map((user_id) => ({
            user_id,
            roll_number: null,
            full_name: null,
            centre: null,
            batch: null,
            password: null,
            status: `error: ${errorMessage(chunkErr)}`,
          })));
        }
        setPwdBulkProgress({ done: Math.min(i + slice.length, ids.length), total: ids.length });
        setPwdBulkResults(all.slice());
      }
      const parts = [`Generated ${generated}`];
      if (skipped) parts.push(`skipped ${skipped} (already had a password)`);
      if (failed) parts.push(`${failed} failed`);
      if (failed) toast.error(parts.join(" · "));
      else toast.success(parts.join(" · "));
      load();
    } catch (e: unknown) {
      toast.error("Bulk generate failed", { description: errorMessage(e) });
    } finally {
      setPwdBulkRunning(false);
    }
  };

  const downloadPwdCsv = () => {
    if (!pwdBulkResults?.length) return;
    const header = ["Roll No", "Student Name", "Centre", "Batch", "Password", "Status"];
    const body = pwdBulkResults.map((r) =>
      [r.roll_number ?? "", r.full_name ?? "", r.centre ?? "", r.batch ?? "", r.password ?? "", r.status ?? ""]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")
    );
    const csv = [header.join(","), ...body].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cbt-credentials-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const runResetPassword = async () => {
    if (!pwdReset) return;
    setPwdResetRunning(true);
    setPwdResetResult(null);
    try {
      const body: Record<string, unknown> = { user_id: pwdReset.user_id };
      if (pwdResetValue.trim()) body.password = pwdResetValue.trim();
      const { data, error } = await supabase.functions.invoke("admin-set-cbt-password", { body });
      if (error) throw error;
      setPwdResetResult((data as { password: string }).password);
      toast.success("Password updated");
      load();
    } catch (e: unknown) {
      toast.error("Reset failed", { description: errorMessage(e) });
    } finally {
      setPwdResetRunning(false);
    }
  };


  const addCentre = centres.find((c) =>
    isCenterAdmin ? c.id === primaryCenterId : centreLabel(c) === addForm.centre,
  ) ?? null;

  const verifyAddRoll = async () => {
    const roll = normalizeRoll(addForm.roll_number);
    if (!roll) return setRollCheck({ state: "idle" });
    const shapeErr = validateRollShape(roll, addCentre?.is_hq ? null : (addCentre?.roll_prefix ?? null));
    if (shapeErr) return setRollCheck({ state: "bad", message: shapeErr });
    setRollCheck({ state: "checking" });
    const res = await checkRollAvailable(roll, addCentre?.id ?? null);
    setRollCheck(res.ok ? { state: "ok", message: "Roll number is available" } : { state: "bad", message: res.message });
  };

  const submitAddStudent = async () => {
    const finalCentre = (isCenterAdmin && primaryCenter) ? centreLabel(primaryCenter) : addForm.centre;
    // A franchise centre with a roll prefix auto-assigns when the roll is left blank.
    const rollOptional = !!addCentre && !addCentre.is_hq && !!addCentre.roll_prefix;
    const required: Array<[string, string, string]> = [
      ...(rollOptional ? [] : [["roll_number", "Roll No", addForm.roll_number] as [string, string, string]]),
      ["full_name", "Student Name", addForm.full_name],
      ["father_name", "Father's Name", addForm.father_name],
      ["dob", "DOB", addForm.dob],
      ["target_exam", "Stream", addForm.target_exam],
      ["class_level", "Class", addForm.class_level],
      ["centre", "Centre", finalCentre],
    ];
    const nextErrors = Object.fromEntries(required.filter(([, , value]) => !value.trim()).map(([key, label]) => [key, `${label} is required`]));
    if (Object.keys(nextErrors).length) {
      setAddErrors(nextErrors);
      return toast.error("Complete the required student details");
    }
    const shapeErr = validateRollShape(addForm.roll_number, addCentre?.is_hq ? null : (addCentre?.roll_prefix ?? null));
    if (shapeErr) {
      setAddErrors({ roll_number: shapeErr });
      return toast.error("Invalid roll number", { description: shapeErr });
    }
    setAddErrors({});
    setAddSaving(true);
    try {
      const row: Record<string, string | string[] | null> = {};
      Object.entries(addForm).forEach(([k, v]) => { row[k] = v.trim() === "" ? null : v.trim(); });
      row.centre = finalCentre;
      row.roll_number = normalizeRoll(addForm.roll_number);
      if (addCourseIds.length) row.course_ids = addCourseIds;
      const { data: { session } } = await supabase.auth.getSession();
      const headers: Record<string, string> = session?.access_token
        ? { Authorization: `Bearer ${session.access_token}` }
        : {};
      const { data, error } = await supabase.functions.invoke("bulk-import", {
        body: { kind: "students", rows: [row], dry_run: false },
        headers,
      });
      if (error) throw new Error(error.message);
      const res = data as BulkServerResult;
      if (res.errors > 0) {
        throw new Error(res.results.find((r) => !r.ok)?.error || "Failed to add student");
      }
      toast.success("Student added");
      setAddOpen(false);
      setAddForm(emptyAdd);
      setAddErrors({});
      setRollCheck({ state: "idle" });
      setAddCourseIds([]);
      load();
    } catch (e: unknown) {
      toast.error("Add failed", { description: errorMessage(e) });
    } finally {
      setAddSaving(false);
    }
  };

  // primaryCenter loads asynchronously; if "Add Student" was opened before it
  // resolved, backfill the locked centre once it's available.
  useEffect(() => {
    if (isCenterAdmin && addOpen && myCentreLabel && !addForm.centre) {
      setAddForm((s) => ({ ...s, centre: myCentreLabel }));
    }
  }, [isCenterAdmin, addOpen, myCentreLabel, addForm.centre]);

  useEffect(() => {
    // Wait for the centre to resolve so a centre admin never briefly gets the
    // unscoped batch/course lists (batch codes repeat across centres).
    if (isCenterAdmin && centerAdminLoading) return;
    const scopeCentreId = isCenterAdmin ? primaryCenterId : null;
    (async () => {
      const [{ data: cs }, { data: bs }, { data: crs }] = await Promise.all([
        supabase.from("centres").select("id, city, area, slug, is_hq, roll_prefix").order("city"),
        // Visibility (global / centre_specific / disabled) replaces the old
        // centre_id-only OR-filter — see batchVisibility.ts.
        supabase.from("course_batches").select("id, name, code, centre_id, visibility").order("name"),
        scopeQueryToCentre(supabase.from("courses").select("id, name"), scopeCentreId, { globalFlagColumn: "is_global" }).order("name"),
      ]);
      setCentres((cs as CentreLite[]) ?? []);
      setBatches(await filterBatchesForCentre((bs as BatchLite[]) ?? [], scopeCentreId));
      setCourses((crs as CourseLite[]) ?? []);
    })();
  }, [isCenterAdmin, centerAdminLoading, primaryCenterId]);

  const load = useCallback(async () => {
    if (isCenterAdmin && centerAdminLoading) {
      return;
    }
    setLoading(true);
    try {
      const staffIds = new Set(await fetchStaffUserIds());
      const effectiveCentreFilter = isCenterAdmin ? (primaryCenterId || "none") : centreFilter;

        let query = supabase
          .from("profiles")
        .select(
          "user_id, full_name, father_name, phone, parent_phone, avatar_url, country, city, target_exam, class_level, goal, plan, is_suspended, onboarding_completed, created_at, roll_number, dob, centre_id, batch_id, batch_label, cbt_password_set_at"
          )
          // Incomplete phone-OTP placeholders have no name and are not
          // students. Filtering them in PostgREST avoids a second, oversized
          // user_roles lookup for every profile in the database.
          .not("full_name", "is", null)
          // Unapproved self-signups live in the Users list until approved.
          .eq("approval_status", "approved")
          .order("created_at", { ascending: false });
      if (isCenterAdmin && primaryCenterId) {
        const centreBatchIds = batches
          .filter((b) => b.centre_id === primaryCenterId)
          .map((b) => b.id);
        query = centreBatchIds.length
          ? query.or(`centre_id.eq.${primaryCenterId},and(centre_id.is.null,batch_id.in.(${centreBatchIds.join(",")}))`)
          : query.eq("centre_id", primaryCenterId);
      } else if (effectiveCentreFilter === "none") query = query.is("centre_id", null);
      else if (effectiveCentreFilter) query = query.eq("centre_id", effectiveCentreFilter);

      if (debouncedSearch.trim()) {
        const s = debouncedSearch.trim();
        query = query.or(`full_name.ilike.%${s}%,phone.ilike.%${s}%,city.ilike.%${s}%,target_exam.ilike.%${s}%,roll_number.ilike.%${s}%`);
      }
      if (classFilter) query = query.eq("class_level", classFilter);
      const memberships = await fetchBatchMemberships();
      const fetched: StudentRow[] = [];
      let cursor = 0;
      while (true) {
        const { data, error } = await query.range(cursor, cursor + 999);
        if (error) throw error;
        const chunk = (data ?? []) as StudentRow[];
        fetched.push(...chunk);
        if (chunk.length < 1000) break;
        cursor += 1000;
      }

      fetched.forEach((r) => { r.batch_ids = memberships.get(r.user_id) ?? []; });
      const filtered = fetched.filter((r) => !!r.full_name?.trim() && !staffIds.has(r.user_id) && inBatchFilter(r.batch_ids, batchFilter));
      const size = pageSize === TABLE_PAGE_SIZE_ALL ? filtered.length || 1 : pageSize;
      const from = pageSize === TABLE_PAGE_SIZE_ALL ? 0 : page * size;
      const baseRows = pageSize === TABLE_PAGE_SIZE_ALL ? filtered : filtered.slice(from, from + size);
      const centreMap = new Map(centres.map((c) => [c.id, centreLabel(c)]));
      const batchMap = new Map(batches.map((b) => [b.id, b.name]));
      baseRows.forEach((r) => {
        r.centre_name = r.centre_id ? centreMap.get(r.centre_id) ?? null : null;
        r.batch_name = batchNames(r.batch_ids, batchMap);
      });

      // Fetch emails via edge function for visible rows
      let emails: Record<string, string | null> = {};
      if (baseRows.length) {
        const { data: emailData } = await supabase.functions.invoke("manage-student", {
          body: { action: "get_emails", user_ids: baseRows.map((r) => r.user_id) },
        });
        emails = emailData?.emails ?? {};
      }
      setRows(baseRows.map((r) => ({ ...r, email: emails[r.user_id] ?? null })));
      setTotal(filtered.length);
    } catch (e: unknown) {
      toast.error("Failed to load students", { description: errorMessage(e) });
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, page, pageSize, centreFilter, classFilter, batchFilter, centres, batches, isCenterAdmin, centerAdminLoading, primaryCenterId]);

  useEffect(() => {
    load();
  }, [load]);

  // Realtime: refresh when profiles or roles change
  useEffect(() => {
    const ch = supabase
      .channel("admin-students-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "user_roles" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load]);

  const totalPages = pageSize === TABLE_PAGE_SIZE_ALL ? 1 : Math.max(1, Math.ceil(total / pageSize));
  const allSelected = useMemo(() => rows.length > 0 && rows.every((r) => selected.includes(r.user_id)), [rows, selected]);

  const openDrawer = async (u: StudentRow) => {
    setDrawer(u);
    setEdit({
      roll_number: u.roll_number ?? "",
      full_name: u.full_name ?? "",
      father_name: u.father_name ?? "",
      phone: u.phone ?? "",
      parent_phone: u.parent_phone ?? "",
      dob: u.dob ?? "",
      target_exam: u.target_exam ?? "",
      class_level: u.class_level ?? "",
      centre_id: u.centre_id ?? "",
      city: u.city ?? "",
      country: u.country ?? "",
    });
    setEditCourseIds([]);
    // Seed from the list row so saving before the fetch below lands can never
    // drop an existing batch, then refresh from the source of truth.
    setEditBatchIds(u.batch_ids ?? (u.batch_id ? [u.batch_id] : []));
    const [{ data: er }, { data: sb, error: sbErr }] = await Promise.all([
      supabase
        .from("enrollments")
        .select("course_id")
        .eq("user_id", u.user_id)
        .eq("is_active", true),
      supabase
        .from("student_batches")
        .select("batch_id")
        .eq("user_id", u.user_id)
        .order("created_at", { ascending: true }),
    ]);
    setEditCourseIds(((er ?? []) as Array<{ course_id: string }>).map((r) => r.course_id));
    if (!sbErr && sb) setEditBatchIds((sb as Array<{ batch_id: string }>).map((r) => r.batch_id));
  };

  const saveEdit = async () => {
    if (!drawer) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { action: "update", user_id: drawer.user_id };
      Object.entries(edit).forEach(([k, v]) => {
        payload[k] = typeof v === "string" && v.trim() === "" ? null : v;
      });
      payload.course_ids = editCourseIds;
      // Full membership set; manage-student derives the primary batch_id.
      payload.batch_ids = editBatchIds;
      const { data: updData, error } = await supabase.functions.invoke("manage-student", { body: payload });
      if (error) throw new Error(await extractEdgeFunctionError(error, updData, "Update failed"));
      toast.success("Student updated");
      setDrawer(null);
      load();
    } catch (e: unknown) {
      toast.error("Update failed", { description: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  const toggleSuspend = async (u: StudentRow) => {
    const { error } = await supabase.from("profiles").update({ is_suspended: !u.is_suspended }).eq("user_id", u.user_id);
    if (error) return toast.error(error.message);
    toast.success(u.is_suspended ? "Student unsuspended" : "Student suspended");
    setDrawer(null);
    load();
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const { error } = await supabase.functions.invoke("manage-student", {
        body: { action: "delete", user_id: confirmDelete.user_id },
      });
      if (error) throw error;
      toast.success("Student deleted");
      setConfirmDelete(null);
      setDrawer(null);
      setSelected((s) => s.filter((id) => id !== confirmDelete.user_id));
      load();
    } catch (e: unknown) {
      toast.error("Delete failed", { description: errorMessage(e) });
    } finally {
      setDeleting(false);
    }
  };

  const exportSelected = async () => {
    if (selected.length) {
      const target = rows.filter((r) => selected.includes(r.user_id));
      if (!target.length) return toast.error("Nothing to export");
      return exportCsv(target);
    }
    const tId = toast.loading("Preparing export…");
    try {
      const staffIds = new Set(await fetchStaffUserIds());
      const effectiveCentreFilter = isCenterAdmin ? (primaryCenterId || "none") : centreFilter;

      let q = supabase
        .from("profiles")
        .select("user_id, full_name, father_name, phone, parent_phone, avatar_url, country, city, target_exam, class_level, goal, plan, is_suspended, onboarding_completed, created_at, roll_number, dob, centre_id, batch_id, batch_label")
        .order("created_at", { ascending: false });
      if (isCenterAdmin && primaryCenterId) {
        const centreBatchIds = batches
          .filter((b) => b.centre_id === primaryCenterId)
          .map((b) => b.id);
        q = centreBatchIds.length
          ? q.or(`centre_id.eq.${primaryCenterId},and(centre_id.is.null,batch_id.in.(${centreBatchIds.join(",")}))`)
          : q.eq("centre_id", primaryCenterId);
      } else if (effectiveCentreFilter === "none") q = q.is("centre_id", null);
      else if (effectiveCentreFilter) q = q.eq("centre_id", effectiveCentreFilter);
      if (debouncedSearch.trim()) {
        const s = debouncedSearch.trim();
        q = q.or(`full_name.ilike.%${s}%,phone.ilike.%${s}%,city.ilike.%${s}%,target_exam.ilike.%${s}%,roll_number.ilike.%${s}%`);
      }
      if (classFilter) q = q.eq("class_level", classFilter);
      const memberships = await fetchBatchMemberships();
      const fetched: StudentRow[] = [];
      let from = 0;
      while (true) {
        const { data, error } = await q.range(from, from + 999);
        if (error) throw error;
        const chunk = (data ?? []) as StudentRow[];
        fetched.push(...chunk);
        if (chunk.length < 1000) break;
        from += 1000;
      }
      fetched.forEach((r) => { r.batch_ids = memberships.get(r.user_id) ?? []; });
      const all = fetched.filter((r) => !staffIds.has(r.user_id) && inBatchFilter(r.batch_ids, batchFilter));
      if (!all.length) { toast.dismiss(tId); return toast.error("Nothing to export"); }

      const centreMap = new Map(centres.map((c) => [c.id, centreLabel(c)]));
      const batchMap = new Map(batches.map((b) => [b.id, b.name]));
      all.forEach((r) => {
        r.centre_name = r.centre_id ? centreMap.get(r.centre_id) ?? null : null;
        r.batch_name = batchNames(r.batch_ids, batchMap);
      });

      // Fetch emails in batches
      const emails: Record<string, string | null> = {};
      for (let i = 0; i < all.length; i += 200) {
        const ids = all.slice(i, i + 200).map((r) => r.user_id);
        const { data: emailData } = await supabase.functions.invoke("manage-student", {
          body: { action: "get_emails", user_ids: ids },
        });
        Object.assign(emails, emailData?.emails ?? {});
      }
      const withEmails = all.map((r) => ({ ...r, email: emails[r.user_id] ?? null }));
      toast.dismiss(tId);
      if (!withEmails.length) return toast.error("Nothing to export");
      exportCsv(withEmails);
      toast.success(`Exported ${withEmails.length} students`);
    } catch (e: unknown) {
      toast.dismiss(tId);
      toast.error("Export failed", { description: errorMessage(e) });
    }
  };

  const doBulkDelete = async () => {
    if (!selected.length) return;
    setBulkDeleting(true);
    setBulkProgress({ done: 0, total: selected.length });
    let ok = 0;
    const failed: { user_id: string; reason: string }[] = [];
    for (const user_id of selected) {
      let lastErr: unknown = null;
      // A stale session token intermittently fails the platform's own JWT check
      // ("unrecognized JWT kid") mid-loop, so refresh once and retry before giving up.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const { error } = await supabase.functions.invoke("manage-student", {
            body: { action: "delete", user_id },
          });
          if (error) throw error;
          lastErr = null;
          break;
        } catch (e) {
          lastErr = e;
          if (attempt === 0) await supabase.auth.refreshSession().catch(() => { });
        }
      }
      if (lastErr) {
        const reason = lastErr instanceof Error ? lastErr.message : String(lastErr);
        failed.push({ user_id, reason });
        console.error(`Bulk delete failed for ${user_id}:`, lastErr);
      } else {
        ok++;
      }
      setBulkProgress((p) => ({ done: p.done + 1, total: p.total }));
    }
    setBulkDeleting(false);
    setConfirmBulkDelete(false);
    setSelected(failed.map((f) => f.user_id));
    if (failed.length) {
      toast.error(`Deleted ${ok} · ${failed.length} failed`, {
        description: `${failed[0].reason}${failed.length > 1 ? ` (+${failed.length - 1} more, still selected — retry deleting)` : " — still selected, retry deleting"}`,
      });
    } else {
      toast.success(`Deleted ${ok} student${ok === 1 ? "" : "s"}`);
    }
    load();
  };

  // Batches span every centre (each franchise centre has its own standard
  // batches); scope the picker to whichever centre is selected so the list
  // isn't a 500-row wall of same-named batches from other centres.
  const addCentreId = isCenterAdmin
    ? primaryCenterId
    : (centres.find((c) => centreLabel(c) === addForm.centre)?.id ?? null);
  // batches already includes NULL-centre_id (PAN-India) rows courtesy of
  // scopeQueryToCentre — keep them here too, don't drop them with a strict
  // centre_id match.
  const addBatches = addCentreId ? batches.filter((b) => b.centre_id === addCentreId || b.centre_id === null) : batches;
  const editCentreId = isCenterAdmin ? primaryCenterId : (edit.centre_id ?? null);
  const editBatches = editCentreId ? batches.filter((b) => b.centre_id === editCentreId || b.centre_id === null) : batches;
  const editBatchOptions: CourseLite[] = editBatches.map((b) => ({ id: b.id, name: b.code ? `${b.name} · ${b.code}` : b.name }));

  return (
    <div className="p-4 lg:p-6 space-y-4 pb-24 lg:pb-6">
      <div className="flex items-center justify-between flex-wrap gap-3 animate-fade-in-up">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
            <GraduationCap className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-foreground">Students</h1>
            <p className="text-xs text-muted-foreground">{total} total · live data</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { setAddForm(emptyAdd); setAddOpen(true); }}
            className="flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/10"
          >
            <UserPlus className="h-3.5 w-3.5" /> Add Student
          </button>
          <button
            onClick={() => setBulkOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground"
          >
            <Upload className="h-3.5 w-3.5" /> Bulk enrollments
          </button>
          <button
            onClick={() => { setPwdBulkResults(null); setPwdBulkOverwrite(false); setPwdBulkOpen(true); }}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted"
          >
            <KeyRound className="h-3.5 w-3.5" /> CBT Passwords
          </button>
          <button
            onClick={exportSelected}
            className="flex items-center gap-1.5 rounded-lg bg-[#0F1729] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0F1729]/90 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Export {selected.length ? `(${selected.length})` : "All"}
          </button>
        </div>
      </div>

      {/* Centre admins approve self-signups for their centre here (admins use Users → Pending approval). */}
      {isCenterAdmin && primaryCenterId && (
        <PendingSignupsPanel centreId={primaryCenterId} onDecided={() => { void load(); }} />
      )}

      <BulkCsvDialog
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk import students"
        description="Upload a CSV/XLSX with one row per student. Existing students (matched by roll number or phone) are updated; new students are created automatically. Centre is matched by city name."
        fileBase="students"
        fields={(() => {
          const base = [
            { key: "roll_number", label: "Roll No", required: true, example: "1001" },
            { key: "full_name", label: "Student Name", required: true, example: "Aviral Singh" },
            { key: "father_name", label: "Father's Name", required: true, example: "Ashok Kumar Singh" },
            { key: "phone", label: "Contact No.", example: "7857852344" },
            { key: "parent_phone", label: "Parent No.", example: "7909075201" },
            { key: "dob", label: "DOB", required: true, example: "2008-05-12" },
            { key: "target_exam", label: "Stream", required: true, example: "JEE" },
            { key: "class_level", label: "Class", required: true, example: "XI" },
            { key: "batch_code", label: "Batch Code", example: "XI-J1" },
          ];
          if (!isCenterAdmin) {
            base.push({ key: "centre", label: "Centre", required: true, example: "Jamshedpur" });
          }
          return base;
        })()}
        chunkSize={20}
        bulkImport={async (rows, dryRun): Promise<BulkServerResult> => {
          const { data, error } = await supabase.functions.invoke("bulk-import", {
            body: {
              kind: "students",
              rows,
              dry_run: dryRun,
              centre_id: isCenterAdmin ? primaryCenterId : undefined,
            },
          });
          if (error) throw new Error(error.message);
          return data as BulkServerResult;
        }}
        onDone={() => load()}
      />

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-card border border-border shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border p-5">
              <div className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-primary" />
                <h2 className="font-bold">Add Student</h2>
              </div>
              <button onClick={() => !addSaving && setAddOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {([
                { k: "roll_number", l: addCentre && !addCentre.is_hq && addCentre.roll_prefix ? "Roll No (blank = auto)" : "Roll No *", ph: addCentre && !addCentre.is_hq && addCentre.roll_prefix ? `e.g. ${exampleRoll(addCentre.roll_prefix)}` : "1001", type: "text" },
                { k: "full_name", l: "Student Name *", ph: "Aviral Singh", type: "text" },
                { k: "father_name", l: "Father's Name *", ph: "Ashok Kumar Singh", type: "text" },
                { k: "phone", l: "Contact No.", ph: "7857852344", type: "text" },
                { k: "parent_phone", l: "Parent No.", ph: "7909075201", type: "text" },
                { k: "dob", l: "DOB *", ph: "", type: "date" },
                { k: "target_exam", l: "Stream *", ph: "Select stream", type: "select", options: STREAM_OPTIONS },
                { k: "class_level", l: "Class *", ph: "Select class", type: "select", options: CLASS_OPTIONS },
                ...(!isCenterAdmin ? [{ k: "centre", l: "Centre *", ph: "Select centre", type: "select", options: centres.map((c) => centreLabel(c)) }] : []),
              ] as Array<{ k: string; l: string; ph: string; type: string; options?: string[] }>).map((f) => (
                <label key={f.k} className="text-xs font-semibold text-muted-foreground space-y-1">
                  <span>{f.l}</span>
                  {f.k === "centre" && isCenterAdmin ? (
                    <input
                      value={myCentreLabel || "Loading centre…"}
                      disabled
                      readOnly
                      className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-sm text-foreground opacity-80 cursor-not-allowed"
                    />
                  ) : f.type === "select" ? (
                    <select
                      value={addForm[f.k] ?? ""}
                      onChange={(e) => setAddForm((s) => ({ ...s, [f.k]: e.target.value }))}
                      className={`w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary ${addErrors[f.k] ? "border-destructive" : "border-border"}`}
                    >
                      <option value="">{f.ph}</option>
                      {(f.options ?? []).map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={f.type}
                      value={addForm[f.k] ?? ""}
                      onChange={(e) => {
                        setAddForm((s) => ({ ...s, [f.k]: e.target.value }));
                        if (f.k === "roll_number") setRollCheck({ state: "idle" });
                      }}
                      onBlur={f.k === "roll_number" ? verifyAddRoll : undefined}
                      placeholder={f.ph}
                      className={`w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary ${addErrors[f.k] || (f.k === "roll_number" && rollCheck.state === "bad") ? "border-destructive" : "border-border"}`}
                    />
                  )}
                  {f.k === "roll_number" && rollCheck.state !== "idle" && (
                    <span className={`block text-[11px] ${rollCheck.state === "bad" ? "text-destructive" : "text-muted-foreground"}`}>
                      {rollCheck.state === "checking" ? "Checking…" : rollCheck.message}
                    </span>
                  )}
                  {addErrors[f.k] && <span className="block text-[11px] text-destructive">{addErrors[f.k]}</span>}
                </label>
              ))}
              <label className="text-xs font-semibold text-muted-foreground space-y-1">
                <span>Batch</span>
                <select
                  value={addForm.batch_id ?? ""}
                  onChange={(e) => setAddForm((s) => ({ ...s, batch_id: e.target.value }))}
                  disabled={!addCentreId}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary disabled:opacity-50"
                >
                  <option value="">{addCentreId ? "Select batch" : "Select a centre first"}</option>
                  {addBatches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}{b.code ? ` (${b.code})` : ""}</option>
                  ))}
                </select>
              </label>
              <div className="sm:col-span-2">
                <CoursesMultiSelect
                  label="Courses (assign one or more)"
                  courses={courses}
                  value={addCourseIds}
                  onChange={setAddCourseIds}
                />
              </div>
            </div>


            <div className="flex items-center justify-end gap-2 border-t border-border p-4">
              <button
                onClick={() => setAddOpen(false)}
                disabled={addSaving}
                className="rounded-lg border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={submitAddStudent}
                disabled={addSaving || (isCenterAdmin && !primaryCenter)}
                title={isCenterAdmin && !primaryCenter ? "Loading your centre…" : undefined}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {addSaving || (isCenterAdmin && !primaryCenter) ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <UserPlus className="h-3.5 w-3.5" />
                )}
                {addSaving ? "Adding..." : isCenterAdmin && !primaryCenter ? "Loading centre…" : "Add Student"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
            placeholder="Search by name, phone, roll no, city, or target exam..."
            className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
          />
        </div>
        {!isCenterAdmin && (
          <select
            value={centreFilter}
            onChange={(e) => { setCentreFilter(e.target.value); setPage(0); }}
            className="rounded-lg border border-border bg-background py-2 px-3 text-sm outline-none focus:border-primary min-w-[160px]"
          >
            <option value="">All Centres</option>
            <option value="none">No centre assigned</option>
            {centres.map((c) => <option key={c.id} value={c.id}>{centreLabel(c)}</option>)}
          </select>
        )}
        <select
          value={classFilter}
          onChange={(e) => { setClassFilter(e.target.value); setPage(0); }}
          className="rounded-lg border border-border bg-background py-2 px-3 text-sm outline-none focus:border-primary min-w-[140px]"
        >
          <option value="">All Classes</option>
          {CLASS_OPTIONS.map((cls) => <option key={cls} value={cls}>Class {cls}</option>)}
        </select>
        <BatchesMultiSelect
          batches={batches}
          value={batchFilter}
          onChange={(ids) => { setBatchFilter(ids); setPage(0); }}
        />
      </div>



      {selected.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg bg-primary/5 border border-primary/20 p-3 flex-wrap">
          <span className="text-xs font-medium text-foreground">{selected.length} selected</span>
          <button
            onClick={() => exportCsv(rows.filter((r) => selected.includes(r.user_id)))}
            className="rounded-lg bg-background border border-border px-3 py-1 text-[10px] font-medium text-muted-foreground flex items-center gap-1"
          >
            <Download className="h-3 w-3" /> Export CSV
          </button>
          <button
            onClick={() => setConfirmBulkDelete(true)}
            className="rounded-lg bg-destructive px-3 py-1 text-[10px] font-bold text-destructive-foreground flex items-center gap-1 hover:bg-destructive/90"
          >
            <Trash2 className="h-3 w-3" /> Delete selected
          </button>
          <button
            onClick={() => setSelected([])}
            className="rounded-lg bg-background border border-border px-3 py-1 text-[10px] font-medium text-muted-foreground"
          >
            Clear
          </button>

        </div>
      )}

      <div className="rounded-xl border border-border bg-card overflow-hidden animate-fade-in-up">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-background text-muted-foreground border-b border-border">
              <tr>
                <th className="p-3 w-10">
                  <input
                    type="checkbox"
                    className="rounded"
                    checked={allSelected}
                    onChange={(e) => setSelected(e.target.checked ? rows.map((u) => u.user_id) : [])}
                  />
                </th>
                <th className="p-3 text-left font-medium">Roll No</th>
                <th className="p-3 text-left font-medium">Name</th>
                <th className="p-3 text-left font-medium hidden xl:table-cell">Father's Name</th>
                <th className="p-3 text-left font-medium hidden sm:table-cell">Contact</th>
                <th className="p-3 text-left font-medium hidden xl:table-cell">Parent No.</th>
                <th className="p-3 text-left font-medium hidden xl:table-cell">DOB</th>
                <th className="p-3 text-left font-medium hidden lg:table-cell">Stream</th>
                <th className="p-3 text-left font-medium hidden lg:table-cell">Class</th>
                <th className="p-3 text-left font-medium hidden lg:table-cell">Batch</th>
                <th className="p-3 text-left font-medium hidden md:table-cell">Centre</th>
                <th className="p-3 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={12} className="p-10 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-primary" />
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="p-10 text-center text-muted-foreground">No students found.</td>
                </tr>
              ) : (
                rows.map((u) => (
                  <tr
                    key={u.user_id}
                    onClick={() => openDrawer(u)}
                    className="border-b border-border hover:bg-background/50 cursor-pointer"
                  >
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className="rounded"
                        checked={selected.includes(u.user_id)}
                        onChange={(e) =>
                          setSelected(e.target.checked ? [...selected, u.user_id] : selected.filter((id) => id !== u.user_id))
                        }
                      />
                    </td>
                    <td className="p-3 font-mono text-[11px] text-muted-foreground">{u.roll_number || "—"}</td>
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-primary/20 to-accent/20 text-[10px] font-bold text-primary shrink-0 overflow-hidden">
                          {u.avatar_url ? (
                            <img src={u.avatar_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                          ) : (
                            (u.full_name ?? "U").split(" ").map((n) => n[0]).join("").slice(0, 2)
                          )}
                        </div>
                        <span className="font-medium text-foreground truncate">{u.full_name || "Unnamed"}</span>
                      </div>
                    </td>
                    <td className="p-3 hidden xl:table-cell text-muted-foreground truncate max-w-[160px]">{u.father_name || "—"}</td>
                    <td
                      className="p-3 hidden sm:table-cell text-muted-foreground"
                      title={!u.phone && u.parent_phone ? "Parent number shown because the student's contact number is missing" : undefined}
                    >
                      {u.phone || u.parent_phone || "—"}
                    </td>
                    <td className="p-3 hidden xl:table-cell text-muted-foreground">{u.parent_phone || "—"}</td>
                    <td className="p-3 hidden xl:table-cell text-muted-foreground">{u.dob ? new Date(u.dob).toLocaleDateString() : "—"}</td>
                    <td className="p-3 hidden lg:table-cell text-muted-foreground">{u.target_exam || "—"}</td>
                    <td className="p-3 hidden lg:table-cell text-muted-foreground">{u.class_level || "—"}</td>
                    <td className="p-3 hidden lg:table-cell text-muted-foreground truncate max-w-[180px]" title={u.batch_name || undefined}>{u.batch_name || u.batch_label || "—"}</td>
                    <td className="p-3 hidden md:table-cell text-muted-foreground truncate max-w-[140px]">{u.centre_name || "—"}</td>
                    <td className="p-3">
                      <div className="flex flex-col gap-1">
                        {u.is_suspended ? (
                          <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive uppercase w-fit">Suspended</span>
                        ) : (
                          <span className="rounded-full bg-secondary/10 px-2 py-0.5 text-[10px] font-bold text-secondary uppercase w-fit">Active</span>
                        )}
                        {u.cbt_password_set_at ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary uppercase w-fit">
                            <KeyRound className="h-2.5 w-2.5" /> CBT Pwd
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <TablePagination
        page={page + 1}
        totalPages={totalPages}
        total={total}
        pageSize={pageSize}
        onPageChange={(p) => setPage(p - 1)}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(0);
        }}
      />

      {/* Edit Modal */}
      {drawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-card border border-border shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border p-5">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-primary/20 to-accent/20 text-xs font-bold text-primary overflow-hidden shrink-0">
                  {drawer.avatar_url ? (
                    <img src={drawer.avatar_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    (drawer.full_name ?? "U").split(" ").map((n) => n[0]).join("").slice(0, 2)
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="font-bold text-foreground truncate">{drawer.full_name || "Edit Student"}</h2>
                  <p className="text-[11px] text-muted-foreground truncate flex items-center gap-1">
                    <Mail className="h-3 w-3" /> {drawer.email || "No email"}
                  </p>
                </div>
              </div>
              <button onClick={() => !saving && setDrawer(null)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {([
                { k: "roll_number", l: "Roll No", ph: "1001", type: "text" },
                { k: "full_name", l: "Student Name", ph: "Aviral Singh", type: "text" },
                { k: "father_name", l: "Father's Name", ph: "Ashok Kumar Singh", type: "text" },
                { k: "phone", l: "Contact No.", ph: "7857852344", type: "text" },
                { k: "parent_phone", l: "Parent No.", ph: "7909075201", type: "text" },
                { k: "dob", l: "DOB", ph: "", type: "date" },
                { k: "target_exam", l: "Stream", ph: "Select stream", type: "select", options: STREAM_OPTIONS.map((o) => ({ value: o, label: o })) },
                { k: "class_level", l: "Class", ph: "Select class", type: "select", options: CLASS_OPTIONS.map((o) => ({ value: o, label: o })) },
                { k: "centre_id", l: "Centre", ph: "Select centre", type: "select", options: centres.map((c) => ({ value: c.id, label: centreLabel(c) })) },
              ] as Array<{ k: keyof StudentRow; l: string; ph: string; type: string; options?: Array<{ value: string; label: string }> }>).map((f) => (
                <label key={f.k} className="text-xs font-semibold text-muted-foreground space-y-1">
                  <span>{f.l}</span>
                  {f.k === "centre_id" && isCenterAdmin ? (
                    <input
                      value={myCentreLabel || "Loading centre…"}
                      disabled
                      readOnly
                      className="w-full rounded-lg border border-border bg-muted px-3 py-2 text-sm text-foreground opacity-80 cursor-not-allowed"
                    />
                  ) : f.type === "select" ? (
                    <select
                      value={(edit[f.k] as string | undefined) ?? ""}
                      onChange={(e) => setEdit((s) => ({ ...s, [f.k]: e.target.value }))}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                    >
                      <option value="">{f.ph}</option>
                      {(f.options ?? []).map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={f.type}
                      value={(edit[f.k] as string | undefined) ?? ""}
                      onChange={(e) => setEdit((s) => ({ ...s, [f.k]: e.target.value }))}
                      placeholder={f.ph}
                      // An assigned roll is the student's identity; only a super admin may change it.
                      disabled={f.k === "roll_number" && isCenterAdmin && !!drawer?.roll_number}
                      title={f.k === "roll_number" && isCenterAdmin && drawer?.roll_number ? "Only a super admin can change an assigned roll number" : undefined}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  )}
                </label>
              ))}
              <div className="sm:col-span-2">
                <CoursesMultiSelect
                  label="Batches (assigned)"
                  courses={editBatchOptions}
                  value={editBatchIds}
                  onChange={setEditBatchIds}
                  placeholder="Select batches..."
                  searchPlaceholder="Search batches..."
                  emptyText="No batches found"
                />
              </div>
              <div className="sm:col-span-2">
                <CoursesMultiSelect
                  label="Courses (assigned)"
                  courses={courses}
                  value={editCourseIds}
                  onChange={setEditCourseIds}
                />
              </div>
            </div>


            <div className="px-5 pb-4 grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg">
              <div className="rounded-lg border border-border bg-background/50 p-2">
                <p className="text-[10px] text-muted-foreground uppercase">Joined</p>
                <p className="text-xs font-medium text-foreground">{new Date(drawer.created_at).toLocaleDateString()}</p>
              </div>
              <div className="rounded-lg border border-border bg-background/50 p-2">
                <p className="text-[10px] text-muted-foreground uppercase">Onboarding</p>
                <p className="text-xs font-medium text-foreground">{drawer.onboarding_completed ? "Done" : "Pending"}</p>
              </div>
              <div className="rounded-lg border border-border bg-background/50 p-2">
                <p className="text-[10px] text-muted-foreground uppercase">Status</p>
                <p className={`text-xs font-medium ${drawer.is_suspended ? "text-destructive" : "text-secondary"}`}>
                  {drawer.is_suspended ? "Suspended" : "Active"}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-border p-4 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleSuspend(drawer)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium ${drawer.is_suspended ? "border-secondary/30 text-secondary" : "border-destructive/30 text-destructive"
                    }`}
                >
                  {drawer.is_suspended ? "Unsuspend" : "Suspend"}
                </button>
                <button
                  onClick={() => { setPwdResetValue(""); setPwdResetResult(null); setPwdReset({ user_id: drawer.user_id, full_name: drawer.full_name }); }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-xs font-bold text-primary hover:bg-primary/10"
                >
                  <KeyRound className="h-3 w-3" /> Reset CBT Password
                </button>
                <button
                  onClick={() => setConfirmDelete(drawer)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs font-bold text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-3 w-3" /> Delete
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => !saving && setDrawer(null)}
                  disabled={saving}
                  className="rounded-lg border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={saveEdit}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  {saving ? "Saving..." : "Save changes"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}


      {/* Confirm delete */}
      {confirmDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" />
          <div className="relative w-full max-w-md rounded-2xl bg-card p-5 border border-border shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 shrink-0">
                <Trash2 className="h-5 w-5 text-destructive" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-foreground">Delete student permanently?</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  This will permanently delete <span className="font-semibold text-foreground">{confirmDelete.full_name || "this student"}</span> and all their data (profile, progress, attempts, enrollments). This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                disabled={deleting}
                onClick={doDelete}
                className="rounded-lg bg-destructive px-4 py-2 text-xs font-bold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                {deleting && <Loader2 className="h-3 w-3 animate-spin" />}
                Delete forever
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm bulk delete */}
      {confirmBulkDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" />
          <div className="relative w-full max-w-md rounded-2xl bg-card p-5 border border-border shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 shrink-0">
                <Trash2 className="h-5 w-5 text-destructive" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-foreground">Delete {selected.length} student{selected.length === 1 ? "" : "s"}?</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  This will permanently delete the selected students and all their data (profiles, progress, attempts, enrollments). This action cannot be undone.
                </p>
                {bulkDeleting && (
                  <p className="mt-2 text-[11px] font-medium text-foreground">
                    Deleting {bulkProgress.done} / {bulkProgress.total}…
                  </p>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                disabled={bulkDeleting}
                onClick={() => setConfirmBulkDelete(false)}
                className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                disabled={bulkDeleting}
                onClick={doBulkDelete}
                className="rounded-lg bg-destructive px-4 py-2 text-xs font-bold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                {bulkDeleting && <Loader2 className="h-3 w-3 animate-spin" />}
                Delete {selected.length} forever
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk generate CBT passwords */}
      {pwdBulkOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" />
          <div className="relative w-full max-w-3xl rounded-2xl bg-card border border-border shadow-2xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between border-b border-border p-5">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-primary" />
                <div>
                  <h2 className="text-sm font-bold text-foreground">Bulk generate CBT test passwords</h2>
                  <p className="text-[11px] text-muted-foreground">Random unique 8-digit numeric passwords. Shown only once — download the CSV.</p>
                </div>
              </div>
              <button onClick={() => !pwdBulkRunning && setPwdBulkOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>

            {!pwdBulkResults ? (
              <div className="p-5 space-y-4">
                <div className="rounded-lg border border-border bg-background/50 p-3 text-xs text-muted-foreground space-y-1">
                  <p><b className="text-foreground">Selected students:</b> {selected.length}</p>
                  <p><b className="text-foreground">Matching current filters:</b> {total}</p>
                </div>
                <label className="flex items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={pwdBulkOverwrite}
                    onChange={(e) => setPwdBulkOverwrite(e.target.checked)}
                    className="rounded"
                  />
                  Overwrite existing passwords (otherwise students who already have a CBT password are skipped)
                </label>
                {pwdBulkRunning && pwdBulkProgress.total > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Processing {pwdBulkProgress.done} / {pwdBulkProgress.total}…
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border">
                  <button
                    onClick={() => setPwdBulkOpen(false)}
                    disabled={pwdBulkRunning}
                    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={pwdBulkRunning || selected.length === 0}
                    onClick={() => runBulkGenerate("selected")}
                    className="rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-xs font-bold text-primary hover:bg-primary/10 disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {pwdBulkRunning && <Loader2 className="h-3 w-3 animate-spin" />}
                    Generate for {selected.length} selected
                  </button>
                  <button
                    disabled={pwdBulkRunning || total === 0}
                    onClick={() => runBulkGenerate("filtered")}
                    className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {pwdBulkRunning && <Loader2 className="h-3 w-3 animate-spin" />}
                    Generate for all {total} filtered
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="p-4 border-b border-border flex items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    Showing {pwdBulkResults.length} students
                    ({pwdBulkResults.filter((r) => r.password).length} with a password).
                    Download now — new passwords are not retrievable later.
                  </p>
                  <button
                    onClick={downloadPwdCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90"
                  >
                    <Download className="h-3.5 w-3.5" /> Download CSV
                  </button>
                </div>
                <div className="flex-1 overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-background text-muted-foreground border-b border-border sticky top-0">
                      <tr>
                        <th className="p-3 text-left font-medium">Roll No</th>
                        <th className="p-3 text-left font-medium">Name</th>
                        <th className="p-3 text-left font-medium">Batch</th>
                        <th className="p-3 text-left font-medium">Centre</th>
                        <th className="p-3 text-left font-medium">Password</th>
                        <th className="p-3 text-left font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pwdBulkResults.map((r) => (
                        <tr key={r.user_id} className="border-b border-border">
                          <td className="p-3 font-mono text-[11px]">{r.roll_number ?? "—"}</td>
                          <td className="p-3">{r.full_name ?? "—"}</td>
                          <td className="p-3 text-muted-foreground">{r.batch ?? "—"}</td>
                          <td className="p-3 text-muted-foreground">{r.centre ?? "—"}</td>
                          <td className="p-3 font-mono">
                            {r.password ? (
                              <button
                                onClick={() => copyToClipboard(r.password!)}
                                className="inline-flex items-center gap-1.5 rounded bg-primary/5 border border-primary/20 px-2 py-1 text-primary hover:bg-primary/10"
                              >
                                {r.password}
                                {copiedPwd === r.password ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                              </button>
                            ) : <span className="text-muted-foreground">—</span>}
                          </td>
                          <td className="p-3 text-[11px]">
                            {r.status === "generated" ? (
                              <span className="text-secondary font-semibold">Generated</span>
                            ) : r.status === "skipped_existing" ? (
                              <span className="text-muted-foreground">Skipped (existing)</span>
                            ) : (
                              <span className="text-destructive">{r.status}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="p-4 border-t border-border flex justify-end">
                  <button
                    onClick={() => { setPwdBulkOpen(false); setPwdBulkResults(null); }}
                    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    Done
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Reset single password */}
      {pwdReset && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" />
          <div className="relative w-full max-w-md rounded-2xl bg-card border border-border shadow-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 shrink-0">
                <KeyRound className="h-5 w-5 text-primary" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-foreground">Reset CBT password</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  For <span className="font-semibold text-foreground">{pwdReset.full_name || "this student"}</span>.
                  Leave the field blank to auto-generate a random 8-digit numeric password.
                </p>
              </div>
            </div>

            {!pwdResetResult ? (
              <>
                <input
                  type="text"
                  value={pwdResetValue}
                  onChange={(e) => setPwdResetValue(e.target.value)}
                  placeholder="Leave blank to auto-generate"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
                />
                <div className="flex justify-end gap-2">
                  <button
                    disabled={pwdResetRunning}
                    onClick={() => setPwdReset(null)}
                    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={pwdResetRunning}
                    onClick={runResetPassword}
                    className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 inline-flex items-center gap-1.5"
                  >
                    {pwdResetRunning && <Loader2 className="h-3 w-3 animate-spin" />}
                    Set password
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
                  <p className="text-[11px] text-muted-foreground uppercase tracking-wide font-semibold">New password (shown once)</p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <code className="text-base font-mono font-bold text-foreground">{pwdResetResult}</code>
                    <button
                      onClick={() => copyToClipboard(pwdResetResult)}
                      className="inline-flex items-center gap-1.5 rounded bg-background border border-border px-2 py-1 text-xs text-foreground hover:bg-muted"
                    >
                      {copiedPwd === pwdResetResult ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedPwd === pwdResetResult ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    onClick={() => { setPwdReset(null); setPwdResetResult(null); }}
                    className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90"
                  >
                    Done
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>

  );
};

export default AdminStudentsPage;
