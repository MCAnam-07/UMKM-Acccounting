import os from "node:os";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it } from "vitest";
import {
  ALL_SYNCED_TABLES,
  createIsolatedSqliteDb,
  installCloudMutationTracker,
  runWithRequestDb,
} from "@/lib/db/sqlite";
import {
  commitTrackedMutationsToSupabase,
  ensureSupabaseOwnerProvisioned,
  fetchOwnerSnapshotFromSupabase,
  loadSnapshotIntoMemoryDb,
} from "@/lib/db/supabase-cloud";
import { getLocalSqlitePath } from "@/lib/env";
import { createMasterEntity, getMasterDataSnapshot } from "@/lib/services/master-service";
import { createPurchase } from "@/lib/services/purchase-service";
import { generateFinancialReport } from "@/lib/services/report-service";
import { createSale } from "@/lib/services/sales-service";

/**
 * In-memory mock of Supabase PostgreSQL RPCs (`get_owner_workspace` & `commit_owner_mutations`)
 * plus `.from('users').select()` to verify full roundtrip persistence in Supabase Cloud mode.
 */
function createMockSupabasePostgres() {
  const store: Record<string, Map<string, Record<string, unknown>>> = {};
  for (const tbl of ALL_SYNCED_TABLES) {
    store[tbl] = new Map();
  }

  const client = {
    from(table: string) {
      return {
        select() {
          return {
            eq(col: string, val: string) {
              const rows = Array.from(store[table]?.values() ?? []).filter(
                (r) => String(r[col]) === val,
              );
              return {
                data: rows,
                error: null,
                maybeSingle: async () => ({
                  data: rows[0] ?? null,
                  error: null,
                }),
              };
            },
          };
        },
      };
    },
    async rpc(fnName: string, args?: Record<string, unknown>) {
      if (fnName === "get_owner_workspace") {
        const snapshot: Record<string, Array<Record<string, unknown>>> = {};
        for (const tbl of ALL_SYNCED_TABLES) {
          snapshot[tbl] = Array.from(store[tbl].values());
        }
        return { data: snapshot, error: null };
      }

      if (fnName === "commit_owner_mutations") {
        const mutations = (args?.p_mutations ?? []) as Array<{
          op: "INSERT" | "UPDATE" | "DELETE";
          table: string;
          rowId: string;
          row: Record<string, unknown> | null;
        }>;
        for (const m of mutations) {
          if (m.op === "DELETE") {
            store[m.table]?.delete(m.rowId);
          } else if (m.row) {
            // Verify booleans & UUIDs were properly normalized for Postgres
            if ("is_active" in m.row) {
              expect(typeof m.row.is_active).toBe("boolean");
            }
            store[m.table]?.set(m.rowId, m.row);
          }
        }
        return { data: { ok: true, applied: mutations.length }, error: null };
      }

      return { data: null, error: { message: `Unknown RPC: ${fnName}` } };
    },
  };

  return { store, client: client as unknown as SupabaseClient };
}

