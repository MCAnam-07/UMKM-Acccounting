import type { NextRequest } from "next/server";
import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { toErrorResponse } from "@/lib/errors";
import { createStockAdjustment, getInventoryOverview } from "@/lib/services/inventory-service";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const data = await withAuthenticatedWorkspace("read", (user) =>
      getInventoryOverview(user.id, {
        movementType: sp.get("movementType") ?? undefined,
        itemType: sp.get("itemType") ?? undefined,
      }),
    );
    return Response.json({ ok: true, ...data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const created = await withAuthenticatedWorkspace("write", (user) =>
      createStockAdjustment(user.id, body),
    );
    return Response.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
