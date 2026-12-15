import { useState, useMemo, useEffect, useRef } from "react";
import { Search, Plus, Edit2, Trash2, GripVertical, BookMarked, Upload, FileText, ArrowUp, ArrowDown, ArrowUpDown, X, Download, Check, CheckSquare } from "lucide-react";
import { useDraggable } from "@dnd-kit/core";
import { useQuestionBank, type BankQuestion } from "@/hooks/useQuestionBank";
import QuestionEditorDialog from "./QuestionEditorDialog";
import BulkQuestionUploadDialog from "./BulkQuestionUploadDialog";
import DocxBulkImportDialog from "./DocxBulkImportDialog";
import DocxCommonImportDialog from "./DocxCommonImportDialog";
import MathRenderer from "./MathRenderer";
import TablePagination from "./TablePagination";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useConfirm } from "@/components/ConfirmDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { TABLE_PAGE_SIZE_ALL } from "@/lib/tablePageSize";

import { SUBJECTS_WITH_ALL as SUBJECTS, QUESTION_BANK_CLASSES, QUESTION_BANK_CLASSES_WITH_ALL, QUESTION_BANK_JEE_NEET_CLASSES, QUESTION_BANK_FOUNDATION_CLASSES, STREAMS_WITH_ALL, TEST_TYPES, testTypeLabel } from "@/lib/constants";
const DIFFICULTIES = ["All", "Easy", "Medium", "Hard"];
// "Unclassified" is a synthetic filter bucket (not a real tag value) for
// questions that predate this feature and have no Class/Stream/Test Type yet.
const CLASS_LEVEL_OPTIONS = [...QUESTION_BANK_CLASSES_WITH_ALL, "Unclassified"];
const STREAM_OPTIONS = [...STREAMS_WITH_ALL, "Unclassified"];
const TEST_TYPE_OPTIONS = [{ value: "All", label: "All test types" }, ...TEST_TYPES, { value: "Unclassified", label: "Unclassified" }];

const difficultyColor = (d: string) => {
  if (d === "easy") return "bg-emerald-100 text-emerald-700";
  if (d === "hard") return "bg-rose-100 text-rose-700";
  return "bg-amber-100 text-amber-700";
};

type SortKey = "question_text" | "subject" | "topic" | "difficulty" | "class_level" | "stream" | "test_type";
type SortDir = "asc" | "desc";

type CardProps = {
  q: BankQuestion;
  draggable?: boolean;
  onEdit?: (q: BankQuestion) => void;
  onDelete?: (q: BankQuestion) => void;
  onAdd?: (q: BankQuestion) => void;
  alreadyAdded?: boolean;
  compact?: boolean;
};

