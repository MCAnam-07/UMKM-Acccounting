"use client";

import { ArrowRight, MailCheck } from "lucide-react";
import Link from "next/link";
import React, { useState } from "react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ message: string; localDevResetToken?: string } | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setResult(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Permintaan pemulihan gagal.");
        return;
      }
      setResult(data);
    } catch {
      setErrorMsg("Gagal menghubungi server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card-surface w-full max-w-md p-6 sm:p-8">
      <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
        Pemulihan Kata Sandi
      </h1>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
        Masukkan alamat email akun pemilik UMKM Anda untuk memulai pemulihan akses.
      </p>

      {errorMsg && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {result ? (
        <div className="mt-5 space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
            <p className="font-medium">{result.message}</p>
          </div>

          {result.localDevResetToken && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                Token Pemulihan Mode Lokal:
              </p>
              <code className="block break-all rounded bg-white p-2 font-mono text-[11px] text-slate-800 dark:bg-slate-900 dark:text-slate-200">
                {result.localDevResetToken}
              </code>
              <Link
                href={`/reset-password?token=${encodeURIComponent(result.localDevResetToken)}`}
                className="btn-primary mt-2 w-full text-xs"
              >
                <span>Lanjut Atur Ulang Kata Sandi</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          <Link href="/login" className="btn-secondary w-full text-xs">
            Kembali ke Halaman Login
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="fp-email" className="mb-1.5 block text-xs font-semibold">
              Email Terdaftar
            </label>
            <input
              id="fp-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@usahaanda.id"
              className="input-field"
            />
          </div>

          <button type="submit" disabled={loading} className="btn-primary w-full">
            <MailCheck className="h-4 w-4" />
            <span>{loading ? "Memproses..." : "Kirim Instruksi Pemulihan"}</span>
          </button>

          <div className="text-center text-xs">
            <Link href="/login" className="font-medium text-sky-700 hover:underline dark:text-sky-400">
              Kembali ke Login
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}
