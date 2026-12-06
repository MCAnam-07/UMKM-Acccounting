import { D, round2, toMoneyNumber } from "@/lib/accounting/money";
import { getDb, runInTransaction, writeAuditLog } from "@/lib/db/sqlite";
import { AppError } from "@/lib/errors";
import {
  generateNextNumber,
  getSystemAccount,
  postJournalEntryInTx,
  reverseJournalInTx,
} from "@/lib/services/journal-service";
import { todayIsoDate } from "@/lib/utils/format";
import {
  cashOperationSchema,
  createExpenseSchema,
  debtPaymentSchema,
  reverseDocumentSchema,
} from "@/lib/validation/schemas";

export function listExpenses(ownerId: string, filters?: { kind?: string; status?: string }) {
  const db = getDb();
  const conds = ["e.owner_id = ?"];
  const params: Array<string> = [ownerId];

  if (filters?.kind && filters.kind !== "ALL") {
    conds.push("e.expense_kind = ?");
    params.push(filters.kind);
  }
  if (filters?.status && filters.status !== "ALL") {
    conds.push("e.status = ?");
    params.push(filters.status);
  }

  return db
    .prepare(
      `SELECT e.id, e.expense_number AS expenseNumber, e.transaction_date AS transactionDate,
              e.expense_kind AS expenseKind, tc.name AS categoryName,
              a.code AS targetAccountCode, a.name AS targetAccountName, a.account_group AS targetAccountGroup,
              ca.name AS cashAccountName, e.amount, e.description, e.attachment_url AS attachmentUrl,
              e.status, e.journal_entry_id AS journalEntryId, je.entry_number AS journalNumber
         FROM expenses e
         LEFT JOIN transaction_categories tc ON tc.id = e.category_id
         JOIN accounts a ON a.id = e.target_account_id
         JOIN cash_accounts ca ON ca.id = e.cash_account_id
         JOIN journal_entries je ON je.id = e.journal_entry_id
        WHERE ${conds.join(" AND ")}
        ORDER BY e.transaction_date DESC, e.created_at DESC
        LIMIT 200`,
    )
    .all(...params);
}

/**
 * Records an outflow while strictly separating:
 * - OPERATIONAL -> must target an EXPENSE account
 * - PRODUCTION -> must target a COGS or EXPENSE account
 * - ASSET_PURCHASE -> must target an ASSET account (NOT Income Statement!)
 * - OWNER_DRAWING -> must target an EQUITY account (Prive, NOT Income Statement!)
 */
