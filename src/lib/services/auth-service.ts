import {
  createPasswordResetToken,
  hashPassword,
  verifyPassword,
  verifyPasswordResetToken,
} from "@/lib/auth/password";
import { initializeOwnerDefaults } from "@/lib/db/seed-defaults";
import { getDb, runInTransaction, writeAuditLog } from "@/lib/db/sqlite";
import { createSupabaseServer } from "@/lib/db/supabase";
import { isSupabaseConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { AppSettings, AuthUser, BusinessProfile } from "@/lib/types/domain";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
} from "@/lib/validation/schemas";

export async function registerOwnerAccount(rawInput: unknown): Promise<AuthUser> {
  const input = registerSchema.parse(rawInput);
  const db = getDb();

  const existing = db
    .prepare("SELECT id FROM users WHERE lower(email) = lower(?)")
    .get(input.email) as { id: string } | undefined;

  if (existing) {
    throw new AppError("DUPLICATE_ENTRY", "Alamat email sudah terdaftar. Silakan masuk atau gunakan email lain.", 409);
  }

  let userId: string = crypto.randomUUID();

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
    if (supabase) {
      const { data, error } = await supabase.auth.signUp({
        email: input.email,
        password: input.password,
        options: {
          data: {
            full_name: input.fullName,
            business_name: input.businessName,
          },
        },
      });
      if (error) {
        throw new AppError("VALIDATION_ERROR", `Registrasi Supabase gagal: ${error.message}`, 400);
      }
      if (data.user?.id) {
        userId = data.user.id;
      }
    }
  }

  const passwordHash = hashPassword(input.password);

  runInTransaction((tx) => {
    tx.prepare(
      `INSERT INTO users (id, email, full_name, password_hash)
       VALUES (?, ?, ?, ?)`,
    ).run(userId, input.email, input.fullName, passwordHash);

    initializeOwnerDefaults(tx, {
      ownerId: userId,
      businessName: input.businessName,
      businessType: input.businessType,
      email: input.email,
      phone: input.phone,
      address: input.address,
    });

    writeAuditLog(tx, {
      ownerId: userId,
      action: "USER_REGISTERED",
      entityType: "users",
      entityId: userId,
      summary: `Registrasi akun pemilik "${input.fullName}" dan inisialisasi usaha "${input.businessName}"`,
    });
  }, db);

  return {
    id: userId,
    email: input.email,
    fullName: input.fullName,
    businessName: input.businessName,
    businessType: input.businessType,
  };
}

