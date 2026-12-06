import type { NextRequest } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { requestPasswordRecovery } from "@/lib/services/auth-service";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const result = await requestPasswordRecovery(body, request.nextUrl.origin);
    return Response.json({ ok: true, ...result });
  } catch (err) {
    return toErrorResponse(err);
  }
}
