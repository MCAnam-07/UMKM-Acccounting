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
import { cn, formatQuantity, formatRupiah } from "@/lib/utils/format";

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
              "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              tab === t.id
                ? "bg-[#0f2942] text-white dark:bg-sky-600"
                : "bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800",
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
                className="card-surface space-y-3.5 p-5"
              >
                <h2 className="text-sm font-bold">Tambah Produk / Menu Kuliner</h2>
                <div className="grid grid-cols-2 gap-3">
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
                    <option value="MADE_TO_ORDER">
                      MADE_TO_ORDER (Masak Saat Terjual — Potong Bahan Resep)
                    </option>
                    <option value="FINISHED_GOODS">
                      FINISHED_GOODS (Stok Barang Jadi / Kemasan)
                    </option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Harga Jual (Rp) *</label>
                    <input
                      type="number"
                      min={0}
                      required
                      placeholder="18000"
                      value={prodForm.sellingPrice}
                      onChange={(e) => setProdForm({ ...prodForm, sellingPrice: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Stok Min (Barang Jadi)</label>
                    <input
                      type="number"
                      min={0}
                      value={prodForm.minStock}
                      onChange={(e) => setProdForm({ ...prodForm, minStock: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>

                <button type="submit" className="btn-primary w-full">
                  <Plus className="h-4 w-4" />
                  <span>Simpan Produk</span>
                </button>
              </form>

              <div className="card-surface overflow-x-auto p-5 lg:col-span-2">
                <h2 className="mb-3 text-sm font-bold">Daftar Produk & Estimasi HPP Aktual</h2>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="pb-2.5">SKU & Nama</th>
                      <th className="pb-2.5">Mode Stok</th>
                      <th className="pb-2.5 text-right">Harga Jual</th>
                      <th className="pb-2.5 text-right">Estimasi HPP</th>
                      <th className="pb-2.5 text-right">Stok Jadi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {data?.products.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{p.name}</p>
                          <p className="text-[11px] text-slate-500">{p.sku}</p>
                        </td>
                        <td className="py-2.5">
                          <StatusBadge variant={p.inventoryMode === "MADE_TO_ORDER" ? "info" : "success"}>
                            {p.inventoryMode === "MADE_TO_ORDER" ? "Resep Langsung" : "Stok Barang Jadi"}
                          </StatusBadge>
                        </td>
                        <td className="py-2.5 text-right font-semibold tabular-nums">
                          {formatRupiah(p.sellingPrice)}
                        </td>
                        <td className="py-2.5 text-right tabular-nums">
                          {formatRupiah(p.estimatedHpp ?? p.avgCost)}
                        </td>
                        <td className="py-2.5 text-right tabular-nums">
                          {p.inventoryMode === "FINISHED_GOODS"
                            ? `${formatQuantity(p.currentStock)} ${p.unitSymbol}`
                            : "Mengikuti Bahan"}
                        </td>
                      </tr>
                    ))}
                    {data?.products.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500">
                          Belum ada produk terdaftar. Tambahkan produk/menu pada formulir di samping.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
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
                className="card-surface space-y-3.5 p-5"
              >
                <h2 className="text-sm font-bold">Tambah Bahan Baku Dapur</h2>
                <div className="grid grid-cols-2 gap-3">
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
                    placeholder="Contoh: Daging Ayam Fillet / Tepung Terigu / Cabai"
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
                    className="input-field"
                  />
                </div>
                <button type="submit" className="btn-primary w-full">
                  <Plus className="h-4 w-4" />
                  <span>Simpan Bahan Baku</span>
                </button>
              </form>

              <div className="card-surface overflow-x-auto p-5 lg:col-span-2">
                <h2 className="mb-3 text-sm font-bold">Daftar Bahan Baku</h2>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="pb-2.5">Kode & Nama</th>
                      <th className="pb-2.5 text-right">Stok Saat Ini</th>
                      <th className="pb-2.5 text-right">Stok Min</th>
                      <th className="pb-2.5 text-right">Harga Rata-Rata</th>
                      <th className="pb-2.5 text-right">Nilai Persediaan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {data?.ingredients.map((i) => (
                      <tr key={i.id}>
                        <td className="py-2.5">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{i.name}</p>
                          <p className="text-[11px] text-slate-500">{i.code}</p>
                        </td>
                        <td className="py-2.5 text-right font-semibold tabular-nums">
                          {formatQuantity(i.currentStock)} {i.unitSymbol}
                        </td>
                        <td className="py-2.5 text-right tabular-nums">
                          {formatQuantity(i.minStock)} {i.unitSymbol}
                        </td>
                        <td className="py-2.5 text-right tabular-nums">
                          {formatRupiah(i.avgCost, true)} / {i.unitSymbol}
                        </td>
                        <td className="py-2.5 text-right font-semibold tabular-nums">
                          {formatRupiah(i.inventoryValue)}
                        </td>
                      </tr>
                    ))}
                    {data?.ingredients.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500">
                          Belum ada bahan baku terdaftar.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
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
                className="card-surface space-y-3.5 p-5"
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
                        {c.code} - {c.name} ({c.accountGroup})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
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
                      <option value="DEBIT">DEBIT</option>
                      <option value="CREDIT">CREDIT</option>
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

              <div className="card-surface overflow-x-auto p-5 lg:col-span-2">
                <h2 className="mb-3 text-sm font-bold">Daftar Akun (Chart of Accounts)</h2>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="pb-2.5">Kode</th>
                      <th className="pb-2.5">Nama Akun</th>
                      <th className="pb-2.5">Kelompok</th>
                      <th className="pb-2.5">Normal</th>
                      <th className="pb-2.5 text-right">Saldo Buku Besar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {data?.accounts.map((a) => (
                      <tr key={a.id}>
                        <td className="py-2 font-mono font-semibold">{a.code}</td>
                        <td className="py-2 font-medium text-slate-900 dark:text-slate-100">{a.name}</td>
                        <td className="py-2">
                          <StatusBadge variant="neutral">{a.accountGroup}</StatusBadge>
                        </td>
                        <td className="py-2 text-slate-500">{a.normalBalance}</td>
                        <td className="py-2 text-right font-semibold tabular-nums">
                          {formatRupiah(a.balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
                  className="card-surface space-y-3 p-5"
                >
                  <h2 className="text-sm font-bold">Tambah Satuan Pengukuran</h2>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      required
                      placeholder="Simbol (cth: ikat)"
                      value={unitForm.symbol}
                      onChange={(e) => setUnitForm({ ...unitForm, symbol: e.target.value })}
                      className="input-field"
                    />
                    <input
                      required
                      placeholder="Nama (cth: Ikat Sayur)"
                      value={unitForm.name}
                      onChange={(e) => setUnitForm({ ...unitForm, name: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <button type="submit" className="btn-primary">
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
                  className="card-surface space-y-3 p-5"
                >
                  <h2 className="text-sm font-bold">Tambah Konversi Antar Satuan</h2>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      required
                      value={convForm.fromUnitId}
                      onChange={(e) => setConvForm({ ...convForm, fromUnitId: e.target.value })}
                      className="input-field"
                    >
                      <option value="">Dari Satuan...</option>
                      {data?.units.map((u) => (
                        <option key={u.id} value={u.id}>
                          1 {u.symbol}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="any"
                      required
                      placeholder="Pengali (cth: 1000)"
                      value={convForm.multiplier}
                      onChange={(e) => setConvForm({ ...convForm, multiplier: e.target.value })}
                      className="input-field"
                    />
                    <select
                      required
                      value={convForm.toUnitId}
                      onChange={(e) => setConvForm({ ...convForm, toUnitId: e.target.value })}
                      className="input-field"
                    >
                      <option value="">Ke Satuan...</option>
                      {data?.units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.symbol}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button type="submit" className="btn-primary">
                    <Plus className="h-4 w-4" />
                    <span>Simpan Aturan Konversi</span>
                  </button>
                </form>
              </div>

              <div className="card-surface p-5">
                <h2 className="mb-3 text-sm font-bold">Daftar Satuan & Aturan Konversi Aktif</h2>
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {data?.units.map((u) => (
                    <StatusBadge key={u.id} variant="info">
                      {u.symbol} — {u.name}
                    </StatusBadge>
                  ))}
                </div>
                <h3 className="mb-2 text-xs font-bold text-slate-500 uppercase">Rasio Konversi Otomatis</h3>
                <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                  {data?.unitConversions.map((uc) => (
                    <div key={uc.id} className="flex justify-between py-2">
                      <span>1 {uc.fromSymbol}</span>
                      <span className="font-semibold">= {formatQuantity(uc.multiplier)} {uc.toSymbol}</span>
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
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-sm font-bold">Tambah Kategori Transaksi</h2>
                <input
                  required
                  placeholder="Nama Kategori"
                  value={catForm.name}
                  onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                  className="input-field"
                />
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
                <select
                  value={catForm.defaultAccountId}
                  onChange={(e) => setCatForm({ ...catForm, defaultAccountId: e.target.value })}
                  className="input-field"
                >
                  <option value="">Pilih Akun Default (Opsional)...</option>
                  {data?.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} - {a.name}
                    </option>
                  ))}
                </select>
                <button type="submit" className="btn-primary w-full">
                  Simpan Kategori
                </button>
              </form>

              <div className="card-surface overflow-x-auto p-5 lg:col-span-2">
                <h2 className="mb-3 text-sm font-bold">Daftar Kategori Transaksi</h2>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="pb-2">Nama Kategori</th>
                      <th className="pb-2">Tipe</th>
                      <th className="pb-2">Akun Terhubung</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {data?.transactionCategories.map((tc) => (
                      <tr key={tc.id}>
                        <td className="py-2 font-semibold">{tc.name}</td>
                        <td className="py-2">
                          <StatusBadge>{tc.type}</StatusBadge>
                        </td>
                        <td className="py-2 text-slate-500">
                          {tc.defaultAccountCode ? `${tc.defaultAccountCode} - ${tc.defaultAccountName}` : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-sm font-bold">Tambah Pelanggan / Pemasok</h2>
                <select
                  value={contactKind}
                  onChange={(e) => setContactKind(e.target.value as "customer" | "supplier")}
                  className="input-field"
                >
                  <option value="customer">Pelanggan (Customer)</option>
                  <option value="supplier">Pemasok Bahan (Supplier)</option>
                </select>
                <input
                  required
                  placeholder="Kode (cth: CUST-002 / SUP-002)"
                  value={contactForm.code}
                  onChange={(e) => setContactForm({ ...contactForm, code: e.target.value })}
                  className="input-field"
                />
                <input
                  required
                  placeholder="Nama Lengkap / Nama Toko"
                  value={contactForm.name}
                  onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                  className="input-field"
                />
                <input
                  placeholder="No. Telepon / WhatsApp"
                  value={contactForm.phone}
                  onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                  className="input-field"
                />
                <input
                  placeholder="Alamat"
                  value={contactForm.address}
                  onChange={(e) => setContactForm({ ...contactForm, address: e.target.value })}
                  className="input-field"
                />
                <button type="submit" className="btn-primary w-full">
                  Simpan Mitra
                </button>
              </form>

              <div className="grid grid-cols-1 gap-4 lg:col-span-2 sm:grid-cols-2">
                <div className="card-surface p-5">
                  <h2 className="mb-3 text-sm font-bold">Daftar Pelanggan</h2>
                  <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                    {data?.customers.map((c) => (
                      <div key={c.id} className="py-2">
                        <p className="font-semibold">{c.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {c.code} {c.phone ? `• ${c.phone}` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="card-surface p-5">
                  <h2 className="mb-3 text-sm font-bold">Daftar Pemasok</h2>
                  <div className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                    {data?.suppliers.map((s) => (
                      <div key={s.id} className="py-2">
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
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-sm font-bold">Tambah Rekening Kas / Bank / QRIS</h2>
                <input
                  required
                  placeholder="Kode (cth: BNK-BCA)"
                  value={cashForm.code}
                  onChange={(e) => setCashForm({ ...cashForm, code: e.target.value })}
                  className="input-field"
                />
                <input
                  required
                  placeholder="Nama Rekening (cth: Bank BCA Operasional)"
                  value={cashForm.name}
                  onChange={(e) => setCashForm({ ...cashForm, name: e.target.value })}
                  className="input-field"
                />
                <select
                  value={cashForm.accountType}
                  onChange={(e) => setCashForm({ ...cashForm, accountType: e.target.value })}
                  className="input-field"
                >
                  <option value="CASH">Kas Tunai</option>
                  <option value="BANK">Rekening Bank</option>
                  <option value="EWALLET">Dompet Digital / QRIS</option>
                </select>
                <input
                  placeholder="Nama Bank / Penyedia"
                  value={cashForm.bankName}
                  onChange={(e) => setCashForm({ ...cashForm, bankName: e.target.value })}
                  className="input-field"
                />
                <input
                  placeholder="Nomor Rekening"
                  value={cashForm.accountNumber}
                  onChange={(e) => setCashForm({ ...cashForm, accountNumber: e.target.value })}
                  className="input-field"
                />
                <select
                  required
                  value={cashForm.ledgerAccountId}
                  onChange={(e) => setCashForm({ ...cashForm, ledgerAccountId: e.target.value })}
                  className="input-field"
                >
                  <option value="">Pilih Akun Buku Besar Aset...</option>
                  {data?.accounts
                    .filter((a) => a.accountGroup === "ASSET")
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} - {a.name}
                      </option>
                    ))}
                </select>
                <button type="submit" className="btn-primary w-full">
                  Simpan Rekening
                </button>
              </form>

              <div className="card-surface overflow-x-auto p-5 lg:col-span-2">
                <h2 className="mb-3 text-sm font-bold">Daftar Kas, Rekening Bank & Metode Pembayaran</h2>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="pb-2">Kode & Nama</th>
                      <th className="pb-2">Tipe</th>
                      <th className="pb-2">Akun CoA</th>
                      <th className="pb-2 text-right">Saldo Saat Ini</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {data?.cashAccounts.map((ca) => (
                      <tr key={ca.id}>
                        <td className="py-2.5">
                          <p className="font-semibold">{ca.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {ca.code} {ca.accountNumber ? `• ${ca.accountNumber}` : ""}
                          </p>
                        </td>
                        <td className="py-2.5">
                          <StatusBadge variant="info">{ca.accountType}</StatusBadge>
                        </td>
                        <td className="py-2.5 text-slate-500">
                          {ca.ledgerAccountCode} - {ca.ledgerAccountName}
                        </td>
                        <td className="py-2.5 text-right font-bold tabular-nums">
                          {formatRupiah(ca.balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