export function createExpense(ownerId: string, rawInput: unknown) {
  const input = createExpenseSchema.parse(rawInput);

  return runInTransaction((tx) => {
    const targetAcc = tx
      .prepare("SELECT id, name, account_group, is_active FROM accounts WHERE id = ? AND owner_id = ?")
      .get(input.targetAccountId, ownerId) as
      | { id: string; name: string; account_group: string; is_active: number }
      | undefined;

    if (!targetAcc || !targetAcc.is_active) {
      throw new AppError("VALIDATION_ERROR", "Akun tujuan tidak ditemukan atau tidak aktif.");
    }

    if (input.expenseKind === "OPERATIONAL" && targetAcc.account_group !== "EXPENSE") {
      throw new AppError(
        "VALIDATION_ERROR",
        "Pengeluaran Operasional harus menggunakan akun kelompok BEBAN.",
      );
    }
    if (
      input.expenseKind === "PRODUCTION" &&
      !["COGS", "EXPENSE"].includes(targetAcc.account_group)
    ) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Beban Produksi harus menggunakan akun kelompok HPP / Beban Produksi.",
      );
    }
    if (input.expenseKind === "ASSET_PURCHASE" && targetAcc.account_group !== "ASSET") {
      throw new AppError(
        "VALIDATION_ERROR",
        "Pembelian Aset harus dicatat pada akun kelompok ASET (bukan Beban Laba Rugi).",
      );
    }
    if (input.expenseKind === "OWNER_DRAWING" && targetAcc.account_group !== "EQUITY") {
      throw new AppError(
        "VALIDATION_ERROR",
        "Penarikan Pribadi Pemilik (Prive) harus dicatat pada akun kelompok EKUITAS (bukan Beban Laba Rugi).",
      );
    }

    const cashAcc = tx
      .prepare("SELECT id, name, ledger_account_id FROM cash_accounts WHERE id = ? AND owner_id = ?")
      .get(input.cashAccountId, ownerId) as
      | { id: string; name: string; ledger_account_id: string }
      | undefined;

    if (!cashAcc) {
      throw new AppError("VALIDATION_ERROR", "Rekening kas/bank sumber dana tidak ditemukan.");
    }

    if (cashAcc.ledger_account_id === targetAcc.id) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Akun tujuan tidak boleh sama dengan akun kas/bank sumber dana. Gunakan menu Transfer Antar Rekening untuk mutasi kas.",
      );
    }

    const amount = round2(input.amount);
    const expenseId = crypto.randomUUID();
    const expenseNumber =
      input.expenseNumber?.trim() ||
      generateNextNumber(
        tx,
        "expenses",
        "expense_number",
        ownerId,
        "EXP",
        input.transactionDate,
      );

    const jrn = postJournalEntryInTx(tx, {
      ownerId,
      entryDate: input.transactionDate,
      journalType: "CASH_DISBURSEMENT",
      referenceType: "EXPENSE",
      referenceId: expenseId,
      description: `Pengeluaran ${expenseNumber} (${input.expenseKind}): ${input.description}`,
      lines: [
        {
          accountId: targetAcc.id,
          description: input.description,
          debit: amount,
          credit: 0,
        },
        {
          accountId: cashAcc.ledger_account_id,
          description: `Pembayaran melalui ${cashAcc.name}`,
          debit: 0,
          credit: amount,
        },
      ],
    });

    tx.prepare(
      `INSERT INTO expenses (
         id, owner_id, expense_number, transaction_date, expense_kind,
         category_id, target_account_id, cash_account_id, amount,
         description, attachment_url, status, journal_entry_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?)`,
    ).run(
      expenseId,
      ownerId,
      expenseNumber,
      input.transactionDate,
      input.expenseKind,
      input.categoryId || null,
      targetAcc.id,
      cashAcc.id,
      toMoneyNumber(amount),
      input.description,
      input.attachmentUrl || null,
      jrn.id,
    );

    writeAuditLog(tx, {
      ownerId,
      action: "EXPENSE_CREATED",
      entityType: "expenses",
      entityId: expenseId,
      summary: `Mencatat pengeluaran ${expenseNumber} (${input.expenseKind}) Rp ${toMoneyNumber(amount)}`,
    });

    return {
      id: expenseId,
      expenseNumber,
      journalNumber: jrn.entryNumber,
    };
  });
}

export function reverseExpense(ownerId: string, expenseId: string, rawInput: unknown) {
  const input = reverseDocumentSchema.parse(rawInput);
  const revDate = input.reversalDate || todayIsoDate();

  return runInTransaction((tx) => {
    const exp = tx
      .prepare("SELECT * FROM expenses WHERE id = ? AND owner_id = ?")
      .get(expenseId, ownerId) as Record<string, unknown> | undefined;

    if (!exp) throw new AppError("NOT_FOUND", "Data pengeluaran tidak ditemukan.", 404);
    if (exp.status !== "POSTED") {
      throw new AppError("VALIDATION_ERROR", "Pengeluaran ini sudah dibatalkan sebelumnya.");
    }

    const revJrn = reverseJournalInTx(tx, {
      ownerId,
      originalJournalId: String(exp.journal_entry_id),
      reason: `Pembatalan Pengeluaran ${String(exp.expense_number)} — ${input.reason}`,
      reversalDate: revDate,
      allowOperationalSource: true,
    });

    tx.prepare(
      "UPDATE expenses SET status = 'VOIDED', reversal_journal_id = ? WHERE id = ? AND owner_id = ?",
    ).run(revJrn.id, expenseId, ownerId);

    writeAuditLog(tx, {
      ownerId,
      action: "EXPENSE_REVERSED",
      entityType: "expenses",
      entityId: expenseId,
      summary: `Membatalkan pengeluaran ${String(exp.expense_number)} (${input.reason})`,
    });

    return { expenseId, reversalJournalNumber: revJrn.entryNumber };
  });
}

