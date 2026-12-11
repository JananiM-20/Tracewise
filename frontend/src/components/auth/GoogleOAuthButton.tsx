"use client";

import React, { useState } from "react";
import { isSupabaseConfigured } from "@/config/env";
import { mapSafeAuthError } from "@/lib/authErrors";
import { sanitizeNextPath } from "@/lib/authRedirect";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface GoogleOAuthButtonProps {
  nextPath?: string;
  disabled?: boolean;
  onError: (message: string | null) => void;
}

export const GoogleOAuthButton: React.FC<GoogleOAuthButtonProps> = ({
  nextPath = "/cases",
  disabled = false,
  onError,
}) => {
  const [redirecting, setRedirecting] = useState(false);

  const handleGoogleSignIn = async () => {
    onError(null);

    if (!isSupabaseConfigured()) {
      onError("Authentication is not configured in this environment.");
      return;
    }

    setRedirecting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const safeNext = sanitizeNextPath(nextPath, "/cases");
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("next", safeNext);

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl.toString(),
        },
      });

      if (error) {
        onError(mapSafeAuthError(error));
        setRedirecting(false);
      }
    } catch (err) {
      onError(mapSafeAuthError(err));
      setRedirecting(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleGoogleSignIn}
      disabled={disabled || redirecting}
      className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg text-sm font-semibold text-[#23221F] bg-white hover:bg-[#F4F1EA] border border-[#DDD8CE] disabled:opacity-60 transition-colors cursor-pointer"
    >
      <svg
        viewBox="0 0 24 24"
        className="h-4 w-4 flex-shrink-0"
        aria-hidden="true"
      >
        <path
          d="M21.8 12.23c0-.72-.06-1.41-.19-2.08H12v3.94h5.49a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.05-4.4 3.05-7.5Z"
          fill="#4285F4"
        />
        <path
          d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.98-3.46.98-2.66 0-4.91-1.8-5.72-4.21H2.87v2.64A10 10 0 0 0 12 22Z"
          fill="#34A853"
        />
        <path
          d="M6.28 13.74A6.01 6.01 0 0 1 5.96 12c0-.6.11-1.19.32-1.74V7.62H2.87A10 10 0 0 0 2 12c0 1.61.39 3.14 1.07 4.38l3.21-2.64Z"
          fill="#FBBC05"
        />
        <path
          d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.75 2 12 2a10 10 0 0 0-9.13 5.62l3.41 2.64C7.09 7.85 9.34 6.05 12 6.05Z"
          fill="#EA4335"
        />
      </svg>
      <span>{redirecting ? "Redirecting to Google..." : "Continue with Google"}</span>
    </button>
  );
};
