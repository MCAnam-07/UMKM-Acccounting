import type { NextRequest } from "next/server";
import { requireAuthUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/errors";
import { createExpense, listExpenses } from "@/lib/services/finance-service";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuthUser();
    const sp = request.nextUrl.searchParams;
    const expenses = listExpenses(user.id, {
      kind: sp.get("kind") ?? undefined,
      status: sp.get("status") ?? undefined,
    });
    return Response.json({ ok: true, expenses });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const body = await request.json();
    const created = createExpense(user.id, body);
    return Response.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
