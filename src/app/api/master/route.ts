import { requireAuthUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/errors";
import {
  createMasterEntity,
  getMasterDataSnapshot,
  updateMasterItemQuick,
} from "@/lib/services/master-service";

export async function GET() {
  try {
    const user = await requireAuthUser();
    const snapshot = getMasterDataSnapshot(user.id);
    return Response.json({ ok: true, ...snapshot });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const body = (await request.json()) as { entity: string; payload: unknown };
    const created = createMasterEntity(user.id, body.entity, body.payload);
    return Response.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuthUser();
    const body = (await request.json()) as {
      entity: string;
      id: string;
      payload: Record<string, unknown>;
    };
    const updated = updateMasterItemQuick(user.id, body.entity, body.id, body.payload);
    return Response.json({ ok: true, ...updated });
  } catch (err) {
    return toErrorResponse(err);
  }
}
