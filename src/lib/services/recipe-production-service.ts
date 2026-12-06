import { D, Decimal, round2, round4, toMoneyNumber, toQtyNumber } from "@/lib/accounting/money";
import { getDb, runInTransaction, writeAuditLog } from "@/lib/db/sqlite";
import { AppError } from "@/lib/errors";
import { computeStockIn, computeStockOut } from "@/lib/inventory/moving-average";
import { calculateRecipeCostSummary } from "@/lib/inventory/recipe-calculator";
import { type ConversionRule, resolveConversionFactor } from "@/lib/inventory/unit-conversion";
import {
  generateNextNumber,
  getSystemAccount,
  mergeSameSideJournalLines,
  postJournalEntryInTx,
} from "@/lib/services/journal-service";
import { productionBatchSchema, saveRecipeSchema } from "@/lib/validation/schemas";

export function listRecipesAndBatches(ownerId: string) {
  const db = getDb();

  const units = db
    .prepare("SELECT id, symbol FROM units WHERE owner_id = ?")
    .all(ownerId) as Array<{ id: string; symbol: string }>;
  const unitLabels = Object.fromEntries(units.map((u) => [u.id, u.symbol]));

  const convRows = db
    .prepare(
      "SELECT from_unit_id AS fromUnitId, to_unit_id AS toUnitId, multiplier FROM unit_conversions WHERE owner_id = ?",
    )
    .all(ownerId) as unknown as ConversionRule[];

  const recipeHeaders = db
    .prepare(
      `SELECT r.*, p.name AS product_name, p.sku AS product_sku,
              p.selling_price, p.inventory_mode, u.symbol AS product_unit
         FROM recipes r
         JOIN products p ON p.id = r.product_id
         JOIN units u ON u.id = p.unit_id
        WHERE r.owner_id = ?
        ORDER BY p.name ASC`,
    )
    .all(ownerId) as Array<Record<string, unknown>>;

  const recipeItems = db
    .prepare(
      `SELECT ri.*, i.name AS ingredient_name, i.unit_id AS base_unit_id,
              bu.symbol AS base_unit_symbol, i.avg_cost, i.current_stock,
              ru.symbol AS recipe_unit_symbol
         FROM recipe_items ri
         JOIN ingredients i ON i.id = ri.ingredient_id
         JOIN units bu ON bu.id = i.unit_id
         JOIN units ru ON ru.id = ri.unit_id
        WHERE ri.owner_id = ?`,
    )
    .all(ownerId) as Array<Record<string, unknown>>;

  const itemsByRecipe = new Map<string, Array<Record<string, unknown>>>();
  for (const row of recipeItems) {
    const rid = String(row.recipe_id);
    const list = itemsByRecipe.get(rid) ?? [];
    list.push(row);
    itemsByRecipe.set(rid, list);
  }

  const recipes = recipeHeaders.map((r) => {
    const rid = String(r.id);
    const rawItems = itemsByRecipe.get(rid) ?? [];
    const calc = calculateRecipeCostSummary({
      yieldQty: Number(r.yield_qty),
      overheadCost: Number(r.overhead_cost),
      sellingPrice: Number(r.selling_price),
      conversionRules: convRows,
      unitLabels,
      items: rawItems.map((ri) => ({
        ingredientId: String(ri.ingredient_id),
        ingredientName: String(ri.ingredient_name),
        baseUnitId: String(ri.base_unit_id),
        baseUnitSymbol: String(ri.base_unit_symbol),
        avgCostPerBaseUnit: Number(ri.avg_cost),
        currentStockInBaseUnit: Number(ri.current_stock),
        recipeQuantity: Number(ri.quantity),
        recipeUnitId: String(ri.unit_id),
        recipeUnitSymbol: String(ri.recipe_unit_symbol),
      })),
    });

    return {
      id: rid,
      productId: String(r.product_id),
      productSku: String(r.product_sku),
      productName: String(r.product_name),
      productUnit: String(r.product_unit),
      inventoryMode: String(r.inventory_mode),
      name: String(r.name),
      yieldQty: Number(r.yield_qty),
      overheadCost: Number(r.overhead_cost),
      notes: String(r.notes ?? ""),
      rawItems: rawItems.map((ri) => ({
        ingredientId: String(ri.ingredient_id),
        quantity: Number(ri.quantity),
        unitId: String(ri.unit_id),
        notes: String(ri.notes ?? ""),
      })),
      calculation: calc,
    };
  });

  const batches = db
    .prepare(
      `SELECT pb.id, pb.batch_number AS batchNumber, pb.production_date AS productionDate,
              p.name AS productName, u.symbol AS unitSymbol,
              pb.batch_multiplier AS batchMultiplier, pb.output_quantity AS outputQuantity,
              pb.material_cost AS materialCost, pb.overhead_cost AS overheadCost,
              pb.total_cost AS totalCost, pb.unit_cost AS unitCost,
              pb.notes, je.entry_number AS journalNumber
         FROM production_batches pb
         JOIN products p ON p.id = pb.product_id
         JOIN units u ON u.id = p.unit_id
         JOIN journal_entries je ON je.id = pb.journal_entry_id
        WHERE pb.owner_id = ?
        ORDER BY pb.production_date DESC, pb.created_at DESC
        LIMIT 80`,
    )
    .all(ownerId);

  return { recipes, batches };
}