describe("Vercel Read-Only Filesystem Safety & Supabase Cloud Sync Engine", () => {
  const prevVercel = process.env.VERCEL;

  afterEach(() => {
    if (prevVercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = prevVercel;
    }
  });

  it("mencegah error ENOENT /var/task/.local-data saat berjalan di lingkungan serverless Vercel", () => {
    process.env.VERCEL = "1";
    const resolvedPath = getLocalSqlitePath();
    expect(resolvedPath.startsWith(os.tmpdir())).toBe(true);
    expect(resolvedPath).not.toContain(".local-data");

    // Bahkan jika diberikan path tidak valid (/dev/null/...), fallback aman tanpa crash
    const fallbackDb = createIsolatedSqliteDb("/dev/null/unwritable-dir/umkm.db");
    expect(fallbackDb).toBeDefined();
    fallbackDb.close();
  });

  it("melakukan provisioning pemilik, pembelian, penjualan, dan sinkronisasi jurnal ke Supabase PostgreSQL secara utuh", async () => {
    const { store, client } = createMockSupabasePostgres();
    const ownerId = crypto.randomUUID();

    // 1. Auto-provision owner CoA & units ke Supabase PostgreSQL
    const user = await ensureSupabaseOwnerProvisioned(client, {
      userId: ownerId,
      email: "owner@cloudumkm.id",
      fullName: "Dewi Lestari",
      businessName: "Kedai Kopi & Geprek Dewi",
      businessType: "KULINER",
    });
    expect(user.businessName).toBe("Kedai Kopi & Geprek Dewi");
    expect(store.accounts.size).toBeGreaterThanOrEqual(25);

    // 2. Request Write #1: Tambah Produk Barang Jadi & Pembelian Tunai -> Commit ke Supabase
    {
      const snap1 = await fetchOwnerSnapshotFromSupabase(client, ownerId);
      const mem1 = loadSnapshotIntoMemoryDb(snap1);
      installCloudMutationTracker(mem1);

      runWithRequestDb(mem1, () => {
        const master = getMasterDataSnapshot(ownerId);
        const pcs = master.units.find((u) => u.symbol === "pcs")!;
        const cash = master.cashAccounts[0]!;

        const prod = createMasterEntity(ownerId, "product", {
          sku: "KOPI-BTL",
          name: "Kopi Susu Botol 250ml",
          unitId: pcs.id,
          inventoryMode: "FINISHED_GOODS",
          sellingPrice: 18_000,
          minStock: 5,
        });

        createPurchase(ownerId, {
          transactionDate: "2026-08-01",
          paymentMethod: "CASH",
          cashAccountId: cash.id,
          items: [
            {
              itemType: "PRODUCT",
              itemId: prod.id,
              purchaseUnitId: pcs.id,
              quantity: 20,
              unitPrice: 9_000,
              discountAmount: 0,
            },
          ],
        });
      });

      await commitTrackedMutationsToSupabase(client, ownerId, mem1, false);
      mem1.close();
    }

    expect(store.purchases.size).toBe(1);
    expect(store.journal_entries.size).toBe(1);

    // 3. Request Write #2 (Stateless Serverless Invocation Baru): Hydrate dari Supabase -> Jual 5 Botol -> Commit
    {
      const snap2 = await fetchOwnerSnapshotFromSupabase(client, ownerId);
      const mem2 = loadSnapshotIntoMemoryDb(snap2);
      installCloudMutationTracker(mem2);

      runWithRequestDb(mem2, () => {
        const master = getMasterDataSnapshot(ownerId);
        const prod = master.products[0]!;
        const cash = master.cashAccounts[0]!;
        expect(prod.currentStock).toBe(20);

        const sale = createSale(ownerId, {
          transactionDate: "2026-08-02",
          paymentMethod: "CASH",
          cashAccountId: cash.id,
          items: [{ productId: prod.id, quantity: 5, unitPrice: 18_000, discountAmount: 0 }],
        });
        expect(sale.totalAmount).toBe(90_000);
        expect(sale.totalCogs).toBe(45_000);
      });

      await commitTrackedMutationsToSupabase(client, ownerId, mem2, false);
      mem2.close();
    }

    // 4. Request Read #3: Verifikasi Laporan Laba Rugi & Neraca Seimbang dari Data Supabase!
    {
      const snap3 = await fetchOwnerSnapshotFromSupabase(client, ownerId);
      const mem3 = loadSnapshotIntoMemoryDb(snap3);

      runWithRequestDb(mem3, () => {
        const bs = generateFinancialReport(ownerId, {
          reportType: "BALANCE_SHEET",
          startDate: "2026-08-01",
          endDate: "2026-08-31",
        });
        expect(bs.balanced).toBe(true);
      });
      mem3.close();
    }
  });
});
