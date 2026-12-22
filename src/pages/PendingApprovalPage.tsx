import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Clock, Loader2, LogOut, RefreshCw, XCircle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import Seo from "@/components/Seo";

/** How often the page re-checks the approval while it stays open. */
const POLL_MS = 30_000;

/**
 * Where self-signed-up students land until an admin (or the admin of the centre
 * they picked) approves them. ProtectedRoute sends pending/rejected students
 * here; once approved, this page forwards to the dashboard by itself.
 */
const PendingApprovalPage = () => {
  const navigate = useNavigate();
  const { session, role, roleReady, approvalStatus, loading, refreshRole, signOut } = useAuth();
  const [checking, setChecking] = useState(false);

  const isWaiting = approvalStatus === "pending";

  useEffect(() => {
    if (!isWaiting) return;
    const id = window.setInterval(() => { void refreshRole(); }, POLL_MS);
    return () => window.clearInterval(id);
  }, [isWaiting, refreshRole]);

  if (loading || (session && !roleReady)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }
  if (!session) return <Navigate to="/login" replace />;
  if (role !== "student") return <Navigate to="/admin/dashboard" replace />;
  if (approvalStatus !== "pending" && approvalStatus !== "rejected") {
    return <Navigate to="/dashboard" replace />;
  }

  const rejected = approvalStatus === "rejected";
  const Icon = rejected ? XCircle : Clock;

  const checkNow = async () => {
    setChecking(true);
    // On approval, the re-render redirects to /dashboard by itself.
    await refreshRole();
    setChecking(false);
  };

  const handleSignOut = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Seo title={rejected ? "Registration not approved" : "Awaiting approval"} raw description="Account approval status." noindex />
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-8 shadow-lg animate-fade-in-up">
        <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${rejected ? "bg-destructive/10" : "bg-primary/10"}`}>
          <Icon className={`h-7 w-7 ${rejected ? "text-destructive" : "text-primary"}`} />
        </div>

        <h1 className="mt-5 text-center font-display text-2xl font-black text-foreground">
          {rejected ? "Registration not approved" : "Your account is awaiting approval"}
        </h1>
        <p className="mt-3 text-center text-sm text-muted-foreground">
          {rejected
            ? "Your registration was not approved. If you think this is a mistake, please contact Bansal Classes or your centre."
            : "Thanks for signing up! Our team reviews every new registration. You'll get full access to your dashboard, courses and tests as soon as your account is approved. This page updates by itself."}
        </p>

        <div className="mt-6 flex flex-col gap-2">
          {!rejected && (
            <button
              onClick={checkNow}
              disabled={checking}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-primary to-accent px-4 py-2.5 text-sm font-bold text-primary-foreground hover:opacity-90 disabled:opacity-60 transition-opacity"
            >
              {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Check status
            </button>
          )}
          <Link
            to="/contact"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-muted/50 transition-colors"
          >
            Contact us
          </Link>
          <button
            onClick={handleSignOut}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
};

export default PendingApprovalPage;
