"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, LockKeyhole, LogIn } from "lucide-react";
import { isSupabaseConfigured } from "@/config/env";
import { sanitizeNextPath } from "@/lib/authRedirect";
import { mapSafeAuthError } from "@/lib/authErrors";
import { GoogleOAuthButton } from "@/components/auth/GoogleOAuthButton";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const CALLBACK_ERROR_MESSAGES: Record<string, string> = {
  auth_callback_failed: "Authentication could not be completed. Please sign in again.",
  oauth_cancelled: "Google sign-in was cancelled. You can try again or sign in with email.",
  link_invalid_or_expired:
    "Your verification or password-recovery link is invalid or expired. Please request a new one.",
};

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"), "/cases");
  const callbackError = searchParams.get("error");
  const resetSuccess = searchParams.get("reset") === "success";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    callbackError ? CALLBACK_ERROR_MESSAGES[callbackError] || CALLBACK_ERROR_MESSAGES.auth_callback_failed : null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!isSupabaseConfigured()) {
      setErrorMessage("Authentication is not configured in this environment.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setErrorMessage(mapSafeAuthError(error));
        return;
      }

      router.push(nextPath);
      router.refresh();
    } catch (err) {
      setErrorMessage(mapSafeAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-6 sm:p-8 space-y-6">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#E6F3F0] border border-[#005C55]/20 text-[#004741] font-ui-mono text-[11px] font-medium uppercase tracking-wider">
          <LockKeyhole className="h-3.5 w-3.5 text-[#005C55]" />
          <span>Protected Tracewise Access</span>
        </div>
        <h1 className="font-editorial text-2xl sm:text-[1.75rem] font-normal tracking-tight text-[#23221F]">
          Sign in to Tracewise
        </h1>
        <p className="text-xs sm:text-sm text-[#57554E] leading-relaxed">
          Access your incident assessments, saved cases, recovery steps, and complaint drafts privately.
        </p>
      </div>

      {resetSuccess && (
        <div
          role="status"
          className="rounded-lg bg-[#E6F3F0] border border-[#005C55]/25 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-[#004741]"
        >
          <CheckCircle2 className="h-4 w-4 flex-shrink-0 mt-0.5 text-[#005C55]" />
          <span>Password updated. Sign in below with your new password.</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg bg-[#FDF2F2] border border-[#BA1A1A]/30 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-[#BA1A1A]"
        >
          <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="text-xs sm:text-sm font-semibold text-[#23221F] block"
          >
            Email address
          </label>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full rounded-md bg-[#FAF8F5] border border-[#DDD8CE] focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 px-3.5 py-2.5 text-sm text-[#23221F] placeholder:text-[#74736A] outline-none transition"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="login-password"
              className="text-xs sm:text-sm font-semibold text-[#23221F]"
            >
              Password
            </label>
            <Link
              href="/auth/forgot-password"
              className="text-xs font-medium text-[#005C55] hover:text-[#004741] hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <input
            id="login-password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            className="w-full rounded-md bg-[#FAF8F5] border border-[#DDD8CE] focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 px-3.5 py-2.5 text-sm text-[#23221F] placeholder:text-[#74736A] outline-none transition"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] disabled:opacity-60 transition-colors cursor-pointer"
        >
          <LogIn className="h-4 w-4" />
          <span>{submitting ? "Signing in..." : "Sign In"}</span>
        </button>
      </form>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-[#DDD8CE]" />
        <span className="px-3 font-ui-mono text-[11px] font-medium text-[#74736A] uppercase tracking-wider">
          or
        </span>
        <div className="flex-grow border-t border-[#DDD8CE]" />
      </div>

      <GoogleOAuthButton
        nextPath={nextPath}
        disabled={submitting}
        onError={setErrorMessage}
      />

      <div className="pt-4 border-t border-[#DDD8CE] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#57554E]">
        <span>Need a Tracewise account?</span>
        <Link
          href={
            nextPath !== "/cases"
              ? `/auth/register?next=${encodeURIComponent(nextPath)}`
              : "/auth/register"
          }
          className="font-semibold text-[#005C55] hover:text-[#004741] hover:underline"
        >
          Create an account
        </Link>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5] py-12 sm:py-16 px-4 sm:px-6 lg:px-8">
      <Suspense
        fallback={
          <div className="max-w-md mx-auto bg-white rounded-xl border border-[#DDD8CE] p-8 text-sm text-[#57554E]">
            Loading sign-in form...
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </main>
  );
}
