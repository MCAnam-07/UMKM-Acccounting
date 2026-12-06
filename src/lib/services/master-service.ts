import { computeSignedBalance } from "@/lib/accounting/journal-validator";
import { toMoneyNumber, toQtyNumber } from "@/lib/accounting/money";
import { getDb, runInTransaction, writeAuditLog } from "@/lib/db/sqlite";
import { AppError } from "@/lib/errors";
import { calculateRecipeCostSummary } from "@/lib/inventory/recipe-calculator";
import type { ConversionRule } from "@/lib/inventory/unit-conversion";
import type {
  Account,
  AccountGroup,
  CashAccount,
  Ingredient,
  NormalBalance,
  Product,
  Unit,
  UnitConversion,
} from "@/lib/types/domain";
import {
  createAccountSchema,
  createCashAccountSchema,
  createContactSchema,
  createIngredientSchema,
  createProductSchema,
  createTransactionCategorySchema,
  createUnitConversionSchema,
  createUnitSchema,
} from "@/lib/validation/schemas";

export function getMasterDataSnapshot(ownerId: string) {
  const db = getDb();

  const accountCategories = db
    .prepare(
      `SELECT id, code, name, account_group AS accountGroup, normal_balance AS normalBalance, display_order AS displayOrder
         FROM account_categories
        WHERE owner_id = ?
        ORDER BY display_order ASC, code ASC`,
    )
    .all(ownerId);

  const accountsRaw = db
    .prepare(
      `SELECT a.*, ac.name AS category_name,
              COALESCE(SUM(jl.debit), 0) AS sum_debit,
              COALESCE(SUM(jl.credit), 0) AS sum_credit
         FROM accounts a
         JOIN account_categories ac ON ac.id = a.category_id
         LEFT JOIN journal_lines jl ON jl.account_id = a.id AND jl.owner_id = a.owner_id
        WHERE a.owner_id = ?
        GROUP BY a.id
        ORDER BY a.code ASC`,
    )
    .all(ownerId) as Array<Record<string, unknown>>;

  const accounts: Account[] = accountsRaw.map((r) => ({
    id: String(r.id),
    ownerId,
    categoryId: String(r.category_id),
    categoryName: String(r.category_name),
    code: String(r.code),
    name: String(r.name),
    accountGroup: r.account_group as AccountGroup,
    normalBalance: r.normal_balance as NormalBalance,
    systemKey: r.system_key ? String(r.system_key) : null,
    isSystem: Boolean(r.is_system),
    isActive: Boolean(r.is_active),
    description: String(r.description ?? ""),
    balance: toMoneyNumber(
      computeSignedBalance(r.normal_balance as NormalBalance, Number(r.sum_debit), Number(r.sum_credit)),
    ),
  }));

  const transactionCategories = db
    .prepare(
      `SELECT tc.id, tc.name, tc.type, tc.default_account_id AS defaultAccountId,
              a.code AS defaultAccountCode, a.name AS defaultAccountName,
              tc.description, tc.is_active AS isActive
         FROM transaction_categories tc
         LEFT JOIN accounts a ON a.id = tc.default_account_id
        WHERE tc.owner_id = ?
        ORDER BY tc.type ASC, tc.name ASC`,
    )
    .all(ownerId);

  const units = db
    .prepare(
      `SELECT id, owner_id AS ownerId, name, symbol, description
         FROM units
        WHERE owner_id = ?
        ORDER BY symbol ASC`,
    )
    .all(ownerId) as unknown as Unit[];

  const unitConversions = db
    .prepare(
      `SELECT uc.id, uc.owner_id AS ownerId, uc.from_unit_id AS fromUnitId, u1.symbol AS fromSymbol,
              uc.to_unit_id AS toUnitId, u2.symbol AS toSymbol, uc.multiplier
         FROM unit_conversions uc
         JOIN units u1 ON u1.id = uc.from_unit_id
         JOIN units u2 ON u2.id = uc.to_unit_id
        WHERE uc.owner_id = ?
        ORDER BY u1.symbol ASC, u2.symbol ASC`,
    )
    .all(ownerId) as unknown as UnitConversion[];

  const customers = db
    .prepare(
      `SELECT id, code, name, phone, email, address, notes, is_active AS isActive
         FROM customers
        WHERE owner_id = ?
        ORDER BY name ASC`,
    )
    .all(ownerId);

  const suppliers = db
    .prepare(
      `SELECT id, code, name, phone, email, address, notes, is_active AS isActive
         FROM suppliers
        WHERE owner_id = ?
        ORDER BY name ASC`,
    )
    .all(ownerId);

  const cashRows = db
    .prepare(
      `SELECT ca.*, a.code AS ledger_code, a.name AS ledger_name,
              COALESCE(SUM(jl.debit), 0) AS sum_debit,
              COALESCE(SUM(jl.credit), 0) AS sum_credit
         FROM cash_accounts ca
         JOIN accounts a ON a.id = ca.ledger_account_id
         LEFT JOIN journal_lines jl ON jl.account_id = ca.ledger_account_id AND jl.owner_id = ca.owner_id
        WHERE ca.owner_id = ?
        GROUP BY ca.id
        ORDER BY ca.code ASC`,
    )
    .all(ownerId) as Array<Record<string, unknown>>;

  const cashAccounts: CashAccount[] = cashRows.map((c) => ({
    id: String(c.id),
    ownerId,
    code: String(c.code),
    name: String(c.name),
    accountType: c.account_type as "CASH" | "BANK" | "EWALLET",
    bankName: String(c.bank_name ?? ""),
    accountNumber: String(c.account_number ?? ""),
    ledgerAccountId: String(c.ledger_account_id),
    ledgerAccountCode: String(c.ledger_code),
    ledgerAccountName: String(c.ledger_name),
    balance: toMoneyNumber(Number(c.sum_debit) - Number(c.sum_credit)),
    isActive: Boolean(c.is_active),
  }));

  const ingRows = db
    .prepare(
      `SELECT i.*, u.symbol AS unit_symbol, s.name AS supplier_name
         FROM ingredients i
         JOIN units u ON u.id = i.unit_id
         LEFT JOIN suppliers s ON s.id = i.preferred_supplier_id
        WHERE i.owner_id = ?
        ORDER BY i.name ASC`,
    )
    .all(ownerId) as Array<Record<string, unknown>>;

  const ingredients: Ingredient[] = ingRows.map((i) => {
    const qty = toQtyNumber(Number(i.current_stock));
    const avg = Number(i.avg_cost);
    return {
      id: String(i.id),
      ownerId,
      code: String(i.code),
      name: String(i.name),
      unitId: String(i.unit_id),
      unitSymbol: String(i.unit_symbol),
      preferredSupplierId: i.preferred_supplier_id ? String(i.preferred_supplier_id) : null,
      supplierName: i.supplier_name ? String(i.supplier_name) : null,
      currentStock: qty,
      minStock: toQtyNumber(Number(i.min_stock)),
      avgCost: avg,
      lastPurchasePrice: Number(i.last_purchase_price),
      inventoryValue: toMoneyNumber(qty * avg),
      isActive: Boolean(i.is_active),
      notes: String(i.notes ?? ""),
    };
  });

  // Load recipes to compute live estimated HPP per product
  const convRules: ConversionRule[] = unitConversions.map((uc) => ({
    fromUnitId: uc.fromUnitId,
    toUnitId: uc.toUnitId,
    multiplier: uc.multiplier,
  }));
  const unitLabelMap = Object.fromEntries(units.map((u) => [u.id, u.symbol]));

  const recipeHeaders = db
    .prepare(`SELECT * FROM recipes WHERE owner_id = ? AND is_active = 1`)
    .all(ownerId) as Array<Record<string, unknown>>;
  const recipeByProductId = new Map<string, Record<string, unknown>>();
  for (const rh of recipeHeaders) {
    recipeByProductId.set(String(rh.product_id), rh);
  }

  const recipeItemsAll = db
    .prepare(
      `SELECT ri.*, i.name AS ing_name, i.unit_id AS base_unit_id, bu.symbol AS base_unit_symbol,
              i.avg_cost AS ing_avg_cost, i.current_stock AS ing_stock, ru.symbol AS recipe_unit_symbol
         FROM recipe_items ri
         JOIN ingredients i ON i.id = ri.ingredient_id
         JOIN units bu ON bu.id = i.unit_id
         JOIN units ru ON ru.id = ri.unit_id
        WHERE ri.owner_id = ?`,
    )
    .all(ownerId) as Array<Record<string, unknown>>;

  const itemsByRecipeId = new Map<string, Array<Record<string, unknown>>>();
  for (const ri of recipeItemsAll) {
    const rid = String(ri.recipe_id);
    const list = itemsByRecipeId.get(rid) ?? [];
    list.push(ri);
    itemsByRecipeId.set(rid, list);
  }

  const prodRows = db
    .prepare(
      `SELECT p.*, u.symbol AS unit_symbol, tc.name AS category_name
         FROM products p
         JOIN units u ON u.id = p.unit_id
         LEFT JOIN transaction_categories tc ON tc.id = p.category_id
        WHERE p.owner_id = ?
        ORDER BY p.name ASC`,
    )
    .all(ownerId) as Array<Record<string, unknown>>;

  const products: Product[] = prodRows.map((p) => {
    const pid = String(p.id);
    const mode = p.inventory_mode as "MADE_TO_ORDER" | "FINISHED_GOODS";
    const recipe = recipeByProductId.get(pid);
    let estimatedHpp = Number(p.avg_cost);

    if (mode === "MADE_TO_ORDER" && recipe) {
      const rItems = itemsByRecipeId.get(String(recipe.id)) ?? [];
      if (rItems.length > 0) {
        try {
          const calc = calculateRecipeCostSummary({
            yieldQty: Number(recipe.yield_qty),
            overheadCost: Number(recipe.overhead_cost),
            sellingPrice: Number(p.selling_price),
            conversionRules: convRules,
            unitLabels: unitLabelMap,
            items: rItems.map((ri) => ({
              ingredientId: String(ri.ingredient_id),
              ingredientName: String(ri.ing_name),
              baseUnitId: String(ri.base_unit_id),
              baseUnitSymbol: String(ri.base_unit_symbol),
              avgCostPerBaseUnit: Number(ri.ing_avg_cost),
              currentStockInBaseUnit: Number(ri.ing_stock),
              recipeQuantity: Number(ri.quantity),
              recipeUnitId: String(ri.unit_id),
              recipeUnitSymbol: String(ri.recipe_unit_symbol),
            })),
          });
          estimatedHpp = calc.hppPerUnit;
        } catch {
          estimatedHpp = 0;
        }
      }
    }

    return {
      id: pid,
      ownerId,
      sku: String(p.sku),
      name: String(p.name),
      categoryId: p.category_id ? String(p.category_id) : null,
      categoryName: p.category_name ? String(p.category_name) : null,
      unitId: String(p.unit_id),
      unitSymbol: String(p.unit_symbol),
      inventoryMode: mode,
      sellingPrice: Number(p.selling_price),
      currentStock: toQtyNumber(Number(p.current_stock)),
      minStock: toQtyNumber(Number(p.min_stock)),
      avgCost: Number(p.avg_cost),
      estimatedHpp,
      hasRecipe: Boolean(recipe),
      description: String(p.description ?? ""),
      isActive: Boolean(p.is_active),
    };
  });

  return {
    accountCategories,
    accounts,
    transactionCategories,
    units,
    unitConversions,
    customers,
    suppliers,
    cashAccounts,
    ingredients,
    products,
  };
}

