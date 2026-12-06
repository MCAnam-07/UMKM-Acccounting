import { D, Decimal, round2, round4, toMoneyNumber, toQtyNumber } from "@/lib/accounting/money";
import { getDb, runInTransaction, writeAuditLog } from "@/lib/db/sqlite";
import { AppError } from "@/lib/errors";
import { computeStockIn, computeStockOut } from "@/lib/inventory/moving-average";
import { type ConversionRule, resolveConversionFactor } from "@/lib/inventory/unit-conversion";
import {
  generateNextNumber,
  getSystemAccount,
  mergeSameSideJournalLines,
  postJournalEntryInTx,
  reverseJournalInTx,
} from "@/lib/services/journal-service";
import { todayIsoDate } from "@/lib/utils/format";
import { createSaleSchema, reverseDocumentSchema } from "@/lib/validation/schemas";

export function listSales(
  ownerId: string,
  filters?: { search?: string; status?: string; startDate?: string; endDate?: string },
) {
  const db = getDb();
  const conds = ["s.owner_id = ?"];
  const params: Array<string | number> = [ownerId];

  if (filters?.status && filters.status !== "ALL") {
    conds.push("s.status = ?");
    params.push(filters.status);
  }
  if (filters?.startDate) {
    conds.push("s.transaction_date >= ?");
    params.push(filters.startDate);
  }
  if (filters?.endDate) {
    conds.push("s.transaction_date <= ?");
    params.push(filters.endDate);
  }
  if (filters?.search?.trim()) {
    conds.push("(s.invoice_number LIKE ? OR COALESCE(c.name, '') LIKE ?)");
    const q = `%${filters.search.trim()}%`;
    params.push(q, q);
  }

  const rows = db
    .prepare(
      `SELECT s.*, c.name AS customer_name, ca.name AS cash_account_name,
              je.entry_number AS journal_number
         FROM sales s
         LEFT JOIN customers c ON c.id = s.customer_id
         LEFT JOIN cash_accounts ca ON ca.id = s.cash_account_id
         JOIN journal_entries je ON je.id = s.journal_entry_id
        WHERE ${conds.join(" AND ")}
        ORDER BY s.transaction_date DESC, s.created_at DESC
        LIMIT 200`,
    )
    .all(...params) as Array<Record<string, unknown>>;

  if (rows.length === 0) return [];

  const ids = rows.map((r) => String(r.id));
  const ph = ids.map(() => "?").join(",");
  const items = db
    .prepare(
      `SELECT si.*, u.symbol AS unit_symbol
         FROM sale_items si
         JOIN products p ON p.id = si.product_id
         JOIN units u ON u.id = p.unit_id
        WHERE si.owner_id = ? AND si.sale_id IN (${ph})`,
    )
    .all(ownerId, ...ids) as Array<Record<string, unknown>>;

  const itemsMap = new Map<string, Array<Record<string, unknown>>>();
  for (const it of items) {
    const sid = String(it.sale_id);
    const list = itemsMap.get(sid) ?? [];
    list.push({
      id: String(it.id),
      productId: String(it.product_id),
      productName: String(it.product_name_snapshot),
      unitSymbol: String(it.unit_symbol),
      quantity: Number(it.quantity),
      unitPrice: Number(it.unit_price),
      discountAmount: Number(it.discount_amount),
      lineSubtotal: Number(it.line_subtotal),
      unitCogs: Number(it.unit_cogs),
      lineCogs: Number(it.line_cogs),
    });
    itemsMap.set(sid, list);
  }

  return rows.map((r) => ({
    id: String(r.id),
    invoiceNumber: String(r.invoice_number),
    transactionDate: String(r.transaction_date),
    customerId: r.customer_id ? String(r.customer_id) : null,
    customerName: String(r.customer_name ?? "Pelanggan Umum"),
    paymentMethod: String(r.payment_method),
    cashAccountName: r.cash_account_name ? String(r.cash_account_name) : null,
    dueDate: r.due_date ? String(r.due_date) : null,
    subtotal: Number(r.subtotal),
    discountAmount: Number(r.discount_amount),
    taxRate: Number(r.tax_rate),
    taxAmount: Number(r.tax_amount),
    totalAmount: Number(r.total_amount),
    totalCogs: Number(r.total_cogs),
    grossProfit: toMoneyNumber(
      Number(r.subtotal) - Number(r.discount_amount) - Number(r.total_cogs),
    ),
    status: String(r.status),
    journalEntryId: String(r.journal_entry_id),
    journalNumber: String(r.journal_number),
    notes: String(r.notes ?? ""),
    createdAt: String(r.created_at),
    items: itemsMap.get(String(r.id)) ?? [],
  }));
}

