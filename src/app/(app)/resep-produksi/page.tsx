"use client";

import { ChefHat, Factory, Info, Plus, Trash2 } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { useAppUi } from "@/components/providers";
import {
  JournalBadgeButton,
  JournalPreviewModal,
  PageHeader,
  StatusBadge,
} from "@/components/ui/common";
import type { CashAccount, Ingredient, Product, Unit } from "@/lib/types/domain";
import {
  formatDateId,
  formatInventoryModeLabel,
  formatPercent,
  formatQuantity,
  formatRupiah,
  todayIsoDate,
} from "@/lib/utils/format";

export default function ResepProduksiPage() {
  const { notify } = useAppUi();
  const [products, setProducts] = useState<Product[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [cashAccounts, setCashAccounts] = useState<CashAccount[]>([]);
  const [recipes, setRecipes] = useState<Array<Record<string, unknown>>>([]);
  const [batches, setBatches] = useState<Array<Record<string, unknown>>>([]);
  const [previewJournal, setPreviewJournal] = useState<string | null>(null);

  const [recipeForm, setRecipeForm] = useState({
    productId: "",
    name: "",
    yieldQty: "1",
    overheadCost: "0",
    notes: "",
    items: [{ ingredientId: "", quantity: "100", unitId: "" }],
  });

  const [batchForm, setBatchForm] = useState({
    productionDate: todayIsoDate(),
    productId: "",
    batchMultiplier: "1",
    additionalOverhead: "0",
    cashAccountId: "",
    notes: "",
  });

  const loadAll = useCallback(async () => {
    const [mRes, rRes] = await Promise.all([fetch("/api/master"), fetch("/api/recipes")]);
    if (mRes.ok) {
      const m = await mRes.json();
      setProducts(m.products ?? []);
      setIngredients(m.ingredients ?? []);
      setUnits(m.units ?? []);
      setCashAccounts(m.cashAccounts ?? []);
      if (!batchForm.cashAccountId && m.cashAccounts?.[0]) {
        setBatchForm((f) => ({ ...f, cashAccountId: m.cashAccounts[0].id }));
      }
    }
    if (rRes.ok) {
      const r = await rRes.json();
      setRecipes(r.recipes ?? []);
      setBatches(r.batches ?? []);
    }
  }, [batchForm.cashAccountId]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadAll();
    });
  }, [loadAll]);

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/recipes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: recipeForm.productId,
        name: recipeForm.name,
        yieldQty: Number(recipeForm.yieldQty),
        overheadCost: Number(recipeForm.overheadCost) || 0,
        notes: recipeForm.notes,
        items: recipeForm.items.map((it) => ({
          ingredientId: it.ingredientId,
          quantity: Number(it.quantity),
          unitId: it.unitId,
        })),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Gagal menyimpan resep", description: json.error });
      return;
    }
    notify({ kind: "success", title: "Resep & kalkulasi HPP berhasil disimpan!" });
    loadAll();
  };

  const handleRunBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/production", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productionDate: batchForm.productionDate,
        productId: batchForm.productId,
        batchMultiplier: Number(batchForm.batchMultiplier),
        additionalOverhead: Number(batchForm.additionalOverhead) || 0,
        cashAccountId: Number(batchForm.additionalOverhead) > 0 ? batchForm.cashAccountId : null,
        notes: batchForm.notes,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Eksekusi produksi ditolak", description: json.error });
      return;
    }
    notify({
      kind: "success",
      title: `Batch Produksi ${json.batchNumber} selesai!`,
      description: `Menghasilkan ${json.outputQuantity} unit dengan HPP ${formatRupiah(json.unitCost)}/unit.`,
    });
    loadAll();
  };

  const fgProducts = products.filter((p) => p.inventoryMode === "FINISHED_GOODS");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Resep Kuliner & Produksi HPP"
        subtitle="Susun takaran bahan baku per menu (contoh: Ayam Geprek), hitung HPP per porsi otomatis, dan jalankan batch produksi barang jadi."
      />

      {/* Dokumentasi Konsistensi Alur Persediaan */}
      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/75 p-4 text-xs text-slate-700 dark:border-sky-900/60 dark:bg-sky-950/35 dark:text-slate-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
        <div>
          <p className="font-bold text-slate-900 dark:text-slate-100">
            Mekanisme Alur Tunggal Persediaan (Anti Pemotongan Stok Ganda):
          </p>
          <p className="mt-0.5 leading-relaxed">
            1) Menu <strong>Resep Langsung</strong> (masak saat dipesan, misal Ayam Geprek) langsung memotong <em>Bahan Baku</em> sesuai resep ketika <strong>Penjualan</strong> dicatat.{" "}
            2) Produk <strong>Stok Barang Jadi</strong> (produk kemasan) memotong <em>Bahan Baku</em> saat <strong>Batch Produksi</strong> di halaman ini, lalu saat <strong>Penjualan</strong> hanya memotong <em>Stok Barang Jadi</em> tanpa mengurangi bahan baku lagi.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Form Resep & Form Batch Produksi */}
        <div className="space-y-6 xl:col-span-5">
          <form onSubmit={handleSaveRecipe} className="card-surface space-y-3.5 p-4 sm:p-5">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <ChefHat className="h-4 w-4 text-[#0f2942] dark:text-sky-400" />
              <h2 className="text-sm font-bold">Buat / Perbarui Resep Produk</h2>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Pilih Produk / Menu *</label>
              <select
                required
                value={recipeForm.productId}
                onChange={(e) => {
                  const p = products.find((x) => x.id === e.target.value);
                  setRecipeForm({
                    ...recipeForm,
                    productId: e.target.value,
                    name: p ? `Resep ${p.name}` : recipeForm.name,
                  });
                }}
                className="input-field"
              >
                <option value="">Pilih Produk...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatInventoryModeLabel(p.inventoryMode)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Hasil Porsi / Resep *</label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={recipeForm.yieldQty}
                  onChange={(e) => setRecipeForm({ ...recipeForm, yieldQty: e.target.value })}
                  className="input-field tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Overhead Tambahan (Rp)
                </label>
                <input
                  type="number"
                  min="0"
                  value={recipeForm.overheadCost}
                  onChange={(e) => setRecipeForm({ ...recipeForm, overheadCost: e.target.value })}
                  className="input-field tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold">Komposisi Bahan Baku &amp; Takaran *</label>
                <button
                  type="button"
                  onClick={() =>
                    setRecipeForm({
                      ...recipeForm,
                      items: [
                        ...recipeForm.items,
                        { ingredientId: "", quantity: "10", unitId: "" },
                      ],
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Bahan</span>
                </button>
              </div>

              {recipeForm.items.map((it, idx) => (
                <div
                  key={idx}
                  className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <label className="mb-1 block text-[11px] font-medium text-slate-500">
                        Bahan Baku #{idx + 1}
                      </label>
                      <select
                        required
                        value={it.ingredientId}
                        onChange={(e) => {
                          const ing = ingredients.find((x) => x.id === e.target.value);
                          setRecipeForm({
                            ...recipeForm,
                            items: recipeForm.items.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    ingredientId: e.target.value,
                                    unitId: ing?.unitId || row.unitId,
                                  }
                                : row,
                            ),
                          });
                        }}
                        className="input-field text-xs"
                      >
                        <option value="">Pilih Bahan Baku...</option>
                        {ingredients.map((ing) => (
                          <option key={ing.id} value={ing.id}>
                            {ing.name} ({ing.unitSymbol})
                          </option>
                        ))}
                      </select>
                    </div>
                    {recipeForm.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setRecipeForm({
                            ...recipeForm,
                            items: recipeForm.items.filter((_, i) => i !== idx),
                          })
                        }
                        className="mb-1 shrink-0 rounded-lg border border-rose-200 p-2 text-rose-500 hover:bg-rose-50 dark:border-rose-900/50"
                        aria-label="Hapus bahan"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-500">
                        Takaran
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0.001"
                        required
                        placeholder="100"
                        value={it.quantity}
                        onChange={(e) =>
                          setRecipeForm({
                            ...recipeForm,
                            items: recipeForm.items.map((row, i) =>
                              i === idx ? { ...row, quantity: e.target.value } : row,
                            ),
                          })
                        }
                        className="input-field text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-500">
                        Satuan
                      </label>
                      <select
                        required
                        value={it.unitId}
                        onChange={(e) =>
                          setRecipeForm({
                            ...recipeForm,
                            items: recipeForm.items.map((row, i) =>
                              i === idx ? { ...row, unitId: e.target.value } : row,
                            ),
                          })
                        }
                        className="input-field text-xs"
                      >
                        <option value="">Satuan...</option>
                        {units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.symbol} ({u.name})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button type="submit" className="btn-primary w-full">
              Simpan Resep &amp; Kalkulasi HPP
            </button>
          </form>

          {/* Form Batch Produksi FINISHED_GOODS */}
          <form onSubmit={handleRunBatch} className="card-surface space-y-3.5 p-4 sm:p-5">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <Factory className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold">Eksekusi Batch Produksi (Barang Jadi)</h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Tanggal Produksi *</label>
                <input
                  type="date"
                  required
                  value={batchForm.productionDate}
                  onChange={(e) =>
                    setBatchForm({ ...batchForm, productionDate: e.target.value })
                  }
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Kelipatan Batch *</label>
                <input
                  type="number"
                  min="0.1"
                  step="any"
                  required
                  value={batchForm.batchMultiplier}
                  onChange={(e) =>
                    setBatchForm({ ...batchForm, batchMultiplier: e.target.value })
                  }
                  className="input-field tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">
                Produk Barang Jadi (Stok Kemasan) *
              </label>
              <select
                required
                value={batchForm.productId}
                onChange={(e) => setBatchForm({ ...batchForm, productId: e.target.value })}
                className="input-field"
              >
                <option value="">Pilih Produk Kemasan / Jadi...</option>
                {fgProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Biaya Tambahan Tunai (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={batchForm.additionalOverhead}
                  onChange={(e) =>
                    setBatchForm({ ...batchForm, additionalOverhead: e.target.value })
                  }
                  className="input-field tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Rekening Kas/Bank</label>
                <select
                  value={batchForm.cashAccountId}
                  onChange={(e) =>
                    setBatchForm({ ...batchForm, cashAccountId: e.target.value })
                  }
                  className="input-field"
                >
                  {cashAccounts.map((ca) => (
                    <option key={ca.id} value={ca.id}>
                      {ca.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button type="submit" className="btn-primary w-full whitespace-normal text-center">
              Jalankan Produksi &amp; Tambah Stok
            </button>
          </form>
        </div>

        {/* Daftar Resep & Kartu Kalkulasi HPP */}
        <div className="space-y-5 xl:col-span-7">
          <div className="card-surface p-4 sm:p-5">
            <h2 className="mb-4 text-sm font-bold">Daftar Resep &amp; Analisis Harga Pokok Produk</h2>
            <div className="space-y-4">
              {recipes.map((r) => {
                const calc = r.calculation as {
                  hppPerUnit: number;
                  sellingPrice: number;
                  grossProfitPerUnit: number;
                  grossMarginPercent: number;
                  maxProduciblePortions: number;
                  lines: Array<{
                    ingredientId: string;
                    ingredientName: string;
                    recipeQuantity: number;
                    recipeUnitSymbol: string;
                    portionLineCost: number;
                  }>;
                };

                return (
                  <div
                    key={String(r.id)}
                    className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {String(r.productName)}
                        </p>
                        <p className="text-xs text-slate-500">
                          Hasil Resep: {formatQuantity(Number(r.yieldQty))} {String(r.productUnit)} •{" "}
                          Estimasi cukup untuk{" "}
                          <strong>{formatQuantity(calc.maxProduciblePortions)} porsi</strong> dari stok saat ini
                        </p>
                      </div>
                      <StatusBadge
                        variant={r.inventoryMode === "MADE_TO_ORDER" ? "info" : "success"}
                      >
                        {formatInventoryModeLabel(String(r.inventoryMode))}
                      </StatusBadge>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-4 dark:bg-slate-800/60">
                      <div>
                        <span className="text-slate-500">HPP / Porsi</span>
                        <p className="font-bold text-amber-700 tabular-nums dark:text-amber-400">
                          {formatRupiah(calc.hppPerUnit)}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">Harga Jual</span>
                        <p className="font-bold tabular-nums">{formatRupiah(calc.sellingPrice)}</p>
                      </div>
                      <div>
                        <span className="text-slate-500">Laba Kotor / Unit</span>
                        <p className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                          {formatRupiah(calc.grossProfitPerUnit)}
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">Margin Kotor</span>
                        <p className="font-bold tabular-nums">
                          {formatPercent(calc.grossMarginPercent)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                      {calc.lines.map((ln) => (
                        <span
                          key={ln.ingredientId}
                          className="rounded-md border border-slate-200 px-2 py-1 dark:border-slate-700"
                        >
                          {ln.ingredientName}: {ln.recipeQuantity} {ln.recipeUnitSymbol} (
                          {formatRupiah(ln.portionLineCost)}/porsi)
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}

              {recipes.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500">
                  Belum ada resep yang disimpan. Susun resep menu kuliner Anda melalui formulir resep.
                </p>
              )}
            </div>
          </div>

          <div className="card-surface p-4 sm:p-5">
            <h2 className="mb-3 text-sm font-bold">Riwayat Batch Produksi Barang Jadi</h2>
            {batches.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                Belum ada riwayat batch produksi barang jadi.
              </p>
            ) : (
              <div className="table-wrapper">
                <table className="data-table min-w-[620px]">
                  <thead>
                    <tr>
                      <th>No. Batch</th>
                      <th>Produk</th>
                      <th className="text-right">Hasil</th>
                      <th className="text-right">Total Biaya</th>
                      <th className="text-right">HPP / Unit</th>
                      <th>Jurnal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batches.map((b) => (
                      <tr key={String(b.id)}>
                        <td className="whitespace-nowrap">
                          <p className="font-semibold">{String(b.batchNumber)}</p>
                          <p className="text-[11px] text-slate-500">
                            {formatDateId(String(b.productionDate))}
                          </p>
                        </td>
                        <td className="font-medium">{String(b.productName)}</td>
                        <td className="text-right whitespace-nowrap tabular-nums">
                          {formatQuantity(Number(b.outputQuantity))} {String(b.unitSymbol)}
                        </td>
                        <td className="text-right font-semibold whitespace-nowrap tabular-nums">
                          {formatRupiah(Number(b.totalCost))}
                        </td>
                        <td className="text-right whitespace-nowrap tabular-nums">
                          {formatRupiah(Number(b.unitCost))}
                        </td>
                        <td>
                          <JournalBadgeButton
                            journalNumber={String(b.journalNumber)}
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
      </div>

      <JournalPreviewModal
        journalNumber={previewJournal}
        open={Boolean(previewJournal)}
        onClose={() => setPreviewJournal(null)}
      />
    </div>
  );
}
