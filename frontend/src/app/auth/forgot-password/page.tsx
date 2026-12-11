"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Mail } from "lucide-react";
import { isSupabaseConfigured } from "@/config/env";
import { mapSafeAuthError } from "@/lib/authErrors";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("next", "/auth/reset-password");

      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: callbackUrl.toString(),
        }
      );

      if (error) {
        setErrorMessage(mapSafeAuthError(error));
        return;
      }

      setSubmitted(true);
    } catch (err) {
      setErrorMessage(mapSafeAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5] py-12 sm:py-16 px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-md mx-auto bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <p className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55]">
            Account Recovery
          </p>
          <h1 className="font-editorial text-2xl sm:text-[1.75rem] font-normal tracking-tight text-[#23221F]">
            Reset your password
          </h1>
          <p className="text-xs sm:text-sm text-[#57554E] leading-relaxed">
            Enter the email associated with your Tracewise account to receive a password-reset link.
          </p>
        </div>

        {submitted ? (
          <div className="rounded-lg bg-[#E6F3F0] border border-[#005C55]/25 p-4 space-y-2 text-xs sm:text-sm text-[#004741]">
            <div className="flex items-start gap-2.5 font-semibold">
              <CheckCircle2 className="h-4 w-4 flex-shrink-0 mt-0.5 text-[#005C55]" />
              <span>Recovery instructions sent</span>
            </div>
            <p className="text-[#57554E] leading-relaxed">
              If an account matches{" "}
              <strong className="text-[#23221F]">{email.trim()}</strong>, a password-recovery email has been sent. Open that link to set a new password.
            </p>
          </div>
        ) : (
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
                htmlFor="forgot-email"
                className="text-xs sm:text-sm font-semibold text-[#23221F] block"
              >
                Email address
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-md bg-[#FAF8F5] border border-[#DDD8CE] focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 px-3.5 py-2.5 text-sm text-[#23221F] placeholder:text-[#74736A] outline-none transition"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Mail className="h-4 w-4" />
              <span>{submitting ? "Sending link..." : "Send Reset Link"}</span>
            </button>
          </form>
        )}

        <div className="pt-4 border-t border-[#DDD8CE] flex items-center justify-between text-xs text-[#57554E]">
          <Link href="/auth/login" className="font-semibold text-[#005C55] hover:text-[#004741] hover:underline">
            Back to Sign In
          </Link>
        </div>
      </div>
    </main>
  );
}
