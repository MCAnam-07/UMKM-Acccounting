import { type ClassValue, clsx } from "clsx";
import { format, isValid, parseISO } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatRupiah(value: number | string | null | undefined, showDecimals = false): string {
  const num = typeof value === "string" ? Number(value) : value ?? 0;
  if (!Number.isFinite(num)) return "Rp 0";
  const isNegative = num < 0;
  const absVal = Math.abs(num);
  const formatted = new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(absVal);
  return isNegative ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

export function formatRupiahCompact(value: number | string | null | undefined): string {
  const num = typeof value === "string" ? Number(value) : value ?? 0;
  if (!Number.isFinite(num) || num === 0) return "Rp 0";
  const sign = num < 0 ? "-" : "";
  const abs = Math.abs(num);
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace(/\.0$/, "")}jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000)}rb`;
  }
  return `${sign}Rp ${Math.round(abs)}`;
}

export function formatQuantity(value: number | string | null | undefined, maxDecimals = 2): string {
  const num = typeof value === "string" ? Number(value) : value ?? 0;
  if (!Number.isFinite(num)) return "0";
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(num);
}

export function formatPercent(value: number | string | null | undefined, decimals = 1): string {
  const num = typeof value === "string" ? Number(value) : value ?? 0;
  if (!Number.isFinite(num)) return "0%";
  return `${new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num)}%`;
}

export function formatDateId(dateInput: string | Date | null | undefined, pattern = "dd MMM yyyy"): string {
  if (!dateInput) return "-";
  const parsed = typeof dateInput === "string" ? parseISO(dateInput) : dateInput;
  if (!isValid(parsed)) return String(dateInput);
  return format(parsed, pattern, { locale: idLocale });
}

export function todayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatPaymentMethodLabel(method: string): string {
  const map: Record<string, string> = {
    CASH: "Tunai",
    TRANSFER: "Transfer / QRIS",
    CREDIT: "Kredit",
  };
  return map[method] ?? method;
}

export function formatInventoryModeLabel(mode: string): string {
  const map: Record<string, string> = {
    MADE_TO_ORDER: "Resep Langsung",
    FINISHED_GOODS: "Stok Barang Jadi",
  };
  return map[mode] ?? mode;
}

export function formatExpenseKindLabel(kind: string): string {
  const map: Record<string, string> = {
    OPERATIONAL: "Operasional",
    PRODUCTION: "Produksi",
    ASSET_PURCHASE: "Pembelian Aset",
    OWNER_DRAWING: "Prive Pemilik",
  };
  return map[kind] ?? kind;
}

export function formatJournalTypeLabel(type: string): string {
  const map: Record<string, string> = {
    GENERAL: "Jurnal Umum",
    SALES: "Penjualan",
    PURCHASE: "Pembelian",
    CASH_RECEIPT: "Kas Masuk",
    CASH_DISBURSEMENT: "Kas Keluar",
    PRODUCTION: "Produksi",
    ADJUSTMENT: "Penyesuaian",
    CLOSING: "Penutup",
    REVERSAL: "Pembalik",
  };
  return map[type] ?? type;
}

export function formatDocumentStatusLabel(status: string): string {
  const map: Record<string, string> = {
    COMPLETED: "Selesai",
    POSTED: "Diposting",
    REVERSED: "Dibalik",
    RETURNED: "Retur",
    VOIDED: "Dibatalkan",
    UNPAID: "Belum Lunas",
    PARTIAL: "Cicilan",
    PAID: "Lunas",
    OPEN: "Terbuka",
    CLOSED: "Ditutup",
  };
  return map[status] ?? status;
}

export function formatMovementTypeLabel(type: string): string {
  const map: Record<string, string> = {
    IN: "Stok Masuk",
    OUT: "Stok Keluar",
    ADJUSTMENT_IN: "Penyesuaian (+)",
    ADJUSTMENT_OUT: "Penyesuaian (-)",
  };
  return map[type] ?? type;
}

export function formatAccountGroupLabel(group: string): string {
  const map: Record<string, string> = {
    ASSET: "Aset",
    LIABILITY: "Liabilitas",
    EQUITY: "Ekuitas",
    REVENUE: "Pendapatan",
    COGS: "HPP",
    EXPENSE: "Beban",
  };
  return map[group] ?? group;
}

export function formatCashAccountTypeLabel(type: string): string {
  const map: Record<string, string> = {
    CASH: "Kas Tunai",
    BANK: "Rekening Bank",
    EWALLET: "Dompet Digital / QRIS",
  };
  return map[type] ?? type;
}

export function formatTxCategoryTypeLabel(type: string): string {
  const map: Record<string, string> = {
    SALES: "Penjualan",
    PURCHASE: "Pembelian",
    OPERATIONAL_EXPENSE: "Biaya Operasional",
    PRODUCTION_EXPENSE: "Beban Produksi",
    OTHER_INCOME: "Pendapatan Lain",
    OWNER_EQUITY: "Modal / Ekuitas",
  };
  return map[type] ?? type;
}

export function formatAuditActionLabel(action: string): string {
  const map: Record<string, string> = {
    USER_REGISTERED: "Registrasi Akun",
    USER_LOGIN: "Login Masuk",
    USER_LOGOUT: "Keluar Sesi",
    PASSWORD_CHANGED: "Ubah Kata Sandi",
    PASSWORD_RESET: "Reset Kata Sandi",
    PROFILE_UPDATED: "Ubah Profil",
    SETTINGS_UPDATED: "Ubah Pengaturan",
    SALE_CREATED: "Penjualan Baru",
    SALE_REVERSED: "Retur Penjualan",
    PURCHASE_CREATED: "Pembelian Baru",
    PURCHASE_REVERSED: "Batal Pembelian",
    EXPENSE_CREATED: "Pengeluaran Baru",
    EXPENSE_REVERSED: "Batal Pengeluaran",
    PRODUCTION_CREATED: "Produksi Batch",
    STOCK_ADJUSTED: "Penyesuaian Stok",
    JOURNAL_CREATED: "Jurnal Manual",
    JOURNAL_REVERSED: "Jurnal Pembalik",
    PERIOD_CLOSED: "Tutup Buku",
    CASH_OPERATION: "Mutasi Kas/Bank",
    PAYMENT_RECORDED: "Pembayaran Tagihan",
    BACKUP_RESTORED: "Pemulihan Backup",
  };
  return map[action] ?? action.replaceAll("_", " ");
}

export function formatAuditEntityLabel(entity: string): string {
  const map: Record<string, string> = {
    users: "Akun Pengguna",
    business_profiles: "Profil Usaha",
    app_settings: "Pengaturan",
    sales: "Penjualan",
    purchases: "Pembelian",
    expenses: "Pengeluaran",
    production_batches: "Produksi",
    stock_movements: "Persediaan",
    journal_entries: "Jurnal Akuntansi",
    accounting_periods: "Periode Tutup Buku",
    cash_accounts: "Kas & Bank",
    receivables: "Piutang",
    payables: "Utang",
    database_backup: "Cadangan Data",
  };
  return map[entity] ?? entity.replaceAll("_", " ");
}
