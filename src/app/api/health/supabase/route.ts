import { createSupabaseServer } from "@/lib/db/supabase";
import { getRuntimeBackendInfo, getSupabaseUrl, isSupabaseConfigured } from "@/lib/env";

export async function GET() {
  const backend = getRuntimeBackendInfo();

  if (!isSupabaseConfigured()) {
    return Response.json({
      ok: true,
      configured: false,
      backend,
      schemaReady: false,
      rpcReady: false,
      message:
        "Variabel NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY belum dikonfigurasi.",
    });
  }

  const supabase = await createSupabaseServer();
  if (!supabase) {
    return Response.json(
      { ok: false, configured: true, error: "Gagal membuat klien Supabase." },
      { status: 500 },
    );
  }

  const urlHost = (() => {
    try {
      return new URL(getSupabaseUrl()).host;
    } catch {
      return "invalid-url";
    }
  })();

  // Check if the 31-table schema exists in Supabase PostgreSQL
  const { error: tableErr } = await supabase.from("users").select("id").limit(1);
  const schemaReady = !tableErr;

  // Check if 0003_cloud_sync_rpc.sql function exists
  const { error: rpcErr } = await supabase.rpc("get_owner_workspace");
  // When unauthenticated, our RPC raises 'UNAUTHORIZED: Sesi autentikasi Supabase tidak ditemukan', which proves the RPC IS installed!
  const rpcInstalled =
    !rpcErr ||
    (rpcErr.message ?? "").includes("UNAUTHORIZED") ||
    !((rpcErr.message ?? "").toLowerCase().includes("could not find the function"));

  return Response.json({
    ok: true,
    configured: true,
    supabaseHost: urlHost,
    backend,
    schemaReady,
    schemaError: tableErr?.message ?? null,
    rpcReady: schemaReady && rpcInstalled,
    message: schemaReady
      ? "Terhubung ke Supabase PostgreSQL & siap digunakan!"
      : "Koneksi ke Supabase berhasil, namun tabel belum dibuat. Jalankan file `supabase/setup_supabase.sql` pada SQL Editor Supabase.",
  });
}
