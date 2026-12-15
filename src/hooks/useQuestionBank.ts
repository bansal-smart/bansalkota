import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type BankQuestion = {
  id: string;
  created_by: string | null;
  subject: string;
  topic: string | null;
  difficulty: string;
  class_level: string | null;
  stream: string | null;
  test_type: string | null;
  question_text: string;
  question_image_url: string | null;
  question_type: "mcq-single" | "mcq-multi" | "numerical" | "integer" | "assertion-reason";
  options: { id: number; text: string }[];
  option_images: string[] | null;
  correct_answer: number | number[] | { value: number };
  numerical_answer: number | null;
  tolerance: number;
  explanation: string | null;
  marks_correct: number;
  marks_wrong: number;
  partial_marking: boolean;
  tags: string[];
  is_public: boolean;
  centre_id: string | null;
  created_at: string;
  updated_at: string;
};

export type BankFilters = {
  subject?: string;
  difficulty?: string;
  classLevel?: string;
  stream?: string;
  testType?: string;
  topic?: string;
  search?: string;
  centreId?: string | null;
};

export type BankSortKey = "question_text" | "subject" | "topic" | "difficulty" | "class_level" | "stream" | "test_type";

export type BankPaging = {
  /** 1-based page number. */
  page?: number;
  /** Rows per page. 0 = every matching row (fetched in chunks). */
  pageSize?: number;
  sortKey?: BankSortKey;
  sortDir?: "asc" | "desc";
};

export const QUESTION_BANK_KEY = ["question-bank"] as const;

const LIST_COLUMNS =
  "id, created_by, subject, topic, difficulty, class_level, stream, test_type, question_text, question_image_url, question_type, options, option_images, tolerance, marks_correct, marks_wrong, partial_marking, tags, is_public, centre_id, created_at, updated_at";

// PostgREST caps every response at the project's `max_rows` (1000 by default),
// so anything larger than this must be fetched in several ranged requests.
const SERVER_PAGE = 1000;
// Rows per admin_get_question_bank_full call (keeps the request body small).
const ANSWER_CHUNK = 200;
// Hard ceiling for the "All" page size so a runaway bank can't freeze the tab.
const MAX_ALL_ROWS = 10000;

// Applies the shared filters to a select builder (used by the list and the topic list).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const applyFilters = (q: any, filters: BankFilters) => {
  if (filters.centreId) {
    // Centre admins see Bansal's shared global bank (centre_id IS NULL) plus
    // their own centre's private questions — but never another centre's.
    q = q.or(`centre_id.is.null,centre_id.eq.${filters.centreId}`);
  }
  if (filters.subject && filters.subject !== "All") q = q.eq("subject", filters.subject);
  if (filters.difficulty && filters.difficulty !== "All") {
    q = q.eq("difficulty", filters.difficulty.toLowerCase());
  }
  if (filters.classLevel && filters.classLevel !== "All") {
    // "Unclassified" is a synthetic bucket for existing untagged rows.
    q = filters.classLevel === "Unclassified" ? q.is("class_level", null) : q.eq("class_level", filters.classLevel);
  }
  if (filters.stream && filters.stream !== "All") {
    q = filters.stream === "Unclassified" ? q.is("stream", null) : q.eq("stream", filters.stream);
  }
  if (filters.testType && filters.testType !== "All") {
    q = filters.testType === "Unclassified" ? q.is("test_type", null) : q.eq("test_type", filters.testType);
  }
  if (filters.topic && filters.topic !== "All") q = q.eq("topic", filters.topic);
  if (filters.search) q = q.ilike("question_text", `%${filters.search}%`);
  return q;
};

type BankPage = { rows: BankQuestion[]; total: number };

