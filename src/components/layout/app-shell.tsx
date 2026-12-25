"use client";

import {
  ArrowLeftRight,
  BarChart3,
  BookOpenCheck,
  Boxes,
  ChefHat,
  Cloud,
  Database,
  FileSpreadsheet,
  HandCoins,
  Info,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Sun,
  UserCircle,
  Wallet,
  WifiOff,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import React, { useState } from "react";
import { DeveloperFooter } from "@/components/layout/developer-footer";
import { useAppUi } from "@/components/providers";
import { APP_IDENTITY } from "@/lib/constants/developer";
import type { RuntimeBackendInfo } from "@/lib/env";
import type { AuthUser } from "@/lib/types/domain";
import { cn } from "@/lib/utils/format";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Ringkasan" },
  { href: "/penjualan", label: "Penjualan & Kasir", icon: ShoppingCart, group: "Operasional" },
  { href: "/pembelian", label: "Pembelian Bahan", icon: ShoppingBag, group: "Operasional" },
  { href: "/pengeluaran", label: "Biaya & Pengeluaran", icon: Receipt, group: "Operasional" },
  { href: "/persediaan", label: "Persediaan & Stok", icon: Boxes, group: "Inventaris & Dapur" },
  { href: "/resep-produksi", label: "Resep & Produksi", icon: ChefHat, group: "Inventaris & Dapur" },
  { href: "/kas-bank", label: "Kas & Bank", icon: Wallet, group: "Keuangan & Buku Besar" },
  { href: "/utang-piutang", label: "Utang & Piutang", icon: HandCoins, group: "Keuangan & Buku Besar" },
  { href: "/akuntansi", label: "Akuntansi & Jurnal", icon: BookOpenCheck, group: "Keuangan & Buku Besar" },
  { href: "/laporan", label: "Laporan Keuangan (12)", icon: FileSpreadsheet, group: "Laporan & Analisis" },
  { href: "/analisis", label: "Analisis Bisnis & BEP", icon: BarChart3, group: "Laporan & Analisis" },
  { href: "/master", label: "Master Data & CoA", icon: Database, group: "Pengaturan Sistem" },
  { href: "/pengaturan", label: "Pengaturan & Backup", icon: Settings, group: "Pengaturan Sistem" },
  { href: "/profil", label: "Profil Pemilik", icon: UserCircle, group: "Pengaturan Sistem" },
  { href: "/tentang", label: "Tentang Aplikasi", icon: Info, group: "Pengaturan Sistem" },
];

