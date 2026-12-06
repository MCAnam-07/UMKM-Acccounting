import { requireAuthUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/errors";
import { reversePurchase } from "@/lib/services/purchase-service";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAuthUser();
    const { id } = await params;
    const body = await request.json();
    const result = reversePurchase(user.id, id, body);
    return Response.json({ ok: true, ...result });
  } catch (err) {
    return toErrorResponse(err);
  }
}
