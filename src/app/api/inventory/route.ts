import type { NextRequest } from "next/server";
import { requireAuthUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/errors";
import { createStockAdjustment, getInventoryOverview } from "@/lib/services/inventory-service";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuthUser();
    const sp = request.nextUrl.searchParams;
    const data = getInventoryOverview(user.id, {
      movementType: sp.get("movementType") ?? undefined,
      itemType: sp.get("itemType") ?? undefined,
    });
    return Response.json({ ok: true, ...data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const body = await request.json();
    const created = createStockAdjustment(user.id, body);
    return Response.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
