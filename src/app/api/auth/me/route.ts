import { requireAuthUser } from "@/lib/auth/session";
import { getRuntimeBackendInfo } from "@/lib/env";
import { toErrorResponse } from "@/lib/errors";
import {
  changeOwnerPassword,
  getOwnerProfileAndSettings,
  updateOwnerProfile,
} from "@/lib/services/auth-service";

export async function GET() {
  try {
    const authUser = await requireAuthUser();
    const details = getOwnerProfileAndSettings(authUser.id);
    return Response.json({
      ok: true,
      ...details,
      backend: getRuntimeBackendInfo(),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(request: Request) {
  try {
    const authUser = await requireAuthUser();
    const body = await request.json();
    updateOwnerProfile(authUser.id, body);
    return Response.json({ ok: true, message: "Profil usaha berhasil diperbarui." });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const authUser = await requireAuthUser();
    const body = await request.json();
    await changeOwnerPassword(authUser.id, body);
    return Response.json({ ok: true, message: "Kata sandi berhasil diperbarui." });
  } catch (err) {
    return toErrorResponse(err);
  }
}
