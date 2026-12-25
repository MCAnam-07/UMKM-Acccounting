"use client";

import { AlertTriangle, BookOpen, Printer, X } from "lucide-react";
import React, { useEffect, useState } from "react";
import type { JournalEntryView } from "@/lib/types/domain";
import {
  cn,
  formatDateId,
  formatDocumentStatusLabel,
  formatJournalTypeLabel,
  formatPaymentMethodLabel,
  formatQuantity,
  formatRupiah,
} from "@/lib/utils/format";

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-400">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
  icon,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "positive" | "warning" | "negative" | "navy";
  icon?: React.ReactNode;
}) {
  const toneClass = {
    default: "text-slate-900 dark:text-slate-100",
    navy: "text-[#0f2942] dark:text-sky-400",
    positive: "text-emerald-600 dark:text-emerald-400",
    warning: "text-amber-600 dark:text-amber-400",
    negative: "text-rose-600 dark:text-rose-400",
  }[tone];

  return (
    <div className="card-surface flex h-full min-w-0 flex-col justify-between p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
          {label}
        </span>
        {icon && <div className="shrink-0 text-slate-400 dark:text-slate-500">{icon}</div>}
      </div>
      <div className="mt-2.5">
        <div
          className={cn(
            "break-words text-lg leading-snug font-bold tabular-nums sm:text-xl",
            toneClass,
          )}
        >
          {value}
        </div>
        {hint && (
          <p className="mt-1 text-xs leading-snug text-slate-500 dark:text-slate-400">{hint}</p>
        )}
      </div>
    </div>
  );
}

