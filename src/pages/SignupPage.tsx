import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Flame, Mail, Eye, EyeOff, Phone, User, MapPin, Check, Sparkles, Loader2, Building2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import Seo from "@/components/Seo";

const SignupPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const verifiedPhone = (searchParams.get("phone") ?? "").replace(/\D/g, "").slice(-10);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleGoogleSignUp = async () => {
    setGoogleLoading(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) {
      setGoogleLoading(false);
      toast.error("Could not sign up with Google. Please try again.");
    }
    // Browser will redirect to Google on success
  };
  const [form, setForm] = useState({
    full_name: "",
    countryCode: "+91",
    phone: "",
    email: "",
    password: "",
    target_exam: "IIT JEE",
    class_level: "Class 11",
    city: "",
    country: "India",
    is_bansal_offline_student: "no" as "yes" | "no",
    centre_id: "",
  });

  useEffect(() => {
    if (verifiedPhone) setForm((current) => ({ ...current, countryCode: "+91", phone: verifiedPhone }));
  }, [verifiedPhone]);

  const [centers, setCenters] = useState<Array<{ id: string; city: string; area: string | null; state: string; is_pinned?: boolean }>>([]);
  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("centres")
        .select("id, city, area, state, is_pinned")
        .eq("is_published", true)
        .order("is_pinned", { ascending: false })
        .order("city", { ascending: true });
      setCenters(data ?? []);
    })();
  }, []);

  const update = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const handleSignup = async () => {
    if (!form.full_name || !form.phone || !form.email || !form.password) {
      toast.error("Name, phone, email and password are required");
      return;
    }
    if (form.countryCode === "+91" && !/^[6-9]\d{9}$/.test(form.phone)) {
      toast.error("Enter a valid 10-digit Indian mobile number");
      return;
    }
    if (form.password.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    if (form.is_bansal_offline_student === "yes" && !form.centre_id) {
      toast.error("Please select your Bansal centre");
      return;
    }

    setSubmitting(true);
    const redirectUrl = `${window.location.origin}/auth/callback`;

    const { error } = await supabase.auth.signUp({
      email: form.email,
      password: form.password,
      options: {
        emailRedirectTo: redirectUrl,
        data: {
          full_name: form.full_name,
          phone: `${form.countryCode}${form.phone}`,
          target_exam: form.target_exam,
          class_level: form.class_level,
          city: form.city,
          country: form.country,
          is_bansal_offline_student: form.is_bansal_offline_student === "yes",
          centre_id: form.is_bansal_offline_student === "yes" ? form.centre_id : "",
        },
      },
    });

    setSubmitting(false);

    if (error) {
      if (error.message.toLowerCase().includes("already")) {
        toast.error("An account with this email already exists. Please log in.");
      } else {
        toast.error(error.message);
      }
      return;
    }

    toast.success("Verification email sent! Check your inbox.", {
      description: "Your account will be activated once our team approves your registration.",
    });
    navigate(`/verify-email?email=${encodeURIComponent(form.email)}`);
  };

  return (
    <div className="flex min-h-screen">
      <Seo title="Sign Up" raw description="Create your Bansal Classes account." noindex />
      {/* Left Panel */}
      <div className="hidden w-[60%] grid-texture p-12 lg:flex lg:flex-col lg:justify-center" style={{ background: "linear-gradient(135deg, hsl(222 47% 11%) 0%, hsl(222 47% 18%) 50%, hsl(222 47% 15%) 100%)" }}>
        <div className="mx-auto max-w-md">
          <div className="flex items-center gap-3 mb-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-accent">
              <Flame className="h-7 w-7 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-2xl font-black font-display text-white">Bansal Classes</h1>
              <p className="text-sm text-white/85">Start Now, Reach Your Destination</p>
            </div>
          </div>
          <div className="space-y-5 mt-12">
            {["Live classes from top educators", "JEE/NEET test series with rank", "AI doubt solver — available 24/7"].map((t) => (
              <div key={t} className="flex items-center gap-3">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary/30">
                  <Check className="h-4 w-4 text-white" />
                </div>
                <span className="text-sm font-medium text-white">{t}</span>
              </div>
            ))}
          </div>
          <p className="mt-12 text-sm text-white/85">Join 50,000+ students already learning</p>
          <Sparkles className="mt-8 h-6 w-6 text-accent animate-pulse" />
        </div>
      </div>

      {/* Right Panel */}
      <div className="flex flex-1 items-center justify-center bg-form p-8 overflow-y-auto">
        <div className="w-full max-w-sm">
          <Link to="/" className="inline-flex items-center gap-1.5 mb-4 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-4 w-4" /> Back to home
          </Link>
          <h2 className="text-2xl font-black font-display text-foreground">Create Account</h2>
          <p className="mt-1 text-sm text-muted-foreground">Start your preparation journey</p>

          <button
            onClick={handleGoogleSignUp}
            disabled={googleLoading}
            className="mt-5 w-full rounded-lg border border-border py-3 text-sm font-semibold text-foreground hover:bg-background disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
          >
            {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (
              <svg className="h-4 w-4" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
            )}
            Continue with Google
          </button>

          <div className="relative my-4">
            <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-border" /></div>
            <div className="relative flex justify-center"><span className="bg-form px-2 text-xs text-muted-foreground">or sign up with email</span></div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium text-foreground">Full Name</label>
              <div className="relative mt-1">
                <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input value={form.full_name} onChange={(e) => update("full_name", e.target.value)} type="text" placeholder="Enter your name" className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary outline-none" />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-foreground">Phone Number</label>
              <div className="mt-1 flex gap-2">
                <select value={form.countryCode} onChange={(e) => update("countryCode", e.target.value)} className="rounded-lg border border-border bg-background px-3 py-2.5 text-sm font-medium text-foreground">
                  <option value="+91">IN +91</option>
                  <option value="+971">AE +971</option>
                </select>
                <input value={form.phone} onChange={(e) => update("phone", e.target.value.replace(/\D/g, ""))} type="tel" inputMode="numeric" maxLength={15} placeholder="Phone number" className="flex-1 rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary outline-none" />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-foreground">Email</label>
              <div className="relative mt-1">
                <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input value={form.email} onChange={(e) => update("email", e.target.value)} type="email" placeholder="you@example.com" className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary outline-none" />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-foreground">Password</label>
              <div className="relative mt-1">
                <input value={form.password} onChange={(e) => update("password", e.target.value)} type={showPassword ? "text" : "password"} placeholder="Min 8 characters" className="w-full rounded-lg border border-border bg-background py-2.5 px-3 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary outline-none" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-foreground">Target Exam</label>
                <select value={form.target_exam} onChange={(e) => update("target_exam", e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground">
                  <option>IIT JEE</option>
                  <option>NEET</option>
                  <option>Boards</option>
                  <option>JEE + NEET</option>
                </select>
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">Class</label>
                <select value={form.class_level} onChange={(e) => update("class_level", e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground">
                  <option>Class 1</option>
                  <option>Class 2</option>
                  <option>Class 3</option>
                  <option>Class 4</option>
                  <option>Class 5</option>
                  <option>Class 6</option>
                  <option>Class 7</option>
                  <option>Class 8</option>
                  <option>Class 9</option>
                  <option>Class 10</option>
                  <option>Class 11</option>
                  <option>Class 12</option>
                  <option>Dropper</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-foreground">City</label>
                <div className="relative mt-1">
                  <MapPin className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input value={form.city} onChange={(e) => update("city", e.target.value)} type="text" placeholder="City" className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary outline-none" />
                </div>
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">Country</label>
                <select value={form.country} onChange={(e) => update("country", e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground">
                  <option>India</option>
                </select>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-background/40 p-3 space-y-2">
              <label className="text-sm font-medium text-foreground inline-flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" /> Are you studying at a Bansal offline centre?
              </label>
              <div className="flex gap-2">
                {(["no", "yes"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => update("is_bansal_offline_student", v)}
                    className={`flex-1 rounded-md border px-3 py-2 text-xs font-bold uppercase ${
                      form.is_bansal_offline_student === v
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground"
                    }`}
                  >
                    {v === "yes" ? "Yes" : "No"}
                  </button>
                ))}
              </div>
              {form.is_bansal_offline_student === "yes" && (
                <select
                  value={form.centre_id}
                  onChange={(e) => update("centre_id", e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                >
                  <option value="">Choose your centre…</option>
                  {centers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.city}{c.area && c.area !== c.city ? ` — ${c.area}` : ""}, {c.state}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button onClick={handleSignup} disabled={submitting} className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-primary to-accent py-3 text-sm font-bold text-primary-foreground hover:opacity-90 disabled:opacity-60 transition-opacity">
              {submitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Creating Account...</> : "Create Account"}
            </button>
          </div>

          <div className="mt-4 text-center">
            <span className="text-sm text-muted-foreground">Already have an account? </span>
            <Link to="/login" className="text-sm font-semibold text-primary hover:text-primary-dark">Login →</Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SignupPage;
