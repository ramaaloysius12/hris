import { requireHrAdmin } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { normalizeApplicantRecords } from "@/lib/utils";
import { normalizeJobTitle } from "@/lib/job-titles";
import type { JobOpening } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const admin = await requireHrAdmin();
  const supabase = await createClient();

  // Supabase normally limits results per request; keep every archived candidate visible.
  async function readArchive(table: "applications" | "whatsapp_applications") {
    const rows: Record<string, unknown>[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from(table).select("*")
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) return { data: rows, error };
      rows.push(...(data ?? []));
      if (!data || data.length < pageSize) return { data: rows, error: null };
    }
  }

  const [{ data: jobsData, error: jobsError }, { data: applicantsData, error: applicantsError }, { data: whatsappData, error: whatsappError }] = await Promise.all([
    supabase
      .from("job_openings")
      .select("*")
      .order("created_at", { ascending: false }),
    readArchive("applications"),
    readArchive("whatsapp_applications"),
  ]);

  const jobs = ((jobsData ?? []) as JobOpening[]).map((job) => ({
    ...job,
    title: normalizeJobTitle(job.title),
  }));
  const applicants = normalizeApplicantRecords([...(applicantsData ?? []).map((row) => ({ ...row, source: "existing" })), ...(whatsappData ?? [])], jobs)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const loadError = whatsappError?.code === "PGRST205" || whatsappError?.code === "42P01"
    ? "Arsip WhatsApp belum tersedia. Jalankan migrasi 20261211_whatsapp_archive.sql di Supabase SQL Editor."
    : jobsError || applicantsError || whatsappError
      ? "Sebagian data belum dapat dimuat. Muat ulang halaman untuk mencoba kembali."
      : undefined;
  if (jobsError || applicantsError || whatsappError) {
    console.error("[AdminDashboardPage] Query failed:", jobsError?.code, applicantsError?.code, whatsappError?.code);
  }
  const companyName =
    process.env.NEXT_PUBLIC_COMPANY_NAME || "CV Kunikita Persada";
  const hrWhatsapp = process.env.NEXT_PUBLIC_HR_WHATSAPP || "";

  return (
    <AdminDashboard
      admin={admin}
      companyName={companyName}
      hrWhatsapp={hrWhatsapp}
      jobs={jobs}
      applicants={applicants}
      whatsappConfigured={Boolean(process.env.WHATSAPP_APP_SECRET && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_VERIFY_TOKEN && (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY))}
      loadError={loadError}
    />
  );
}
