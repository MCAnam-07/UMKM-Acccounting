import { D, round2, toMoneyNumber, toQtyNumber } from "@/lib/accounting/money";
import { getDb, runInTransaction, writeAuditLog } from "@/lib/db/sqlite";
import { AppError } from "@/lib/errors";
import { computeStockIn, computeStockOut } from "@/lib/inventory/moving-average";
import {
  generateNextNumber,
  getSystemAccount,
  postJournalEntryInTx,
} from "@/lib/services/journal-service";
import { stockAdjustmentSchema } from "@/lib/validation/schemas";

export function getInventoryOverview(
  ownerId: string,
  filters?: { movementType?: string; itemType?: string; limit?: number },
) {
  const db = getDb();

  const ingredients = db
    .prepare(
      `SELECT i.id, i.code, i.name, u.symbol AS unitSymbol,
              i.current_stock AS currentStock, i.min_stock AS minStock,
              i.avg_cost AS avgCost, i.last_purchase_price AS lastPurchasePrice,
              ROUND(i.current_stock * i.avg_cost, 2) AS totalValue,
              CASE WHEN i.current_stock <= i.min_stock THEN 1 ELSE 0 END AS isLowStock
         FROM ingredients i
         JOIN units u ON u.id = i.unit_id
        WHERE i.owner_id = ? AND i.is_active = 1
        ORDER BY isLowStock DESC, i.name ASC`,
    )
    .all(ownerId) as Array<Record<string, unknown>>;

  const finishedProducts = db
    .prepare(
      `SELECT p.id, p.sku AS code, p.name, u.symbol AS unitSymbol,
              p.inventory_mode AS inventoryMode, p.selling_price AS sellingPrice,
              p.current_stock AS currentStock, p.min_stock AS minStock,
              p.avg_cost AS avgCost,
              ROUND(p.current_stock * p.avg_cost, 2) AS totalValue,
              CASE WHEN p.inventory_mode = 'FINISHED_GOODS' AND p.current_stock <= p.min_stock THEN 1 ELSE 0 END AS isLowStock
         FROM products p
         JOIN units u ON u.id = p.unit_id
        WHERE p.owner_id = ? AND p.is_active = 1
        ORDER BY p.inventory_mode DESC, p.name ASC`,
    )
    .all(ownerId) as Array<Record<string, unknown>>;

  const conds = ["im.owner_id = ?"];
  const params: Array<string | number> = [ownerId];

  if (filters?.movementType && filters.movementType !== "ALL") {
    conds.push("im.movement_type = ?");
    params.push(filters.movementType);
  }
  if (filters?.itemType && filters.itemType !== "ALL") {
    conds.push("im.item_type = ?");
    params.push(filters.itemType);
  }
  params.push(filters?.limit ?? 150);

  const movements = db
    .prepare(
      `SELECT im.id, im.movement_date AS movementDate, im.item_type AS itemType,
              COALESCE(i.name, p.name) AS itemName,
              COALESCE(ui.symbol, up.symbol) AS unitSymbol,
              im.movement_type AS movementType, im.reference_type AS referenceType,
              im.reference_number AS referenceNumber,
              im.quantity, im.unit_cost AS unitCost, im.total_cost AS totalCost,
              im.qty_before AS qtyBefore, im.qty_after AS qtyAfter,
              im.avg_cost_before AS avgCostBefore, im.avg_cost_after AS avgCostAfter,
              im.reason, im.created_at AS createdAt
         FROM inventory_movements im
         LEFT JOIN ingredients i ON i.id = im.ingredient_id
         LEFT JOIN units ui ON ui.id = i.unit_id
         LEFT JOIN products p ON p.id = im.product_id
         LEFT JOIN units up ON up.id = p.unit_id
        WHERE ${conds.join(" AND ")}
        ORDER BY im.movement_date DESC, im.created_at DESC
        LIMIT ?`,
    )
    .all(...params);

  const adjustments = db
    .prepare(
      `SELECT sa.id, sa.adjustment_number AS adjustmentNumber, sa.adjustment_date AS adjustmentDate,
              sa.item_type AS itemType, COALESCE(i.name, p.name) AS itemName,
              sa.adjustment_type AS adjustmentType, sa.quantity, sa.unit_cost AS unitCost,
              sa.total_value AS totalValue, sa.reason_category AS reasonCategory, sa.notes,
              je.entry_number AS journalNumber
         FROM stock_adjustments sa
         LEFT JOIN ingredients i ON i.id = sa.ingredient_id
         LEFT JOIN products p ON p.id = sa.product_id
         JOIN journal_entries je ON je.id = sa.journal_entry_id
        WHERE sa.owner_id = ?
        ORDER BY sa.adjustment_date DESC, sa.created_at DESC
        LIMIT 80`,
    )
    .all(ownerId);

  const rawMaterialTotalValue = toMoneyNumber(
    ingredients.reduce((acc, item) => acc + Number(item.totalValue ?? 0), 0),
  );
  const finishedGoodsTotalValue = toMoneyNumber(
    finishedProducts
      .filter((p) => p.inventoryMode === "FINISHED_GOODS")
      .reduce((acc, item) => acc + Number(item.totalValue ?? 0), 0),
  );

  return {
    summary: {
      rawMaterialTotalValue,
      finishedGoodsTotalValue,
      totalInventoryValue: toMoneyNumber(rawMaterialTotalValue + finishedGoodsTotalValue),
      lowStockIngredientsCount: ingredients.filter((i) => Boolean(i.isLowStock)).length,
      lowStockProductsCount: finishedProducts.filter((p) => Boolean(p.isLowStock)).length,
    },
    ingredients,
    finishedProducts,
    movements,
    adjustments,
  };
}

