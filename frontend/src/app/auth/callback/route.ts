import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { sanitizeNextPath } from "@/lib/authRedirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const errorParam = url.searchParams.get("error");
  const fallbackTarget = type === "recovery" ? "/auth/reset-password" : "/cases";
  const nextPath = sanitizeNextPath(url.searchParams.get("next"), fallbackTarget);

  if (errorParam) {
    const errRedirect = new URL("/auth/login", url.origin);
    errRedirect.searchParams.set(
      "error",
      errorParam === "access_denied" ? "oauth_cancelled" : "auth_callback_failed"
    );
    if (nextPath !== "/cases") {
      errRedirect.searchParams.set("next", nextPath);
    }
    return NextResponse.redirect(errRedirect);
  }

  try {
    const supabase = await createSupabaseServerClient();

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(new URL(nextPath, url.origin));
      }
    } else if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({
        type,
        token_hash: tokenHash,
      });
      if (!error) {
        return NextResponse.redirect(new URL(nextPath, url.origin));
      }
    }
  } catch {
    // Fall through to safe login error redirect without exposing internal errors.
  }

  const failUrl = new URL("/auth/login", url.origin);
  failUrl.searchParams.set("error", "link_invalid_or_expired");
  return NextResponse.redirect(failUrl);
}
