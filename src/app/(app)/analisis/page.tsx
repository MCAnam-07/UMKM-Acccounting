"use client";

import { Award, Scale, TrendingUp } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PageHeader, StatCard } from "@/components/ui/common";
import {
  formatPercent,
  formatQuantity,
  formatRupiah,
  formatRupiahCompact,
  todayIsoDate,
} from "@/lib/utils/format";

export default function AnalisisBisnisPage() {
  const [startDate, setStartDate] = useState(`${todayIsoDate().slice(0, 8)}01`);
  const [endDate, setEndDate] = useState(todayIsoDate());
  const [data, setData] = useState<{
    period: { startDate: string; endDate: string };
    metrics: {
      totalRevenue: number;
      previousRevenue: number;
      salesGrowthPercent: number | null;
      grossMarginPercent: number | null;
      netMarginPercent: number | null;
      operatingExpense: number;
      opexRatioPercent: number | null;
      inventoryTurnover: number | null;
      currentInventoryValue: number;
      bepRupiah: number | null;
      bepStatusNote: string;
    };
    mostProfitableProducts: Array<{
      productId: string;
      productName: string;
      totalQty: number;
      netRevenue: number;
      grossProfit: number;
      marginPercent: number;
    }>;
    highestVolumeProducts: Array<{
      productId: string;
      productName: string;
      totalQty: number;
      netRevenue: number;
    }>;
    monthlyTrends: Array<{
      month: string;
      pendapatan: number;
      pengeluaran: number;
      labaBersih: number;
    }>;
  } | null>(null);

  const loadAnalytics = useCallback(async () => {
    const qs = new URLSearchParams({ startDate, endDate });
    const res = await fetch(`/api/analytics?${qs.toString()}`);
    if (res.ok) {
      setData(await res.json());
    }
  }, [startDate, endDate]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadAnalytics();
    });
  }, [loadAnalytics]);

  const m = data?.metrics;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analisis Bisnis & Evaluasi Kinerja Usaha"
        subtitle="Indikator keputusan bisnis berdasarkan data transaksi aktual (tanpa mengarang kesimpulan apabila data belum mencukupi)."
        actions={
          <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 sm:flex sm:w-auto">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="input-field py-1.5 text-xs sm:w-40"
            />
            <span className="text-center text-xs text-slate-400">s/d</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="input-field py-1.5 text-xs sm:w-40"
            />
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard
          label="Pertumbuhan Penjualan"
          value={
            m?.salesGrowthPercent !== null && m?.salesGrowthPercent !== undefined
              ? formatPercent(m.salesGrowthPercent)
              : "Periode Lalu Kosong"
          }
          hint={`Periode lalu: ${formatRupiah(m?.previousRevenue)}`}
          tone="navy"
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <StatCard
          label="Margin Laba Kotor"
          value={
            m?.grossMarginPercent !== null && m?.grossMarginPercent !== undefined
              ? formatPercent(m.grossMarginPercent)
              : "Belum Ada Data"
          }
          hint="Laba Kotor / Pendapatan Bersih"
          tone="positive"
        />
        <StatCard
          label="Margin Laba Bersih"
          value={
            m?.netMarginPercent !== null && m?.netMarginPercent !== undefined
              ? formatPercent(m.netMarginPercent)
              : "Belum Ada Data"
          }
          hint="Laba Bersih / Pendapatan Bersih"
          tone={(m?.netMarginPercent ?? 0) >= 0 ? "positive" : "negative"}
        />
        <StatCard
          label="Rasio Biaya Operasional"
          value={
            m?.opexRatioPercent !== null && m?.opexRatioPercent !== undefined
              ? formatPercent(m.opexRatioPercent)
              : "Belum Ada Data"
          }
          hint={`Beban: ${formatRupiah(m?.operatingExpense)}`}
          tone="warning"
        />
        <StatCard
          label="Perputaran Persediaan"
          value={
            m?.inventoryTurnover !== null && m?.inventoryTurnover !== undefined
              ? `${m.inventoryTurnover}x`
              : "Belum Ada Data"
          }
          hint={`Persediaan: ${formatRupiah(m?.currentInventoryValue)}`}
        />
      </div>

      {/* Analisis Titik Impas (Break-Even Point) */}
      <div className="card-surface p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <Scale className="mt-0.5 h-5 w-5 shrink-0 text-[#0f2942] dark:text-sky-400" />
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Analisis Titik Impas (Break-Even Point / BEP)
            </h2>
            <p className="mt-1 text-base font-bold text-emerald-700 tabular-nums sm:text-lg dark:text-emerald-400">
              {m?.bepRupiah !== null && m?.bepRupiah !== undefined
                ? `Omzet Titik Impas: ${formatRupiah(m.bepRupiah)}`
                : "Titik Impas Belum Dapat Dihitung"}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {m?.bepStatusNote}
            </p>
          </div>
        </div>
      </div>

      {/* Tren Pendapatan & Pengeluaran Bulanan */}
      <div className="card-surface p-4 sm:p-5">
        <h2 className="mb-1 text-sm font-bold">Tren Pendapatan, Pengeluaran & Laba Bulanan</h2>
        <p className="mb-4 text-xs text-slate-500">Perbandingan kinerja antar bulan (6 bulan terakhir)</p>
        {data && data.monthlyTrends.length > 0 ? (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthlyTrends} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis
                  width={64}
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v) => formatRupiahCompact(Number(v))}
                />
                <Tooltip formatter={(v) => formatRupiah(Number(v))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="pendapatan" name="Pendapatan" fill="#0f2942" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pengeluaran" name="Total HPP & Beban" fill="#d97706" radius={[4, 4, 0, 0]} />
                <Bar dataKey="labaBersih" name="Laba Bersih" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="py-12 text-center text-xs text-slate-500">
            Data historis bulanan belum tersedia.
          </p>
        )}
      </div>

      {/* Produk Paling Menguntungkan & Volume Tertinggi */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="card-surface p-4 sm:p-5">
          <div className="mb-3 flex items-center gap-2">
            <Award className="h-4 w-4 shrink-0 text-emerald-600" />
            <h2 className="text-sm font-bold">Produk Paling Menguntungkan (Kontribusi Laba Kotor)</h2>
          </div>
          <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
            {data?.mostProfitableProducts.map((p, idx) => (
              <div key={p.productId} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {idx + 1}. {p.productName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Margin Kotor {formatPercent(p.marginPercent)} • Omzet {formatRupiah(p.netRevenue)}
                  </p>
                </div>
                <span className="shrink-0 font-bold whitespace-nowrap text-emerald-600 tabular-nums">
                  {formatRupiah(p.grossProfit)}
                </span>
              </div>
            ))}
            {data?.mostProfitableProducts.length === 0 && (
              <p className="py-6 text-center text-slate-500">Belum ada data penjualan menu.</p>
            )}
          </div>
        </div>

        <div className="card-surface p-4 sm:p-5">
          <h2 className="mb-3 text-sm font-bold">Produk dengan Volume Penjualan Tertinggi</h2>
          <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
            {data?.highestVolumeProducts.map((p, idx) => (
              <div key={p.productId} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {idx + 1}. {p.productName}
                  </p>
                  <p className="text-[11px] text-slate-500">Omzet {formatRupiah(p.netRevenue)}</p>
                </div>
                <span className="shrink-0 font-bold whitespace-nowrap tabular-nums">
                  {formatQuantity(p.totalQty)} Terjual
                </span>
              </div>
            ))}
            {data?.highestVolumeProducts.length === 0 && (
              <p className="py-6 text-center text-slate-500">Belum ada data penjualan menu.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
