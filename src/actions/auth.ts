"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loginSchema } from "@/lib/validations/recruitment";
import type { ActionResult } from "@/types/database";

export async function loginAdminAction(input: {
  email: string;
  password: string;
}): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Periksa kembali email dan password Anda.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const supabase = await createClient();
    const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
      email: parsed.data.email.toLowerCase(),
      password: parsed.data.password,
    });
    if (signInError || !authData.user) {
      return { success: false, message: "Login gagal. Periksa email dan password Anda, lalu coba lagi." };
    }

    const { data: profile, error: profileError } = await supabase
      .from("admin_profiles")
      .select("id, role, is_active")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (profileError || !profile?.is_active || !["hr_admin", "super_admin"].includes(profile.role)) {
      await supabase.auth.signOut();
      return { success: false, message: "Akun ini tidak memiliki akses Admin HR aktif." };
    }

    revalidatePath("/admin", "layout");
    revalidatePath("/hrd", "layout");
    return { success: true, message: "Login berhasil." };
  } catch {
    return { success: false, message: "Layanan login belum dapat dihubungi. Silakan coba lagi." };
  }
}

export async function logoutAdminAction(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error("Gagal keluar dari akun. Silakan coba lagi.");
  revalidatePath("/admin", "layout");
  revalidatePath("/hrd", "layout");
  redirect("/admin/login");
}
