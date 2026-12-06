"use client";

import { Plus, RotateCcw, ShoppingBag, Trash2 } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { useAppUi } from "@/components/providers";
import {
  ConfirmReversalModal,
  JournalBadgeButton,
  JournalPreviewModal,
  PageHeader,
  StatusBadge,
} from "@/components/ui/common";
import type { CashAccount, Ingredient, Product, Unit } from "@/lib/types/domain";
import { formatDateId, formatRupiah, todayIsoDate } from "@/lib/utils/format";

interface PurchaseRow {
  id: string;
  invoiceNumber: string;
  supplierInvoiceRef: string;
  transactionDate: string;
  supplierName: string;
  paymentMethod: string;
  totalAmount: number;
  status: string;
  journalNumber: string;
  items: Array<{
    id: string;
    itemName: string;
    quantity: number;
    unitSymbol: string;
    baseQuantity: number;
    netSubtotal: number;
  }>;
}

export default function PembelianPage() {
  const { notify } = useAppUi();
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [fgProducts, setFgProducts] = useState<Product[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string }>>([]);
  const [cashAccounts, setCashAccounts] = useState<CashAccount[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [txDate, setTxDate] = useState(todayIsoDate());
  const [supplierId, setSupplierId] = useState("");
  const [supplierRef, setSupplierRef] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER" | "CREDIT">("CASH");
  const [cashAccountId, setCashAccountId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [taxRate, setTaxRate] = useState("0");
  const [lines, setLines] = useState<
    Array<{
      itemType: "INGREDIENT" | "PRODUCT";
      itemId: string;
      purchaseUnitId: string;
      quantity: string;
      unitPrice: string;
    }>
  >([
    {
      itemType: "INGREDIENT",
      itemId: "",
      purchaseUnitId: "",
      quantity: "1",
      unitPrice: "0",
    },
  ]);

  const [previewJournal, setPreviewJournal] = useState<string | null>(null);
  const [reverseTarget, setReverseTarget] = useState<PurchaseRow | null>(null);

  const loadData = useCallback(async () => {
    const [mRes, pRes] = await Promise.all([fetch("/api/master"), fetch("/api/purchases")]);
    if (mRes.ok) {
      const m = await mRes.json();
      setIngredients(m.ingredients ?? []);
      setFgProducts(
        (m.products ?? []).filter((p: Product) => p.inventoryMode === "FINISHED_GOODS"),
      );
      setUnits(m.units ?? []);
      setSuppliers(m.suppliers ?? []);
      setCashAccounts(m.cashAccounts ?? []);
      if (!cashAccountId && m.cashAccounts?.[0]) setCashAccountId(m.cashAccounts[0].id);
      if (!supplierId && m.suppliers?.[0]) setSupplierId(m.suppliers[0].id);
    }
    if (pRes.ok) {
      const p = await pRes.json();
      setPurchases(p.purchases ?? []);
    }
  }, [cashAccountId, supplierId]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const subtotal = lines.reduce(
    (acc, l) => acc + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0),
    0,
  );
  const discNum = Number(discountAmount) || 0;
  const netMerch = Math.max(0, subtotal - discNum);
  const taxNum = Math.round((netMerch * (Number(taxRate) || 0)) / 100);
  const grandTotal = netMerch + taxNum;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transactionDate: txDate,
          supplierId: supplierId || null,
          supplierInvoiceRef: supplierRef,
          paymentMethod,
          cashAccountId: paymentMethod === "CREDIT" ? null : cashAccountId,
          dueDate: paymentMethod === "CREDIT" ? dueDate : null,
          discountAmount: discNum,
          taxRate: Number(taxRate) || 0,
          items: lines.map((l) => ({
            itemType: l.itemType,
            itemId: l.itemId,
            purchaseUnitId: l.purchaseUnitId,
            quantity: Number(l.quantity),
            unitPrice: Number(l.unitPrice),
            discountAmount: 0,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify({ kind: "error", title: "Pembelian gagal disimpan", description: json.error });
        return;
      }
      notify({
        kind: "success",
        title: `Pembelian ${json.invoiceNumber} berhasil dicatat!`,
        description: "Stok rata-rata tertimbang & jurnal pembelian telah diperbarui.",
      });
      setLines([
        { itemType: "INGREDIENT", itemId: "", purchaseUnitId: "", quantity: "1", unitPrice: "0" },
      ]);
      setSupplierRef("");
      setDiscountAmount("0");
      loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReverse = async (reason: string) => {
    if (!reverseTarget) return;
    const res = await fetch(`/api/purchases/${reverseTarget.id}/reverse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason, mode: "RETURNED" }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Retur pembelian ditolak", description: json.error });
      return;
    }
    notify({
      kind: "success",
      title: `Pembelian ${reverseTarget.invoiceNumber} diretur`,
      description: `Jurnal pembalik ${json.reversalJournalNumber} berhasil dibuat.`,
    });
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pembelian Bahan Baku & Barang"
        subtitle="Mencatat faktur pemasok, konversi satuan otomatis ke stok dasar, perhitungan Moving Weighted Average, dan utang usaha."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <form onSubmit={handleSubmit} className="card-surface space-y-4 p-5 xl:col-span-5">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <ShoppingBag className="h-4 w-4 text-[#0f2942] dark:text-sky-400" />
            <h2 className="text-sm font-bold">Catat Pembelian Baru</h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Tanggal Pembelian *</label>
              <input
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">No. Faktur Pemasok</label>
              <input
                placeholder="FKT-SUP-001"
                value={supplierRef}
                onChange={(e) => setSupplierRef(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Pemasok</label>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="input-field"
            >
              <option value="">Pemasok Umum</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold">Rincian Barang / Bahan Dibeli *</label>
              <button
                type="button"
                onClick={() =>
                  setLines([
                    ...lines,
                    {
                      itemType: "INGREDIENT",
                      itemId: "",
                      purchaseUnitId: "",
                      quantity: "1",
                      unitPrice: "0",
                    },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Item</span>
              </button>
            </div>

            {lines.map((line, idx) => (
              <div
                key={idx}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-4">
                    <select
                      value={line.itemType}
                      onChange={(e) =>
                        setLines(
                          lines.map((l, i) =>
                            i === idx
                              ? {
                                  ...l,
                                  itemType: e.target.value as "INGREDIENT" | "PRODUCT",
                                  itemId: "",
                                }
                              : l,
                          ),
                        )
                      }
                      className="input-field text-xs"
                    >
                      <option value="INGREDIENT">Bahan Baku</option>
                      <option value="PRODUCT">Barang Jadi</option>
                    </select>
                  </div>
                  <div className="col-span-7">
                    <select
                      required
                      value={line.itemId}
                      onChange={(e) => {
                        const val = e.target.value;
                        const defaultUnit =
                          line.itemType === "INGREDIENT"
                            ? ingredients.find((x) => x.id === val)?.unitId
                            : fgProducts.find((x) => x.id === val)?.unitId;
                        setLines(
                          lines.map((l, i) =>
                            i === idx
                              ? {
                                  ...l,
                                  itemId: val,
                                  purchaseUnitId: defaultUnit || l.purchaseUnitId,
                                }
                              : l,
                          ),
                        );
                      }}
                      className="input-field text-xs"
                    >
                      <option value="">Pilih Item...</option>
                      {line.itemType === "INGREDIENT"
                        ? ingredients.map((ing) => (
                            <option key={ing.id} value={ing.id}>
                              {ing.name} (Dasar: {ing.unitSymbol})
                            </option>
                          ))
                        : fgProducts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.unitSymbol})
                            </option>
                          ))}
                    </select>
                  </div>
                  <div className="col-span-1 flex items-center justify-center">
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                        className="text-rose-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    step="any"
                    min="0.001"
                    required
                    placeholder="Qty Beli"
                    value={line.quantity}
                    onChange={(e) =>
                      setLines(
                        lines.map((l, i) => (i === idx ? { ...l, quantity: e.target.value } : l)),
                      )
                    }
                    className="input-field text-xs"
                  />
                  <select
                    required
                    value={line.purchaseUnitId}
                    onChange={(e) =>
                      setLines(
                        lines.map((l, i) =>
                          i === idx ? { ...l, purchaseUnitId: e.target.value } : l,
                        ),
                      )
                    }
                    className="input-field text-xs"
                  >
                    <option value="">Satuan Beli...</option>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.symbol}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    placeholder="Harga / Satuan Beli"
                    value={line.unitPrice}
                    onChange={(e) =>
                      setLines(
                        lines.map((l, i) => (i === idx ? { ...l, unitPrice: e.target.value } : l)),
                      )
                    }
                    className="input-field text-xs"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Cara Pembayaran *</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as "CASH" | "TRANSFER" | "CREDIT")}
                className="input-field"
              >
                <option value="CASH">Tunai (Kas)</option>
                <option value="TRANSFER">Transfer Bank</option>
                <option value="CREDIT">Kredit (Utang Usaha)</option>
              </select>
            </div>
            {paymentMethod === "CREDIT" ? (
              <div>
                <label className="mb-1 block text-xs font-semibold">Jatuh Tempo Utang *</label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="input-field"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-semibold">Rekening Pembayar *</label>
                <select
                  required
                  value={cashAccountId}
                  onChange={(e) => setCashAccountId(e.target.value)}
                  className="input-field"
                >
                  {cashAccounts.map((ca) => (
                    <option key={ca.id} value={ca.id}>
                      {ca.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Diskon Pembelian (Rp)</label>
              <input
                type="number"
                min="0"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Pajak Opsional (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3.5 text-sm font-bold dark:bg-slate-800/70">
            <span>Total Faktur Pembelian</span>
            <span className="tabular-nums">{formatRupiah(grandTotal)}</span>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
            {submitting ? "Memproses..." : "Simpan Pembelian & Tambah Stok"}
          </button>
        </form>

        {/* Riwayat Pembelian */}
        <div className="card-surface overflow-x-auto p-5 xl:col-span-7">
          <h2 className="mb-4 text-sm font-bold">Riwayat Pembelian Bahan & Barang</h2>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="pb-2.5">No. Pembelian</th>
                <th className="pb-2.5">Pemasok & Metode</th>
                <th className="pb-2.5">Rincian Item</th>
                <th className="pb-2.5 text-right">Total</th>
                <th className="pb-2.5">Jurnal</th>
                <th className="pb-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {purchases.map((p) => (
                <tr key={p.id}>
                  <td className="py-3">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {p.invoiceNumber}
                    </p>
                    <p className="text-[11px] text-slate-500">{formatDateId(p.transactionDate)}</p>
                  </td>
                  <td className="py-3">
                    <p className="font-medium">{p.supplierName}</p>
                    <StatusBadge variant={p.status === "COMPLETED" ? "info" : "warning"}>
                      {p.paymentMethod} • {p.status}
                    </StatusBadge>
                  </td>
                  <td className="py-3 text-slate-600 dark:text-slate-400">
                    {p.items.map((it) => `${it.itemName} (${it.quantity} ${it.unitSymbol})`).join(", ")}
                  </td>
                  <td className="py-3 text-right font-bold tabular-nums">
                    {formatRupiah(p.totalAmount)}
                  </td>
                  <td className="py-3">
                    <JournalBadgeButton
                      journalNumber={p.journalNumber}
                      onClick={setPreviewJournal}
                    />
                  </td>
                  <td className="py-3 text-right">
                    {p.status === "COMPLETED" && (
                      <button
                        type="button"
                        onClick={() => setReverseTarget(p)}
                        className="rounded border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50"
                        title="Retur Pembelian"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {purchases.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Belum ada transaksi pembelian bahan baku.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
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
        title={`Retur Pembelian ${reverseTarget?.invoiceNumber ?? ""}`}
        description="Stok yang dibeli akan dikurangi kembali dari gudang (wajib belum terpakai) dan jurnal pembelian akan dibalik secara otomatis."
        confirmLabel="Proses Retur Pembelian"
        onConfirm={handleConfirmReverse}
      />
    </div>
  );
}
