import { requireAuthUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/errors";
import { executeProductionBatch } from "@/lib/services/recipe-production-service";

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const body = await request.json();
    const result = executeProductionBatch(user.id, body);
    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
