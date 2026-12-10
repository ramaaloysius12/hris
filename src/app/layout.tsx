import type { Metadata } from "next";
import { Toaster } from "sonner";
import "./globals.css";

const companyName = process.env.NEXT_PUBLIC_COMPANY_NAME || "CV Kunikita Persada";

export const metadata: Metadata = {
  title: `Karir & Rekrutmen | ${companyName}`,
  description: `Portal resmi lowongan kerja dan rekrutmen karyawan ${companyName}.`,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen font-sans">
        {children}
        <Toaster richColors position="top-right" closeButton />
      </body>
    </html>
  );
}
