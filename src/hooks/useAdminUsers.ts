import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { TABLE_PAGE_SIZE_ALL } from "@/lib/tablePageSize";

export type AdminUserRow = {
  user_id: string;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  country: string | null;
  city: string | null;
  target_exam: string | null;
  plan: string;
  is_suspended: boolean;
  created_at: string;
  email: string | null;
  /** Self-signups start "pending" until approved (see set_signup_approval). */
  approval_status: "pending" | "approved" | "rejected";
  role: "student" | "center_admin" | "admin" | "super_admin" | "no_role";
};

export const ADMIN_USERS_KEY = ["admin-users"] as const;

const fetchAdminUsers = async (filter: string, search: string, page: number, pageSize: number) => {
  let query = supabase
    .from("profiles")
    .select(
      "user_id, full_name, phone, avatar_url, country, city, target_exam, plan, is_suspended, created_at, approval_status",
      { count: "exact" },
    )
    .order("created_at", { ascending: false });

  // Approval queue filters run in the database so counts and paging are exact.
  if (filter === "pending" || filter === "rejected") query = query.eq("approval_status", filter);

  if (search) query = query.or(`full_name.ilike.%${search}%,phone.ilike.%${search}%`);

  const size = pageSize === TABLE_PAGE_SIZE_ALL ? 10000 : pageSize;
  const from = pageSize === TABLE_PAGE_SIZE_ALL ? 0 : page * size;
  const to = from + size - 1;
  const { data: profiles, count, error } = await query.range(from, to);
  if (error) throw error;

  const userIds = (profiles ?? []).map((p) => p.user_id);
  const { data: roleRows } = userIds.length
    ? await supabase.from("user_roles").select("user_id, role").in("user_id", userIds)
    : { data: [] as { user_id: string; role: AdminUserRow["role"] }[] };

  const priority: Record<string, number> = {
    super_admin: 4,
    admin: 3,
    center_admin: 2,
    student: 1,
  };
  const roleByUser = new Map<string, AdminUserRow["role"]>();
  (roleRows ?? []).forEach((r) => {
    const cur = roleByUser.get(r.user_id);
    if (!cur || (priority[r.role] ?? 0) > (priority[cur] ?? 0)) {
      roleByUser.set(r.user_id, r.role as AdminUserRow["role"]);
    }
  });

  // No user_roles row means the account has not been granted a role: normally a
  // self-signup still waiting for approval (approval_status = 'pending'), which
  // only gets the 'student' role when approved. Never default it to "student".
  const merged: AdminUserRow[] = (profiles ?? []).map((p) => ({
    ...p,
    approval_status: (p.approval_status ?? "approved") as AdminUserRow["approval_status"],
    email: null,
    role: roleByUser.get(p.user_id) ?? "no_role",
  }));

  const visibleMerged = merged.filter((u) => u.role !== "super_admin");
  const isStatusFilter = filter === "all" || filter === "pending" || filter === "rejected";
  const filtered = isStatusFilter ? visibleMerged : visibleMerged.filter((u) => u.role === filter);
  const superAdminCount = merged.length - visibleMerged.length;
  return { rows: filtered, total: Math.max(0, (count ?? 0) - superAdminCount) };
};

export const useAdminUsers = (filter: string, search: string, page: number, pageSize: number) => {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: [...ADMIN_USERS_KEY, filter, search, page, pageSize],
    queryFn: () => fetchAdminUsers(filter, search, page, pageSize),
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    placeholderData: (prev) => prev,
  });

  return {
    rows: data?.rows ?? [],
    total: data?.total ?? 0,
    loading: isLoading,
    pageSize,
    reload: () => qc.invalidateQueries({ queryKey: ADMIN_USERS_KEY }),
  };
};
