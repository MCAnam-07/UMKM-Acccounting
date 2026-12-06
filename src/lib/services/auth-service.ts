import {
  createPasswordResetToken,
  hashPassword,
  verifyPassword,
  verifyPasswordResetToken,
} from "@/lib/auth/password";
import { initializeOwnerDefaults } from "@/lib/db/seed-defaults";
import { getDb, runInTransaction, writeAuditLog } from "@/lib/db/sqlite";
import { createSupabaseServer, createSupabaseServiceRole } from "@/lib/db/supabase";
import { ensureSupabaseOwnerProvisioned } from "@/lib/db/supabase-cloud";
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

export async function registerOwnerAccount(rawInput: unknown): Promise<{
  user: AuthUser;
  requiresEmailConfirmation: boolean;
}> {
  const input = registerSchema.parse(rawInput);

  // 1. Supabase Cloud Mode (Zero local SQLite /var/task access!)
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
    if (!supabase) {
      throw new AppError("INTERNAL_ERROR", "Konfigurasi Supabase belum aktif.", 500);
    }

    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        data: {
          full_name: input.fullName,
          business_name: input.businessName,
          business_type: input.businessType,
          phone: input.phone,
          address: input.address,
        },
      },
    });

    if (error) {
      const msg = error.message.toLowerCase().includes("already registered")
        ? "Alamat email sudah terdaftar di Supabase. Silakan masuk ke akun Anda."
        : `Registrasi Supabase gagal: ${error.message}`;
      throw new AppError("VALIDATION_ERROR", msg, 400);
    }

    if (!data.user?.id) {
      throw new AppError("INTERNAL_ERROR", "Gagal membuat akun pengguna di Supabase.", 500);
    }

    // Supabase returns empty identities array when email is already registered and obfuscation is on
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new AppError(
        "DUPLICATE_ENTRY",
        "Alamat email ini sudah terdaftar. Silakan masuk melalui halaman Login.",
        409,
      );
    }

    const serviceClient = createSupabaseServiceRole();
    const activeClient = data.session ? supabase : serviceClient;

    if (activeClient) {
      const provisioned = await ensureSupabaseOwnerProvisioned(activeClient, {
        userId: data.user.id,
        email: input.email,
        fullName: input.fullName,
        businessName: input.businessName,
        businessType: input.businessType,
        phone: input.phone,
        address: input.address,
      });

      return {
        user: provisioned,
        requiresEmailConfirmation: !data.session,
      };
    }

    // Email confirmation is enabled on Supabase and session will be issued after user clicks link
    return {
      user: {
        id: data.user.id,
        email: input.email,
        fullName: input.fullName,
        businessName: input.businessName,
        businessType: input.businessType,
      },
      requiresEmailConfirmation: true,
    };
  }

  // 2. Local SQLite Development Mode
  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM users WHERE lower(email) = lower(?)")
    .get(input.email) as { id: string } | undefined;

  if (existing) {
    throw new AppError(
      "DUPLICATE_ENTRY",
      "Alamat email sudah terdaftar. Silakan masuk atau gunakan email lain.",
      409,
    );
  }

  const userId = crypto.randomUUID();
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
    user: {
      id: userId,
      email: input.email,
      fullName: input.fullName,
      businessName: input.businessName,
      businessType: input.businessType,
    },
    requiresEmailConfirmation: false,
  };
}

export async function authenticateOwner(rawInput: unknown): Promise<AuthUser> {
  const input = loginSchema.parse(rawInput);

  // 1. Supabase Cloud Mode
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
    if (!supabase) {
      throw new AppError("INTERNAL_ERROR", "Klien Supabase belum siap.", 500);
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (error || !data.user?.id || !data.user.email) {
      const isUnconfirmed = (error?.message ?? "").toLowerCase().includes("email not confirmed");
      throw new AppError(
        "UNAUTHORIZED",
        isUnconfirmed
          ? "Email Anda belum diverifikasi. Silakan klik tautan konfirmasi di kotak masuk email Anda terlebih dahulu."
          : "Email atau kata sandi tidak sesuai.",
        401,
      );
    }

    const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
    return await ensureSupabaseOwnerProvisioned(supabase, {
      userId: data.user.id,
      email: data.user.email,
      fullName: typeof meta.full_name === "string" ? meta.full_name : undefined,
      businessName: typeof meta.business_name === "string" ? meta.business_name : undefined,
      businessType: typeof meta.business_type === "string" ? meta.business_type : undefined,
      phone: typeof meta.phone === "string" ? meta.phone : undefined,
      address: typeof meta.address === "string" ? meta.address : undefined,
    });
  }

  // 2. Local SQLite Development Mode
  const db = getDb();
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

export async function changeOwnerPassword(
  ownerId: string,
  ownerEmail: string,
  rawInput: unknown,
): Promise<void> {
  const input = changePasswordSchema.parse(rawInput);

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
    if (!supabase) {
      throw new AppError("INTERNAL_ERROR", "Klien Supabase tidak tersedia.", 500);
    }

    // Verify current password first via signInWithPassword
    const verifyRes = await supabase.auth.signInWithPassword({
      email: ownerEmail,
      password: input.currentPassword,
    });
    if (verifyRes.error) {
      throw new AppError("VALIDATION_ERROR", "Kata sandi saat ini tidak sesuai.", 400);
    }

    const { error } = await supabase.auth.updateUser({ password: input.newPassword });
    if (error) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Gagal memperbarui kata sandi Supabase: ${error.message}`,
        400,
      );
    }

    const db = getDb();
    writeAuditLog(db, {
      ownerId,
      action: "PASSWORD_CHANGED",
      entityType: "users",
      entityId: ownerId,
      summary: "Penggantian kata sandi akun pemilik melalui Supabase Auth",
    });
    return;
  }

  const db = getDb();
  const row = db
    .prepare("SELECT id, password_hash FROM users WHERE id = ?")
    .get(ownerId) as { id: string; password_hash: string | null } | undefined;

  if (!row || !verifyPassword(input.currentPassword, row.password_hash)) {
    throw new AppError("VALIDATION_ERROR", "Kata sandi saat ini tidak sesuai.", 400);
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

export async function requestPasswordRecovery(
  rawInput: unknown,
  originUrl?: string,
): Promise<{
  message: string;
  localDevResetToken?: string;
}> {
  const input = forgotPasswordSchema.parse(rawInput);

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServer();
    if (supabase) {
      const redirectTo = originUrl
        ? `${originUrl}/auth/callback?type=recovery`
        : undefined;
      await supabase.auth.resetPasswordForEmail(input.email, { redirectTo });
    }
    return {
      message:
        "Jika email terdaftar, tautan pemulihan kata sandi telah dikirimkan ke kotak masuk email Anda melalui Supabase Auth.",
    };
  }

  const db = getDb();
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

export async function resetOwnerPasswordWithToken(rawInput: unknown): Promise<void> {
  if (isSupabaseConfigured()) {
    const body = rawInput as { newPassword?: string };
    if (!body?.newPassword || body.newPassword.length < 8) {
      throw new AppError("VALIDATION_ERROR", "Kata sandi baru minimal 8 karakter.", 400);
    }
    const supabase = await createSupabaseServer();
    if (!supabase) {
      throw new AppError("INTERNAL_ERROR", "Klien Supabase tidak tersedia.", 500);
    }
    const { error } = await supabase.auth.updateUser({ password: body.newPassword });
    if (error) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Gagal mengatur ulang kata sandi Supabase: ${error.message}`,
        400,
      );
    }
    return;
  }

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
