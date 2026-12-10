import { redirect } from "next/navigation";
import { getCurrentAdmin } from "@/lib/auth/admin";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";

export const dynamic = "force-dynamic";

interface HrdLoginPageProps {
  searchParams: Promise<{
    redirect?: string;
    error?: string;
  }>;
}

export default async function HrdLoginPage({
  searchParams,
}: HrdLoginPageProps) {
  const admin = await getCurrentAdmin();
  if (admin) {
    redirect("/hrd");
  }

  const params = await searchParams;
  const companyName =
    process.env.NEXT_PUBLIC_COMPANY_NAME || "CV Kunikita Persada";

  return (
    <AdminLoginForm
      companyName={companyName}
      redirectTo={params.redirect || "/hrd"}
      unauthorizedError={params.error === "unauthorized"}
    />
  );
}
