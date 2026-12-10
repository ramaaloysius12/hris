import { createClient } from "@/lib/supabase/server";
import { RecruitmentPortal } from "@/components/public/RecruitmentPortal";
import { normalizeJobTitle } from "@/lib/job-titles";
import type { JobOpening } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let jobs: JobOpening[] = [];
  let loadError: string | undefined;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("job_openings")
      .select("*")
      .eq("is_active", true)
      .or(`deadline.is.null,deadline.gte.${today}`)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("[HomePage] Failed to load jobs:", error.code);
      loadError = "Daftar lowongan belum dapat dimuat. Silakan muat ulang halaman atau coba beberapa saat lagi.";
    } else {
      jobs = ((data ?? []) as JobOpening[]).map((job) => ({
        ...job,
        title: normalizeJobTitle(job.title),
      }));
    }
  } catch {
    console.error("[HomePage] Recruitment data is temporarily unavailable.");
    loadError = "Daftar lowongan belum dapat dimuat. Silakan muat ulang halaman atau coba beberapa saat lagi.";
  }
  const companyName =
    process.env.NEXT_PUBLIC_COMPANY_NAME || "CV Kunikita Persada";
  const hrWhatsapp = process.env.NEXT_PUBLIC_HR_WHATSAPP || "";

  return (
    <RecruitmentPortal
      jobs={jobs}
      companyName={companyName}
      hrWhatsapp={hrWhatsapp}
      loadError={loadError}
    />
  );
}
