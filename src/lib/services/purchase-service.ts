import { D, Decimal, round2, round4, toMoneyNumber, toQtyNumber } from "@/lib/accounting/money";
import { getDb, runInTransaction, writeAuditLog } from "@/lib/db/sqlite";
import { AppError } from "@/lib/errors";
import { computePurchaseReturnOut, computeStockIn } from "@/lib/inventory/moving-average";
import { type ConversionRule, resolveConversionFactor } from "@/lib/inventory/unit-conversion";
import {
  generateNextNumber,
  getSystemAccount,
  mergeSameSideJournalLines,
  postJournalEntryInTx,
  reverseJournalInTx,
} from "@/lib/services/journal-service";
import { todayIsoDate } from "@/lib/utils/format";
import { createPurchaseSchema, reverseDocumentSchema } from "@/lib/validation/schemas";

export function listPurchases(ownerId: string, filters?: { search?: string; status?: string }) {
  const db = getDb();
  const conds = ["p.owner_id = ?"];
  const params: Array<string | number> = [ownerId];

  if (filters?.status && filters.status !== "ALL") {
    conds.push("p.status = ?");
    params.push(filters.status);
  }
  if (filters?.search?.trim()) {
    conds.push("(p.invoice_number LIKE ? OR COALESCE(s.name, '') LIKE ? OR p.supplier_invoice_ref LIKE ?)");
    const q = `%${filters.search.trim()}%`;
    params.push(q, q, q);
  }

  const rows = db
    .prepare(
      `SELECT p.*, s.name AS supplier_name, ca.name AS cash_account_name,
              je.entry_number AS journal_number
         FROM purchases p
         LEFT JOIN suppliers s ON s.id = p.supplier_id
         LEFT JOIN cash_accounts ca ON ca.id = p.cash_account_id
         JOIN journal_entries je ON je.id = p.journal_entry_id
        WHERE ${conds.join(" AND ")}
        ORDER BY p.transaction_date DESC, p.created_at DESC
        LIMIT 150`,
    )
    .all(...params) as Array<Record<string, unknown>>;

  if (rows.length === 0) return [];

  const ids = rows.map((r) => String(r.id));
  const ph = ids.map(() => "?").join(",");
  const items = db
    .prepare(
      `SELECT pi.*, u.symbol AS unit_symbol
         FROM purchase_items pi
         JOIN units u ON u.id = pi.purchase_unit_id
        WHERE pi.owner_id = ? AND pi.purchase_id IN (${ph})`,
    )
    .all(ownerId, ...ids) as Array<Record<string, unknown>>;

  const itemsMap = new Map<string, Array<Record<string, unknown>>>();
  for (const it of items) {
    const pid = String(it.purchase_id);
    const list = itemsMap.get(pid) ?? [];
    list.push({
      id: String(it.id),
      itemType: String(it.item_type),
      ingredientId: it.ingredient_id ? String(it.ingredient_id) : null,
      productId: it.product_id ? String(it.product_id) : null,
      itemName: String(it.item_name_snapshot),
      unitSymbol: String(it.unit_symbol),
      quantity: Number(it.quantity),
      conversionFactor: Number(it.conversion_factor),
      baseQuantity: Number(it.base_quantity),
      unitPrice: Number(it.unit_price),
      discountAmount: Number(it.discount_amount),
      netSubtotal: Number(it.net_subtotal),
    });
    itemsMap.set(pid, list);
  }

  return rows.map((r) => ({
    id: String(r.id),
    invoiceNumber: String(r.invoice_number),
    supplierInvoiceRef: String(r.supplier_invoice_ref ?? ""),
    transactionDate: String(r.transaction_date),
    supplierId: r.supplier_id ? String(r.supplier_id) : null,
    supplierName: String(r.supplier_name ?? "Pemasok Umum"),
    paymentMethod: String(r.payment_method),
    cashAccountName: r.cash_account_name ? String(r.cash_account_name) : null,
    dueDate: r.due_date ? String(r.due_date) : null,
    subtotal: Number(r.subtotal),
    discountAmount: Number(r.discount_amount),
    taxRate: Number(r.tax_rate),
    taxAmount: Number(r.tax_amount),
    totalAmount: Number(r.total_amount),
    status: String(r.status),
    journalEntryId: String(r.journal_entry_id),
    journalNumber: String(r.journal_number),
    notes: String(r.notes ?? ""),
    items: itemsMap.get(String(r.id)) ?? [],
  }));
}

