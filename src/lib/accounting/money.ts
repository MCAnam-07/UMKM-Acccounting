import Decimal from "decimal.js";
import { AppError } from "@/lib/errors";

// High-precision Decimal configuration for financial & inventory calculations
Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export type DecimalInput = Decimal | string | number;

export function D(value: DecimalInput | null | undefined): Decimal {
  if (value === null || value === undefined || value === "") {
    return new Decimal(0);
  }
  try {
    const dec = new Decimal(value);
    if (!dec.isFinite()) {
      throw new AppError("VALIDATION_ERROR", `Nilai numerik tidak valid: ${String(value)}`);
    }
    return dec;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("VALIDATION_ERROR", `Format angka tidak valid: ${String(value)}`);
  }
}

export function round2(value: DecimalInput): Decimal {
  return D(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function round4(value: DecimalInput): Decimal {
  return D(value).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

export function round6(value: DecimalInput): Decimal {
  return D(value).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

export function toMoneyString(value: DecimalInput): string {
  return round2(value).toFixed(2);
}

export function toMoneyNumber(value: DecimalInput): number {
  return round2(value).toNumber();
}

export function toQtyString(value: DecimalInput): string {
  return round4(value).toFixed(4);
}

export function toQtyNumber(value: DecimalInput): number {
  return round4(value).toNumber();
}

export function toRateString(value: DecimalInput): string {
  return round6(value).toFixed(6);
}

export function sumDecimals(values: DecimalInput[]): Decimal {
  return values.reduce<Decimal>((acc, item) => acc.plus(D(item)), new Decimal(0));
}

export { Decimal };
