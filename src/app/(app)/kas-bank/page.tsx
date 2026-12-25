"use client";

import { ArrowLeftRight, CheckCircle2, Landmark, Wallet } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { useAppUi } from "@/components/providers";
import {
  JournalBadgeButton,
  JournalPreviewModal,
  PageHeader,
  StatCard,
} from "@/components/ui/common";
import {
  formatCashAccountTypeLabel,
  formatDateId,
  formatRupiah,
  todayIsoDate,
} from "@/lib/utils/format";

export default function KasBankPage() {
  const { notify } = useAppUi();
  const [accounts, setAccounts] = useState<Array<Record<string, unknown>>>([]);
  const [mutations, setMutations] = useState<Array<Record<string, unknown>>>([]);
  const [previewJournal, setPreviewJournal] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [opForm, setOpForm] = useState({
    operationType: "CAPITAL_IN" as "CAPITAL_IN" | "TRANSFER" | "OTHER_INCOME" | "RECONCILIATION",
    transactionDate: todayIsoDate(),
    sourceCashAccountId: "",
    destinationCashAccountId: "",
    amount: "",
    actualPhysicalBalance: "",
    description: "",
  });

  const loadData = useCallback(async () => {
    const res = await fetch("/api/cash");
    if (res.ok) {
      const json = await res.json();
      setAccounts(json.accounts ?? []);
      setMutations(json.recentMutations ?? []);
      if (!opForm.destinationCashAccountId && json.accounts?.[0]) {
        setOpForm((f) => ({
          ...f,
          destinationCashAccountId: String(json.accounts[0].id),
          sourceCashAccountId: String(json.accounts[0].id),
        }));
      }
    }
  }, [opForm.destinationCashAccountId]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/cash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operationType: opForm.operationType,
          transactionDate: opForm.transactionDate,
          sourceCashAccountId: opForm.sourceCashAccountId || null,
          destinationCashAccountId: opForm.destinationCashAccountId || null,
          amount: Number(opForm.amount) || 0,
          actualPhysicalBalance:
            opForm.operationType === "RECONCILIATION"
              ? Number(opForm.actualPhysicalBalance)
              : undefined,
          description: opForm.description,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify({ kind: "error", title: "Transaksi kas/bank gagal", description: json.error });
        return;
      }
      notify({
        kind: "success",
        title: "Mutasi Kas & Bank berhasil dicatat",
        description: json.message || `Jurnal: ${json.journalNumber}`,
      });
      setOpForm((f) => ({ ...f, amount: "", actualPhysicalBalance: "", description: "" }));
      loadData();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manajemen Kas & Rekening Bank"
        subtitle="Setoran modal pemilik, transfer antar rekening (tanpa dihitung sebagai pendapatan/beban), pemasukan lain, dan rekonsiliasi saldo."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {accounts.map((acc) => (
          <StatCard
            key={String(acc.id)}
            label={`${String(acc.name)} (${formatCashAccountTypeLabel(String(acc.accountType))})`}
            value={formatRupiah(Number(acc.balance))}
            hint={`Masuk: ${formatRupiah(Number(acc.totalIn))} • Keluar: ${formatRupiah(Number(acc.totalOut))}`}
            tone="navy"
            icon={
              acc.accountType === "CASH" ? (
                <Wallet className="h-4 w-4" />
              ) : (
                <Landmark className="h-4 w-4" />
              )
            }
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <form onSubmit={handleSubmit} className="card-surface space-y-3.5 p-4 sm:p-5 xl:col-span-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <ArrowLeftRight className="h-4 w-4 shrink-0 text-[#0f2942] dark:text-sky-400" />
            <h2 className="text-sm font-bold">Transaksi & Rekonsiliasi Kas/Bank</h2>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Jenis Operasi *</label>
            <select
              value={opForm.operationType}
              onChange={(e) =>
                setOpForm({
                  ...opForm,
                  operationType: e.target.value as typeof opForm.operationType,
                })
              }
              className="input-field"
            >
              <option value="CAPITAL_IN">Setoran Modal Awal / Tambahan</option>
              <option value="TRANSFER">Transfer Antar Rekening Kas & Bank</option>
              <option value="OTHER_INCOME">Pemasukan Non-Operasional Lainnya</option>
              <option value="RECONCILIATION">Rekonsiliasi Saldo Fisik / Bank</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Tanggal *</label>
            <input
              type="date"
              required
              value={opForm.transactionDate}
              onChange={(e) => setOpForm({ ...opForm, transactionDate: e.target.value })}
              className="input-field"
            />
          </div>

          {opForm.operationType === "TRANSFER" && (
            <div>
              <label className="mb-1 block text-xs font-semibold">Dari Rekening Asal *</label>
              <select
                required
                value={opForm.sourceCashAccountId}
                onChange={(e) => setOpForm({ ...opForm, sourceCashAccountId: e.target.value })}
                className="input-field"
              >
                {accounts.map((a) => (
                  <option key={String(a.id)} value={String(a.id)}>
                    {String(a.name)} ({formatRupiah(Number(a.balance))})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold">
              {opForm.operationType === "RECONCILIATION"
                ? "Rekening yang Direkonsiliasi *"
                : "Ke Rekening Tujuan *"}
            </label>
            <select
              required
              value={opForm.destinationCashAccountId}
              onChange={(e) => setOpForm({ ...opForm, destinationCashAccountId: e.target.value })}
              className="input-field"
            >
              {accounts.map((a) => (
                <option key={String(a.id)} value={String(a.id)}>
                  {String(a.name)} ({formatRupiah(Number(a.balance))})
                </option>
              ))}
            </select>
          </div>

          {opForm.operationType === "RECONCILIATION" ? (
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Saldo Fisik / Rekening Koran Sebenarnya (Rp) *
              </label>
              <input
                type="number"
                step="any"
                required
                placeholder="Masukkan saldo aktual"
                value={opForm.actualPhysicalBalance}
                onChange={(e) =>
                  setOpForm({ ...opForm, actualPhysicalBalance: e.target.value })
                }
                className="input-field"
              />
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-semibold">Nominal (Rp) *</label>
              <input
                type="number"
                min="1"
                step="any"
                required
                placeholder="Contoh: 5000000"
                value={opForm.amount}
                onChange={(e) => setOpForm({ ...opForm, amount: e.target.value })}
                className="input-field"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold">Keterangan *</label>
            <textarea
              required
              minLength={3}
              rows={2}
              placeholder="Catatan setoran modal, transfer kas ke bank, atau rekonsiliasi..."
              value={opForm.description}
              onChange={(e) => setOpForm({ ...opForm, description: e.target.value })}
              className="input-field"
            />
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            <CheckCircle2 className="h-4 w-4" />
            <span>{submitting ? "Memproses..." : "Posting Transaksi Kas/Bank"}</span>
          </button>
        </form>

        <div className="card-surface p-4 sm:p-5 xl:col-span-8">
          <h2 className="mb-4 text-sm font-bold">Riwayat Perubahan Saldo Kas & Bank</h2>
          {mutations.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-xs text-slate-500 dark:border-slate-800">
              Belum ada mutasi kas atau rekening bank.
            </p>
          ) : (
            <div className="table-wrapper">
              <table className="data-table min-w-[660px]">
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th>Rekening</th>
                    <th>Keterangan</th>
                    <th className="text-right">Masuk (Debit)</th>
                    <th className="text-right">Keluar (Kredit)</th>
                    <th>Jurnal</th>
                  </tr>
                </thead>
                <tbody>
                  {mutations.map((m) => (
                    <tr key={String(m.id)}>
                      <td className="whitespace-nowrap">{formatDateId(String(m.entryDate))}</td>
                      <td className="font-semibold whitespace-nowrap">{String(m.accountName)}</td>
                      <td className="max-w-[240px] break-words text-slate-600 dark:text-slate-300">
                        {String(m.description)}
                      </td>
                      <td className="text-right font-semibold whitespace-nowrap text-emerald-600 tabular-nums">
                        {Number(m.debit) > 0 ? formatRupiah(Number(m.debit)) : "-"}
                      </td>
                      <td className="text-right font-semibold whitespace-nowrap text-rose-600 tabular-nums">
                        {Number(m.credit) > 0 ? formatRupiah(Number(m.credit)) : "-"}
                      </td>
                      <td>
                        <JournalBadgeButton
                          journalNumber={String(m.entryNumber)}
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
      </div>

      <JournalPreviewModal
        journalNumber={previewJournal}
        open={Boolean(previewJournal)}
        onClose={() => setPreviewJournal(null)}
      />
    </div>
  );
}
