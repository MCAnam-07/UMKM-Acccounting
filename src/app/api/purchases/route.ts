import type { NextRequest } from "next/server";
import { requireAuthUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/errors";
import { createPurchase, listPurchases } from "@/lib/services/purchase-service";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuthUser();
    const sp = request.nextUrl.searchParams;
    const purchases = listPurchases(user.id, {
      search: sp.get("search") ?? undefined,
      status: sp.get("status") ?? undefined,
    });
    return Response.json({ ok: true, purchases });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const body = await request.json();
    const created = createPurchase(user.id, body);
    return Response.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
