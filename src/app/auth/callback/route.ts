import type { EmailOtpType } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth/session";
import { createSupabaseServer } from "@/lib/db/supabase";
import { ensureSupabaseOwnerProvisioned } from "@/lib/db/supabase-cloud";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const nextPath = searchParams.get("next") || (type === "recovery" ? "/reset-password?mode=supabase" : "/dashboard");

  const supabase = await createSupabaseServer();
  if (!supabase) {
    return NextResponse.redirect(`${origin}/login`);
  }

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user?.id && data.user.email) {
      await setSessionCookie(data.user.id, data.user.email);
      const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
      await ensureSupabaseOwnerProvisioned(supabase, {
        userId: data.user.id,
        email: data.user.email,
        fullName: typeof meta.full_name === "string" ? meta.full_name : undefined,
        businessName: typeof meta.business_name === "string" ? meta.business_name : undefined,
        businessType: typeof meta.business_type === "string" ? meta.business_type : undefined,
      }).catch(() => undefined);
      return NextResponse.redirect(`${origin}${nextPath}`);
    }
  }

  if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error && data.user?.id && data.user.email) {
      await setSessionCookie(data.user.id, data.user.email);
      return NextResponse.redirect(`${origin}${nextPath}`);
    }
  }

  return NextResponse.redirect(`${origin}/login`);
}