/**
 * Atomic Sales Engine:
 * - Revenue recognition (Accrual Basis): Debit Cash/Bank/AR + Sales Discount, Credit Sales Revenue + Tax Payable
 * - Single Consistent Inventory Deduction Flow:
 *   1) MADE_TO_ORDER: Reads active recipe -> converts units -> deducts `ingredients` (1-1400) -> calculates exact COGS
 *   2) FINISHED_GOODS: Deducts `products.current_stock` (1-1500) ONLY (never re-deducts raw materials!)
 * - Posts balanced `SALES` double-entry journal & creates `receivables` if `paymentMethod === 'CREDIT'`
 */
export function createSale(ownerId: string, rawInput: unknown) {
  const input = createSaleSchema.parse(rawInput);

  return runInTransaction((tx) => {
    if (input.idempotencyKey) {
      const idem = tx
        .prepare("SELECT id, invoice_number FROM sales WHERE owner_id = ? AND idempotency_key = ?")
        .get(ownerId, input.idempotencyKey) as { id: string; invoice_number: string } | undefined;
      if (idem) {
        return { id: idem.id, invoiceNumber: idem.invoice_number, deduplicated: true };
      }
    }

    if (input.paymentMethod === "CREDIT") {
      if (!input.customerId) {
        throw new AppError("VALIDATION_ERROR", "Penjualan secara kredit (piutang) wajib memilih Pelanggan.");
      }
      if (!input.dueDate) {
        throw new AppError("VALIDATION_ERROR", "Penjualan secara kredit wajib menentukan Tanggal Jatuh Tempo.");
      }
    } else if (!input.cashAccountId) {
      throw new AppError("VALIDATION_ERROR", "Pilih rekening Kas atau Bank penerimaan pembayaran.");
    }

    let debitSettlementAccountId = "";
    if (input.paymentMethod === "CREDIT") {
      debitSettlementAccountId = getSystemAccount(tx, ownerId, "AR").id;
    } else {
      const ca = tx
        .prepare("SELECT ledger_account_id FROM cash_accounts WHERE id = ? AND owner_id = ?")
        .get(input.cashAccountId!, ownerId) as { ledger_account_id: string } | undefined;
      if (!ca) throw new AppError("VALIDATION_ERROR", "Rekening kas/bank penerimaan tidak ditemukan.");
      debitSettlementAccountId = ca.ledger_account_id;
    }

    const convRows = tx
      .prepare(
        "SELECT from_unit_id AS fromUnitId, to_unit_id AS toUnitId, multiplier FROM unit_conversions WHERE owner_id = ?",
      )
      .all(ownerId) as unknown as ConversionRule[];
    const units = tx
      .prepare("SELECT id, symbol FROM units WHERE owner_id = ?")
      .all(ownerId) as Array<{ id: string; symbol: string }>;
    const unitLabels = Object.fromEntries(units.map((u) => [u.id, u.symbol]));

    const saleId = crypto.randomUUID();
    const invoiceNumber =
      input.invoiceNumber?.trim() ||
      generateNextNumber(tx, "sales", "invoice_number", ownerId, "INV", input.transactionDate);

    let grossSales = new Decimal(0);
    let sumLineDiscounts = new Decimal(0);
    let totalRawCogs = new Decimal(0);
    let totalFgCogs = new Decimal(0);

    const preparedSaleItems: Array<{
      productId: string;
      productName: string;
      quantity: Decimal;
      unitPrice: Decimal;
      lineDiscount: Decimal;
      lineSubtotal: Decimal;
      unitCogs: Decimal;
      lineCogs: Decimal;
    }> = [];

    const movementPayloads: Array<{
      itemType: "INGREDIENT" | "PRODUCT";
      itemId: string;
      qtyOut: Decimal;
      mutation: ReturnType<typeof computeStockOut>;
      reason: string;
    }> = [];

    for (const [idx, item] of input.items.entries()) {
      const prod = tx
        .prepare(
          `SELECT id, name, inventory_mode, current_stock, avg_cost, is_active
             FROM products
            WHERE id = ? AND owner_id = ?`,
        )
        .get(item.productId, ownerId) as
        | {
            id: string;
            name: string;
            inventory_mode: "MADE_TO_ORDER" | "FINISHED_GOODS";
            current_stock: number;
            avg_cost: number;
            is_active: number;
          }
        | undefined;

      if (!prod || !prod.is_active) {
        throw new AppError("NOT_FOUND", `Produk pada baris ke-${idx + 1} tidak ditemukan atau nonaktif.`, 404);
      }

      const qty = round4(item.quantity);
      const unitPrice = round2(item.unitPrice);
      const lineDisc = round2(item.discountAmount ?? 0);
      const lineGross = round2(qty.mul(unitPrice));

      if (lineDisc.gt(lineGross)) {
        throw new AppError("VALIDATION_ERROR", `Diskon baris "${prod.name}" melebihi harga jual item.`);
      }

      const lineSubtotal = round2(lineGross.minus(lineDisc));
      grossSales = grossSales.plus(lineGross);
      sumLineDiscounts = sumLineDiscounts.plus(lineDisc);

      let lineCogs = new Decimal(0);

      if (prod.inventory_mode === "FINISHED_GOODS") {
        // Deduct ONLY finished goods stock (never raw ingredients again)
        const mut = computeStockOut(
          { currentStock: prod.current_stock, avgCost: prod.avg_cost },
          qty,
          prod.name,
        );
        lineCogs = mut.totalCost;
        totalFgCogs = totalFgCogs.plus(lineCogs);

        tx.prepare(
          `UPDATE products SET current_stock = ?, avg_cost = ?, updated_at = datetime('now') WHERE id = ? AND owner_id = ?`,
        ).run(toQtyNumber(mut.qtyAfter), mut.avgCostAfter.toNumber(), prod.id, ownerId);

        movementPayloads.push({
          itemType: "PRODUCT",
          itemId: prod.id,
          qtyOut: qty,
          mutation: mut,
          reason: `Penjualan barang jadi ${prod.name} (${invoiceNumber})`,
        });
      } else {
        // MADE_TO_ORDER: Deduct ingredients from active recipe
        const recipe = tx
          .prepare("SELECT id, yield_qty FROM recipes WHERE product_id = ? AND owner_id = ? AND is_active = 1")
          .get(prod.id, ownerId) as { id: string; yield_qty: number } | undefined;

        if (recipe) {
          const yieldQty = D(recipe.yield_qty);
          const rItems = tx
            .prepare(
              `SELECT ri.*, i.name AS ing_name, i.unit_id AS base_unit_id
                 FROM recipe_items ri
                 JOIN ingredients i ON i.id = ri.ingredient_id
                WHERE ri.recipe_id = ? AND ri.owner_id = ?`,
            )
            .all(recipe.id, ownerId) as Array<Record<string, unknown>>;

          for (const ri of rItems) {
            const ingId = String(ri.ingredient_id);
            const ingName = String(ri.ing_name);
            const factor = resolveConversionFactor(
              String(ri.unit_id),
              String(ri.base_unit_id),
              convRows,
              unitLabels,
            );
            const requiredBaseQty = round4(
              D(Number(ri.quantity)).mul(factor).div(yieldQty).mul(qty),
            );
            if (requiredBaseQty.lte(0)) continue;

            const freshIng = tx
              .prepare("SELECT current_stock, avg_cost FROM ingredients WHERE id = ? AND owner_id = ?")
              .get(ingId, ownerId) as { current_stock: number; avg_cost: number };

            const mut = computeStockOut(
              { currentStock: freshIng.current_stock, avgCost: freshIng.avg_cost },
              requiredBaseQty,
              ingName,
            );

            lineCogs = lineCogs.plus(mut.totalCost);
            totalRawCogs = totalRawCogs.plus(mut.totalCost);

            tx.prepare(
              `UPDATE ingredients SET current_stock = ?, avg_cost = ?, updated_at = datetime('now') WHERE id = ? AND owner_id = ?`,
            ).run(toQtyNumber(mut.qtyAfter), mut.avgCostAfter.toNumber(), ingId, ownerId);

            movementPayloads.push({
              itemType: "INGREDIENT",
              itemId: ingId,
              qtyOut: requiredBaseQty,
              mutation: mut,
              reason: `Pemakaian resep penjualan ${prod.name} x${toQtyNumber(qty)} (${invoiceNumber})`,
            });
          }
        }
      }

      preparedSaleItems.push({
        productId: prod.id,
        productName: prod.name,
        quantity: qty,
        unitPrice,
        lineDiscount: lineDisc,
        lineSubtotal,
        unitCogs: qty.gt(0) ? lineCogs.div(qty).toDecimalPlaces(4) : new Decimal(0),
        lineCogs: round2(lineCogs),
      });
    }

    const headerDiscount = round2(input.discountAmount ?? 0);
    const totalDiscount = round2(sumLineDiscounts.plus(headerDiscount));
    if (grossSales.lte(0)) {
      throw new AppError("VALIDATION_ERROR", "Total harga jual produk harus lebih besar dari Rp 0.");
    }
    if (totalDiscount.gte(grossSales)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Total diskon penjualan harus lebih kecil dari nilai bruto penjualan.",
      );
    }

    const netSalesAfterDiscount = round2(grossSales.minus(totalDiscount));
    const taxRate = D(input.taxRate ?? 0);
    const taxAmount = round2(netSalesAfterDiscount.mul(taxRate).div(100));
    const totalAmount = round2(netSalesAfterDiscount.plus(taxAmount));
    const totalCogs = round2(totalRawCogs.plus(totalFgCogs));

    const salesRevAcc = getSystemAccount(tx, ownerId, "SALES_REV");
    const salesDiscAcc = getSystemAccount(tx, ownerId, "SALES_DISCOUNT");
    const taxPayableAcc = getSystemAccount(tx, ownerId, "TAX_PAYABLE");
    const cogsAcc = getSystemAccount(tx, ownerId, "COGS");
    const invRawAcc = getSystemAccount(tx, ownerId, "INV_RAW");
    const invFgAcc = getSystemAccount(tx, ownerId, "INV_FG");

    const jrnLines = mergeSameSideJournalLines([
      {
        accountId: debitSettlementAccountId,
        description:
          input.paymentMethod === "CREDIT"
            ? `Piutang penjualan (${invoiceNumber})`
            : `Penerimaan penjualan (${invoiceNumber})`,
        debit: totalAmount,
        credit: 0,
      },
      ...(totalDiscount.gt(0)
        ? [
            {
              accountId: salesDiscAcc.id,
              description: `Potongan harga penjualan (${invoiceNumber})`,
              debit: totalDiscount,
              credit: 0,
            },
          ]
        : []),
      {
        accountId: salesRevAcc.id,
        description: `Pendapatan penjualan (${invoiceNumber})`,
        debit: 0,
        credit: grossSales,
      },
      ...(taxAmount.gt(0)
        ? [
            {
              accountId: taxPayableAcc.id,
              description: `Pajak penjualan (${invoiceNumber})`,
              debit: 0,
              credit: taxAmount,
            },
          ]
        : []),
      ...(totalCogs.gt(0)
        ? [
            {
              accountId: cogsAcc.id,
              description: `Pengakuan HPP (${invoiceNumber})`,
              debit: totalCogs,
              credit: 0,
            },
          ]
        : []),
      ...(totalRawCogs.gt(0)
        ? [
            {
              accountId: invRawAcc.id,
              description: `Pemakaian bahan baku atas penjualan (${invoiceNumber})`,
              debit: 0,
              credit: totalRawCogs,
            },
          ]
        : []),
      ...(totalFgCogs.gt(0)
        ? [
            {
              accountId: invFgAcc.id,
              description: `Pengeluaran barang jadi atas penjualan (${invoiceNumber})`,
              debit: 0,
              credit: totalFgCogs,
            },
          ]
        : []),
    ]);

    const jrn = postJournalEntryInTx(tx, {
      ownerId,
      entryDate: input.transactionDate,
      journalType: "SALES",
      referenceType: "SALE",
      referenceId: saleId,
      description: `Penjualan ${invoiceNumber}`,
      lines: jrnLines,
    });

    tx.prepare(
      `INSERT INTO sales (
         id, owner_id, invoice_number, transaction_date, customer_id,
         payment_method, cash_account_id, due_date,
         subtotal, discount_amount, tax_rate, tax_amount, total_amount, total_cogs,
         status, journal_entry_id, notes, idempotency_key
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?, ?, ?)`,
    ).run(
      saleId,
      ownerId,
      invoiceNumber,
      input.transactionDate,
      input.customerId || null,
      input.paymentMethod,
      input.paymentMethod === "CREDIT" ? null : input.cashAccountId || null,
      input.paymentMethod === "CREDIT" ? input.dueDate || null : null,
      toMoneyNumber(grossSales),
      toMoneyNumber(totalDiscount),
      taxRate.toNumber(),
      toMoneyNumber(taxAmount),
      toMoneyNumber(totalAmount),
      toMoneyNumber(totalCogs),
      jrn.id,
      input.notes,
      input.idempotencyKey || null,
    );

    const insertSaleItem = tx.prepare(
      `INSERT INTO sale_items (
         id, owner_id, sale_id, product_id, product_name_snapshot,
         quantity, unit_price, discount_amount, line_subtotal, unit_cogs, line_cogs
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const si of preparedSaleItems) {
      insertSaleItem.run(
        crypto.randomUUID(),
        ownerId,
        saleId,
        si.productId,
        si.productName,
        toQtyNumber(si.quantity),
        toMoneyNumber(si.unitPrice),
        toMoneyNumber(si.lineDiscount),
        toMoneyNumber(si.lineSubtotal),
        si.unitCogs.toNumber(),
        toMoneyNumber(si.lineCogs),
      );
    }

    const insertMov = tx.prepare(
      `INSERT INTO inventory_movements (
         id, owner_id, movement_date, item_type, ingredient_id, product_id,
         movement_type, reference_type, reference_id, reference_number,
         quantity, unit_cost, total_cost, qty_before, qty_after,
         avg_cost_before, avg_cost_after, reason
       ) VALUES (?, ?, ?, ?, ?, ?, 'OUT', 'SALE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const mp of movementPayloads) {
      insertMov.run(
        crypto.randomUUID(),
        ownerId,
        input.transactionDate,
        mp.itemType,
        mp.itemType === "INGREDIENT" ? mp.itemId : null,
        mp.itemType === "PRODUCT" ? mp.itemId : null,
        saleId,
        invoiceNumber,
        toQtyNumber(mp.qtyOut),
        mp.mutation.unitCost.toNumber(),
        toMoneyNumber(mp.mutation.totalCost),
        toQtyNumber(mp.mutation.qtyBefore),
        toQtyNumber(mp.mutation.qtyAfter),
        mp.mutation.avgCostBefore.toNumber(),
        mp.mutation.avgCostAfter.toNumber(),
        mp.reason,
      );
    }

    if (input.paymentMethod === "CREDIT" && input.customerId && input.dueDate) {
      tx.prepare(
        `INSERT INTO receivables (
           id, owner_id, sale_id, customer_id, invoice_number,
           transaction_date, due_date, principal_amount, paid_amount, remaining_amount, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'UNPAID')`,
      ).run(
        crypto.randomUUID(),
        ownerId,
        saleId,
        input.customerId,
        invoiceNumber,
        input.transactionDate,
        input.dueDate,
        toMoneyNumber(totalAmount),
        toMoneyNumber(totalAmount),
      );
    }

    writeAuditLog(tx, {
      ownerId,
      action: "SALE_CREATED",
      entityType: "sales",
      entityId: saleId,
      summary: `Mencatat penjualan ${invoiceNumber} senilai Rp ${toMoneyNumber(totalAmount)} (HPP: Rp ${toMoneyNumber(totalCogs)})`,
    });

    return {
      id: saleId,
      invoiceNumber,
      totalAmount: toMoneyNumber(totalAmount),
      totalCogs: toMoneyNumber(totalCogs),
      journalEntryId: jrn.id,
      journalNumber: jrn.entryNumber,
    };
  });
}

