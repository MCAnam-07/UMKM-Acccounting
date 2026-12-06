import { D, Decimal, type DecimalInput, round2, toMoneyNumber } from "@/lib/accounting/money";
import { AppError } from "@/lib/errors";
import type { NormalBalance } from "@/lib/types/domain";

export interface RawJournalLineInput {
  accountId: string;
  description?: string;
  debit: DecimalInput;
  credit: DecimalInput;
}

export interface ValidatedJournalLine {
  accountId: string;
  lineOrder: number;
  description: string;
  debit: Decimal;
  credit: Decimal;
  debitNumber: number;
  creditNumber: number;
}

export interface ValidatedJournalPayload {
  lines: ValidatedJournalLine[];
  totalDebit: Decimal;
  totalCredit: Decimal;
  totalDebitNumber: number;
  totalCreditNumber: number;
}

/**
 * Validates double-entry bookkeeping invariants:
 * 1. Minimum 2 non-zero lines
 * 2. No negative amounts
 * 3. Each line is strictly debit OR credit (never both positive, never both zero)
 * 4. Total Debit === Total Credit > 0 using exact Decimal arithmetic
 */
export function validateDoubleEntryLines(rawLines: RawJournalLineInput[]): ValidatedJournalPayload {
  if (!Array.isArray(rawLines) || rawLines.length < 2) {
    throw new AppError(
      "UNBALANCED_JOURNAL",
      "Jurnal berpasangan wajib memiliki minimal 2 baris (debit dan kredit).",
      400,
    );
  }

  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);
  const validatedLines: ValidatedJournalLine[] = [];

  rawLines.forEach((raw, idx) => {
    if (!raw.accountId || typeof raw.accountId !== "string") {
      throw new AppError("VALIDATION_ERROR", `Baris jurnal ke-${idx + 1} belum memilih akun.`, 400);
    }

    const debit = round2(raw.debit ?? 0);
    const credit = round2(raw.credit ?? 0);

    if (debit.isNegative() || credit.isNegative()) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Nilai debit/kredit pada baris ke-${idx + 1} tidak boleh bernilai negatif.`,
        400,
      );
    }

    if (debit.gt(0) && credit.gt(0)) {
      throw new AppError(
        "UNBALANCED_JOURNAL",
        `Baris jurnal ke-${idx + 1} tidak boleh mengisi debit dan kredit secara bersamaan.`,
        400,
      );
    }

    if (debit.isZero() && credit.isZero()) {
      return; // Skip zero filler lines if any, we re-check line count >= 2 below
    }

    totalDebit = totalDebit.plus(debit);
    totalCredit = totalCredit.plus(credit);

    validatedLines.push({
      accountId: raw.accountId,
      lineOrder: validatedLines.length + 1,
      description: (raw.description ?? "").trim(),
      debit,
      credit,
      debitNumber: toMoneyNumber(debit),
      creditNumber: toMoneyNumber(credit),
    });
  });

  if (validatedLines.length < 2) {
    throw new AppError(
      "UNBALANCED_JOURNAL",
      "Jurnal akuntansi wajib memiliki minimal 2 baris bernilai lebih dari Rp 0.",
      400,
    );
  }

  if (totalDebit.lte(0) || totalCredit.lte(0)) {
    throw new AppError(
      "UNBALANCED_JOURNAL",
      "Total nilai jurnal harus lebih besar dari Rp 0.",
      400,
    );
  }

  if (!totalDebit.equals(totalCredit)) {
    throw new AppError(
      "UNBALANCED_JOURNAL",
      `Jurnal tidak seimbang: Total Debit (${totalDebit.toFixed(2)}) tidak sama dengan Total Kredit (${totalCredit.toFixed(2)}).`,
      400,
    );
  }

  return {
    lines: validatedLines,
    totalDebit,
    totalCredit,
    totalDebitNumber: toMoneyNumber(totalDebit),
    totalCreditNumber: toMoneyNumber(totalCredit),
  };
}

/**
 * Computes signed movement of an account according to its normal balance.
 * DEBIT normal balance -> debit - credit
 * CREDIT normal balance -> credit - debit
 */
export function computeSignedBalance(
  normalBalance: NormalBalance,
  debitTotal: DecimalInput,
  creditTotal: DecimalInput,
): Decimal {
  const d = round2(debitTotal);
  const c = round2(creditTotal);
  return normalBalance === "DEBIT" ? d.minus(c) : c.minus(d);
}

/**
 * Produces exact mirror reversal lines (flipping debit <-> credit) for audit-safe journal reversal.
 */
export function buildReversalLines(
  originalLines: Array<{ accountId: string; description: string; debit: DecimalInput; credit: DecimalInput }>,
  reversalReason: string,
): RawJournalLineInput[] {
  return originalLines.map((line) => ({
    accountId: line.accountId,
    description: line.description
      ? `[Pembalik] ${line.description} — ${reversalReason}`
      : `[Pembalik] ${reversalReason}`,
    debit: D(line.credit),
    credit: D(line.debit),
  }));
}
