"use client";

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  Clock,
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
import { formatDateId, formatQuantity, formatRupiah, todayIsoDate } from "@/lib/utils/format";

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
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter Periode Dashboard"
              value={preset}
              onChange={(e) => setPreset(e.target.value)}
              className="input-field w-auto py-1.5 text-xs font-medium"
            >
              <option value="today">Hari Ini</option>
              <option value="week">Minggu Ini</option>
              <option value="month">Bulan Ini</option>
              <option value="year">Tahun Ini</option>
              <option value="custom">Rentang Khusus</option>
            </select>

            {preset === "custom" && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="input-field w-auto py-1 text-xs"
                />
                <span className="text-xs text-slate-400">s/d</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="input-field w-auto py-1 text-xs"
                />
              </div>
            )}

            <Link href="/penjualan" className="btn-primary py-1.5 text-xs">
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
            <div className="card-surface border-sky-200 bg-sky-50/70 p-5 dark:border-sky-900/60 dark:bg-sky-950/30">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Selamat Datang! Mulai Pencatatan Akuntansi Usaha Anda
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Sesuai prinsip akuntansi akurat, sistem tidak mengisi angka dummy. Ikuti 4 langkah singkat untuk memulai operasional kuliner:
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/kas-bank" className="btn-secondary text-xs">
                  1. Setor Modal Awal Kas/Bank
                </Link>
                <Link href="/master" className="btn-secondary text-xs">
                  2. Tambah Bahan Baku & Menu
                </Link>
                <Link href="/pembelian" className="btn-secondary text-xs">
                  3. Catat Pembelian Bahan
                </Link>
                <Link href="/resep-produksi" className="btn-secondary text-xs">
                  4. Atur Resep & HPP Menu
                </Link>
              </div>
            </div>
          )}

          {/* 8 Core Financial KPI Cards */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Pendapatan Bersih"
              value={formatRupiah(kpis?.totalRevenue)}
              hint={`${kpis?.salesCount ?? 0} nota penjualan selesai`}
              tone="navy"
              icon={<ArrowUpRight className="h-4 w-4 text-emerald-500" />}
            />
            <StatCard
              label="Total Pengeluaran (HPP + Beban)"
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
              label="Saldo Rekening Bank & QRIS"
              value={formatRupiah(kpis?.bankBalance)}
              hint="Total saldo non-tunai"
              icon={<Landmark className="h-4 w-4" />}
            />
            <StatCard
              label="Total Piutang Pelanggan"
              value={formatRupiah(kpis?.totalReceivable)}
              hint="Tagihan penjualan kredit aktif"
              tone={(kpis?.totalReceivable ?? 0) > 0 ? "warning" : "default"}
            />
            <StatCard
              label="Total Utang Pemasok"
              value={formatRupiah(kpis?.totalPayable)}
              hint="Kewajiban pembelian kredit aktif"
              tone={(kpis?.totalPayable ?? 0) > 0 ? "negative" : "default"}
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
            <div className="card-surface p-5">
              <div className="mb-4">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Grafik Pendapatan dan Pengeluaran
                </h2>
                <p className="text-xs text-slate-500">
                  Periode {data?.range.startDate} s/d {data?.range.endDate}
                </p>
              </div>
              {data && data.chartSeries.length > 0 ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v) => formatRupiah(Number(v))} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="pendapatan" name="Pendapatan" fill="#0f2942" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="pengeluaran" name="HPP & Beban" fill="#d97706" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-64 items-center justify-center text-xs text-slate-400">
                  Belum ada mutasi pendapatan/beban pada rentang tanggal ini.
                </div>
              )}
            </div>

            <div className="card-surface p-5">
              <div className="mb-4">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Grafik Tren Laba Usaha Harian
                </h2>
                <p className="text-xs text-slate-500">Pergerakan laba bersih akrual per tanggal</p>
              </div>
              {data && data.chartSeries.length > 0 ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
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
                <div className="flex h-64 items-center justify-center text-xs text-slate-400">
                  Grafik laba akan muncul otomatis setelah transaksi tercatat.
                </div>
              )}
            </div>
          </div>

          {/* Alerts Row: Low Stock & Due Soon / Overdue Bills */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="card-surface p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  <h2 className="text-sm font-bold">Peringatan Stok Minimum</h2>
                </div>
                <Link href="/persediaan" className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400">
                  Kelola Stok
                </Link>
              </div>
              {data && data.lowStockItems.length > 0 ? (
                <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                  {data.lowStockItems.map((item) => (
                    <div key={`${item.kind}-${item.id}`} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{item.name}</p>
                        <p className="text-[11px] text-slate-500">{item.kind}</p>
                      </div>
                      <div className="text-right">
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
                  Seluruh stok bahan baku & barang jadi berada di atas batas minimum.
                </p>
              )}
            </div>

            <div className="card-surface p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-rose-500" />
                  <h2 className="text-sm font-bold">Tagihan Jatuh Tempo & Terlambat</h2>
                </div>
                <Link href="/utang-piutang" className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400">
                  Utang & Piutang
                </Link>
              </div>
              {data && data.dueAlerts.length > 0 ? (
                <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                  {data.dueAlerts.map((d) => (
                    <div key={`${d.kind}-${d.id}`} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          [{d.kind}] {d.partyName} — {d.invoiceNumber}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Jatuh Tempo: {formatDateId(d.dueDate)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold tabular-nums">{formatRupiah(d.remainingAmount)}</p>
                        <StatusBadge variant={d.urgency === "TERLAMBAT" ? "danger" : "warning"}>
                          {d.urgency === "TERLAMBAT" ? "Terlambat" : "Segera Jatuh Tempo"}
                        </StatusBadge>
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
            <div className="card-surface p-5 lg:col-span-2">
              <div className="mb-3 flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-sky-600" />
                <h2 className="text-sm font-bold">Produk / Menu Terlaris</h2>
              </div>
              {data && data.topProducts.length > 0 ? (
                <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                  {data.topProducts.map((p, idx) => (
                    <div key={p.productName} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {idx + 1}. {p.productName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Terjual {formatQuantity(p.qtySold)} • Laba Kotor {formatRupiah(p.grossProfit)}
                        </p>
                      </div>
                      <span className="font-bold tabular-nums">{formatRupiah(p.revenue)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-8 text-center text-xs text-slate-500">
                  Belum ada penjualan pada periode ini.
                </p>
              )}
            </div>

            <div className="card-surface p-5 lg:col-span-3">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-bold">Transaksi & Jurnal Terbaru</h2>
                <Link href="/akuntansi" className="text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400">
                  Semua Jurnal
                </Link>
              </div>
              {data && data.recentTransactions.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="pb-2">Tanggal</th>
                        <th className="pb-2">Jurnal</th>
                        <th className="pb-2">Keterangan</th>
                        <th className="pb-2 text-right">Nilai</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {data.recentTransactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-2.5 whitespace-nowrap">{formatDateId(tx.entryDate)}</td>
                          <td className="py-2.5">
                            <JournalBadgeButton
                              journalNumber={tx.entryNumber}
                              onClick={setPreviewJournal}
                            />
                          </td>
                          <td className="max-w-xs truncate py-2.5 text-slate-700 dark:text-slate-300">
                            {tx.description}
                          </td>
                          <td className="py-2.5 text-right font-semibold tabular-nums">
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
