import type { DatabaseSync } from "node:sqlite";
import {
  buildReversalLines,
  computeSignedBalance,
  type RawJournalLineInput,
  validateDoubleEntryLines,
} from "@/lib/accounting/journal-validator";
import { D, Decimal, round2, toMoneyNumber } from "@/lib/accounting/money";
import { getDb, runInTransaction, writeAuditLog } from "@/lib/db/sqlite";
import { AppError } from "@/lib/errors";
import type {
  AccountGroup,
  JournalEntryView,
  JournalStatus,
  JournalType,
  NormalBalance,
} from "@/lib/types/domain";
import { todayIsoDate } from "@/lib/utils/format";
import { closePeriodSchema, manualJournalSchema } from "@/lib/validation/schemas";

export function assertDateInOpenPeriod(db: DatabaseSync, ownerId: string, txDate: string): void {
  const closedPeriod = db
    .prepare(
      `SELECT name, start_date, end_date
         FROM accounting_periods
        WHERE owner_id = ?
          AND status = 'CLOSED'
          AND start_date <= ?
          AND end_date >= ?
        LIMIT 1`,
    )
    .get(ownerId, txDate, txDate) as
    | { name: string; start_date: string; end_date: string }
    | undefined;

  if (closedPeriod) {
    throw new AppError(
      "PERIOD_CLOSED",
      `Tanggal transaksi (${txDate}) berada dalam periode akuntansi "${closedPeriod.name}" (${closedPeriod.start_date} s/d ${closedPeriod.end_date}) yang telah ditutup buku.`,
      400,
    );
  }
}

