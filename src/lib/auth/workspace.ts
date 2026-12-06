import { requireAuthUser } from "@/lib/auth/session";
import { installCloudMutationTracker, runWithRequestDb } from "@/lib/db/sqlite";
import { createSupabaseServer } from "@/lib/db/supabase";
import {
  commitTrackedMutationsToSupabase,
  ensureSupabaseOwnerProvisioned,
  fetchOwnerSnapshotFromSupabase,
  loadSnapshotIntoMemoryDb,
} from "@/lib/db/supabase-cloud";
import { isSupabaseConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { AuthUser } from "@/lib/types/domain";

export type WorkspaceAccessMode = "read" | "write" | "restore";

/**
 * Executes a domain operation within an authenticated owner workspace:
 * - In Supabase Cloud Mode: Hydrates an ephemeral `:memory:` relational workspace from
 *   Supabase PostgreSQL (zero disk writes on Vercel!), runs exact Decimal/SQL domain logic,
 *   and atomically commits tracked mutations back to Supabase PostgreSQL.
 * - In Local Development Mode: Runs directly against the local SQLite database.
 */
export async function withAuthenticatedWorkspace<T>(
  mode: WorkspaceAccessMode,
  handler: (user: AuthUser) => T | Promise<T>,
): Promise<T> {
  if (!isSupabaseConfigured()) {
    const user = await requireAuthUser();
    return await handler(user);
  }

  const supabase = await createSupabaseServer();
  if (!supabase) {
    throw new AppError("INTERNAL_ERROR", "Klien server Supabase gagal diinisialisasi.", 500);
  }

  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user?.id || !data.user.email) {
    throw new AppError(
      "UNAUTHORIZED",
      "Sesi Supabase berakhir atau belum login. Silakan masuk kembali.",
      401,
    );
  }

  const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  const authUser = await ensureSupabaseOwnerProvisioned(supabase, {
    userId: data.user.id,
    email: data.user.email,
    fullName: typeof meta.full_name === "string" ? meta.full_name : undefined,
    businessName: typeof meta.business_name === "string" ? meta.business_name : undefined,
    businessType: typeof meta.business_type === "string" ? meta.business_type : undefined,
    phone: typeof meta.phone === "string" ? meta.phone : undefined,
    address: typeof meta.address === "string" ? meta.address : undefined,
  });

  const snapshot = await fetchOwnerSnapshotFromSupabase(supabase, authUser.id);
  const memDb = loadSnapshotIntoMemoryDb(snapshot);

  try {
    if (mode === "write" || mode === "restore") {
      installCloudMutationTracker(memDb);
    }

    const result = await runWithRequestDb(memDb, () => handler(authUser));

    if (mode === "write" || mode === "restore") {
      await commitTrackedMutationsToSupabase(
        supabase,
        authUser.id,
        memDb,
        mode === "restore",
      );
    }

    return result;
  } finally {
    try {
      memDb.close();
    } catch {
      // ignore close error
    }
  }
}