/**
 * Reverses / Returns a Sale atomically:
 * - Validates unpaid receivable if credit sale
 * - Restores exact inventory movements (`SALE_RETURN` `IN`) via Moving Weighted Average
 * - Posts mirror `REVERSAL` journal entry (keeping audit trail intact)
 */
export function reverseSale(ownerId: string, saleId: string, rawInput: unknown) {
  const input = reverseDocumentSchema.parse(rawInput);
  const revDate = input.reversalDate || todayIsoDate();

  return runInTransaction((tx) => {
    const sale = tx
      .prepare("SELECT * FROM sales WHERE id = ? AND owner_id = ?")
      .get(saleId, ownerId) as Record<string, unknown> | undefined;

    if (!sale) throw new AppError("NOT_FOUND", "Transaksi penjualan tidak ditemukan.", 404);
    if (sale.status !== "COMPLETED") {
      throw new AppError("VALIDATION_ERROR", "Transaksi penjualan ini sudah pernah dibatalkan atau diretur.");
    }

    if (sale.payment_method === "CREDIT") {
      const rec = tx
        .prepare("SELECT id, paid_amount FROM receivables WHERE sale_id = ? AND owner_id = ?")
        .get(saleId, ownerId) as { id: string; paid_amount: number } | undefined;
      if (rec && rec.paid_amount > 0) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Penjualan kredit ini sudah memiliki pembayaran piutang. Tidak dapat dibatalkan langsung.",
        );
      }
      if (rec) {
        tx.prepare(
          "UPDATE receivables SET status = 'VOIDED', remaining_amount = 0, updated_at = datetime('now') WHERE id = ? AND owner_id = ?",
        ).run(rec.id, ownerId);
      }
    }

    // Restore exact inventory movements recorded during the original sale
    const origMovements = tx
      .prepare(
        `SELECT * FROM inventory_movements
          WHERE owner_id = ? AND reference_type = 'SALE' AND reference_id = ?`,
      )
      .all(ownerId, saleId) as Array<Record<string, unknown>>;

    const insertReturnMov = tx.prepare(
      `INSERT INTO inventory_movements (
         id, owner_id, movement_date, item_type, ingredient_id, product_id,
         movement_type, reference_type, reference_id, reference_number,
         quantity, unit_cost, total_cost, qty_before, qty_after,
         avg_cost_before, avg_cost_after, reason
       ) VALUES (?, ?, ?, ?, ?, ?, 'IN', 'SALE_RETURN', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const om of origMovements) {
      const iType = String(om.item_type) as "INGREDIENT" | "PRODUCT";
      const qty = D(Number(om.quantity));
      const origCost = round2(Number(om.total_cost));

      if (iType === "INGREDIENT") {
        const ingId = String(om.ingredient_id);
        const cur = tx
          .prepare("SELECT name, current_stock, avg_cost FROM ingredients WHERE id = ? AND owner_id = ?")
          .get(ingId, ownerId) as { name: string; current_stock: number; avg_cost: number };
        const mut = computeStockIn(
          { currentStock: cur.current_stock, avgCost: cur.avg_cost },
          qty,
          origCost,
          cur.name,
        );
        tx.prepare(
          "UPDATE ingredients SET current_stock = ?, avg_cost = ?, updated_at = datetime('now') WHERE id = ? AND owner_id = ?",
        ).run(toQtyNumber(mut.qtyAfter), mut.avgCostAfter.toNumber(), ingId, ownerId);

        insertReturnMov.run(
          crypto.randomUUID(),
          ownerId,
          revDate,
          "INGREDIENT",
          ingId,
          null,
          saleId,
          String(sale.invoice_number),
          toQtyNumber(qty),
          mut.unitCost.toNumber(),
          toMoneyNumber(mut.totalCost),
          toQtyNumber(mut.qtyBefore),
          toQtyNumber(mut.qtyAfter),
          mut.avgCostBefore.toNumber(),
          mut.avgCostAfter.toNumber(),
          `Pengembalian stok atas retur/batal penjualan ${String(sale.invoice_number)}: ${input.reason}`,
        );
      } else {
        const prodId = String(om.product_id);
        const cur = tx
          .prepare("SELECT name, current_stock, avg_cost FROM products WHERE id = ? AND owner_id = ?")
          .get(prodId, ownerId) as { name: string; current_stock: number; avg_cost: number };
        const mut = computeStockIn(
          { currentStock: cur.current_stock, avgCost: cur.avg_cost },
          qty,
          origCost,
          cur.name,
        );
        tx.prepare(
          "UPDATE products SET current_stock = ?, avg_cost = ?, updated_at = datetime('now') WHERE id = ? AND owner_id = ?",
        ).run(toQtyNumber(mut.qtyAfter), mut.avgCostAfter.toNumber(), prodId, ownerId);

        insertReturnMov.run(
          crypto.randomUUID(),
          ownerId,
          revDate,
          "PRODUCT",
          null,
          prodId,
          saleId,
          String(sale.invoice_number),
          toQtyNumber(qty),
          mut.unitCost.toNumber(),
          toMoneyNumber(mut.totalCost),
          toQtyNumber(mut.qtyBefore),
          toQtyNumber(mut.qtyAfter),
          mut.avgCostBefore.toNumber(),
          mut.avgCostAfter.toNumber(),
          `Pengembalian barang jadi atas retur penjualan ${String(sale.invoice_number)}: ${input.reason}`,
        );
      }
    }

    const revJrn = reverseJournalInTx(tx, {
      ownerId,
      originalJournalId: String(sale.journal_entry_id),
      reason: `Retur/Pembatalan Penjualan ${String(sale.invoice_number)} — ${input.reason}`,
      reversalDate: revDate,
      allowOperationalSource: true,
    });

    tx.prepare(
      `UPDATE sales
          SET status = ?, reversal_journal_id = ?, updated_at = datetime('now')
        WHERE id = ? AND owner_id = ?`,
    ).run(input.mode, revJrn.id, saleId, ownerId);

    writeAuditLog(tx, {
      ownerId,
      action: "SALE_REVERSED",
      entityType: "sales",
      entityId: saleId,
      summary: `Membatalkan/meretur penjualan ${String(sale.invoice_number)} (${input.reason})`,
    });

    return {
      saleId,
      reversalJournalId: revJrn.id,
      reversalJournalNumber: revJrn.entryNumber,
    };
  });
}
