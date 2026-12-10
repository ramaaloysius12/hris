import { z } from "zod";
import { isValidISODate } from "@/lib/utils";
import { isSingleJobTitle, SINGLE_POSITION_ERROR } from "@/lib/job-titles";

export const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid.").max(254),
  password: z.string().min(6, "Password minimal 6 karakter.").max(1024),
});

export type LoginInput = z.infer<typeof loginSchema>;

export function parseRequirements(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-•*]\s*/, "").trim())
    .filter(Boolean);
}

export const jobSchema = z.object({
  title: z.string().trim().min(2, "Nama posisi minimal 2 karakter.").max(140)
    .refine(isSingleJobTitle, SINGLE_POSITION_ERROR),
  department: z.string().trim().min(2, "Divisi wajib diisi.").max(100),
  location: z.string().trim().min(2, "Lokasi wajib diisi.").max(120),
  employment_type: z.enum(["full_time", "part_time", "contract", "internship"]),
  summary: z.string().trim()
    .min(10, "Deskripsi pekerjaan minimal 10 karakter.")
    .max(3000, "Deskripsi pekerjaan maksimal 3.000 karakter."),
  requirements_text: z.string().trim()
    .min(3, "Masukkan minimal 1 kualifikasi.")
    .max(10000, "Kualifikasi maksimal 10.000 karakter.")
    .refine((value) => parseRequirements(value).length > 0, "Masukkan minimal 1 kualifikasi.")
    .refine((value) => parseRequirements(value).length <= 50, "Maksimal 50 kualifikasi."),
  deadline: z.string().trim()
    .refine((value) => value === "" || isValidISODate(value), "Tanggal penutupan tidak valid.")
    .optional(),
  is_active: z.boolean(),
});

export type JobInput = z.infer<typeof jobSchema>;

export const jobOpeningSchema = jobSchema.extend({
  id: z.string().uuid("ID lowongan tidak valid.").optional(),
});
export type JobOpeningInput = z.infer<typeof jobOpeningSchema>;
