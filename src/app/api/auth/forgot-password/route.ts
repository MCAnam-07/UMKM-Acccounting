import { toErrorResponse } from "@/lib/errors";
import { requestPasswordRecovery } from "@/lib/services/auth-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await requestPasswordRecovery(body);
    return Response.json({ ok: true, ...result });
  } catch (err) {
    return toErrorResponse(err);
  }
}
