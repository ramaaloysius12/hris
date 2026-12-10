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

  const [{ data: jobsData, error: jobsError }, { data: applicantsData, error: applicantsError }] = await Promise.all([
    supabase
      .from("job_openings")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("applications")
      .select("*")
      .order("created_at", { ascending: false }),
  ]);

  const jobs = ((jobsData ?? []) as JobOpening[]).map((job) => ({
    ...job,
    title: normalizeJobTitle(job.title),
  }));
  const applicants = normalizeApplicantRecords(applicantsData ?? [], jobs);
  const loadError = jobsError || applicantsError
    ? "Sebagian data belum dapat dimuat. Muat ulang halaman untuk mencoba kembali."
    : undefined;
  if (jobsError || applicantsError) {
    console.error("[AdminDashboardPage] Query failed:", jobsError?.code, applicantsError?.code);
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
      loadError={loadError}
    />
  );
}
