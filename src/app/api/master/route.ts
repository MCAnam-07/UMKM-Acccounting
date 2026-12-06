import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { toErrorResponse } from "@/lib/errors";
import {
  createMasterEntity,
  getMasterDataSnapshot,
  updateMasterItemQuick,
} from "@/lib/services/master-service";

export async function GET() {
  try {
    const snapshot = await withAuthenticatedWorkspace("read", (user) =>
      getMasterDataSnapshot(user.id),
    );
    return Response.json({ ok: true, ...snapshot });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { entity: string; payload: unknown };
    const created = await withAuthenticatedWorkspace("write", (user) =>
      createMasterEntity(user.id, body.entity, body.payload),
    );
    return Response.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      entity: string;
      id: string;
      payload: Record<string, unknown>;
    };
    const updated = await withAuthenticatedWorkspace("write", (user) =>
      updateMasterItemQuick(user.id, body.entity, body.id, body.payload),
    );
    return Response.json({ ok: true, ...updated });
  } catch (err) {
    return toErrorResponse(err);
  }
}