export function getCashAndBankOverview(ownerId: string) {
  const db = getDb();

  const accounts = db
    .prepare(
      `SELECT ca.id, ca.code, ca.name, ca.account_type AS accountType,
              ca.bank_name AS bankName, ca.account_number AS accountNumber,
              ca.ledger_account_id AS ledgerAccountId,
              a.code AS ledgerCode, a.name AS ledgerName,
              COALESCE(SUM(jl.debit), 0) AS totalIn,
              COALESCE(SUM(jl.credit), 0) AS totalOut,
              ROUND(COALESCE(SUM(jl.debit), 0) - COALESCE(SUM(jl.credit), 0), 2) AS balance
         FROM cash_accounts ca
         JOIN accounts a ON a.id = ca.ledger_account_id
         LEFT JOIN journal_lines jl ON jl.account_id = ca.ledger_account_id AND jl.owner_id = ca.owner_id
        WHERE ca.owner_id = ? AND ca.is_active = 1
        GROUP BY ca.id
        ORDER BY ca.code ASC`,
    )
    .all(ownerId) as Array<Record<string, unknown>>;

  const ledgerIds = accounts.map((a) => String(a.ledgerAccountId));
  let recentMutations: unknown[] = [];

  if (ledgerIds.length > 0) {
    const ph = ledgerIds.map(() => "?").join(",");
    recentMutations = db
      .prepare(
        `SELECT jl.id, je.entry_date AS entryDate, je.entry_number AS entryNumber,
                je.journal_type AS journalType, je.reference_type AS referenceType,
                je.status, a.name AS accountName,
                COALESCE(NULLIF(jl.description, ''), je.description) AS description,
                jl.debit, jl.credit
           FROM journal_lines jl
           JOIN journal_entries je ON je.id = jl.journal_entry_id
           JOIN accounts a ON a.id = jl.account_id
          WHERE jl.owner_id = ? AND jl.account_id IN (${ph})
          ORDER BY je.entry_date DESC, je.created_at DESC
          LIMIT 150`,
      )
      .all(ownerId, ...ledgerIds);
  }

  return { accounts, recentMutations };
}

/**
 * Handles Cash & Bank non-sales operations:
 * - CAPITAL_IN: Setoran Modal Pemilik (Debit Kas/Bank, Kredit Modal Pemilik)
 * - TRANSFER: Transfer Antar Rekening (Debit Kas/Bank Tujuan, Kredit Kas/Bank Asal — ZERO Revenue/Expense impact!)
 * - OTHER_INCOME: Pemasukan Non-Operasional (Debit Kas/Bank, Kredit Pendapatan Lain-lain)
 * - RECONCILIATION: Rekonsiliasi Kas/Bank terhadap saldo fisik / rekening koran
 */
