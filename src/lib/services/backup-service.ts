import { z } from "zod";
import { round2 } from "@/lib/accounting/money";
import { APP_IDENTITY } from "@/lib/constants/developer";
import { getDb, runInTransaction, writeAuditLog } from "@/lib/db/sqlite";
import { AppError } from "@/lib/errors";
import { updateSettingsSchema } from "@/lib/validation/schemas";

const TENANT_TABLES_ORDERED = [
  "business_profiles",
  "app_settings",
  "account_categories",
  "accounts",
  "transaction_categories",
  "units",
  "unit_conversions",
  "customers",
  "suppliers",
  "products",
  "ingredients",
  "recipes",
  "recipe_items",
  "cash_accounts",
  "accounting_periods",
  "journal_entries",
  "journal_lines",
  "sales",
  "sale_items",
  "purchases",
  "purchase_items",
  "expenses",
  "inventory_movements",
  "production_batches",
  "receivables",
  "receivable_payments",
  "payables",
  "payable_payments",
  "stock_adjustments",
  "audit_logs",
] as const;

const backupFileSchema = z.object({
  application: z.literal("UMKM Accounting"),
  schemaVersion: z.literal(1),
  exportedAt: z.string(),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

export function updateOwnerAppSettings(ownerId: string, rawInput: unknown) {
  const input = updateSettingsSchema.parse(rawInput);
  const db = getDb();

  runInTransaction((tx) => {
    tx.prepare(
      `UPDATE app_settings
          SET date_format = ?,
              default_tax_rate = ?,
              tax_enabled = ?,
              tax_name = ?,
              theme_preference = ?,
              updated_at = datetime('now')
        WHERE owner_id = ?`,
    ).run(
      input.dateFormat,
      input.defaultTaxRate,
      input.taxEnabled ? 1 : 0,
      input.taxName,
      input.themePreference,
      ownerId,
    );

    writeAuditLog(tx, {
      ownerId,
      action: "SETTINGS_UPDATED",
      entityType: "app_settings",
      entityId: ownerId,
      summary: `Memperbarui pengaturan aplikasi (Pajak: ${input.taxEnabled ? `${input.defaultTaxRate}%` : "Nonaktif"})`,
    });
  }, db);
}

export function listAuditLogs(ownerId: string, limit = 100) {
  const db = getDb();
  return db
    .prepare(
      `SELECT id, action, entity_type AS entityType, entity_id AS entityId, summary, created_at AS createdAt
         FROM audit_logs
        WHERE owner_id = ?
        ORDER BY created_at DESC
        LIMIT ?`,
    )
    .all(ownerId, limit);
}

export function exportOwnerBackupJson(ownerId: string) {
  const db = getDb();
  const tables: Record<string, Array<Record<string, unknown>>> = {};

  for (const tbl of TENANT_TABLES_ORDERED) {
    tables[tbl] = db
      .prepare(`SELECT * FROM ${tbl} WHERE owner_id = ?`)
      .all(ownerId) as Array<Record<string, unknown>>;
  }

  writeAuditLog(db, {
    ownerId,
    action: "BACKUP_EXPORTED",
    entityType: "backup",
    entityId: ownerId,
    summary: "Mengunduh cadangan penuh database usaha (JSON)",
  });

  return {
    application: APP_IDENTITY.name,
    schemaVersion: 1 as const,
    exportedAt: new Date().toISOString(),
    ownerIdHint: ownerId,
    tables,
  };
}

/**
 * Validates and restores a JSON backup exclusively for the authenticated `ownerId`.
 * Requires explicit `confirmationText === "PULIHKAN DATA"` and verifies double-entry
 * journal balance inside the backup payload before executing atomic replacement.
 */
export function restoreOwnerBackupJson(
  ownerId: string,
  rawBackupPayload: unknown,
  confirmationText: string,
) {
  if (confirmationText.trim().toUpperCase() !== "PULIHKAN DATA") {
    throw new AppError(
      "VALIDATION_ERROR",
      'Konfirmasi pemulihan tidak sesuai. Ketik "PULIHKAN DATA" untuk melanjutkan.',
      400,
    );
  }

  const parsed = backupFileSchema.parse(rawBackupPayload);

  // Verify double-entry integrity of journal_entries & journal_lines in backup file BEFORE touching DB
  const journalEntries = parsed.tables.journal_entries ?? [];
  const journalLines = parsed.tables.journal_lines ?? [];

  const sumByEntry = new Map<string, { d: number; c: number; count: number }>();
  for (const line of journalLines) {
    const eid = String(line.journal_entry_id ?? "");
    const cur = sumByEntry.get(eid) ?? { d: 0, c: 0, count: 0 };
    cur.d = round2(cur.d + Number(line.debit ?? 0)).toNumber();
    cur.c = round2(cur.c + Number(line.credit ?? 0)).toNumber();
    cur.count += 1;
    sumByEntry.set(eid, cur);
  }

  for (const je of journalEntries) {
    const eid = String(je.id ?? "");
    const sums = sumByEntry.get(eid);
    if (!sums || sums.count < 2 || sums.d !== sums.c) {
      throw new AppError(
        "UNBALANCED_JOURNAL",
        `Berkas backup ditolak karena jurnal ${String(je.entry_number ?? eid)} tidak seimbang atau rusak.`,
        400,
      );
    }
  }

  if (!parsed.tables.accounts || parsed.tables.accounts.length === 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Berkas backup tidak valid karena tidak memuat Daftar Akun (Chart of Accounts).",
      400,
    );
  }

  return runInTransaction((tx) => {
    tx.exec("PRAGMA defer_foreign_keys = ON;");
    tx.prepare("UPDATE _restore_context SET active = 1 WHERE id = 1").run();

    try {
      // Delete existing tenant rows in reverse dependency order
      for (const tbl of [...TENANT_TABLES_ORDERED].reverse()) {
        tx.prepare(`DELETE FROM ${tbl} WHERE owner_id = ?`).run(ownerId);
      }

      // Re-insert rows strictly bound to current authenticated `ownerId`
      for (const tbl of TENANT_TABLES_ORDERED) {
        const rows = parsed.tables[tbl] ?? [];
        if (rows.length === 0) continue;

        // Discover valid columns from SQLite PRAGMA table_info to prevent SQL injection via column names
        const colInfo = tx.prepare(`PRAGMA table_info(${tbl})`).all() as Array<{ name: string }>;
        const allowedCols = colInfo.map((c) => c.name);

        for (const rawRow of rows) {
          const rowCopy: Record<string, unknown> = { ...rawRow, owner_id: ownerId };
          const colsToInsert = allowedCols.filter((col) => col in rowCopy);
          const placeholders = colsToInsert.map(() => "?").join(", ");
          const values = colsToInsert.map((col) => {
            const v = rowCopy[col];
            if (typeof v === "boolean") return v ? 1 : 0;
            if (v === undefined) return null;
            return v as string | number | null;
          });

          tx.prepare(
            `INSERT INTO ${tbl} (${colsToInsert.join(", ")}) VALUES (${placeholders})`,
          ).run(...values);
        }
      }

      writeAuditLog(tx, {
        ownerId,
        action: "BACKUP_RESTORED",
        entityType: "backup",
        entityId: ownerId,
        summary: `Memulihkan database usaha dari berkas cadangan (${parsed.exportedAt})`,
      });
    } finally {
      tx.prepare("UPDATE _restore_context SET active = 0 WHERE id = 1").run();
    }

    return {
      restoredAt: new Date().toISOString(),
      journalCount: journalEntries.length,
    };
  });
}