export function getSystemAccount(
  db: DatabaseSync,
  ownerId: string,
  systemKey: string,
): { id: string; code: string; name: string; accountGroup: AccountGroup; normalBalance: NormalBalance } {
  const row = db
    .prepare(
      `SELECT id, code, name, account_group, normal_balance
         FROM accounts
        WHERE owner_id = ? AND system_key = ? AND is_active = 1
        LIMIT 1`,
    )
    .get(ownerId, systemKey) as
    | {
        id: string;
        code: string;
        name: string;
        account_group: AccountGroup;
        normal_balance: NormalBalance;
      }
    | undefined;

  if (!row) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Akun sistem "${systemKey}" tidak ditemukan atau tidak aktif pada Daftar Akun (CoA).`,
      400,
    );
  }

  return {
    id: row.id,
    code: row.code,
    name: row.name,
    accountGroup: row.account_group,
    normalBalance: row.normal_balance,
  };
}

export function generateNextNumber(
  db: DatabaseSync,
  table: string,
  column: string,
  ownerId: string,
  prefix: string,
  dateStr: string,
): string {
  const ym = dateStr.slice(0, 7).replace("-", "");
  const fullPrefix = `${prefix}-${ym}-`;
  const row = db
    .prepare(
      `SELECT ${column} AS doc_no
         FROM ${table}
        WHERE owner_id = ? AND ${column} LIKE ?
        ORDER BY ${column} DESC
        LIMIT 1`,
    )
    .get(ownerId, `${fullPrefix}%`) as { doc_no: string } | undefined;

  let seq = 1;
  if (row?.doc_no) {
    const tail = row.doc_no.slice(fullPrefix.length);
    const parsed = Number.parseInt(tail, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      seq = parsed + 1;
    }
  }
  return `${fullPrefix}${String(seq).padStart(4, "0")}`;
}

/**
 * Merges journal lines targeting the same side & account within auto-generated system entries
 * while keeping manual descriptions clear.
 */
export function mergeSameSideJournalLines(lines: RawJournalLineInput[]): RawJournalLineInput[] {
  const merged = new Map<string, { accountId: string; description: string; debit: Decimal; credit: Decimal }>();

  for (const line of lines) {
    const d = round2(line.debit ?? 0);
    const c = round2(line.credit ?? 0);
    if (d.isZero() && c.isZero()) continue;
    const side = d.gt(0) ? "D" : "C";
    const key = `${line.accountId}:${side}`;
    const existing = merged.get(key);
    if (existing) {
      existing.debit = existing.debit.plus(d);
      existing.credit = existing.credit.plus(c);
    } else {
      merged.set(key, {
        accountId: line.accountId,
        description: line.description ?? "",
        debit: d,
        credit: c,
      });
    }
  }

  return Array.from(merged.values());
}

export interface PostJournalParams {
  ownerId: string;
  entryNumber?: string;
  entryDate: string;
  journalType: JournalType;
  referenceType?: string;
  referenceId?: string | null;
  description: string;
  lines: RawJournalLineInput[];
  reversesEntryId?: string | null;
  idempotencyKey?: string | null;
}

export function postJournalEntryInTx(db: DatabaseSync, params: PostJournalParams): {
  id: string;
  entryNumber: string;
  totalDebit: number;
  totalCredit: number;
} {
  assertDateInOpenPeriod(db, params.ownerId, params.entryDate);

  if (params.idempotencyKey) {
    const existing = db
      .prepare(
        `SELECT id, entry_number, total_debit, total_credit
           FROM journal_entries
          WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(params.ownerId, params.idempotencyKey) as
      | { id: string; entry_number: string; total_debit: number; total_credit: number }
      | undefined;
    if (existing) {
      return {
        id: existing.id,
        entryNumber: existing.entry_number,
        totalDebit: existing.total_debit,
        totalCredit: existing.total_credit,
      };
    }
  }

  const validated = validateDoubleEntryLines(params.lines);

  // Verify every account belongs to ownerId and is active
  const checkAccStmt = db.prepare(
    `SELECT id, is_active FROM accounts WHERE id = ? AND owner_id = ?`,
  );
  for (const line of validated.lines) {
    const acc = checkAccStmt.get(line.accountId, params.ownerId) as
      | { id: string; is_active: number }
      | undefined;
    if (!acc) {
      throw new AppError(
        "FORBIDDEN",
        "Akun pada baris jurnal tidak ditemukan atau bukan milik usaha ini.",
        403,
      );
    }
    if (!acc.is_active) {
      throw new AppError("VALIDATION_ERROR", "Tidak dapat memposting jurnal ke akun yang nonaktif.", 400);
    }
  }

  const entryId = crypto.randomUUID();
  const entryNumber =
    params.entryNumber?.trim() ||
    generateNextNumber(db, "journal_entries", "entry_number", params.ownerId, "JRN", params.entryDate);

  db.prepare(
    `INSERT INTO journal_entries (
       id, owner_id, entry_number, entry_date, journal_type, reference_type, reference_id,
       description, total_debit, total_credit, status, reverses_entry_id, idempotency_key
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?, ?)`,
  ).run(
    entryId,
    params.ownerId,
    entryNumber,
    params.entryDate,
    params.journalType,
    params.referenceType ?? "MANUAL",
    params.referenceId ?? null,
    params.description.trim(),
    validated.totalDebitNumber,
    validated.totalCreditNumber,
    params.reversesEntryId ?? null,
    params.idempotencyKey ?? null,
  );

  const insertLineStmt = db.prepare(
    `INSERT INTO journal_lines (
       id, owner_id, journal_entry_id, account_id, line_order, description, debit, credit
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const line of validated.lines) {
    insertLineStmt.run(
      crypto.randomUUID(),
      params.ownerId,
      entryId,
      line.accountId,
      line.lineOrder,
      line.description,
      line.debitNumber,
      line.creditNumber,
    );
  }

  return {
    id: entryId,
    entryNumber,
    totalDebit: validated.totalDebitNumber,
    totalCredit: validated.totalCreditNumber,
  };
}

export function reverseJournalInTx(
  db: DatabaseSync,
  params: {
    ownerId: string;
    originalJournalId: string;
    reason: string;
    reversalDate?: string;
    allowOperationalSource?: boolean;
  },
): { id: string; entryNumber: string } {
  const entry = db
    .prepare(
      `SELECT id, entry_number, entry_date, journal_type, reference_type, status
         FROM journal_entries
        WHERE id = ? AND owner_id = ?`,
    )
    .get(params.originalJournalId, params.ownerId) as
    | {
        id: string;
        entry_number: string;
        entry_date: string;
        journal_type: JournalType;
        reference_type: string;
        status: JournalStatus;
      }
    | undefined;

  if (!entry) {
    throw new AppError("NOT_FOUND", "Jurnal akuntansi tidak ditemukan.", 404);
  }

  if (entry.status === "REVERSED") {
    throw new AppError("VALIDATION_ERROR", `Jurnal ${entry.entry_number} sudah pernah dibalik sebelumnya.`, 400);
  }

  if (entry.journal_type === "REVERSAL") {
    throw new AppError("VALIDATION_ERROR", "Jurnal pembalik tidak dapat dibalik ulang.", 400);
  }

  if (
    !params.allowOperationalSource &&
    ["SALE", "PURCHASE", "EXPENSE"].includes(entry.reference_type)
  ) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Jurnal ${entry.entry_number} berasal dari modul ${entry.reference_type}. Lakukan pembatalan/retur melalui halaman transaksi terkait agar persediaan, utang, dan piutang ikut disesuaikan secara konsisten.`,
      400,
    );
  }

  const lines = db
    .prepare(
      `SELECT account_id, description, debit, credit
         FROM journal_lines
        WHERE journal_entry_id = ? AND owner_id = ?
        ORDER BY line_order ASC`,
    )
    .all(entry.id, params.ownerId) as Array<{
    account_id: string;
    description: string;
    debit: number;
    credit: number;
  }>;

  const revDate = params.reversalDate || todayIsoDate();
  const reversalLines = buildReversalLines(
    lines.map((l) => ({
      accountId: l.account_id,
      description: l.description,
      debit: l.debit,
      credit: l.credit,
    })),
    params.reason,
  );

  const created = postJournalEntryInTx(db, {
    ownerId: params.ownerId,
    entryDate: revDate,
    journalType: "REVERSAL",
    referenceType: `${entry.reference_type}_REVERSAL`,
    referenceId: entry.id,
    description: `Pembalikan Jurnal ${entry.entry_number}: ${params.reason}`,
    lines: reversalLines,
    reversesEntryId: entry.id,
  });

  db.prepare(
    `UPDATE journal_entries
        SET status = 'REVERSED', reversed_by_id = ?
      WHERE id = ? AND owner_id = ?`,
  ).run(created.id, entry.id, params.ownerId);

  writeAuditLog(db, {
    ownerId: params.ownerId,
    action: "JOURNAL_REVERSED",
    entityType: "journal_entries",
    entityId: entry.id,
    summary: `Membalik jurnal ${entry.entry_number} dengan jurnal pembalik ${created.entryNumber} (${params.reason})`,
  });

  return { id: created.id, entryNumber: created.entryNumber };
}

