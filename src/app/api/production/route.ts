import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { toErrorResponse } from "@/lib/errors";
import { executeProductionBatch } from "@/lib/services/recipe-production-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await withAuthenticatedWorkspace("write", (user) =>
      executeProductionBatch(user.id, body),
    );
    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
