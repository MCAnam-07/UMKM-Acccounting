import { ArrowLeftRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { DeveloperFooter } from "@/components/layout/developer-footer";
import { APP_IDENTITY } from "@/lib/constants/developer";
import { getRuntimeBackendInfo } from "@/lib/env";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const backend = getRuntimeBackendInfo();

  return (
    <div className="flex min-h-screen flex-col justify-between bg-slate-100 dark:bg-slate-950">
      <header className="border-b border-slate-200 bg-white px-3.5 py-3 sm:px-4 sm:py-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <Link href="/login" className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0f2942] text-emerald-400">
              <ArrowLeftRight className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="block truncate text-sm font-bold text-slate-900 dark:text-white">
                {APP_IDENTITY.name}
              </span>
              <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                Akuntansi & Keuangan UMKM
              </span>
            </div>
          </Link>

          <div className="flex shrink-0 items-center gap-2 text-xs">
            <span className="hidden items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 md:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{backend.label}</span>
            </span>
            <Link href="/tentang" className="btn-secondary px-3 py-1.5 text-xs">
              Tentang
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-3.5 py-8 sm:px-4 sm:py-10">
        {children}
      </main>

      <DeveloperFooter />
    </div>
  );
}
