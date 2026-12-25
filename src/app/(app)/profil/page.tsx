"use client";

import { Code2, GitBranch, KeyRound, Mail, Save, UserCircle } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { useAppUi } from "@/components/providers";
import { PageHeader } from "@/components/ui/common";
import { DEVELOPER_IDENTITY } from "@/lib/constants/developer";

export default function ProfilPage() {
  const { notify } = useAppUi();
  const [profileForm, setProfileForm] = useState({
    fullName: "",
    businessName: "",
    businessType: "KULINER",
    address: "",
    phone: "",
    email: "",
    logoUrl: "",
    taxId: "",
  });

  const [pwForm, setPwForm] = useState({
    currentPassword: "",
    newPassword: "",
  });

  const loadProfile = useCallback(async () => {
    const res = await fetch("/api/auth/me");
    if (res.ok) {
      const json = await res.json();
      setProfileForm({
        fullName: json.user?.fullName ?? "",
        businessName: json.profile?.businessName ?? "",
        businessType: json.profile?.businessType ?? "KULINER",
        address: json.profile?.address ?? "",
        phone: json.profile?.phone ?? "",
        email: json.profile?.email ?? json.user?.email ?? "",
        logoUrl: json.profile?.logoUrl ?? "",
        taxId: json.profile?.taxId ?? "",
      });
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadProfile();
    });
  }, [loadProfile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/auth/me", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profileForm),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Gagal menyimpan profil", description: json.error });
      return;
    }
    notify({ kind: "success", title: "Profil pemilik & usaha berhasil diperbarui!" });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pwForm),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Gagal mengganti kata sandi", description: json.error });
      return;
    }
    notify({ kind: "success", title: "Kata sandi berhasil diperbarui!" });
    setPwForm({ currentPassword: "", newPassword: "" });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profil Pemilik, Identitas Usaha & Keamanan Akun"
        subtitle="Kelola informasi usaha yang tampil pada struk serta laporan keuangan, dan perbarui kata sandi."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form onSubmit={handleSaveProfile} className="card-surface space-y-4 p-4 sm:p-5 lg:col-span-7">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <UserCircle className="h-4 w-4 shrink-0 text-[#0f2942] dark:text-sky-400" />
            <h2 className="text-sm font-bold">Profil Usaha & Pemilik</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Nama Lengkap Pemilik *</label>
              <input
                required
                value={profileForm.fullName}
                onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Nama Usaha UMKM *</label>
              <input
                required
                value={profileForm.businessName}
                onChange={(e) => setProfileForm({ ...profileForm, businessName: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Kategori Usaha</label>
              <select
                value={profileForm.businessType}
                onChange={(e) => setProfileForm({ ...profileForm, businessType: e.target.value })}
                className="input-field"
              >
                <option value="KULINER">Kuliner &amp; F&amp;B</option>
                <option value="KEDAI_KOPI">Kedai Kopi &amp; Kafe</option>
                <option value="BAKERY">Roti, Kue &amp; Katering</option>
                <option value="RITEL">Ritel &amp; Perdagangan</option>
                <option value="PRODUKSI">Produksi Kemasan UMKM</option>
                {!["KULINER", "KEDAI_KOPI", "BAKERY", "RITEL", "PRODUKSI"].includes(
                  profileForm.businessType,
                ) &&
                  profileForm.businessType && (
                    <option value={profileForm.businessType}>{profileForm.businessType}</option>
                  )}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Nomor Telepon Usaha</label>
              <input
                value={profileForm.phone}
                onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Email Usaha</label>
              <input
                type="email"
                value={profileForm.email}
                onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">NPWP / NIB (Opsional)</label>
              <input
                value={profileForm.taxId}
                onChange={(e) => setProfileForm({ ...profileForm, taxId: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Alamat Lengkap Usaha</label>
            <textarea
              rows={2}
              value={profileForm.address}
              onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
              className="input-field"
            />
          </div>

          <button type="submit" className="btn-primary w-full sm:w-auto">
            <Save className="h-4 w-4 shrink-0" />
            <span>Simpan Perubahan Profil</span>
          </button>
        </form>

        <div className="space-y-6 lg:col-span-5">
          <form onSubmit={handleChangePassword} className="card-surface space-y-3.5 p-4 sm:p-5">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <KeyRound className="h-4 w-4 shrink-0 text-amber-600" />
              <h2 className="text-sm font-bold">Penggantian Kata Sandi</h2>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Kata Sandi Saat Ini *</label>
              <input
                type="password"
                required
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">
                Kata Sandi Baru (Min. 8 Karakter) *
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={pwForm.newPassword}
                onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                className="input-field"
              />
            </div>

            <button type="submit" className="btn-primary w-full">
              Perbarui Kata Sandi
            </button>
          </form>

          {/* Informasi Pengembang pada Halaman Profil (Sesuai Bagian 3 Master Prompt) */}
          <div className="card-surface p-4 text-xs sm:p-5">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
              <Code2 className="h-4 w-4 shrink-0 text-[#0f2942] dark:text-sky-400" />
              <h2>Informasi Pengembang Aplikasi</h2>
            </div>
            <p className="mt-2 font-semibold text-slate-800 dark:text-slate-200">
              {DEVELOPER_IDENTITY.attributionText}
            </p>
            <div className="mt-2 space-y-1.5 text-slate-600 dark:text-slate-400">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <GitBranch className="h-3.5 w-3.5 shrink-0" />
                <span>GitHub:</span>
                <a
                  href={DEVELOPER_IDENTITY.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold break-all text-sky-700 hover:underline dark:text-sky-400"
                >
                  {DEVELOPER_IDENTITY.githubUsername}
                </a>
              </p>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <Mail className="h-3.5 w-3.5 shrink-0" />
                <span>Email:</span>
                <a
                  href={DEVELOPER_IDENTITY.mailtoUrl}
                  className="font-semibold break-all text-sky-700 hover:underline dark:text-sky-400"
                >
                  {DEVELOPER_IDENTITY.email}
                </a>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
