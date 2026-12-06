"use client";

import { DatabaseBackup, Download, ShieldAlert, Upload } from "lucide-react";
import React, { useCallback, useEffect, useState } from "react";
import { useAppUi } from "@/components/providers";
import { Modal, PageHeader, StatusBadge } from "@/components/ui/common";
import { formatDateId } from "@/lib/utils/format";

export default function PengaturanBackupPage() {
  const { notify, setThemeExplicit } = useAppUi();
  const [settings, setSettings] = useState({
    dateFormat: "dd/MM/yyyy",
    defaultTaxRate: 0,
    taxEnabled: false,
    taxName: "PB1 / PPN",
    themePreference: "system" as "light" | "dark" | "system",
  });
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [backendInfo, setBackendInfo] = useState<{ label: string; description: string } | null>(
    null,
  );
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [backupJsonObject, setBackupJsonObject] = useState<unknown>(null);
  const [backupFileName, setBackupFileName] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    const res = await fetch("/api/settings");
    if (res.ok) {
      const json = await res.json();
      if (json.settings) {
        setSettings({
          dateFormat: json.settings.dateFormat,
          defaultTaxRate: json.settings.defaultTaxRate,
          taxEnabled: json.settings.taxEnabled,
          taxName: json.settings.taxName,
          themePreference: json.settings.themePreference,
        });
      }
      setAuditLogs(json.auditLogs ?? []);
      setBackendInfo(json.backend ?? null);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadSettings();
    });
  }, [loadSettings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const json = await res.json();
      if (!res.ok) {
        notify({ kind: "error", title: "Gagal menyimpan pengaturan", description: json.error });
        return;
      }
      if (settings.themePreference === "dark" || settings.themePreference === "light") {
        setThemeExplicit(settings.themePreference);
      }
      notify({ kind: "success", title: "Pengaturan sistem berhasil diperbarui!" });
      loadSettings();
    } finally {
      setSaving(false);
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed.application !== "UMKM Accounting" || !parsed.tables) {
        notify({
          kind: "error",
          title: "Berkas tidak valid",
          description: "Berkas JSON bukan merupakan cadangan resmi UMKM Accounting.",
        });
        return;
      }
      setBackupJsonObject(parsed);
      setBackupFileName(file.name);
      setRestoreModalOpen(true);
    } catch {
      notify({ kind: "error", title: "Format JSON rusak atau tidak terbaca." });
    }
  };

  const handleConfirmRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/backup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        backup: backupJsonObject,
        confirmationText: confirmText,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      notify({ kind: "error", title: "Pemulihan dibatalkan", description: json.error });
      return;
    }
    notify({
      kind: "success",
      title: "Database berhasil dipulihkan!",
      description: `${json.journalCount} jurnal tervalidasi berhasil dimuat kembali.`,
    });
    setRestoreModalOpen(false);
    setConfirmText("");
    loadSettings();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Sistem, Pajak, Backup & Audit Log"
        subtitle="Konfigurasi tarif pajak opsional, tampilan aplikasi, pencadangan JSON/XLSX/CSV, dan jejak audit keamanan."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Konfigurasi Pajak & Tampilan */}
        <form onSubmit={handleSaveSettings} className="card-surface space-y-4 p-5">
          <h2 className="text-sm font-bold">Konfigurasi Pajak Fleksibel & Preferensi</h2>

          <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
            <div>
              <p className="font-semibold">Aktifkan Pajak Default pada Penjualan</p>
              <p className="text-slate-500">
                Tarif pajak tetap dapat disesuaikan pada setiap transaksi tanpa mengunci aturan.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.taxEnabled}
              onChange={(e) => setSettings({ ...settings, taxEnabled: e.target.checked })}
              className="h-4 w-4 accent-[#0f2942]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Nama Pajak</label>
              <input
                value={settings.taxName}
                onChange={(e) => setSettings({ ...settings, taxName: e.target.value })}
                placeholder="PB1 / PPN"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Tarif Default (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={settings.defaultTaxRate}
                onChange={(e) =>
                  setSettings({ ...settings, defaultTaxRate: Number(e.target.value) })
                }
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Format Tanggal</label>
              <select
                value={settings.dateFormat}
                onChange={(e) => setSettings({ ...settings, dateFormat: e.target.value })}
                className="input-field"
              >
                <option value="dd/MM/yyyy">dd/MM/yyyy (Indonesia)</option>
                <option value="dd MMM yyyy">dd MMM yyyy</option>
                <option value="yyyy-MM-dd">yyyy-MM-dd (ISO)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Preferensi Tema</label>
              <select
                value={settings.themePreference}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    themePreference: e.target.value as "light" | "dark" | "system",
                  })
                }
                className="input-field"
              >
                <option value="light">Mode Terang (Light)</option>
                <option value="dark">Mode Gelap (Dark)</option>
                <option value="system">Mengikuti Sistem</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/70">
            <p className="font-semibold">Metode Penilaian Persediaan Aktif:</p>
            <p className="text-slate-600 dark:text-slate-300">
              Rata-Rata Tertimbang Bergerak (<em>Moving Weighted Average</em>) • Mata Uang: Rupiah (IDR)
            </p>
            {backendInfo && (
              <p className="mt-1 text-[11px] text-slate-500">
                Mode Database: <strong>{backendInfo.label}</strong> — {backendInfo.description}
              </p>
            )}
          </div>

          <button type="submit" disabled={saving} className="btn-primary w-full">
            {saving ? "Menyimpan..." : "Simpan Pengaturan"}
          </button>
        </form>

        {/* Backup & Restore Database */}
        <div className="card-surface space-y-4 p-5">
          <div className="flex items-center gap-2">
            <DatabaseBackup className="h-4 w-4 text-[#0f2942] dark:text-sky-400" />
            <h2 className="text-sm font-bold">Pencadangan (Backup) & Pemulihan Data</h2>
          </div>

          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Unduh salinan lengkap seluruh 30 tabel data usaha Anda dalam format <strong>JSON</strong> untuk pencadangan penuh, atau ekspor tabel jurnal & persediaan ke <strong>XLSX / CSV</strong>.
          </p>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <a href="/api/backup" className="btn-primary text-xs">
              <Download className="h-4 w-4" />
              <span>Unduh Backup Lengkap (.json)</span>
            </a>
            <a
              href="/api/reports/export?type=GENERAL_JOURNAL&format=xlsx"
              className="btn-secondary text-xs"
            >
              <Download className="h-4 w-4" />
              <span>Ekspor Jurnal (.xlsx)</span>
            </a>
            <a
              href="/api/reports/export?type=INVENTORY_REPORT&format=csv"
              className="btn-secondary text-xs"
            >
              <Download className="h-4 w-4" />
              <span>Ekspor Tabel Stok (.csv)</span>
            </a>
            <label className="btn-secondary cursor-pointer text-xs">
              <Upload className="h-4 w-4" />
              <span>Pulihkan dari Berkas JSON</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleSelectBackupFile}
                className="hidden"
              />
            </label>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200">
            <strong>Perlindungan Keamanan Pemulihan:</strong> Sistem memvalidasi keseimbangan seluruh jurnal di dalam berkas JSON terlebih dahulu dan mewajibkan konfirmasi eksplisit sebelum menimpa data.
          </div>
        </div>
      </div>

      {/* Audit Log */}
      <div className="card-surface overflow-x-auto p-5">
        <h2 className="mb-3 text-sm font-bold">Audit Log Aktivitas Penting</h2>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
            <tr>
              <th className="pb-2">Waktu</th>
              <th className="pb-2">Aksi</th>
              <th className="pb-2">Modul</th>
              <th className="pb-2">Ringkasan Jejak Audit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {auditLogs.map((log) => (
              <tr key={String(log.id)}>
                <td className="py-2 whitespace-nowrap">
                  {formatDateId(String(log.createdAt), "dd/MM/yyyy HH:mm")}
                </td>
                <td className="py-2">
                  <StatusBadge variant="info">{String(log.action)}</StatusBadge>
                </td>
                <td className="py-2 font-mono text-slate-500">{String(log.entityType)}</td>
                <td className="py-2">{String(log.summary)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Modal Konfirmasi Pemulihan Data */}
      <Modal
        open={restoreModalOpen}
        onClose={() => setRestoreModalOpen(false)}
        title="Konfirmasi Pemulihan Database (Restore Backup)"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleConfirmRestore} className="space-y-4 text-xs">
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <p>
              Anda akan memulihkan berkas <strong>{backupFileName}</strong>. Tindakan ini akan mengganti data transaksi usaha saat ini dengan isi berkas cadangan secara atomik.
            </p>
          </div>

          <div>
            <label className="mb-1 block font-semibold">
              Ketik <code>PULIHKAN DATA</code> untuk mengonfirmasi:
            </label>
            <input
              required
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="PULIHKAN DATA"
              className="input-field font-mono"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRestoreModalOpen(false)}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={confirmText.trim().toUpperCase() !== "PULIHKAN DATA"}
              className="btn-danger"
            >
              Validasi & Pulihkan Sekarang
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
