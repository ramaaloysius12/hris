import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <main className="page-container flex min-h-[85vh] items-center justify-center py-16">
      <section className="text-center">
        <p className="text-sm font-bold tracking-[0.3em] text-brand-600">404 · HALAMAN TIDAK DITEMUKAN</p>
        <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">Kembali ke peluang baru.</h1>
        <p className="mx-auto mt-5 max-w-md leading-relaxed text-stone-500">Tautan ini mungkin sudah berubah. Kunjungi halaman karier untuk melihat lowongan yang tersedia.</p>
        <Link href="/" className="btn-primary mt-8"><ArrowLeft size={18} aria-hidden="true" />Lihat lowongan</Link>
      </section>
    </main>
  );
}
