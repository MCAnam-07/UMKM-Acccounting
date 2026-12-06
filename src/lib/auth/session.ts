import crypto from "node:crypto";
import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, SESSION_MAX_AGE_SECONDS } from "@/lib/auth/constants";
import { getDb } from "@/lib/db/sqlite";
import { createSupabaseServer } from "@/lib/db/supabase";
import { ensureSupabaseOwnerProvisioned } from "@/lib/db/supabase-cloud";
import { getSessionSecret, isSupabaseConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { AuthUser } from "@/lib/types/domain";

interface SessionTokenPayload {
  uid: string;
  email: string;
  exp: number;
}

export function signSessionToken(userId: string, email: string): string {
  const payloadObj: SessionTokenPayload = {
    uid: userId,
    email,
    exp: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionTokenPayload | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as SessionTokenPayload;
    if (!parsed.uid || !parsed.email || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function setSessionCookie(userId: string, email: string): Promise<void> {
  const cookieStore = await cookies();
  const token = signSessionToken(userId, email);
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export function getLocalAuthUserById(userId: string): AuthUser | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.full_name,
              COALESCE(bp.business_name, 'Usaha UMKM') AS business_name,
              COALESCE(bp.business_type, 'KULINER') AS business_type
         FROM users u
         LEFT JOIN business_profiles bp ON bp.owner_id = u.id
        WHERE u.id = ?`,
    )
    .get(userId) as
    | {
        id: string;
        email: string;
        full_name: string;
        business_name: string;
        business_type: string;
      }
    | undefined;

  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    businessName: row.business_name,
    businessType: row.business_type,
  };
}

export async function getSessionUser(): Promise<AuthUser | null> {
  // 1. Supabase Cloud Mode: Authenticate strictly via Supabase Auth & Supabase PostgreSQL
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
    if (!supabase) return null;

    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user?.id || !data.user.email) {
      return null;
    }

    const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
    try {
      return await ensureSupabaseOwnerProvisioned(supabase, {
        userId: data.user.id,
        email: data.user.email,
        fullName: typeof meta.full_name === "string" ? meta.full_name : undefined,
        businessName: typeof meta.business_name === "string" ? meta.business_name : undefined,
        businessType: typeof meta.business_type === "string" ? meta.business_type : undefined,
        phone: typeof meta.phone === "string" ? meta.phone : undefined,
        address: typeof meta.address === "string" ? meta.address : undefined,
      });
    } catch {
      // If Supabase tables aren't migrated yet during initial layout check, return basic AuthUser
      return {
        id: data.user.id,
        email: data.user.email,
        fullName:
          typeof meta.full_name === "string" ? meta.full_name : data.user.email.split("@")[0],
        businessName:
          typeof meta.business_name === "string" ? meta.business_name : "Usaha UMKM",
        businessType:
          typeof meta.business_type === "string" ? meta.business_type : "KULINER",
      };
    }
  }

  // 2. Local SQLite Development Mode
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const verified = verifySessionToken(token);
  if (!verified) return null;

  return getLocalAuthUserById(verified.uid);
}

export async function requireAuthUser(): Promise<AuthUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new AppError(
      "UNAUTHORIZED",
      "Sesi login berakhir atau belum terautentikasi. Silakan login kembali.",
      401,
    );
  }
  return user;
}
