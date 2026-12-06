import { requireAuthUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/errors";
import { executeCashOperation, getCashAndBankOverview } from "@/lib/services/finance-service";

export async function GET() {
  try {
    const user = await requireAuthUser();
    const data = getCashAndBankOverview(user.id);
    return Response.json({ ok: true, ...data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const body = await request.json();
    const result = executeCashOperation(user.id, body);
    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