export function createManualJournal(ownerId: string, rawInput: unknown) {
  const input = manualJournalSchema.parse(rawInput);
  return runInTransaction((tx) => {
    const created = postJournalEntryInTx(tx, {
      ownerId,
      entryNumber: input.entryNumber,
      entryDate: input.entryDate,
      journalType: input.journalType,
      referenceType: "MANUAL",
      description: input.description,
      lines: input.lines,
    });

    writeAuditLog(tx, {
      ownerId,
      action: "MANUAL_JOURNAL_CREATED",
      entityType: "journal_entries",
      entityId: created.id,
      summary: `Membuat jurnal manual ${created.entryNumber}: ${input.description}`,
    });

    return created;
  });
}

export function reverseManualJournal(ownerId: string, journalId: string, reason: string, reversalDate?: string) {
  if (!reason || reason.trim().length < 3) {
    throw new AppError("VALIDATION_ERROR", "Alasan pembalikan jurnal wajib diisi minimal 3 karakter.");
  }
  return runInTransaction((tx) =>
    reverseJournalInTx(tx, {
      ownerId,
      originalJournalId: journalId,
      reason: reason.trim(),
      reversalDate,
      allowOperationalSource: false,
    }),
  );
}

export function listJournalEntries(
  ownerId: string,
  filters?: {
    startDate?: string;
    endDate?: string;
    journalType?: string;
    search?: string;
    referenceId?: string;
    limit?: number;
  },
): JournalEntryView[] {
  const db = getDb();
  const conditions = ["je.owner_id = ?"];
  const params: Array<string | number> = [ownerId];

  if (filters?.startDate) {
    conditions.push("je.entry_date >= ?");
    params.push(filters.startDate);
  }
  if (filters?.endDate) {
    conditions.push("je.entry_date <= ?");
    params.push(filters.endDate);
  }
  if (filters?.journalType && filters.journalType !== "ALL") {
    conditions.push("je.journal_type = ?");
    params.push(filters.journalType);
  }
  if (filters?.referenceId) {
    conditions.push("je.reference_id = ?");
    params.push(filters.referenceId);
  }
  if (filters?.search?.trim()) {
    conditions.push("(je.entry_number LIKE ? OR je.description LIKE ?)");
    const q = `%${filters.search.trim()}%`;
    params.push(q, q);
  }

  const limit = filters?.limit ?? 200;
  params.push(limit);

  const headers = db
    .prepare(
      `SELECT je.*
         FROM journal_entries je
        WHERE ${conditions.join(" AND ")}
        ORDER BY je.entry_date DESC, je.created_at DESC, je.entry_number DESC
        LIMIT ?`,
    )
    .all(...params) as Array<Record<string, unknown>>;

  if (headers.length === 0) return [];

  const ids = headers.map((h) => String(h.id));
  const placeholders = ids.map(() => "?").join(",");
  const lines = db
    .prepare(
      `SELECT jl.*, a.code AS account_code, a.name AS account_name, a.account_group
         FROM journal_lines jl
         JOIN accounts a ON a.id = jl.account_id
        WHERE jl.owner_id = ? AND jl.journal_entry_id IN (${placeholders})
        ORDER BY jl.line_order ASC`,
    )
    .all(ownerId, ...ids) as Array<Record<string, unknown>>;

  const linesByEntry = new Map<string, JournalEntryView["lines"]>();
  for (const row of lines) {
    const eid = String(row.journal_entry_id);
    const arr = linesByEntry.get(eid) ?? [];
    arr.push({
      id: String(row.id),
      accountId: String(row.account_id),
      accountCode: String(row.account_code),
      accountName: String(row.account_name),
      accountGroup: row.account_group as AccountGroup,
      lineOrder: Number(row.line_order),
      description: String(row.description ?? ""),
      debit: Number(row.debit),
      credit: Number(row.credit),
    });
    linesByEntry.set(eid, arr);
  }

  return headers.map((h) => ({
    id: String(h.id),
    entryNumber: String(h.entry_number),
    entryDate: String(h.entry_date),
    journalType: h.journal_type as JournalType,
    referenceType: String(h.reference_type),
    referenceId: h.reference_id ? String(h.reference_id) : null,
    description: String(h.description),
    totalDebit: Number(h.total_debit),
    totalCredit: Number(h.total_credit),
    status: h.status as JournalStatus,
    reversesEntryId: h.reverses_entry_id ? String(h.reverses_entry_id) : null,
    reversedById: h.reversed_by_id ? String(h.reversed_by_id) : null,
    createdAt: String(h.created_at),
    lines: linesByEntry.get(String(h.id)) ?? [],
  }));
}

