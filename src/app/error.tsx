"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="page-container flex min-h-[80vh] items-center justify-center py-16">
      <section className="surface-card max-w-lg p-8 text-center sm:p-12">
        <p className="eyebrow">Mohon tunggu sebentar</p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight">Halaman belum dapat dimuat.</h1>
        <p className="mt-4 leading-relaxed text-stone-500">Terjadi kendala saat memuat data. Silakan coba kembali.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button onClick={reset} type="button" className="btn-primary"><RefreshCw size={17} aria-hidden="true" />Coba lagi</button>
          <Link href="/" className="btn-secondary">Halaman karier</Link>
        </div>
      </section>
    </main>
  );
}
