import { requireAuthUser } from "@/lib/auth/session";
import { getRuntimeBackendInfo } from "@/lib/env";
import { toErrorResponse } from "@/lib/errors";
import { getOwnerProfileAndSettings } from "@/lib/services/auth-service";
import { listAuditLogs, updateOwnerAppSettings } from "@/lib/services/backup-service";

export async function GET() {
  try {
    const user = await requireAuthUser();
    const profileBundle = getOwnerProfileAndSettings(user.id);
    const auditLogs = listAuditLogs(user.id, 80);
    return Response.json({
      ok: true,
      ...profileBundle,
      auditLogs,
      backend: getRuntimeBackendInfo(),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireAuthUser();
    const body = await request.json();
    updateOwnerAppSettings(user.id, body);
    return Response.json({ ok: true, message: "Pengaturan aplikasi berhasil disimpan." });
  } catch (err) {
    return toErrorResponse(err);
  }
}
