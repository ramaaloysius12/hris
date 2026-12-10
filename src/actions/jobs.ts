"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireHrAdmin } from "@/lib/auth/admin";
import { jobSchema, parseRequirements, type JobInput } from "@/lib/validations/recruitment";
import { slugify } from "@/lib/utils";
import type { ActionResult } from "@/types/database";

function revalidateJobs() {
  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/hrd");
}

function jobValues(input: JobInput) {
  return {
    title: input.title,
    department: input.department,
    location: input.location,
    employment_type: input.employment_type,
    summary: input.summary,
    requirements: parseRequirements(input.requirements_text),
    deadline: input.deadline || null,
    is_active: input.is_active,
  };
}

export async function createJobAction(input: JobInput): Promise<ActionResult> {
  const admin = await requireHrAdmin();
  const parsed = jobSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Periksa kembali data lowongan Anda.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("job_openings").insert({
    ...jobValues(parsed.data),
    slug: `${slugify(parsed.data.title) || "lowongan"}-${randomUUID().slice(0, 8)}`,
    created_by: admin.id,
  }).select("id").single();

  if (error || !data) {
    console.error("[createJobAction]", error?.code);
    return { success: false, message: "Gagal menambahkan lowongan. Silakan coba lagi." };
  }

  revalidateJobs();
  return { success: true, message: "Lowongan berhasil disimpan." };
}

export async function updateJobAction(id: string, input: JobInput): Promise<ActionResult> {
  await requireHrAdmin();
  if (!z.string().uuid().safeParse(id).success) {
    return { success: false, message: "ID lowongan tidak valid." };
  }
  const parsed = jobSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Periksa kembali data lowongan Anda.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("job_openings")
    .update(jobValues(parsed.data)).eq("id", id).select("id").maybeSingle();
  if (error) {
    console.error("[updateJobAction]", error.code);
    return { success: false, message: "Gagal memperbarui lowongan. Silakan coba lagi." };
  }
  if (!data) return { success: false, message: "Lowongan tidak ditemukan atau akses tidak tersedia." };

  revalidateJobs();
  return { success: true, message: "Lowongan berhasil diperbarui." };
}

export async function toggleJobStatusAction(id: string, isActive: boolean): Promise<ActionResult> {
  await requireHrAdmin();
  if (!z.string().uuid().safeParse(id).success || typeof isActive !== "boolean") {
    return { success: false, message: "Data status lowongan tidak valid." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("job_openings")
    .update({ is_active: isActive }).eq("id", id).select("id").maybeSingle();
  if (error) {
    console.error("[toggleJobStatusAction]", error.code);
    return { success: false, message: "Gagal mengubah status lowongan." };
  }
  if (!data) return { success: false, message: "Lowongan tidak ditemukan atau akses tidak tersedia." };

  revalidateJobs();
  return { success: true, message: isActive ? "Lowongan diaktifkan." : "Lowongan dinonaktifkan." };
}

export async function deleteJobAction(id: string): Promise<ActionResult> {
  await requireHrAdmin();
  if (!z.string().uuid().safeParse(id).success) {
    return { success: false, message: "ID lowongan tidak valid." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("job_openings")
    .delete().eq("id", id).select("id").maybeSingle();
  if (error) {
    if (error.code === "23503") {
      return {
        success: false,
        message: "Lowongan masih memiliki data pelamar. Nonaktifkan lowongan agar data pelamar tetap tersimpan.",
      };
    }
    console.error("[deleteJobAction]", error.code);
    return { success: false, message: "Gagal menghapus lowongan." };
  }
  if (!data) return { success: false, message: "Lowongan tidak ditemukan atau sudah dihapus." };

  revalidateJobs();
  return { success: true, message: "Lowongan berhasil dihapus." };
}