export function executeCashOperation(ownerId: string, rawInput: unknown) {
  const input = cashOperationSchema.parse(rawInput);

  return runInTransaction((tx) => {
    if (input.operationType === "TRANSFER") {
      if (!input.sourceCashAccountId || !input.destinationCashAccountId) {
        throw new AppError("VALIDATION_ERROR", "Pilih rekening asal dan rekening tujuan transfer.");
      }
      if (input.sourceCashAccountId === input.destinationCashAccountId) {
        throw new AppError("VALIDATION_ERROR", "Rekening asal dan rekening tujuan tidak boleh sama.");
      }
      const amt = round2(input.amount);
      if (amt.lte(0)) {
        throw new AppError("VALIDATION_ERROR", "Nominal transfer harus lebih dari Rp 0.");
      }

      const src = tx
        .prepare("SELECT name, ledger_account_id FROM cash_accounts WHERE id = ? AND owner_id = ?")
        .get(input.sourceCashAccountId, ownerId) as
        | { name: string; ledger_account_id: string }
        | undefined;
      const dst = tx
        .prepare("SELECT name, ledger_account_id FROM cash_accounts WHERE id = ? AND owner_id = ?")
        .get(input.destinationCashAccountId, ownerId) as
        | { name: string; ledger_account_id: string }
        | undefined;

      if (!src || !dst) throw new AppError("NOT_FOUND", "Rekening kas/bank tidak ditemukan.", 404);
      if (src.ledger_account_id === dst.ledger_account_id) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Kedua rekening mengarah ke akun buku besar yang sama. Gunakan akun buku besar berbeda untuk mutasi.",
        );
      }

      const jrn = postJournalEntryInTx(tx, {
        ownerId,
        entryDate: input.transactionDate,
        journalType: "GENERAL",
        referenceType: "CASH_TRANSFER",
        description: `Transfer Antar Rekening (${src.name} -> ${dst.name}): ${input.description}`,
        lines: [
          {
            accountId: dst.ledger_account_id,
            description: `Transfer masuk ke ${dst.name}`,
            debit: amt,
            credit: 0,
          },
          {
            accountId: src.ledger_account_id,
            description: `Transfer keluar dari ${src.name}`,
            debit: 0,
            credit: amt,
          },
        ],
      });

      writeAuditLog(tx, {
        ownerId,
        action: "CASH_TRANSFER",
        entityType: "journal_entries",
        entityId: jrn.id,
        summary: `Transfer kas/bank ${src.name} -> ${dst.name} sebesar Rp ${toMoneyNumber(amt)}`,
      });

      return { journalId: jrn.id, journalNumber: jrn.entryNumber };
    }

    if (input.operationType === "CAPITAL_IN" || input.operationType === "OTHER_INCOME") {
      if (!input.destinationCashAccountId) {
        throw new AppError("VALIDATION_ERROR", "Pilih rekening Kas/Bank penerima dana.");
      }
      const amt = round2(input.amount);
      if (amt.lte(0)) {
        throw new AppError("VALIDATION_ERROR", "Nominal pemasukan/setoran harus lebih dari Rp 0.");
      }

      const dst = tx
        .prepare("SELECT name, ledger_account_id FROM cash_accounts WHERE id = ? AND owner_id = ?")
        .get(input.destinationCashAccountId, ownerId) as
        | { name: string; ledger_account_id: string }
        | undefined;
      if (!dst) throw new AppError("NOT_FOUND", "Rekening kas/bank tidak ditemukan.", 404);

      const creditAccId =
        input.counterAccountId ||
        getSystemAccount(
          tx,
          ownerId,
          input.operationType === "CAPITAL_IN" ? "EQUITY_CAPITAL" : "OTHER_INCOME",
        ).id;

      const jrn = postJournalEntryInTx(tx, {
        ownerId,
        entryDate: input.transactionDate,
        journalType: "CASH_RECEIPT",
        referenceType: input.operationType,
        description:
          input.operationType === "CAPITAL_IN"
            ? `Setoran Modal Pemilik: ${input.description}`
            : `Pemasukan Lain-lain: ${input.description}`,
        lines: [
          {
            accountId: dst.ledger_account_id,
            description: `Penerimaan pada ${dst.name}`,
            debit: amt,
            credit: 0,
          },
          {
            accountId: creditAccId,
            description: input.description,
            debit: 0,
            credit: amt,
          },
        ],
      });

      writeAuditLog(tx, {
        ownerId,
        action: input.operationType,
        entityType: "journal_entries",
        entityId: jrn.id,
        summary: `${input.operationType} ke ${dst.name} sebesar Rp ${toMoneyNumber(amt)}`,
      });

      return { journalId: jrn.id, journalNumber: jrn.entryNumber };
    }

    // RECONCILIATION
    if (!input.destinationCashAccountId || input.actualPhysicalBalance === undefined) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Pilih rekening Kas/Bank dan masukkan saldo fisik / rekening koran sebenarnya.",
      );
    }

    const ca = tx
      .prepare(
        `SELECT ca.name, ca.ledger_account_id,
                COALESCE(SUM(jl.debit), 0) - COALESCE(SUM(jl.credit), 0) AS book_balance
           FROM cash_accounts ca
           LEFT JOIN journal_lines jl ON jl.account_id = ca.ledger_account_id AND jl.owner_id = ca.owner_id
          WHERE ca.id = ? AND ca.owner_id = ?
          GROUP BY ca.id`,
      )
      .get(input.destinationCashAccountId, ownerId) as
      | { name: string; ledger_account_id: string; book_balance: number }
      | undefined;

    if (!ca) throw new AppError("NOT_FOUND", "Rekening kas/bank tidak ditemukan.", 404);

    const bookBal = round2(ca.book_balance);
    const actualBal = round2(input.actualPhysicalBalance);
    const diff = round2(actualBal.minus(bookBal));

    if (diff.isZero()) {
      return {
        reconciled: true,
        difference: 0,
        message: `Saldo buku besar ${ca.name} sudah cocok persis dengan saldo aktual.`,
      };
    }

    const otherInc = getSystemAccount(tx, ownerId, "OTHER_INCOME");
    const adminExp = getSystemAccount(tx, ownerId, "EXP_ADMIN");

    const lines = diff.gt(0)
      ? [
          {
            accountId: ca.ledger_account_id,
            description: `Penyesuaian rekonsiliasi lebih ${ca.name}`,
            debit: diff,
            credit: 0,
          },
          {
            accountId: otherInc.id,
            description: input.description,
            debit: 0,
            credit: diff,
          },
        ]
      : [
          {
            accountId: adminExp.id,
            description: input.description,
            debit: diff.abs(),
            credit: 0,
          },
          {
            accountId: ca.ledger_account_id,
            description: `Penyesuaian rekonsiliasi kurang ${ca.name}`,
            debit: 0,
            credit: diff.abs(),
          },
        ];

    const jrn = postJournalEntryInTx(tx, {
      ownerId,
      entryDate: input.transactionDate,
      journalType: "ADJUSTMENT",
      referenceType: "CASH_RECONCILIATION",
      description: `Rekonsiliasi ${ca.name}: ${input.description}`,
      lines,
    });

    writeAuditLog(tx, {
      ownerId,
      action: "CASH_RECONCILED",
      entityType: "journal_entries",
      entityId: jrn.id,
      summary: `Rekonsiliasi ${ca.name} dengan selisih Rp ${toMoneyNumber(diff)}`,
    });

    return {
      reconciled: true,
      difference: toMoneyNumber(diff),
      journalNumber: jrn.entryNumber,
    };
  });
}

