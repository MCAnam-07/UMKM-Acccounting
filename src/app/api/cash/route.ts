import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { toErrorResponse } from "@/lib/errors";
import { executeCashOperation, getCashAndBankOverview } from "@/lib/services/finance-service";

export async function GET() {
  try {
    const data = await withAuthenticatedWorkspace("read", (user) =>
      getCashAndBankOverview(user.id),
    );
    return Response.json({ ok: true, ...data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await withAuthenticatedWorkspace("write", (user) =>
      executeCashOperation(user.id, body),
    );
    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
