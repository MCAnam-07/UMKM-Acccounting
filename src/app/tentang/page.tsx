import { ArrowLeft, BookOpenCheck, CheckCircle2, Code2, GitBranch, Layers, Mail, Shield } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { DeveloperFooter } from "@/components/layout/developer-footer";
import { getSessionUser } from "@/lib/auth/session";
import { APP_IDENTITY, DEVELOPER_IDENTITY } from "@/lib/constants/developer";
import { getRuntimeBackendInfo } from "@/lib/env";

export default async function TentangAplikasiPage() {
  const user = await getSessionUser();
  const backend = getRuntimeBackendInfo();

  const content = (
    <div className="space-y-6">
      <div className="card-surface p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center rounded-md bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800 dark:bg-sky-950 dark:text-sky-300">
              {APP_IDENTITY.category}
            </span>
            <h1 className="mt-3 text-2xl font-bold text-slate-900 dark:text-slate-50">
              {APP_IDENTITY.name}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
              {APP_IDENTITY.tagline}. Dirancang khusus untuk membantu pemilik UMKM mencatat transaksi operasional, menghitung HPP resep secara presisi, memantau persediaan, serta menyusun 12 laporan keuangan berpasangan secara otomatis.
            </p>
          </div>

          {!user && (
            <Link href="/login" className="btn-primary">
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali ke Halaman Login</span>
            </Link>
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <BookOpenCheck className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm">Double-Entry & Akrual</h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Setiap penjualan, pembelian, penyesuaian stok, produksi, dan biaya menghasilkan jurnal berpasangan otomatis dengan jaminan Total Debit = Total Kredit menggunakan aritmetika presisi Decimal.js.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <Layers className="h-4 w-4 text-sky-600" />
              <h2 className="text-sm">Alur Persediaan Anti-Ganda</h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Mendukung menu kuliner siap saji (<strong>Resep Langsung</strong>: memotong bahan baku saat penjualan) dan produk kemasan (<strong>Stok Barang Jadi</strong>: memotong bahan saat produksi batch, lalu memotong barang jadi saat penjualan) sehingga bahan baku tidak pernah terpotong dua kali.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <Shield className="h-4 w-4 text-amber-600" />
              <h2 className="text-sm">Jejak Audit & Mode Sistem</h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Status aktif saat ini: <strong>{backend.label}</strong>. {backend.description} Jurnal terposting bersifat permanen dan hanya dikoreksi melalui mekanisme Jurnal Pembalik (Reversal).
            </p>
          </div>
        </div>
      </div>

      {/* Developer Identity Card (Required by Section 3 of Master Prompt) */}
      <div className="card-surface p-6 sm:p-8">
        <div className="flex items-center gap-2.5">
          <Code2 className="h-5 w-5 shrink-0 text-[#0f2942] dark:text-sky-400" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
            Identitas Pengembang
          </h2>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-800/40">
          <p className="text-base font-bold text-slate-900 dark:text-white">
            {DEVELOPER_IDENTITY.attributionText}
          </p>

          <div className="mt-3 space-y-2 text-sm text-slate-700 dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <GitBranch className="h-4 w-4 shrink-0 text-slate-500" />
              <span>GitHub:</span>
              <a
                href={DEVELOPER_IDENTITY.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all font-semibold text-sky-700 hover:underline dark:text-sky-400"
              >
                {DEVELOPER_IDENTITY.githubUsername} ({DEVELOPER_IDENTITY.githubUrl})
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Mail className="h-4 w-4 shrink-0 text-slate-500" />
              <span>Email:</span>
              <a
                href={DEVELOPER_IDENTITY.mailtoUrl}
                className="break-all font-semibold text-sky-700 hover:underline dark:text-sky-400"
              >
                {DEVELOPER_IDENTITY.email}
              </a>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-1.5 text-xs text-slate-500 sm:flex-row sm:flex-wrap sm:gap-x-4 sm:gap-y-2 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>31 Tabel Relasional Terintegrasi</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>Penilaian Rata-Rata Tertimbang Bergerak</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>12 Laporan Keuangan Aktual (PDF, XLSX, CSV, JSON)</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  if (user) {
    return (
      <AppShell user={user} backend={backend}>
        {content}
      </AppShell>
    );
  }

  return (
    <div className="flex min-h-screen flex-col justify-between bg-slate-100 dark:bg-slate-950">
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">{content}</main>
      <DeveloperFooter compact />
    </div>
  );
}
