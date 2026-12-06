"use client";

import { KeyRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { Suspense, useState } from "react";
import { useAppUi } from "@/components/providers";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { notify } = useAppUi();
  const isSupabaseRecovery = searchParams.get("mode") === "supabase";
  const [token, setToken] = useState(searchParams.get("token") ?? "");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal mengatur ulang kata sandi.");
        return;
      }
      notify({
        kind: "success",
        title: "Kata sandi berhasil diperbarui!",
        description: "Silakan masuk menggunakan kata sandi baru Anda.",
      });
      router.push("/login");
    } catch {
      setErrorMsg("Gagal menghubungi server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card-surface w-full max-w-md p-6 sm:p-8">
      <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
        Atur Ulang Kata Sandi
      </h1>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
        {isSupabaseRecovery
          ? "Masukkan kata sandi baru untuk akun Supabase Anda."
          : "Masukkan token pemulihan dan kata sandi baru minimal 8 karakter."}
      </p>

      {errorMsg && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {!isSupabaseRecovery && (
          <div>
            <label htmlFor="rp-token" className="mb-1.5 block text-xs font-semibold">
              Token Pemulihan
            </label>
            <input
              id="rp-token"
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="input-field font-mono text-xs"
            />
          </div>
        )}

        <div>
          <label htmlFor="rp-pass" className="mb-1.5 block text-xs font-semibold">
            Kata Sandi Baru
          </label>
          <input
            id="rp-pass"
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Minimal 8 karakter"
            className="input-field"
          />
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full">
          <KeyRound className="h-4 w-4" />
          <span>{loading ? "Menyimpan..." : "Simpan Kata Sandi Baru"}</span>
        </button>

        <div className="text-center text-xs">
          <Link href="/login" className="font-medium text-sky-700 hover:underline dark:text-sky-400">
            Kembali ke Login
          </Link>
        </div>
      </form>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="text-sm text-slate-500">Memuat formulir...</div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
