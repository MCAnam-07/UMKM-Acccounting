import { requireAuthUser } from "@/lib/auth/session";
import { AppError, toErrorResponse } from "@/lib/errors";
import {
  getReceivablesAndPayables,
  recordPayablePayment,
  recordReceivablePayment,
} from "@/lib/services/finance-service";

export async function GET() {
  try {
    const user = await requireAuthUser();
    const data = getReceivablesAndPayables(user.id);
    return Response.json({ ok: true, ...data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const body = (await request.json()) as { kind: "RECEIVABLE" | "PAYABLE"; payload: unknown };
    if (body.kind === "RECEIVABLE") {
      const res = recordReceivablePayment(user.id, body.payload);
      return Response.json({ ok: true, ...res }, { status: 201 });
    }
    if (body.kind === "PAYABLE") {
      const res = recordPayablePayment(user.id, body.payload);
      return Response.json({ ok: true, ...res }, { status: 201 });
    }
    throw new AppError("VALIDATION_ERROR", "Jenis pembayaran utang/piutang tidak valid.");
  } catch (err) {
    return toErrorResponse(err);
  }
}
