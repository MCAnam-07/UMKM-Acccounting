import type { NextRequest } from "next/server";
import { withAuthenticatedWorkspace } from "@/lib/auth/workspace";
import { toErrorResponse } from "@/lib/errors";
import {
  closeAccountingPeriod,
  createManualJournal,
  listAccountingPeriods,
  listJournalEntries,
} from "@/lib/services/journal-service";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const data = await withAuthenticatedWorkspace("read", (user) => ({
      journals: listJournalEntries(user.id, {
        startDate: sp.get("startDate") ?? undefined,
        endDate: sp.get("endDate") ?? undefined,
        journalType: sp.get("journalType") ?? undefined,
        search: sp.get("search") ?? undefined,
        referenceId: sp.get("referenceId") ?? undefined,
      }),
      periods: listAccountingPeriods(user.id),
    }));
    return Response.json({ ok: true, ...data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { action?: string; payload?: unknown } & Record<
      string,
      unknown
    >;

    const result = await withAuthenticatedWorkspace("write", (user) => {
      if (body.action === "CLOSE_PERIOD") {
        return closeAccountingPeriod(user.id, body.payload);
      }
      return createManualJournal(user.id, body.payload ?? body);
    });

    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
