import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ADMIN_USERS_KEY } from "@/hooks/useAdminUsers";

/**
 * Self-signups wait in the Users list as `approval_status = 'pending'` until an
 * admin / super admin, or the centre admin of the centre they picked, approves
 * them (server: `set_signup_approval`, migration 20261222140000).
 *
 * Approving grants the 'student' role, enrolls their free class courses and
 * moves them to the Students list. Rejecting keeps the account as 'rejected'
 * (it can still be approved later).
 */
export const setSignupApproval = async (userIds: string[], approve: boolean): Promise<number> => {
  if (userIds.length === 0) return 0;
  const { data, error } = await supabase.rpc("set_signup_approval", {
    _user_ids: userIds,
    _approve: approve,
  });
  if (error) {
    if (/forbidden/i.test(error.message)) {
      throw new Error("You can only approve students who registered for your centre.");
    }
    throw new Error(error.message);
  }
  return data ?? 0;
};

/** Live count of signups awaiting approval (RLS-scoped for centre admins). */
export const usePendingSignupCount = () =>
  useQuery({
    queryKey: [...ADMIN_USERS_KEY, "pending-count"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("profiles")
        .select("user_id", { count: "exact", head: true })
        .eq("approval_status", "pending");
      if (error) throw error;
      return count ?? 0;
    },
    staleTime: 60 * 1000,
  });