export function StatusBadge({
  children,
  variant = "neutral",
}: {
  children: React.ReactNode;
  variant?: "neutral" | "success" | "warning" | "danger" | "info";
}) {
  const styles = {
    neutral: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    success: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
    warning: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
    danger: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
    info: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
  }[variant];

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        styles,
      )}
    >
      {children}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidthClass = "max-w-xl",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 pb-20 backdrop-blur-[1px] sm:p-4">
      <div
        className={cn(
          "max-h-[82dvh] w-full overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:max-h-[90vh] sm:p-5 dark:border-slate-800 dark:bg-slate-900",
          maxWidthClass,
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 sm:text-base dark:text-slate-100">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            aria-label="Tutup dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmReversalModal({
  open,
  onClose,
  title,
  description,
  confirmLabel = "Proses Pembalikan / Retur",
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) return;
    setLoading(true);
    try {
      await onConfirm(reason.trim());
      setReason("");
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidthClass="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p className="leading-relaxed">{description}</p>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Alasan Pembatalan / Retur / Koreksi (Wajib Audit Log)
          </label>
          <textarea
            required
            minLength={3}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Contoh: Kesalahan input kuantitas atau barang dikembalikan pelanggan..."
            className="input-field"
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Batal
          </button>
          <button
            type="submit"
            disabled={loading || reason.trim().length < 3}
            className="btn-danger text-xs"
          >
            {loading ? "Memproses..." : confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function JournalPreviewModal({
  journalNumber,
  open,
  onClose,
}: {
  journalNumber: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [entry, setEntry] = useState<JournalEntryView | null>(null);

  useEffect(() => {
    if (!open || !journalNumber) return;
    let cancelled = false;
    fetch(`/api/journals?search=${encodeURIComponent(journalNumber)}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        const found = (data.journals as JournalEntryView[] | undefined)?.find(
          (j) => j.entryNumber === journalNumber,
        );
        setEntry(found ?? null);
        setLoadedKey(journalNumber);
      })
      .catch(() => {
        if (!cancelled) {
          setEntry(null);
          setLoadedKey(journalNumber);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, journalNumber]);

  const loading = Boolean(open && journalNumber && loadedKey !== journalNumber);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Rincian Jurnal Akuntansi — ${journalNumber ?? ""}`}
      maxWidthClass="max-w-2xl"
    >
      {loading ? (
        <p className="py-6 text-center text-sm text-slate-500">Memuat rincian jurnal...</p>
      ) : !entry ? (
        <p className="py-6 text-center text-sm text-slate-500">Data jurnal tidak ditemukan.</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-4 dark:bg-slate-800/60">
            <div className="min-w-0">
              <span className="text-slate-500">Nomor Jurnal</span>
              <p className="mt-0.5 truncate font-semibold text-slate-900 dark:text-slate-100">
                {entry.entryNumber}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Tanggal</span>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                {formatDateId(entry.entryDate)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Tipe</span>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                {formatJournalTypeLabel(entry.journalType)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Status</span>
              <div className="mt-0.5">
                <StatusBadge variant={entry.status === "POSTED" ? "success" : "warning"}>
                  {formatDocumentStatusLabel(entry.status)}
                </StatusBadge>
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <span className="font-semibold">Deskripsi:</span> {entry.description}
          </p>

          <div className="table-wrapper rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="data-table min-w-[500px]">
              <thead className="bg-slate-50 dark:bg-slate-800/80">
                <tr>
                  <th className="!pl-3">Kode & Nama Akun</th>
                  <th>Keterangan Baris</th>
                  <th className="text-right">Debit</th>
                  <th className="!pr-3 text-right">Kredit</th>
                </tr>
              </thead>
              <tbody>
                {entry.lines.map((line) => (
                  <tr key={line.id}>
                    <td className="!pl-3 font-medium text-slate-900 dark:text-slate-100">
                      {line.accountCode} — {line.accountName}
                    </td>
                    <td className="text-slate-600 dark:text-slate-400">
                      {line.description || "-"}
                    </td>
                    <td className="text-right whitespace-nowrap tabular-nums">
                      {line.debit > 0 ? formatRupiah(line.debit) : "-"}
                    </td>
                    <td className="!pr-3 text-right whitespace-nowrap tabular-nums">
                      {line.credit > 0 ? formatRupiah(line.credit) : "-"}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-bold dark:bg-slate-800/60">
                  <td colSpan={2} className="!pl-3">
                    TOTAL SEIMBANG (DEBIT = KREDIT)
                  </td>
                  <td className="text-right whitespace-nowrap text-emerald-700 tabular-nums dark:text-emerald-400">
                    {formatRupiah(entry.totalDebit)}
                  </td>
                  <td className="!pr-3 text-right whitespace-nowrap text-emerald-700 tabular-nums dark:text-emerald-400">
                    {formatRupiah(entry.totalCredit)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function JournalBadgeButton({
  journalNumber,
  onClick,
}: {
  journalNumber: string;
  onClick: (jn: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onClick(journalNumber)}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-sky-700 hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-400"
      title="Lihat rincian jurnal berpasangan"
    >
      <BookOpen className="h-3 w-3 shrink-0" />
      <span>{journalNumber}</span>
    </button>
  );
}

export function SaleReceiptModal({
  sale,
  businessName,
  onClose,
}: {
  sale: {
    invoiceNumber: string;
    transactionDate: string;
    customerName: string;
    paymentMethod: string;
    subtotal: number;
    discountAmount: number;
    taxAmount: number;
    totalAmount: number;
    items: Array<{
      id: string;
      productName: string;
      quantity: number;
      unitSymbol: string;
      unitPrice: number;
      lineSubtotal: number;
    }>;
  } | null;
  businessName: string;
  onClose: () => void;
}) {
  if (!sale) return null;

  return (
    <Modal
      open={Boolean(sale)}
      onClose={onClose}
      title={`Struk Penjualan — ${sale.invoiceNumber}`}
      maxWidthClass="max-w-sm"
    >
      <div className="space-y-3 font-mono text-xs text-slate-900 dark:text-slate-100">
        <div className="border-b border-dashed border-slate-300 pb-3 text-center dark:border-slate-700">
          <p className="text-sm font-bold uppercase">{businessName}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Bukti Transaksi Penjualan</p>
        </div>

        <div className="space-y-1 border-b border-dashed border-slate-300 pb-2 text-[11px] dark:border-slate-700">
          <div className="flex justify-between gap-2">
            <span className="shrink-0">No. Nota:</span>
            <span className="text-right font-semibold">{sale.invoiceNumber}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="shrink-0">Tanggal:</span>
            <span className="text-right">{formatDateId(sale.transactionDate)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="shrink-0">Pelanggan:</span>
            <span className="truncate text-right">{sale.customerName}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="shrink-0">Metode:</span>
            <span className="text-right">{formatPaymentMethodLabel(sale.paymentMethod)}</span>
          </div>
        </div>

        <div className="space-y-2 border-b border-dashed border-slate-300 pb-2 dark:border-slate-700">
          {sale.items.map((it) => (
            <div key={it.id}>
              <div className="font-semibold">{it.productName}</div>
              <div className="flex justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <span>
                  {formatQuantity(it.quantity)} {it.unitSymbol} x {formatRupiah(it.unitPrice)}
                </span>
                <span className="shrink-0 font-medium text-slate-900 tabular-nums dark:text-slate-100">
                  {formatRupiah(it.lineSubtotal)}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-1 text-xs">
          <div className="flex justify-between gap-2">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatRupiah(sale.subtotal)}</span>
          </div>
          {sale.discountAmount > 0 && (
            <div className="flex justify-between gap-2 text-amber-600">
              <span>Diskon</span>
              <span className="tabular-nums">-{formatRupiah(sale.discountAmount)}</span>
            </div>
          )}
          {sale.taxAmount > 0 && (
            <div className="flex justify-between gap-2">
              <span>Pajak</span>
              <span className="tabular-nums">{formatRupiah(sale.taxAmount)}</span>
            </div>
          )}
          <div className="flex justify-between gap-2 border-t border-slate-300 pt-2 text-sm font-bold dark:border-slate-700">
            <span>TOTAL BAYAR</span>
            <span className="tabular-nums">{formatRupiah(sale.totalAmount)}</span>
          </div>
        </div>

        <p className="pt-2 text-center text-[11px] text-slate-500">
          Terima kasih atas kunjungan Anda!
        </p>

        <div className="no-print flex justify-end gap-2 pt-3 font-sans">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Tutup
          </button>
          <button type="button" onClick={() => window.print()} className="btn-primary text-xs">
            <Printer className="h-4 w-4" />
            <span>Cetak Struk</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
