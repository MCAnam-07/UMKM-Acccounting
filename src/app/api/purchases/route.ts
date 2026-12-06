import type { NextRequest } from "next/server";
import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { toErrorResponse } from "@/lib/errors";
import { createPurchase, listPurchases } from "@/lib/services/purchase-service";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const purchases = await withAuthenticatedWorkspace("read", (user) =>
      listPurchases(user.id, {
        search: sp.get("search") ?? undefined,
        status: sp.get("status") ?? undefined,
      }),
    );
    return Response.json({ ok: true, purchases });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const created = await withAuthenticatedWorkspace("write", (user) =>
      createPurchase(user.id, body),
    );
    return Response.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