export function getReceivablesAndPayables(ownerId: string) {
  const db = getDb();
  const today = todayIsoDate();

  const receivables = db
    .prepare(
      `SELECT r.id, r.invoice_number AS invoiceNumber, r.transaction_date AS transactionDate,
              r.due_date AS dueDate, c.name AS customerName, c.phone AS customerPhone,
              r.principal_amount AS principalAmount, r.paid_amount AS paidAmount,
              r.remaining_amount AS remainingAmount, r.status,
              CASE WHEN r.status IN ('UNPAID', 'PARTIAL') AND r.due_date < ? THEN 1 ELSE 0 END AS isOverdue,
              CASE WHEN r.status IN ('UNPAID', 'PARTIAL') AND r.due_date >= ? AND r.due_date <= date(?, '+7 days') THEN 1 ELSE 0 END AS isDueSoon
         FROM receivables r
         JOIN customers c ON c.id = r.customer_id
        WHERE r.owner_id = ? AND r.status <> 'VOIDED'
        ORDER BY CASE WHEN r.status = 'PAID' THEN 1 ELSE 0 END ASC, r.due_date ASC`,
    )
    .all(today, today, today, ownerId) as Array<Record<string, unknown>>;

  const receivablePayments = db
    .prepare(
      `SELECT rp.id, rp.receivable_id AS receivableId, rp.payment_number AS paymentNumber,
              rp.payment_date AS paymentDate, ca.name AS cashAccountName,
              rp.amount, rp.notes, je.entry_number AS journalNumber
         FROM receivable_payments rp
         JOIN cash_accounts ca ON ca.id = rp.cash_account_id
         JOIN journal_entries je ON je.id = rp.journal_entry_id
        WHERE rp.owner_id = ?
        ORDER BY rp.payment_date DESC, rp.created_at DESC`,
    )
    .all(ownerId);

  const payables = db
    .prepare(
      `SELECT p.id, p.invoice_number AS invoiceNumber, p.transaction_date AS transactionDate,
              p.due_date AS dueDate, s.name AS supplierName, s.phone AS supplierPhone,
              p.principal_amount AS principalAmount, p.paid_amount AS paidAmount,
              p.remaining_amount AS remainingAmount, p.status,
              CASE WHEN p.status IN ('UNPAID', 'PARTIAL') AND p.due_date < ? THEN 1 ELSE 0 END AS isOverdue,
              CASE WHEN p.status IN ('UNPAID', 'PARTIAL') AND p.due_date >= ? AND p.due_date <= date(?, '+7 days') THEN 1 ELSE 0 END AS isDueSoon
         FROM payables p
         JOIN suppliers s ON s.id = p.supplier_id
        WHERE p.owner_id = ? AND p.status <> 'VOIDED'
        ORDER BY CASE WHEN p.status = 'PAID' THEN 1 ELSE 0 END ASC, p.due_date ASC`,
    )
    .all(today, today, today, ownerId) as Array<Record<string, unknown>>;

  const payablePayments = db
    .prepare(
      `SELECT pp.id, pp.payable_id AS payableId, pp.payment_number AS paymentNumber,
              pp.payment_date AS paymentDate, ca.name AS cashAccountName,
              pp.amount, pp.notes, je.entry_number AS journalNumber
         FROM payable_payments pp
         JOIN cash_accounts ca ON ca.id = pp.cash_account_id
         JOIN journal_entries je ON je.id = pp.journal_entry_id
        WHERE pp.owner_id = ?
        ORDER BY pp.payment_date DESC, pp.created_at DESC`,
    )
    .all(ownerId);

  return {
    receivables,
    receivablePayments,
    payables,
    payablePayments,
    summary: {
      totalReceivable: toMoneyNumber(
        receivables.reduce((acc, r) => acc + Number(r.remainingAmount ?? 0), 0),
      ),
      totalPayable: toMoneyNumber(
        payables.reduce((acc, p) => acc + Number(p.remainingAmount ?? 0), 0),
      ),
      overdueReceivablesCount: receivables.filter((r) => Boolean(r.isOverdue)).length,
      overduePayablesCount: payables.filter((p) => Boolean(p.isOverdue)).length,
    },
  };
}