export function saveProductRecipe(ownerId: string, rawInput: unknown) {
  const input = saveRecipeSchema.parse(rawInput);

  return runInTransaction((tx) => {
    const product = tx
      .prepare("SELECT id, name, selling_price FROM products WHERE id = ? AND owner_id = ?")
      .get(input.productId, ownerId) as
      | { id: string; name: string; selling_price: number }
      | undefined;
    if (!product) throw new AppError("NOT_FOUND", "Produk tidak ditemukan.", 404);

    // Check unique ingredients in recipe
    const seen = new Set<string>();
    for (const item of input.items) {
      if (seen.has(item.ingredientId)) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Terdapat bahan baku ganda dalam satu resep. Gabungkan takaran bahan yang sama.",
        );
      }
      seen.add(item.ingredientId);
    }

    // Validate unit conversions upfront so broken recipes can never be saved
    const convRows = tx
      .prepare(
        "SELECT from_unit_id AS fromUnitId, to_unit_id AS toUnitId, multiplier FROM unit_conversions WHERE owner_id = ?",
      )
      .all(ownerId) as unknown as ConversionRule[];
    const units = tx
      .prepare("SELECT id, symbol FROM units WHERE owner_id = ?")
      .all(ownerId) as Array<{ id: string; symbol: string }>;
    const unitLabels = Object.fromEntries(units.map((u) => [u.id, u.symbol]));

    for (const item of input.items) {
      const ing = tx
        .prepare("SELECT id, name, unit_id FROM ingredients WHERE id = ? AND owner_id = ?")
        .get(item.ingredientId, ownerId) as
        | { id: string; name: string; unit_id: string }
        | undefined;
      if (!ing) throw new AppError("NOT_FOUND", "Bahan baku resep tidak ditemukan.", 404);
      resolveConversionFactor(item.unitId, ing.unit_id, convRows, unitLabels);
    }

    const existing = tx
      .prepare("SELECT id FROM recipes WHERE product_id = ? AND owner_id = ?")
      .get(input.productId, ownerId) as { id: string } | undefined;

    const recipeId = existing?.id ?? crypto.randomUUID();

    if (existing) {
      tx.prepare(
        `UPDATE recipes
            SET name = ?, yield_qty = ?, overhead_cost = ?, notes = ?, is_active = 1, updated_at = datetime('now')
          WHERE id = ? AND owner_id = ?`,
      ).run(input.name, input.yieldQty, input.overheadCost, input.notes, recipeId, ownerId);
      tx.prepare("DELETE FROM recipe_items WHERE recipe_id = ? AND owner_id = ?").run(
        recipeId,
        ownerId,
      );
    } else {
      tx.prepare(
        `INSERT INTO recipes (id, owner_id, product_id, name, yield_qty, overhead_cost, notes, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      ).run(
        recipeId,
        ownerId,
        input.productId,
        input.name,
        input.yieldQty,
        input.overheadCost,
        input.notes,
      );
    }

    const insertItem = tx.prepare(
      `INSERT INTO recipe_items (id, owner_id, recipe_id, ingredient_id, quantity, unit_id, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const item of input.items) {
      insertItem.run(
        crypto.randomUUID(),
        ownerId,
        recipeId,
        item.ingredientId,
        item.quantity,
        item.unitId,
        item.notes,
      );
    }

    writeAuditLog(tx, {
      ownerId,
      action: existing ? "RECIPE_UPDATED" : "RECIPE_CREATED",
      entityType: "recipes",
      entityId: recipeId,
      summary: `Menyimpan resep "${input.name}" untuk produk "${product.name}"`,
    });

    return { id: recipeId };
  });
}

