import type { NextRequest } from "next/server";
import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { AppError, toErrorResponse } from "@/lib/errors";
import { buildReportPdfBuffer } from "@/lib/export/pdf";
import { buildReportCsvString, buildReportXlsxBuffer } from "@/lib/export/xlsx";
import { generateFinancialReport } from "@/lib/services/report-service";
import type { ReportType } from "@/lib/types/domain";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const reportType = (sp.get("type") || "INCOME_STATEMENT") as ReportType;
    const format = (sp.get("format") || "pdf").toLowerCase();

    const { report, businessName } = await withAuthenticatedWorkspace("read", (user) => ({
      businessName: user.businessName,
      report: generateFinancialReport(user.id, {
        reportType,
        startDate: sp.get("startDate") ?? undefined,
        endDate: sp.get("endDate") ?? undefined,
        accountId: sp.get("accountId") ?? undefined,
      }),
    }));

    const slug = `${reportType.toLowerCase()}_${report.endDate}`;

    if (format === "pdf") {
      const pdfBuf = buildReportPdfBuffer(report, businessName);
      return new Response(new Uint8Array(pdfBuf), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="umkm_${slug}.pdf"`,
        },
      });
    }

    if (format === "xlsx") {
      const xlsxBuf = buildReportXlsxBuffer(report, businessName);
      return new Response(new Uint8Array(xlsxBuf), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="umkm_${slug}.xlsx"`,
        },
      });
    }

    if (format === "csv") {
      const csvStr = buildReportCsvString(report, businessName);
      return new Response(csvStr, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="umkm_${slug}.csv"`,
        },
      });
    }

    throw new AppError("VALIDATION_ERROR", "Format ekspor harus pdf, xlsx, atau csv.");
  } catch (err) {
    return toErrorResponse(err);
  }
}
