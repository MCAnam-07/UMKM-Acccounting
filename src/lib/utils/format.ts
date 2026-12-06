import { type ClassValue, clsx } from "clsx";
import { format, parseISO, isValid } from "date-fns";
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
