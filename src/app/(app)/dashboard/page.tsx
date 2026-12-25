"use client";

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  Clock,
  CreditCard,
  HandCoins,
  Landmark,
  Plus,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  JournalBadgeButton,
  JournalPreviewModal,
  PageHeader,
  StatCard,
  StatusBadge,
} from "@/components/ui/common";
import { cacheLocalSnapshot, readCachedSnapshot } from "@/lib/pwa/offline-queue";
import {
  formatDateId,
  formatQuantity,
  formatRupiah,
  formatRupiahCompact,
  todayIsoDate,
} from "@/lib/utils/format";

interface DashboardPayload {
  range: { startDate: string; endDate: string; preset: string };
  kpis: {
    totalRevenue: number;
    totalExpense: number;
    totalCogs: number;
    operatingExpense: number;
    grossProfit: number;
    netProfit: number;
    cashBalance: number;
    bankBalance: number;
    totalReceivable: number;
    totalPayable: number;
    inventoryValue: number;
    salesCount: number;
    salesOmzet: number;
  };
  chartSeries: Array<{ date: string; pendapatan: number; pengeluaran: number; laba: number }>;
  topProducts: Array<{
    productName: string;
    qtySold: number;
    revenue: number;
    grossProfit: number;
  }>;
  recentTransactions: Array<{
    id: string;
    entryNumber: string;
    entryDate: string;
    journalType: string;
    description: string;
    amount: number;
    status: string;
  }>;
  lowStockItems: Array<{
    id: string;
    name: string;
    kind: string;
    currentStock: number;
    minStock: number;
    unitSymbol: string;
  }>;
  dueAlerts: Array<{
    id: string;
    kind: string;
    invoiceNumber: string;
    partyName: string;
    dueDate: string;
    remainingAmount: number;
    urgency: string;
  }>;
}

