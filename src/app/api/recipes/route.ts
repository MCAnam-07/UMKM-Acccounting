import { requireAuthUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/errors";
import { listRecipesAndBatches, saveProductRecipe } from "@/lib/services/recipe-production-service";

export async function GET() {
  try {
    const user = await requireAuthUser();
    const data = listRecipesAndBatches(user.id);
    return Response.json({ ok: true, ...data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const body = await request.json();
    const saved = saveProductRecipe(user.id, body);
    return Response.json({ ok: true, ...saved }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
