import { useEffect, useState } from "react";
import { Search, Check, X, Eye, Loader2, Plus, Pencil, BookOpen, Trash2, GripVertical, Users, EyeOff, Lock } from "lucide-react";
import AdminCourseStudentsDialog from "@/components/AdminCourseStudentsDialog";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import useDebouncedValue from "@/hooks/useDebouncedValue";
import { useConfirm } from "@/components/ConfirmDialog";
import { useAuth } from "@/context/AuthContext";
import { useCenterAdmin } from "@/hooks/useCenterAdmin";
import { scopeQueryToCentre } from "@/lib/centreScope";
import { usePagination } from "@/hooks/usePagination";
import TablePagination from "@/components/TablePagination";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

type AdminCourse = {
  id: string;
  name: string;
  slug: string;
  educator_name: string;
  is_published: boolean;
  is_private?: boolean;
  total_enrolled: number;
  price: number;
  created_at: string;
  sort_order: number;
  is_global?: boolean;
  centre_id?: string | null;
  centre?: { city: string; area: string | null; is_hq: boolean } | null;
  chapter_count?: number;
  test_count?: number;
  lesson_count?: number;
};

const SortableRow = ({
  c,
  isSuperAdmin,
  isCenterAdmin,
  primaryCenterId,
  navigate,
  togglePublish,
  deleteCourse,
  manageStudents,
  draggable,
  selected,
  toggleSelected,
  toggleVisibility,
}: {
  c: AdminCourse;
  isSuperAdmin: boolean;
  isCenterAdmin: boolean;
  primaryCenterId: string | null;
  navigate: (path: string) => void;
  togglePublish: (c: AdminCourse, publish: boolean) => void;
  deleteCourse: (c: AdminCourse) => void;
  manageStudents: (c: AdminCourse) => void;
  draggable: boolean;
  selected: boolean;
  toggleSelected: (id: string) => void;
  toggleVisibility: (c: AdminCourse, makePrivate: boolean) => void;
}) => {
  const isSuperAdminCourse = Boolean(c.is_global) || !c.centre_id || (isCenterAdmin && c.centre_id !== primaryCenterId);
  const isEditable = isSuperAdmin || !isSuperAdminCourse;
  // Separate from the edit-permission check above (which is unaffected): purely
  // for the "who created this" badge. A course owned by the HQ centre is
  // Super-Admin content even though it isn't flagged `is_global` and has a
  // real (non-null) centre_id.
  const isHqOwned = isSuperAdminCourse || c.centre?.is_hq === true;
  const ownerLabel = isHqOwned ? "Super Admin" : c.centre ? `Centre: ${c.centre.city}` : "Centre Admin";

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: c.id,
    disabled: !draggable || !isEditable,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    background: isDragging ? "hsl(var(--muted))" : undefined,
  };
  return (
    <tr
      ref={setNodeRef}
      style={style}
      className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
    >
      <td className="px-2 py-3">
        <button
          {...attributes}
          {...listeners}
          className={`flex items-center justify-center rounded p-1.5 text-muted-foreground transition-colors ${
            draggable && isEditable ? "cursor-grab active:cursor-grabbing hover:bg-muted hover:text-primary" : "cursor-not-allowed opacity-30"
          }`}
          title={draggable && isEditable ? "Drag to reorder" : "Reordering disabled"}
          aria-label="Drag handle"
          type="button"
        >
          <GripVertical className="h-4 w-4" />
        </button>
      </td>
      {isSuperAdmin && (
        <td className="px-2 py-3 text-center">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => toggleSelected(c.id)}
            aria-label={`Select ${c.name}`}
            className="h-4 w-4"
          />
        </td>
      )}
      <td className="px-4 py-3 font-medium text-foreground">{c.name}</td>
      <td className="px-4 py-3 text-muted-foreground text-xs">{c.educator_name}</td>
      <td className="px-4 py-3 text-center">
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
            isHqOwned ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-accent/15 text-accent"
          }`}
          title={!isHqOwned && c.centre?.area && c.centre.area !== c.centre.city ? `${c.centre.city} — ${c.centre.area}` : undefined}
        >
          {ownerLabel}
        </span>
      </td>
      <td className="px-4 py-3 text-center text-xs text-foreground">{c.chapter_count ?? 0}</td>
      <td className="px-4 py-3 text-center text-xs text-foreground">{c.lesson_count ?? 0}</td>
      <td className="px-4 py-3 text-center text-xs text-foreground">{c.test_count ?? 0}</td>
      <td className="px-4 py-3 text-center text-xs text-foreground">{(c.total_enrolled ?? 0).toLocaleString()}</td>
      {!isCenterAdmin && (
        <td className="px-4 py-3 text-center text-xs text-foreground">₹{Number(c.price).toLocaleString()}</td>
      )}
      <td className="px-4 py-3 text-center">
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
            c.is_published ? "bg-secondary/20 text-secondary" : "bg-amber-500/20 text-amber-600"
          }`}
        >
          {c.is_published ? "Published" : "Draft"}
        </span>
        {c.is_published && c.is_private && (
          <span
            className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-600"
            title="Hidden from the website and store. Only enrolled students can see it."
          >
            <Lock className="h-2.5 w-2.5" /> Enrolled only
          </span>
        )}
      </td>
      <td className="px-4 py-3 text-center">
        <div className="flex items-center justify-center gap-1">
          <a href={`/courses/${c.slug}`} target="_blank" rel="noreferrer" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted transition-colors" title="Preview">
            <Eye className="h-3.5 w-3.5" />
          </a>
          <button
            onClick={() => {
              if (!isEditable) {
                toast.error("Super Admin courses cannot be edited by Centre Admins.");
                return;
              }
              navigate(`/admin/courses/${c.id}/edit`);
            }}
            className={`rounded-md p-1.5 transition-colors ${
              isEditable ? "text-primary hover:bg-primary/10" : "text-muted-foreground/40 cursor-not-allowed"
            }`}
            title={isEditable ? "Edit course" : "Super Admin course (Read-Only)"}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => navigate(`/admin/courses/${c.id}/content`)}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted transition-colors"
            title={isEditable ? "Manage content" : "View content (Read-Only)"}
          >
            <BookOpen className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => manageStudents(c)}
            className="rounded-md p-1.5 text-primary hover:bg-primary/10 transition-colors"
            title="Manage students (suspend / resume access)"
          >
            <Users className="h-3.5 w-3.5" />
          </button>
          {!c.is_published ? (
            <button
              onClick={() => {
                if (!isEditable) {
                  toast.error("Super Admin courses cannot be modified by Centre Admins.");
                  return;
                }
                togglePublish(c, true);
              }}
              className={`rounded-md p-1.5 transition-colors ${
                isEditable ? "text-secondary hover:bg-secondary/10" : "text-muted-foreground/40 cursor-not-allowed"
              }`}
              title={isEditable ? "Publish" : "Super Admin course (Read-Only)"}
            >
              <Check className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              onClick={() => {
                if (!isEditable) {
                  toast.error("Super Admin courses cannot be modified by Centre Admins.");
                  return;
                }
                togglePublish(c, false);
              }}
              className={`rounded-md p-1.5 transition-colors ${
                isEditable ? "text-destructive hover:bg-destructive/10" : "text-muted-foreground/40 cursor-not-allowed"
              }`}
              title={isEditable ? "Unpublish" : "Super Admin course (Read-Only)"}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          {isSuperAdmin && c.is_published && (
            <button
              onClick={() => toggleVisibility(c, !c.is_private)}
              className={`rounded-md p-1.5 transition-colors ${
                c.is_private ? "text-violet-600 bg-violet-500/10 hover:bg-violet-500/20" : "text-muted-foreground hover:bg-muted"
              }`}
              title={c.is_private ? "Enrolled-only — click to make public again" : "Make enrolled-students-only (hide from website)"}
            >
              {c.is_private ? <Lock className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            </button>
          )}
          {isSuperAdmin && (
            <button
              onClick={() => deleteCourse(c)}
              className="rounded-md p-1.5 text-destructive hover:bg-destructive/10 transition-colors"
              title="Delete course (super admin)"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
};

const AdminCoursesPage = () => {
  const { confirm, ConfirmDialog } = useConfirm();
  const { isSuperAdmin, isCenterAdmin } = useAuth();
  const { primaryCenterId, loading: centreLoading } = useCenterAdmin();
  const navigate = useNavigate();
  const [courses, setCourses] = useState<AdminCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [savingOrder, setSavingOrder] = useState(false);
  const [reorderMode, setReorderMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [studentsDialog, setStudentsDialog] = useState<{ id: string; name: string } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // A centre admin must only ever see their own centre's courses. RLS can't do
  // this for us — `Published courses are viewable by everyone` matches for any
  // logged-in user — so scope the query explicitly.
  const scopeCentreId = isCenterAdmin ? primaryCenterId : null;

  const load = async () => {
    setLoading(true);
    const { data } = await scopeQueryToCentre(
      supabase
        .from("courses")
        .select("id, name, slug, educator_name, is_published, is_private, total_enrolled, price, created_at, sort_order, is_global, centre_id, centre:centres(city, area, is_hq)"),
      scopeCentreId,
      { globalFlagColumn: "is_global" },
    )
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });
    const base = (data ?? []) as AdminCourse[];

    const ids = base.map((c) => c.id);
    if (ids.length) {
      const [chaptersRes, testsRes, lessonsRes] = await Promise.all([
        supabase.from("chapters").select("course_id").in("course_id", ids),
        supabase.from("tests").select("course_id").in("course_id", ids),
        supabase.from("lessons").select("course_id").in("course_id", ids),
      ]);
      const countBy = (rows: any[] | null) => {
        const m: Record<string, number> = {};
        (rows ?? []).forEach((r) => {
          m[r.course_id] = (m[r.course_id] ?? 0) + 1;
        });
        return m;
      };
      const cMap = countBy(chaptersRes.data as any);
      const tMap = countBy(testsRes.data as any);
      const lMap = countBy(lessonsRes.data as any);
      base.forEach((c) => {
        c.chapter_count = cMap[c.id] ?? 0;
        c.test_count = tMap[c.id] ?? 0;
        c.lesson_count = lMap[c.id] ?? 0;
      });
    }
    setCourses(base);
    setLoading(false);
  };

  useEffect(() => {
    // Wait for the centre to resolve, otherwise the first load would run
    // unscoped and briefly render every centre's courses.
    if (isCenterAdmin && centreLoading) return;
    load();
    const channel = supabase
      .channel("admin-courses-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "courses" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "chapters" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "lessons" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCenterAdmin, centreLoading, scopeCentreId]);

  const togglePublish = async (c: AdminCourse, publish: boolean) => {
    if (!publish) {
      const ok = await confirm({
        title: `Unpublish "${c.name}"?`,
        description: "This hides the course from EVERYONE, including students already enrolled (they lose access to its videos until you republish). To hide it from the website but keep it for enrolled students, cancel and use the Enrolled-only lock button instead.",
        confirmLabel: "Unpublish course",
      });
      if (!ok) return;
    }
    const { error } = await supabase.from("courses").update({ is_published: publish }).eq("id", c.id);
    if (error) return toast.error(error.message);
    toast.success(publish ? "Course approved & published" : "Course unpublished");
    load();
  };

  const setVisibility = async (ids: string[], makePrivate: boolean) => {
    const { error } = await supabase.from("courses").update({ is_private: makePrivate }).in("id", ids);
    if (error) return toast.error(error.message);
    toast.success(
      makePrivate
        ? `${ids.length} course(s) are now visible to enrolled students only`
        : `${ids.length} course(s) are public again`,
    );
    setSelectedIds(new Set());
    load();
  };

  const toggleVisibility = async (c: AdminCourse, makePrivate: boolean) => {
    const ok = await confirm({
      title: makePrivate ? `Make "${c.name}" enrolled-only?` : `Make "${c.name}" public?`,
      description: makePrivate
        ? "It will disappear from the website, store and search. Only students already enrolled can see it and its videos. New students can only be added by an admin."
        : "It will appear in the public catalog and anyone can view and buy it.",
      confirmLabel: makePrivate ? "Make enrolled-only" : "Make public",
    });
    if (!ok) return;
    setVisibility([c.id], makePrivate);
  };

  const toggleSelected = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  const bulkVisibility = async (makePrivate: boolean) => {
    // Only published courses can be enrolled-only (drafts are hidden from everyone anyway).
    const ids = courses.filter((c) => selectedIds.has(c.id) && c.is_published).map((c) => c.id);
    if (ids.length === 0) return toast.error("Select at least one published course");
    const ok = await confirm({
      title: makePrivate ? `Make ${ids.length} course(s) enrolled-only?` : `Make ${ids.length} course(s) public?`,
      description: makePrivate
        ? "They will disappear from the website and store. Only enrolled students keep access."
        : "They will appear in the public catalog again.",
      confirmLabel: makePrivate ? "Make enrolled-only" : "Make public",
    });
    if (!ok) return;
    setVisibility(ids, makePrivate);
  };

  const deleteCourse = async (c: AdminCourse) => {
    const ok = await confirm({
      title: `Delete "${c.name}" permanently?`,
      description:
        "This will permanently remove the course, its chapters, lessons and resources. Existing enrollments may also be affected. This cannot be undone.",
      confirmLabel: "Delete course",
    });
    if (!ok) return;
    const { error } = await supabase.from("courses").delete().eq("id", c.id);
    if (error) return toast.error(error.message);
    toast.success("Course deleted");
    load();
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = courses.findIndex((c) => c.id === active.id);
    const newIndex = courses.findIndex((c) => c.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const reordered = arrayMove(courses, oldIndex, newIndex).map((c, i) => ({ ...c, sort_order: i + 1 }));
    setCourses(reordered);
    setSavingOrder(true);

    const updates = await Promise.all(
      reordered.map((c) => supabase.from("courses").update({ sort_order: c.sort_order }).eq("id", c.id)),
    );
    const firstErr = updates.find((u) => u.error);
    setSavingOrder(false);
    if (firstErr?.error) {
      toast.error(firstErr.error.message);
      load();
    } else {
      toast.success("Order updated");
    }
  };

  const filtered = courses.filter(
    (c) => c.name.toLowerCase().includes(debouncedSearch.toLowerCase()) || c.educator_name.toLowerCase().includes(debouncedSearch.toLowerCase()),
  );
  const { paged, page, setPage, totalPages, total, pageSize, setPageSize } = usePagination(filtered, 25);
  const draggable = reorderMode && !search;
  const rows = reorderMode ? filtered : paged;

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {ConfirmDialog}
      <div className="rounded-2xl bg-[#1C3F8E] p-6 text-white flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-black font-display">Courses Management</h1>
          <p className="text-white/90 text-sm mt-1">Review, approve, and manage all platform courses</p>
        </div>
        <Link
          to="/admin/courses/new"
          className="inline-flex items-center gap-2 rounded-lg bg-white text-primary px-4 py-2 text-sm font-bold shadow-sm hover:bg-white/90 transition-colors"
        >
          <Plus className="h-4 w-4" /> New Course
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            disabled={reorderMode}
            placeholder={reorderMode ? "Search disabled in reorder mode" : "Search courses or educators..."}
            className="w-full rounded-xl border border-border bg-background py-2.5 pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary outline-none disabled:opacity-60"
          />
        </div>
        <button
          type="button"
          onClick={() => { setReorderMode((v) => !v); setSearch(""); }}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold border transition-colors ${
            reorderMode ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-foreground hover:bg-muted"
          }`}
        >
          <GripVertical className="h-4 w-4" />
          {reorderMode ? "Exit reorder mode" : "Reorder courses"}
        </button>
      </div>

      {isSuperAdmin && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-violet-500/30 bg-violet-500/5 px-4 py-2.5 text-sm">
          <span className="font-semibold text-foreground">{selectedIds.size} selected</span>
          <button onClick={() => bulkVisibility(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-700">
            <Lock className="h-3.5 w-3.5" /> Make enrolled-only
          </button>
          <button onClick={() => bulkVisibility(false)} className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-bold text-foreground hover:bg-muted">
            Make public
          </button>
          <button onClick={() => setSelectedIds(new Set())} className="text-xs text-muted-foreground hover:underline">Clear</button>
        </div>
      )}

      {reorderMode && (
        <p className="text-xs text-muted-foreground -mt-3">
          All {filtered.length} courses are shown on one page so you can drag any course to any position.
          Drag the <GripVertical className="inline h-3.5 w-3.5 align-text-bottom" /> handle to reorder. The new order is reflected on the public courses page automatically.
          {savingOrder && <span className="ml-2 inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" /> saving…</span>}
        </p>
      )}

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="flex h-40 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-muted-foreground">No courses found.</p>
            <Link
              to="/admin/courses/new"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" /> Create your first course
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50">
                    <th className="px-2 py-3 text-center text-xs font-semibold text-muted-foreground w-10"></th>
                    {isSuperAdmin && (
                      <th className="px-2 py-3 text-center w-8">
                        <input
                          type="checkbox"
                          aria-label="Select all on this page"
                          checked={rows.length > 0 && rows.every((c) => selectedIds.has(c.id))}
                          onChange={(e) =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              rows.forEach((c) => (e.target.checked ? next.add(c.id) : next.delete(c.id)));
                              return next;
                            })
                          }
                          className="h-4 w-4"
                        />
                      </th>
                    )}
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">Course</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">Educator</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Created By</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Chapters</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Lectures</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Tests</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Students</th>
                    {!isCenterAdmin && (
                      <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Price</th>
                    )}
                    <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Status</th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <SortableContext items={rows.map((c) => c.id)} strategy={verticalListSortingStrategy}>
                  <tbody>
                    {rows.map((c) => (
                      <SortableRow
                        key={c.id}
                        c={c}
                        isSuperAdmin={isSuperAdmin}
                        isCenterAdmin={isCenterAdmin}
                        primaryCenterId={primaryCenterId}
                        navigate={navigate}
                        togglePublish={togglePublish}
                        deleteCourse={deleteCourse}
                        manageStudents={(course) => setStudentsDialog({ id: course.id, name: course.name })}
                        draggable={draggable}
                        selected={selectedIds.has(c.id)}
                        toggleSelected={toggleSelected}
                        toggleVisibility={toggleVisibility}
                      />
                    ))}
                  </tbody>
                </SortableContext>
              </table>
            </DndContext>
            {!reorderMode && (
              <TablePagination page={page} totalPages={totalPages} total={total} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} />
            )}
          </div>
        )}
      </div>
      <AdminCourseStudentsDialog
        open={!!studentsDialog}
        onClose={() => setStudentsDialog(null)}
        courseId={studentsDialog?.id ?? null}
        courseName={studentsDialog?.name ?? ""}
      />
    </div>
  );
};

export default AdminCoursesPage;
