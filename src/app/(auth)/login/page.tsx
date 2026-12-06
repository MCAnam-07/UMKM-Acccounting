"use client";

import { KeyRound, LogIn } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";
import { useAppUi } from "@/components/providers";

export default function LoginPage() {
  const router = useRouter();
  const { notify } = useAppUi();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal masuk ke akun.");
        return;
      }
      notify({
        kind: "success",
        title: `Selamat datang kembali, ${data.user.fullName}!`,
        description: data.user.businessName,
      });
      router.push("/dashboard");
      router.refresh();
    } catch {
      setErrorMsg("Tidak dapat menghubungi server aplikasi.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card-surface w-full max-w-md p-6 sm:p-8">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
          Masuk ke UMKM Accounting
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Kelola pembukuan, HPP resep kuliner, persediaan, dan laporan keuangan usaha Anda.
        </p>
      </div>

      {errorMsg && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Alamat Email Pemilik
          </label>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@usahaanda.id"
            className="input-field"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Kata Sandi
            </label>
            <Link
              href="/forgot-password"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
            >
              <KeyRound className="h-3 w-3" />
              <span>Lupa kata sandi?</span>
            </Link>
          </div>
          <input
            id="login-password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Masukkan kata sandi"
            className="input-field"
          />
        </div>

        <button id="login-submit-btn" type="submit" disabled={loading} className="btn-primary w-full py-2.5">
          <LogIn className="h-4 w-4" />
          <span>{loading ? "Memverifikasi..." : "Masuk Aplikasi"}</span>
        </button>
      </form>

      <div className="mt-6 border-t border-slate-200 pt-4 text-center text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
        Belum memiliki akun usaha?{" "}
        <Link href="/register" className="font-semibold text-sky-700 hover:underline dark:text-sky-400">
          Daftarkan Usaha Baru
        </Link>
      </div>
    </div>
  );
}