export async function authenticateOwner(rawInput: unknown): Promise<AuthUser> {
  const input = loginSchema.parse(rawInput);
  const db = getDb();

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
    if (supabase) {
      const { error } = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      if (error) {
        throw new AppError("UNAUTHORIZED", "Email atau kata sandi salah.", 401);
      }
    }
  }

  const userRow = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.password_hash,
              COALESCE(bp.business_name, 'Usaha UMKM') AS business_name,
              COALESCE(bp.business_type, 'KULINER') AS business_type
         FROM users u
         LEFT JOIN business_profiles bp ON bp.owner_id = u.id
        WHERE lower(u.email) = lower(?)`,
    )
    .get(input.email) as
    | {
        id: string;
        email: string;
        full_name: string;
        password_hash: string | null;
        business_name: string;
        business_type: string;
      }
    | undefined;

  if (!userRow || !verifyPassword(input.password, userRow.password_hash)) {
    throw new AppError("UNAUTHORIZED", "Email atau kata sandi yang dimasukkan tidak sesuai.", 401);
  }

  writeAuditLog(db, {
    ownerId: userRow.id,
    action: "USER_LOGIN",
    entityType: "users",
    entityId: userRow.id,
    summary: `Login berhasil untuk akun ${userRow.email}`,
  });

  return {
    id: userRow.id,
    email: userRow.email,
    fullName: userRow.full_name,
    businessName: userRow.business_name,
    businessType: userRow.business_type,
  };
}

export async function changeOwnerPassword(ownerId: string, rawInput: unknown): Promise<void> {
  const input = changePasswordSchema.parse(rawInput);
  const db = getDb();

  const row = db
    .prepare("SELECT id, password_hash FROM users WHERE id = ?")
    .get(ownerId) as { id: string; password_hash: string | null } | undefined;

  if (!row || !verifyPassword(input.currentPassword, row.password_hash)) {
    throw new AppError("VALIDATION_ERROR", "Kata sandi saat ini tidak sesuai.", 400);
  }

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
    if (supabase) {
      const { error } = await supabase.auth.updateUser({ password: input.newPassword });
      if (error) {
        throw new AppError("VALIDATION_ERROR", `Gagal memperbarui kata sandi cloud: ${error.message}`, 400);
      }
    }
  }

  const newHash = hashPassword(input.newPassword);
  runInTransaction((tx) => {
    tx.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
      newHash,
      ownerId,
    );
    writeAuditLog(tx, {
      ownerId,
      action: "PASSWORD_CHANGED",
      entityType: "users",
      entityId: ownerId,
      summary: "Penggantian kata sandi akun pemilik usaha",
    });
  }, db);
}

export async function requestPasswordRecovery(rawInput: unknown): Promise<{
  message: string;
  localDevResetToken?: string;
}> {
  const input = forgotPasswordSchema.parse(rawInput);
  const db = getDb();

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
    if (supabase) {
      await supabase.auth.resetPasswordForEmail(input.email);
    }
    return {
      message:
        "Jika email terdaftar, tautan pemulihan kata sandi telah dikirimkan melalui layanan autentikasi Supabase.",
    };
  }

  const user = db
    .prepare("SELECT id, email FROM users WHERE lower(email) = lower(?)")
    .get(input.email) as { id: string; email: string } | undefined;

  if (!user) {
    return {
      message: "Jika alamat email terdaftar pada database lokal, instruksi pemulihan akan dibuat.",
    };
  }

  const token = createPasswordResetToken(user.id, user.email);
  writeAuditLog(db, {
    ownerId: user.id,
    action: "PASSWORD_RESET_REQUESTED",
    entityType: "users",
    entityId: user.id,
    summary: "Permintaan token pemulihan kata sandi pada Mode Pengembangan Lokal",
  });

  return {
    message:
      "Mode Pengembangan Lokal aktif (tanpa server SMTP eksternal). Gunakan token pemulihan berbatas waktu (30 menit) berikut untuk mengatur ulang kata sandi.",
    localDevResetToken: token,
  };
}

export function resetOwnerPasswordWithToken(rawInput: unknown): void {
  const input = resetPasswordSchema.parse(rawInput);
  const verified = verifyPasswordResetToken(input.token);
  if (!verified) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Token pemulihan tidak valid atau sudah kedaluwarsa. Silakan ajukan ulang.",
      400,
    );
  }

  const db = getDb();
  const newHash = hashPassword(input.newPassword);
  runInTransaction((tx) => {
    const res = tx
      .prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?")
      .run(newHash, verified.uid);
    if (res.changes === 0) {
      throw new AppError("NOT_FOUND", "Akun pengguna tidak ditemukan.", 404);
    }
    writeAuditLog(tx, {
      ownerId: verified.uid,
      action: "PASSWORD_RESET_COMPLETED",
      entityType: "users",
      entityId: verified.uid,
      summary: "Kata sandi berhasil diatur ulang menggunakan token pemulihan",
    });
  }, db);
}

export function getOwnerProfileAndSettings(ownerId: string): {
  user: { id: string; email: string; fullName: string };
  profile: BusinessProfile;
  settings: AppSettings;
} {
  const db = getDb();
  const userRow = db
    .prepare("SELECT id, email, full_name FROM users WHERE id = ?")
    .get(ownerId) as { id: string; email: string; full_name: string } | undefined;

  if (!userRow) {
    throw new AppError("NOT_FOUND", "Data pengguna tidak ditemukan.", 404);
  }

  const bp = db
    .prepare("SELECT * FROM business_profiles WHERE owner_id = ?")
    .get(ownerId) as Record<string, unknown> | undefined;

  const st = db
    .prepare("SELECT * FROM app_settings WHERE owner_id = ?")
    .get(ownerId) as Record<string, unknown> | undefined;

  return {
    user: {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
    },
    profile: {
      id: String(bp?.id ?? ""),
      ownerId,
      businessName: String(bp?.business_name ?? "Usaha UMKM"),
      businessType: String(bp?.business_type ?? "KULINER"),
      address: String(bp?.address ?? ""),
      phone: String(bp?.phone ?? ""),
      email: String(bp?.email ?? userRow.email),
      logoUrl: bp?.logo_url ? String(bp.logo_url) : null,
      taxId: bp?.tax_id ? String(bp.tax_id) : null,
    },
    settings: {
      id: String(st?.id ?? ""),
      ownerId,
      currencyCode: String(st?.currency_code ?? "IDR"),
      dateFormat: String(st?.date_format ?? "dd/MM/yyyy"),
      defaultTaxRate: Number(st?.default_tax_rate ?? 0),
      taxEnabled: Boolean(st?.tax_enabled),
      taxName: String(st?.tax_name ?? "PB1 / PPN"),
      inventoryValuationMethod: "MOVING_WEIGHTED_AVERAGE",
      themePreference: (st?.theme_preference as "light" | "dark" | "system") ?? "system",
    },
  };
}

export function updateOwnerProfile(ownerId: string, rawInput: unknown): void {
  const input = updateProfileSchema.parse(rawInput);
  const db = getDb();

  runInTransaction((tx) => {
    tx.prepare("UPDATE users SET full_name = ?, updated_at = datetime('now') WHERE id = ?").run(
      input.fullName,
      ownerId,
    );
    tx.prepare(
      `UPDATE business_profiles
          SET business_name = ?,
              business_type = ?,
              address = ?,
              phone = ?,
              email = ?,
              logo_url = ?,
              tax_id = ?,
              updated_at = datetime('now')
        WHERE owner_id = ?`,
    ).run(
      input.businessName,
      input.businessType,
      input.address,
      input.phone,
      input.email,
      input.logoUrl || null,
      input.taxId || null,
      ownerId,
    );

    writeAuditLog(tx, {
      ownerId,
      action: "PROFILE_UPDATED",
      entityType: "business_profiles",
      entityId: ownerId,
      summary: `Memperbarui profil usaha "${input.businessName}"`,
    });
  }, db);
}
