"use client";

import { Boxes, ClipboardCheck } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { useAppUi } from "@/components/providers";
import {
  JournalBadgeButton,
  JournalPreviewModal,
  PageHeader,
  StatCard,
  StatusBadge,
} from "@/components/ui/common";
import { formatDateId, formatQuantity, formatRupiah, todayIsoDate } from "@/lib/utils/format";

export default function PersediaanPage() {
  const { notify } = useAppUi();
  const [data, setData] = useState<{
    summary: {
      rawMaterialTotalValue: number;
      finishedGoodsTotalValue: number;
      totalInventoryValue: number;
      lowStockIngredientsCount: number;
      lowStockProductsCount: number;
    };
    ingredients: Array<Record<string, unknown>>;
    finishedProducts: Array<Record<string, unknown>>;
    movements: Array<Record<string, unknown>>;
    adjustments: Array<Record<string, unknown>>;
  } | null>(null);

  const [movementFilter, setMovementFilter] = useState("ALL");
  const [previewJournal, setPreviewJournal] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [adjForm, setAdjForm] = useState({
    adjustmentDate: todayIsoDate(),
    itemType: "INGREDIENT",
    itemId: "",
    adjustmentType: "OPENING_STOCK",
    quantity: "",
    unitCost: "",
    reasonCategory: "STOK_AWAL",
    notes: "",
  });

  const loadInventory = useCallback(async () => {
    const res = await fetch(`/api/inventory?movementType=${movementFilter}`);
    if (res.ok) {
      const json = await res.json();
      setData(json);
    }
  }, [movementFilter]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadInventory();
    });
  }, [loadInventory]);

  const handleAdjustmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...adjForm,
          quantity: Number(adjForm.quantity),
          unitCost: adjForm.unitCost ? Number(adjForm.unitCost) : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify({ kind: "error", title: "Penyesuaian stok gagal", description: json.error });
        return;
      }
      notify({
        kind: "success",
        title: `Penyesuaian ${json.adjustmentNumber} tercatat`,
        description: `Jurnal ${json.journalNumber} telah diposting otomatis.`,
      });
      setAdjForm((f) => ({ ...f, quantity: "", unitCost: "", notes: "" }));
      loadInventory();
    } finally {
      setSubmitting(false);
    }
  };

  const fgOnly = (data?.finishedProducts ?? []).filter(
    (p) => p.inventoryMode === "FINISHED_GOODS",
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Persediaan & Inventaris (Moving Weighted Average)"
        subtitle="Pantau stok bahan baku, produk barang jadi, nilai perolehan rata-rata tertimbang bergerak, penyesuaian opname, dan riwayat mutasi."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Total Nilai Persediaan"
          value={formatRupiah(data?.summary.totalInventoryValue)}
          hint="Terekonsiliasi dengan Neraca"
          tone="navy"
          icon={<Boxes className="h-4 w-4" />}
        />
        <StatCard
          label="Nilai Bahan Baku (1-1400)"
          value={formatRupiah(data?.summary.rawMaterialTotalValue)}
          hint={`${data?.summary.lowStockIngredientsCount ?? 0} bahan di bawah stok minimum`}
          tone={(data?.summary.lowStockIngredientsCount ?? 0) > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Nilai Barang Jadi (1-1500)"
          value={formatRupiah(data?.summary.finishedGoodsTotalValue)}
          hint={`${data?.summary.lowStockProductsCount ?? 0} barang jadi di bawah stok minimum`}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Form Penyesuaian Stok Wajib Alasan */}
        <form
          onSubmit={handleAdjustmentSubmit}
          className="card-surface space-y-3.5 p-5 xl:col-span-4"
        >
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <ClipboardCheck className="h-4 w-4 text-[#0f2942] dark:text-sky-400" />
            <h2 className="text-sm font-bold">Penyesuaian Stok / Saldo Awal</h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Tanggal *</label>
              <input
                type="date"
                required
                value={adjForm.adjustmentDate}
                onChange={(e) => setAdjForm({ ...adjForm, adjustmentDate: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Jenis Barang *</label>
              <select
                value={adjForm.itemType}
                onChange={(e) =>
                  setAdjForm({ ...adjForm, itemType: e.target.value, itemId: "" })
                }
                className="input-field"
              >
                <option value="INGREDIENT">Bahan Baku</option>
                <option value="PRODUCT">Barang Jadi</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Pilih Bahan / Produk *</label>
            <select
              required
              value={adjForm.itemId}
              onChange={(e) => setAdjForm({ ...adjForm, itemId: e.target.value })}
              className="input-field"
            >
              <option value="">Pilih Item...</option>
              {adjForm.itemType === "INGREDIENT"
                ? data?.ingredients.map((i) => (
                    <option key={String(i.id)} value={String(i.id)}>
                      {String(i.name)} (Stok: {formatQuantity(Number(i.currentStock))}{" "}
                      {String(i.unitSymbol)})
                    </option>
                  ))
                : fgOnly.map((p) => (
                    <option key={String(p.id)} value={String(p.id)}>
                      {String(p.name)} (Stok: {formatQuantity(Number(p.currentStock))}{" "}
                      {String(p.unitSymbol)})
                    </option>
                  ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Arah Penyesuaian *</label>
              <select
                value={adjForm.adjustmentType}
                onChange={(e) => {
                  const val = e.target.value;
                  setAdjForm({
                    ...adjForm,
                    adjustmentType: val,
                    reasonCategory:
                      val === "OPENING_STOCK"
                        ? "STOK_AWAL"
                        : val === "DECREASE"
                          ? "BAHAN_RUSAK_BASI"
                          : "SELISIH_OPNAME",
                  });
                }}
                className="input-field"
              >
                <option value="OPENING_STOCK">Saldo Stok Awal (+)</option>
                <option value="INCREASE">Koreksi Stok Masuk (+)</option>
                <option value="DECREASE">Stok Keluar / Rusak (-)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Kategori Alasan *</label>
              <select
                value={adjForm.reasonCategory}
                onChange={(e) => setAdjForm({ ...adjForm, reasonCategory: e.target.value })}
                className="input-field"
              >
                <option value="STOK_AWAL">Stok Awal Usaha</option>
                <option value="SELISIH_OPNAME">Selisih Stok Opname</option>
                <option value="BAHAN_RUSAK_BASI">Bahan Rusak / Basi</option>
                <option value="PENYUSUTAN_TAKARAN">Penyusutan Takaran</option>
                <option value="KOREKSI_INPUT">Koreksi Input</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Kuantitas *</label>
              <input
                type="number"
                step="any"
                min="0.001"
                required
                placeholder="Contoh: 1000"
                value={adjForm.quantity}
                onChange={(e) => setAdjForm({ ...adjForm, quantity: e.target.value })}
                className="input-field"
              />
            </div>
            {adjForm.adjustmentType !== "DECREASE" && (
              <div>
                <label className="mb-1 block text-xs font-semibold">Harga Satuan (Rp) *</label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  placeholder="Harga perolehan"
                  value={adjForm.unitCost}
                  onChange={(e) => setAdjForm({ ...adjForm, unitCost: e.target.value })}
                  className="input-field"
                />
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">
              Keterangan / Alasan Lengkap (Wajib Audit) *
            </label>
            <textarea
              required
              minLength={3}
              rows={2}
              placeholder="Jelaskan sumber stok awal atau hasil pemeriksaan stok opname..."
              value={adjForm.notes}
              onChange={(e) => setAdjForm({ ...adjForm, notes: e.target.value })}
              className="input-field"
            />
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            {submitting ? "Memposting..." : "Simpan Penyesuaian & Buat Jurnal"}
          </button>
        </form>

        {/* Tabel Stok Bahan Baku & Barang Jadi */}
        <div className="space-y-5 xl:col-span-8">
          <div className="card-surface overflow-x-auto p-5">
            <h2 className="mb-3 text-sm font-bold">Daftar Persediaan Bahan Baku</h2>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="pb-2">Bahan Baku</th>
                  <th className="pb-2 text-right">Stok Tersedia</th>
                  <th className="pb-2 text-right">Stok Min</th>
                  <th className="pb-2 text-right">HPP Rata-Rata</th>
                  <th className="pb-2 text-right">Nilai Persediaan</th>
                  <th className="pb-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data?.ingredients.map((i) => (
                  <tr key={String(i.id)}>
                    <td className="py-2.5">
                      <p className="font-semibold">{String(i.name)}</p>
                      <p className="text-[11px] text-slate-500">{String(i.code)}</p>
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums">
                      {formatQuantity(Number(i.currentStock))} {String(i.unitSymbol)}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      {formatQuantity(Number(i.minStock))} {String(i.unitSymbol)}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      {formatRupiah(Number(i.avgCost), true)}
                    </td>
                    <td className="py-2.5 text-right font-bold tabular-nums">
                      {formatRupiah(Number(i.totalValue))}
                    </td>
                    <td className="py-2.5 text-center">
                      <StatusBadge variant={i.isLowStock ? "warning" : "success"}>
                        {i.isLowStock ? "Stok Rendah" : "Aman"}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
                {data?.ingredients.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      Belum ada bahan baku.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="card-surface overflow-x-auto p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold">Riwayat Lengkap Pergerakan Stok</h2>
              <select
                value={movementFilter}
                onChange={(e) => setMovementFilter(e.target.value)}
                className="input-field w-auto py-1 text-xs"
              >
                <option value="ALL">Semua Mutasi</option>
                <option value="IN">Stok Masuk (Pembelian / Produksi / Retur)</option>
                <option value="OUT">Stok Keluar (Penjualan / Pemakaian Resep)</option>
                <option value="ADJUSTMENT_IN">Penyesuaian Masuk / Stok Awal</option>
                <option value="ADJUSTMENT_OUT">Penyesuaian Keluar / Rusak</option>
              </select>
            </div>

            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="pb-2">Tanggal & Ref</th>
                  <th className="pb-2">Item</th>
                  <th className="pb-2">Tipe</th>
                  <th className="pb-2 text-right">Mutasi Qty</th>
                  <th className="pb-2 text-right">Saldo Stok</th>
                  <th className="pb-2 text-right">Nilai (Rp)</th>
                  <th className="pb-2">Alasan / Sumber</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data?.movements.map((m) => {
                  const isIn = String(m.movementType).includes("IN");
                  return (
                    <tr key={String(m.id)}>
                      <td className="py-2.5 whitespace-nowrap">
                        <p className="font-semibold">{String(m.referenceNumber)}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateId(String(m.movementDate))}
                        </p>
                      </td>
                      <td className="py-2.5 font-medium">{String(m.itemName)}</td>
                      <td className="py-2.5">
                        <StatusBadge variant={isIn ? "success" : "warning"}>
                          {String(m.movementType)}
                        </StatusBadge>
                      </td>
                      <td className="py-2.5 text-right font-semibold tabular-nums">
                        {isIn ? "+" : "-"}
                        {formatQuantity(Number(m.quantity))} {String(m.unitSymbol)}
                      </td>
                      <td className="py-2.5 text-right text-slate-600 tabular-nums dark:text-slate-300">
                        {formatQuantity(Number(m.qtyBefore))} →{" "}
                        <strong>{formatQuantity(Number(m.qtyAfter))}</strong>
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatRupiah(Number(m.totalCost))}
                      </td>
                      <td className="max-w-xs truncate py-2.5 text-slate-500">
                        {String(m.reason)}
                      </td>
                    </tr>
                  );
                })}
                {data?.movements.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Belum ada riwayat pergerakan stok.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {data && data.adjustments.length > 0 && (
            <div className="card-surface overflow-x-auto p-5">
              <h2 className="mb-3 text-sm font-bold">Dokumen Penyesuaian Stok & Jurnal</h2>
              <div className="flex flex-wrap gap-2">
                {data.adjustments.map((a) => (
                  <div
                    key={String(a.id)}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                  >
                    <span className="font-semibold">{String(a.adjustmentNumber)}</span>
                    <span className="text-slate-500">{String(a.itemName)}</span>
                    <JournalBadgeButton
                      journalNumber={String(a.journalNumber)}
                      onClick={setPreviewJournal}
                    />
                  </div>
                ))}
              </div>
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
