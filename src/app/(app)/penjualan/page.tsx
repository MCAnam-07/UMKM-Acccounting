"use client";

import { Plus, Printer, RotateCcw, Search, ShoppingCart, Trash2 } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { useAppUi } from "@/components/providers";
import {
  ConfirmReversalModal,
  JournalBadgeButton,
  JournalPreviewModal,
  PageHeader,
  SaleReceiptModal,
  StatusBadge,
} from "@/components/ui/common";
import { enqueueOfflineMutation } from "@/lib/pwa/offline-queue";
import type { CashAccount, Product } from "@/lib/types/domain";
import {
  formatDateId,
  formatDocumentStatusLabel,
  formatPaymentMethodLabel,
  formatRupiah,
  todayIsoDate,
} from "@/lib/utils/format";

interface SaleRow {
  id: string;
  invoiceNumber: string;
  transactionDate: string;
  customerName: string;
  paymentMethod: string;
  subtotal: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  totalCogs: number;
  grossProfit: number;
  status: string;
  journalNumber: string;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    unitSymbol: string;
    quantity: number;
    unitPrice: number;
    discountAmount: number;
    lineSubtotal: number;
    lineCogs: number;
  }>;
}

export default function PenjualanPage() {
  const { notify, isOnline } = useAppUi();
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Array<{ id: string; name: string }>>([]);
  const [cashAccounts, setCashAccounts] = useState<CashAccount[]>([]);
  const [businessName, setBusinessName] = useState("Usaha UMKM");
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [txDate, setTxDate] = useState(todayIsoDate());
  const [customerId, setCustomerId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER" | "CREDIT">("CASH");
  const [cashAccountId, setCashAccountId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [taxRate, setTaxRate] = useState("0");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Array<{ productId: string; quantity: string; unitPrice: string }>>([
    { productId: "", quantity: "1", unitPrice: "0" },
  ]);

  const [previewJournal, setPreviewJournal] = useState<string | null>(null);
  const [receiptSale, setReceiptSale] = useState<SaleRow | null>(null);
  const [reverseTarget, setReverseTarget] = useState<SaleRow | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, sRes, meRes] = await Promise.all([
        fetch("/api/master"),
        fetch(`/api/sales?search=${encodeURIComponent(search)}`),
        fetch("/api/auth/me"),
      ]);
      if (mRes.ok) {
        const m = await mRes.json();
        setProducts(m.products ?? []);
        setCustomers(m.customers ?? []);
        setCashAccounts(m.cashAccounts ?? []);
        if (!cashAccountId && m.cashAccounts?.[0]) {
          setCashAccountId(m.cashAccounts[0].id);
        }
        if (!customerId && m.customers?.[0]) {
          setCustomerId(m.customers[0].id);
        }
      }
      if (sRes.ok) {
        const s = await sRes.json();
        setSales(s.sales ?? []);
      }
      if (meRes.ok) {
        const me = await meRes.json();
        setBusinessName(me.profile?.businessName || "Usaha UMKM");
        if (me.settings?.taxEnabled && taxRate === "0") {
          setTaxRate(String(me.settings.defaultTaxRate ?? 0));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [cashAccountId, customerId, search, taxRate]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadData();
    });
  }, [loadData]);

  const handleProductChange = (idx: number, pid: string) => {
    const prod = products.find((p) => p.id === pid);
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? {
              ...l,
              productId: pid,
              unitPrice: prod ? String(prod.sellingPrice) : "0",
            }
          : l,
      ),
    );
  };

  const subtotal = lines.reduce(
    (acc, l) => acc + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0),
    0,
  );
  const estCogs = lines.reduce((acc, l) => {
    const prod = products.find((p) => p.id === l.productId);
    const unitCogs = prod ? Number(prod.estimatedHpp ?? prod.avgCost ?? 0) : 0;
    return acc + (Number(l.quantity) || 0) * unitCogs;
  }, 0);
  const discNum = Number(discountAmount) || 0;
  const netAfterDisc = Math.max(0, subtotal - discNum);
  const taxNum = Math.round((netAfterDisc * (Number(taxRate) || 0)) / 100);
  const grandTotal = netAfterDisc + taxNum;

  const handleCreateSale = async (e: React.FormEvent) => {
    e.preventDefault();
    const validLines = lines.filter((l) => l.productId && Number(l.quantity) > 0);
    if (validLines.length === 0) {
      notify({ kind: "error", title: "Pilih minimal 1 produk penjualan." });
      return;
    }

    const payload = {
      transactionDate: txDate,
      customerId: customerId || null,
      paymentMethod,
      cashAccountId: paymentMethod === "CREDIT" ? null : cashAccountId,
      dueDate: paymentMethod === "CREDIT" ? dueDate : null,
      discountAmount: discNum,
      taxRate: Number(taxRate) || 0,
      notes,
      items: validLines.map((l) => ({
        productId: l.productId,
        quantity: Number(l.quantity),
        unitPrice: Number(l.unitPrice),
        discountAmount: 0,
      })),
    };

    if (!isOnline) {
      await enqueueOfflineMutation({
        endpoint: "/api/sales",
        method: "POST",
        payload,
        label: `Penjualan Rp ${grandTotal}`,
      });
      notify({
        kind: "info",
        title: "Disimpan ke Antrean Offline",
        description: "Transaksi akan otomatis disinkronkan saat koneksi aktif kembali.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        notify({ kind: "error", title: "Penjualan ditolak", description: json.error });
        return;
      }
      notify({
        kind: "success",
        title: `Penjualan ${json.invoiceNumber} berhasil diposting!`,
        description: `Total: ${formatRupiah(json.totalAmount)} | HPP: ${formatRupiah(json.totalCogs)}`,
      });
      setLines([{ productId: "", quantity: "1", unitPrice: "0" }]);
      setDiscountAmount("0");
      setNotes("");
      loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReverse = async (reason: string) => {
    if (!reverseTarget) return;
    const res = await fetch(`/api/sales/${reverseTarget.id}/reverse`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason, mode: "RETURNED" }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Gagal meretur penjualan", description: json.error });
      return;
    }
    notify({
      kind: "success",
      title: `Penjualan ${reverseTarget.invoiceNumber} diretur`,
      description: `Jurnal pembalik ${json.reversalJournalNumber} & stok telah dikembalikan.`,
    });
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Penjualan & Kasir Terintegrasi"
        subtitle="Mencatat pendapatan akrual, memotong bahan baku resep / barang jadi, menghitung HPP, dan memposting jurnal otomatis."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Form Kasir Penjualan */}
        <form onSubmit={handleCreateSale} className="card-surface space-y-4 p-4 sm:p-5 xl:col-span-5">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <ShoppingCart className="h-4 w-4 text-[#0f2942] dark:text-sky-400" />
            <h2 className="text-sm font-bold">Tambah Transaksi Penjualan</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Tanggal Transaksi *</label>
              <input
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Pelanggan</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="input-field"
              >
                <option value="">Pelanggan Umum</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Item Keranjang — clean labeled 2-row cards so Qty & Harga never clip on HP or PC */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold">Daftar Menu / Produk Terjual *</label>
              <button
                type="button"
                onClick={() =>
                  setLines([...lines, { productId: "", quantity: "1", unitPrice: "0" }])
                }
                className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Baris</span>
              </button>
            </div>

            {lines.map((line, idx) => (
              <div
                key={idx}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Menu / Produk #{idx + 1}
                    </label>
                    <select
                      required
                      value={line.productId}
                      onChange={(e) => handleProductChange(idx, e.target.value)}
                      className="input-field text-xs"
                    >
                      <option value="">Pilih Menu / Produk...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatRupiah(p.sellingPrice)})
                        </option>
                      ))}
                    </select>
                  </div>
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                      className="mb-1 shrink-0 rounded-lg border border-rose-200 p-2 text-rose-500 hover:bg-rose-50 hover:text-rose-700 dark:border-rose-900/50"
                      aria-label="Hapus item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Kuantitas (Qty)
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      required
                      placeholder="1"
                      value={line.quantity}
                      onChange={(e) =>
                        setLines(
                          lines.map((l, i) => (i === idx ? { ...l, quantity: e.target.value } : l)),
                        )
                      }
                      className="input-field text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Harga Satuan (Rp)
                    </label>
                    <input
                      type="number"
                      min="0"
                      required
                      placeholder="0"
                      value={line.unitPrice}
                      onChange={(e) =>
                        setLines(
                          lines.map((l, i) => (i === idx ? { ...l, unitPrice: e.target.value } : l)),
                        )
                      }
                      className="input-field text-xs tabular-nums"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Metode Pembayaran *</label>
              <select
                value={paymentMethod}
                onChange={(e) => {
                  const val = e.target.value as "CASH" | "TRANSFER" | "CREDIT";
                  setPaymentMethod(val);
                  if (val === "CASH") {
                    const c = cashAccounts.find((x) => x.accountType === "CASH");
                    if (c) setCashAccountId(c.id);
                  } else if (val === "TRANSFER") {
                    const b = cashAccounts.find((x) => x.accountType !== "CASH");
                    if (b) setCashAccountId(b.id);
                  }
                }}
                className="input-field"
              >
                <option value="CASH">Tunai (Kas)</option>
                <option value="TRANSFER">Transfer Bank / QRIS</option>
                <option value="CREDIT">Kredit (Piutang)</option>
              </select>
            </div>

            {paymentMethod === "CREDIT" ? (
              <div>
                <label className="mb-1 block text-xs font-semibold">Jatuh Tempo Piutang *</label>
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
                <label className="mb-1 block text-xs font-semibold">Rekening Penerima *</label>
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Potongan / Diskon (Rp)</label>
              <input
                type="number"
                min="0"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="input-field tabular-nums"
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
                className="input-field tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Catatan Transaksi (Opsional)</label>
            <input
              placeholder="Contoh: Pesanan bungkus / tanpa sambal"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="input-field"
            />
          </div>

          {/* Live Financial Summary Box */}
          <div className="space-y-1.5 rounded-xl bg-slate-50 p-3.5 text-xs dark:bg-slate-800/70">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Subtotal Penjualan</span>
              <span className="font-medium tabular-nums">{formatRupiah(subtotal)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Estimasi HPP Bahan / Produk</span>
              <span className="font-medium text-amber-700 tabular-nums dark:text-amber-400">
                {formatRupiah(estCogs)}
              </span>
            </div>
            {discNum > 0 && (
              <div className="flex justify-between gap-2 text-amber-600">
                <span>Diskon</span>
                <span className="tabular-nums">-{formatRupiah(discNum)}</span>
              </div>
            )}
            {taxNum > 0 && (
              <div className="flex justify-between gap-2">
                <span>Pajak ({taxRate}%)</span>
                <span className="tabular-nums">{formatRupiah(taxNum)}</span>
              </div>
            )}
            <div className="flex justify-between gap-2 border-t border-slate-200 pt-2 text-sm font-bold dark:border-slate-700">
              <span>Total Tagihan</span>
              <span className="text-emerald-700 tabular-nums dark:text-emerald-400">
                {formatRupiah(grandTotal)}
              </span>
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
            <ShoppingCart className="h-4 w-4" />
            <span>{submitting ? "Memposting Transaksi & Jurnal..." : "Simpan & Posting Penjualan"}</span>
          </button>
        </form>

        {/* Riwayat Penjualan */}
        <div className="card-surface p-4 sm:p-5 xl:col-span-7">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-bold">Riwayat Transaksi Penjualan</h2>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                placeholder="Cari nota atau pelanggan..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="input-field pl-9 text-xs"
              />
            </div>
          </div>

          {loading ? (
            <p className="py-10 text-center text-xs text-slate-500">Memuat riwayat penjualan...</p>
          ) : sales.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center text-xs text-slate-500 dark:border-slate-800">
              Belum ada transaksi penjualan tercatat.
            </p>
          ) : (
            <div className="table-wrapper">
              <table className="data-table min-w-[660px]">
                <thead>
                  <tr>
                    <th>Nota &amp; Tanggal</th>
                    <th>Pelanggan &amp; Metode</th>
                    <th className="text-right">Total &amp; HPP</th>
                    <th>Jurnal</th>
                    <th>Status</th>
                    <th className="text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((s) => (
                    <tr key={s.id}>
                      <td className="whitespace-nowrap">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {s.invoiceNumber}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateId(s.transactionDate)}
                        </p>
                      </td>
                      <td>
                        <p className="font-medium">{s.customerName}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatPaymentMethodLabel(s.paymentMethod)}
                        </p>
                      </td>
                      <td className="text-right whitespace-nowrap tabular-nums">
                        <p className="font-bold">{formatRupiah(s.totalAmount)}</p>
                        <p className="text-[11px] text-slate-500">HPP: {formatRupiah(s.totalCogs)}</p>
                      </td>
                      <td>
                        <JournalBadgeButton
                          journalNumber={s.journalNumber}
                          onClick={setPreviewJournal}
                        />
                      </td>
                      <td>
                        <StatusBadge
                          variant={s.status === "COMPLETED" ? "success" : "warning"}
                        >
                          {formatDocumentStatusLabel(s.status)}
                        </StatusBadge>
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setReceiptSale(s)}
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                            title="Cetak / Lihat Struk"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          {s.status === "COMPLETED" && (
                            <button
                              type="button"
                              onClick={() => setReverseTarget(s)}
                              className="rounded border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400"
                              title="Pembatalan / Retur Penjualan"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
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

      <SaleReceiptModal
        sale={receiptSale}
        businessName={businessName}
        onClose={() => setReceiptSale(null)}
      />

      <ConfirmReversalModal
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={`Retur / Batalkan Penjualan ${reverseTarget?.invoiceNumber ?? ""}`}
        description="Sistem akan membuat Jurnal Pembalik otomatis, mengembalikan stok bahan baku/produk sesuai harga pokok asal, dan membatalkan piutang terkait jika belum lunas."
        confirmLabel="Proses Retur Penjualan"
        onConfirm={handleConfirmReverse}
      />
    </div>
  );
}
