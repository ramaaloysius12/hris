"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireHrAdmin } from "@/lib/auth/admin";
import {
  getApplicantStatusModel, getApplicantStatusOptions,
  isValidISODate, normalizeWhatsAppNumber, todayInJakarta,
} from "@/lib/utils";
import { isSingleJobTitle, normalizeJobTitle, SINGLE_POSITION_ERROR } from "@/lib/job-titles";
import type { ActionResult, ApplicantStatus, ApplicantSource } from "@/types/database";

const singleLine = (label: string, maximum: number) => z.string()
  .max(1000, `${label} terlalu panjang.`)
  .transform((value) => value.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(2, `${label} minimal 2 karakter.`).max(maximum, `${label} maksimal ${maximum} karakter.`));

const emailSchema = z.string().trim().max(254).email("Format email tidak valid.").transform((value) => value.toLowerCase());
const phoneSchema = z.string().trim().max(40).transform(normalizeWhatsAppNumber)
  .refine((value) => /^628[1-9][0-9]{7,11}$/.test(value), "Masukkan nomor WhatsApp Indonesia yang valid.");
const standardStatusSchema = z.enum(["pending", "screening", "interview", "offered", "hired", "rejected"]);

const quickApplySchema = z.object({
  job_id: z.string().uuid("Pilih satu lowongan yang valid."),
  job_title: singleLine("Posisi", 140)
    .refine(isSingleJobTitle, SINGLE_POSITION_ERROR),
  full_name: singleLine("Nama lengkap", 100),
  major: singleLine("Jurusan", 100),
  email: emailSchema,
  whatsapp_number: phoneSchema,
});

export type QuickApplyInput = {
  job_id: string;
  job_title: string;
  full_name: string;
  major: string;
  email: string;
  whatsapp_number: string;
};

export async function submitQuickApplicationAction(
  input: QuickApplyInput
): Promise<ActionResult<{ whatsappUrl: string }>> {
  const parsed = quickApplySchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    return {
      success: false,
      message: Object.values(fieldErrors).flat()[0] || "Periksa kembali data lamaran Anda.",
      fieldErrors,
    };
  }

  const configuredPhone = process.env.NEXT_PUBLIC_HR_WHATSAPP?.trim();
  if (!configuredPhone) {
    return { success: false, message: "Nomor WhatsApp HRD belum dikonfigurasi. Silakan hubungi perusahaan." };
  }
  const phone = normalizeWhatsAppNumber(configuredPhone);
  if (!/^62\d{8,13}$/.test(phone)) {
    return { success: false, message: "Nomor WhatsApp HRD tidak valid. Silakan hubungi perusahaan." };
  }

  // Resolve exactly one job from the existing database before preparing the message.
  // The title sent by the browser cannot replace the title of that job.
  let jobTitle: string;
  try {
    const supabase = await createClient();
    const { data: job, error } = await supabase
      .from("job_openings")
      .select("id, title, is_active, deadline")
      .eq("id", parsed.data.job_id)
      .maybeSingle();

    if (error) {
      console.error("[submitQuickApplicationAction:job]", error.code);
      return { success: false, message: "Lowongan belum dapat diperiksa. Silakan coba lagi." };
    }
    if (!job || !job.is_active) {
      return { success: false, message: "Lowongan ini sudah tidak tersedia. Silakan pilih lowongan lain." };
    }
    if (job.deadline && (!isValidISODate(job.deadline) || job.deadline < todayInJakarta())) {
      return { success: false, message: "Masa lamaran untuk posisi ini sudah berakhir. Silakan pilih lowongan lain." };
    }

    jobTitle = normalizeJobTitle(job.title);
    if (!isSingleJobTitle(jobTitle)) {
      return {
        success: false,
        message: "Nama lowongan masih memuat lebih dari satu posisi. Silakan hubungi HRD agar nama posisi diperbaiki.",
      };
    }
    if (parsed.data.job_title !== jobTitle) {
      return {
        success: false,
        message: "Nama posisi telah diperbarui. Muat ulang halaman, lalu pilih kembali satu posisi yang ingin dilamar.",
      };
    }
    // Save before redirecting. The RPC validates the job again, writes only a
    // pending WhatsApp record, and never exposes another candidate's data.
    const { error: archiveError } = await supabase.rpc("record_whatsapp_application", {
      p_job_id: parsed.data.job_id,
      p_job_title: jobTitle,
      p_full_name: parsed.data.full_name,
      p_email: parsed.data.email,
      p_whatsapp_number: parsed.data.whatsapp_number,
      p_major: parsed.data.major,
    });
    if (archiveError) {
      console.error("[submitQuickApplicationAction:archive]", archiveError.code);
      return { success: false, message: "Data lamaran belum tersimpan. Silakan coba kembali atau hubungi HRD." };
    }
  } catch {
    console.error("[submitQuickApplicationAction:job] Lowongan belum dapat diperiksa.");
    return { success: false, message: "Lowongan belum dapat diperiksa. Silakan coba lagi." };
  }

  const companyName = process.env.NEXT_PUBLIC_COMPANY_NAME?.trim() || "CV Kunikita Persada";
  const { full_name: fullName, major, email, whatsapp_number } = parsed.data;
  revalidateApplications();
  const message = `Yth. Bapak/Ibu HRD
${companyName}

Dengan hormat,

Saya bermaksud mengajukan lamaran pekerjaan di ${companyName} dengan data sebagai berikut:

Nama lengkap: ${fullName}
Jurusan: ${major}
Email: ${email}
WhatsApp: +${whatsapp_number}
Posisi yang dilamar: ${jobTitle}

Saya bersedia mengikuti proses seleksi sesuai ketentuan perusahaan. Saya siap mengirimkan CV dan dokumen pendukung yang diperlukan melalui WhatsApp ini.

Atas waktu dan perhatian Bapak/Ibu, saya mengucapkan terima kasih.

Hormat saya,
${fullName}`;

  return {
    success: true,
    message: "Data tercatat. Periksa pesan lalu tekan Kirim di WhatsApp.",
    data: { whatsappUrl: `https://wa.me/${phone}?text=${encodeURIComponent(message)}` },
  };
}

