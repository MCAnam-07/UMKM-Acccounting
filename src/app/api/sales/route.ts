import type { NextRequest } from "next/server";
import { requireAuthUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/errors";
import { createSale, listSales } from "@/lib/services/sales-service";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuthUser();
    const sp = request.nextUrl.searchParams;
    const sales = listSales(user.id, {
      search: sp.get("search") ?? undefined,
      status: sp.get("status") ?? undefined,
      startDate: sp.get("startDate") ?? undefined,
      endDate: sp.get("endDate") ?? undefined,
    });
    return Response.json({ ok: true, sales });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const body = await request.json();
    const created = createSale(user.id, body);
    return Response.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
