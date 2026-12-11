"use client";

import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient as createRealtimeClient } from "@/lib/supabase/client";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  AlertCircle, ArrowDownToLine, ArrowRight, ArrowUpRight, BriefcaseBusiness,
  CalendarDays, Check, CircleHelp, ClipboardList, Clock3, ExternalLink, RefreshCw,
  LayoutDashboard, Loader2, LogOut, Mail, MapPin, MessageCircle, Pencil,
  Plus, Power, Search, ShieldCheck, SlidersHorizontal, Trash2, Users,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Modal } from "@/components/ui/Modal";
import { logoutAdminAction } from "@/actions/auth";
import { createJobAction, deleteJobAction, toggleJobStatusAction, updateJobAction } from "@/actions/jobs";
import { createManualApplicantAction, deleteApplicationAction, updateApplicationStatusAction, type ManualApplicantInput } from "@/actions/applications";
import { jobSchema, type JobInput } from "@/lib/validations/recruitment";
import {
  APPLICATION_STATUS_LABELS, buildWhatsAppUrl, EMPLOYMENT_TYPE_LABELS,
  formatDateID, getApplicantStatusOptions, normalizeWhatsAppNumber,
} from "@/lib/utils";
import type { ActionResult, AdminProfile, ApplicantRecord, JobOpening } from "@/types/database";

interface AdminDashboardProps {
  admin: AdminProfile;
  companyName: string;
  hrWhatsapp: string;
  jobs: JobOpening[];
  applicants?: ApplicantRecord[];
  loadError?: string;
  whatsappConfigured?: boolean;
}

type DashboardTab = "overview" | "jobs" | "applicants" | "status";
type JobFilter = "all" | "active" | "inactive" | "expired";
type DeleteTarget = { kind: "job"; item: JobOpening } | { kind: "applicant"; item: ApplicantRecord };

const DEFAULT_JOB: JobInput = {
  title: "", department: "", location: "", employment_type: "full_time",
  summary: "", requirements_text: "", deadline: "", is_active: true,
};
const NAV_ITEMS = [
  { id: "overview" as const, label: "Ringkasan", icon: LayoutDashboard },
  { id: "jobs" as const, label: "Lowongan", icon: BriefcaseBusiness },
  { id: "applicants" as const, label: "Arsip Pelamar", icon: Users },
  { id: "status" as const, label: "Status Lamaran", icon: ClipboardList },
];
const MANUAL_INITIAL: ManualApplicantInput = { full_name: "", job_title: "", email: "", whatsapp_number: "", status: "pending" };
function sourceLabel(item: ApplicantRecord) {
  return item.received_whatsapp ? "Pesan WhatsApp diterima" : item.source === "whatsapp" ? "Klik WhatsApp (lama)" : item.source === "manual" ? "Input HRD" : "Arsip lama";
}
const STATUS_GROUPS: Record<string, string[]> = {
  new: ["baru", "pending"], process: ["diproses", "screening"],
  interview: ["interview"], offered: ["offered"], accepted: ["diterima", "hired"],
  rejected: ["ditolak", "rejected"],
};

function statusTone(status: string) {
  if (["hired", "diterima"].includes(status)) return "bg-emerald-50 text-emerald-800 ring-emerald-200";
  if (["rejected", "ditolak"].includes(status)) return "bg-red-50 text-red-800 ring-red-200";
  if (["interview", "offered"].includes(status)) return "bg-amber-50 text-amber-800 ring-amber-200";
  return "bg-neutral-100 text-neutral-700 ring-neutral-200";
}

