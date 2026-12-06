import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { AppError, toErrorResponse } from "@/lib/errors";
import {
  getReceivablesAndPayables,
  recordPayablePayment,
  recordReceivablePayment,
} from "@/lib/services/finance-service";

export async function GET() {
  try {
    const data = await withAuthenticatedWorkspace("read", (user) =>
      getReceivablesAndPayables(user.id),
    );
    return Response.json({ ok: true, ...data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { kind: "RECEIVABLE" | "PAYABLE"; payload: unknown };
    const res = await withAuthenticatedWorkspace("write", (user) => {
      if (body.kind === "RECEIVABLE") {
        return recordReceivablePayment(user.id, body.payload);
      }
      if (body.kind === "PAYABLE") {
        return recordPayablePayment(user.id, body.payload);
      }
      throw new AppError("VALIDATION_ERROR", "Jenis pembayaran utang/piutang tidak valid.");
    });
    return Response.json({ ok: true, ...res }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