export function listAccountingPeriods(ownerId: string) {
  const db = getDb();
  return db
    .prepare(
      `SELECT id, name, start_date AS startDate, end_date AS endDate, status,
              closed_at AS closedAt, closing_journal_id AS closingJournalId, created_at AS createdAt
         FROM accounting_periods
        WHERE owner_id = ?
        ORDER BY start_date DESC`,
    )
    .all(ownerId);
}

/**
 * Closes an accounting period:
 * 1. Posts a CLOSING journal zeroing temporary accounts (REVENUE, COGS, EXPENSE, and EQUITY_DRAWING)
 *    into Retained Earnings (3-1300) for [startDate, endDate] if non-zero.
 * 2. Marks the accounting period as CLOSED so no backdated edits/transactions can alter it.
 */
export function closeAccountingPeriod(ownerId: string, rawInput: unknown) {
  const input = closePeriodSchema.parse(rawInput);
  if (input.startDate > input.endDate) {
    throw new AppError("VALIDATION_ERROR", "Tanggal mulai periode tidak boleh melebihi tanggal akhir periode.");
  }

  return runInTransaction((tx) => {
    const overlap = tx
      .prepare(
        `SELECT name FROM accounting_periods
          WHERE owner_id = ? AND status = 'CLOSED'
            AND NOT (end_date < ? OR start_date > ?)
          LIMIT 1`,
      )
      .get(ownerId, input.startDate, input.endDate) as { name: string } | undefined;

    if (overlap) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Rentang tanggal bertabrakan dengan periode "${overlap.name}" yang sudah ditutup.`,
      );
    }

    const retainedEarnings = getSystemAccount(tx, ownerId, "RETAINED_EARNINGS");

    const tempBalances = tx
      .prepare(
        `SELECT a.id, a.code, a.name, a.account_group, a.normal_balance, a.system_key,
                COALESCE(SUM(jl.debit), 0) AS sum_debit,
                COALESCE(SUM(jl.credit), 0) AS sum_credit
           FROM accounts a
           JOIN journal_lines jl ON jl.account_id = a.id
           JOIN journal_entries je ON je.id = jl.journal_entry_id
          WHERE a.owner_id = ?
            AND je.owner_id = ?
            AND je.entry_date >= ?
            AND je.entry_date <= ?
            AND (a.account_group IN ('REVENUE', 'COGS', 'EXPENSE') OR a.system_key = 'EQUITY_DRAWING')
          GROUP BY a.id`,
      )
      .all(ownerId, ownerId, input.startDate, input.endDate) as Array<{
      id: string;
      code: string;
      name: string;
      account_group: AccountGroup;
      normal_balance: NormalBalance;
      system_key: string | null;
      sum_debit: number;
      sum_credit: number;
    }>;

    const closingLines: RawJournalLineInput[] = [];
    let netRetainedDelta = new Decimal(0); // Credit - Debit needed on Retained Earnings

    for (const row of tempBalances) {
      const netDebitMinusCredit = round2(D(row.sum_debit).minus(row.sum_credit));
      if (netDebitMinusCredit.isZero()) continue;

      if (netDebitMinusCredit.gt(0)) {
        // Account currently has net Debit balance -> Credit it to zero
        closingLines.push({
          accountId: row.id,
          description: `Penutupan saldo ${row.name}`,
          debit: 0,
          credit: netDebitMinusCredit,
        });
        netRetainedDelta = netRetainedDelta.minus(netDebitMinusCredit);
      } else {
        // Account currently has net Credit balance -> Debit it to zero
        const absVal = netDebitMinusCredit.abs();
        closingLines.push({
          accountId: row.id,
          description: `Penutupan saldo ${row.name}`,
          debit: absVal,
          credit: 0,
        });
        netRetainedDelta = netRetainedDelta.plus(absVal);
      }
    }

    let closingJournalId: string | null = null;
    if (closingLines.length > 0) {
      if (netRetainedDelta.gt(0)) {
        closingLines.push({
          accountId: retainedEarnings.id,
          description: `Ikhtisar laba bersih ke Laba Ditahan (${input.name})`,
          debit: 0,
          credit: netRetainedDelta,
        });
      } else if (netRetainedDelta.lt(0)) {
        closingLines.push({
          accountId: retainedEarnings.id,
          description: `Ikhtisar rugi bersih & prive ke Laba Ditahan (${input.name})`,
          debit: netRetainedDelta.abs(),
          credit: 0,
        });
      }

      if (closingLines.length >= 2) {
        const jrn = postJournalEntryInTx(tx, {
          ownerId,
          entryDate: input.endDate,
          journalType: "CLOSING",
          referenceType: "PERIOD_CLOSE",
          description: `Jurnal Penutup Periode ${input.name} (${input.startDate} s/d ${input.endDate})`,
          lines: closingLines,
        });
        closingJournalId = jrn.id;
      }
    }

    const existingPeriod = tx
      .prepare(
        `SELECT id FROM accounting_periods WHERE owner_id = ? AND start_date = ? AND end_date = ?`,
      )
      .get(ownerId, input.startDate, input.endDate) as { id: string } | undefined;

    const periodId = existingPeriod?.id ?? crypto.randomUUID();
    if (existingPeriod) {
      tx.prepare(
        `UPDATE accounting_periods
            SET name = ?, status = 'CLOSED', closed_at = datetime('now'), closing_journal_id = ?
          WHERE id = ? AND owner_id = ?`,
      ).run(input.name, closingJournalId, periodId, ownerId);
    } else {
      tx.prepare(
        `INSERT INTO accounting_periods (id, owner_id, name, start_date, end_date, status, closed_at, closing_journal_id)
         VALUES (?, ?, ?, ?, ?, 'CLOSED', datetime('now'), ?)`,
      ).run(periodId, ownerId, input.name, input.startDate, input.endDate, closingJournalId);
    }

    writeAuditLog(tx, {
      ownerId,
      action: "PERIOD_CLOSED",
      entityType: "accounting_periods",
      entityId: periodId,
      summary: `Menutup buku periode akuntansi "${input.name}" (${input.startDate} s/d ${input.endDate})`,
    });

    return {
      periodId,
      closingJournalId,
      signedBalanceHelperUsed: toMoneyNumber(computeSignedBalance("CREDIT", 0, netRetainedDelta)),
    };
  });
}
