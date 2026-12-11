"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, UserPlus } from "lucide-react";
import { isSupabaseConfigured } from "@/config/env";
import { sanitizeNextPath } from "@/lib/authRedirect";
import { mapSafeAuthError } from "@/lib/authErrors";
import { GoogleOAuthButton } from "@/components/auth/GoogleOAuthButton";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"), "/cases");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (password.length < 8) {
      setErrorMessage("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }
    if (!isSupabaseConfigured()) {
      setErrorMessage("Authentication is not configured in this environment.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("next", nextPath);

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: callbackUrl.toString(),
          data: fullName.trim() ? { full_name: fullName.trim() } : undefined,
        },
      });

      if (error) {
        setErrorMessage(mapSafeAuthError(error));
        return;
      }

      const activeSession =
        data.session ?? (await supabase.auth.getSession()).data.session;
      if (activeSession) {
        router.replace(nextPath);
        router.refresh();
        return;
      }

      setConfirmationSent(true);
    } catch (err) {
      setErrorMessage(mapSafeAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-6 sm:p-8 space-y-6">
      <div className="space-y-1.5">
        <p className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55]">
          Private Incident Workspace
        </p>
        <h1 className="font-editorial text-2xl sm:text-[1.75rem] font-normal tracking-tight text-[#23221F]">
          Create Tracewise Account
        </h1>
        <p className="text-xs sm:text-sm text-[#57554E] leading-relaxed">
          Save your incident records, recovery checklist progress, and complaint drafts privately under your account.
        </p>
      </div>

      {confirmationSent ? (
        <div className="rounded-lg bg-[#E6F3F0] border border-[#005C55]/25 p-4 space-y-2 text-xs sm:text-sm text-[#004741]">
          <div className="flex items-start gap-2.5 font-semibold">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0 mt-0.5 text-[#005C55]" />
            <span>Check your email to confirm registration</span>
          </div>
          <p className="text-[#57554E] leading-relaxed">
            If confirmation is required by your project settings, open the verification link sent to{" "}
            <strong className="text-[#23221F]">{email.trim()}</strong> to complete sign-in.
          </p>
          <div className="pt-1">
            <Link
              href="/auth/login"
              className="text-xs font-semibold text-[#005C55] hover:text-[#004741] hover:underline"
            >
              Return to Sign In
            </Link>
          </div>
        </div>
      ) : (
        <>
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg bg-[#FDF2F2] border border-[#BA1A1A]/30 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-[#BA1A1A]"
            >
              <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="reg-name"
              className="text-xs sm:text-sm font-semibold text-[#23221F] block"
            >
              Display Name <span className="font-normal text-[#74736A]">(Optional)</span>
            </label>
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your name"
              className="w-full rounded-md bg-[#FAF8F5] border border-[#DDD8CE] focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 px-3.5 py-2.5 text-sm text-[#23221F] placeholder:text-[#74736A] outline-none transition"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-email"
              className="text-xs sm:text-sm font-semibold text-[#23221F] block"
            >
              Email address
            </label>
            <input
              id="reg-email"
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
            <label
              htmlFor="reg-password"
              className="text-xs sm:text-sm font-semibold text-[#23221F] block"
            >
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="w-full rounded-md bg-[#FAF8F5] border border-[#DDD8CE] focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 px-3.5 py-2.5 text-sm text-[#23221F] placeholder:text-[#74736A] outline-none transition"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-confirm"
              className="text-xs sm:text-sm font-semibold text-[#23221F] block"
            >
              Confirm password
            </label>
            <input
              id="reg-confirm"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              className="w-full rounded-md bg-[#FAF8F5] border border-[#DDD8CE] focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 px-3.5 py-2.5 text-sm text-[#23221F] placeholder:text-[#74736A] outline-none transition"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            <span>{submitting ? "Creating account..." : "Create Account"}</span>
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
        </>
      )}

      <div className="pt-4 border-t border-[#DDD8CE] flex items-center justify-between text-xs text-[#57554E]">
        <span>Already have an account?</span>
        <Link href="/auth/login" className="font-semibold text-[#005C55] hover:text-[#004741] hover:underline">
          Sign in
        </Link>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5] py-12 sm:py-16 px-4 sm:px-6 lg:px-8">
      <Suspense
        fallback={
          <div className="max-w-md mx-auto bg-white rounded-xl border border-[#DDD8CE] p-8 text-sm text-[#57554E]">
            Loading registration form...
          </div>
        }
      >
        <RegisterForm />
      </Suspense>
    </main>
  );
}
