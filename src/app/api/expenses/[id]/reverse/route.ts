import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { toErrorResponse } from "@/lib/errors";
import { reverseExpense } from "@/lib/services/finance-service";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const result = await withAuthenticatedWorkspace("write", (user) =>
      reverseExpense(user.id, id, body),
    );
    return Response.json({ ok: true, ...result });
  } catch (err) {
    return toErrorResponse(err);
  }
}
