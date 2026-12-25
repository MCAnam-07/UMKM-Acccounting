"use client";

import { Receipt, RotateCcw } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { useAppUi } from "@/components/providers";
import {
  ConfirmReversalModal,
  JournalBadgeButton,
  JournalPreviewModal,
  PageHeader,
  StatusBadge,
} from "@/components/ui/common";
import type { Account, CashAccount } from "@/lib/types/domain";
import {
  formatDateId,
  formatDocumentStatusLabel,
  formatExpenseKindLabel,
  formatRupiah,
  todayIsoDate,
} from "@/lib/utils/format";

export default function PengeluaranPage() {
  const { notify } = useAppUi();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cashAccounts, setCashAccounts] = useState<CashAccount[]>([]);
  const [expenses, setExpenses] = useState<Array<Record<string, unknown>>>([]);
  const [previewJournal, setPreviewJournal] = useState<string | null>(null);
  const [reverseTarget, setReverseTarget] = useState<Record<string, unknown> | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    transactionDate: todayIsoDate(),
    expenseKind: "OPERATIONAL" as "OPERATIONAL" | "PRODUCTION" | "ASSET_PURCHASE" | "OWNER_DRAWING",
    targetAccountId: "",
    cashAccountId: "",
    amount: "",
    description: "",
    attachmentUrl: "",
  });

  const loadData = useCallback(async () => {
    const [mRes, eRes] = await Promise.all([fetch("/api/master"), fetch("/api/expenses")]);
    if (mRes.ok) {
      const m = await mRes.json();
      setAccounts(m.accounts ?? []);
      setCashAccounts(m.cashAccounts ?? []);
      if (!form.cashAccountId && m.cashAccounts?.[0]) {
        setForm((f) => ({ ...f, cashAccountId: m.cashAccounts[0].id }));
      }
    }
    if (eRes.ok) {
      const e = await eRes.json();
      setExpenses(e.expenses ?? []);
    }
  }, [form.cashAccountId]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const filteredTargetAccounts = accounts.filter((a) => {
    if (form.expenseKind === "OPERATIONAL") return a.accountGroup === "EXPENSE";
    if (form.expenseKind === "PRODUCTION") return a.accountGroup === "COGS";
    if (form.expenseKind === "ASSET_PURCHASE")
      return a.accountGroup === "ASSET" && !["CASH", "BANK", "EWALLET", "AR"].includes(a.systemKey ?? "");
    return a.accountGroup === "EQUITY" && a.systemKey === "EQUITY_DRAWING";
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          amount: Number(form.amount),
          attachmentUrl: form.attachmentUrl || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify({ kind: "error", title: "Pengeluaran gagal disimpan", description: json.error });
        return;
      }
      notify({
        kind: "success",
        title: `Pengeluaran ${json.expenseNumber} tercatat`,
        description: `Jurnal ${json.journalNumber} otomatis diposting.`,
      });
      setForm((f) => ({ ...f, amount: "", description: "", attachmentUrl: "" }));
      loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverse = async (reason: string) => {
    if (!reverseTarget) return;
    const res = await fetch(`/api/expenses/${String(reverseTarget.id)}/reverse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Gagal membatalkan pengeluaran", description: json.error });
      return;
    }
    notify({
      kind: "success",
      title: "Pengeluaran dibatalkan melalui Jurnal Pembalik",
      description: json.reversalJournalNumber,
    });
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengeluaran & Biaya Operasional"
        subtitle="Pisahkan secara akurat antara Biaya Operasional, Beban Produksi, Pembelian Aset Usaha, dan Prive Pemilik."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <form onSubmit={handleSubmit} className="card-surface space-y-3.5 p-4 sm:p-5 xl:col-span-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <Receipt className="h-4 w-4 shrink-0 text-[#0f2942] dark:text-sky-400" />
            <h2 className="text-sm font-bold">Catat Pengeluaran Kas / Bank</h2>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Tanggal Transaksi *</label>
            <input
              type="date"
              required
              value={form.transactionDate}
              onChange={(e) => setForm({ ...form, transactionDate: e.target.value })}
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Klasifikasi Arus Keluar *</label>
            <select
              value={form.expenseKind}
              onChange={(e) =>
                setForm({
                  ...form,
                  expenseKind: e.target.value as typeof form.expenseKind,
                  targetAccountId: "",
                })
              }
              className="input-field"
            >
              <option value="OPERATIONAL">Biaya Operasional (Laba Rugi)</option>
              <option value="PRODUCTION">Beban Produksi / Dapur (HPP)</option>
              <option value="ASSET_PURCHASE">Pembelian Aset / Peralatan (Neraca)</option>
              <option value="OWNER_DRAWING">Prive / Penarikan Pemilik (Ekuitas)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Akun Tujuan *</label>
            <select
              required
              value={form.targetAccountId}
              onChange={(e) => setForm({ ...form, targetAccountId: e.target.value })}
              className="input-field"
            >
              <option value="">Pilih Akun...</option>
              {filteredTargetAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} - {a.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Dibayar Dari Rekening *</label>
            <select
              required
              value={form.cashAccountId}
              onChange={(e) => setForm({ ...form, cashAccountId: e.target.value })}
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
            <label className="mb-1 block text-xs font-semibold">Jumlah Pengeluaran (Rp) *</label>
            <input
              type="number"
              min="1"
              step="any"
              required
              placeholder="Contoh: 250000"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Keterangan Lengkap *</label>
            <textarea
              required
              minLength={3}
              rows={2}
              placeholder="Contoh: Pembayaran token listrik PLN bulan berjalan..."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Bukti Kwitansi (Opsional)</label>
            <input
              placeholder="Nomor atau tautan bukti kwitansi"
              value={form.attachmentUrl}
              onChange={(e) => setForm({ ...form, attachmentUrl: e.target.value })}
              className="input-field text-xs"
            />
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            {submitting ? "Memposting..." : "Simpan Pengeluaran"}
          </button>
        </form>

        <div className="card-surface p-4 sm:p-5 xl:col-span-8">
          <h2 className="mb-4 text-sm font-bold">Riwayat Pengeluaran & Klasifikasi Akuntansi</h2>
          {expenses.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-xs text-slate-500 dark:border-slate-800">
              Belum ada catatan pengeluaran.
            </p>
          ) : (
            <div className="table-wrapper">
              <table className="data-table min-w-[680px]">
                <thead>
                  <tr>
                    <th>Nomor & Tanggal</th>
                    <th>Klasifikasi & Akun</th>
                    <th>Keterangan</th>
                    <th className="text-right">Nominal</th>
                    <th>Jurnal</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((ex) => (
                    <tr key={String(ex.id)}>
                      <td className="whitespace-nowrap">
                        <p className="font-semibold">{String(ex.expenseNumber)}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateId(String(ex.transactionDate))}
                        </p>
                      </td>
                      <td>
                        <StatusBadge
                          variant={
                            ex.expenseKind === "OPERATIONAL" || ex.expenseKind === "PRODUCTION"
                              ? "warning"
                              : "info"
                          }
                        >
                          {formatExpenseKindLabel(String(ex.expenseKind))}
                        </StatusBadge>
                        <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                          {String(ex.targetAccountCode)} - {String(ex.targetAccountName)}
                        </p>
                      </td>
                      <td className="max-w-[220px]">
                        <p className="break-words text-slate-700 dark:text-slate-200">
                          {String(ex.description)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Via {String(ex.cashAccountName)}
                        </p>
                      </td>
                      <td className="text-right font-bold whitespace-nowrap tabular-nums">
                        {formatRupiah(Number(ex.amount))}
                      </td>
                      <td>
                        <JournalBadgeButton
                          journalNumber={String(ex.journalNumber)}
                          onClick={setPreviewJournal}
                        />
                      </td>
                      <td className="text-right">
                        {ex.status === "POSTED" ? (
                          <button
                            type="button"
                            onClick={() => setReverseTarget(ex)}
                            className="inline-flex rounded border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:hover:bg-rose-950/40"
                            title="Batalkan melalui Jurnal Pembalik"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <StatusBadge variant="danger">
                            {formatDocumentStatusLabel(String(ex.status))}
                          </StatusBadge>
                        )}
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

      <ConfirmReversalModal
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={`Batalkan Pengeluaran ${String(reverseTarget?.expenseNumber ?? "")}`}
        description="Sistem akan membuat Jurnal Pembalik untuk mengembalikan saldo Kas/Bank dan mengoreksi akun terkait."
        onConfirm={handleReverse}
      />
    </div>
  );
}
