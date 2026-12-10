import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth/admin";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";

export const dynamic = "force-dynamic";

interface AdminLoginPageProps {
  searchParams: Promise<{
    redirect?: string;
    error?: string;
  }>;
}

export default async function AdminLoginPage({
  searchParams,
}: AdminLoginPageProps) {
  const admin = await getCurrentAdmin();
  if (admin) {
    redirect("/admin");
  }

  const params = await searchParams;
  const companyName =
    process.env.NEXT_PUBLIC_COMPANY_NAME || "CV Kunikita Persada";

  return (
    <AdminLoginForm
      companyName={companyName}
      redirectTo={params.redirect || "/admin"}
      unauthorizedError={params.error === "unauthorized"}
    />
  );
}
