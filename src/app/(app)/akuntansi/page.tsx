"use client";

import { BookOpenCheck, Lock, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import { useAppUi } from "@/components/providers";
import {
  ConfirmReversalModal,
  Modal,
  PageHeader,
  StatusBadge,
} from "@/components/ui/common";
import type { Account, JournalEntryView } from "@/lib/types/domain";
import {
  formatDateId,
  formatDocumentStatusLabel,
  formatJournalTypeLabel,
  formatRupiah,
  todayIsoDate,
} from "@/lib/utils/format";

export default function AkuntansiJurnalPage() {
  const { notify } = useAppUi();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [journals, setJournals] = useState<JournalEntryView[]>([]);
  const [periods, setPeriods] = useState<Array<Record<string, unknown>>>([]);
  const [journalTypeFilter, setJournalTypeFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [showManualModal, setShowManualModal] = useState(false);
  const [showClosePeriodModal, setShowClosePeriodModal] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<JournalEntryView | null>(null);

  const [manualForm, setManualForm] = useState({
    entryDate: todayIsoDate(),
    journalType: "GENERAL" as "GENERAL" | "ADJUSTMENT",
    description: "",
    lines: [
      { accountId: "", description: "", debit: "0", credit: "0" },
      { accountId: "", description: "", debit: "0", credit: "0" },
    ],
  });

  const [periodForm, setPeriodForm] = useState({
    name: `Tutup Buku ${todayIsoDate().slice(0, 7)}`,
    startDate: `${todayIsoDate().slice(0, 8)}01`,
    endDate: todayIsoDate(),
  });

  const loadData = useCallback(async () => {
    const qs = new URLSearchParams({ journalType: journalTypeFilter, search });
    const [mRes, jRes] = await Promise.all([
      fetch("/api/master"),
      fetch(`/api/journals?${qs.toString()}`),
    ]);
    if (mRes.ok) {
      const m = await mRes.json();
      setAccounts(m.accounts ?? []);
    }
    if (jRes.ok) {
      const j = await jRes.json();
      setJournals(j.journals ?? []);
      setPeriods(j.periods ?? []);
    }
  }, [journalTypeFilter, search]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const totalDebit = manualForm.lines.reduce((acc, l) => acc + (Number(l.debit) || 0), 0);
  const totalCredit = manualForm.lines.reduce((acc, l) => acc + (Number(l.credit) || 0), 0);
  const isBalanced = totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.005;

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/journals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payload: {
          entryDate: manualForm.entryDate,
          journalType: manualForm.journalType,
          description: manualForm.description,
          lines: manualForm.lines.map((l) => ({
            accountId: l.accountId,
            description: l.description,
            debit: Number(l.debit) || 0,
            credit: Number(l.credit) || 0,
          })),
        },
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Jurnal ditolak", description: json.error });
      return;
    }
    notify({
      kind: "success",
      title: `Jurnal ${json.entryNumber} berhasil diposting!`,
    });
    setShowManualModal(false);
    setManualForm({
      entryDate: todayIsoDate(),
      journalType: "GENERAL",
      description: "",
      lines: [
        { accountId: "", description: "", debit: "0", credit: "0" },
        { accountId: "", description: "", debit: "0", credit: "0" },
      ],
    });
    loadData();
  };

  const handleClosePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/journals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CLOSE_PERIOD",
        payload: periodForm,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Gagal menutup periode", description: json.error });
      return;
    }
    notify({
      kind: "success",
      title: `Periode "${periodForm.name}" berhasil ditutup buku!`,
      description: "Jurnal penutup dibuat otomatis dan rentang tanggal telah dikunci.",
    });
    setShowClosePeriodModal(false);
    loadData();
  };

  const handleReverse = async (reason: string) => {
    if (!reverseTarget) return;
    const res = await fetch(`/api/journals/${reverseTarget.id}/reverse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Pembalikan jurnal ditolak", description: json.error });
      return;
    }
    notify({
      kind: "success",
      title: `Jurnal pembalik ${json.entryNumber} berhasil dibuat!`,
    });
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Akuntansi Berpasangan & Jurnal"
        subtitle="Seluruh jurnal bersifat permanen (immutable). Koreksi wajib menggunakan mekanisme Jurnal Pembalik (Reversal) demi menjaga jejak audit."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/laporan?type=GENERAL_LEDGER" className="btn-secondary px-3 py-1.5 text-xs">
              Buku Besar & Neraca
            </Link>
            <button
              type="button"
              onClick={() => setShowClosePeriodModal(true)}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Tutup Buku</span>
            </button>
            <button
              type="button"
              onClick={() => setShowManualModal(true)}
              className="btn-primary px-3 py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Buat Jurnal Manual</span>
            </button>
          </div>
        }
      />

      {/* Filter Bar */}
      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <select
            value={journalTypeFilter}
            onChange={(e) => setJournalTypeFilter(e.target.value)}
            className="input-field text-xs sm:w-52"
          >
            <option value="ALL">Semua Jenis Jurnal</option>
            <option value="GENERAL">Jurnal Umum</option>
            <option value="SALES">Jurnal Penjualan</option>
            <option value="PURCHASE">Jurnal Pembelian</option>
            <option value="CASH_RECEIPT">Jurnal Penerimaan Kas</option>
            <option value="CASH_DISBURSEMENT">Jurnal Pengeluaran Kas</option>
            <option value="PRODUCTION">Jurnal Produksi</option>
            <option value="ADJUSTMENT">Jurnal Penyesuaian</option>
            <option value="CLOSING">Jurnal Penutup</option>
            <option value="REVERSAL">Jurnal Pembalik</option>
          </select>

          <div className="relative sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              placeholder="Cari nomor jurnal / keterangan..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field pl-9 text-xs"
            />
          </div>
        </div>

        {periods.some((p) => p.status === "CLOSED") && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {periods
              .filter((p) => p.status === "CLOSED")
              .map((p) => (
                <StatusBadge key={String(p.id)} variant="warning">
                  Tutup Buku: {String(p.name)}
                </StatusBadge>
              ))}
          </div>
        )}
      </div>

      {/* Daftar Jurnal Berpasangan */}
      <div className="space-y-4">
        {journals.map((j) => (
          <div key={j.id} className="card-surface overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-800/50">
              <div className="flex flex-wrap items-center gap-2">
                <BookOpenCheck className="h-4 w-4 shrink-0 text-[#0f2942] dark:text-sky-400" />
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {j.entryNumber}
                </span>
                <span className="text-slate-500">• {formatDateId(j.entryDate)}</span>
                <StatusBadge variant="info">{formatJournalTypeLabel(j.journalType)}</StatusBadge>
                <StatusBadge variant={j.status === "POSTED" ? "success" : "warning"}>
                  {formatDocumentStatusLabel(j.status)}
                </StatusBadge>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <span className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                  Seimbang: {formatRupiah(j.totalDebit)}
                </span>
                {j.status === "POSTED" &&
                  j.journalType !== "REVERSAL" &&
                  !["SALE", "PURCHASE", "EXPENSE"].includes(j.referenceType) && (
                    <button
                      type="button"
                      onClick={() => setReverseTarget(j)}
                      className="inline-flex items-center gap-1 rounded border border-rose-200 px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Balik Jurnal</span>
                    </button>
                  )}
              </div>
            </div>

            <div className="p-4">
              <p className="mb-3 text-xs text-slate-600 dark:text-slate-300">{j.description}</p>
              <div className="table-wrapper">
                <table className="data-table min-w-[540px]">
                  <thead>
                    <tr>
                      <th>Akun Buku Besar</th>
                      <th>Keterangan</th>
                      <th className="text-right">Debit</th>
                      <th className="text-right">Kredit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {j.lines.map((ln) => (
                      <tr key={ln.id}>
                        <td className="font-medium">
                          <span className={ln.credit > 0 ? "block pl-6" : "block"}>
                            {ln.accountCode} — {ln.accountName}
                          </span>
                        </td>
                        <td className="text-slate-500">{ln.description || "-"}</td>
                        <td className="text-right whitespace-nowrap tabular-nums">
                          {ln.debit > 0 ? formatRupiah(ln.debit) : "-"}
                        </td>
                        <td className="text-right whitespace-nowrap tabular-nums">
                          {ln.credit > 0 ? formatRupiah(ln.credit) : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ))}

        {journals.length === 0 && (
          <div className="card-surface p-10 text-center text-xs text-slate-500">
            Belum ada entri jurnal yang cocok dengan pencarian Anda.
          </div>
        )}
      </div>

      {/* Modal Jurnal Manual / Penyesuaian */}
      <Modal
        open={showManualModal}
        onClose={() => setShowManualModal(false)}
        title="Buat Jurnal Umum / Jurnal Penyesuaian Manual"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleManualSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold">Tanggal Jurnal *</label>
              <input
                type="date"
                required
                value={manualForm.entryDate}
                onChange={(e) => setManualForm({ ...manualForm, entryDate: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Jenis Jurnal *</label>
              <select
                value={manualForm.journalType}
                onChange={(e) =>
                  setManualForm({
                    ...manualForm,
                    journalType: e.target.value as "GENERAL" | "ADJUSTMENT",
                  })
                }
                className="input-field"
              >
                <option value="GENERAL">Jurnal Umum</option>
                <option value="ADJUSTMENT">Jurnal Penyesuaian</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold">Deskripsi Jurnal *</label>
            <input
              required
              minLength={3}
              placeholder="Contoh: Penyusutan peralatan dapur bulanan..."
              value={manualForm.description}
              onChange={(e) => setManualForm({ ...manualForm, description: e.target.value })}
              className="input-field"
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">Baris Debit & Kredit *</span>
              <button
                type="button"
                onClick={() =>
                  setManualForm({
                    ...manualForm,
                    lines: [
                      ...manualForm.lines,
                      { accountId: "", description: "", debit: "0", credit: "0" },
                    ],
                  })
                }
                className="font-semibold text-sky-700 hover:underline dark:text-sky-400"
              >
                + Tambah Baris
              </button>
            </div>

            {manualForm.lines.map((ln, idx) => (
              <div
                key={idx}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Akun Buku Besar #{idx + 1}
                    </label>
                    <select
                      required
                      value={ln.accountId}
                      onChange={(e) =>
                        setManualForm({
                          ...manualForm,
                          lines: manualForm.lines.map((r, i) =>
                            i === idx ? { ...r, accountId: e.target.value } : r,
                          ),
                        })
                      }
                      className="input-field text-xs"
                    >
                      <option value="">Pilih Akun...</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} - {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {manualForm.lines.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setManualForm({
                          ...manualForm,
                          lines: manualForm.lines.filter((_, i) => i !== idx),
                        })
                      }
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-200 text-rose-500 hover:bg-rose-50 dark:border-rose-900/50 dark:hover:bg-rose-950/40"
                      title="Hapus baris"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Debit (Rp)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="0"
                      value={ln.debit}
                      onChange={(e) =>
                        setManualForm({
                          ...manualForm,
                          lines: manualForm.lines.map((r, i) =>
                            i === idx ? { ...r, debit: e.target.value, credit: "0" } : r,
                          ),
                        })
                      }
                      className="input-field text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      Kredit (Rp)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="0"
                      value={ln.credit}
                      onChange={(e) =>
                        setManualForm({
                          ...manualForm,
                          lines: manualForm.lines.map((r, i) =>
                            i === idx ? { ...r, credit: e.target.value, debit: "0" } : r,
                          ),
                        })
                      }
                      className="input-field text-xs"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 font-semibold dark:bg-slate-800">
            <span className="tabular-nums">
              Debit: {formatRupiah(totalDebit)} | Kredit: {formatRupiah(totalCredit)}
            </span>
            <StatusBadge variant={isBalanced ? "success" : "danger"}>
              {isBalanced ? "Seimbang" : "Belum Seimbang"}
            </StatusBadge>
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setShowManualModal(false)}
              className="btn-secondary"
            >
              Batal
            </button>
            <button type="submit" disabled={!isBalanced} className="btn-primary">
              Posting Jurnal
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Tutup Buku Periode */}
      <Modal
        open={showClosePeriodModal}
        onClose={() => setShowClosePeriodModal(false)}
        title="Tutup Buku Periode Akuntansi & Jurnal Penutup"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleClosePeriod} className="space-y-3.5 text-xs">
          <p className="text-slate-600 dark:text-slate-300">
            Menutup periode akan membuat <strong>Jurnal Penutup</strong> otomatis ke Laba Ditahan serta mengunci transaksi baru pada rentang tanggal tersebut.
          </p>
          <div>
            <label className="mb-1 block font-semibold">Nama Periode *</label>
            <input
              required
              value={periodForm.name}
              onChange={(e) => setPeriodForm({ ...periodForm, name: e.target.value })}
              className="input-field"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold">Tanggal Mulai *</label>
              <input
                type="date"
                required
                value={periodForm.startDate}
                onChange={(e) => setPeriodForm({ ...periodForm, startDate: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Tanggal Akhir *</label>
              <input
                type="date"
                required
                value={periodForm.endDate}
                onChange={(e) => setPeriodForm({ ...periodForm, endDate: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setShowClosePeriodModal(false)}
              className="btn-secondary"
            >
              Batal
            </button>
            <button type="submit" className="btn-danger">
              Konfirmasi Tutup Buku
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmReversalModal
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={`Balik Jurnal ${reverseTarget?.entryNumber ?? ""}`}
        description="Jurnal terposting tidak dihapus, melainkan dikoreksi dengan entri baru bertipe Jurnal Pembalik (Reversal) yang membalik nilai Debit dan Kredit secara presisi."
        onConfirm={handleReverse}
      />
    </div>
  );
}
