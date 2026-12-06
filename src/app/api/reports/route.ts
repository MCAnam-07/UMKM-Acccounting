import type { NextRequest } from "next/server";
import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { toErrorResponse } from "@/lib/errors";
import { generateFinancialReport } from "@/lib/services/report-service";
import type { ReportType } from "@/lib/types/domain";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const reportType = (sp.get("type") || "INCOME_STATEMENT") as ReportType;
    const report = await withAuthenticatedWorkspace("read", (user) =>
      generateFinancialReport(user.id, {
        reportType,
        startDate: sp.get("startDate") ?? undefined,
        endDate: sp.get("endDate") ?? undefined,
        accountId: sp.get("accountId") ?? undefined,
      }),
    );
    return Response.json({ ok: true, report });
  } catch (err) {
    return toErrorResponse(err);
  }
}
