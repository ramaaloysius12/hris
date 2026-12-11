"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowDown, ArrowRight, ArrowUpRight, BriefcaseBusiness, CalendarDays,
  Check, ChevronDown, Clock3, FileText, GraduationCap, Loader2,
  MapPin, Menu, MessageCircle, Search, Share2, SlidersHorizontal,
  Sparkles, UserRound, X,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { submitQuickApplicationAction } from "@/actions/applications";
import {
  buildWhatsAppUrl, EMPLOYMENT_TYPE_LABELS, formatDateID,
  normalizeWhatsAppNumber,
} from "@/lib/utils";
import type { EmploymentType, JobOpening } from "@/types/database";

interface RecruitmentPortalProps {
  jobs: JobOpening[];
  companyName: string;
  hrWhatsapp: string;
  loadError?: string;
}

type SortOrder = "newest" | "title" | "deadline";

const STEPS = [
  { number: "01", title: "Temukan posisimu", description: "Jelajahi lowongan dan baca kualifikasi yang sesuai dengan minat serta kemampuanmu.", icon: Search },
  { number: "02", title: "Perkenalkan dirimu", description: "Isi nama lengkap, jurusan, email, dan nomor WhatsApp. Pesan lamaran akan disiapkan sesuai posisi pilihanmu.", icon: UserRound },
  { number: "03", title: "Lanjutkan di WhatsApp", description: "Periksa pesan, tekan Kirim, lalu lampirkan CV dan dokumen pendukung langsung ke HRD.", icon: MessageCircle },
];

function getRequirements(job: JobOpening): string[] {
  return Array.isArray(job.requirements)
    ? job.requirements.filter((requirement): requirement is string => typeof requirement === "string" && requirement.trim().length > 0)
    : [];
}

function timestamp(value: string | null | undefined, fallback = 0): number {
  if (!value) return fallback;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : fallback;
}

