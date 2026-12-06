export type BackendMode = "SUPABASE_CLOUD" | "LOCAL_SQLITE";

export interface RuntimeBackendInfo {
  mode: BackendMode;
  supabaseConfigured: boolean;
  label: string;
  description: string;
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return Boolean(url && anonKey && url.startsWith("http"));
}

export function getRuntimeBackendInfo(): RuntimeBackendInfo {
  const configured = isSupabaseConfigured();
  if (configured) {
    return {
      mode: "SUPABASE_CLOUD",
      supabaseConfigured: true,
      label: "Mode Cloud Supabase",
      description: "Terhubung ke PostgreSQL & Supabase Auth dengan proteksi Row Level Security (RLS).",
    };
  }
  return {
    mode: "LOCAL_SQLITE",
    supabaseConfigured: false,
    label: "Mode Pengembangan Lokal",
    description:
      "Data disimpan pada database relasional lokal (SQLite ACID). Sinkronisasi cloud Supabase belum dikonfigurasi.",
  };
}

export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (secret && secret.length >= 16) {
    return secret;
  }
  return "umkm-accounting-local-dev-secret-change-in-production-2026";
}

export function getLocalSqlitePath(): string {
  const configured = process.env.LOCAL_SQLITE_PATH?.trim();
  return configured || ".local-data/umkm-accounting.db";
}
