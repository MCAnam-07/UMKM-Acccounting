import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { getRuntimeBackendInfo } from "@/lib/env";
import { toErrorResponse } from "@/lib/errors";
import { getOwnerProfileAndSettings } from "@/lib/services/auth-service";
import { listAuditLogs, updateOwnerAppSettings } from "@/lib/services/backup-service";

export async function GET() {
  try {
    const data = await withAuthenticatedWorkspace("read", (user) => ({
      ...getOwnerProfileAndSettings(user.id),
      auditLogs: listAuditLogs(user.id, 80),
    }));
    return Response.json({
      ok: true,
      ...data,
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
      updateOwnerAppSettings(user.id, body);
    });
    return Response.json({ ok: true, message: "Pengaturan aplikasi berhasil disimpan." });
  } catch (err) {
    return toErrorResponse(err);
  }
}