function csvCell(value: unknown): string {
  const text = String(value ?? "").replace(/\0/g, "");
  // Prevent spreadsheet applications from interpreting exported values as formulas.
  const safeText = /^[\s]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function ErrorText({ name, message }: { name: string; message?: string }) {
  return message ? <p id={`job-${name}-error`} className="mt-1.5 text-xs leading-5 text-red-700">{message}</p> : null;
}

export function AdminDashboard({ admin, companyName, hrWhatsapp, jobs, applicants = [], loadError, whatsappConfigured = false }: AdminDashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [manualOpen, setManualOpen] = useState(false);
  const [live, setLive] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<JobFilter>("all");
  const [applicantSearch, setApplicantSearch] = useState("");
  const [applicantFilter, setApplicantFilter] = useState("all");
  const [manual, setManual] = useState<ManualApplicantInput>(MANUAL_INITIAL);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<JobOpening | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const normalizedPhone = normalizeWhatsAppNumber(hrWhatsapp);
  const hasHrWhatsapp = /^62[0-9]{8,13}$/.test(normalizedPhone);
  const adminName = admin.full_name?.trim() || "Tim HRD";
  const initials = adminName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<JobInput>({
    resolver: zodResolver(jobSchema), defaultValues: DEFAULT_JOB,
  });

  // Refresh visible dashboard periodically and on returning to the tab.
  useEffect(() => {
    if (isPending || isModalOpen || deleteTarget) return;
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [router, isPending, isModalOpen, deleteTarget]);

  useEffect(() => {
    try {
      const db = createRealtimeClient();
      let active = true;

      const refresh = () => {
        if (active) router.refresh();
      };

      const channel = db.channel("hrd-archive-live")
        .on("postgres_changes", {
          event: "INSERT",
          schema: "public",
          table: "whatsapp_applications"
        }, refresh)
        .on("postgres_changes", {
          event: "UPDATE",
          schema: "public",
          table: "whatsapp_applications"
        }, refresh)
        .on("postgres_changes", {
          event: "INSERT",
          schema: "public",
          table: "applications"
        }, refresh)
        .on("postgres_changes", {
          event: "UPDATE",
          schema: "public",
          table: "applications"
        }, refresh)
        .subscribe(status => {
          if (active) {
            setLive(status === "SUBSCRIBED");
            if (status === "SUBSCRIBED") refresh();
          }
        });

      return () => {
        active = false;
        void db.removeChannel(channel);
      };

    } catch {
      /* Existing 15-second refresh remains as fallback. */
    }
  }, [router]);

  const stats = useMemo(() => ({
    total: jobs.length,
    active: jobs.filter((job) => job.is_active && (!job.deadline || job.deadline.slice(0, 10) >= today)).length,
    applicants: applicants.length,
    newApplicants: applicants.filter((item) => ["baru", "pending"].includes(item.status)).length,
    interview: applicants.filter((item) => item.status === "interview").length,
  }), [jobs, applicants, today]);

  const filteredJobs = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase("id-ID");
    return jobs.filter((job) => {
      const expired = Boolean(job.deadline && job.deadline.slice(0, 10) < today);
      if (statusFilter === "active" && (!job.is_active || expired)) return false;
      if (statusFilter === "inactive" && job.is_active) return false;
      if (statusFilter === "expired" && !expired) return false;
      return !query || [job.title, job.department, job.location].some((value) => value?.toLocaleLowerCase("id-ID").includes(query));
    });
  }, [jobs, searchQuery, statusFilter, today]);

  const filteredApplicants = useMemo(() => {
    const query = applicantSearch.trim().toLocaleLowerCase("id-ID");
    return applicants.filter((item) => {
      if (applicantFilter !== "all" && !STATUS_GROUPS[applicantFilter]?.includes(item.status)) return false;
      return !query || [item.full_name, item.email, item.whatsapp_number, item.job_title].some((value) => value?.toLocaleLowerCase("id-ID").includes(query));
    });
  }, [applicants, applicantSearch, applicantFilter]);

  function openCreateModal() {
    setEditingJob(null);
    reset(DEFAULT_JOB);
    setIsModalOpen(true);
  }

  function openEditModal(job: JobOpening) {
    setEditingJob(job);
    reset({
      title: job.title, department: job.department, location: job.location,
      employment_type: job.employment_type, summary: job.summary,
      requirements_text: (job.requirements || []).join("\n"),
      deadline: job.deadline?.slice(0, 10) || "", is_active: job.is_active,
    });
    setIsModalOpen(true);
  }

  function performMutation(action: () => Promise<ActionResult>, onSuccess?: () => void) {
    if (isPending) return;
    setActionError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.success) { setActionError(result.message); toast.error(result.message); return; }
        toast.success(result.message);
        onSuccess?.();
        router.refresh();
      } catch {
        const message = "Perubahan belum dapat disimpan. Periksa koneksi dan coba lagi.";
        setActionError(message);
        toast.error(message);
      }
    });
  }

  function saveJob(values: JobInput) {
    if (isPending) return;
    startTransition(async () => {
      try {
        const result = editingJob ? await updateJobAction(editingJob.id, values) : await createJobAction(values);
        if (!result.success) {
          setError("root", { message: result.message });
          for (const [name, messages] of Object.entries(result.fieldErrors || {})) {
            if (name in DEFAULT_JOB && messages?.[0]) setError(name as keyof JobInput, { message: messages[0] });
          }
          return;
        }
        toast.success(result.message);
        setIsModalOpen(false);
        router.refresh();
      } catch {
        setError("root", { message: "Lowongan belum tersimpan. Periksa koneksi dan coba lagi." });
      }
    });
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    performMutation(
      () => target.kind === "job" ? deleteJobAction(target.item.id) : deleteApplicationAction(target.item.id, target.item.source),
      () => setDeleteTarget(null)
    );
  }

  function saveManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    performMutation(() => createManualApplicantAction(manual), () => { setManual(MANUAL_INITIAL); setManualOpen(false); setApplicantSearch(""); setApplicantFilter("all"); });
  }

  function handleLogout() {
    if (isPending) return;
    startTransition(async () => {
      try { await logoutAdminAction(); }
      catch { toast.error("Belum dapat keluar. Silakan coba lagi."); }
    });
  }

  function exportApplicants() {
    if (!filteredApplicants.length) return;
    const rows = [
      ["Nama lengkap", "Posisi", "Jurusan", "Email", "WhatsApp", "Status", "Tanggal tercatat", "Sumber"],
      ...filteredApplicants.map((item) => [item.full_name, item.job_title, item.major, item.email, item.whatsapp_number, APPLICATION_STATUS_LABELS[item.status] || item.status, formatDateID(item.created_at), sourceLabel(item)]),
    ];
    const blob = new Blob(["\uFEFF", rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `arsip-pelamar-${today}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function jobBadge(job: JobOpening) {
    if (!job.is_active) return <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] font-medium text-neutral-600"><span className="h-1.5 w-1.5 rounded-full bg-neutral-400" />Nonaktif</span>;
    if (job.deadline && job.deadline.slice(0, 10) < today) return <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800"><Clock3 className="h-3 w-3" />Berakhir</span>;
    return <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Tayang</span>;
  }

  const currentTitle = activeTab === "overview" ? "Ringkasan" : activeTab === "jobs" ? "Kelola lowongan" : activeTab === "status" ? "Status lamaran" : "Arsip pelamar";

  return (
    <div className="min-h-screen bg-[#f3f6fb] text-[#14263a]">
      <a href="#dashboard-content" className="sr-only z-50 rounded-lg bg-white p-3 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Langsung ke konten</a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[260px] flex-col border-r border-white/5 bg-[#14263a] text-white lg:flex">
        <div className="border-b border-white/10 px-7 py-7">
          <Link href="/" aria-label={`Portal ${companyName}`} className="inline-flex rounded-lg"><BrandLogo companyName={companyName} /></Link>
          <p className="mt-5 text-sm font-semibold leading-snug">{companyName}</p>
          <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-white/45">HRD Workspace</p>
        </div>
        <div className="px-4 py-7">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">Workspace</p>
          <nav aria-label="Navigasi dashboard" className="mt-3 space-y-1.5">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-current={activeTab === id ? "page" : undefined} onClick={() => setActiveTab(id)} className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm transition ${activeTab === id ? "bg-white/[0.14] font-semibold text-white ring-1 ring-inset ring-white/10" : "text-white/55 hover:bg-white/5 hover:text-white"}`}>
                <Icon className={`h-[18px] w-[18px] ${activeTab === id ? "text-[#a7f3d0]" : ""}`} />{label}
                {id === "jobs" && <span className="ml-auto rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] text-white/65">{jobs.length}</span>}
              </button>
            ))}
          </nav>
          <Link href="/" target="_blank" rel="noopener noreferrer" className="mt-8 flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm text-white/55 hover:bg-white/5 hover:text-white"><ExternalLink className="h-[18px] w-[18px]" />Portal karier<ArrowUpRight className="ml-auto h-3.5 w-3.5" /></Link>
        </div>
        <div className="mt-auto p-5">
          <div className="mb-5 rounded-xl border border-white/10 bg-white/[0.03] p-4"><ShieldCheck className="h-5 w-5 text-[#a7f3d0]" /><p className="mt-3 text-xs font-medium text-white/80">Ruang kerja tim HRD</p><p className="mt-1 text-[11px] leading-5 text-white/45">Kelola kesempatan baru untuk tumbuh bersama.</p></div>
          <div className="flex items-center gap-3 border-t border-white/10 pt-5"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#a7f3d0] text-xs font-bold text-[#14263a]">{initials}</div><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{adminName}</p><p className="mt-1 text-[10px] text-white/45">{admin.role === "super_admin" ? "Super Admin" : "Admin HRD"}</p></div><button type="button" onClick={handleLogout} disabled={isPending} aria-label="Keluar dari akun" title="Keluar dari akun" className="rounded-lg p-2 text-white/45 hover:bg-white/10 hover:text-white disabled:opacity-40"><LogOut className="h-4 w-4" /></button></div>
        </div>
      </aside>

      <div className="lg:pl-[260px]">
        <header className="sticky top-0 z-20 border-b border-neutral-200/80 bg-[#f3f6fb]/95 backdrop-blur">
          <div className="flex h-20 items-center justify-between gap-4 px-5 sm:px-8 lg:px-10">
            <div className="flex min-w-0 items-center gap-3"><span className="lg:hidden"><BrandLogo companyName={companyName} /></span><p className="truncate text-sm text-neutral-500"><span className="hidden sm:inline">Ruang HR <span className="mx-3 text-neutral-300">/</span></span><span className="font-medium text-neutral-800">{currentTitle}</span></p></div>
            <div className="flex items-center gap-3"><span aria-live="polite" className="hidden text-xs text-neutral-500 sm:block">{isPending ? <span className="flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin" />Memproses...</span> : <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{admin.role === "super_admin" ? "Super Admin" : "Admin HRD"}</span>}</span><Link href="/" target="_blank" rel="noopener noreferrer" className="btn-secondary !gap-2 !px-3 !py-2 !text-xs"><ExternalLink className="h-3.5 w-3.5" /><span className="hidden sm:inline">Lihat portal</span><span className="sr-only sm:hidden">Lihat portal</span></Link><button type="button" onClick={handleLogout} disabled={isPending} aria-label="Keluar dari akun" className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-200 lg:hidden"><LogOut className="h-4 w-4" /></button></div>
          </div>
          <nav aria-label="Navigasi dashboard seluler" className="grid grid-cols-4 gap-1 border-t border-neutral-200 bg-white px-2 py-2 lg:hidden">{NAV_ITEMS.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-current={activeTab === id ? "page" : undefined} onClick={() => setActiveTab(id)} className={`flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border px-1 py-2.5 text-center text-[10px] font-semibold leading-tight ${activeTab === id ? "border-brand-100 bg-brand-50 text-brand-700" : "border-transparent text-neutral-500 hover:bg-neutral-50"}`}><Icon className="h-3.5 w-3.5" />{label}</button>)}</nav>
        </header>

        <main id="dashboard-content" className="mx-auto max-w-[1440px] px-5 py-7 sm:px-8 sm:py-9 lg:px-10">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div><p className="eyebrow text-neutral-500">{activeTab === "overview" ? "Satu ruang, banyak kesempatan" : "Rekrutmen yang lebih terarah"}</p><h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-[-0.04em] sm:text-[34px]">{activeTab === "overview" ? `Halo, ${adminName.split(" ")[0]}.` : currentTitle}</h1><p className="mt-2 max-w-xl text-sm leading-6 text-neutral-500">{activeTab === "overview" ? "Mari siapkan kesempatan berikutnya untuk tim Anda." : activeTab === "jobs" ? "Atur posisi, perbarui informasi, dan kelola lowongan yang ditayangkan." : "Tinjau dan kelola data kandidat yang tercatat di sistem."}</p></div>
            {(activeTab === "applicants" || activeTab === "status") ? <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setManualOpen(value => !value)} className="btn-primary"><Plus className="h-4 w-4" />{manualOpen ? "Tutup form" : "Tambah pelamar"}</button><button type="button" onClick={exportApplicants} disabled={!filteredApplicants.length} className="btn-secondary"><ArrowDownToLine className="h-4 w-4" />Ekspor CSV</button></div> : <button type="button" onClick={openCreateModal} disabled={isPending} className="btn-primary shrink-0"><Plus className="h-4 w-4" />Tambah lowongan</button>}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
            <span className={"inline-flex items-center gap-2 rounded-full border px-3 py-1.5 font-semibold " + (live ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600")}>
              <span className={"h-2 w-2 rounded-full " + (live ? "bg-emerald-500" : "bg-slate-400")} />
              {live ? "Database live" : "Sinkron berkala"}
            </span>
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-slate-600">
              {whatsappConfigured ? "Endpoint WhatsApp dikonfigurasi" : "WhatsApp API belum terhubung"}
            </span>
          </div>
          {loadError && <div role="alert" className="mt-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><div className="flex-1">{loadError}</div><button type="button" disabled={isPending} onClick={() => startTransition(() => router.refresh())} className="shrink-0 font-semibold underline underline-offset-4">Muat ulang</button></div>}
          {actionError && <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertCircle className="h-4 w-4 shrink-0" /><span>{actionError}</span></div>}

          {activeTab === "overview" && <>
            <div className="mt-8 grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4">
              {[
                { label: "Total pelamar", value: stats.applicants, hint: "Semua data kandidat", icon: Users, tone: "bg-blue-50 text-blue-700" },
                { label: "Pelamar baru", value: stats.newApplicants, hint: "Menunggu peninjauan", icon: Clock3, tone: "bg-amber-50 text-amber-700" },
                { label: "Lowongan aktif", value: stats.active, hint: "Masih menerima lamaran", icon: BriefcaseBusiness, tone: "bg-emerald-50 text-emerald-700" },
                { label: "Interview", value: stats.interview, hint: "Tahap wawancara", icon: CalendarDays, tone: "bg-violet-50 text-violet-700" },
              ].map(({ label, value, hint, icon: Icon, tone }) => <div key={label} className="rounded-2xl border border-slate-200/80 bg-white shadow-sm p-4 sm:p-5"><div className="flex items-center justify-between gap-2"><p className="text-xs font-medium text-neutral-500">{label}</p><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="h-4 w-4" /></span></div><p className="mt-4 text-4xl font-semibold tracking-[-0.05em]">{value.toLocaleString("id-ID")}</p><p className="mt-2 text-[11px] leading-5 text-neutral-400">{hint}</p></div>)}
            </div>
            <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
                <div>
                  <h2 className="font-semibold">Aktivitas pelamar</h2>
                  <p className="mt-1 text-xs text-slate-500">Kandidat terbaru dan progres seleksi.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => { setActiveTab("applicants"); setManualOpen(true); }} className="btn-primary !py-2 !text-xs">
                    <Plus className="h-4 w-4" />Tambah pelamar
                  </button>
                  <button type="button" onClick={() => setActiveTab("applicants")} className="btn-secondary !py-2 !text-xs">
                    Lihat arsip<ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {applicants.length ? <div className="divide-y divide-slate-100">
                {applicants.slice(0,5).map(item =>
                  <div key={(item.source || "existing") + item.id} className="flex items-center gap-3 px-5 py-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sm font-semibold text-slate-700">{item.full_name.slice(0,1).toUpperCase() || "P"}</span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold">{item.full_name}</p>
                      <p className="mt-1 break-words text-xs text-slate-500">{item.job_title} / {sourceLabel(item)}</p>
                    </div>
                    <span className={"rounded-full px-2.5 py-1 text-[10px] font-medium ring-1 ring-inset " + statusTone(item.status)}>{APPLICATION_STATUS_LABELS[item.status]}</span>
                  </div>
                )}
              </div> : <p className="px-5 py-8 text-center text-sm text-slate-500">Belum ada kandidat tercatat.</p>}
            </section>
            <div className="mt-6 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
              <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                <div className="flex items-center justify-between gap-3 border-b border-neutral-100 px-5 py-5 sm:px-6"><div><h2 className="font-semibold">Lowongan terbaru</h2><p className="mt-1 text-xs text-neutral-400">Pantau posisi yang sedang Anda kelola.</p></div><button type="button" onClick={() => setActiveTab("jobs")} className="flex items-center gap-1.5 rounded-md text-xs font-semibold text-brand-600">Lihat semua<ArrowRight className="h-3.5 w-3.5" /></button></div>
                {jobs.length ? <div className="divide-y divide-neutral-100">{jobs.slice(0, 5).map((job) => <button key={job.id} type="button" disabled={isPending} onClick={() => openEditModal(job)} className="flex w-full items-center gap-3 px-5 py-4 text-left transition hover:bg-neutral-50 sm:px-6"><span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200/80 bg-[#f3f6fb] sm:flex"><BriefcaseBusiness className="h-4 w-4 text-neutral-500" /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{job.title}</span><span className="mt-1 block truncate text-xs text-neutral-400">{job.department} · {job.location}</span></span>{jobBadge(job)}<ArrowUpRight className="hidden h-4 w-4 text-neutral-300 sm:block" /></button>)}</div> : <div className="px-6 py-12 text-center"><BriefcaseBusiness className="mx-auto h-8 w-8 text-neutral-300" /><h3 className="mt-4 text-sm font-semibold">Siapkan lowongan pertama Anda</h3><p className="mt-2 text-xs leading-6 text-neutral-500">Tambahkan posisi untuk ditampilkan di portal karier.</p><button type="button" onClick={openCreateModal} className="mt-5 text-sm font-semibold text-brand-600">Tambah lowongan <span aria-hidden="true">→</span></button></div>}
              </section>
              <section className="relative flex flex-col overflow-hidden rounded-2xl bg-[#14263a] p-6 text-white sm:p-7">
                <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.17em] text-[#a7f3d0]"><MessageCircle className="h-4 w-4" />Lamaran melalui WhatsApp</div><h2 className="mt-5 max-w-xs text-2xl font-medium leading-tight tracking-[-0.03em]">Percakapan pertama,<br />kesempatan berikutnya.</h2><p className="mt-4 text-sm leading-7 text-white/60">Pelamar memilih satu posisi, mengisi nama dan jurusan, lalu melanjutkan lamaran serta CV melalui WhatsApp HRD.</p><div className="my-6 h-px bg-white/10" /><p className="text-xs leading-6 text-white/50">Pesan lamaran diterima melalui webhook WhatsApp resmi. CV dan dokumen tetap diperiksa di WhatsApp.</p><div className="relative z-10 mt-auto pt-6">{hasHrWhatsapp ? <a href={buildWhatsAppUrl(normalizedPhone, `Halo Tim HRD ${companyName}.`)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-xs font-medium transition hover:bg-white/10"><MessageCircle className="h-4 w-4" />Buka WhatsApp HRD<ArrowUpRight className="h-3.5 w-3.5" /></a> : <span className="inline-flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2 text-xs text-amber-200"><CircleHelp className="h-4 w-4" />Nomor HRD belum tersedia</span>}</div><div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -right-24 h-64 w-64 rounded-full border border-white/5" />
              </section>
            </div>
            <section className="mt-6 rounded-2xl border border-slate-200/80 bg-white shadow-sm p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Users className="h-5 w-5" /></span><div><h2 className="text-sm font-semibold">Lanjutkan meninjau arsip pelamar</h2><p className="mt-1 text-xs leading-5 text-neutral-500">{stats.newApplicants ? `${stats.newApplicants} data pelamar berstatus baru menunggu peninjauan.` : "Lihat data yang tercatat dan perbarui progres seleksinya."}</p></div></div><button type="button" onClick={() => setActiveTab("applicants")} className="btn-secondary !py-2.5 !text-xs">Buka arsip<ArrowRight className="h-3.5 w-3.5" /></button></div></section>
          </>}

          {activeTab === "jobs" && <section className="mt-7">
            <div className="mb-5 flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" /><input aria-label="Cari lowongan" type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Cari posisi, divisi, atau lokasi..." className="app-input !pl-10" /></div><div className="relative sm:w-48"><SlidersHorizontal aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" /><select aria-label="Filter status lowongan" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as JobFilter)} className="app-select !pl-10"><option value="all">Semua status</option><option value="active">Sedang tayang</option><option value="inactive">Nonaktif</option><option value="expired">Batas waktu berakhir</option></select></div></div>
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4"><h2 className="text-sm font-semibold">Daftar lowongan <span className="ml-1 rounded-md bg-neutral-100 px-2 py-0.5 text-xs text-neutral-500">{filteredJobs.length}</span></h2><span className="text-xs text-neutral-400">{jobs.length} posisi total</span></div>
              {filteredJobs.length ? <div className="divide-y divide-neutral-100">{filteredJobs.map((job) => <article key={job.id} className="p-5 transition hover:bg-[#f3f6fb]/40 sm:p-6"><div className="flex items-start justify-between gap-4"><div className="flex min-w-0 items-start gap-3.5"><span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-[#f3f6fb] sm:flex"><BriefcaseBusiness className="h-[18px] w-[18px] text-neutral-500" /></span><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-brand-600">{job.department}</p><h3 className="mt-1.5 break-words text-base font-semibold tracking-tight">{job.title}</h3><div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-500"><span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-neutral-400" />{job.location}</span><span className="inline-flex items-center gap-1.5"><BriefcaseBusiness className="h-3.5 w-3.5 text-neutral-400" />{EMPLOYMENT_TYPE_LABELS[job.employment_type]}</span>{job.deadline && <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-neutral-400" />{formatDateID(job.deadline)}</span>}</div></div></div><div className="shrink-0">{jobBadge(job)}</div></div><p className="mt-4 line-clamp-2 max-w-3xl text-sm leading-6 text-neutral-500 sm:ml-[58px]">{job.summary}</p><div className="mt-5 flex flex-wrap items-center gap-2 sm:ml-[58px]"><button type="button" disabled={isPending} onClick={() => openEditModal(job)} className="btn-secondary !px-3 !py-2 !text-xs"><Pencil className="h-3.5 w-3.5" />Edit lowongan</button><button type="button" disabled={isPending} onClick={() => performMutation(() => toggleJobStatusAction(job.id, !job.is_active))} className="btn-secondary !px-3 !py-2 !text-xs"><Power className="h-3.5 w-3.5" />{job.is_active ? "Nonaktifkan" : "Aktifkan"}</button>{hasHrWhatsapp && <a href={buildWhatsAppUrl(normalizedPhone, `Tes tautan rekrutmen untuk posisi ${job.title} di ${companyName}.`)} target="_blank" rel="noopener noreferrer" className="btn-secondary !px-3 !py-2 !text-xs"><MessageCircle className="h-3.5 w-3.5" />Tes WhatsApp</a>}<button type="button" disabled={isPending} onClick={() => { setActionError(null); setDeleteTarget({ kind: "job", item: job }); }} className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50" aria-label={`Hapus lowongan ${job.title}`}><Trash2 className="h-3.5 w-3.5" />Hapus</button></div></article>)}</div> : <div className="px-6 py-16 text-center"><Search className="mx-auto h-8 w-8 text-neutral-300" /><h3 className="mt-4 font-semibold">{jobs.length ? "Lowongan tidak ditemukan" : "Belum ada lowongan"}</h3><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-neutral-500">{jobs.length ? "Coba kata kunci lain atau ubah filter status." : "Mulai dengan menambahkan posisi yang sedang dibutuhkan tim Anda."}</p>{jobs.length ? <button type="button" onClick={() => { setSearchQuery(""); setStatusFilter("all"); }} className="mt-5 text-sm font-semibold text-brand-600">Reset pencarian</button> : <button type="button" onClick={openCreateModal} className="btn-primary mt-5"><Plus className="h-4 w-4" />Tambah lowongan</button>}</div>}
            </div>
          </section>}

          {(activeTab === "status" || activeTab === "applicants") && manualOpen && <section className="mt-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="font-semibold">Tambah pelamar secara manual</h2>
            <p className="mt-2 text-xs leading-5 text-neutral-500">Cari nama pada daftar di bawah terlebih dahulu. Jika belum tercatat, isi nama dan statusnya di sini. WhatsApp dan posisi boleh dikosongkan jika belum diketahui.</p>
            <form onSubmit={saveManual} className="mt-5">
              <fieldset disabled={isPending} className="grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-semibold">Nama pelamar *<input className="app-input mt-2" required minLength={2} maxLength={100} value={manual.full_name} onChange={(e) => setManual((old) => ({ ...old, full_name: e.target.value }))} placeholder="Nama lengkap" /></label>
                <label className="text-xs font-semibold">Posisi<input className="app-input mt-2" list="manual-positions" maxLength={140} value={manual.job_title} onChange={(e) => setManual((old) => ({ ...old, job_title: e.target.value }))} placeholder="Pilih atau ketik satu posisi" /><datalist id="manual-positions">{jobs.map((job) => <option key={job.id} value={job.title} />)}</datalist></label>
                <label className="text-xs font-semibold">Nomor WhatsApp<input className="app-input mt-2" type="tel" maxLength={40} value={manual.whatsapp_number} onChange={(e) => setManual((old) => ({ ...old, whatsapp_number: e.target.value }))} placeholder="08xxxxxxxxxx" /></label>
                <label className="text-xs font-semibold">Status lamaran *<select className="app-select mt-2" value={manual.status} onChange={(e) => setManual((old) => ({ ...old, status: e.target.value as ManualApplicantInput["status"] }))}>{getApplicantStatusOptions({ status: "pending", status_model: "standard" }).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
              </fieldset>
              <button type="submit" disabled={isPending} className="btn-primary mt-5"><Plus className="h-4 w-4" />Simpan pelamar</button>
            </form>
          </section>}

          {(activeTab === "applicants" || activeTab === "status") && <section className="mt-7">
            <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200/70 bg-[#fff8e5] px-4 py-3.5"><MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" /><p className="text-xs leading-6 text-amber-900">Arsip otomatis berisi pesan lamaran yang diterima melalui webhook WhatsApp. Data klik lama tetap dipertahankan. Tambahkan kandidat secara manual jika pesan tidak mengikuti format lamaran.</p></div>
            <div className="mb-5 flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" /><input aria-label="Cari arsip pelamar" type="search" value={applicantSearch} onChange={(event) => setApplicantSearch(event.target.value)} placeholder="Cari nama, posisi, email, atau WhatsApp..." className="app-input !pl-10" /></div><select aria-label="Filter status pelamar" value={applicantFilter} onChange={(event) => setApplicantFilter(event.target.value)} className="app-select sm:!w-48"><option value="all">Semua status</option><option value="new">Baru</option><option value="process">Diproses</option><option value="interview">Interview</option><option value="offered">Penawaran</option><option value="accepted">Diterima</option><option value="rejected">Ditolak</option></select></div>
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm"><div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4"><h2 className="text-sm font-semibold">Data pelamar <span className="ml-1 rounded-md bg-neutral-100 px-2 py-0.5 text-xs text-neutral-500">{filteredApplicants.length}</span></h2><span className="text-xs text-neutral-400">Ekspor mengikuti filter</span><button type="button" disabled={isPending} onClick={() => startTransition(() => router.refresh())} className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600"><RefreshCw className="h-3.5 w-3.5" />Muat ulang</button></div>
              {filteredApplicants.length ? <div className="divide-y divide-neutral-100">{filteredApplicants.map((item) => {
                const phone = normalizeWhatsAppNumber(item.whatsapp_number || "");
                const canChat = /^\d{8,15}$/.test(phone);
                const chatUrl = canChat ? buildWhatsAppUrl(phone, `Halo ${item.full_name}, kami dari Tim HRD ${companyName} terkait lamaran Anda untuk posisi ${item.job_title}.`) : "";
                const statusOptions = getApplicantStatusOptions(item);
                return <article key={`${item.source ?? "existing"}-${item.id}`} className="p-5 sm:p-6"><div className="flex items-start gap-3.5"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f5eee2] text-sm font-semibold text-[#82704e]">{item.full_name?.slice(0, 1).toUpperCase() || "P"}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="break-words text-sm font-semibold">{item.full_name}</h3><span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-medium ring-1 ring-inset ${statusTone(item.status)}`}>{APPLICATION_STATUS_LABELS[item.status] || item.status}</span></div><p className="mt-1 break-words text-xs font-medium text-brand-600">{item.job_title || "Posisi tidak tersedia"} · {sourceLabel(item)}</p><div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-neutral-500">{item.major && <span>Jurusan: {item.major}</span>}{!canChat && <span>Nomor WhatsApp belum tersedia</span>}{item.email && <a href={`mailto:${item.email}`} className="inline-flex max-w-full items-center gap-1.5 rounded-sm hover:text-brand-600"><Mail className="h-3.5 w-3.5 shrink-0 text-neutral-400" /><span className="break-all">{item.email}</span></a>}{canChat && <a href={chatUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-sm hover:text-emerald-700"><MessageCircle className="h-3.5 w-3.5 text-neutral-400" />+{phone}</a>}<span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-neutral-400" />{formatDateID(item.created_at)}</span></div></div></div><div className="mt-5 flex flex-wrap items-center gap-2 sm:ml-[54px]"><label className="sr-only" htmlFor={`status-${item.id}`}>Status lamaran {item.full_name}</label><select id={`status-${item.id}`} value={item.status} onChange={(event) => performMutation(() => updateApplicationStatusAction(item.id, event.target.value, item.source))} disabled={isPending} className="app-select !w-auto !py-2 !text-xs">{!statusOptions.some((option) => option.value === item.status) && <option value={item.status} disabled>{APPLICATION_STATUS_LABELS[item.status] || item.status}</option>}{statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>{canChat && <a href={chatUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"><MessageCircle className="h-3.5 w-3.5" />Hubungi pelamar<ArrowUpRight className="h-3.5 w-3.5" /></a>}<button type="button" disabled={isPending} onClick={() => { setActionError(null); setDeleteTarget({ kind: "applicant", item }); }} aria-label={`Hapus data ${item.full_name}`} className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" />Hapus</button></div></article>;
              })}</div> : <div className="px-6 py-16 text-center"><Users className="mx-auto h-8 w-8 text-neutral-300" /><h3 className="mt-4 font-semibold">{applicants.length ? "Pelamar tidak ditemukan" : "Arsip pelamar masih kosong"}</h3><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-neutral-500">{applicants.length ? "Coba nama atau status yang lain." : "Kandidat muncul setelah pesan lamaran diterima webhook atau ditambahkan oleh HRD."}</p>{applicants.length > 0 && <button type="button" onClick={() => { setApplicantSearch(""); setApplicantFilter("all"); }} className="mt-5 text-sm font-semibold text-brand-600">Reset pencarian</button>}</div>}
            </div>
          </section>}
          <footer className="mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-5 text-[11px] text-neutral-400"><span>{companyName} · Ruang HR</span><span>Rekrutmen dimulai dari kesempatan.</span></footer>
        </main>
      </div>

      <Modal open={isModalOpen} onClose={() => setIsModalOpen(false)} closeDisabled={isPending} title={editingJob ? "Edit lowongan" : "Buka kesempatan baru"} description="Lengkapi informasi posisi agar pelamar dapat memahami kesempatan ini." className="max-w-2xl">
        <form onSubmit={handleSubmit(saveJob)} noValidate aria-busy={isPending}>
          <fieldset disabled={isPending} className="space-y-5">
            {errors.root?.message && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">{errors.root.message}</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="job-title" className="mb-2 block text-xs font-semibold">Nama posisi <span className="text-brand-600">*</span></label><input id="job-title" {...register("title")} placeholder="Contoh: Staf Administrasi" maxLength={140} className="app-input" aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? "job-title-error" : undefined} /><ErrorText name="title" message={errors.title?.message} /></div>
              <div><label htmlFor="job-department" className="mb-2 block text-xs font-semibold">Divisi / departemen <span className="text-brand-600">*</span></label><input id="job-department" {...register("department")} placeholder="Contoh: Operasional" maxLength={100} className="app-input" aria-invalid={Boolean(errors.department)} aria-describedby={errors.department ? "job-department-error" : undefined} /><ErrorText name="department" message={errors.department?.message} /></div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="job-location" className="mb-2 block text-xs font-semibold">Lokasi kerja <span className="text-brand-600">*</span></label><input id="job-location" {...register("location")} placeholder="Contoh: Garut, Jawa Barat" maxLength={120} className="app-input" aria-invalid={Boolean(errors.location)} aria-describedby={errors.location ? "job-location-error" : undefined} /><ErrorText name="location" message={errors.location?.message} /></div>
              <div><label htmlFor="job-employment-type" className="mb-2 block text-xs font-semibold">Tipe pekerjaan <span className="text-brand-600">*</span></label><select id="job-employment-type" {...register("employment_type")} className="app-select" aria-invalid={Boolean(errors.employment_type)} aria-describedby={errors.employment_type ? "job-employment_type-error" : undefined}>{Object.entries(EMPLOYMENT_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><ErrorText name="employment_type" message={errors.employment_type?.message} /></div>
            </div>
            <div><label htmlFor="job-summary" className="mb-2 block text-xs font-semibold">Tentang pekerjaan <span className="text-brand-600">*</span></label><textarea id="job-summary" rows={4} {...register("summary")} placeholder="Jelaskan tanggung jawab utama dan gambaran pekerjaan." maxLength={3000} className="app-input resize-y" aria-invalid={Boolean(errors.summary)} aria-describedby={errors.summary ? "job-summary-error" : undefined} /><ErrorText name="summary" message={errors.summary?.message} /></div>
            <div><label htmlFor="job-requirements" className="mb-2 block text-xs font-semibold">Kualifikasi <span className="text-brand-600">*</span></label><textarea id="job-requirements" rows={4} {...register("requirements_text")} placeholder={"Tulis satu kualifikasi per baris.\nContoh: Pendidikan minimal SMA/SMK\nTeliti dan mampu bekerja dalam tim"} className="app-input resize-y" aria-invalid={Boolean(errors.requirements_text)} aria-describedby={errors.requirements_text ? "job-requirements_text-error" : "job-requirements-hint"} /><p id="job-requirements-hint" className="mt-1.5 text-[11px] text-neutral-400">Setiap baris akan ditampilkan sebagai satu poin kualifikasi.</p><ErrorText name="requirements_text" message={errors.requirements_text?.message} /></div>
            <div className="grid items-start gap-4 rounded-xl border border-neutral-200 bg-[#f3f6fb] p-4 sm:grid-cols-2"><div><label htmlFor="job-deadline" className="mb-2 block text-xs font-semibold">Batas lamaran <span className="font-normal text-neutral-400">(opsional)</span></label><input id="job-deadline" type="date" {...register("deadline")} className="app-input" aria-invalid={Boolean(errors.deadline)} aria-describedby={errors.deadline ? "job-deadline-error" : undefined} /><ErrorText name="deadline" message={errors.deadline?.message} /></div><label className="flex cursor-pointer items-start gap-3 sm:pt-8"><input type="checkbox" {...register("is_active")} className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-brand-600" /><span><span className="block text-xs font-semibold">Tayangkan di portal</span><span className="mt-1 block text-[11px] leading-5 text-neutral-500">Lowongan aktif dapat dilihat pelamar hingga batas waktunya.</span></span></label></div>
            <div className="flex flex-col-reverse gap-3 border-t border-neutral-200 pt-5 sm:flex-row sm:justify-end"><button type="button" onClick={() => setIsModalOpen(false)} disabled={isPending} className="btn-secondary">Batal</button><button type="submit" disabled={isPending} className="btn-primary">{isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{isPending ? "Menyimpan..." : editingJob ? "Simpan perubahan" : "Simpan lowongan"}</button></div>
          </fieldset>
        </form>
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} closeDisabled={isPending} title={deleteTarget?.kind === "job" ? "Hapus lowongan ini?" : "Hapus data pelamar?"} description="Periksa kembali data yang akan dihapus." className="max-w-md">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-700"><Trash2 className="h-5 w-5" /></div><p className="mt-4 text-sm leading-7 text-neutral-600">Anda akan menghapus <strong className="font-semibold text-neutral-900">{deleteTarget?.kind === "job" ? deleteTarget.item.title : deleteTarget?.item.full_name}</strong>. Tindakan ini tidak dapat dibatalkan.{deleteTarget?.kind === "job" ? " Anda juga dapat menonaktifkan lowongan jika ingin menyimpannya sebagai arsip." : ""}</p>{actionError && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-800">{actionError}</p>}<div className="mt-6 flex justify-end gap-3"><button type="button" disabled={isPending} onClick={() => setDeleteTarget(null)} className="btn-secondary">Batal</button><button type="button" disabled={isPending} onClick={confirmDelete} className="btn-primary !bg-red-700 hover:!bg-red-800">{isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}{isPending ? "Menghapus..." : "Ya, hapus"}</button></div>
      </Modal>
    </div>
  );
}
