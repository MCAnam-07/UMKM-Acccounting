import { clearSessionCookie } from "@/lib/auth/session";
import { createSupabaseServer } from "@/lib/db/supabase";
import { isSupabaseConfigured } from "@/lib/env";
import { toErrorResponse } from "@/lib/errors";

export async function POST() {
  try {
    if (isSupabaseConfigured()) {
      const supabase = await createSupabaseServer();
      if (supabase) await supabase.auth.signOut();
    }
    await clearSessionCookie();
    return Response.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
