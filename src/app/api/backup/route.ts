import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { toErrorResponse } from "@/lib/errors";
import { exportOwnerBackupJson, restoreOwnerBackupJson } from "@/lib/services/backup-service";

export async function GET() {
  try {
    const backup = await withAuthenticatedWorkspace("write", (user) =>
      exportOwnerBackupJson(user.id),
    );
    const filename = `umkm_accounting_backup_${new Date().toISOString().slice(0, 10)}.json`;
    return new Response(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      backup: unknown;
      confirmationText: string;
    };
    const result = await withAuthenticatedWorkspace("restore", (user) =>
      restoreOwnerBackupJson(user.id, body.backup, body.confirmationText ?? ""),
    );
    return Response.json({
      ok: true,
      message: "Data cadangan berhasil dipulihkan secara utuh.",
      ...result,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
