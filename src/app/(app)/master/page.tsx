"use client";

import { Plus, Save } from "lucide-react";
import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import { useAppUi } from "@/components/providers";
import { PageHeader, StatusBadge } from "@/components/ui/common";
import type {
  Account,
  CashAccount,
  Ingredient,
  Product,
  Unit,
  UnitConversion,
} from "@/lib/types/domain";
import {
  cn,
  formatAccountGroupLabel,
  formatCashAccountTypeLabel,
  formatInventoryModeLabel,
  formatQuantity,
  formatRupiah,
  formatTxCategoryTypeLabel,
} from "@/lib/utils/format";

type MasterTab =
  | "products"
  | "ingredients"
  | "accounts"
  | "units"
  | "categories"
  | "contacts"
  | "cash";

export default function MasterDataPage() {
  const { notify } = useAppUi();
  const [tab, setTab] = useState<MasterTab>("products");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<{
    accountCategories: Array<{ id: string; code: string; name: string; accountGroup: string; normalBalance: string }>;
    accounts: Account[];
    transactionCategories: Array<{
      id: string;
      name: string;
      type: string;
      defaultAccountCode?: string;
      defaultAccountName?: string;
      description: string;
    }>;
    units: Unit[];
    unitConversions: UnitConversion[];
    customers: Array<{ id: string; code: string; name: string; phone: string; address: string }>;
    suppliers: Array<{ id: string; code: string; name: string; phone: string; address: string }>;
    cashAccounts: CashAccount[];
    ingredients: Ingredient[];
    products: Product[];
  } | null>(null);

  // Forms
  const [prodForm, setProdForm] = useState({
    sku: "",
    name: "",
    unitId: "",
    inventoryMode: "MADE_TO_ORDER",
    sellingPrice: "",
    minStock: "0",
    description: "",
  });

  const [ingForm, setIngForm] = useState({
    code: "",
    name: "",
    unitId: "",
    minStock: "0",
    notes: "",
  });

  const [accForm, setAccForm] = useState({
    categoryId: "",
    code: "",
    name: "",
    accountGroup: "EXPENSE",
    normalBalance: "DEBIT",
    description: "",
  });

  const [unitForm, setUnitForm] = useState({ name: "", symbol: "", description: "" });
  const [convForm, setConvForm] = useState({ fromUnitId: "", toUnitId: "", multiplier: "" });
  const [catForm, setCatForm] = useState({
    name: "",
    type: "OPERATIONAL_EXPENSE",
    defaultAccountId: "",
    description: "",
  });
  const [contactKind, setContactKind] = useState<"customer" | "supplier">("customer");
  const [contactForm, setContactForm] = useState({
    code: "",
    name: "",
    phone: "",
    email: "",
    address: "",
  });
  const [cashForm, setCashForm] = useState({
    code: "",
    name: "",
    accountType: "BANK",
    bankName: "",
    accountNumber: "",
    ledgerAccountId: "",
  });

  const loadMaster = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/master");
      const json = await res.json();
      if (res.ok) {
        setData(json);
        if (!prodForm.unitId && json.units?.[0]) {
          const porsi = json.units.find((u: Unit) => u.symbol === "porsi") ?? json.units[0];
          const gr = json.units.find((u: Unit) => u.symbol === "gr") ?? json.units[0];
          setProdForm((f) => ({ ...f, unitId: porsi.id }));
          setIngForm((f) => ({ ...f, unitId: gr.id }));
        }
        if (!accForm.categoryId && json.accountCategories?.[0]) {
          setAccForm((f) => ({ ...f, categoryId: json.accountCategories[0].id }));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [accForm.categoryId, prodForm.unitId]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadMaster();
    });
  }, [loadMaster]);

  const submitEntity = async (entity: string, payload: unknown, onReset: () => void) => {
    const res = await fetch("/api/master", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entity, payload }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Gagal menyimpan data", description: json.error });
      return;
    }
    notify({ kind: "success", title: "Master data berhasil ditambahkan" });
    onReset();
    loadMaster();
  };

  const tabs: Array<{ id: MasterTab; label: string }> = [
    { id: "products", label: "Produk / Menu" },
    { id: "ingredients", label: "Bahan Baku" },
    { id: "accounts", label: "Daftar Akun (CoA)" },
    { id: "units", label: "Satuan & Konversi" },
    { id: "categories", label: "Kategori Transaksi" },
    { id: "contacts", label: "Pelanggan & Pemasok" },
    { id: "cash", label: "Kas & Rekening Bank" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Master Data Usaha & Akuntansi"
        subtitle="Kelola produk kuliner, bahan baku, satuan konversi, mitra pelanggan/pemasok, kas/bank, dan Chart of Accounts."
        actions={
          <Link href="/profil" className="btn-secondary text-xs">
            Edit Profil Usaha
          </Link>
        }
      />

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3 dark:border-slate-800">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
              tab === t.id
                ? "border-[#0f2942] bg-[#0f2942] text-white dark:border-sky-600 dark:bg-sky-600"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && !data ? (
        <div className="card-surface p-8 text-center text-sm text-slate-500">
          Memuat master data usaha...
        </div>
      ) : (
        <>
          {/* TAB 1: PRODUK / MENU */}
          {tab === "products" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitEntity(
                    "product",
                    {
                      ...prodForm,
                      sellingPrice: Number(prodForm.sellingPrice),
                      minStock: Number(prodForm.minStock),
                    },
                    () => setProdForm((f) => ({ ...f, sku: "", name: "", sellingPrice: "", description: "" })),
                  );
                }}
                className="card-surface space-y-3.5 p-4 sm:p-5"
              >
                <h2 className="text-sm font-bold">Tambah Produk / Menu Kuliner</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Kode / SKU *</label>
                    <input
                      required
                      placeholder="MNU-001"
                      value={prodForm.sku}
                      onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Satuan *</label>
                    <select
                      required
                      value={prodForm.unitId}
                      onChange={(e) => setProdForm({ ...prodForm, unitId: e.target.value })}
                      className="input-field"
                    >
                      {data?.units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.symbol} ({u.name})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold">Nama Produk / Menu *</label>
                  <input
                    required
                    placeholder="Contoh: Ayam Geprek Sambal Bawang"
                    value={prodForm.name}
                    onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold">Alur Persediaan Produk *</label>
                  <select
                    value={prodForm.inventoryMode}
                    onChange={(e) => setProdForm({ ...prodForm, inventoryMode: e.target.value })}
                    className="input-field"
                  >
                    <option value="MADE_TO_ORDER">Resep Langsung (Potong Bahan Saat Jual)</option>
                    <option value="FINISHED_GOODS">Stok Barang Jadi / Kemasan</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Harga Jual (Rp) *</label>
                    <input
                      type="number"
                      min={0}
                      required
                      placeholder="18000"
                      value={prodForm.sellingPrice}
                      onChange={(e) => setProdForm({ ...prodForm, sellingPrice: e.target.value })}
                      className="input-field tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Stok Min (Barang Jadi)</label>
                    <input
                      type="number"
                      min={0}
                      value={prodForm.minStock}
                      onChange={(e) => setProdForm({ ...prodForm, minStock: e.target.value })}
                      className="input-field tabular-nums"
                    />
                  </div>
                </div>

                <button type="submit" className="btn-primary w-full">
                  <Plus className="h-4 w-4" />
                  <span>Simpan Produk</span>
                </button>
              </form>

              <div className="card-surface p-4 sm:p-5 lg:col-span-2">
                <h2 className="mb-3 text-sm font-bold">Daftar Produk &amp; Estimasi HPP Aktual</h2>
                {!data || data.products.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                    Belum ada produk terdaftar. Tambahkan produk atau menu melalui formulir tambah produk.
                  </p>
                ) : (
                  <div className="table-wrapper">
                    <table className="data-table min-w-[580px]">
                      <thead>
                        <tr>
                          <th>SKU &amp; Nama</th>
                          <th>Mode Stok</th>
                          <th className="text-right">Harga Jual</th>
                          <th className="text-right">Estimasi HPP</th>
                          <th className="text-right">Stok Jadi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.products.map((p) => (
                          <tr key={p.id}>
                            <td>
                              <p className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</p>
                              <p className="text-[11px] text-slate-500">{p.sku}</p>
                            </td>
                            <td>
                              <StatusBadge variant={p.inventoryMode === "MADE_TO_ORDER" ? "info" : "success"}>
                                {formatInventoryModeLabel(p.inventoryMode)}
                              </StatusBadge>
                            </td>
                            <td className="text-right font-semibold whitespace-nowrap tabular-nums">
                              {formatRupiah(p.sellingPrice)}
                            </td>
                            <td className="text-right whitespace-nowrap tabular-nums">
                              {formatRupiah(p.estimatedHpp ?? p.avgCost)}
                            </td>
                            <td className="text-right whitespace-nowrap tabular-nums">
                              {p.inventoryMode === "FINISHED_GOODS"
                                ? `${formatQuantity(p.currentStock)} ${p.unitSymbol}`
                                : "Mengikuti Bahan"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: BAHAN BAKU */}
          {tab === "ingredients" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitEntity(
                    "ingredient",
                    { ...ingForm, minStock: Number(ingForm.minStock) },
                    () => setIngForm((f) => ({ ...f, code: "", name: "", notes: "" })),
                  );
                }}
                className="card-surface space-y-3.5 p-4 sm:p-5"
              >
                <h2 className="text-sm font-bold">Tambah Bahan Baku Dapur</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Kode Bahan *</label>
                    <input
                      required
                      placeholder="BB-AYAM"
                      value={ingForm.code}
                      onChange={(e) => setIngForm({ ...ingForm, code: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Satuan Dasar Stok *</label>
                    <select
                      required
                      value={ingForm.unitId}
                      onChange={(e) => setIngForm({ ...ingForm, unitId: e.target.value })}
                      className="input-field"
                    >
                      {data?.units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.symbol} ({u.name})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Nama Bahan Baku *</label>
                  <input
                    required
                    placeholder="Contoh: Daging Ayam / Tepung / Cabai"
                    value={ingForm.name}
                    onChange={(e) => setIngForm({ ...ingForm, name: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Batas Peringatan Stok Minimum</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={ingForm.minStock}
                    onChange={(e) => setIngForm({ ...ingForm, minStock: e.target.value })}
                    className="input-field tabular-nums"
                  />
                </div>
                <button type="submit" className="btn-primary w-full">
                  <Plus className="h-4 w-4" />
                  <span>Simpan Bahan Baku</span>
                </button>
              </form>

              <div className="card-surface p-4 sm:p-5 lg:col-span-2">
                <h2 className="mb-3 text-sm font-bold">Daftar Bahan Baku</h2>
                {!data || data.ingredients.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                    Belum ada bahan baku terdaftar.
                  </p>
                ) : (
                  <div className="table-wrapper">
                    <table className="data-table min-w-[580px]">
                      <thead>
                        <tr>
                          <th>Kode &amp; Nama</th>
                          <th className="text-right">Stok Saat Ini</th>
                          <th className="text-right">Stok Min</th>
                          <th className="text-right">Harga Rata-Rata</th>
                          <th className="text-right">Nilai Persediaan</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.ingredients.map((i) => (
                          <tr key={i.id}>
                            <td>
                              <p className="font-semibold text-slate-900 dark:text-slate-100">{i.name}</p>
                              <p className="text-[11px] text-slate-500">{i.code}</p>
                            </td>
                            <td className="text-right font-semibold whitespace-nowrap tabular-nums">
                              {formatQuantity(i.currentStock)} {i.unitSymbol}
                            </td>
                            <td className="text-right whitespace-nowrap tabular-nums">
                              {formatQuantity(i.minStock)} {i.unitSymbol}
                            </td>
                            <td className="text-right whitespace-nowrap tabular-nums">
                              {formatRupiah(i.avgCost, true)} / {i.unitSymbol}
                            </td>
                            <td className="text-right font-semibold whitespace-nowrap tabular-nums">
                              {formatRupiah(i.inventoryValue)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: CHART OF ACCOUNTS */}
          {tab === "accounts" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitEntity("account", accForm, () =>
                    setAccForm((f) => ({ ...f, code: "", name: "", description: "" })),
                  );
                }}
                className="card-surface space-y-3.5 p-4 sm:p-5"
              >
                <h2 className="text-sm font-bold">Tambah Akun Buku Besar (CoA)</h2>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Kategori Akun *</label>
                  <select
                    required
                    value={accForm.categoryId}
                    onChange={(e) => {
                      const cat = data?.accountCategories.find((c) => c.id === e.target.value);
                      setAccForm({
                        ...accForm,
                        categoryId: e.target.value,
                        accountGroup: cat?.accountGroup ?? accForm.accountGroup,
                        normalBalance: cat?.normalBalance ?? accForm.normalBalance,
                      });
                    }}
                    className="input-field"
                  >
                    {data?.accountCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} - {c.name} ({formatAccountGroupLabel(c.accountGroup)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Kode Akun *</label>
                    <input
                      required
                      placeholder="6-2100"
                      value={accForm.code}
                      onChange={(e) => setAccForm({ ...accForm, code: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Saldo Normal *</label>
                    <select
                      value={accForm.normalBalance}
                      onChange={(e) => setAccForm({ ...accForm, normalBalance: e.target.value })}
                      className="input-field"
                    >
                      <option value="DEBIT">Debit</option>
                      <option value="CREDIT">Kredit</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Nama Akun *</label>
                  <input
                    required
                    placeholder="Contoh: Beban Kemasan Kardus"
                    value={accForm.name}
                    onChange={(e) => setAccForm({ ...accForm, name: e.target.value })}
                    className="input-field"
                  />
                </div>
                <button type="submit" className="btn-primary w-full">
                  <Save className="h-4 w-4" />
                  <span>Tambah Akun CoA</span>
                </button>
              </form>

              <div className="card-surface p-4 sm:p-5 lg:col-span-2">
                <h2 className="mb-3 text-sm font-bold">Daftar Akun (Chart of Accounts)</h2>
                <div className="table-wrapper">
                  <table className="data-table min-w-[560px]">
                    <thead>
                      <tr>
                        <th>Kode</th>
                        <th>Nama Akun</th>
                        <th>Kelompok</th>
                        <th>Saldo Normal</th>
                        <th className="text-right">Saldo Buku Besar</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data?.accounts.map((a) => (
                        <tr key={a.id}>
                          <td className="font-mono font-semibold whitespace-nowrap">{a.code}</td>
                          <td className="font-medium text-slate-900 dark:text-slate-100">{a.name}</td>
                          <td>
                            <StatusBadge variant="neutral">
                              {formatAccountGroupLabel(a.accountGroup)}
                            </StatusBadge>
                          </td>
                          <td className="whitespace-nowrap text-slate-500">
                            {a.normalBalance === "DEBIT" ? "Debit" : "Kredit"}
                          </td>
                          <td className="text-right font-semibold whitespace-nowrap tabular-nums">
                            {formatRupiah(a.balance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: SATUAN & KONVERSI */}
          {tab === "units" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="space-y-5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitEntity("unit", unitForm, () =>
                      setUnitForm({ name: "", symbol: "", description: "" }),
                    );
                  }}
                  className="card-surface space-y-3 p-4 sm:p-5"
                >
                  <h2 className="text-sm font-bold">Tambah Satuan Pengukuran</h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Simbol *</label>
                      <input
                        required
                        placeholder="cth: ikat"
                        value={unitForm.symbol}
                        onChange={(e) => setUnitForm({ ...unitForm, symbol: e.target.value })}
                        className="input-field"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Nama Satuan *</label>
                      <input
                        required
                        placeholder="cth: Ikat Sayur"
                        value={unitForm.name}
                        onChange={(e) => setUnitForm({ ...unitForm, name: e.target.value })}
                        className="input-field"
                      />
                    </div>
                  </div>
                  <button type="submit" className="btn-primary w-full sm:w-auto">
                    <Plus className="h-4 w-4" />
                    <span>Simpan Satuan</span>
                  </button>
                </form>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitEntity(
                      "unit_conversion",
                      { ...convForm, multiplier: Number(convForm.multiplier) },
                      () => setConvForm({ fromUnitId: "", toUnitId: "", multiplier: "" }),
                    );
                  }}
                  className="card-surface space-y-3 p-4 sm:p-5"
                >
                  <h2 className="text-sm font-bold">Tambah Konversi Antar Satuan</h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Dari Satuan *</label>
                      <select
                        required
                        value={convForm.fromUnitId}
                        onChange={(e) => setConvForm({ ...convForm, fromUnitId: e.target.value })}
                        className="input-field"
                      >
                        <option value="">Pilih...</option>
                        {data?.units.map((u) => (
                          <option key={u.id} value={u.id}>
                            1 {u.symbol}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Pengali *</label>
                      <input
                        type="number"
                        step="any"
                        required
                        placeholder="cth: 1000"
                        value={convForm.multiplier}
                        onChange={(e) => setConvForm({ ...convForm, multiplier: e.target.value })}
                        className="input-field tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Ke Satuan *</label>
                      <select
                        required
                        value={convForm.toUnitId}
                        onChange={(e) => setConvForm({ ...convForm, toUnitId: e.target.value })}
                        className="input-field"
                      >
                        <option value="">Pilih...</option>
                        {data?.units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.symbol}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <button type="submit" className="btn-primary w-full sm:w-auto">
                    <Plus className="h-4 w-4" />
                    <span>Simpan Aturan Konversi</span>
                  </button>
                </form>
              </div>

              <div className="card-surface p-4 sm:p-5">
                <h2 className="mb-3 text-sm font-bold">Daftar Satuan &amp; Aturan Konversi Aktif</h2>
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {data?.units.map((u) => (
                    <StatusBadge key={u.id} variant="info">
                      {u.symbol} — {u.name}
                    </StatusBadge>
                  ))}
                </div>
                <h3 className="mb-2 text-xs font-bold text-slate-500 uppercase">
                  Rasio Konversi Otomatis
                </h3>
                <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                  {data?.unitConversions.map((uc) => (
                    <div key={uc.id} className="flex justify-between gap-2 py-2">
                      <span>1 {uc.fromSymbol}</span>
                      <span className="font-semibold tabular-nums">
                        = {formatQuantity(uc.multiplier)} {uc.toSymbol}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: KATEGORI TRANSAKSI */}
          {tab === "categories" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitEntity("transaction_category", catForm, () =>
                    setCatForm((f) => ({ ...f, name: "", description: "" })),
                  );
                }}
                className="card-surface space-y-3 p-4 sm:p-5"
              >
                <h2 className="text-sm font-bold">Tambah Kategori Transaksi</h2>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Nama Kategori *</label>
                  <input
                    required
                    placeholder="Contoh: Penjualan Online"
                    value={catForm.name}
                    onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Tipe Transaksi *</label>
                  <select
                    value={catForm.type}
                    onChange={(e) => setCatForm({ ...catForm, type: e.target.value })}
                    className="input-field"
                  >
                    <option value="SALES">Penjualan</option>
                    <option value="PURCHASE">Pembelian</option>
                    <option value="OPERATIONAL_EXPENSE">Biaya Operasional</option>
                    <option value="PRODUCTION_EXPENSE">Beban Produksi</option>
                    <option value="OTHER_INCOME">Pendapatan Lain</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Akun Default (Opsional)</label>
                  <select
                    value={catForm.defaultAccountId}
                    onChange={(e) => setCatForm({ ...catForm, defaultAccountId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Pilih Akun...</option>
                    {data?.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} - {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" className="btn-primary w-full">
                  Simpan Kategori
                </button>
              </form>

              <div className="card-surface p-4 sm:p-5 lg:col-span-2">
                <h2 className="mb-3 text-sm font-bold">Daftar Kategori Transaksi</h2>
                <div className="table-wrapper">
                  <table className="data-table min-w-[520px]">
                    <thead>
                      <tr>
                        <th>Nama Kategori</th>
                        <th>Tipe</th>
                        <th>Akun Terhubung</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data?.transactionCategories.map((tc) => (
                        <tr key={tc.id}>
                          <td className="font-semibold">{tc.name}</td>
                          <td>
                            <StatusBadge>{formatTxCategoryTypeLabel(tc.type)}</StatusBadge>
                          </td>
                          <td className="text-slate-500">
                            {tc.defaultAccountCode
                              ? `${tc.defaultAccountCode} - ${tc.defaultAccountName}`
                              : "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: PELANGGAN & PEMASOK */}
          {tab === "contacts" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitEntity(contactKind, contactForm, () =>
                    setContactForm({ code: "", name: "", phone: "", email: "", address: "" }),
                  );
                }}
                className="card-surface space-y-3 p-4 sm:p-5"
              >
                <h2 className="text-sm font-bold">Tambah Pelanggan / Pemasok</h2>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Jenis Mitra *</label>
                  <select
                    value={contactKind}
                    onChange={(e) => setContactKind(e.target.value as "customer" | "supplier")}
                    className="input-field"
                  >
                    <option value="customer">Pelanggan (Customer)</option>
                    <option value="supplier">Pemasok Bahan (Supplier)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Kode Mitra *</label>
                  <input
                    required
                    placeholder="cth: CUST-002 / SUP-002"
                    value={contactForm.code}
                    onChange={(e) => setContactForm({ ...contactForm, code: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Nama Lengkap / Toko *</label>
                  <input
                    required
                    placeholder="Nama pelanggan atau toko pemasok"
                    value={contactForm.name}
                    onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Telepon / WhatsApp</label>
                  <input
                    placeholder="0812xxxxxxxx"
                    value={contactForm.phone}
                    onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Alamat</label>
                  <input
                    placeholder="Alamat lengkap"
                    value={contactForm.address}
                    onChange={(e) => setContactForm({ ...contactForm, address: e.target.value })}
                    className="input-field"
                  />
                </div>
                <button type="submit" className="btn-primary w-full">
                  Simpan Mitra
                </button>
              </form>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-2">
                <div className="card-surface p-4 sm:p-5">
                  <h2 className="mb-3 text-sm font-bold">Daftar Pelanggan</h2>
                  <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                    {data?.customers.map((c) => (
                      <div key={c.id} className="py-2.5">
                        <p className="font-semibold">{c.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {c.code} {c.phone ? `• ${c.phone}` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="card-surface p-4 sm:p-5">
                  <h2 className="mb-3 text-sm font-bold">Daftar Pemasok</h2>
                  <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                    {data?.suppliers.map((s) => (
                      <div key={s.id} className="py-2.5">
                        <p className="font-semibold">{s.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {s.code} {s.phone ? `• ${s.phone}` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 7: KAS & REKENING BANK */}
          {tab === "cash" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitEntity("cash_account", cashForm, () =>
                    setCashForm((f) => ({ ...f, code: "", name: "", bankName: "", accountNumber: "" })),
                  );
                }}
                className="card-surface space-y-3 p-4 sm:p-5"
              >
                <h2 className="text-sm font-bold">Tambah Rekening Kas / Bank / QRIS</h2>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Kode Rekening *</label>
                  <input
                    required
                    placeholder="cth: BNK-BCA"
                    value={cashForm.code}
                    onChange={(e) => setCashForm({ ...cashForm, code: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Nama Rekening *</label>
                  <input
                    required
                    placeholder="cth: Bank BCA Operasional"
                    value={cashForm.name}
                    onChange={(e) => setCashForm({ ...cashForm, name: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Jenis Rekening *</label>
                  <select
                    value={cashForm.accountType}
                    onChange={(e) => setCashForm({ ...cashForm, accountType: e.target.value })}
                    className="input-field"
                  >
                    <option value="CASH">Kas Tunai</option>
                    <option value="BANK">Rekening Bank</option>
                    <option value="EWALLET">Dompet Digital / QRIS</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Nama Bank / Penyedia</label>
                  <input
                    placeholder="cth: BCA / Mandiri / QRIS"
                    value={cashForm.bankName}
                    onChange={(e) => setCashForm({ ...cashForm, bankName: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Nomor Rekening</label>
                  <input
                    placeholder="Opsional"
                    value={cashForm.accountNumber}
                    onChange={(e) => setCashForm({ ...cashForm, accountNumber: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Akun Buku Besar Aset *</label>
                  <select
                    required
                    value={cashForm.ledgerAccountId}
                    onChange={(e) => setCashForm({ ...cashForm, ledgerAccountId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Pilih Akun Aset...</option>
                    {data?.accounts
                      .filter((a) => a.accountGroup === "ASSET")
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} - {a.name}
                        </option>
                      ))}
                  </select>
                </div>
                <button type="submit" className="btn-primary w-full">
                  Simpan Rekening
                </button>
              </form>

              <div className="card-surface p-4 sm:p-5 lg:col-span-2">
                <h2 className="mb-3 text-sm font-bold">
                  Daftar Kas, Rekening Bank &amp; Metode Pembayaran
                </h2>
                <div className="table-wrapper">
                  <table className="data-table min-w-[540px]">
                    <thead>
                      <tr>
                        <th>Kode &amp; Nama</th>
                        <th>Tipe</th>
                        <th>Akun CoA</th>
                        <th className="text-right">Saldo Saat Ini</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data?.cashAccounts.map((ca) => (
                        <tr key={ca.id}>
                          <td>
                            <p className="font-semibold">{ca.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {ca.code} {ca.accountNumber ? `• ${ca.accountNumber}` : ""}
                            </p>
                          </td>
                          <td>
                            <StatusBadge variant="info">
                              {formatCashAccountTypeLabel(ca.accountType)}
                            </StatusBadge>
                          </td>
                          <td className="text-slate-500">
                            {ca.ledgerAccountCode} - {ca.ledgerAccountName}
                          </td>
                          <td className="text-right font-bold whitespace-nowrap tabular-nums">
                            {formatRupiah(ca.balance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
