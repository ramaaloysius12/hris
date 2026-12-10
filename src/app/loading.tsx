export default function Loading() {
  return (
    <main className="page-container min-h-[70vh] py-16" aria-busy="true" aria-label="Memuat halaman">
      <div className="max-w-2xl animate-pulse space-y-5">
        <div className="h-4 w-32 rounded bg-stone-200" />
        <div className="h-14 w-full rounded-2xl bg-stone-200" />
        <div className="h-14 w-2/3 rounded-2xl bg-stone-200" />
        <div className="h-5 w-4/5 rounded bg-stone-200" />
      </div>
      <p className="mt-8 text-sm text-stone-500" role="status">Sedang menyiapkan halaman…</p>
    </main>
  );
}
