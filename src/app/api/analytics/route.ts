import type { NextRequest } from "next/server";
import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { toErrorResponse } from "@/lib/errors";
import { getBusinessAnalytics } from "@/lib/services/report-service";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const data = await withAuthenticatedWorkspace("read", (user) =>
      getBusinessAnalytics(user.id, {
        startDate: sp.get("startDate") ?? undefined,
        endDate: sp.get("endDate") ?? undefined,
      }),
    );
    return Response.json({ ok: true, ...data });
  } catch (err) {
    return toErrorResponse(err);
  }
}