export function RecruitmentPortal({ jobs, companyName, hrWhatsapp, loadError }: RecruitmentPortalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<"all" | EmploymentType>("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
  const [visibleCount, setVisibleCount] = useState(6);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedJob, setSelectedJob] = useState<JobOpening | null>(null);
  const [applyJob, setApplyJob] = useState<JobOpening | null>(null);
  const [applicantName, setApplicantName] = useState("");
  const [applicantMajor, setApplicantMajor] = useState("");
  const [applicantEmail, setApplicantEmail] = useState("");
  const [applicantPhone, setApplicantPhone] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [preparedUrl, setPreparedUrl] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const normalizedPhone = normalizeWhatsAppNumber(hrWhatsapp);
  const contactUrl = /^62[0-9]{8,13}$/.test(normalizedPhone)
    ? buildWhatsAppUrl(normalizedPhone, `Halo HRD ${companyName}, saya ingin bertanya mengenai informasi rekrutmen yang tersedia. Terima kasih.`)
    : null;

  const departments = useMemo(
    () => Array.from(new Set(jobs.map((job) => job.department).filter(Boolean))).sort((a, b) => a.localeCompare(b, "id")),
    [jobs]
  );

  const filteredJobs = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase("id");
    const matching = jobs.filter((job) => {
      if (departmentFilter !== "all" && job.department !== departmentFilter) return false;
      if (typeFilter !== "all" && job.employment_type !== typeFilter) return false;
      if (!query) return true;
      return [job.title, job.department, job.location, job.summary, ...getRequirements(job)]
        .some((value) => String(value ?? "").toLocaleLowerCase("id").includes(query));
    });
    return matching.sort((a, b) => {
      if (sortOrder === "title") return a.title.localeCompare(b.title, "id");
      if (sortOrder === "deadline") {
        const aDeadline = timestamp(a.deadline, Infinity);
        const bDeadline = timestamp(b.deadline, Infinity);
        if (aDeadline !== bDeadline) return aDeadline < bDeadline ? -1 : 1;
      }
      return timestamp(b.created_at) - timestamp(a.created_at);
    });
  }, [jobs, searchQuery, departmentFilter, typeFilter, sortOrder]);

  const hasFilters = Boolean(searchQuery || departmentFilter !== "all" || typeFilter !== "all");

  useEffect(() => {
    function openSharedJob() {
      if (!window.location.hash.startsWith("#job-")) return;
      try {
        const slug = decodeURIComponent(window.location.hash.slice(5));
        const sharedJob = jobs.find((job) => job.slug === slug || job.id === slug);
        if (sharedJob && !submittingRef.current) {
          setApplyJob(null);
          setSelectedJob(sharedJob);
        }
      } catch {
        // A malformed URL fragment must not prevent the portal from loading.
      }
    }
    openSharedJob();
    window.addEventListener("hashchange", openSharedJob);
    return () => window.removeEventListener("hashchange", openSharedJob);
  }, [jobs]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    function closeMenu(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileNavOpen(false);
    }
    document.addEventListener("keydown", closeMenu);
    return () => document.removeEventListener("keydown", closeMenu);
  }, [mobileNavOpen]);

  function resetFilters() {
    setSearchQuery("");
    setDepartmentFilter("all");
    setTypeFilter("all");
    setVisibleCount(6);
  }

  function openApply(job: JobOpening) {
    setSelectedJob(null);
    setApplyError(null);
    setFieldErrors({});
    setPreparedUrl(null);
    setApplyJob(job);
  }

  function closeApply() {
    if (submittingRef.current) return;
    setApplyJob(null);
    setApplyError(null);
    setFieldErrors({});
    setPreparedUrl(null);
  }

  async function handleApplySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!applyJob || submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    setApplyError(null);
    setFieldErrors({});
    setPreparedUrl(null);
    try {
      const result = await submitQuickApplicationAction({
        job_id: applyJob.id,
        job_title: applyJob.title,
        full_name: applicantName,
        major: applicantMajor,
        email: applicantEmail,
        whatsapp_number: applicantPhone,
      });
      if (!result.success || !result.data?.whatsappUrl) {
        setApplyError(result.message || "Pesan lamaran belum dapat disiapkan. Silakan coba lagi.");
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      setPreparedUrl(result.data.whatsappUrl);
      window.location.assign(result.data.whatsappUrl);
    } catch {
      setApplyError("Belum dapat membuka WhatsApp. Periksa koneksi internet Anda, lalu coba lagi.");
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function shareJob(job: JobOpening) {
    const url = new URL("/", window.location.origin);
    url.hash = `job-${encodeURIComponent(job.slug || job.id)}`;
    try {
      await navigator.clipboard.writeText(url.toString());
      toast.success("Tautan lowongan berhasil disalin.");
    } catch {
      // Keep the shareable address available even when clipboard access is blocked.
      window.history.replaceState(null, "", url.toString());
      toast.info("Tautan lowongan tersedia di bilah alamat. Anda dapat menyalinnya dari sana.");
    }
  }

  return (
    <div className="min-h-screen bg-[#f8f6f1] text-[#20251f]">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:shadow-lg">
        Langsung ke konten
      </a>

      <header className="sticky top-0 z-30 border-b border-[#e6e3dc] bg-[#f8f6f1]/95 backdrop-blur-xl">
        <div className="mx-auto flex h-[82px] max-w-7xl items-center justify-between gap-5 px-5 sm:px-8 lg:px-10">
          <Link href="/" className="flex min-w-0 items-center gap-3 sm:gap-4" aria-label={`${companyName}, beranda karier`}>
            <Image src="/img/logo.png" alt="Ciomy" width={94} height={46} priority className="h-auto w-[78px] object-contain sm:w-[94px]" />
            <span className="hidden h-9 w-px bg-[#dedbd4] sm:block" aria-hidden="true" />
            <span className="min-w-0 leading-tight">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-[#837c71]">Karier & rekrutmen</span>
              <span className="mt-1 block truncate text-xs font-bold sm:text-sm">{companyName}</span>
            </span>
          </Link>
          <nav aria-label="Navigasi utama" className="hidden items-center gap-8 text-sm font-medium lg:flex">
            <a className="transition hover:text-brand-600" href="#lowongan">Lowongan</a>
            <a className="transition hover:text-brand-600" href="#cara-melamar">Cara melamar</a>
            <a className="transition hover:text-brand-600" href="#pertanyaan">FAQ</a>
            <Link href="/admin/login" className="inline-flex items-center gap-2 rounded-full border border-[#d9d5cc] bg-white/70 px-5 py-2.5 text-xs font-semibold transition hover:border-[#20251f] hover:bg-white">
              Area HRD <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </nav>
          <button type="button" onClick={() => setMobileNavOpen(!mobileNavOpen)} aria-expanded={mobileNavOpen} aria-controls="mobile-navigation" aria-label={mobileNavOpen ? "Tutup menu" : "Buka menu"} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#dedbd4] bg-white lg:hidden">
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        {mobileNavOpen && (
          <nav id="mobile-navigation" aria-label="Navigasi seluler" className="grid gap-1 border-t border-[#e6e3dc] bg-[#f8f6f1] px-5 py-4 text-sm lg:hidden">
            {[{ label: "Lowongan", href: "#lowongan" }, { label: "Cara melamar", href: "#cara-melamar" }, { label: "Pertanyaan umum", href: "#pertanyaan" }].map((item) => (
              <a key={item.href} href={item.href} onClick={() => setMobileNavOpen(false)} className="rounded-xl px-3 py-3 font-medium hover:bg-white">{item.label}</a>
            ))}
            <Link href="/admin/login" className="flex items-center justify-between rounded-xl px-3 py-3 font-semibold text-brand-600">Area HRD <ArrowUpRight className="h-4 w-4" /></Link>
          </nav>
        )}
      </header>

      <main id="main-content">
        <section className="overflow-hidden border-b border-[#e6e3dc]">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1.2fr_1fr] lg:gap-16 lg:px-10 lg:py-20">
            <div>
              <div className="inline-flex items-center gap-2.5 text-[10px] font-bold uppercase tracking-[0.21em] text-[#71685d] sm:text-xs">
                <span className="h-2 w-2 rounded-full bg-brand-500" /> Ruang baru untuk langkahmu
              </div>
              <h1 className="mt-6 max-w-2xl text-[clamp(2.75rem,5.2vw,4.7rem)] font-semibold leading-[1.04] tracking-[-0.065em]">
                Mulai langkah.<br />
                Temukan <span className="relative inline-block text-brand-600">peluang.<svg aria-hidden="true" viewBox="0 0 300 15" className="absolute -bottom-3 left-0 h-3 w-full text-[#efbf42]" fill="none"><path d="M3 11C90 1 201 1 297 7" stroke="currentColor" strokeWidth="6" strokeLinecap="round" /></svg></span>
              </h1>
              <p className="mt-9 max-w-lg text-[15px] leading-7 text-[#706e65] sm:text-base">
                Perjalanan berikutnya bisa dimulai di sini. Temukan posisi yang sesuai dengan dirimu dan bergabung bersama {companyName}.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <a href="#lowongan" className="inline-flex items-center justify-center gap-3 rounded-full bg-brand-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-brand-700">
                  Jelajahi lowongan <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </a>
                <a href="#cara-melamar" className="inline-flex items-center gap-2 px-1 py-3 text-sm font-semibold transition hover:text-brand-600">
                  Cara melamar <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
              <div className="mt-10 flex items-center gap-3 border-t border-[#e0ddd5] pt-6">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#eeeadf] text-[#787063]"><MessageCircle className="h-4 w-4" aria-hidden="true" /></span>
                <p className="text-xs leading-5 text-[#777469]">Lamaran langsung melalui WhatsApp HRD.<br /><span className="font-medium text-[#43493e]">Tanpa membuat akun pelamar.</span></p>
              </div>
            </div>

            <div className="relative mx-auto w-full max-w-[465px] lg:ml-auto lg:mr-0">
              <div className="absolute -left-7 top-10 h-52 w-52 rounded-full border border-[#e5dfd2]" aria-hidden="true" />
              <div className="relative overflow-hidden rounded-[32px] bg-[#e9e4d9] px-7 pb-7 pt-8 sm:px-9 sm:pt-9">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[10px] font-bold uppercase leading-5 tracking-[0.21em] text-[#716957]">Kesempatan baru.<br />Cerita berikutnya.</span>
                  <Sparkles className="h-8 w-8 text-brand-600" strokeWidth={1.5} aria-hidden="true" />
                </div>
                <p className="mt-8 text-[42px] font-medium leading-[1.05] tracking-[-0.06em] sm:text-[51px]">Bekerja.<br />Belajar.<br /><span className="text-brand-600">Bertumbuh.</span></p>
                <div className="relative mt-7 flex h-[100px] items-end gap-2.5" aria-hidden="true">
                  <div className="h-[38px] flex-1 rounded-t-xl bg-[#d9cba9]" />
                  <div className="h-[65px] flex-1 rounded-t-xl bg-[#e7b840]" />
                  <div className="h-full flex-1 rounded-t-xl bg-brand-600" />
                  <span className="absolute bottom-7 right-7 flex h-16 w-16 items-center justify-center rounded-full bg-[#20251f] text-white shadow-lg sm:right-8"><ArrowUpRight className="h-8 w-8" strokeWidth={1.5} /></span>
                </div>
                <a href="#lowongan" className="relative flex items-center justify-between gap-4 rounded-2xl bg-white px-5 py-4 shadow-[0_8px_30px_-20px_rgba(32,37,31,0.25)] transition hover:bg-[#fffdf8]">
                  <span className="flex items-center gap-3.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f6f2e9]"><BriefcaseBusiness className="h-5 w-5 text-[#716451]" aria-hidden="true" /></span>
                    <span><span className="block text-sm font-bold">{loadError ? "Jelajahi kesempatan" : jobs.length > 0 ? `${jobs.length} posisi terbuka` : "Temukan kesempatan"}</span><span className="mt-0.5 block text-[11px] text-[#7d796f]">Langkah berikutnya dimulai di sini</span></span>
                  </span>
                  <ArrowUpRight className="h-5 w-5 shrink-0 text-brand-600" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </section>

        <section id="lowongan" className="scroll-mt-28 px-5 py-14 sm:px-8 sm:py-20 lg:px-10">
          <div className="mx-auto max-w-7xl">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div><p className="text-[10px] font-bold uppercase tracking-[0.22em] text-brand-600 sm:text-xs">Temukan yang sesuai</p><h2 className="mt-3 text-3xl font-semibold tracking-[-0.045em] sm:text-[38px]">Peluang untukmu.</h2></div>
              <p className="max-w-sm text-sm leading-6 text-[#777469]">Setiap peran punya cerita. Pilih posisi yang ingin menjadi bagian dari perjalananmu.</p>
            </div>

            <div className="mt-8 rounded-2xl border border-[#e4e0d7] bg-white p-3 sm:p-4">
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#858174]" aria-hidden="true" />
                  <label htmlFor="job-search" className="sr-only">Cari posisi, divisi, lokasi, atau keahlian</label>
                  <input id="job-search" type="search" value={searchQuery} onChange={(event) => { setSearchQuery(event.target.value); setVisibleCount(6); }} placeholder="Cari posisi, lokasi, atau keahlian..." className="h-12 w-full rounded-xl border border-[#e4e0d7] bg-[#fbfaf7] pl-11 pr-4 text-sm placeholder:text-[#8c877c] focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100" />
                </div>
                <div><label htmlFor="department-filter" className="sr-only">Filter divisi</label><select id="department-filter" value={departmentFilter} onChange={(event) => { setDepartmentFilter(event.target.value); setVisibleCount(6); }} className="h-12 w-full rounded-xl border border-[#e4e0d7] bg-[#fbfaf7] px-4 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"><option value="all">Semua divisi</option>{departments.map((department) => <option key={department} value={department}>{department}</option>)}</select></div>
                <div><label htmlFor="type-filter" className="sr-only">Filter tipe pekerjaan</label><select id="type-filter" value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value as "all" | EmploymentType); setVisibleCount(6); }} className="h-12 w-full rounded-xl border border-[#e4e0d7] bg-[#fbfaf7] px-4 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"><option value="all">Semua tipe pekerjaan</option>{Object.entries(EMPLOYMENT_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3"><p aria-live="polite" className="text-[#777469]">{loadError ? "Informasi lowongan belum tersedia" : <><span className="font-semibold text-[#30362c]">{filteredJobs.length}</span> lowongan tersedia{hasFilters ? " sesuai pencarian" : ""}</>}</p>{hasFilters && <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1 font-medium text-brand-600 hover:underline"><X className="h-3 w-3" />Reset filter</button>}</div>
              <label className="flex items-center gap-2 text-[#777469]"><SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only sm:not-sr-only">Urutkan:</span><select value={sortOrder} onChange={(event) => { setSortOrder(event.target.value as SortOrder); setVisibleCount(6); }} className="max-w-[170px] rounded-md bg-transparent py-2 font-medium text-[#30362c] focus:outline-none focus:ring-2 focus:ring-brand-200"><option value="newest">Terbaru</option><option value="deadline">Batas lamaran terdekat</option><option value="title">Nama posisi A–Z</option></select></label>
            </div>

            {loadError ? (
              <div role="alert" className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-7"><h3 className="font-semibold text-amber-950">Lowongan belum dapat dimuat</h3><p className="mt-2 max-w-xl text-sm leading-6 text-amber-900">{loadError}</p><button type="button" onClick={() => window.location.reload()} className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-xs font-semibold text-amber-950 ring-1 ring-amber-200">Muat ulang <ArrowRight className="h-3.5 w-3.5" /></button></div>
            ) : filteredJobs.length === 0 ? (
              <div className="mt-5 rounded-2xl border border-dashed border-[#d9d3c7] bg-white/60 px-6 py-14 text-center">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#eeeadf]"><BriefcaseBusiness className="h-6 w-6 text-[#918371]" aria-hidden="true" /></span>
                <h3 className="mt-5 text-lg font-semibold tracking-tight">{jobs.length === 0 ? "Belum ada lowongan terbuka." : "Belum menemukan posisi yang cocok."}</h3>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#777469]">{jobs.length === 0 ? "Belum ada lowongan terbuka saat ini. Kunjungi kembali halaman ini untuk melihat informasi rekrutmen terbaru." : "Coba kata kunci lain atau perluas filter pencarian untuk melihat pilihan yang tersedia."}</p>
                {hasFilters && <button type="button" onClick={resetFilters} className="mt-5 rounded-full border border-[#d9d3c7] bg-white px-5 py-2.5 text-xs font-semibold hover:border-brand-500 hover:text-brand-600">Lihat semua lowongan</button>}
              </div>
            ) : (
              <div className="mt-5 grid gap-4 md:grid-cols-2 xl:gap-5">
                {filteredJobs.slice(0, visibleCount).map((job) => (
                  <article id={`job-${job.slug}`} key={job.id} className="group flex min-w-0 scroll-mt-28 flex-col rounded-2xl border border-[#e2ded5] bg-white p-6 transition duration-200 hover:-translate-y-1 hover:border-[#ccbea7] hover:shadow-[0_16px_40px_-24px_rgba(45,41,30,0.25)] sm:p-7">
                    <div className="flex items-start justify-between gap-4"><span className="rounded-md bg-[#f5f1e8] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#7c6b50]">{job.department}</span><button type="button" onClick={() => shareJob(job)} aria-label={`Salin tautan lowongan ${job.title}`} className="-mr-2 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#918b7f] transition hover:bg-[#f5f1e8] hover:text-[#20251f]"><Share2 className="h-4 w-4" /></button></div>
                    <h3 className="mt-5 text-[23px] font-semibold leading-tight tracking-[-0.035em]"><button type="button" onClick={() => setSelectedJob(job)} className="text-left transition hover:text-brand-600">{job.title}</button></h3>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#777469]"><span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{job.location}</span><span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />{EMPLOYMENT_TYPE_LABELS[job.employment_type] ?? job.employment_type}</span></div>
                    <p className="mb-6 mt-4 line-clamp-2 text-sm leading-6 text-[#777469]">{job.summary}</p>
                    <div className="mt-auto border-t border-[#eeebe4] pt-4">
                      <p className="mb-4 inline-flex items-center gap-1.5 text-[11px] text-[#858073]"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />{job.deadline ? `Lamar sebelum ${formatDateID(job.deadline)}` : "Batas lamaran belum ditentukan"}</p>
                      <div className="flex flex-wrap items-center justify-between gap-3"><button type="button" onClick={() => setSelectedJob(job)} className="inline-flex items-center gap-1.5 py-2 text-xs font-semibold text-[#52594b] transition hover:text-brand-600">Lihat detail <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /></button><button type="button" onClick={() => openApply(job)} className="inline-flex items-center justify-center gap-2 rounded-full bg-[#f9eeeb] px-4 py-2.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-600 hover:text-white"><MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />Lamar posisi ini</button></div>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {!loadError && filteredJobs.length > visibleCount && <div className="mt-8 text-center"><button type="button" onClick={() => setVisibleCount((count) => count + 6)} className="inline-flex items-center gap-2 rounded-full border border-[#d9d3c7] bg-white px-6 py-3 text-sm font-semibold transition hover:border-brand-500 hover:text-brand-600">Tampilkan lebih banyak <ChevronDown className="h-4 w-4" aria-hidden="true" /></button></div>}
          </div>
        </section>

        <section id="cara-melamar" className="scroll-mt-24 border-y border-[#e6e3dc] bg-[#eeebe3] px-5 py-14 sm:px-8 sm:py-16 lg:px-10">
          <div className="mx-auto max-w-7xl"><div className="flex flex-col justify-between gap-4 md:flex-row md:items-end"><div><p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#8c7660] sm:text-xs">Proses yang sederhana</p><h2 className="mt-3 text-3xl font-semibold tracking-[-0.045em] sm:text-[36px]">Tiga langkah untuk memulai.</h2></div><p className="max-w-xs text-sm leading-6 text-[#777469]">Siapkan CV terbaikmu. Kami bantu menyiapkan pesan perkenalannya.</p></div><div className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">{STEPS.map((step) => <div key={step.number} className="relative border-t border-[#d6d0c3] pt-6"><div className="flex items-center justify-between"><span className="text-sm font-medium text-[#9b8c77]">/{step.number}</span><step.icon className="h-5 w-5 text-[#a58a63]" strokeWidth={1.5} aria-hidden="true" /></div><h3 className="mt-5 text-xl font-semibold tracking-tight">{step.title}</h3><p className="mt-3 text-sm leading-6 text-[#777469]">{step.description}</p></div>)}</div></div>
        </section>

        <section id="pertanyaan" className="scroll-mt-28 px-5 py-14 sm:px-8 sm:py-20 lg:px-10"><div className="mx-auto grid max-w-7xl gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20"><div><p className="text-[10px] font-bold uppercase tracking-[0.22em] text-brand-600 sm:text-xs">Sebelum melangkah</p><h2 className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-[36px]">Masih ada<br className="hidden lg:block" /> pertanyaan?</h2><p className="mt-4 max-w-sm text-sm leading-6 text-[#777469]">Beberapa hal yang perlu kamu ketahui sebelum mengirimkan lamaran.</p>{contactUrl && <a href={contactUrl} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-brand-600 hover:underline">Tanyakan kepada HRD <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></a>}</div><div className="divide-y divide-[#e0dbd0] border-y border-[#e0dbd0]">{[
          { question: "Apakah saya perlu membuat akun?", answer: "Tidak. Pilih lowongan yang sesuai, isi nama lengkap, jurusan, email, dan nomor WhatsApp, lalu lanjutkan lamaran melalui WhatsApp HRD." },
          { question: "Bagaimana cara mengirim CV dan dokumen?", answer: "Setelah WhatsApp terbuka, periksa pesan lamaran dan tekan Kirim. Lampirkan CV serta dokumen pendukung langsung di percakapan WhatsApp tersebut." },
          { question: "Apakah pesan lamaran langsung terkirim?", answer: "Pesan disiapkan secara otomatis, tetapi belum dikirim. Kamu dapat memeriksa atau menyuntingnya di WhatsApp sebelum menekan Kirim." },
          { question: "Bagaimana jika belum ada posisi yang sesuai?", answer: "Kunjungi halaman ini secara berkala untuk melihat lowongan terbaru. Kamu juga dapat menghubungi HRD untuk menanyakan informasi rekrutmen." },
        ].map((faq) => <details key={faq.question} className="group py-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-5 text-sm font-semibold [&::-webkit-details-marker]:hidden">{faq.question}<ChevronDown className="h-4 w-4 shrink-0 text-[#8d806d] transition group-open:rotate-180" aria-hidden="true" /></summary><p className="mt-3 max-w-xl pr-7 text-sm leading-6 text-[#777469]">{faq.answer}</p></details>)}</div></div></section>

        <section className="px-5 pb-14 sm:px-8 sm:pb-20 lg:px-10"><div className="relative mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 overflow-hidden rounded-[24px] bg-[#252c24] px-7 py-9 text-white sm:px-10 sm:py-11 md:flex-row md:items-center"><div className="pointer-events-none absolute -right-20 -top-36 h-80 w-80 rounded-full border border-white/10" aria-hidden="true" /><div className="relative"><p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#d6bf85]">Giliranmu untuk memulai</p><h2 className="mt-3 text-2xl font-medium leading-tight tracking-[-0.035em] sm:text-[32px]">Cerita berikutnya, bersama kita.</h2><p className="mt-3 text-sm text-[#bcbfb4]">Temukan kesempatanmu di {companyName}.</p></div><a href="#lowongan" className="relative inline-flex shrink-0 items-center gap-3 rounded-full bg-[#edc65b] px-6 py-3.5 text-sm font-semibold text-[#303328] transition hover:bg-[#f7d77b]">Lihat lowongan <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></a></div></section>
      </main>

      <footer className="border-t border-[#e4e0d7] bg-[#f2efe8]"><div className="mx-auto flex max-w-7xl flex-col justify-between gap-7 px-5 py-9 sm:px-8 lg:px-10 md:flex-row md:items-center"><div><p className="text-sm font-bold">{companyName}</p><p className="mt-1.5 text-xs text-[#827b6e]">Karier & rekrutmen · Langkah baru dimulai di sini.</p></div><div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-xs text-[#777469]"><a href="#lowongan" className="hover:text-brand-600">Lowongan</a><a href="#cara-melamar" className="hover:text-brand-600">Cara melamar</a><Link href="/admin/login" className="hover:text-brand-600">Area HRD</Link></div></div><div className="mx-auto max-w-7xl border-t border-[#e4e0d7] px-5 py-5 text-[11px] text-[#918b7e] sm:px-8 lg:px-10">© {new Date().getFullYear()} {companyName}. Seluruh hak cipta dilindungi.</div></footer>

      <Modal open={Boolean(selectedJob)} onClose={() => setSelectedJob(null)} title={selectedJob?.title ?? "Detail lowongan"} description={selectedJob ? `${selectedJob.department} · ${EMPLOYMENT_TYPE_LABELS[selectedJob.employment_type] ?? selectedJob.employment_type}` : undefined} className="max-w-2xl">
        {selectedJob && <div><div className="flex flex-wrap gap-x-5 gap-y-3 rounded-xl bg-[#f6f3ed] p-4 text-xs text-[#706958]"><span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" aria-hidden="true" />{selectedJob.location}</span><span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" aria-hidden="true" />{selectedJob.deadline ? `Batas lamaran: ${formatDateID(selectedJob.deadline)}` : "Batas lamaran belum ditentukan"}</span></div><h3 className="mt-6 text-sm font-bold">Tentang posisi ini</h3><p className="mt-3 whitespace-pre-line text-sm leading-7 text-[#706e65]">{selectedJob.summary}</p><h3 className="mt-6 text-sm font-bold">Kualifikasi yang dibutuhkan</h3>{getRequirements(selectedJob).length > 0 ? <ul className="mt-3 space-y-3">{getRequirements(selectedJob).map((requirement, index) => <li key={`${index}-${requirement}`} className="flex items-start gap-2.5 text-sm leading-6 text-[#706e65]"><Check className="mt-1 h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" /><span>{requirement}</span></li>)}</ul> : <p className="mt-3 text-sm leading-6 text-[#706e65]">Informasi kualifikasi dapat ditanyakan langsung kepada HRD.</p>}<div className="mt-7 flex flex-col-reverse justify-between gap-3 border-t border-[#ebe7df] pt-5 sm:flex-row"><button type="button" onClick={() => shareJob(selectedJob)} className="inline-flex items-center justify-center gap-2 rounded-full border border-[#ded8cb] px-5 py-3 text-xs font-semibold hover:bg-[#f6f3ed]"><Share2 className="h-4 w-4" aria-hidden="true" />Salin tautan</button><button type="button" onClick={() => openApply(selectedJob)} className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Lamar posisi ini <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></button></div></div>}
      </Modal>

      <Modal open={Boolean(applyJob)} onClose={closeApply} title="Kenalan dulu, yuk." description="Isi data dirimu untuk menyiapkan pesan lamaran ke WhatsApp HRD." className="max-w-lg" closeDisabled={isSubmitting}>
        {applyJob && <form onSubmit={handleApplySubmit} aria-busy={isSubmitting}>
          <div className="mb-6 flex items-center gap-3 rounded-xl border border-[#e8dfd0] bg-[#f8f4ec] p-4"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#a38a63]"><BriefcaseBusiness className="h-5 w-5" aria-hidden="true" /></span><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-wider text-[#96846b]">Posisi yang dilamar</p><p className="mt-1 break-words text-sm font-bold">{applyJob.title}</p><p className="mt-0.5 text-xs text-[#827968]">{applyJob.department} · {applyJob.location}</p></div></div>
          <fieldset disabled={isSubmitting} className="min-w-0 space-y-5"><legend className="sr-only">Data pelamar</legend>
            <div><label htmlFor="applicant-full-name" className="text-xs font-semibold">Nama lengkap <span className="text-brand-600" aria-hidden="true">*</span></label><div className="relative mt-2"><UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9b9284]" aria-hidden="true" /><input id="applicant-full-name" name="full_name" type="text" autoComplete="name" required minLength={2} maxLength={100} value={applicantName} onChange={(event) => { setApplicantName(event.target.value); setPreparedUrl(null); }} aria-invalid={Boolean(fieldErrors.full_name)} aria-describedby={fieldErrors.full_name ? "applicant-name-error" : undefined} placeholder="Nama lengkap sesuai identitas" className="h-12 w-full rounded-xl border border-[#ded8cc] bg-white pl-10 pr-4 text-sm placeholder:text-[#aaa296] focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100" /></div>{fieldErrors.full_name && <p id="applicant-name-error" className="mt-1.5 text-xs text-red-700">{fieldErrors.full_name[0]}</p>}</div>
            <div><label htmlFor="applicant-major" className="text-xs font-semibold">Jurusan <span className="text-brand-600" aria-hidden="true">*</span></label><div className="relative mt-2"><GraduationCap className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9b9284]" aria-hidden="true" /><input id="applicant-major" name="major" type="text" required minLength={2} maxLength={100} value={applicantMajor} onChange={(event) => { setApplicantMajor(event.target.value); setPreparedUrl(null); }} aria-invalid={Boolean(fieldErrors.major)} aria-describedby={fieldErrors.major ? "applicant-major-error" : "applicant-major-hint"} placeholder="Contoh: Teknik Komputer dan Jaringan" className="h-12 w-full rounded-xl border border-[#ded8cc] bg-white pl-10 pr-4 text-sm placeholder:text-[#aaa296] focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100" /></div>{fieldErrors.major ? <p id="applicant-major-error" className="mt-1.5 text-xs text-red-700">{fieldErrors.major[0]}</p> : <p id="applicant-major-hint" className="mt-1.5 text-[11px] text-[#93897a]">Isi sesuai jurusan atau bidang pendidikan terakhir Anda.</p>}</div>
            <div>
              <label htmlFor="applicant-email" className="text-xs font-semibold">Email *</label>
              <input id="applicant-email" name="email" type="email" autoComplete="email" required maxLength={254} value={applicantEmail} onChange={(event) => { setApplicantEmail(event.target.value); setPreparedUrl(null); }} aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? "applicant-email-error" : undefined} placeholder="nama@email.com" className="mt-2 h-12 w-full rounded-xl border border-[#ded8cc] bg-white px-4 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100" />
              {fieldErrors.email && <p id="applicant-email-error" className="mt-1.5 text-xs text-red-700">{fieldErrors.email[0]}</p>}
            </div>
            <div>
              <label htmlFor="applicant-phone" className="text-xs font-semibold">Nomor WhatsApp *</label>
              <input id="applicant-phone" name="whatsapp_number" type="tel" autoComplete="tel" required maxLength={40} value={applicantPhone} onChange={(event) => { setApplicantPhone(event.target.value); setPreparedUrl(null); }} aria-invalid={Boolean(fieldErrors.whatsapp_number)} aria-describedby={fieldErrors.whatsapp_number ? "applicant-phone-error" : undefined} placeholder="08xxxxxxxxxx" className="mt-2 h-12 w-full rounded-xl border border-[#ded8cc] bg-white px-4 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100" />
              {fieldErrors.whatsapp_number && <p id="applicant-phone-error" className="mt-1.5 text-xs text-red-700">{fieldErrors.whatsapp_number[0]}</p>}
            </div>
          </fieldset>
          <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-[#f4f5ef] p-3.5"><FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#788268]" aria-hidden="true" /><p className="text-xs leading-5 text-[#737b65]">Dengan melanjutkan, data Anda akan dicatat oleh HRD untuk proses rekrutmen, termasuk jika pesan belum dikirim. Periksa lalu tekan <strong>Kirim</strong> di WhatsApp. CV dan dokumen dilampirkan langsung di chat.</p></div>
          {applyError && <p role="alert" className="mt-4 rounded-xl border border-red-100 bg-red-50 p-3 text-xs leading-5 text-red-700">{applyError}</p>}
          {preparedUrl && <p role="status" className="mt-4 text-xs leading-5 text-[#66764d]">Data sudah tercatat. Jika WhatsApp belum terbuka, <a href={preparedUrl} className="font-semibold underline underline-offset-2">buka melalui tautan ini</a>.</p>}
          <button type="submit" disabled={isSubmitting} className="mt-6 inline-flex w-full items-center justify-center gap-2.5 rounded-full bg-brand-600 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:cursor-wait disabled:opacity-60">{isSubmitting ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Menyimpan data...</> : <><MessageCircle className="h-4 w-4" aria-hidden="true" />Lanjut ke WhatsApp <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></>}</button>
          <p className="mt-3 text-center text-[10px] leading-4 text-[#9b9487]">Semua kolom bertanda * wajib diisi.</p>
        </form>}
      </Modal>
    </div>
  );
}
