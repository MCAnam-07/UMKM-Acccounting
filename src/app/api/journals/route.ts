import type { NextRequest } from "next/server";
import { requireAuthUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/errors";
import {
  closeAccountingPeriod,
  createManualJournal,
  listAccountingPeriods,
  listJournalEntries,
} from "@/lib/services/journal-service";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuthUser();
    const sp = request.nextUrl.searchParams;
    const journals = listJournalEntries(user.id, {
      startDate: sp.get("startDate") ?? undefined,
      endDate: sp.get("endDate") ?? undefined,
      journalType: sp.get("journalType") ?? undefined,
      search: sp.get("search") ?? undefined,
      referenceId: sp.get("referenceId") ?? undefined,
    });
    const periods = listAccountingPeriods(user.id);
    return Response.json({ ok: true, journals, periods });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuthUser();
    const body = (await request.json()) as { action?: string; payload?: unknown } & Record<
      string,
      unknown
    >;

    if (body.action === "CLOSE_PERIOD") {
      const closed = closeAccountingPeriod(user.id, body.payload);
      return Response.json({ ok: true, ...closed }, { status: 201 });
    }

    const created = createManualJournal(user.id, body.payload ?? body);
    return Response.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
