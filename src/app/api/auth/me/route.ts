import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { getRuntimeBackendInfo } from "@/lib/env";
import { toErrorResponse } from "@/lib/errors";
import {
  changeOwnerPassword,
  getOwnerProfileAndSettings,
  updateOwnerProfile,
} from "@/lib/services/auth-service";

export async function GET() {
  try {
    const details = await withAuthenticatedWorkspace("read", (user) =>
      getOwnerProfileAndSettings(user.id),
    );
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
    const body = await request.json();
    await withAuthenticatedWorkspace("write", (user) => {
      updateOwnerProfile(user.id, body);
    });
    return Response.json({ ok: true, message: "Profil usaha berhasil diperbarui." });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    await withAuthenticatedWorkspace("write", async (user) => {
      await changeOwnerPassword(user.id, user.email, body);
    });
    return Response.json({ ok: true, message: "Kata sandi berhasil diperbarui." });
  } catch (err) {
    return toErrorResponse(err);
  }
}