export function createStockAdjustment(ownerId: string, rawInput: unknown) {
  const input = stockAdjustmentSchema.parse(rawInput);

  return runInTransaction((tx) => {
    const isIngredient = input.itemType === "INGREDIENT";
    let itemName = "";
    let currentStock = 0;
    let avgCost = 0;

    if (isIngredient) {
      const ing = tx
        .prepare(
          `SELECT id, name, current_stock, avg_cost FROM ingredients WHERE id = ? AND owner_id = ?`,
        )
        .get(input.itemId, ownerId) as
        | { id: string; name: string; current_stock: number; avg_cost: number }
        | undefined;
      if (!ing) throw new AppError("NOT_FOUND", "Bahan baku tidak ditemukan.", 404);
      itemName = ing.name;
      currentStock = ing.current_stock;
      avgCost = ing.avg_cost;
    } else {
      const prod = tx
        .prepare(
          `SELECT id, name, inventory_mode, current_stock, avg_cost FROM products WHERE id = ? AND owner_id = ?`,
        )
        .get(input.itemId, ownerId) as
        | {
            id: string;
            name: string;
            inventory_mode: string;
            current_stock: number;
            avg_cost: number;
          }
        | undefined;
      if (!prod) throw new AppError("NOT_FOUND", "Produk tidak ditemukan.", 404);
      if (prod.inventory_mode !== "FINISHED_GOODS") {
        throw new AppError(
          "VALIDATION_ERROR",
          `Produk "${prod.name}" menggunakan mode MADE_TO_ORDER (diproduksi saat terjual dari bahan baku), sehingga stok dikelola pada Bahan Baku, bukan pada barang jadi.`,
          400,
        );
      }
      itemName = prod.name;
      currentStock = prod.current_stock;
      avgCost = prod.avg_cost;
    }

    const invAccount = getSystemAccount(tx, ownerId, isIngredient ? "INV_RAW" : "INV_FG");
    const equityAccount = getSystemAccount(tx, ownerId, "EQUITY_CAPITAL");
    const varianceAccount = getSystemAccount(tx, ownerId, "INV_VARIANCE");

    const adjNumber =
      input.adjustmentNumber?.trim() ||
      generateNextNumber(
        tx,
        "stock_adjustments",
        "adjustment_number",
        ownerId,
        "ADJ",
        input.adjustmentDate,
      );

    let mutation;
    let movementType: "ADJUSTMENT_IN" | "ADJUSTMENT_OUT";

    if (input.adjustmentType === "OPENING_STOCK" || input.adjustmentType === "INCREASE") {
      const unitCostToUse =
        input.unitCost !== undefined && input.unitCost > 0 ? input.unitCost : avgCost;
      if (unitCostToUse <= 0) {
        throw new AppError(
          "VALIDATION_ERROR",
          `Harga perolehan satuan wajib diisi lebih dari Rp 0 untuk stok masuk / stok awal "${itemName}" agar nilai neraca akurat.`,
          400,
        );
      }
      const totalInValue = round2(D(input.quantity).mul(unitCostToUse));
      mutation = computeStockIn({ currentStock, avgCost }, input.quantity, totalInValue, itemName);
      movementType = "ADJUSTMENT_IN";
    } else {
      if (avgCost <= 0) {
        throw new AppError(
          "VALIDATION_ERROR",
          `Harga rata-rata "${itemName}" masih Rp 0. Periksa riwayat perolehan stok terlebih dahulu.`,
        );
      }
      mutation = computeStockOut({ currentStock, avgCost }, input.quantity, itemName);
      movementType = "ADJUSTMENT_OUT";
    }

    const totalValNum = toMoneyNumber(mutation.totalCost);
    if (totalValNum <= 0) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Nilai penyesuaian stok harus menghasilkan nilai akuntansi lebih dari Rp 0.",
      );
    }

    const adjustmentId = crypto.randomUUID();
    const creditOrDebitCounter =
      input.adjustmentType === "OPENING_STOCK" ? equityAccount.id : varianceAccount.id;

    const journalLines =
      movementType === "ADJUSTMENT_IN"
        ? [
            {
              accountId: invAccount.id,
              description: `Penambahan stok ${itemName} (${input.reasonCategory})`,
              debit: totalValNum,
              credit: 0,
            },
            {
              accountId: creditOrDebitCounter,
              description:
                input.adjustmentType === "OPENING_STOCK"
                  ? `Saldo awal persediaan ${itemName}`
                  : `Koreksi lebih stok opname ${itemName}`,
              debit: 0,
              credit: totalValNum,
            },
          ]
        : [
            {
              accountId: varianceAccount.id,
              description: `Beban selisih/kerusakan stok ${itemName} (${input.reasonCategory})`,
              debit: totalValNum,
              credit: 0,
            },
            {
              accountId: invAccount.id,
              description: `Pengurangan stok ${itemName}`,
              debit: 0,
              credit: totalValNum,
            },
          ];

    const jrn = postJournalEntryInTx(tx, {
      ownerId,
      entryDate: input.adjustmentDate,
      journalType: "ADJUSTMENT",
      referenceType: "STOCK_ADJUSTMENT",
      referenceId: adjustmentId,
      description: `Penyesuaian Stok ${adjNumber} - ${itemName} (${input.reasonCategory}): ${input.notes}`,
      lines: journalLines,
    });

    if (isIngredient) {
      tx.prepare(
        `UPDATE ingredients
            SET current_stock = ?, avg_cost = ?, updated_at = datetime('now')
          WHERE id = ? AND owner_id = ?`,
      ).run(
        toQtyNumber(mutation.qtyAfter),
        mutation.avgCostAfter.toNumber(),
        input.itemId,
        ownerId,
      );
    } else {
      tx.prepare(
        `UPDATE products
            SET current_stock = ?, avg_cost = ?, updated_at = datetime('now')
          WHERE id = ? AND owner_id = ?`,
      ).run(
        toQtyNumber(mutation.qtyAfter),
        mutation.avgCostAfter.toNumber(),
        input.itemId,
        ownerId,
      );
    }

    tx.prepare(
      `INSERT INTO stock_adjustments (
         id, owner_id, adjustment_number, adjustment_date, item_type,
         ingredient_id, product_id, adjustment_type, quantity, unit_cost,
         total_value, reason_category, notes, journal_entry_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      adjustmentId,
      ownerId,
      adjNumber,
      input.adjustmentDate,
      input.itemType,
      isIngredient ? input.itemId : null,
      isIngredient ? null : input.itemId,
      input.adjustmentType,
      toQtyNumber(input.quantity),
      mutation.unitCost.toNumber(),
      totalValNum,
      input.reasonCategory,
      input.notes,
      jrn.id,
    );

    tx.prepare(
      `INSERT INTO inventory_movements (
         id, owner_id, movement_date, item_type, ingredient_id, product_id,
         movement_type, reference_type, reference_id, reference_number,
         quantity, unit_cost, total_cost, qty_before, qty_after,
         avg_cost_before, avg_cost_after, reason
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'STOCK_ADJUSTMENT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      ownerId,
      input.adjustmentDate,
      input.itemType,
      isIngredient ? input.itemId : null,
      isIngredient ? null : input.itemId,
      movementType,
      adjustmentId,
      adjNumber,
      toQtyNumber(input.quantity),
      mutation.unitCost.toNumber(),
      totalValNum,
      toQtyNumber(mutation.qtyBefore),
      toQtyNumber(mutation.qtyAfter),
      mutation.avgCostBefore.toNumber(),
      mutation.avgCostAfter.toNumber(),
      `[${input.reasonCategory}] ${input.notes}`,
    );

    writeAuditLog(tx, {
      ownerId,
      action: "STOCK_ADJUSTED",
      entityType: "stock_adjustments",
      entityId: adjustmentId,
      summary: `Penyesuaian stok ${adjNumber} (${input.adjustmentType}) untuk ${itemName} sejumlah ${input.quantity}`,
    });

    return {
      id: adjustmentId,
      adjustmentNumber: adjNumber,
      journalEntryId: jrn.id,
      journalNumber: jrn.entryNumber,
    };
  });
}
