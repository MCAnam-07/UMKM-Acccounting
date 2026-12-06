import { toErrorResponse } from "@/lib/errors";
import { resetOwnerPasswordWithToken } from "@/lib/services/auth-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    await resetOwnerPasswordWithToken(body);
    return Response.json({
      ok: true,
      message: "Kata sandi berhasil diatur ulang. Silakan masuk dengan kata sandi baru.",
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