export function AppShell({
  user,
  backend,
  children,
}: {
  user: AuthUser;
  backend: RuntimeBackendInfo;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme, isOnline, outboxCount, syncOfflineQueueNow, notify } = useAppUi();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const groups = Array.from(new Set(NAV_ITEMS.map((i) => i.group)));

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    notify({ kind: "info", title: "Anda telah keluar dari sesi aplikasi." });
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Desktop Navy Sidebar (PC 1024px+): sticky full-viewport height so user profile & logout stay always reachable */}
      <aside className="no-print hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col border-r border-slate-800 bg-[#0f2942] text-slate-100">
        <div className="flex shrink-0 items-center gap-3 border-b border-slate-700/60 px-5 py-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-400/30">
            <ArrowLeftRight className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold tracking-tight text-white">
              {APP_IDENTITY.name}
            </p>
            <p className="truncate text-[11px] text-slate-300">{user.businessName}</p>
          </div>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-3.5">
          {groups.map((group) => (
            <div key={group}>
              <p className="mb-1 px-2.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                {group}
              </p>
              <div className="space-y-0.5">
                {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                        active
                          ? "bg-white/14 font-semibold text-white shadow-xs"
                          : "text-slate-300 hover:bg-white/8 hover:text-white",
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          active ? "text-emerald-400" : "text-slate-400",
                        )}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-slate-700/60 p-3 text-xs">
          <div className="mb-2 rounded-lg bg-slate-900/55 px-2.5 py-2">
            <p className="truncate font-semibold text-white">{user.fullName}</p>
            <p className="truncate text-[11px] text-slate-400">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-rose-600 hover:bg-rose-600 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            <span>Keluar Sesi</span>
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-3.5 py-2.5 backdrop-blur-xs sm:px-5 lg:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="shrink-0 rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                aria-label="Buka menu navigasi"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                  {user.businessName}
                </p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span
                    title={backend.description}
                    className={cn(
                      "inline-flex max-w-full items-center gap-1 rounded px-1.5 py-0.5 font-medium",
                      backend.supabaseConfigured
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
                    )}
                  >
                    <Cloud className="h-3 w-3 shrink-0" />
                    <span className="truncate">{backend.label}</span>
                  </span>

                  {!isOnline && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 font-semibold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                      <WifiOff className="h-3 w-3" />
                      <span>Offline</span>
                    </span>
                  )}

                  {outboxCount > 0 && (
                    <button
                      type="button"
                      onClick={syncOfflineQueueNow}
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 font-semibold text-sky-700 hover:bg-sky-100 dark:bg-sky-950 dark:text-sky-300"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Sinkronkan ({outboxCount})</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/penjualan"
                className="hidden items-center gap-1.5 rounded-lg bg-[#0f2942] px-3 py-2 text-xs font-semibold whitespace-nowrap text-white hover:bg-[#183b5e] sm:inline-flex dark:bg-sky-600 dark:hover:bg-sky-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Penjualan</span>
              </Link>

              <button
                type="button"
                onClick={toggleTheme}
                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Ganti tema terang atau gelap"
                title={theme === "dark" ? "Aktifkan Mode Terang" : "Aktifkan Mode Gelap"}
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <Link
                href="/profil"
                className="hidden items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-100 xl:inline-flex dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <UserCircle className="h-4 w-4 shrink-0" />
                <span className="max-w-[140px] truncate">{user.fullName}</span>
              </Link>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 py-5 sm:px-5 lg:px-6 lg:py-6">
          {children}
        </main>

        <DeveloperFooter withMobileNavOffset />
      </div>

      {/* Mobile Bottom Navigation (HP < 768px) */}
      <nav
        aria-label="Navigasi Utama Mobile"
        className="no-print fixed right-0 bottom-0 left-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white/95 px-1 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-[0_-2px_10px_rgba(15,23,42,0.06)] backdrop-blur-xs md:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        {[
          { href: "/dashboard", label: "Beranda", icon: LayoutDashboard },
          { href: "/penjualan", label: "Penjualan", icon: ShoppingCart },
          { href: "/persediaan", label: "Stok", icon: Boxes },
          { href: "/laporan", label: "Laporan", icon: FileSpreadsheet },
        ].map((m) => {
          const Icon = m.icon;
          const active = pathname === m.href || pathname.startsWith(`${m.href}/`);
          return (
            <Link
              key={m.href}
              href={m.href}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[11px] font-medium transition-colors",
                active
                  ? "font-semibold text-[#0f2942] dark:text-sky-400"
                  : "text-slate-500 dark:text-slate-400",
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate">{m.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400"
        >
          <Menu className="h-5 w-5" />
          <span>Menu</span>
        </button>
      </nav>

      {/* Mobile & Tablet Full Navigation Drawer (< 1024px) */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-[#0f2942] text-slate-100 shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-700 px-4 py-3.5">
              <div className="min-w-0 pr-2">
                <span className="block truncate text-sm font-bold text-white">
                  {APP_IDENTITY.name}
                </span>
                <span className="block truncate text-[11px] text-slate-300">
                  {user.businessName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="shrink-0 rounded p-1 text-slate-300 hover:bg-white/10"
                aria-label="Tutup menu navigasi"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-3">
              {groups.map((group) => (
                <div key={group}>
                  <p className="mb-1 px-2 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                    {group}
                  </p>
                  <div className="space-y-0.5">
                    {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                      const Icon = item.icon;
                      const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setMobileMenuOpen(false)}
                          className={cn(
                            "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium",
                            active ? "bg-white/15 font-semibold text-white" : "text-slate-300 hover:bg-white/8",
                          )}
                        >
                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0",
                              active ? "text-emerald-400" : "text-slate-400",
                            )}
                          />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="shrink-0 border-t border-slate-700 p-3 text-xs">
              <div className="mb-2 rounded-lg bg-slate-900/55 px-2.5 py-2">
                <p className="truncate font-semibold text-white">{user.fullName}</p>
                <p className="truncate text-[11px] text-slate-400">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <LogOut className="h-4 w-4" />
                <span>Keluar Sesi</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
