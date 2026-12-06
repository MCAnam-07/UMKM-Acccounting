import { requireAuthUser } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/errors";
import { reverseManualJournal } from "@/lib/services/journal-service";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAuthUser();
    const { id } = await params;
    const body = (await request.json()) as { reason: string; reversalDate?: string };
    const result = reverseManualJournal(user.id, id, body.reason, body.reversalDate);
    return Response.json({ ok: true, ...result });
  } catch (err) {
    return toErrorResponse(err);
  }
}
