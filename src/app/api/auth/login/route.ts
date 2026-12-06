import { setSessionCookie } from "@/lib/auth/session";
import { toErrorResponse } from "@/lib/errors";
import { authenticateOwner } from "@/lib/services/auth-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const user = await authenticateOwner(body);
    await setSessionCookie(user.id, user.email);
    return Response.json({ ok: true, user });
  } catch (err) {
    return toErrorResponse(err);
  }
}
