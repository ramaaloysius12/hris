"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowLeft, ArrowRight, BriefcaseBusiness, Check, Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck, Users } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { loginAdminAction } from "@/actions/auth";
import { loginSchema, type LoginInput } from "@/lib/validations/recruitment";

interface AdminLoginFormProps {
  companyName: string;
  redirectTo: string;
  unauthorizedError?: boolean;
}

export function AdminLoginForm({ companyName, redirectTo, unauthorizedError = false }: AdminLoginFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors } } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  function onSubmit(values: LoginInput) {
    if (isPending) return;
    setSubmitError(null);
    startTransition(async () => {
      try {
        const result = await loginAdminAction(values);
        if (!result.success) { setSubmitError(result.message); return; }
        // Only known dashboard routes may be used as the post-login destination.
        router.replace(redirectTo === "/hrd" ? "/hrd" : "/admin");
        router.refresh();
      } catch {
        setSubmitError("Belum dapat masuk. Periksa koneksi Anda dan coba lagi.");
      }
    });
  }

  const visibleError = submitError || (unauthorizedError
    ? "Akun Anda belum memiliki akses HRD aktif. Hubungi administrator perusahaan."
    : null);

  return (
    <main className="min-h-screen bg-[#f8f6f1] p-4 sm:p-6 lg:p-8">
      <div className="mx-auto grid min-h-[calc(100svh-2rem)] max-w-[1440px] overflow-hidden rounded-[28px] border border-neutral-200/80 bg-white sm:min-h-[calc(100svh-3rem)] lg:min-h-[calc(100svh-4rem)] lg:grid-cols-[1.05fr_1fr]">
        <section className="relative flex flex-col overflow-hidden bg-[#20251f] p-6 text-white sm:p-10 lg:p-14">
          <div className="relative z-10 flex items-center justify-between gap-4">
            <Link href="/" aria-label={`Kembali ke portal ${companyName}`} className="inline-flex items-center gap-3 rounded-lg">
              <BrandLogo companyName={companyName} />
              <span className="max-w-[180px] text-sm font-semibold leading-snug text-white/90">{companyName}</span>
            </Link>
            <span className="rounded-full border border-white/20 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/70">Ruang HR</span>
          </div>
          <div className="relative z-10 my-auto max-w-lg py-5 sm:py-10 lg:py-16">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#f3c64d]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#f3c64d]" />Tim yang baik, langkah yang berarti
            </p>
            <h2 className="mt-5 text-3xl font-semibold leading-[1.15] tracking-[-0.045em] sm:text-4xl sm:leading-[1.15] lg:text-[3.25rem] lg:leading-[1.15]">
              Tempat talenta<br className="hidden sm:block" /> bertemu kesempatan.
            </h2>
            <p className="mt-5 hidden max-w-sm text-sm leading-7 text-white/65 sm:block sm:text-base">Kelola lowongan, rapikan proses rekrutmen, dan temukan orang yang tepat untuk tumbuh bersama.</p>
            <div aria-hidden="true" className="mt-10 hidden max-w-sm rotate-[-2deg] rounded-2xl border border-white/15 bg-white/[0.06] p-5 shadow-[0_24px_70px_-30px_rgba(0,0,0,0.8)] lg:block">
              <div className="mb-5 flex items-center justify-between"><span className="text-xs font-semibold text-white/80">Ruang kerja rekrutmen</span><span className="flex gap-1"><span className="h-1.5 w-1.5 rounded-full bg-white/30" /><span className="h-1.5 w-1.5 rounded-full bg-white/20" /><span className="h-1.5 w-1.5 rounded-full bg-white/10" /></span></div>
              <div className="space-y-2.5">
                {[{ icon: BriefcaseBusiness, label: "Lowongan terkelola" }, { icon: Users, label: "Data pelamar tertata" }, { icon: ShieldCheck, label: "Akses khusus tim HRD" }].map(({ icon: Icon, label }) => (
                  <div key={label} className="flex items-center gap-3 rounded-xl bg-white/[0.06] px-3.5 py-3"><Icon className="h-4 w-4 text-[#f3c64d]" /><span className="flex-1 text-xs text-white/75">{label}</span><Check className="h-3.5 w-3.5 text-white/40" /></div>
                ))}
              </div>
            </div>
          </div>
          <p className="relative z-10 hidden text-xs text-white/45 lg:block">Portal internal · {companyName}</p>
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -right-40 h-[400px] w-[400px] rounded-full border border-white/[0.07]" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -right-28 h-[300px] w-[300px] rounded-full border border-white/[0.07]" />
        </section>
        <section className="flex flex-col px-6 py-7 sm:px-10 sm:py-9 lg:px-14">
          <Link href="/" className="inline-flex w-fit items-center gap-2 rounded-md text-xs font-medium text-neutral-500 transition hover:text-brand-600"><ArrowLeft className="h-3.5 w-3.5" /> Kembali ke portal karier</Link>
          <div className="mx-auto w-full max-w-sm py-8 sm:py-12 lg:my-auto lg:py-16">
            <div className="mb-6 hidden h-12 w-12 items-center justify-center rounded-2xl border border-brand-100 bg-brand-50 text-brand-600 sm:flex"><LockKeyhole className="h-5 w-5" /></div>
            <p className="eyebrow text-neutral-500">Selamat datang kembali</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-[#20251f] sm:text-4xl">Masuk ke Ruang HR.</h1>
            <p className="mt-3 text-sm leading-6 text-neutral-500">Gunakan akun HRD Anda untuk melanjutkan.</p>
            {visibleError && <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm leading-6 text-red-800"><AlertCircle className="mt-1 h-4 w-4 shrink-0" /><span>{visibleError}</span></div>}
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-5" aria-busy={isPending}>
              <div>
                <label htmlFor="admin-email" className="mb-2 block text-sm font-semibold text-neutral-800">Email</label>
                <input id="admin-email" type="email" autoComplete="username" placeholder="Email akun HRD Anda" {...register("email")} disabled={isPending} aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "admin-email-error" : undefined} className="app-input" />
                {errors.email && <p id="admin-email-error" className="mt-2 text-xs text-red-700">{errors.email.message}</p>}
              </div>
              <div>
                <label htmlFor="admin-password" className="mb-2 block text-sm font-semibold text-neutral-800">Kata sandi</label>
                <div className="relative">
                  <input id="admin-password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Masukkan kata sandi" {...register("password")} disabled={isPending} aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "admin-password-error" : undefined} className="app-input pr-12" />
                  <button type="button" aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"} aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)} className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 hover:text-neutral-700">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                </div>
                {errors.password && <p id="admin-password-error" className="mt-2 text-xs text-red-700">{errors.password.message}</p>}
              </div>
              <button type="submit" disabled={isPending} className="btn-primary w-full !py-3.5">{isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{isPending ? "Memverifikasi akun..." : "Masuk ke dashboard"}{!isPending && <ArrowRight className="ml-auto h-4 w-4" />}</button>
            </form>
            <p className="mt-7 border-t border-neutral-100 pt-6 text-center text-xs leading-6 text-neutral-500">Butuh akses? Hubungi administrator perusahaan.</p>
          </div>
          <p className="text-center text-[11px] text-neutral-400">Akses khusus untuk tim HRD {companyName}.</p>
        </section>
      </div>
    </main>
  );
}
