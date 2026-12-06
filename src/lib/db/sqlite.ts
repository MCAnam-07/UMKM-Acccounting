import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_SCHEMA_SQL } from "@/lib/db/sqlite-schema";
import { getLocalSqlitePath } from "@/lib/env";
import { AppError } from "@/lib/errors";

const globalForDb = globalThis as unknown as {
  __umkmSqliteDb?: DatabaseSync;
  __umkmSqlitePath?: string;
  __umkmTestDbOverride?: DatabaseSync;
};

export function createIsolatedSqliteDb(filePath = ":memory:"): DatabaseSync {
  if (filePath !== ":memory:") {
    const dir = path.dirname(path.resolve(/*turbopackIgnore: true*/ filePath));
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
  }
  const db = new DatabaseSync(filePath);
  db.exec("PRAGMA foreign_keys = ON;");
  if (filePath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA busy_timeout = 5000;");
  }
  db.exec(SQLITE_SCHEMA_SQL);
  return db;
}

export function getDb(): DatabaseSync {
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

const txDepthMap = new WeakMap<DatabaseSync, number>();

/**
 * Executes `work` inside an atomic ACID SQLite transaction (or nested SAVEPOINT).
 * If any step throws (validation, stock check, journal balance, constraint),
 * all changes inside `work` roll back completely.
 */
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
