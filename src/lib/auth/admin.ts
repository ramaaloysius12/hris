import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AdminProfile } from "@/types/database";

export async function getCurrentAdmin(): Promise<AdminProfile | null> {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return null;

    const { data: profile, error: profileError } = await supabase
      .from("admin_profiles")
      .select("*")
      .eq("id", user.id)
      .eq("is_active", true)
      .maybeSingle<AdminProfile>();

    if (profileError || !profile || !profile.is_active) return null;
    if (profile.role !== "hr_admin" && profile.role !== "super_admin") return null;
    return profile;
  } catch {
    // A missing connection or unavailable auth service must not expose a dashboard.
    return null;
  }
}

export async function requireHrAdmin(): Promise<AdminProfile> {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");
  return admin;
}
