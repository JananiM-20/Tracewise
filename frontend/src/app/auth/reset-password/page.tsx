"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, KeyRound } from "lucide-react";
import { isSupabaseConfigured } from "@/config/env";
import { mapSafeAuthError } from "@/lib/authErrors";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useAuth } from "@/components/auth/AuthProvider";

export default function ResetPasswordPage() {
  const router = useRouter();
  const { user, loading } = useAuth();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (password.length < 8) {
      setErrorMessage("New password must be at least 8 characters long.");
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
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setErrorMessage(mapSafeAuthError(error));
        return;
      }

      router.push("/cases");
      router.refresh();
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
            Account Security
          </p>
          <h1 className="font-editorial text-2xl sm:text-[1.75rem] font-normal tracking-tight text-[#23221F]">
            Set a new password
          </h1>
          <p className="text-xs sm:text-sm text-[#57554E] leading-relaxed">
            Choose a strong password for your Tracewise account.
          </p>
        </div>

        {!loading && !user ? (
          <div className="rounded-lg bg-[#F4F1EA] border border-[#DDD8CE] p-4 space-y-3 text-xs sm:text-sm text-[#23221F]">
            <p className="leading-relaxed">
              No active recovery session was detected. Open the password-recovery link from your email or request a new reset link.
            </p>
            <Link
              href="/auth/forgot-password"
              className="inline-block font-semibold text-[#005C55] hover:text-[#004741] hover:underline"
            >
              Request Password Reset Link
            </Link>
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
                htmlFor="reset-password"
                className="text-xs sm:text-sm font-semibold text-[#23221F] block"
              >
                New password
              </label>
              <input
                id="reset-password"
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
                htmlFor="reset-confirm"
                className="text-xs sm:text-sm font-semibold text-[#23221F] block"
              >
                Confirm new password
              </label>
              <input
                id="reset-confirm"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-md bg-[#FAF8F5] border border-[#DDD8CE] focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 px-3.5 py-2.5 text-sm text-[#23221F] placeholder:text-[#74736A] outline-none transition"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <KeyRound className="h-4 w-4" />
              <span>{submitting ? "Updating password..." : "Update Password"}</span>
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