export default function DashboardPage() {
  const [preset, setPreset] = useState("month");
  const [customStart, setCustomStart] = useState(todayIsoDate().slice(0, 8) + "01");
  const [customEnd, setCustomEnd] = useState(todayIsoDate());
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewJournal, setPreviewJournal] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams({ preset });
    if (preset === "custom") {
      qs.set("startDate", customStart);
      qs.set("endDate", customEnd);
    }
    try {
      const res = await fetch(`/api/dashboard?${qs.toString()}`);
      const json = await res.json();
      if (res.ok) {
        setData(json);
        await cacheLocalSnapshot("dashboard_latest", json);
      }
    } catch {
      const cached = await readCachedSnapshot<DashboardPayload>("dashboard_latest");
      if (cached) setData(cached);
    } finally {
      setLoading(false);
    }
  }, [preset, customStart, customEnd]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadDashboard();
    });
  }, [loadDashboard]);

  const kpis = data?.kpis;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard Kondisi Usaha"
        subtitle="Ringkasan pendapatan akrual, laba bersih, posisi kas, persediaan, dan kewajiban aktual."
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <select
              aria-label="Filter Periode Dashboard"
              value={preset}
              onChange={(e) => setPreset(e.target.value)}
              className="input-field w-full py-2 text-xs font-medium sm:w-40"
            >
              <option value="today">Hari Ini</option>
              <option value="week">Minggu Ini</option>
              <option value="month">Bulan Ini</option>
              <option value="year">Tahun Ini</option>
              <option value="custom">Rentang Khusus</option>
            </select>

            {preset === "custom" && (
              <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="input-field w-full flex-1 py-1.5 text-xs sm:w-36 sm:flex-none"
                />
                <span className="text-xs text-slate-400">s/d</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="input-field w-full flex-1 py-1.5 text-xs sm:w-36 sm:flex-none"
                />
              </div>
            )}

            <Link href="/penjualan" className="btn-primary w-full py-2 text-xs sm:w-auto">
              <Plus className="h-3.5 w-3.5" />
              <span>Catat Penjualan</span>
            </Link>
          </div>
        }
      />

      {loading && !data ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">
          Memuat ringkasan keuangan aktual...
        </div>
      ) : (
        <>
          {/* Onboarding Banner when brand new account has zero transactions */}
          {data && data.recentTransactions.length === 0 && (
            <div className="card-surface border-sky-200 bg-sky-50/70 p-4 sm:p-5 dark:border-sky-900/60 dark:bg-sky-950/30">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Selamat Datang! Mulai Pencatatan Akuntansi Usaha Anda
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Sesuai prinsip akuntansi akurat, sistem tidak mengisi angka dummy. Ikuti 4 langkah singkat untuk memulai operasional kuliner:
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
                <Link href="/kas-bank" className="btn-secondary justify-start text-xs sm:justify-center">
                  1. Setor Modal Awal Kas/Bank
                </Link>
                <Link href="/master" className="btn-secondary justify-start text-xs sm:justify-center">
                  2. Tambah Bahan Baku &amp; Menu
                </Link>
                <Link href="/pembelian" className="btn-secondary justify-start text-xs sm:justify-center">
                  3. Catat Pembelian Bahan
                </Link>
                <Link href="/resep-produksi" className="btn-secondary justify-start text-xs sm:justify-center">
                  4. Atur Resep &amp; HPP Menu
                </Link>
              </div>
            </div>
          )}

          {/* 8 Core Financial KPI Cards — uniform titles & icons */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Pendapatan Bersih"
              value={formatRupiah(kpis?.totalRevenue)}
              hint={`${kpis?.salesCount ?? 0} nota penjualan selesai`}
              tone="navy"
              icon={<ArrowUpRight className="h-4 w-4 text-emerald-500" />}
            />
            <StatCard
              label="Total HPP & Beban"
              value={formatRupiah(kpis?.totalExpense)}
              hint={`HPP ${formatRupiah(kpis?.totalCogs)} • Beban ${formatRupiah(kpis?.operatingExpense)}`}
              tone="warning"
              icon={<ArrowDownRight className="h-4 w-4 text-amber-500" />}
            />
            <StatCard
              label="Laba Bersih Usaha"
              value={formatRupiah(kpis?.netProfit)}
              hint={`Laba Kotor: ${formatRupiah(kpis?.grossProfit)}`}
              tone={(kpis?.netProfit ?? 0) >= 0 ? "positive" : "negative"}
              icon={<TrendingUp className="h-4 w-4" />}
            />
            <StatCard
              label="Saldo Kas Tunai"
              value={formatRupiah(kpis?.cashBalance)}
              hint="Kas operasional laci saat ini"
              icon={<Wallet className="h-4 w-4" />}
            />

            <StatCard
              label="Saldo Bank & QRIS"
              value={formatRupiah(kpis?.bankBalance)}
              hint="Total saldo non-tunai"
              icon={<Landmark className="h-4 w-4" />}
            />
            <StatCard
              label="Piutang Pelanggan"
              value={formatRupiah(kpis?.totalReceivable)}
              hint="Tagihan penjualan kredit aktif"
              tone={(kpis?.totalReceivable ?? 0) > 0 ? "warning" : "default"}
              icon={<HandCoins className="h-4 w-4" />}
            />
            <StatCard
              label="Utang Pemasok"
              value={formatRupiah(kpis?.totalPayable)}
              hint="Kewajiban pembelian kredit aktif"
              tone={(kpis?.totalPayable ?? 0) > 0 ? "negative" : "default"}
              icon={<CreditCard className="h-4 w-4" />}
            />
            <StatCard
              label="Nilai Persediaan"
              value={formatRupiah(kpis?.inventoryValue)}
              hint="Bahan baku + barang jadi (Rata-rata tertimbang)"
              icon={<Boxes className="h-4 w-4" />}
            />
          </div>

          {/* Interactive Charts: Revenue vs Expense & Net Profit */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="card-surface p-4 sm:p-5">
              <div className="mb-4">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Grafik Pendapatan dan Pengeluaran
                </h2>
                <p className="text-xs text-slate-500">
                  Periode {formatDateId(data?.range.startDate)} s/d {formatDateId(data?.range.endDate)}
                </p>
              </div>
              {data && data.chartSeries.length > 0 ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.chartSeries}
                      margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis
                        width={64}
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v) => formatRupiahCompact(Number(v))}
                      />
                      <Tooltip formatter={(v) => formatRupiah(Number(v))} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="pendapatan" name="Pendapatan" fill="#0f2942" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="pengeluaran" name="HPP & Beban" fill="#d97706" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-56 items-center justify-center text-center text-xs text-slate-400">
                  Belum ada mutasi pendapatan/beban pada rentang tanggal ini.
                </div>
              )}
            </div>

            <div className="card-surface p-4 sm:p-5">
              <div className="mb-4">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Grafik Tren Laba Usaha Harian
                </h2>
                <p className="text-xs text-slate-500">Pergerakan laba bersih akrual per tanggal</p>
              </div>
              {data && data.chartSeries.length > 0 ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={data.chartSeries}
                      margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis
                        width={64}
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v) => formatRupiahCompact(Number(v))}
                      />
                      <Tooltip formatter={(v) => formatRupiah(Number(v))} />
                      <Area
                        type="monotone"
                        dataKey="laba"
                        name="Laba Bersih"
                        stroke="#059669"
                        fill="#10b981"
                        fillOpacity={0.18}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-56 items-center justify-center text-center text-xs text-slate-400">
                  Grafik laba akan muncul otomatis setelah transaksi tercatat.
                </div>
              )}
            </div>
          </div>

          {/* Alerts Row: Low Stock & Due Soon / Overdue Bills */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="card-surface p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                  <h2 className="truncate text-sm font-bold">Peringatan Stok Minimum</h2>
                </div>
                <Link
                  href="/persediaan"
                  className="shrink-0 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                >
                  Kelola Stok
                </Link>
              </div>
              {data && data.lowStockItems.length > 0 ? (
                <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                  {data.lowStockItems.map((item) => (
                    <div
                      key={`${item.kind}-${item.id}`}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-slate-500">{item.kind}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <StatusBadge variant={item.currentStock <= 0 ? "danger" : "warning"}>
                          Sisa {formatQuantity(item.currentStock)} {item.unitSymbol}
                        </StatusBadge>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Min: {formatQuantity(item.minStock)} {item.unitSymbol}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-xs text-slate-500">
                  Seluruh stok bahan baku &amp; barang jadi berada di atas batas minimum.
                </p>
              )}
            </div>

            <div className="card-surface p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Clock className="h-4 w-4 shrink-0 text-rose-500" />
                  <h2 className="text-sm font-bold leading-snug">Tagihan Jatuh Tempo &amp; Terlambat</h2>
                </div>
                <Link
                  href="/utang-piutang"
                  className="shrink-0 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                >
                  Utang &amp; Piutang
                </Link>
              </div>
              {data && data.dueAlerts.length > 0 ? (
                <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                  {data.dueAlerts.map((d) => (
                    <div
                      key={`${d.kind}-${d.id}`}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          [{d.kind === "PIUTANG" ? "Piutang" : "Utang"}] {d.partyName} — {d.invoiceNumber}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Jatuh Tempo: {formatDateId(d.dueDate)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-bold tabular-nums">{formatRupiah(d.remainingAmount)}</p>
                        <div className="mt-0.5">
                          <StatusBadge variant={d.urgency === "TERLAMBAT" ? "danger" : "warning"}>
                            {d.urgency === "TERLAMBAT" ? "Terlambat" : "Segera Jatuh Tempo"}
                          </StatusBadge>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-xs text-slate-500">
                  Tidak ada utang atau piutang yang mendekati jatuh tempo dalam 7 hari ke depan.
                </p>
              )}
            </div>
          </div>

          {/* Bottom Row: Top Selling Products & Recent Journal Transactions */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
            <div className="card-surface p-4 sm:p-5 lg:col-span-2">
              <div className="mb-3 flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 shrink-0 text-sky-600" />
                <h2 className="text-sm font-bold">Produk / Menu Terlaris</h2>
              </div>
              {data && data.topProducts.length > 0 ? (
                <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                  {data.topProducts.map((p, idx) => (
                    <div
                      key={p.productName}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {idx + 1}. {p.productName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Terjual {formatQuantity(p.qtySold)} • Laba Kotor {formatRupiah(p.grossProfit)}
                        </p>
                      </div>
                      <span className="shrink-0 font-bold tabular-nums">
                        {formatRupiah(p.revenue)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-8 text-center text-xs text-slate-500">
                  Belum ada penjualan pada periode ini.
                </p>
              )}
            </div>

            <div className="card-surface p-4 sm:p-5 lg:col-span-3">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold">Transaksi &amp; Jurnal Terbaru</h2>
                <Link
                  href="/akuntansi"
                  className="shrink-0 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                >
                  Semua Jurnal
                </Link>
              </div>
              {data && data.recentTransactions.length > 0 ? (
                <div className="table-wrapper">
                  <table className="data-table min-w-[520px]">
                    <thead>
                      <tr>
                        <th>Tanggal</th>
                        <th>Jurnal</th>
                        <th>Keterangan</th>
                        <th className="text-right">Nilai</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentTransactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="whitespace-nowrap">{formatDateId(tx.entryDate)}</td>
                          <td>
                            <JournalBadgeButton
                              journalNumber={tx.entryNumber}
                              onClick={setPreviewJournal}
                            />
                          </td>
                          <td className="max-w-[220px] truncate text-slate-700 dark:text-slate-300">
                            {tx.description}
                          </td>
                          <td className="text-right font-semibold whitespace-nowrap tabular-nums">
                            {formatRupiah(tx.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="py-8 text-center text-xs text-slate-500">
                  Belum ada catatan jurnal akuntansi.
                </p>
              )}
            </div>
          </div>
        </>
      )}

      <JournalPreviewModal
        journalNumber={previewJournal}
        open={Boolean(previewJournal)}
        onClose={() => setPreviewJournal(null)}
      />
    </div>
  );
}