export function recordReceivablePayment(ownerId: string, rawInput: unknown) {
  const input = debtPaymentSchema.parse(rawInput);

  return runInTransaction((tx) => {
    const rec = tx
      .prepare("SELECT * FROM receivables WHERE id = ? AND owner_id = ?")
      .get(input.targetId, ownerId) as Record<string, unknown> | undefined;

    if (!rec) throw new AppError("NOT_FOUND", "Data piutang tidak ditemukan.", 404);
    if (rec.status === "PAID" || rec.status === "VOIDED") {
      throw new AppError("VALIDATION_ERROR", "Tagihan piutang ini sudah lunas atau dibatalkan.");
    }

    const remaining = round2(Number(rec.remaining_amount));
    const payAmt = round2(input.amount);

    if (payAmt.gt(remaining)) {
      throw new AppError(
        "OVERPAYMENT",
        `Nominal pembayaran (Rp ${toMoneyNumber(payAmt)}) melebihi sisa piutang (Rp ${toMoneyNumber(remaining)}).`,
        400,
      );
    }

    const cashAcc = tx
      .prepare("SELECT id, name, ledger_account_id FROM cash_accounts WHERE id = ? AND owner_id = ?")
      .get(input.cashAccountId, ownerId) as
      | { id: string; name: string; ledger_account_id: string }
      | undefined;
    if (!cashAcc) throw new AppError("VALIDATION_ERROR", "Rekening kas/bank tidak ditemukan.");

    const arAcc = getSystemAccount(tx, ownerId, "AR");
    const paymentId = crypto.randomUUID();
    const paymentNumber = generateNextNumber(
      tx,
      "receivable_payments",
      "payment_number",
      ownerId,
      "RCV",
      input.paymentDate,
    );

    const jrn = postJournalEntryInTx(tx, {
      ownerId,
      entryDate: input.paymentDate,
      journalType: "CASH_RECEIPT",
      referenceType: "RECEIVABLE_PAYMENT",
      referenceId: paymentId,
      description: `Penerimaan Piutang ${paymentNumber} atas Nota ${String(rec.invoice_number)}`,
      lines: [
        {
          accountId: cashAcc.ledger_account_id,
          description: `Penerimaan pelunasan ke ${cashAcc.name}`,
          debit: payAmt,
          credit: 0,
        },
        {
          accountId: arAcc.id,
          description: `Pengurangan piutang ${String(rec.invoice_number)}`,
          debit: 0,
          credit: payAmt,
        },
      ],
    });

    const newPaid = round2(D(Number(rec.paid_amount)).plus(payAmt));
    const newRemaining = round2(remaining.minus(payAmt));
    const newStatus = newRemaining.isZero() ? "PAID" : "PARTIAL";

    tx.prepare(
      `UPDATE receivables
          SET paid_amount = ?, remaining_amount = ?, status = ?, updated_at = datetime('now')
        WHERE id = ? AND owner_id = ?`,
    ).run(toMoneyNumber(newPaid), toMoneyNumber(newRemaining), newStatus, input.targetId, ownerId);

    tx.prepare(
      `INSERT INTO receivable_payments (
         id, owner_id, receivable_id, payment_number, payment_date,
         cash_account_id, amount, journal_entry_id, notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      paymentId,
      ownerId,
      input.targetId,
      paymentNumber,
      input.paymentDate,
      cashAcc.id,
      toMoneyNumber(payAmt),
      jrn.id,
      input.notes,
    );

    writeAuditLog(tx, {
      ownerId,
      action: "RECEIVABLE_PAID",
      entityType: "receivables",
      entityId: input.targetId,
      summary: `Mencatat pembayaran piutang ${paymentNumber} sebesar Rp ${toMoneyNumber(payAmt)} (${newStatus})`,
    });

    return {
      paymentId,
      paymentNumber,
      remainingAmount: toMoneyNumber(newRemaining),
      status: newStatus,
    };
  });
}

export function recordPayablePayment(ownerId: string, rawInput: unknown) {
  const input = debtPaymentSchema.parse(rawInput);

  return runInTransaction((tx) => {
    const pay = tx
      .prepare("SELECT * FROM payables WHERE id = ? AND owner_id = ?")
      .get(input.targetId, ownerId) as Record<string, unknown> | undefined;

    if (!pay) throw new AppError("NOT_FOUND", "Data utang usaha tidak ditemukan.", 404);
    if (pay.status === "PAID" || pay.status === "VOIDED") {
      throw new AppError("VALIDATION_ERROR", "Tagihan utang ini sudah lunas atau dibatalkan.");
    }

    const remaining = round2(Number(pay.remaining_amount));
    const payAmt = round2(input.amount);

    if (payAmt.gt(remaining)) {
      throw new AppError(
        "OVERPAYMENT",
        `Nominal pembayaran (Rp ${toMoneyNumber(payAmt)}) melebihi sisa utang usaha (Rp ${toMoneyNumber(remaining)}).`,
        400,
      );
    }

    const cashAcc = tx
      .prepare("SELECT id, name, ledger_account_id FROM cash_accounts WHERE id = ? AND owner_id = ?")
      .get(input.cashAccountId, ownerId) as
      | { id: string; name: string; ledger_account_id: string }
      | undefined;
    if (!cashAcc) throw new AppError("VALIDATION_ERROR", "Rekening kas/bank tidak ditemukan.");

    const apAcc = getSystemAccount(tx, ownerId, "AP");
    const paymentId = crypto.randomUUID();
    const paymentNumber = generateNextNumber(
      tx,
      "payable_payments",
      "payment_number",
      ownerId,
      "PAY",
      input.paymentDate,
    );

    const jrn = postJournalEntryInTx(tx, {
      ownerId,
      entryDate: input.paymentDate,
      journalType: "CASH_DISBURSEMENT",
      referenceType: "PAYABLE_PAYMENT",
      referenceId: paymentId,
      description: `Pembayaran Utang Usaha ${paymentNumber} atas Faktur ${String(pay.invoice_number)}`,
      lines: [
        {
          accountId: apAcc.id,
          description: `Pelunasan utang usaha ${String(pay.invoice_number)}`,
          debit: payAmt,
          credit: 0,
        },
        {
          accountId: cashAcc.ledger_account_id,
          description: `Pembayaran dari ${cashAcc.name}`,
          debit: 0,
          credit: payAmt,
        },
      ],
    });

    const newPaid = round2(D(Number(pay.paid_amount)).plus(payAmt));
    const newRemaining = round2(remaining.minus(payAmt));
    const newStatus = newRemaining.isZero() ? "PAID" : "PARTIAL";

    tx.prepare(
      `UPDATE payables
          SET paid_amount = ?, remaining_amount = ?, status = ?, updated_at = datetime('now')
        WHERE id = ? AND owner_id = ?`,
    ).run(toMoneyNumber(newPaid), toMoneyNumber(newRemaining), newStatus, input.targetId, ownerId);

    tx.prepare(
      `INSERT INTO payable_payments (
         id, owner_id, payable_id, payment_number, payment_date,
         cash_account_id, amount, journal_entry_id, notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      paymentId,
      ownerId,
      input.targetId,
      paymentNumber,
      input.paymentDate,
      cashAcc.id,
      toMoneyNumber(payAmt),
      jrn.id,
      input.notes,
    );

    writeAuditLog(tx, {
      ownerId,
      action: "PAYABLE_PAID",
      entityType: "payables",
      entityId: input.targetId,
      summary: `Mencatat pembayaran utang ${paymentNumber} sebesar Rp ${toMoneyNumber(payAmt)} (${newStatus})`,
    });

    return {
      paymentId,
      paymentNumber,
      remainingAmount: toMoneyNumber(newRemaining),
      status: newStatus,
    };
  });
}