export function createPurchase(ownerId: string, rawInput: unknown) {
  const input = createPurchaseSchema.parse(rawInput);

  return runInTransaction((tx) => {
    if (input.idempotencyKey) {
      const idem = tx
        .prepare("SELECT id, invoice_number FROM purchases WHERE owner_id = ? AND idempotency_key = ?")
        .get(ownerId, input.idempotencyKey) as { id: string; invoice_number: string } | undefined;
      if (idem) {
        return { id: idem.id, invoiceNumber: idem.invoice_number, deduplicated: true };
      }
    }

    if (input.paymentMethod === "CREDIT") {
      if (!input.supplierId) {
        throw new AppError("VALIDATION_ERROR", "Pembelian secara kredit wajib memilih Pemasok.");
      }
      if (!input.dueDate) {
        throw new AppError("VALIDATION_ERROR", "Pembelian secara kredit wajib mengisi Tanggal Jatuh Tempo.");
      }
    } else if (!input.cashAccountId) {
      throw new AppError("VALIDATION_ERROR", "Pilih rekening Kas atau Bank sumber pembayaran.");
    }

    let creditAccountId = "";
    if (input.paymentMethod === "CREDIT") {
      creditAccountId = getSystemAccount(tx, ownerId, "AP").id;
    } else {
      const ca = tx
        .prepare("SELECT ledger_account_id FROM cash_accounts WHERE id = ? AND owner_id = ?")
        .get(input.cashAccountId!, ownerId) as { ledger_account_id: string } | undefined;
      if (!ca) throw new AppError("VALIDATION_ERROR", "Rekening kas/bank tidak ditemukan.");
      creditAccountId = ca.ledger_account_id;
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

    // Pre-calculate line gross and line-discounted subtotals
    const preparedLines = input.items.map((item, idx) => {
      const qty = D(item.quantity);
      const unitPrice = D(item.unitPrice);
      const lineDisc = round2(item.discountAmount ?? 0);
      const lineGross = round2(qty.mul(unitPrice));
      if (lineDisc.gt(lineGross)) {
        throw new AppError("VALIDATION_ERROR", `Diskon baris ke-${idx + 1} melebihi subtotal item.`);
      }
      const afterLineDisc = round2(lineGross.minus(lineDisc));

      if (item.itemType === "INGREDIENT") {
        const ing = tx
          .prepare(
            "SELECT id, name, unit_id, current_stock, avg_cost FROM ingredients WHERE id = ? AND owner_id = ?",
          )
          .get(item.itemId, ownerId) as
          | {
              id: string;
              name: string;
              unit_id: string;
              current_stock: number;
              avg_cost: number;
            }
          | undefined;
        if (!ing) throw new AppError("NOT_FOUND", "Bahan baku pembelian tidak ditemukan.", 404);
        const factor = resolveConversionFactor(item.purchaseUnitId, ing.unit_id, convRows, unitLabels);
        return {
          ...item,
          name: ing.name,
          baseUnitId: ing.unit_id,
          currentStock: ing.current_stock,
          avgCost: ing.avg_cost,
          factor,
          baseQty: round4(qty.mul(factor)),
          afterLineDisc,
          lineDisc,
        };
      } else {
        const prod = tx
          .prepare(
            "SELECT id, name, unit_id, inventory_mode, current_stock, avg_cost FROM products WHERE id = ? AND owner_id = ?",
          )
          .get(item.itemId, ownerId) as
          | {
              id: string;
              name: string;
              unit_id: string;
              inventory_mode: string;
              current_stock: number;
              avg_cost: number;
            }
          | undefined;
        if (!prod) throw new AppError("NOT_FOUND", "Produk pembelian tidak ditemukan.", 404);
        if (prod.inventory_mode !== "FINISHED_GOODS") {
          throw new AppError(
            "VALIDATION_ERROR",
            `Produk "${prod.name}" bertipe MADE_TO_ORDER. Pembelian hanya dapat dilakukan pada Bahan Baku atau Produk FINISHED_GOODS.`,
          );
        }
        const factor = resolveConversionFactor(item.purchaseUnitId, prod.unit_id, convRows, unitLabels);
        return {
          ...item,
          name: prod.name,
          baseUnitId: prod.unit_id,
          currentStock: prod.current_stock,
          avgCost: prod.avg_cost,
          factor,
          baseQty: round4(qty.mul(factor)),
          afterLineDisc,
          lineDisc,
        };
      }
    });

    const subtotalAfterLineDisc = preparedLines.reduce(
      (acc, l) => acc.plus(l.afterLineDisc),
      new Decimal(0),
    );
    const headerDiscount = round2(input.discountAmount ?? 0);
    if (headerDiscount.gt(subtotalAfterLineDisc)) {
      throw new AppError("VALIDATION_ERROR", "Diskon faktur pembelian melebihi subtotal barang.");
    }

    const netMerchandiseTotal = round2(subtotalAfterLineDisc.minus(headerDiscount));
    if (netMerchandiseTotal.lte(0)) {
      throw new AppError("VALIDATION_ERROR", "Total pembelian bersih harus lebih besar dari Rp 0.");
    }

    const taxRate = D(input.taxRate ?? 0);
    const taxAmount = round2(netMerchandiseTotal.mul(taxRate).div(100));
    const totalAmount = round2(netMerchandiseTotal.plus(taxAmount));

    // Allocate header discount proportionally across lines so inventory valuation equals exact net cost
    let allocatedDiscountSoFar = new Decimal(0);
    const linesWithNetCost = preparedLines.map((line, i) => {
      let allocHeaderDisc = new Decimal(0);
      if (headerDiscount.gt(0) && subtotalAfterLineDisc.gt(0)) {
        if (i === preparedLines.length - 1) {
          allocHeaderDisc = round2(headerDiscount.minus(allocatedDiscountSoFar));
        } else {
          allocHeaderDisc = round2(
            headerDiscount.mul(line.afterLineDisc).div(subtotalAfterLineDisc),
          );
          allocatedDiscountSoFar = allocatedDiscountSoFar.plus(allocHeaderDisc);
        }
      }
      const netLineCost = round2(line.afterLineDisc.minus(allocHeaderDisc));
      return {
        ...line,
        totalLineDiscount: round2(line.lineDisc.plus(allocHeaderDisc)),
        netLineCost,
      };
    });

    const purchaseId = crypto.randomUUID();
    const invoiceNumber =
      input.invoiceNumber?.trim() ||
      generateNextNumber(tx, "purchases", "invoice_number", ownerId, "PB", input.transactionDate);

    let rawInventoryDebit = new Decimal(0);
    let fgInventoryDebit = new Decimal(0);

    const movementRecords: Array<{
      itemType: "INGREDIENT" | "PRODUCT";
      itemId: string;
      name: string;
      baseQty: Decimal;
      mutation: ReturnType<typeof computeStockIn>;
    }> = [];

    for (const line of linesWithNetCost) {
      // Re-fetch fresh stock inside tx in case same item appears twice in one invoice
      if (line.itemType === "INGREDIENT") {
        const cur = tx
          .prepare("SELECT current_stock, avg_cost FROM ingredients WHERE id = ? AND owner_id = ?")
          .get(line.itemId, ownerId) as { current_stock: number; avg_cost: number };
        const mut = computeStockIn(
          { currentStock: cur.current_stock, avgCost: cur.avg_cost },
          line.baseQty,
          line.netLineCost,
          line.name,
        );
        const lastUnitBaseCost = line.netLineCost.div(line.baseQty).toDecimalPlaces(4).toNumber();
        tx.prepare(
          `UPDATE ingredients
              SET current_stock = ?, avg_cost = ?, last_purchase_price = ?, updated_at = datetime('now')
            WHERE id = ? AND owner_id = ?`,
        ).run(
          toQtyNumber(mut.qtyAfter),
          mut.avgCostAfter.toNumber(),
          lastUnitBaseCost,
          line.itemId,
          ownerId,
        );
        rawInventoryDebit = rawInventoryDebit.plus(line.netLineCost);
        movementRecords.push({
          itemType: "INGREDIENT",
          itemId: line.itemId,
          name: line.name,
          baseQty: line.baseQty,
          mutation: mut,
        });
      } else {
        const cur = tx
          .prepare("SELECT current_stock, avg_cost FROM products WHERE id = ? AND owner_id = ?")
          .get(line.itemId, ownerId) as { current_stock: number; avg_cost: number };
        const mut = computeStockIn(
          { currentStock: cur.current_stock, avgCost: cur.avg_cost },
          line.baseQty,
          line.netLineCost,
          line.name,
        );
        tx.prepare(
          `UPDATE products
              SET current_stock = ?, avg_cost = ?, updated_at = datetime('now')
            WHERE id = ? AND owner_id = ?`,
        ).run(toQtyNumber(mut.qtyAfter), mut.avgCostAfter.toNumber(), line.itemId, ownerId);
        fgInventoryDebit = fgInventoryDebit.plus(line.netLineCost);
        movementRecords.push({
          itemType: "PRODUCT",
          itemId: line.itemId,
          name: line.name,
          baseQty: line.baseQty,
          mutation: mut,
        });
      }
    }

    const invRawAcc = getSystemAccount(tx, ownerId, "INV_RAW");
    const invFgAcc = getSystemAccount(tx, ownerId, "INV_FG");
    const taxInputAcc = getSystemAccount(tx, ownerId, "TAX_INPUT");

    const jrnLines = mergeSameSideJournalLines([
      ...(rawInventoryDebit.gt(0)
        ? [
            {
              accountId: invRawAcc.id,
              description: `Pembelian bahan baku (${invoiceNumber})`,
              debit: rawInventoryDebit,
              credit: 0,
            },
          ]
        : []),
      ...(fgInventoryDebit.gt(0)
        ? [
            {
              accountId: invFgAcc.id,
              description: `Pembelian barang jadi (${invoiceNumber})`,
              debit: fgInventoryDebit,
              credit: 0,
            },
          ]
        : []),
      ...(taxAmount.gt(0)
        ? [
            {
              accountId: taxInputAcc.id,
              description: `Pajak pembelian (${invoiceNumber})`,
              debit: taxAmount,
              credit: 0,
            },
          ]
        : []),
      {
        accountId: creditAccountId,
        description:
          input.paymentMethod === "CREDIT"
            ? `Utang usaha pembelian (${invoiceNumber})`
            : `Pembayaran pembelian (${invoiceNumber})`,
        debit: 0,
        credit: totalAmount,
      },
    ]);

    const jrn = postJournalEntryInTx(tx, {
      ownerId,
      entryDate: input.transactionDate,
      journalType: "PURCHASE",
      referenceType: "PURCHASE",
      referenceId: purchaseId,
      description: `Pembelian ${invoiceNumber}${input.supplierInvoiceRef ? ` (Ref: ${input.supplierInvoiceRef})` : ""}`,
      lines: jrnLines,
    });

    const totalDiscountAll = round2(
      preparedLines.reduce((acc, l) => acc.plus(l.lineDisc), new Decimal(0)).plus(headerDiscount),
    );
    const grossSubtotalAll = round2(subtotalAfterLineDisc.plus(
      preparedLines.reduce((acc, l) => acc.plus(l.lineDisc), new Decimal(0)),
    ));

    tx.prepare(
      `INSERT INTO purchases (
         id, owner_id, invoice_number, supplier_invoice_ref, transaction_date,
         supplier_id, payment_method, cash_account_id, due_date,
         subtotal, discount_amount, tax_rate, tax_amount, total_amount,
         status, journal_entry_id, notes, idempotency_key
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?, ?, ?)`,
    ).run(
      purchaseId,
      ownerId,
      invoiceNumber,
      input.supplierInvoiceRef ?? "",
      input.transactionDate,
      input.supplierId || null,
      input.paymentMethod,
      input.paymentMethod === "CREDIT" ? null : input.cashAccountId || null,
      input.paymentMethod === "CREDIT" ? input.dueDate || null : null,
      toMoneyNumber(grossSubtotalAll),
      toMoneyNumber(totalDiscountAll),
      taxRate.toNumber(),
      toMoneyNumber(taxAmount),
      toMoneyNumber(totalAmount),
      jrn.id,
      input.notes,
      input.idempotencyKey || null,
    );

    const insertItem = tx.prepare(
      `INSERT INTO purchase_items (
         id, owner_id, purchase_id, item_type, ingredient_id, product_id,
         item_name_snapshot, purchase_unit_id, quantity, conversion_factor,
         base_quantity, unit_price, discount_amount, net_subtotal
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const line of linesWithNetCost) {
      insertItem.run(
        crypto.randomUUID(),
        ownerId,
        purchaseId,
        line.itemType,
        line.itemType === "INGREDIENT" ? line.itemId : null,
        line.itemType === "PRODUCT" ? line.itemId : null,
        line.name,
        line.purchaseUnitId,
        toQtyNumber(line.quantity),
        line.factor.toNumber(),
        toQtyNumber(line.baseQty),
        line.unitPrice,
        toMoneyNumber(line.totalLineDiscount),
        toMoneyNumber(line.netLineCost),
      );
    }

    const insertMov = tx.prepare(
      `INSERT INTO inventory_movements (
         id, owner_id, movement_date, item_type, ingredient_id, product_id,
         movement_type, reference_type, reference_id, reference_number,
         quantity, unit_cost, total_cost, qty_before, qty_after,
         avg_cost_before, avg_cost_after, reason
       ) VALUES (?, ?, ?, ?, ?, ?, 'IN', 'PURCHASE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const mr of movementRecords) {
      insertMov.run(
        crypto.randomUUID(),
        ownerId,
        input.transactionDate,
        mr.itemType,
        mr.itemType === "INGREDIENT" ? mr.itemId : null,
        mr.itemType === "PRODUCT" ? mr.itemId : null,
        purchaseId,
        invoiceNumber,
        toQtyNumber(mr.baseQty),
        mr.mutation.unitCost.toNumber(),
        toMoneyNumber(mr.mutation.totalCost),
        toQtyNumber(mr.mutation.qtyBefore),
        toQtyNumber(mr.mutation.qtyAfter),
        mr.mutation.avgCostBefore.toNumber(),
        mr.mutation.avgCostAfter.toNumber(),
        `Pembelian ${invoiceNumber}`,
      );
    }

    if (input.paymentMethod === "CREDIT" && input.supplierId && input.dueDate) {
      tx.prepare(
        `INSERT INTO payables (
           id, owner_id, purchase_id, supplier_id, invoice_number,
           transaction_date, due_date, principal_amount, paid_amount, remaining_amount, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'UNPAID')`,
      ).run(
        crypto.randomUUID(),
        ownerId,
        purchaseId,
        input.supplierId,
        invoiceNumber,
        input.transactionDate,
        input.dueDate,
        toMoneyNumber(totalAmount),
        toMoneyNumber(totalAmount),
      );
    }

    writeAuditLog(tx, {
      ownerId,
      action: "PURCHASE_CREATED",
      entityType: "purchases",
      entityId: purchaseId,
      summary: `Mencatat pembelian ${invoiceNumber} senilai Rp ${toMoneyNumber(totalAmount)}`,
    });

    return {
      id: purchaseId,
      invoiceNumber,
      totalAmount: toMoneyNumber(totalAmount),
      journalEntryId: jrn.id,
      journalNumber: jrn.entryNumber,
    };
  });
}

export function reversePurchase(ownerId: string, purchaseId: string, rawInput: unknown) {
  const input = reverseDocumentSchema.parse(rawInput);
  const revDate = input.reversalDate || todayIsoDate();

  return runInTransaction((tx) => {
    const purchase = tx
      .prepare("SELECT * FROM purchases WHERE id = ? AND owner_id = ?")
      .get(purchaseId, ownerId) as Record<string, unknown> | undefined;

    if (!purchase) throw new AppError("NOT_FOUND", "Transaksi pembelian tidak ditemukan.", 404);
    if (purchase.status !== "COMPLETED") {
      throw new AppError("VALIDATION_ERROR", "Pembelian ini sudah pernah dibatalkan atau diretur.");
    }

    if (purchase.payment_method === "CREDIT") {
      const payable = tx
        .prepare("SELECT id, paid_amount FROM payables WHERE purchase_id = ? AND owner_id = ?")
        .get(purchaseId, ownerId) as { id: string; paid_amount: number } | undefined;
      if (payable && payable.paid_amount > 0) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Pembelian kredit ini sudah memiliki pembayaran cicilan/pelunasan utang. Tidak dapat dibatalkan langsung.",
        );
      }
      if (payable) {
        tx.prepare(
          "UPDATE payables SET status = 'VOIDED', remaining_amount = 0, updated_at = datetime('now') WHERE id = ? AND owner_id = ?",
        ).run(payable.id, ownerId);
      }
    }

    const pItems = tx
      .prepare("SELECT * FROM purchase_items WHERE purchase_id = ? AND owner_id = ?")
      .all(purchaseId, ownerId) as Array<Record<string, unknown>>;

    const insertMov = tx.prepare(
      `INSERT INTO inventory_movements (
         id, owner_id, movement_date, item_type, ingredient_id, product_id,
         movement_type, reference_type, reference_id, reference_number,
         quantity, unit_cost, total_cost, qty_before, qty_after,
         avg_cost_before, avg_cost_after, reason
       ) VALUES (?, ?, ?, ?, ?, ?, 'OUT', 'PURCHASE_RETURN', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    let varianceAdjustment = new Decimal(0);

    for (const pi of pItems) {
      const iType = String(pi.item_type) as "INGREDIENT" | "PRODUCT";
      const baseQty = D(Number(pi.base_quantity));
      const origNet = round2(Number(pi.net_subtotal));
      const snapName = String(pi.item_name_snapshot);

      if (iType === "INGREDIENT") {
        const ingId = String(pi.ingredient_id);
        const cur = tx
          .prepare("SELECT current_stock, avg_cost FROM ingredients WHERE id = ? AND owner_id = ?")
          .get(ingId, ownerId) as { current_stock: number; avg_cost: number };
        const mut = computePurchaseReturnOut(
          { currentStock: cur.current_stock, avgCost: cur.avg_cost },
          baseQty,
          origNet,
          snapName,
        );
        varianceAdjustment = varianceAdjustment.plus(origNet.minus(mut.totalCost));
        tx.prepare(
          "UPDATE ingredients SET current_stock = ?, avg_cost = ?, updated_at = datetime('now') WHERE id = ? AND owner_id = ?",
        ).run(toQtyNumber(mut.qtyAfter), mut.avgCostAfter.toNumber(), ingId, ownerId);

        insertMov.run(
          crypto.randomUUID(),
          ownerId,
          revDate,
          "INGREDIENT",
          ingId,
          null,
          purchaseId,
          String(purchase.invoice_number),
          toQtyNumber(baseQty),
          mut.unitCost.toNumber(),
          toMoneyNumber(mut.totalCost),
          toQtyNumber(mut.qtyBefore),
          toQtyNumber(mut.qtyAfter),
          mut.avgCostBefore.toNumber(),
          mut.avgCostAfter.toNumber(),
          `Retur/Pembatalan Pembelian ${String(purchase.invoice_number)}: ${input.reason}`,
        );
      } else {
        const prodId = String(pi.product_id);
        const cur = tx
          .prepare("SELECT current_stock, avg_cost FROM products WHERE id = ? AND owner_id = ?")
          .get(prodId, ownerId) as { current_stock: number; avg_cost: number };
        const mut = computePurchaseReturnOut(
          { currentStock: cur.current_stock, avgCost: cur.avg_cost },
          baseQty,
          origNet,
          snapName,
        );
        varianceAdjustment = varianceAdjustment.plus(origNet.minus(mut.totalCost));
        tx.prepare(
          "UPDATE products SET current_stock = ?, avg_cost = ?, updated_at = datetime('now') WHERE id = ? AND owner_id = ?",
        ).run(toQtyNumber(mut.qtyAfter), mut.avgCostAfter.toNumber(), prodId, ownerId);

        insertMov.run(
          crypto.randomUUID(),
          ownerId,
          revDate,
          "PRODUCT",
          null,
          prodId,
          purchaseId,
          String(purchase.invoice_number),
          toQtyNumber(baseQty),
          mut.unitCost.toNumber(),
          toMoneyNumber(mut.totalCost),
          toQtyNumber(mut.qtyBefore),
          toQtyNumber(mut.qtyAfter),
          mut.avgCostBefore.toNumber(),
          mut.avgCostAfter.toNumber(),
          `Retur/Pembatalan Pembelian ${String(purchase.invoice_number)}: ${input.reason}`,
        );
      }
    }

    const revJrn = reverseJournalInTx(tx, {
      ownerId,
      originalJournalId: String(purchase.journal_entry_id),
      reason: `Retur Pembelian ${String(purchase.invoice_number)} — ${input.reason}`,
      reversalDate: revDate,
      allowOperationalSource: true,
    });

    tx.prepare(
      `UPDATE purchases
          SET status = ?, reversal_journal_id = ?, updated_at = datetime('now')
        WHERE id = ? AND owner_id = ?`,
    ).run(input.mode, revJrn.id, purchaseId, ownerId);

    writeAuditLog(tx, {
      ownerId,
      action: "PURCHASE_REVERSED",
      entityType: "purchases",
      entityId: purchaseId,
      summary: `Membatalkan/meretur pembelian ${String(purchase.invoice_number)} (${input.reason})`,
    });

    return {
      purchaseId,
      reversalJournalId: revJrn.id,
      reversalJournalNumber: revJrn.entryNumber,
    };
  });
}
