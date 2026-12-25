"use client";

import { HandCoins } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { useAppUi } from "@/components/providers";
import {
  JournalBadgeButton,
  JournalPreviewModal,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
} from "@/components/ui/common";
import type { CashAccount } from "@/lib/types/domain";
import {
  cn,
  formatDateId,
  formatDocumentStatusLabel,
  formatRupiah,
  todayIsoDate,
} from "@/lib/utils/format";

export default function UtangPiutangPage() {
  const { notify } = useAppUi();
  const [tab, setTab] = useState<"RECEIVABLE" | "PAYABLE">("RECEIVABLE");
  const [cashAccounts, setCashAccounts] = useState<CashAccount[]>([]);
  const [data, setData] = useState<{
    receivables: Array<Record<string, unknown>>;
    receivablePayments: Array<Record<string, unknown>>;
    payables: Array<Record<string, unknown>>;
    payablePayments: Array<Record<string, unknown>>;
    summary: {
      totalReceivable: number;
      totalPayable: number;
      overdueReceivablesCount: number;
      overduePayablesCount: number;
    };
  } | null>(null);

  const [payModalTarget, setPayModalTarget] = useState<{
    kind: "RECEIVABLE" | "PAYABLE";
    id: string;
    invoiceNumber: string;
    partyName: string;
    remainingAmount: number;
  } | null>(null);
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payCashId, setPayCashId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [previewJournal, setPreviewJournal] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [mRes, dRes] = await Promise.all([fetch("/api/master"), fetch("/api/ar-ap")]);
    if (mRes.ok) {
      const m = await mRes.json();
      setCashAccounts(m.cashAccounts ?? []);
      if (!payCashId && m.cashAccounts?.[0]) setPayCashId(m.cashAccounts[0].id);
    }
    if (dRes.ok) {
      setData(await dRes.json());
    }
  }, [payCashId]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalTarget) return;
    const res = await fetch("/api/ar-ap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: payModalTarget.kind,
        payload: {
          targetId: payModalTarget.id,
          paymentDate: payDate,
          cashAccountId: payCashId,
          amount: Number(payAmount),
          notes: payNotes,
        },
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Pembayaran ditolak", description: json.error });
      return;
    }
    notify({
      kind: "success",
      title: `Pembayaran ${json.paymentNumber} tercatat (${formatDocumentStatusLabel(String(json.status))})`,
      description: `Sisa tagihan: ${formatRupiah(json.remainingAmount)}`,
    });
    setPayModalTarget(null);
    setPayAmount("");
    setPayNotes("");
    loadData();
  };

  const rows = tab === "RECEIVABLE" ? data?.receivables ?? [] : data?.payables ?? [];
  const payments =
    tab === "RECEIVABLE" ? data?.receivablePayments ?? [] : data?.payablePayments ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manajemen Utang & Piutang Usaha"
        subtitle="Pantau jatuh tempo tagihan pelanggan & kewajiban ke pemasok, catat pembayaran cicilan (sebagian) maupun pelunasan penuh."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard
          label="Total Sisa Piutang Pelanggan"
          value={formatRupiah(data?.summary.totalReceivable)}
          hint={`${data?.summary.overdueReceivablesCount ?? 0} nota melewati jatuh tempo`}
          tone={(data?.summary.overdueReceivablesCount ?? 0) > 0 ? "warning" : "navy"}
        />
        <StatCard
          label="Total Sisa Utang Pemasok"
          value={formatRupiah(data?.summary.totalPayable)}
          hint={`${data?.summary.overduePayablesCount ?? 0} faktur melewati jatuh tempo`}
          tone={(data?.summary.overduePayablesCount ?? 0) > 0 ? "negative" : "default"}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("RECEIVABLE")}
          className={cn(
            "rounded-lg border px-4 py-2 text-xs font-bold transition-colors",
            tab === "RECEIVABLE"
              ? "border-[#0f2942] bg-[#0f2942] text-white dark:border-sky-600 dark:bg-sky-600"
              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300",
          )}
        >
          Piutang Pelanggan ({data?.receivables.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab("PAYABLE")}
          className={cn(
            "rounded-lg border px-4 py-2 text-xs font-bold transition-colors",
            tab === "PAYABLE"
              ? "border-[#0f2942] bg-[#0f2942] text-white dark:border-sky-600 dark:bg-sky-600"
              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300",
          )}
        >
          Utang Pemasok ({data?.payables.length ?? 0})
        </button>
      </div>

      <div className="card-surface p-4 sm:p-5">
        <h2 className="mb-3 text-sm font-bold">
          {tab === "RECEIVABLE" ? "Daftar Tagihan Piutang Pelanggan" : "Daftar Kewajiban Utang Pemasok"}
        </h2>
        {rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
            Belum ada catatan tagihan pada kategori ini.
          </p>
        ) : (
          <div className="table-wrapper">
            <table className="data-table min-w-[780px]">
              <thead>
                <tr>
                  <th>No. Faktur</th>
                  <th>{tab === "RECEIVABLE" ? "Pelanggan" : "Pemasok"}</th>
                  <th>Jatuh Tempo</th>
                  <th className="text-right">Pokok</th>
                  <th className="text-right">Terbayar</th>
                  <th className="text-right">Sisa Tagihan</th>
                  <th>Status</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const party = String(r.customerName ?? r.supplierName ?? "-");
                  const rem = Number(r.remainingAmount);
                  return (
                    <tr key={String(r.id)}>
                      <td className="font-semibold whitespace-nowrap">{String(r.invoiceNumber)}</td>
                      <td className="font-medium">{party}</td>
                      <td className="whitespace-nowrap">
                        <span>{formatDateId(String(r.dueDate))}</span>
                        {Boolean(r.isOverdue) && (
                          <div className="mt-1">
                            <StatusBadge variant="danger">Terlambat</StatusBadge>
                          </div>
                        )}
                        {Boolean(r.isDueSoon) && (
                          <div className="mt-1">
                            <StatusBadge variant="warning">Segera Jatuh Tempo</StatusBadge>
                          </div>
                        )}
                      </td>
                      <td className="text-right whitespace-nowrap tabular-nums">
                        {formatRupiah(Number(r.principalAmount))}
                      </td>
                      <td className="text-right whitespace-nowrap text-emerald-600 tabular-nums">
                        {formatRupiah(Number(r.paidAmount))}
                      </td>
                      <td className="text-right font-bold whitespace-nowrap tabular-nums">
                        {formatRupiah(rem)}
                      </td>
                      <td>
                        <StatusBadge
                          variant={
                            r.status === "PAID"
                              ? "success"
                              : r.status === "PARTIAL"
                                ? "info"
                                : "warning"
                          }
                        >
                          {formatDocumentStatusLabel(String(r.status))}
                        </StatusBadge>
                      </td>
                      <td className="text-right">
                        {r.status !== "PAID" && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayModalTarget({
                                kind: tab,
                                id: String(r.id),
                                invoiceNumber: String(r.invoiceNumber),
                                partyName: party,
                                remainingAmount: rem,
                              });
                              setPayAmount(String(rem));
                            }}
                            className="btn-primary px-2.5 py-1.5 text-xs whitespace-nowrap"
                          >
                            <HandCoins className="h-3.5 w-3.5" />
                            <span>Bayar / Cicil</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card-surface p-4 sm:p-5">
        <h2 className="mb-3 text-sm font-bold">Riwayat Pembayaran & Pelunasan</h2>
        {payments.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800">
            Belum ada riwayat pelunasan.
          </p>
        ) : (
          <div className="table-wrapper">
            <table className="data-table min-w-[560px]">
              <thead>
                <tr>
                  <th>No. Bukti</th>
                  <th>Tanggal</th>
                  <th>Rekening Kas/Bank</th>
                  <th className="text-right">Nominal</th>
                  <th>Jurnal</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={String(p.id)}>
                    <td className="font-semibold whitespace-nowrap">{String(p.paymentNumber)}</td>
                    <td className="whitespace-nowrap">{formatDateId(String(p.paymentDate))}</td>
                    <td>{String(p.cashAccountName)}</td>
                    <td className="text-right font-bold whitespace-nowrap tabular-nums">
                      {formatRupiah(Number(p.amount))}
                    </td>
                    <td>
                      <JournalBadgeButton
                        journalNumber={String(p.journalNumber)}
                        onClick={setPreviewJournal}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(payModalTarget)}
        onClose={() => setPayModalTarget(null)}
        title={`Catat Pembayaran — ${payModalTarget?.invoiceNumber ?? ""}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handlePaymentSubmit} className="space-y-3.5 text-xs">
          <p className="text-slate-600 dark:text-slate-300">
            Pihak: <strong>{payModalTarget?.partyName}</strong> • Sisa Tagihan:{" "}
            <strong className="text-emerald-600">
              {formatRupiah(payModalTarget?.remainingAmount)}
            </strong>
          </p>
          <div>
            <label className="mb-1 block font-semibold">Tanggal Pembayaran *</label>
            <input
              type="date"
              required
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Rekening Kas / Bank *</label>
            <select
              required
              value={payCashId}
              onChange={(e) => setPayCashId(e.target.value)}
              className="input-field"
            >
              {cashAccounts.map((ca) => (
                <option key={ca.id} value={ca.id}>
                  {ca.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">
              Nominal Dibayar (Bisa Cicilan Sebagian atau Lunas) *
            </label>
            <input
              type="number"
              min="1"
              max={payModalTarget?.remainingAmount}
              step="any"
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Catatan Pembayaran (Opsional)</label>
            <input
              placeholder="Contoh: Transfer BCA tahap 1"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              className="input-field"
            />
          </div>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setPayModalTarget(null)}
              className="btn-secondary"
            >
              Batal
            </button>
            <button type="submit" className="btn-primary">
              Simpan Pembayaran
            </button>
          </div>
        </form>
      </Modal>

      <JournalPreviewModal
        journalNumber={previewJournal}
        open={Boolean(previewJournal)}
        onClose={() => setPreviewJournal(null)}
      />
    </div>
  );
}
