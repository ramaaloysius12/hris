import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { normalizeJobTitle } from "@/lib/job-titles";
import type { ApplicantRecord, ApplicantStatus, EmploymentType, JobOpening } from "@/types/database";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateID(dateString: string | null | undefined): string {
  if (!dateString) return "—";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export function todayInJakarta(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function normalizeWhatsAppNumber(rawPhone: string): string {
  if (typeof rawPhone !== "string" || !/^\+?[\d\s().-]+$/.test(rawPhone.trim())) {
    return "";
  }
  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) return "";
  return digits.startsWith("0") ? `62${digits.slice(1)}` : digits;
}

export function buildWhatsAppUrl(rawPhone: string, message: string): string {
  const phone = normalizeWhatsAppNumber(rawPhone);
  if (!/^[1-9]\d{7,14}$/.test(phone)) return "";
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  full_time: "Penuh waktu",
  part_time: "Paruh waktu",
  contract: "Kontrak",
  internship: "Magang",
};

export const APPLICATION_STATUS_LABELS: Record<ApplicantStatus, string> = {
  pending: "Baru",
  screening: "Diproses",
  interview: "Interview",
  offered: "Penawaran",
  hired: "Diterima",
  rejected: "Ditolak",
  baru: "Baru",
  diproses: "Diproses",
  diterima: "Diterima",
  ditolak: "Ditolak",
  unknown: "Status tidak dikenal",
};

const STANDARD_STATUSES: ApplicantStatus[] = [
  "pending", "screening", "interview", "offered", "hired", "rejected",
];
const LEGACY_STATUSES: ApplicantStatus[] = [
  "baru", "diproses", "interview", "diterima", "ditolak",
];

export function getApplicantStatusModel(
  record: Record<string, unknown>
): "standard" | "legacy" {
  if (record.status_model === "standard" || record.status_model === "legacy") {
    return record.status_model;
  }
  if ("phone" in record || "cv_storage_path" in record) return "standard";
  if ("whatsapp_number" in record) return "legacy";
  return ["baru", "diproses", "diterima", "ditolak"].includes(String(record.status))
    ? "legacy"
    : "standard";
}

export function getApplicantStatusOptions(
  applicant: Pick<ApplicantRecord, "status" | "status_model">
): { value: ApplicantStatus; label: string }[] {
  const model = applicant.status_model ?? (
    ["baru", "diproses", "diterima", "ditolak"].includes(applicant.status)
      ? "legacy"
      : "standard"
  );
  return (model === "legacy" ? LEGACY_STATUSES : STANDARD_STATUSES).map((value) => ({
    value,
    label: APPLICATION_STATUS_LABELS[value],
  }));
}

export function normalizeApplicantRecords(
  rows: Record<string, unknown>[],
  jobs: Pick<JobOpening, "id" | "title">[]
): ApplicantRecord[] {
  const jobTitles = new Map(jobs.map((job) => [job.id, job.title]));
  const text = (value: unknown) => typeof value === "string" ? value : "";

  return rows.map((row): ApplicantRecord => {
    const jobId = text(row.job_id) || null;
    const rawStatus = text(row.status);
    const status = Object.prototype.hasOwnProperty.call(APPLICATION_STATUS_LABELS, rawStatus)
      ? rawStatus as ApplicantStatus
      : "unknown";

    return {
      id: text(row.id),
      job_id: jobId,
      job_title: normalizeJobTitle(text(row.job_title) || (jobId ? jobTitles.get(jobId) : "") || (row.source === "manual" ? "Posisi belum diisi" : "Lowongan tidak tersedia")),
      full_name: text(row.full_name),
      email: text(row.email),
      whatsapp_number: text(row.whatsapp_number) || text(row.phone),
      status,
      status_model: row.source === "whatsapp" || row.source === "manual" ? "standard" : getApplicantStatusModel(row),
      source: row.source === "whatsapp" || row.source === "manual" ? row.source : "existing",
      major: text(row.major),
      received_whatsapp: Boolean(text(row.whatsapp_message_id)),
      created_at: text(row.created_at),
    };
  });
}
