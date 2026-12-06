import os from "node:os";
import path from "node:path";

export type BackendMode = "SUPABASE_CLOUD" | "LOCAL_SQLITE";

export interface RuntimeBackendInfo {
  mode: BackendMode;
  supabaseConfigured: boolean;
  isServerlessEphemeral: boolean;
  label: string;
  description: string;
}

export function getSupabaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    process.env.SUPABASE_URL?.trim() ||
    ""
  );
}

export function getSupabaseAnonKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    ""
  );
}

export function isSupabaseConfigured(): boolean {
  const url = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  return Boolean(url && anonKey && url.startsWith("http"));
}

export function isServerlessEnvironment(): boolean {
  return Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.cwd().startsWith("/var/task"),
  );
}

export function getRuntimeBackendInfo(): RuntimeBackendInfo {
  const configured = isSupabaseConfigured();
  const serverless = isServerlessEnvironment();

  if (configured) {
    return {
      mode: "SUPABASE_CLOUD",
      supabaseConfigured: true,
      isServerlessEphemeral: false,
      label: "Mode Cloud Supabase",
      description:
        "Terhubung ke PostgreSQL & Supabase Auth dengan proteksi Row Level Security (RLS).",
    };
  }

  if (serverless) {
    return {
      mode: "LOCAL_SQLITE",
      supabaseConfigured: false,
      isServerlessEphemeral: true,
      label: "Mode Demo Serverless (/tmp)",
      description:
        "Variabel NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY belum diatur di Vercel. Tambahkan variabel Supabase pada Project Settings Vercel agar data tersimpan permanen di Cloud PostgreSQL.",
    };
  }

  return {
    mode: "LOCAL_SQLITE",
    supabaseConfigured: false,
    isServerlessEphemeral: false,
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
  if (configured) {
    if (isServerlessEnvironment() && !path.isAbsolute(configured)) {
      return path.join(os.tmpdir(), path.basename(configured));
    }
    return configured;
  }

  // On Vercel / AWS Lambda (/var/task is read-only), always use writable /tmp directory
  if (isServerlessEnvironment()) {
    return path.join(os.tmpdir(), "umkm-accounting.db");
  }

  return ".local-data/umkm-accounting.db";
}
