import type { NextRequest } from "next/server";
import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { toErrorResponse } from "@/lib/errors";
import { createSale, listSales } from "@/lib/services/sales-service";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const sales = await withAuthenticatedWorkspace("read", (user) =>
      listSales(user.id, {
        search: sp.get("search") ?? undefined,
        status: sp.get("status") ?? undefined,
        startDate: sp.get("startDate") ?? undefined,
        endDate: sp.get("endDate") ?? undefined,
      }),
    );
    return Response.json({ ok: true, sales });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const created = await withAuthenticatedWorkspace("write", (user) =>
      createSale(user.id, body),
    );
    return Response.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