const QuestionCard = ({ q, draggable, onEdit, onDelete, onAdd, alreadyAdded, compact }: CardProps) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `bank-${q.id}`,
    data: { question: q },
    disabled: !draggable,
  });

  return (
    <div
      ref={draggable ? setNodeRef : undefined}
      className={`rounded-xl border border-border bg-card p-3 hover:border-primary/40 transition-all ${isDragging ? "opacity-40" : ""} ${draggable ? "cursor-grab active:cursor-grabbing" : ""}`}
      {...(draggable ? attributes : {})}
      {...(draggable ? listeners : {})}
    >
      <div className="flex items-start gap-2">
        {draggable && <GripVertical className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
            <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">{q.subject}</span>
            {q.topic && <span className="text-[10px] font-medium text-muted-foreground">{q.topic}</span>}
            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold capitalize ${difficultyColor(q.difficulty)}`}>{q.difficulty}</span>
            {q.class_level && <span className="rounded-md bg-secondary/10 px-1.5 py-0.5 text-[10px] font-bold text-secondary">{q.class_level}</span>}
            {q.stream && <span className="rounded-md bg-accent/10 px-1.5 py-0.5 text-[10px] font-bold text-accent">{q.stream}</span>}
            {q.test_type && <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground">{testTypeLabel(q.test_type)}</span>}
            {(q as any).question_image_url && (
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground" title="Has image">img</span>
            )}
          </div>
          <div className={`text-foreground ${compact ? "text-xs line-clamp-2" : "text-sm line-clamp-3"}`}>
            <MathRenderer content={q.question_text} />
          </div>
          {onAdd && (
            <button
              onClick={(e) => { e.stopPropagation(); if (!alreadyAdded) onAdd(q); }}
              disabled={alreadyAdded}
              onPointerDown={(e) => e.stopPropagation()}
              className={`mt-2 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition-colors ${
                alreadyAdded
                  ? "bg-secondary/15 text-secondary cursor-default"
                  : "bg-primary text-primary-foreground hover:opacity-90"
              }`}
              title={alreadyAdded ? "Already in this test" : "Add to test"}
            >
              {alreadyAdded ? <><Check className="h-3 w-3" /> Added</> : <><Plus className="h-3 w-3" /> Add</>}
            </button>
          )}
        </div>
        {(onEdit || onDelete) && (
          <div className="flex flex-col gap-1 shrink-0">
            {onEdit && (
              <button onClick={() => onEdit(q)} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" title="Edit">
                <Edit2 className="h-3.5 w-3.5" />
              </button>
            )}
            {onDelete && (
              <button onClick={() => onDelete(q)} className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" title="Delete">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

type Props = {
  draggable?: boolean;
  manage?: boolean;
  compact?: boolean;
  tableView?: boolean;
  className?: string;
  /** When provided, each card shows a click-to-add button. */
  onAdd?: (q: BankQuestion) => void;
  /** When provided alongside onAdd, picker mode shows checkboxes + "Add N selected" / "Select all" toolbar. */
  onAddMany?: (qs: BankQuestion[]) => void;
  /** Bank question IDs already in the current test (to render "Added" state). */
  addedBankIds?: Set<string>;
  /** When set, panel operates in centre context: scopes fetch to own-centre +
   * global questions, stamps new/imported questions with this centre_id, and
   * restricts edit/delete/bulk-select to the centre's own rows. */
  centreId?: string | null;
};

const SortHeader = ({ label, active, dir, onClick, className = "" }: { label: string; active: boolean; dir: SortDir; onClick: () => void; className?: string }) => (
  <th className={`px-3 py-2 text-left font-semibold ${className}`}>
    <button onClick={onClick} className="inline-flex items-center gap-1 hover:text-foreground transition-colors">
      {label}
      {active ? (dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ArrowUpDown className="h-3 w-3 opacity-40" />}
    </button>
  </th>
);

const QuestionBankPanel = ({ draggable = false, manage = false, compact = false, tableView = false, className = "", onAdd, onAddMany, addedBankIds, centreId }: Props) => {
  const [subject, setSubject] = useState("All");
  const [difficulty, setDifficulty] = useState("All");
  const [classLevel, setClassLevel] = useState("All");
  const [stream, setStream] = useState("All");
  const [testType, setTestType] = useState("All");
  const [topic, setTopic] = useState("All");
  const [search, setSearch] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<BankQuestion | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [docxOpen, setDocxOpen] = useState(false);
  const [commonDocxOpen, setCommonDocxOpen] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("question_text");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkSubject, setBulkSubject] = useState("");
  const [bulkTopic, setBulkTopic] = useState("");
  const [bulkDifficulty, setBulkDifficulty] = useState("");
  const [bulkClassLevel, setBulkClassLevel] = useState("");
  const [bulkStream, setBulkStream] = useState("");
  const [bulkTestType, setBulkTestType] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const { confirm, ConfirmDialog } = useConfirm();

  // Server-side filters (subject/difficulty/classLevel/stream/testType/search) — topic
  // filtered client-side since it's mostly free text with no fixed list.
  const filters = useMemo(
    () => ({ subject, difficulty, classLevel, stream, testType, topic, search, centreId }),
    [subject, difficulty, classLevel, stream, testType, topic, search, centreId],
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(25);
  const setPageSize = (n: number) => { setPageSizeState(n); setPage(1); };
  // Filtering, sorting and paging all happen on the server, so the browser only
  // ever holds one page of rows no matter how large the bank grows.
  const { questions, total, topics, loading, reload } = useQuestionBank(filters, { page, pageSize, sortKey, sortDir });
  // Rows are server-sorted; `processed` is simply the current page.
  const processed = questions;
  const pageItems = questions;
  const totalPages = pageSize === TABLE_PAGE_SIZE_ALL ? 1 : Math.max(1, Math.ceil(total / pageSize));
  // Picked rows by id, so "Add N to test" still works after paging away.
  const pickedRef = useRef(new Map<string, BankQuestion>());
  const isOwn = (q: BankQuestion) => !centreId || q.centre_id === centreId;

  // Topic options come from the server (distinct topics across the whole bank).
  const topicOptions = useMemo(() => {
    const list = topic !== "All" && !topics.includes(topic) ? [...topics, topic] : topics;
    return ["All", ...list];
  }, [topics, topic]);

  useEffect(() => { setPage(1); }, [subject, difficulty, classLevel, stream, testType, topic, search, sortKey, sortDir]);
  // If rows were deleted and the current page no longer exists, step back.
  useEffect(() => { if (page > totalPages) setPage(totalPages); }, [page, totalPages]);
  const pageIds = useMemo(() => pageItems.map((q) => q.id), [pageItems]);
  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const someOnPageSelected = pageIds.some((id) => selected.has(id));

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else { setSortKey(k); setSortDir("asc"); }
  };

  const toggleRow = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) { next.delete(id); pickedRef.current.delete(id); }
    else {
      next.add(id);
      const row = questions.find((q) => q.id === id);
      if (row) pickedRef.current.set(id, row);
    }
    setSelected(next);
  };

  const togglePage = () => {
    const next = new Set(selected);
    if (allOnPageSelected) pageItems.forEach((q) => { next.delete(q.id); pickedRef.current.delete(q.id); });
    else pageItems.forEach((q) => { next.add(q.id); pickedRef.current.set(q.id, q); });
    setSelected(next);
  };

  const clearSelection = () => { pickedRef.current.clear(); setSelected(new Set()); };

  // Bulk actions send ids in the URL, so keep each request small.
  const ID_CHUNK = 100;
  const inChunks = async (ids: string[], run: (chunk: string[]) => PromiseLike<{ error: { message: string } | null }>) => {
    for (let i = 0; i < ids.length; i += ID_CHUNK) {
      const { error } = await run(ids.slice(i, i + ID_CHUNK));
      if (error) return error;
    }
    return null;
  };

  const handleDelete = async (q: BankQuestion) => {
    const ok = await confirm({
      title: "Delete this question?",
      description: "It will be removed from the question bank. Tests already using it will keep their copy, but it can't be added to new tests.",
      confirmLabel: "Delete question",
    });
    if (!ok) return;
    const { error } = await supabase.from("question_bank").delete().eq("id", q.id);
    if (error) return toast.error(error.message);
    toast.success("Deleted");
    reload();
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selected);
    if (!ids.length) return;
    const ok = await confirm({
      title: `Delete ${ids.length} question${ids.length > 1 ? "s" : ""}?`,
      description: "This cannot be undone.",
      confirmLabel: "Delete",
    });
    if (!ok) return;
    const error = await inChunks(ids, (c) => supabase.from("question_bank").delete().in("id", c));
    if (error) return toast.error(error.message);
    toast.success(`Deleted ${ids.length} question${ids.length > 1 ? "s" : ""}`);
    clearSelection();
    reload();
  };

  const openBulkEdit = () => {
    setBulkSubject(""); setBulkTopic(""); setBulkDifficulty("");
    setBulkClassLevel(""); setBulkStream(""); setBulkTestType("");
    setBulkEditOpen(true);
  };

  const handleBulkEditSave = async () => {
    const ids = Array.from(selected);
    if (!ids.length) return;
    const patch: { subject?: string; topic?: string; difficulty?: string; class_level?: string; stream?: string; test_type?: string } = {};
    if (bulkSubject) patch.subject = bulkSubject;
    if (bulkTopic.trim()) patch.topic = bulkTopic.trim();
    if (bulkDifficulty) patch.difficulty = bulkDifficulty.toLowerCase();
    if (bulkClassLevel) patch.class_level = bulkClassLevel;
    if (bulkStream) patch.stream = bulkStream;
    if (bulkTestType) patch.test_type = bulkTestType;
    if (!Object.keys(patch).length) {
      toast.error("Set at least one field to update");
      return;
    }
    setBulkSaving(true);
    const error = await inChunks(ids, (c) => supabase.from("question_bank").update(patch).in("id", c));
    setBulkSaving(false);
    if (error) return toast.error(error.message);
    toast.success(`Updated ${ids.length} question${ids.length > 1 ? "s" : ""}`);
    setBulkEditOpen(false);
    clearSelection();
    reload();
  };

  return (
    <div className={`flex flex-col h-full min-h-0 ${className}`}>
      {/* Filters */}
      <div className="space-y-2 p-3 border-b border-border bg-card sticky top-0 z-10">
        <div className="flex items-center gap-2">
          <BookMarked className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-bold text-foreground flex-1">Question Bank</h3>
          {manage && (
            <>
              <a
                href="/templates/question-bank-template.csv"
                download
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                title="Download a sample CSV showing the exact column format"
              >
                <Download className="h-3 w-3" /> Sample CSV
              </a>
              <a
                href="/templates/question-bank-template.txt"
                download
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                title="Open the Bansal .docx format guide (copy this layout into your Word file)"
              >
                <Download className="h-3 w-3" /> .docx format guide
              </a>
              <button onClick={() => setDocxOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted" title="Master method — Bansal .docx with numbered questions + Answer line">
                <FileText className="h-3 w-3" /> Word import
              </button>
              <button onClick={() => setCommonDocxOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/5 px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10" title="Common method — cropped 3-column .docx (question + options as one printed block)">
                <FileText className="h-3 w-3" /> Common import
              </button>
              <button onClick={() => setBulkOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted">
                <Upload className="h-3 w-3" /> Bulk CSV
              </button>
              <button onClick={() => { setEditing(null); setEditorOpen(true); }} className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground">
                <Plus className="h-3 w-3" /> New
              </button>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-1 min-w-[180px] items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-muted-foreground" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search questions..." className="flex-1 bg-transparent text-xs outline-none" />
          </div>
          <select value={subject} onChange={(e) => setSubject(e.target.value)} className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none" aria-label="Filter by subject">
            {SUBJECTS.map((s) => <option key={s} value={s}>{s === "All" ? "All subjects" : s}</option>)}
          </select>
          <select value={topic} onChange={(e) => setTopic(e.target.value)} className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none max-w-[160px]" aria-label="Filter by topic">
            {topicOptions.map((t) => <option key={t} value={t}>{t === "All" ? "All topics" : t}</option>)}
          </select>
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none" aria-label="Filter by difficulty">
            {DIFFICULTIES.map((d) => <option key={d} value={d}>{d === "All" ? "All difficulty" : d}</option>)}
          </select>
          <select value={classLevel} onChange={(e) => setClassLevel(e.target.value)} className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none" aria-label="Filter by class">
            <option value="All">All classes</option>
            {(!stream || stream === "All" || stream === "JEE" || stream === "NEET") && (
              <optgroup label="JEE / NEET">
                {QUESTION_BANK_JEE_NEET_CLASSES.map((c) => (
                  <option key={c} value={c}>Class {c}{c === "XIII" ? " (Dropper)" : ""}</option>
                ))}
              </optgroup>
            )}
            {(!stream || stream === "All" || stream === "Foundation") && (
              <optgroup label="Foundation">
                {QUESTION_BANK_FOUNDATION_CLASSES.map((c) => (
                  <option key={c} value={c}>Class {c}</option>
                ))}
              </optgroup>
            )}
            <option value="Unclassified">Unclassified</option>
          </select>
          <select value={stream} onChange={(e) => setStream(e.target.value)} className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none" aria-label="Filter by stream">
            {STREAM_OPTIONS.map((s) => <option key={s} value={s}>{s === "All" ? "All streams" : s}</option>)}
          </select>
          <select value={testType} onChange={(e) => setTestType(e.target.value)} className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none" aria-label="Filter by test type">
            {TEST_TYPE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
        {tableView && manage && selected.size > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-1.5">
            <span className="text-xs font-semibold text-foreground">{selected.size} selected</span>
            <div className="flex-1" />
            <button onClick={openBulkEdit} className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-semibold hover:bg-muted">
              <Edit2 className="h-3 w-3" /> Bulk edit
            </button>
            <button onClick={handleBulkDelete} className="inline-flex items-center gap-1 rounded-md bg-destructive px-2 py-1 text-xs font-semibold text-destructive-foreground hover:opacity-90">
              <Trash2 className="h-3 w-3" /> Delete
            </button>
            <button onClick={clearSelection} className="rounded-md p-1 text-muted-foreground hover:bg-muted" title="Clear selection">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {onAddMany && onAdd && (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5">
            <button
              onClick={() => {
                togglePage();
              }}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] font-semibold hover:bg-muted"
              title="Toggle selection of every question visible on this page"
            >
              <CheckSquare className="h-3 w-3" />
              {pageIds.length > 0 && pageIds.every((id) => selected.has(id)) ? "Unselect page" : "Select page"}
            </button>
            {selected.size > 0 && (
              <>
                <span className="text-[11px] font-semibold text-foreground">{selected.size} selected</span>
                <div className="flex-1" />
                <button
                  onClick={() => {
                    const picks = Array.from(pickedRef.current.values());
                    onAddMany(picks);
                    clearSelection();
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-[11px] font-bold text-primary-foreground hover:opacity-90"
                >
                  <Plus className="h-3 w-3" /> Add {selected.size} to test
                </button>
                <button onClick={clearSelection} className="rounded-md p-1 text-muted-foreground hover:bg-muted" title="Clear selection">
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        )}
      </div>


      {/* Questions list */}
      <div className="flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {loading ? (
          <p className="text-center text-xs text-muted-foreground py-6">Loading…</p>
        ) : processed.length === 0 && total === 0 ? (
          <p className="text-center text-xs text-muted-foreground py-6">No questions found.</p>
        ) : tableView ? (
          <div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground sticky top-0">
                  <tr>
                    {manage && (
                      <th className="px-3 py-2 w-10">
                        <input
                          type="checkbox"
                          checked={allOnPageSelected}
                          ref={(el) => { if (el) el.indeterminate = !allOnPageSelected && someOnPageSelected; }}
                          onChange={togglePage}
                          className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
                          aria-label="Select all on page"
                        />
                      </th>
                    )}
                    <SortHeader label="Question" active={sortKey === "question_text"} dir={sortDir} onClick={() => toggleSort("question_text")} />
                    <SortHeader label="Subject" active={sortKey === "subject"} dir={sortDir} onClick={() => toggleSort("subject")} className="w-32" />
                    <SortHeader label="Topic" active={sortKey === "topic"} dir={sortDir} onClick={() => toggleSort("topic")} className="w-40" />
                    <SortHeader label="Difficulty" active={sortKey === "difficulty"} dir={sortDir} onClick={() => toggleSort("difficulty")} className="w-28" />
                    <SortHeader label="Class" active={sortKey === "class_level"} dir={sortDir} onClick={() => toggleSort("class_level")} className="w-28" />
                    <SortHeader label="Stream" active={sortKey === "stream"} dir={sortDir} onClick={() => toggleSort("stream")} className="w-28" />
                    <SortHeader label="Test Type" active={sortKey === "test_type"} dir={sortDir} onClick={() => toggleSort("test_type")} className="w-32" />
                    {manage && <th className="px-3 py-2 text-right font-semibold w-28">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((q) => {
                    const isSel = selected.has(q.id);
                    return (
                      <tr key={q.id} className={`border-t border-border transition-colors align-top ${isSel ? "bg-primary/5" : "hover:bg-muted/30"}`}>
                        {manage && (
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={isSel}
                              disabled={!!centreId && !isOwn(q)}
                              onChange={() => toggleRow(q.id)}
                              className="h-4 w-4 rounded border-border accent-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                              aria-label="Select question"
                            />
                          </td>
                        )}
                        <td className="px-3 py-2 max-w-xl">
                          <div className="text-foreground line-clamp-2">
                            <MathRenderer content={q.question_text} />
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-bold text-primary">{q.subject}</span>
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{q.topic || "—"}</td>
                        <td className="px-3 py-2">
                          <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold capitalize ${difficultyColor(q.difficulty)}`}>{q.difficulty}</span>
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {q.class_level || <span className="italic">Unclassified</span>}
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {q.stream || <span className="italic">Unclassified</span>}
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {q.test_type ? testTypeLabel(q.test_type) : <span className="italic">Unclassified</span>}
                        </td>
                        {manage && (
                          <td className="px-3 py-2">
                            {isOwn(q) && (
                              <div className="flex items-center justify-end gap-1">
                                <button onClick={() => { setEditing(q); setEditorOpen(true); }} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" title="Edit">
                                  <Edit2 className="h-3.5 w-3.5" />
                                </button>
                                <button onClick={() => handleDelete(q)} className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" title="Delete">
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <TablePagination page={page} totalPages={totalPages} total={total} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} />
          </div>
        ) : (
          <div className="p-3 space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {total} questions
              {draggable && !onAdd ? " · drag to add" : ""}
              {onAdd ? " · click + Add or drag" : ""}
            </p>
            <div className={compact ? "space-y-2" : "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3"}>
              {processed.map((q) => {
                const card = (
                  <QuestionCard
                    q={q}
                    draggable={draggable}
                    compact={compact}
                    onEdit={manage && isOwn(q) ? (q) => { setEditing(q); setEditorOpen(true); } : undefined}
                    onDelete={manage && isOwn(q) ? handleDelete : undefined}
                    onAdd={onAdd}
                    alreadyAdded={addedBankIds?.has(q.id)}
                  />
                );
                if (!onAddMany) return <div key={q.id}>{card}</div>;
                const isSel = selected.has(q.id);
                return (
                  <div key={q.id} className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={isSel}
                      onChange={() => toggleRow(q.id)}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="mt-3 h-4 w-4 rounded border-border accent-primary cursor-pointer shrink-0"
                      aria-label="Select question"
                    />
                    <div className="flex-1 min-w-0">{card}</div>
                  </div>
                );
              })}
            </div>
            <TablePagination page={page} totalPages={totalPages} total={total} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} className="mt-3 rounded-lg border" />
          </div>
        )}
      </div>

      <QuestionEditorDialog open={editorOpen} onClose={() => setEditorOpen(false)} onSaved={reload} initial={editing} centreId={centreId} />
      <BulkQuestionUploadDialog open={bulkOpen} onClose={() => setBulkOpen(false)} onUploaded={reload} centreId={centreId} />
      <DocxBulkImportDialog open={docxOpen} onClose={() => setDocxOpen(false)} onImported={reload} centreId={centreId} />
      <DocxCommonImportDialog open={commonDocxOpen} onClose={() => setCommonDocxOpen(false)} onImported={reload} target="bank" centreId={centreId} />


      <Dialog open={bulkEditOpen} onOpenChange={setBulkEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bulk edit {selected.size} question{selected.size > 1 ? "s" : ""}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Leave a field blank to keep its existing value.</p>
            <div>
              <label className="text-xs font-semibold text-foreground">Subject</label>
              <select value={bulkSubject} onChange={(e) => setBulkSubject(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none">
                <option value="">— No change —</option>
                {SUBJECTS.filter((s) => s !== "All").map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Topic</label>
              <input value={bulkTopic} onChange={(e) => setBulkTopic(e.target.value)} placeholder="No change" className="mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none" />
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Difficulty</label>
              <select value={bulkDifficulty} onChange={(e) => setBulkDifficulty(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none">
                <option value="">— No change —</option>
                {DIFFICULTIES.filter((d) => d !== "All").map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Class</label>
              <select value={bulkClassLevel} onChange={(e) => setBulkClassLevel(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none">
                <option value="">— No change —</option>
                {QUESTION_BANK_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Stream</label>
              <select value={bulkStream} onChange={(e) => setBulkStream(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none">
                <option value="">— No change —</option>
                {STREAM_OPTIONS.filter((s) => s !== "All" && s !== "Unclassified").map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Test Type</label>
              <select value={bulkTestType} onChange={(e) => setBulkTestType(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none">
                <option value="">— No change —</option>
                {TEST_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
          </div>
          <DialogFooter>
            <button onClick={() => setBulkEditOpen(false)} className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-semibold hover:bg-muted">Cancel</button>
            <button onClick={handleBulkEditSave} disabled={bulkSaving} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              {bulkSaving ? "Saving…" : "Apply changes"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {ConfirmDialog}
    </div>
  );
};

export default QuestionBankPanel;
