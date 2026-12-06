import type { DatabaseSync } from "node:sqlite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { initializeOwnerDefaults } from "@/lib/db/seed-defaults";
import {
  ALL_SYNCED_TABLES,
  createIsolatedSqliteDb,
  installCloudMutationTracker,
  readCloudMutationsWithRows,
  type SyncedTableName,
} from "@/lib/db/sqlite";
import { AppError } from "@/lib/errors";

const BOOLEAN_COLUMNS = new Set(["is_system", "is_active", "tax_enabled"]);
const JSONB_COLUMNS = new Set(["metadata"]);

function isMissingRpcError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message ?? "").toLowerCase();
  return (
    err.code === "PGRST202" ||
    err.code === "42883" ||
    msg.includes("could not find the function") ||
    msg.includes("does not exist")
  );
}

function isMissingSchemaError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message ?? "").toLowerCase();
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    (msg.includes("relation") && msg.includes("does not exist")) ||
    msg.includes("could not find the table")
  );
}

function throwFormattedSupabaseError(err: { code?: string; message?: string }): never {
  if (isMissingSchemaError(err)) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Tabel database Supabase belum dibuat. Buka Supabase Dashboard > SQL Editor, lalu jalankan isi file `supabase/setup_supabase.sql` dari repository ini.",
      503,
    );
  }
  const msg = err.message || "Terjadi kesalahan pada database Cloud Supabase.";
  if (msg.toLowerCase().includes("duplicate key") || err.code === "23505") {
    throw new AppError(
      "DUPLICATE_ENTRY",
      "Kode atau nomor transaksi sudah digunakan di database Supabase.",
      409,
    );
  }
  throw new AppError("VALIDATION_ERROR", msg, 400);
}

/**
 * Converts a SQLite row into PostgreSQL JSONB / PostgREST compatible column types.
 */
export function normalizeSqliteRowForPostgres(
  table: SyncedTableName,
  row: Record<string, unknown>,
  ownerId: string,
): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};

  for (const [key, rawVal] of Object.entries(row)) {
    if (key === "owner_id" && table !== "users") {
      normalized[key] = ownerId;
      continue;
    }
    if (key === "id" && table === "users") {
      normalized[key] = ownerId;
      continue;
    }

    if (BOOLEAN_COLUMNS.has(key)) {
      normalized[key] = Boolean(rawVal);
      continue;
    }

    if (JSONB_COLUMNS.has(key)) {
      if (typeof rawVal === "string") {
        try {
          normalized[key] = JSON.parse(rawVal);
        } catch {
          normalized[key] = {};
        }
      } else {
        normalized[key] = rawVal ?? {};
      }
      continue;
    }

    // Normalize empty string on nullable UUID/Date/Timestamp columns to null
    if (
      rawVal === "" &&
      (key.endsWith("_id") || key.endsWith("_date") || key.endsWith("_at") || key === "logo_url" || key === "attachment_url")
    ) {
      normalized[key] = null;
      continue;
    }

    normalized[key] = rawVal;
  }

  return normalized;
}

/**
 * Populates an in-memory SQLite database from a table-keyed dictionary of PostgreSQL rows.
 */
