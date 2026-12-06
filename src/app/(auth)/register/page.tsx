"use client";

import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";
import { useAppUi } from "@/components/providers";

export default function RegisterPage() {
  const router = useRouter();
  const { notify } = useAppUi();
  const [form, setForm] = useState({
    fullName: "",
    businessName: "",
    businessType: "KULINER",
    email: "",
    phone: "",
    address: "",
    password: "",
  });
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [emailConfirmSent, setEmailConfirmSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal mendaftarkan akun usaha.");
        return;
      }
      if (data.requiresEmailConfirmation) {
        setEmailConfirmSent(true);
        notify({
          kind: "info",
          title: "Verifikasi Email Diperlukan",
          description: "Cek kotak masuk email Anda untuk mengaktifkan akun Supabase.",
        });
        return;
      }
      notify({
        kind: "success",
        title: "Akun & Chart of Accounts berhasil dibuat!",
        description: `Selamat datang, ${data.user.businessName}`,
      });
      router.push("/dashboard");
      router.refresh();
    } catch {
      setErrorMsg("Terjadi gangguan jaringan saat mendaftarkan akun.");
    } finally {
      setLoading(false);
    }
  };

  if (emailConfirmSent) {
    return (
      <div className="card-surface w-full max-w-md space-y-4 p-6 sm:p-8">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
          Cek Email Anda untuk Konfirmasi
        </h1>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Akun <strong>{form.email}</strong> berhasil didaftarkan ke <strong>Supabase Auth</strong>. Silakan klik tautan verifikasi pada email yang dikirimkan oleh Supabase, kemudian masuk ke aplikasi.
        </p>
        <Link href="/login" className="btn-primary w-full">
          Lanjut ke Halaman Login
        </Link>
      </div>
    );
  }

  return (
    <div className="card-surface w-full max-w-lg p-6 sm:p-8">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
          Registrasi Akun Pemilik UMKM
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Sistem akan otomatis menyiapkan Daftar Akun (CoA) standar Indonesia, satuan bahan kuliner, dan rekening kas awal.
        </p>
      </div>

      {errorMsg && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="reg-fullname" className="mb-1.5 block text-xs font-semibold">
              Nama Lengkap Pemilik *
            </label>
            <input
              id="reg-fullname"
              type="text"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="Contoh: Siti Rahmawati"
              className="input-field"
            />
          </div>

          <div>
            <label htmlFor="reg-bizname" className="mb-1.5 block text-xs font-semibold">
              Nama Usaha UMKM *
            </label>
            <input
              id="reg-bizname"
              type="text"
              required
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              placeholder="Contoh: Dapur Ayam Geprek Berkah"
              className="input-field"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="reg-biztype" className="mb-1.5 block text-xs font-semibold">
              Kategori Usaha
            </label>
            <select
              id="reg-biztype"
              value={form.businessType}
              onChange={(e) => setForm({ ...form, businessType: e.target.value })}
              className="input-field"
            >
              <option value="KULINER">Kuliner / Makanan & Minuman</option>
              <option value="KEDAI_KOPI">Kedai Kopi & Kafe</option>
              <option value="BAKERY">Roti, Kue & Katering</option>
              <option value="RITEL">Ritel / Perdagangan Umum</option>
              <option value="PRODUKSI">Produksi & Kemasan UMKM</option>
            </select>
          </div>

          <div>
            <label htmlFor="reg-phone" className="mb-1.5 block text-xs font-semibold">
              Nomor Telepon / WhatsApp
            </label>
            <input
              id="reg-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="0812xxxxxxxx"
              className="input-field"
            />
          </div>
        </div>

        <div>
          <label htmlFor="reg-email" className="mb-1.5 block text-xs font-semibold">
            Email Login *
          </label>
          <input
            id="reg-email"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="pemilik@usahaumkm.id"
            className="input-field"
          />
        </div>

        <div>
          <label htmlFor="reg-address" className="mb-1.5 block text-xs font-semibold">
            Alamat Usaha
          </label>
          <input
            id="reg-address"
            type="text"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="Jl. Merdeka No. 10, Kota..."
            className="input-field"
          />
        </div>

        <div>
          <label htmlFor="reg-password" className="mb-1.5 block text-xs font-semibold">
            Kata Sandi (Minimal 8 Karakter) *
          </label>
          <input
            id="reg-password"
            type="password"
            required
            minLength={8}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Minimal 8 karakter"
            className="input-field"
          />
        </div>

        <button id="reg-submit-btn" type="submit" disabled={loading} className="btn-primary w-full py-2.5">
          <UserPlus className="h-4 w-4" />
          <span>{loading ? "Menyiapkan Database Usaha..." : "Buat Akun & Mulai Pembukuan"}</span>
        </button>
      </form>

      <div className="mt-6 border-t border-slate-200 pt-4 text-center text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
        Sudah terdaftar?{" "}
        <Link href="/login" className="font-semibold text-sky-700 hover:underline dark:text-sky-400">
          Masuk ke Akun Anda
        </Link>
      </div>
    </div>
  );
}