function revalidateApplications() {
  revalidatePath("/admin");
  revalidatePath("/hrd");
}

export async function updateApplicationStatusAction(
  id: string,
  status: string,
  source: ApplicantSource = "existing"
): Promise<ActionResult> {
  await requireHrAdmin();
  if (!z.string().uuid().safeParse(id).success || typeof status !== "string" || !["existing", "whatsapp", "manual"].includes(source)) {
    return { success: false, message: "Data pelamar atau status tidak valid." };
  }

  const supabase = await createClient();
  const table = source === "existing" ? "applications" : "whatsapp_applications";
  // Preserve the existing status model for older records.
  const { data: current, error: readError } = await supabase
    .from(table).select("*").eq("id", id).maybeSingle();
  if (readError) {
    console.error("[updateApplicationStatusAction:read]", readError.code);
    return { success: false, message: "Data pelamar belum dapat dibaca. Silakan coba lagi." };
  }
  if (!current) return { success: false, message: "Data pelamar tidak ditemukan." };

  const options = getApplicantStatusOptions({
    status: current.status as ApplicantStatus,
    status_model: source === "existing" ? getApplicantStatusModel(current) : "standard",
  });
  if (!options.some((option) => option.value === status)) {
    return { success: false, message: "Status tidak sesuai dengan data pelamar ini." };
  }

  const { data, error } = await supabase
    .from(table).update(source === "existing" ? { status } : { status, updated_at: new Date().toISOString() }).eq("id", id).select("id").maybeSingle();
  if (error) {
    console.error("[updateApplicationStatusAction]", error.code);
    return { success: false, message: "Gagal memperbarui status pelamar." };
  }
  if (!data) return { success: false, message: "Data pelamar tidak ditemukan atau akses tidak tersedia." };

  revalidateApplications();
  return { success: true, message: "Status pelamar diperbarui." };
}

export async function deleteApplicationAction(id: string, source: ApplicantSource = "existing"): Promise<ActionResult> {
  await requireHrAdmin();
  if (!z.string().uuid().safeParse(id).success || !["existing", "whatsapp", "manual"].includes(source)) {
    return { success: false, message: "ID pelamar tidak valid." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from(source === "existing" ? "applications" : "whatsapp_applications").delete().eq("id", id).select("id").maybeSingle();
  if (error) {
    console.error("[deleteApplicationAction]", error.code);
    return { success: false, message: "Gagal menghapus data pelamar." };
  }
  if (!data) return { success: false, message: "Data pelamar tidak ditemukan atau sudah dihapus." };

  revalidateApplications();
  return { success: true, message: "Data pelamar dihapus." };
}


const manualApplicantSchema = z.object({
  full_name: singleLine("Nama lengkap", 100),
  job_title: z.string().trim().max(140).refine((value) => value === "" || isSingleJobTitle(value), SINGLE_POSITION_ERROR),
  email: z.union([z.literal(""), emailSchema]),
  whatsapp_number: z.union([z.literal(""), phoneSchema]),
  status: standardStatusSchema,
});

export type ManualApplicantInput = z.input<typeof manualApplicantSchema>;

export async function createManualApplicantAction(input: ManualApplicantInput): Promise<ActionResult> {
  await requireHrAdmin();
  const parsed = manualApplicantSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    return { success: false, message: Object.values(fieldErrors).flat()[0] || "Periksa data pelamar.", fieldErrors };
  }
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("whatsapp_applications").insert({
      ...parsed.data,
      source: "manual",
    }).select("id").single();
    if (error) {
      console.error("[createManualApplicantAction]", error.code);
      return { success: false, message: "Data pelamar manual belum tersimpan." };
    }
    revalidateApplications();
    return { success: true, message: "Pelamar dan status lamaran berhasil ditambahkan." };
  } catch {
    return { success: false, message: "Data pelamar manual belum tersimpan. Coba kembali." };
  }
}