export function loadSnapshotIntoMemoryDb(
  snapshot: Record<string, Array<Record<string, unknown>>>,
): DatabaseSync {
  const db = createIsolatedSqliteDb(":memory:");
  db.exec("PRAGMA defer_foreign_keys = ON;");
  db.exec("BEGIN IMMEDIATE TRANSACTION;");

  try {
    for (const tbl of ALL_SYNCED_TABLES) {
      const rows = snapshot[tbl];
      if (!Array.isArray(rows) || rows.length === 0) continue;

      const colInfo = db.prepare(`PRAGMA table_info(${tbl})`).all() as Array<{ name: string }>;
      const validCols = colInfo.map((c) => c.name);

      for (const pgRow of rows) {
        const presentCols = validCols.filter((c) => c in pgRow);
        if (presentCols.length === 0) continue;

        const placeholders = presentCols.map(() => "?").join(", ");
        const values = presentCols.map((col) => {
          const val = pgRow[col];
          if (val === undefined || val === null) return null;
          if (typeof val === "boolean") return val ? 1 : 0;
          if (typeof val === "object") return JSON.stringify(val);
          return val as string | number;
        });

        db.prepare(
          `INSERT INTO ${tbl} (${presentCols.join(", ")}) VALUES (${placeholders})`,
        ).run(...values);
      }
    }
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return db;
}

/**
 * Fetches all 31 tables for `ownerId` from Supabase PostgreSQL (via fast single-roundtrip RPC,
 * with automatic fallback to PostgREST per-table queries if 0003 RPC hasn't been applied yet).
 */
export async function fetchOwnerSnapshotFromSupabase(
  supabase: SupabaseClient,
  ownerId: string,
): Promise<Record<string, Array<Record<string, unknown>>>> {
  const { data: rpcData, error: rpcError } = await supabase.rpc("get_owner_workspace");

  if (!rpcError && rpcData && typeof rpcData === "object") {
    return rpcData as Record<string, Array<Record<string, unknown>>>;
  }

  if (rpcError && !isMissingRpcError(rpcError)) {
    throwFormattedSupabaseError(rpcError);
  }

  // Fallback: Parallel PostgREST SELECT queries across the 31 tables
  const entries = await Promise.all(
    ALL_SYNCED_TABLES.map(async (tbl) => {
      const filterCol = tbl === "users" ? "id" : "owner_id";
      const { data, error } = await supabase.from(tbl).select("*").eq(filterCol, ownerId);
      if (error) {
        throwFormattedSupabaseError(error);
      }
      return [tbl, (data ?? []) as Array<Record<string, unknown>>] as const;
    }),
  );

  return Object.fromEntries(entries);
}

/**
 * Commits ordered SQLite mutations to Supabase PostgreSQL atomically via `commit_owner_mutations` RPC
 * (with automatic PostgREST upsert/delete fallback if 0003 RPC is not installed yet).
 */
export async function commitTrackedMutationsToSupabase(
  supabase: SupabaseClient,
  ownerId: string,
  db: DatabaseSync,
  isRestore = false,
): Promise<void> {
  const rawMutations = readCloudMutationsWithRows(db);
  if (rawMutations.length === 0) return;

  const formattedMutations = rawMutations.map((m) => ({
    op: m.op,
    table: m.table,
    rowId: m.rowId,
    row: m.row ? normalizeSqliteRowForPostgres(m.table, m.row, ownerId) : null,
  }));

  const { error: rpcError } = await supabase.rpc("commit_owner_mutations", {
    p_mutations: formattedMutations,
    p_is_restore: isRestore,
  });

  if (!rpcError) return;

  if (!isMissingRpcError(rpcError)) {
    throwFormattedSupabaseError(rpcError);
  }

  // Fallback when 0003_cloud_sync_rpc.sql was not run yet:
  // Group contiguous INSERT/UPDATE operations on the same table (critical so journal_lines batch inserts together!)
  let i = 0;
  while (i < formattedMutations.length) {
    const cur = formattedMutations[i];
    if (cur.op === "DELETE") {
      if (cur.table !== "users") {
        const { error } = await supabase
          .from(cur.table)
          .delete()
          .eq("id", cur.rowId)
          .eq("owner_id", ownerId);
        if (error) throwFormattedSupabaseError(error);
      }
      i += 1;
      continue;
    }

    // Batch consecutive upserts for the same table
    const batchRows: Array<Record<string, unknown>> = [];
    const targetTable = cur.table;
    while (
      i < formattedMutations.length &&
      formattedMutations[i].op !== "DELETE" &&
      formattedMutations[i].table === targetTable
    ) {
      const r = formattedMutations[i].row;
      if (r) batchRows.push(r);
      i += 1;
    }

    // Deduplicate by id within the same contiguous table batch (keep latest state)
    const dedupMap = new Map<string, Record<string, unknown>>();
    for (const r of batchRows) {
      dedupMap.set(String(r.id), r);
    }

    const uniqueBatch = Array.from(dedupMap.values());
    if (uniqueBatch.length > 0) {
      const { error } = await supabase
        .from(targetTable)
        .upsert(uniqueBatch, { onConflict: "id" });
      if (error) throwFormattedSupabaseError(error);
    }
  }
}

/**
 * Ensures an authenticated Supabase user (`auth.users`) has their `public.users`,
 * `business_profiles`, `app_settings`, 31 Indonesian CoA accounts, culinary units,
 * unit conversions, cash accounts, and accounting period provisioned in Supabase PostgreSQL.
 */
export async function ensureSupabaseOwnerProvisioned(
  supabase: SupabaseClient,
  params: {
    userId: string;
    email: string;
    fullName?: string;
    businessName?: string;
    businessType?: string;
    phone?: string;
    address?: string;
  },
): Promise<{
  id: string;
  email: string;
  fullName: string;
  businessName: string;
  businessType: string;
}> {
  const { data: existingUser, error: checkErr } = await supabase
    .from("users")
    .select("id, email, full_name")
    .eq("id", params.userId)
    .maybeSingle();

  if (checkErr) {
    throwFormattedSupabaseError(checkErr);
  }

  if (existingUser) {
    const { data: bp } = await supabase
      .from("business_profiles")
      .select("business_name, business_type")
      .eq("owner_id", params.userId)
      .maybeSingle();

    return {
      id: existingUser.id,
      email: existingUser.email,
      fullName: existingUser.full_name,
      businessName: bp?.business_name || params.businessName || "Usaha UMKM",
      businessType: bp?.business_type || params.businessType || "KULINER",
    };
  }

  // Provision brand-new UMKM owner defaults inside an isolated in-memory DB and commit atomically to Supabase
  const fullName = params.fullName?.trim() || params.email.split("@")[0] || "Pemilik UMKM";
  const businessName = params.businessName?.trim() || `Usaha ${fullName}`;
  const businessType = params.businessType?.trim() || "KULINER";

  const seedDb = createIsolatedSqliteDb(":memory:");
  installCloudMutationTracker(seedDb);

  seedDb
    .prepare(
      `INSERT INTO users (id, email, full_name, password_hash) VALUES (?, ?, ?, NULL)`,
    )
    .run(params.userId, params.email, fullName);

  initializeOwnerDefaults(seedDb, {
    ownerId: params.userId,
    businessName,
    businessType,
    email: params.email,
    phone: params.phone ?? "",
    address: params.address ?? "",
  });

  await commitTrackedMutationsToSupabase(supabase, params.userId, seedDb, false);
  seedDb.close();

  return {
    id: params.userId,
    email: params.email,
    fullName,
    businessName,
    businessType,
  };
}
