"use client";

import { CheckCircle2, Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { useSearchParams } from "next/navigation";
import React, { Suspense, useCallback, useEffect, useState } from "react";
import { PageHeader, StatCard, StatusBadge } from "@/components/ui/common";
import type { GeneratedReportPayload } from "@/lib/services/report-service";
import type { Account, ReportType } from "@/lib/types/domain";
import { cn, formatDateId, formatQuantity, formatRupiah, todayIsoDate } from "@/lib/utils/format";

const REPORT_CATALOG: Array<{ type: ReportType; label: string; group: string }> = [
  { type: "INCOME_STATEMENT", label: "1. Laporan Laba Rugi", group: "Laporan Utama" },
  { type: "BALANCE_SHEET", label: "2. Laporan Posisi Keuangan (Neraca)", group: "Laporan Utama" },
  { type: "CASH_FLOW", label: "3. Laporan Arus Kas", group: "Laporan Utama" },
  { type: "EQUITY_CHANGES", label: "4. Laporan Perubahan Modal", group: "Laporan Utama" },
  { type: "GENERAL_LEDGER", label: "5. Buku Besar (General Ledger)", group: "Akuntansi" },
  { type: "TRIAL_BALANCE", label: "6. Neraca Saldo (Trial Balance)", group: "Akuntansi" },
  { type: "GENERAL_JOURNAL", label: "7. Jurnal Umum", group: "Akuntansi" },
  { type: "SALES_REPORT", label: "8. Laporan Penjualan", group: "Operasional" },
  { type: "PURCHASE_REPORT", label: "9. Laporan Pembelian", group: "Operasional" },
  { type: "INVENTORY_REPORT", label: "10. Laporan Persediaan", group: "Operasional" },
  { type: "COGS_REPORT", label: "11. Laporan HPP", group: "Operasional" },
  { type: "AR_AP_REPORT", label: "12. Laporan Utang & Piutang", group: "Operasional" },
];

function LaporanKeuanganContent() {
  const searchParams = useSearchParams();
  const initialType = (searchParams.get("type") as ReportType) || "INCOME_STATEMENT";

  const [reportType, setReportType] = useState<ReportType>(initialType);
  const [startDate, setStartDate] = useState(`${todayIsoDate().slice(0, 8)}01`);
  const [endDate, setEndDate] = useState(todayIsoDate());
  const [accountId, setAccountId] = useState("");
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [report, setReport] = useState<GeneratedReportPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        type: reportType,
        startDate,
        endDate,
      });
      if (reportType === "GENERAL_LEDGER" && accountId) {
        qs.set("accountId", accountId);
      }
      const res = await fetch(`/api/reports?${qs.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setReport(json.report);
      }
    } finally {
      setLoading(false);
    }
  }, [accountId, endDate, reportType, startDate]);

  useEffect(() => {
    fetch("/api/master")
      .then((r) => r.json())
      .then((d) => setAccounts(d.accounts ?? []));
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadReport();
    });
  }, [loadReport]);

  const buildExportUrl = (format: "pdf" | "xlsx" | "csv") => {
    const qs = new URLSearchParams({
      type: reportType,
      format,
      startDate,
      endDate,
    });
    if (reportType === "GENERAL_LEDGER" && accountId) {
      qs.set("accountId", accountId);
    }
    return `/api/reports/export?${qs.toString()}`;
  };

  const isWideTable = (report?.columns.length ?? 0) > 3;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pusat Laporan Keuangan & Operasional (12 Laporan)"
        subtitle="Seluruh laporan dihitung otomatis secara real-time dari buku besar & transaksi aktual tanpa angka statis."
        actions={
          <div className="no-print grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
            <a href={buildExportUrl("pdf")} className="btn-primary px-3 py-1.5 text-xs">
              <FileText className="h-3.5 w-3.5 shrink-0" />
              <span>Unduh PDF</span>
            </a>
            <a href={buildExportUrl("xlsx")} className="btn-secondary px-3 py-1.5 text-xs">
              <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
              <span>Unduh Excel</span>
            </a>
            <a href={buildExportUrl("csv")} className="btn-secondary px-3 py-1.5 text-xs">
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>Unduh CSV</span>
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <Printer className="h-3.5 w-3.5 shrink-0" />
              <span>Cetak</span>
            </button>
          </div>
        }
      />

      {/* Selector 12 Laporan */}
      <div className="no-print grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {REPORT_CATALOG.map((item) => (
          <button
            key={item.type}
            type="button"
            onClick={() => setReportType(item.type)}
            className={cn(
              "rounded-xl border px-3 py-2.5 text-left text-xs font-semibold leading-snug transition-colors",
              reportType === item.type
                ? "border-[#0f2942] bg-[#0f2942] text-white dark:border-sky-600 dark:bg-sky-600"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Filter Tanggal & Akun */}
      <div className="no-print card-surface grid grid-cols-1 gap-3 p-4 sm:flex sm:flex-wrap sm:items-end">
        <div className="sm:w-44">
          <label className="mb-1 block text-xs font-semibold">Dari Tanggal</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="input-field text-xs"
          />
        </div>
        <div className="sm:w-44">
          <label className="mb-1 block text-xs font-semibold">Sampai Tanggal</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="input-field text-xs"
          />
        </div>

        {reportType === "GENERAL_LEDGER" && (
          <div className="sm:min-w-[240px] sm:max-w-xs sm:flex-1">
            <label className="mb-1 block text-xs font-semibold">Filter Akun Buku Besar</label>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="input-field text-xs"
            >
              <option value="">Semua Akun Aktif</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} - {a.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {loading || !report ? (
        <div className="card-surface p-10 text-center text-sm text-slate-500">
          Menyusun laporan keuangan dari jurnal aktual...
        </div>
      ) : (
        <>
          {report.summaryCards.length > 0 && (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {report.summaryCards.map((sc) => (
                <StatCard key={sc.label} label={sc.label} value={sc.value} tone="navy" />
              ))}
            </div>
          )}

          <div className="card-surface overflow-hidden p-4 sm:p-6">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-bold text-slate-900 sm:text-lg dark:text-slate-50">
                  {report.title}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  {report.subtitle}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Tanggal Pembuatan Laporan: {formatDateId(report.generatedAt, "dd MMM yyyy HH:mm")}
                </p>
              </div>

              <StatusBadge variant={report.balanced ? "success" : "danger"}>
                <CheckCircle2 className="mr-1 h-3.5 w-3.5 shrink-0" />
                <span>{report.balanced ? "Akuntansi Seimbang (Terverifikasi)" : "Perlu Pemeriksaan"}</span>
              </StatusBadge>
            </div>

            <div className="table-wrapper">
              <table
                className={cn(
                  "w-full border-collapse text-left text-xs",
                  isWideTable && "min-w-[640px]",
                )}
              >
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <tr>
                    {report.columns.map((col) => (
                      <th
                        key={col.key}
                        className={cn(
                          "px-2.5 py-2.5 font-bold sm:px-3",
                          col.align === "right" && "text-right whitespace-nowrap",
                          col.align === "center" && "text-center whitespace-nowrap",
                          isWideTable && "whitespace-nowrap",
                        )}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {report.rows.map((row, rIdx) => {
                    const firstText =
                      String(Object.values(row)[0] ?? "") + String(Object.values(row)[1] ?? "");
                    const isSectionOrTotal =
                      firstText.includes("TOTAL") ||
                      firstText.includes("LABA") ||
                      firstText.includes("MODAL AKHIR") ||
                      firstText.includes("SALDO KAS DAN BANK AKHIR") ||
                      row[report.columns[report.columns.length - 1].key] === "";

                    return (
                      <tr
                        key={rIdx}
                        className={cn(
                          isSectionOrTotal &&
                            "bg-slate-50/90 font-bold text-slate-900 dark:bg-slate-800/45 dark:text-slate-100",
                        )}
                      >
                        {report.columns.map((col) => {
                          const val = row[col.key];
                          const isQty =
                            col.key.toLowerCase().includes("qty") ||
                            col.key.toLowerCase().includes("stok");
                          const rawStr = typeof val === "string" ? val : null;
                          const isIndented = rawStr !== null && /^\s{2,}/.test(rawStr);
                          const isCompactMeta = ["kode", "tanggal", "code", "date", "nomor"].some(
                            (k) => col.key.toLowerCase().includes(k),
                          );
                          const rendered =
                            typeof val === "number"
                              ? isQty
                                ? formatQuantity(val)
                                : formatRupiah(val)
                              : rawStr !== null
                                ? rawStr.trim()
                                : String(val ?? "");

                          return (
                            <td
                              key={col.key}
                              className={cn(
                                "px-2.5 py-2 align-top sm:px-3",
                                col.align === "right"
                                  ? "text-right whitespace-nowrap tabular-nums"
                                  : col.align === "center"
                                    ? "text-center whitespace-nowrap"
                                    : isCompactMeta
                                      ? "whitespace-nowrap"
                                      : "whitespace-normal break-words",
                                isIndented && "pl-6 sm:pl-8",
                              )}
                            >
                              {rendered}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}

                  {report.rows.length === 0 && (
                    <tr>
                      <td
                        colSpan={report.columns.length}
                        className="py-10 text-center text-slate-500"
                      >
                        Belum terdapat data transaksi aktual pada periode yang dipilih.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function LaporanPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Memuat laporan...</div>}>
      <LaporanKeuanganContent />
    </Suspense>
  );
}
