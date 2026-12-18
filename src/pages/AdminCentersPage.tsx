import { useEffect, useMemo, useState } from "react";
import { Building2, Copy, KeyRound, Loader2, Pencil, Plus, Save, Trash2, Upload, X, Users, FileSpreadsheet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import useDebouncedValue from "@/hooks/useDebouncedValue";
import { toast } from "sonner";
import { copyToClipboard } from "@/lib/clipboard";
import { extractEdgeFunctionError } from "@/lib/edgeFunctionError";
import CenterStaffModal from "@/components/CenterStaffModal";
import BulkCsvDialog, { type CsvField } from "@/components/BulkCsvDialog";
import AspectRatioHint from "@/components/admin/AspectRatioHint";
import CityAutocompleteInput from "@/components/CityAutocompleteInput";
import { usePagination } from "@/hooks/usePagination";
import TablePagination from "@/components/TablePagination";

type Center = {
  id: string;
  slug: string;
  city: string;
  area: string | null;
  state: string;
  region: string;
  address: string;
  phone: string;
  email: string | null;
  is_hq: boolean;
  city_code: string | null;
  centre_code: string | null;
  roll_prefix: string | null;
  is_suspended: boolean;
  established: number | null;
  theme: string;
  image_url: string | null;
  verified: boolean;
  is_published: boolean;
  sort_order: number;
  is_featured: boolean;
  featured_rank: number | null;
  is_pinned: boolean;
  facilities: string[] | null;
  students_mentored: string | null;
  students_mentored_note: string | null;
  selections_count: string | null;
  selections_year: number | null;
  selections_note: string | null;
};

const FACILITY_SUGGESTIONS = [
  "AC classrooms",
  "Doubt clinics",
  "Library & reading hall",
  "Mock test infrastructure",
  "Mentor support",
  "Parent-teacher meets",
  "In-house CBT infrastructure",
  "Hostel / Residential",
];

const REGIONS = ["North", "South", "East", "West", "Central"];
const THEMES = ["metro", "hills", "heritage", "coastal", "temple", "plains", "east", "tier2"];

const blank: Partial<Center> = {
  slug: "",
  city: "",
  area: "",
  state: "",
  region: "North",
  address: "",
  phone: "",
  email: "",
  is_hq: false,
  city_code: "",
  centre_code: "",
  roll_prefix: "",
  is_suspended: false,
  established: undefined as any,
  theme: "metro",
  image_url: "",
  verified: false,
  is_published: true,
  sort_order: 0,
  is_featured: false,
  featured_rank: null,
  is_pinned: false,
  facilities: [],
  students_mentored: "",
  students_mentored_note: "",
  selections_count: "",
  selections_year: null,
  selections_note: "",
};

const slugify = (s: string) =>
  s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const AdminCentersPage = () => {
  const [items, setItems] = useState<Center[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [region, setRegion] = useState("All");
  const [form, setForm] = useState<Partial<Center>>(blank);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [staffCenter, setStaffCenter] = useState<Center | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [loginByCenter, setLoginByCenter] = useState<Record<string, string[]>>({});

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("centres")
      .select("*")
      .limit(500);
    if (error) toast.error(error.message);
    const list = (data ?? []) as Center[];
    // Alphabetical by city with pinned (incl. HQ / Kota) first
    list.sort((a, b) => {
      const aPin = (a as any).is_pinned || a.is_hq || a.city.toLowerCase() === "kota" ? 0 : 1;
      const bPin = (b as any).is_pinned || b.is_hq || b.city.toLowerCase() === "kota" ? 0 : 1;
      if (aPin !== bPin) return aPin - bPin;
      return a.city.localeCompare(b.city, "en", { sensitivity: "base" });
    });
    setItems(list);
    setLoading(false);

    // Fetch login emails for each centre (centre_admin staff)
    if (list.length) {
      const ids = list.map((c) => c.id);
      const { data: staff } = await (supabase as any)
        .from("centre_staff")
        .select("centre_id, user_id")
        .in("centre_id", ids);
      const userIds = Array.from(new Set((staff ?? []).map((s: any) => s.user_id)));
      if (userIds.length) {
        const { data: emails } = await (supabase as any).rpc("admin_emails_for_user_ids", {
          _user_ids: userIds,
        });
        const emailMap = new Map<string, string>(
          (emails ?? []).map((e: any) => [e.user_id, e.email]),
        );
        const map: Record<string, string[]> = {};
        for (const s of staff ?? []) {
          const em = emailMap.get((s as any).user_id);
          if (!em) continue;
          (map[(s as any).centre_id] ||= []).push(em);
        }
        setLoginByCenter(map);
      } else {
        setLoginByCenter({});
      }
    }
  };
  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return items.filter((c) => {
      if (region !== "All" && c.region !== region) return false;
      if (!q) return true;
      return (
        c.city.toLowerCase().includes(q) ||
        c.state.toLowerCase().includes(q) ||
        (c.area ?? "").toLowerCase().includes(q) ||
        c.slug.includes(q)
      );
    });
  }, [items, debouncedSearch, region]);

  const { paged, page, setPage, totalPages, total, pageSize, setPageSize } = usePagination(filtered, 25);

  const startEdit = (c: Center) => {
    setEditingId(c.id);
    setForm({
      ...c,
      area: c.area ?? "",
      email: c.email ?? "",
      image_url: c.image_url ?? "",
      facilities: Array.isArray(c.facilities) ? c.facilities : [],
      students_mentored: c.students_mentored ?? "",
      students_mentored_note: c.students_mentored_note ?? "",
      selections_count: c.selections_count ?? "",
      selections_year: c.selections_year ?? null,
      selections_note: c.selections_note ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const reset = () => {
    setEditingId(null);
    setForm(blank);
  };

  const uploadImage = async (file: File) => {
    setUploading(true);
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `centers/${slugify(form.slug || form.city || "center")}-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("site-content").upload(path, file, { upsert: true });
    if (error) {
      setUploading(false);
      toast.error(error.message);
      return;
    }
    const { data } = supabase.storage.from("site-content").getPublicUrl(path);
    setForm((f) => ({ ...f, image_url: data.publicUrl }));
    setUploading(false);
    toast.success("Image uploaded");
  };

  const save = async () => {
    if (!form.city || !form.state) return toast.error("City and State are required");
    const centreCode = (form.centre_code as string)?.trim() || "";
    if (centreCode && !/^\d{1,4}$/.test(centreCode)) {
      return toast.error("Centre code must contain one to four digits");
    }
    const rollPrefix = (form.roll_prefix as string)?.trim() || "";
    if (rollPrefix && !/^\d{3}$/.test(rollPrefix)) {
      return toast.error("Roll prefix must be exactly 3 digits (e.g. 160)");
    }
    if (rollPrefix && form.is_hq) {
      return toast.error("Kota HQ keeps manual roll numbers — leave the roll prefix blank");
    }
    const slug = form.slug || slugify(`${form.city}${form.area ? "-" + form.area : ""}`);
    setSaving(true);
    const payload = {
      slug,
      city: form.city,
      area: form.area || null,
      state: form.state,
      region: form.region || "North",
      address: form.address || "",
      phone: form.phone || "",
      email: form.email || null,
      is_hq: !!form.is_hq,
      city_code: (form.city_code as string)?.trim().toUpperCase() || null,
      centre_code: centreCode || null,
      roll_prefix: rollPrefix || null,
      established: form.established ? Number(form.established) : null,
      theme: form.theme || "metro",
      image_url: form.image_url || null,
      verified: !!form.verified,
      is_published: form.is_published ?? true,
      sort_order: Number(form.sort_order ?? 0),
      is_featured: !!form.is_featured,
      featured_rank: form.featured_rank == null || (form.featured_rank as any) === "" ? null : Number(form.featured_rank),
      is_pinned: !!form.is_pinned,
      facilities: Array.isArray(form.facilities)
        ? (form.facilities as string[]).map((s) => s.trim()).filter(Boolean)
        : [],
      students_mentored: (form.students_mentored as string)?.trim() || null,
      students_mentored_note: (form.students_mentored_note as string)?.trim() || null,
      selections_count: (form.selections_count as string)?.trim() || null,
      selections_year:
        form.selections_year == null || (form.selections_year as any) === ""
          ? null
          : Number(form.selections_year),
      selections_note: (form.selections_note as string)?.trim() || null,
    };
    const { error } = editingId
      ? await supabase.from("centres").update(payload).eq("id", editingId)
      : await supabase.from("centres").insert(payload);
    setSaving(false);
    if (error) {
      return toast.error(/centres_roll_prefix_uniq/.test(error.message)
        ? "This roll prefix is already used by another centre"
        : error.message);
    }
    toast.success(editingId ? "Centre updated" : "Centre added");
    reset();
    load();
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this center?")) return;
    const { error } = await supabase.from("centres").delete().eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Deleted");
      load();
    }
  };

  const togglePublish = async (c: Center) => {
    const { error } = await supabase
      .from("centres")
      .update({ is_published: !c.is_published })
      .eq("id", c.id);
    if (error) toast.error(error.message);
    else load();
  };

  const toggleSuspend = async (c: Center) => {
    const suspending = !c.is_suspended;
    if (suspending) {
      const reason = prompt(
        `Suspend ${c.city}? This BLOCKS all student & staff logins for this centre, kicks live sessions, and hides it from the public site. Optionally add a reason:`,
        "",
      );
      if (reason === null) return; // cancelled
      const { error } = await supabase
        .from("centres")
        .update({ is_suspended: true, suspended_at: new Date().toISOString(), suspension_reason: reason || null })
        .eq("id", c.id);
      if (error) return toast.error(error.message);
      toast.success(`${c.city} suspended`);
    } else {
      const { error } = await supabase
        .from("centres")
        .update({ is_suspended: false, suspended_at: null, suspension_reason: null })
        .eq("id", c.id);
      if (error) return toast.error(error.message);
      toast.success(`${c.city} reinstated`);
    }
    load();
  };

  const togglePin = async (c: Center) => {
    const { error } = await supabase
      .from("centres")
      .update({ is_pinned: !c.is_pinned })
      .eq("id", c.id);
    if (error) toast.error(error.message);
    else {
      toast.success(c.is_pinned ? "Unpinned" : "Pinned to top");
      load();
    }
  };

  const resetLogin = async (email: string, centreId: string) => {
    const tempPw = `Bansal@${Math.random().toString(36).slice(2, 8)}${Math.floor(Math.random() * 90 + 10)}`;
    const { data, error } = await supabase.functions.invoke("admin-create-center-user", {
      body: { action: "reset_password", email, password: tempPw, centre_id: centreId },
    });
    if (error || (data as any)?.error) {
      return toast.error(await extractEdgeFunctionError(error, data, "Could not reset password"));
    }
    await copyToClipboard(`${email} / ${tempPw}`, "Password reset · credentials copied");
  };

  const parseBool = (v: string) => /^(true|yes|y|1)$/i.test(v.trim());
  const csvFields: CsvField[] = [
    { key: "city", label: "City", required: true, example: "Kota" },
    { key: "area", label: "Area", example: "Rajeev Gandhi Nagar" },
    { key: "state", label: "State", required: true, example: "Rajasthan" },
    { key: "region", label: "Region", example: "North" },
    { key: "address", label: "Address", example: "Gaurav Tower, Kota" },
    { key: "phone", label: "Phone", example: "+91 7442436001" },
    { key: "email", label: "Email", example: "kota@bansal.com" },
    { key: "established", label: "Established", parse: (v) => Number(v), example: "1991" },
    { key: "theme", label: "Theme", example: "metro" },
    { key: "image_url", label: "Image URL", example: "" },
    { key: "city_code", label: "City Code", example: "BLR" },
    { key: "centre_code", label: "Centre Code", example: "01" },
    { key: "roll_prefix", label: "Roll Prefix", example: "160" },
    { key: "is_hq", label: "Is HQ", parse: parseBool, example: "false" },
    { key: "is_pinned", label: "Pin to Top", parse: parseBool, example: "false" },
    { key: "verified", label: "Verified", parse: parseBool, example: "true" },
    { key: "is_published", label: "Published", parse: parseBool, example: "true" },
    { key: "sort_order", label: "Sort Order", parse: (v) => Number(v), example: "10" },
    { key: "slug", label: "Slug", example: "kota-rajeev-gandhi-nagar" },
  ];

  return (
    <div className="space-y-6 p-4 lg:p-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <Building2 className="h-7 w-7 text-primary" />
          <div>
            <h1 className="text-2xl font-black">Centres</h1>
            <p className="text-sm text-muted-foreground">
              Manage Bansal Classes centres shown on the public Centres page.
            </p>
          </div>
        </div>
        <button
          onClick={() => setBulkOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-bold hover:bg-muted"
        >
          <FileSpreadsheet className="h-4 w-4" /> Bulk import / export
        </button>
      </div>

      {/* Form */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-bold">
            <Plus className="h-4 w-4" /> {editingId ? "Edit Centre" : "Add Centre"}
          </h2>
          {editingId && (
            <button onClick={reset} className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
              <X className="h-3 w-3" /> Cancel edit
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <CityAutocompleteInput
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
            placeholder="City *"
            value={form.city ?? ""}
            onChange={(city) => setForm({ ...form, city })}
            onSelectCity={(city, state) => setForm({ ...form, city, state })}
          />
          <input className="rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="Area (optional)" value={form.area ?? ""} onChange={(e) => setForm({ ...form, area: e.target.value })} />
          <input className="rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="State *" value={form.state ?? ""} onChange={(e) => setForm({ ...form, state: e.target.value })} />
          <select className="rounded-lg border border-border bg-background px-3 py-2 text-sm" value={form.region ?? "North"} onChange={(e) => setForm({ ...form, region: e.target.value })}>
            {REGIONS.map((r) => <option key={r}>{r}</option>)}
          </select>
          <select className="rounded-lg border border-border bg-background px-3 py-2 text-sm" value={form.theme ?? "metro"} onChange={(e) => setForm({ ...form, theme: e.target.value })}>
            {THEMES.map((t) => <option key={t}>{t}</option>)}
          </select>
          <input className="rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="Slug (auto)" value={form.slug ?? ""} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
          <input className="rounded-lg border border-border bg-background px-3 py-2 text-sm uppercase" maxLength={3} placeholder="City code (e.g. BLR)" value={form.city_code ?? ""} onChange={(e) => setForm({ ...form, city_code: e.target.value.toUpperCase() })} title="3-letter city code, shared by all centres in this city. Used for roll numbers. Leave blank for HQ." />
          <input className="rounded-lg border border-border bg-background px-3 py-2 text-sm" inputMode="numeric" pattern="[0-9]*" maxLength={4} placeholder="Centre code (e.g. 0123)" value={form.centre_code ?? ""} onChange={(e) => setForm({ ...form, centre_code: e.target.value.replace(/\D/g, "").slice(0, 4) })} title="One to four digits, unique within the city. Roll numbers become {CITY}{CENTRE}{0001}. Leave blank for HQ." />
          <input className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono" inputMode="numeric" pattern="[0-9]*" maxLength={3} placeholder="Roll prefix (e.g. 160)" value={form.roll_prefix ?? ""} onChange={(e) => setForm({ ...form, roll_prefix: e.target.value.replace(/\D/g, "").slice(0, 3) })} title="3 digits, unique across all centres. New student rolls become {PREFIX}{YY}{001-999}, e.g. 16026001. Only this centre can issue rolls in this range. Leave blank for HQ." />
          <textarea className="rounded-lg border border-border bg-background px-3 py-2 text-sm md:col-span-3" rows={2} placeholder="Address" value={form.address ?? ""} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <input className="rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="Phone" value={form.phone ?? ""} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <input className="rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="Email" value={form.email ?? ""} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input type="number" className="rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="Established Year" value={form.established ?? ("" as any)} onChange={(e) => setForm({ ...form, established: e.target.value ? Number(e.target.value) : (undefined as any) })} />
          <input type="number" className="rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="Sort order" value={form.sort_order ?? 0} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form.is_hq} onChange={(e) => setForm({ ...form, is_hq: e.target.checked })} /> Headquarters</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form.is_pinned} onChange={(e) => setForm({ ...form, is_pinned: e.target.checked })} /> Pin to top</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form.verified} onChange={(e) => setForm({ ...form, verified: e.target.checked })} /> Verified</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.is_published ?? true} onChange={(e) => setForm({ ...form, is_published: e.target.checked })} /> Published</label>
          <label className="flex items-center gap-2 text-sm md:col-span-1"><input type="checkbox" checked={!!form.is_featured} onChange={(e) => setForm({ ...form, is_featured: e.target.checked })} /> Flagship (homepage highlight)</label>
          <input type="number" className="rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="Flagship order (1 = first)" value={form.featured_rank ?? ("" as any)} onChange={(e) => setForm({ ...form, featured_rank: e.target.value === "" ? null : Number(e.target.value) })} />
        </div>

        {/* Centre-level details */}
        <div className="mt-6 rounded-xl border border-border bg-muted/30 p-4">
          <p className="mb-3 text-sm font-bold text-bansal-black">Centre details (shown on detail page)</p>
          <div className="grid gap-3 md:grid-cols-3">
            <input
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
              placeholder="Students mentored (e.g. 1L+)"
              value={(form.students_mentored as string) ?? ""}
              onChange={(e) => setForm({ ...form, students_mentored: e.target.value })}
            />
            <input
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm md:col-span-2"
              placeholder="Students mentored note (e.g. Since 1991)"
              value={(form.students_mentored_note as string) ?? ""}
              onChange={(e) => setForm({ ...form, students_mentored_note: e.target.value })}
            />
            <input
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
              placeholder="Selections count (e.g. 2,500+)"
              value={(form.selections_count as string) ?? ""}
              onChange={(e) => setForm({ ...form, selections_count: e.target.value })}
            />
            <input
              type="number"
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
              placeholder="Selections year (e.g. 2024)"
              value={(form.selections_year as any) ?? ""}
              onChange={(e) =>
                setForm({ ...form, selections_year: e.target.value === "" ? null : Number(e.target.value) })
              }
            />
            <input
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm"
              placeholder="Selections note (e.g. JEE & NEET combined)"
              value={(form.selections_note as string) ?? ""}
              onChange={(e) => setForm({ ...form, selections_note: e.target.value })}
            />
          </div>
          <div className="mt-4">
            <label className="text-xs font-bold text-muted-foreground">
              Facilities (tick the ones available at this centre)
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {FACILITY_SUGGESTIONS.map((f) => {
                const current = (form.facilities as string[]) ?? [];
                const active = current.includes(f);
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        facilities: active ? current.filter((x) => x !== f) : [...current, f],
                      })
                    }
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? "border-bansal-blue bg-bansal-blue text-white"
                        : "border-border bg-background text-muted-foreground hover:border-bansal-blue/40"
                    }`}
                  >
                    {f}
                  </button>
                );
              })}
            </div>
            <input
              className="mt-3 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              placeholder="Add custom facilities (comma separated) and press Enter"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const val = (e.target as HTMLInputElement).value;
                  const extras = val.split(",").map((s) => s.trim()).filter(Boolean);
                  if (extras.length) {
                    const current = (form.facilities as string[]) ?? [];
                    const merged = Array.from(new Set([...current, ...extras]));
                    setForm({ ...form, facilities: merged });
                    (e.target as HTMLInputElement).value = "";
                  }
                }
              }}
            />
            {((form.facilities as string[]) ?? []).filter((f) => !FACILITY_SUGGESTIONS.includes(f)).length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {((form.facilities as string[]) ?? [])
                  .filter((f) => !FACILITY_SUGGESTIONS.includes(f))
                  .map((f) => (
                    <span
                      key={f}
                      className="inline-flex items-center gap-1 rounded-full bg-bansal-blue/10 px-3 py-1 text-xs font-semibold text-bansal-blue"
                    >
                      {f}
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            facilities: ((form.facilities as string[]) ?? []).filter((x) => x !== f),
                          })
                        }
                        className="text-bansal-blue/60 hover:text-bansal-blue"
                      >
                        ×
                      </button>
                    </span>
                  ))}
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto] items-end">
          <div>
            <label className="text-xs font-bold text-muted-foreground">Centre image</label>
            <AspectRatioHint ratio="16:9" size="1600×900" note="centre cover photo" />
            <div className="mt-1 flex items-center gap-3">
              {form.image_url ? (
                <img src={form.image_url} alt="" className="aspect-[16/9] w-40 rounded-lg object-cover object-center border border-border" />
              ) : (
                <div className="aspect-[16/9] w-40 rounded-lg border border-dashed border-border bg-muted/40 flex items-center justify-center text-[10px] text-muted-foreground">No image</div>
              )}
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-bold cursor-pointer hover:bg-muted">
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Upload
                <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadImage(e.target.files[0])} />
              </label>
              {form.image_url && (
                <button onClick={() => setForm({ ...form, image_url: "" })} className="text-xs text-destructive hover:underline">Remove</button>
              )}
            </div>
          </div>
          <button onClick={save} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {editingId ? "Update" : "Add"} Centre
          </button>
        </div>
      </div>

      {/* Filter */}
      <div className="flex flex-wrap gap-2 items-center">
        <input
          placeholder="Search city, state, slug…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 min-w-[200px] rounded-lg border border-border bg-background px-3 py-2 text-sm"
        />
        <select value={region} onChange={(e) => setRegion(e.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <option>All</option>
          {REGIONS.map((r) => <option key={r}>{r}</option>)}
        </select>
        <span className="text-xs text-muted-foreground">{filtered.length} of {items.length}</span>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        {loading ? (
          <div className="flex h-40 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Centre</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">State</th>
                  <th className="px-4 py-3">Region</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Login</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {paged.map((c) => {
                  const logins = loginByCenter[c.id] ?? [];
                  return (
                  <tr key={c.id} className="border-t border-border hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold">{c.city}{c.area && c.area !== c.city ? ` — ${c.area}` : ""}</div>
                      <div className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5">
                        <span>{c.slug}</span>
                        {c.is_hq && <span className="rounded bg-primary/10 text-primary px-1 font-bold">HQ</span>}
                        {c.is_pinned && !c.is_hq && <span className="rounded bg-accent/20 text-accent-foreground px-1 font-bold">PINNED</span>}
                        {c.verified && <span className="rounded bg-green-100 text-green-700 px-1 font-bold">Verified</span>}
                        {c.is_suspended && <span className="rounded bg-destructive/15 text-destructive px-1 font-bold">SUSPENDED</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {c.is_hq ? (
                        <span className="text-[11px] text-muted-foreground italic">manual</span>
                      ) : c.roll_prefix ? (
                        <code className="text-xs font-mono font-bold" title="Roll numbers: prefix + year + serial">{c.roll_prefix}<span className="text-muted-foreground">YY###</span></code>
                      ) : c.city_code && c.centre_code ? (
                        <code className="text-xs font-mono font-bold" title="Legacy format — set a roll prefix to use the new one">{c.city_code}{c.centre_code}</code>
                      ) : (
                        <span className="text-[11px] text-amber-600" title="Set city + centre code to enable roll numbers">— set —</span>
                      )}
                    </td>
                    <td className="px-4 py-3">{c.state}</td>
                    <td className="px-4 py-3">{c.region}</td>
                    <td className="px-4 py-3 text-xs">{c.phone}</td>
                    <td className="px-4 py-3 text-xs">
                      {logins.length === 0 ? (
                        <button
                          onClick={() => setStaffCenter(c)}
                          className="inline-flex items-center gap-1 text-xs text-muted-foreground italic hover:text-primary"
                          title="Create login"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <div className="space-y-0.5">
                          {logins.slice(0, 2).map((em) => (
                            <div key={em} className="flex items-center gap-1.5">
                              <code className="text-[11px] font-mono">{em}</code>
                              <button
                                onClick={() => copyToClipboard(em, "Email copied")}
                                className="inline-flex items-center text-primary hover:text-primary/80"
                                title="Copy email"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                              <button
                                onClick={() => resetLogin(em, c.id)}
                                className="inline-flex items-center text-amber-600 hover:text-amber-700"
                                title="Generate temp password & copy credentials"
                              >
                                <KeyRound className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                          {logins.length > 2 && (
                            <button onClick={() => setStaffCenter(c)} className="text-[10px] text-muted-foreground hover:underline">
                              +{logins.length - 2} more
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <button onClick={() => togglePublish(c)} className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${c.is_published ? "bg-green-100 text-green-700" : "bg-muted text-muted-foreground"}`}>
                        {c.is_published ? "Published" : "Hidden"}
                      </button>
                      <button onClick={() => togglePin(c)} title={c.is_pinned ? "Unpin" : "Pin to top"} className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${c.is_pinned ? "bg-accent/30 text-accent-foreground" : "bg-muted text-muted-foreground hover:bg-accent/20"}`}>
                        {c.is_pinned ? "★ Pinned" : "☆ Pin"}
                      </button>
                      {!c.is_hq && (
                        <button onClick={() => toggleSuspend(c)} title={c.is_suspended ? "Reinstate centre" : "Suspend centre (blocks all logins)"} className={`ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${c.is_suspended ? "bg-destructive/20 text-destructive" : "bg-muted text-muted-foreground hover:bg-destructive/10 hover:text-destructive"}`}>
                        {c.is_suspended ? "Reinstate" : "Suspend"}
                      </button>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button onClick={() => setStaffCenter(c)} className="inline-flex items-center text-primary hover:text-primary/80" title="Login & Staff">
                          <Users className="h-4 w-4" />
                        </button>
                        <button onClick={() => startEdit(c)} className="inline-flex items-center text-primary hover:text-primary/80" title="Edit">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button onClick={() => remove(c.id)} className="inline-flex items-center text-destructive hover:text-destructive/70" title="Delete">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr><td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">No centres match.</td></tr>
                )}
              </tbody>
            </table>
            <TablePagination page={page} totalPages={totalPages} total={total} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} />
          </div>
        )}
      </div>

      {staffCenter && (
        <CenterStaffModal
          centerId={staffCenter.id}
          centerName={`${staffCenter.city}${staffCenter.area && staffCenter.area !== staffCenter.city ? " — " + staffCenter.area : ""}`}
          onClose={() => setStaffCenter(null)}
        />
      )}

      <BulkCsvDialog
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk import / export Centres"
        description="Upload a CSV to upsert centres by slug. Existing slugs are updated; new slugs are created."
        fields={csvFields}
        fileBase="centres"
        exportRows={items as any}
        bulkImport={async (rows, dry_run) => {
          const { data: { session } } = await supabase.auth.getSession();
          const headers: Record<string, string> = session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {};
          const { data, error } = await supabase.functions.invoke("bulk-import", {
            body: { kind: "centres", rows, dry_run },
            headers,
          });
          if (error) throw new Error(error.message || "Bulk import failed");
          return data;
        }}
        onDone={load}
      />
    </div>
  );
};

export default AdminCentersPage;