const fetchBank = async (filters: BankFilters, paging: BankPaging): Promise<BankPage> => {
  const page = Math.max(1, paging.page ?? 1);
  const pageSize = paging.pageSize ?? 25;
  const sortKey = paging.sortKey ?? "created_at";
  const ascending = (paging.sortDir ?? "desc") === "asc";

  const buildQuery = (withCount: boolean) => {
    let q = supabase
      .from("question_bank")
      .select(LIST_COLUMNS, withCount ? { count: "exact" } : undefined)
      .order(sortKey, { ascending, nullsFirst: false })
      // Tie-breaker so rows never repeat or vanish between pages.
      .order("id", { ascending: true });
    q = applyFilters(q, filters);
    return q;
  };

  let rows: Array<Record<string, unknown> & { id: string }> = [];
  let total = 0;

  if (pageSize > 0) {
    // Fetch only the requested slice (PostgREST range is inclusive).
    const from = (page - 1) * pageSize;
    const { data, error, count } = await buildQuery(true).range(from, from + pageSize - 1);
    if (error) throw error;
    rows = (data ?? []) as unknown as typeof rows;
    total = count ?? rows.length;
  } else {
    // "All": walk the table in server-sized chunks until exhausted.
    for (let from = 0; from < MAX_ALL_ROWS; from += SERVER_PAGE) {
      const { data, error, count } = await buildQuery(from === 0).range(from, from + SERVER_PAGE - 1);
      if (error) throw error;
      const chunk = (data ?? []) as unknown as typeof rows;
      if (from === 0) total = count ?? chunk.length;
      rows.push(...chunk);
      if (chunk.length < SERVER_PAGE) break;
    }
    total = Math.max(total, rows.length);
  }
  if (rows.length === 0) return { rows: [] as BankQuestion[], total };

  // Fetch the gated answer columns through the staff-only RPC and merge.
  const ids = rows.map((r) => r.id);
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += ANSWER_CHUNK) chunks.push(ids.slice(i, i + ANSWER_CHUNK));
  const answerSets = await Promise.all(chunks.map((c) => supabase.rpc("admin_get_question_bank_full", { _ids: c })));
  type Ans = { id: string; correct_answer: unknown; numerical_answer: number | null; explanation: string | null };
  const ansMap = new Map<string, Omit<Ans, "id">>();
  for (const { data: ans } of answerSets) {
    for (const a of (ans ?? []) as Ans[]) {
      ansMap.set(a.id, { correct_answer: a.correct_answer, numerical_answer: a.numerical_answer, explanation: a.explanation });
    }
  }
  return {
    rows: rows.map((r) => ({
      ...r,
      ...(ansMap.get(r.id) ?? { correct_answer: null, numerical_answer: null, explanation: null }),
    })) as unknown as BankQuestion[],
    total,
  };
};

/** Distinct topics for the topic dropdown (ignores the topic/search filters themselves). */
const fetchTopics = async (filters: BankFilters): Promise<string[]> => {
  const set = new Set<string>();
  const base: BankFilters = { ...filters, topic: undefined, search: undefined };
  for (let from = 0; from < 50000; from += SERVER_PAGE) {
    let q = supabase.from("question_bank").select("topic").not("topic", "is", null).order("id", { ascending: true });
    q = applyFilters(q, base);
    const { data, error } = await q.range(from, from + SERVER_PAGE - 1);
    if (error) throw error;
    const chunk = (data ?? []) as Array<{ topic: string | null }>;
    chunk.forEach((r) => { if (r.topic) set.add(r.topic); });
    if (chunk.length < SERVER_PAGE) break;
  }
  return Array.from(set).sort();
};

export const useQuestionBank = (filters: BankFilters = {}, paging: BankPaging = {}) => {
  const qc = useQueryClient();
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: [
      ...QUESTION_BANK_KEY,
      "list",
      filters.subject ?? "All",
      filters.difficulty ?? "All",
      filters.classLevel ?? "All",
      filters.stream ?? "All",
      filters.testType ?? "All",
      filters.topic ?? "All",
      filters.search ?? "",
      filters.centreId ?? "global",
      paging.page ?? 1,
      paging.pageSize ?? 25,
      paging.sortKey ?? "created_at",
      paging.sortDir ?? "desc",
    ],
    queryFn: () => fetchBank(filters, paging),
    // Keep the previous page on screen while the next one loads (no flicker).
    placeholderData: keepPreviousData,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const { data: topics } = useQuery({
    queryKey: [
      ...QUESTION_BANK_KEY,
      "topics",
      filters.subject ?? "All",
      filters.difficulty ?? "All",
      filters.classLevel ?? "All",
      filters.stream ?? "All",
      filters.testType ?? "All",
      filters.centreId ?? "global",
    ],
    queryFn: () => fetchTopics(filters),
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  return {
    questions: data?.rows ?? [],
    total: data?.total ?? 0,
    topics: topics ?? [],
    loading: isLoading,
    fetching: isFetching,
    reload: () => qc.invalidateQueries({ queryKey: QUESTION_BANK_KEY }),
    refetch,
  };
};
