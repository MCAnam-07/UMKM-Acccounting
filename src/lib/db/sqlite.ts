import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_SCHEMA_SQL } from "@/lib/db/sqlite-schema";
import { getLocalSqlitePath } from "@/lib/env";
import { AppError } from "@/lib/errors";

export const ALL_SYNCED_TABLES = [
  "users",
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

export type SyncedTableName = (typeof ALL_SYNCED_TABLES)[number];

export interface TrackedMutation {
  seq: number;
  op: "INSERT" | "UPDATE" | "DELETE";
  table: SyncedTableName;
  rowId: string;
}

const requestDbStorage = new AsyncLocalStorage<DatabaseSync>();

const globalForDb = globalThis as unknown as {
  __umkmSqliteDb?: DatabaseSync;
  __umkmSqlitePath?: string;
  __umkmTestDbOverride?: DatabaseSync;
};

export function runWithRequestDb<T>(db: DatabaseSync, fn: () => T): T {
  return requestDbStorage.run(db, fn);
}

export function createIsolatedSqliteDb(filePath = ":memory:"): DatabaseSync {
  let effectivePath = filePath;

  if (effectivePath !== ":memory:") {
    try {
      const dir = path.dirname(path.resolve(/*turbopackIgnore: true*/ effectivePath));
      fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
    } catch {
      // Read-only filesystem fallback (e.g., Vercel /var/task): use os.tmpdir() or in-memory DB
      try {
        effectivePath = path.join(os.tmpdir(), "umkm-accounting.db");
      } catch {
        effectivePath = ":memory:";
      }
    }
  }

  let db: DatabaseSync;
  try {
    db = new DatabaseSync(effectivePath);
  } catch {
    effectivePath = ":memory:";
    db = new DatabaseSync(":memory:");
  }

  db.exec("PRAGMA foreign_keys = ON;");
  if (effectivePath !== ":memory:") {
    try {
      db.exec("PRAGMA journal_mode = WAL;");
      db.exec("PRAGMA busy_timeout = 5000;");
    } catch {
      // Ignore WAL pragma issues on restricted filesystems
    }
  }
  db.exec(SQLITE_SCHEMA_SQL);
  return db;
}

export function getDb(): DatabaseSync {
  const scopedDb = requestDbStorage.getStore();
  if (scopedDb) {
    return scopedDb;
  }

  if (globalForDb.__umkmTestDbOverride) {
    return globalForDb.__umkmTestDbOverride;
  }

  const targetPath = getLocalSqlitePath();
  if (globalForDb.__umkmSqliteDb && globalForDb.__umkmSqlitePath === targetPath) {
    return globalForDb.__umkmSqliteDb;
  }

  const db = createIsolatedSqliteDb(targetPath);
  globalForDb.__umkmSqliteDb = db;
  globalForDb.__umkmSqlitePath = targetPath;
  return db;
}

export function setTestDb(db: DatabaseSync | undefined): void {
  globalForDb.__umkmTestDbOverride = db;
}

export function installCloudMutationTracker(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _cloud_mutations (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      op TEXT NOT NULL,
      table_name TEXT NOT NULL,
      row_id TEXT NOT NULL
    );
  `);

  const triggerStatements: string[] = [];
  for (const tbl of ALL_SYNCED_TABLES) {
    triggerStatements.push(`
      CREATE TRIGGER IF NOT EXISTS _trk_ins_${tbl}
      AFTER INSERT ON ${tbl}
      BEGIN
        INSERT INTO _cloud_mutations (op, table_name, row_id) VALUES ('INSERT', '${tbl}', NEW.id);
      END;

      CREATE TRIGGER IF NOT EXISTS _trk_upd_${tbl}
      AFTER UPDATE ON ${tbl}
      BEGIN
        INSERT INTO _cloud_mutations (op, table_name, row_id) VALUES ('UPDATE', '${tbl}', NEW.id);
      END;

      CREATE TRIGGER IF NOT EXISTS _trk_del_${tbl}
      AFTER DELETE ON ${tbl}
      BEGIN
        INSERT INTO _cloud_mutations (op, table_name, row_id) VALUES ('DELETE', '${tbl}', OLD.id);
      END;
    `);
  }
  db.exec(triggerStatements.join("\n"));
}

export function readCloudMutationsWithRows(
  db: DatabaseSync,
): Array<{
  op: "INSERT" | "UPDATE" | "DELETE";
  table: SyncedTableName;
  rowId: string;
  row: Record<string, unknown> | null;
}> {
  const rawList = db
    .prepare(
      `SELECT seq, op, table_name AS "table", row_id AS rowId
         FROM _cloud_mutations
        ORDER BY seq ASC`,
    )
    .all() as unknown as TrackedMutation[];

  return rawList.map((item) => {
    if (item.op === "DELETE") {
      return { op: "DELETE" as const, table: item.table, rowId: item.rowId, row: null };
    }
    const currentRow = db
      .prepare(`SELECT * FROM ${item.table} WHERE id = ?`)
      .get(item.rowId) as Record<string, unknown> | undefined;

    return {
      op: item.op,
      table: item.table,
      rowId: item.rowId,
      row: currentRow ? { ...currentRow } : null,
    };
  }).filter((item) => item.op === "DELETE" || item.row !== null);
}

const txDepthMap = new WeakMap<DatabaseSync, number>();

export function runInTransaction<T>(work: (db: DatabaseSync) => T, customDb?: DatabaseSync): T {
  const db = customDb ?? getDb();
  const depth = txDepthMap.get(db) ?? 0;
  const savepointName = `sp_umkm_${depth}`;

  if (depth === 0) {
    db.exec("BEGIN IMMEDIATE TRANSACTION;");
  } else {
    db.exec(`SAVEPOINT ${savepointName};`);
  }
  txDepthMap.set(db, depth + 1);

  try {
    const result = work(db);
    if (depth === 0) {
      db.exec("COMMIT;");
    } else {
      db.exec(`RELEASE SAVEPOINT ${savepointName};`);
    }
    return result;
  } catch (err) {
    try {
      if (depth === 0) {
        db.exec("ROLLBACK;");
      } else {
        db.exec(`ROLLBACK TO SAVEPOINT ${savepointName};`);
        db.exec(`RELEASE SAVEPOINT ${savepointName};`);
      }
    } catch {
      // Ignore secondary rollback error if SQLite auto-rolled back on ABORT
    }

    if (err instanceof Error && err.message.includes("IMMUTABLE_RECORD:")) {
      const cleanMsg = err.message.split("IMMUTABLE_RECORD:")[1]?.trim() || err.message;
      throw new AppError("IMMUTABLE_RECORD", cleanMsg, 403);
    }
    throw err;
  } finally {
    txDepthMap.set(db, depth);
  }
}

export function writeAuditLog(
  db: DatabaseSync,
  params: {
    ownerId: string;
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
    metadata?: Record<string, unknown>;
  },
): void {
  db.prepare(
    `INSERT INTO audit_logs (id, owner_id, action, entity_type, entity_id, summary, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    params.ownerId,
    params.action,
    params.entityType,
    params.entityId,
    params.summary,
    JSON.stringify(params.metadata ?? {}),
  );
}