/**
 * Executes a Production Batch strictly for `FINISHED_GOODS` products:
 * - Deducts raw ingredients via Moving Weighted Average (`INV_RAW`)
 * - Adds finished product stock via Moving Weighted Average (`INV_FG`)
 * - Posts balanced `PRODUCTION` journal entry
 */
export function executeProductionBatch(ownerId: string, rawInput: unknown) {
  const input = productionBatchSchema.parse(rawInput);

  return runInTransaction((tx) => {
    const product = tx
      .prepare(
        `SELECT id, name, inventory_mode, current_stock, avg_cost
           FROM products
          WHERE id = ? AND owner_id = ?`,
      )
      .get(input.productId, ownerId) as
      | {
          id: string;
          name: string;
          inventory_mode: string;
          current_stock: number;
          avg_cost: number;
        }
      | undefined;

    if (!product) throw new AppError("NOT_FOUND", "Produk tidak ditemukan.", 404);
    if (product.inventory_mode !== "FINISHED_GOODS") {
      throw new AppError(
        "VALIDATION_ERROR",
        `Produk "${product.name}" bertipe MADE_TO_ORDER (bahan baku otomatis dipotong langsung saat transaksi Penjualan). Batch Produksi hanya digunakan untuk produk bertipe FINISHED_GOODS (Stok Barang Jadi) agar stok bahan baku tidak terpotong dua kali.`,
        400,
      );
    }

    const recipe = tx
      .prepare("SELECT * FROM recipes WHERE product_id = ? AND owner_id = ? AND is_active = 1")
      .get(product.id, ownerId) as Record<string, unknown> | undefined;

    if (!recipe) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Produk "${product.name}" belum memiliki resep aktif. Buat komposisi resep terlebih dahulu.`,
      );
    }

    const rItems = tx
      .prepare(
        `SELECT ri.*, i.name AS ing_name, i.unit_id AS base_unit_id,
                i.current_stock AS ing_stock, i.avg_cost AS ing_avg_cost
           FROM recipe_items ri
           JOIN ingredients i ON i.id = ri.ingredient_id
          WHERE ri.recipe_id = ? AND ri.owner_id = ?`,
      )
      .all(String(recipe.id), ownerId) as Array<Record<string, unknown>>;

    if (rItems.length === 0) {
      throw new AppError("VALIDATION_ERROR", "Resep tidak memiliki rincian bahan baku.");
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

    const multiplier = D(input.batchMultiplier);
    const outputQty = round4(D(Number(recipe.yield_qty)).mul(multiplier));
    const overheadPerBatch =
      input.additionalOverhead !== undefined
        ? round2(input.additionalOverhead)
        : round2(D(Number(recipe.overhead_cost)).mul(multiplier));

    if (overheadPerBatch.gt(0) && !input.cashAccountId) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Pilih rekening Kas/Bank sumber pembayaran untuk biaya tambahan produksi (overhead).",
      );
    }

    let cashLedgerId: string | null = null;
    if (overheadPerBatch.gt(0) && input.cashAccountId) {
      const ca = tx
        .prepare("SELECT ledger_account_id FROM cash_accounts WHERE id = ? AND owner_id = ?")
        .get(input.cashAccountId, ownerId) as { ledger_account_id: string } | undefined;
      if (!ca) throw new AppError("VALIDATION_ERROR", "Rekening kas/bank tidak valid.");
      cashLedgerId = ca.ledger_account_id;
    }

    const batchId = crypto.randomUUID();
    const batchNumber =
      input.batchNumber?.trim() ||
      generateNextNumber(
        tx,
        "production_batches",
        "batch_number",
        ownerId,
        "PRD",
        input.productionDate,
      );

    let totalMaterialCost = new Decimal(0);
    const pendingMovements: Array<{
      ingredientId: string;
      ingredientName: string;
      qtyOut: Decimal;
      mutation: ReturnType<typeof computeStockOut>;
    }> = [];

    for (const ri of rItems) {
      const factor = resolveConversionFactor(
        String(ri.unit_id),
        String(ri.base_unit_id),
        convRows,
        unitLabels,
      );
      const neededBaseQty = round4(D(Number(ri.quantity)).mul(factor).mul(multiplier));
      const mut = computeStockOut(
        {
          currentStock: Number(ri.ing_stock),
          avgCost: Number(ri.ing_avg_cost),
        },
        neededBaseQty,
        String(ri.ing_name),
      );
      totalMaterialCost = totalMaterialCost.plus(mut.totalCost);

      tx.prepare(
        `UPDATE ingredients
            SET current_stock = ?, avg_cost = ?, updated_at = datetime('now')
          WHERE id = ? AND owner_id = ?`,
      ).run(
        toQtyNumber(mut.qtyAfter),
        mut.avgCostAfter.toNumber(),
        String(ri.ingredient_id),
        ownerId,
      );

      pendingMovements.push({
        ingredientId: String(ri.ingredient_id),
        ingredientName: String(ri.ing_name),
        qtyOut: neededBaseQty,
        mutation: mut,
      });
    }

    const totalBatchCost = round2(totalMaterialCost.plus(overheadPerBatch));
    if (totalBatchCost.lte(0)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Total nilai produksi bernilai Rp 0. Pastikan bahan baku sudah memiliki harga perolehan (melalui Pembelian atau Stok Awal).",
      );
    }

    const fgInMutation = computeStockIn(
      {
        currentStock: product.current_stock,
        avgCost: product.avg_cost,
      },
      outputQty,
      totalBatchCost,
      product.name,
    );

    tx.prepare(
      `UPDATE products
          SET current_stock = ?, avg_cost = ?, updated_at = datetime('now')
        WHERE id = ? AND owner_id = ?`,
    ).run(
      toQtyNumber(fgInMutation.qtyAfter),
      fgInMutation.avgCostAfter.toNumber(),
      product.id,
      ownerId,
    );

    const invRawAcc = getSystemAccount(tx, ownerId, "INV_RAW");
    const invFgAcc = getSystemAccount(tx, ownerId, "INV_FG");

    const jrnLines = [
      {
        accountId: invFgAcc.id,
        description: `Hasil produksi barang jadi ${product.name} (${toQtyNumber(outputQty)} unit)`,
        debit: totalBatchCost,
        credit: 0,
      },
      ...(totalMaterialCost.gt(0)
        ? [
            {
              accountId: invRawAcc.id,
              description: `Pemakaian bahan baku produksi ${batchNumber}`,
              debit: 0,
              credit: totalMaterialCost,
            },
          ]
        : []),
      ...(overheadPerBatch.gt(0) && cashLedgerId
        ? [
            {
              accountId: cashLedgerId,
              description: `Biaya overhead tunai produksi ${batchNumber}`,
              debit: 0,
              credit: overheadPerBatch,
            },
          ]
        : []),
    ];

    const jrn = postJournalEntryInTx(tx, {
      ownerId,
      entryDate: input.productionDate,
      journalType: "PRODUCTION",
      referenceType: "PRODUCTION",
      referenceId: batchId,
      description: `Batch Produksi ${batchNumber} - ${product.name} (${toQtyNumber(outputQty)} hasil)`,
      lines: mergeSameSideJournalLines(jrnLines),
    });

    tx.prepare(
      `INSERT INTO production_batches (
         id, owner_id, batch_number, production_date, product_id, recipe_id,
         batch_multiplier, output_quantity, material_cost, overhead_cost,
         total_cost, unit_cost, cash_account_id, journal_entry_id, notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      batchId,
      ownerId,
      batchNumber,
      input.productionDate,
      product.id,
      String(recipe.id),
      toQtyNumber(multiplier),
      toQtyNumber(outputQty),
      toMoneyNumber(totalMaterialCost),
      toMoneyNumber(overheadPerBatch),
      toMoneyNumber(totalBatchCost),
      fgInMutation.unitCost.toNumber(),
      input.cashAccountId || null,
      jrn.id,
      input.notes,
    );

    const insertMov = tx.prepare(
      `INSERT INTO inventory_movements (
         id, owner_id, movement_date, item_type, ingredient_id, product_id,
         movement_type, reference_type, reference_id, reference_number,
         quantity, unit_cost, total_cost, qty_before, qty_after,
         avg_cost_before, avg_cost_after, reason
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PRODUCTION', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const pm of pendingMovements) {
      insertMov.run(
        crypto.randomUUID(),
        ownerId,
        input.productionDate,
        "INGREDIENT",
        pm.ingredientId,
        null,
        "OUT",
        batchId,
        batchNumber,
        toQtyNumber(pm.qtyOut),
        pm.mutation.unitCost.toNumber(),
        toMoneyNumber(pm.mutation.totalCost),
        toQtyNumber(pm.mutation.qtyBefore),
        toQtyNumber(pm.mutation.qtyAfter),
        pm.mutation.avgCostBefore.toNumber(),
        pm.mutation.avgCostAfter.toNumber(),
        `Pemakaian bahan baku produksi ${product.name} (${batchNumber})`,
      );
    }

    insertMov.run(
      crypto.randomUUID(),
      ownerId,
      input.productionDate,
      "PRODUCT",
      null,
      product.id,
      "IN",
      batchId,
      batchNumber,
      toQtyNumber(outputQty),
      fgInMutation.unitCost.toNumber(),
      toMoneyNumber(totalBatchCost),
      toQtyNumber(fgInMutation.qtyBefore),
      toQtyNumber(fgInMutation.qtyAfter),
      fgInMutation.avgCostBefore.toNumber(),
      fgInMutation.avgCostAfter.toNumber(),
      `Hasil produksi batch ${batchNumber}`,
    );

    writeAuditLog(tx, {
      ownerId,
      action: "PRODUCTION_EXECUTED",
      entityType: "production_batches",
      entityId: batchId,
      summary: `Mencatat produksi ${batchNumber} untuk ${product.name} sejumlah ${toQtyNumber(outputQty)}`,
    });

    return {
      id: batchId,
      batchNumber,
      outputQuantity: toQtyNumber(outputQty),
      totalCost: toMoneyNumber(totalBatchCost),
      unitCost: fgInMutation.unitCost.toNumber(),
      journalNumber: jrn.entryNumber,
    };
  });
}
