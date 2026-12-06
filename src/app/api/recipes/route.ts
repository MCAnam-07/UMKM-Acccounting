import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { toErrorResponse } from "@/lib/errors";
import { listRecipesAndBatches, saveProductRecipe } from "@/lib/services/recipe-production-service";

export async function GET() {
  try {
    const data = await withAuthenticatedWorkspace("read", (user) =>
      listRecipesAndBatches(user.id),
    );
    return Response.json({ ok: true, ...data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const saved = await withAuthenticatedWorkspace("write", (user) =>
      saveProductRecipe(user.id, body),
    );
    return Response.json({ ok: true, ...saved }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