export function createMasterEntity(ownerId: string, entity: string, rawPayload: unknown) {
  return runInTransaction((tx) => {
    switch (entity) {
      case "account": {
        const input = createAccountSchema.parse(rawPayload);
        const cat = tx
          .prepare("SELECT id FROM account_categories WHERE id = ? AND owner_id = ?")
          .get(input.categoryId, ownerId);
        if (!cat) throw new AppError("VALIDATION_ERROR", "Kelompok akun tidak valid.");
        const id = crypto.randomUUID();
        tx.prepare(
          `INSERT INTO accounts (id, owner_id, category_id, code, name, account_group, normal_balance, is_system, is_active, description)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`,
        ).run(
          id,
          ownerId,
          input.categoryId,
          input.code,
          input.name,
          input.accountGroup,
          input.normalBalance,
          input.description,
        );
        writeAuditLog(tx, {
          ownerId,
          action: "ACCOUNT_CREATED",
          entityType: "accounts",
          entityId: id,
          summary: `Menambahkan akun baru ${input.code} - ${input.name}`,
        });
        return { id };
      }

      case "unit": {
        const input = createUnitSchema.parse(rawPayload);
        const id = crypto.randomUUID();
        tx.prepare(
          `INSERT INTO units (id, owner_id, name, symbol, description) VALUES (?, ?, ?, ?, ?)`,
        ).run(id, ownerId, input.name, input.symbol, input.description);
        return { id };
      }

      case "unit_conversion": {
        const input = createUnitConversionSchema.parse(rawPayload);
        const id = crypto.randomUUID();
        tx.prepare(
          `INSERT INTO unit_conversions (id, owner_id, from_unit_id, to_unit_id, multiplier)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(id, ownerId, input.fromUnitId, input.toUnitId, input.multiplier);
        return { id };
      }

      case "transaction_category": {
        const input = createTransactionCategorySchema.parse(rawPayload);
        const id = crypto.randomUUID();
        tx.prepare(
          `INSERT INTO transaction_categories (id, owner_id, name, type, default_account_id, description, is_active)
           VALUES (?, ?, ?, ?, ?, ?, 1)`,
        ).run(id, ownerId, input.name, input.type, input.defaultAccountId || null, input.description);
        return { id };
      }

      case "customer": {
        const input = createContactSchema.parse(rawPayload);
        const id = crypto.randomUUID();
        tx.prepare(
          `INSERT INTO customers (id, owner_id, code, name, phone, email, address, notes, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        ).run(id, ownerId, input.code, input.name, input.phone, input.email, input.address, input.notes);
        return { id };
      }

      case "supplier": {
        const input = createContactSchema.parse(rawPayload);
        const id = crypto.randomUUID();
        tx.prepare(
          `INSERT INTO suppliers (id, owner_id, code, name, phone, email, address, notes, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        ).run(id, ownerId, input.code, input.name, input.phone, input.email, input.address, input.notes);
        return { id };
      }

      case "cash_account": {
        const input = createCashAccountSchema.parse(rawPayload);
        const acc = tx
          .prepare("SELECT id, account_group FROM accounts WHERE id = ? AND owner_id = ?")
          .get(input.ledgerAccountId, ownerId) as { id: string; account_group: string } | undefined;
        if (!acc || acc.account_group !== "ASSET") {
          throw new AppError("VALIDATION_ERROR", "Rekening kas/bank harus terhubung ke akun kelompok ASET.");
        }
        const id = crypto.randomUUID();
        tx.prepare(
          `INSERT INTO cash_accounts (id, owner_id, code, name, account_type, bank_name, account_number, ledger_account_id, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        ).run(
          id,
          ownerId,
          input.code,
          input.name,
          input.accountType,
          input.bankName,
          input.accountNumber,
          input.ledgerAccountId,
        );
        return { id };
      }

      case "ingredient": {
        const input = createIngredientSchema.parse(rawPayload);
        const id = crypto.randomUUID();
        tx.prepare(
          `INSERT INTO ingredients (id, owner_id, code, name, unit_id, preferred_supplier_id, current_stock, min_stock, avg_cost, last_purchase_price, is_active, notes)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, 0, 0, 1, ?)`,
        ).run(
          id,
          ownerId,
          input.code,
          input.name,
          input.unitId,
          input.preferredSupplierId || null,
          input.minStock,
          input.notes,
        );
        writeAuditLog(tx, {
          ownerId,
          action: "INGREDIENT_CREATED",
          entityType: "ingredients",
          entityId: id,
          summary: `Menambahkan bahan baku ${input.code} - ${input.name}`,
        });
        return { id };
      }

      case "product": {
        const input = createProductSchema.parse(rawPayload);
        const id = crypto.randomUUID();
        tx.prepare(
          `INSERT INTO products (id, owner_id, sku, name, category_id, unit_id, inventory_mode, selling_price, current_stock, min_stock, avg_cost, description, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, 1)`,
        ).run(
          id,
          ownerId,
          input.sku,
          input.name,
          input.categoryId || null,
          input.unitId,
          input.inventoryMode,
          input.sellingPrice,
          input.minStock,
          input.description,
        );
        writeAuditLog(tx, {
          ownerId,
          action: "PRODUCT_CREATED",
          entityType: "products",
          entityId: id,
          summary: `Menambahkan produk/menu ${input.sku} - ${input.name} (${input.inventoryMode})`,
        });
        return { id };
      }

      default:
        throw new AppError("VALIDATION_ERROR", `Tipe master data "${entity}" tidak dikenali.`);
    }
  });
}

export function updateMasterItemQuick(
  ownerId: string,
  entity: string,
  id: string,
  payload: Record<string, unknown>,
) {
  return runInTransaction((tx) => {
    if (entity === "product") {
      const sellingPrice = Number(payload.sellingPrice ?? 0);
      const minStock = Number(payload.minStock ?? 0);
      const name = String(payload.name ?? "").trim();
      const isActive = payload.isActive === undefined ? 1 : payload.isActive ? 1 : 0;
      if (!name || sellingPrice < 0 || minStock < 0) {
        throw new AppError("VALIDATION_ERROR", "Data pembaruan produk tidak valid.");
      }
      const res = tx
        .prepare(
          `UPDATE products
              SET name = ?, selling_price = ?, min_stock = ?, is_active = ?, updated_at = datetime('now')
            WHERE id = ? AND owner_id = ?`,
        )
        .run(name, sellingPrice, minStock, isActive, id, ownerId);
      if (res.changes === 0) throw new AppError("NOT_FOUND", "Produk tidak ditemukan.", 404);
      return { id };
    }

    if (entity === "ingredient") {
      const minStock = Number(payload.minStock ?? 0);
      const name = String(payload.name ?? "").trim();
      const isActive = payload.isActive === undefined ? 1 : payload.isActive ? 1 : 0;
      if (!name || minStock < 0) {
        throw new AppError("VALIDATION_ERROR", "Data pembaruan bahan baku tidak valid.");
      }
      const res = tx
        .prepare(
          `UPDATE ingredients
              SET name = ?, min_stock = ?, is_active = ?, updated_at = datetime('now')
            WHERE id = ? AND owner_id = ?`,
        )
        .run(name, minStock, isActive, id, ownerId);
      if (res.changes === 0) throw new AppError("NOT_FOUND", "Bahan baku tidak ditemukan.", 404);
      return { id };
    }

    throw new AppError("VALIDATION_ERROR", `Pembaruan entitas "${entity}" belum didukung.`);
  });
}
