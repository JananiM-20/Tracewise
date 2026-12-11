/**
 * Maps Supabase Auth errors into safe, user-facing guidance without exposing
 * internal tokens, stack details, or backend configuration.
 */
export function mapSafeAuthError(
  err: unknown,
  fallback = "Unable to complete authentication. Please try again."
): string {
  const message =
    err && typeof err === "object" && "message" in err && typeof err.message === "string"
      ? err.message.trim()
      : typeof err === "string"
      ? err.trim()
      : "";

  const lower = message.toLowerCase();
  if (!lower) return fallback;

  if (lower.includes("invalid login credentials")) {
    return "Incorrect email or password. Please check your details and try again.";
  }
  if (lower.includes("email not confirmed")) {
    return "Please confirm your email address using the link sent to your inbox before signing in.";
  }
  if (lower.includes("user already registered") || lower.includes("already exists")) {
    return "An account with this email may already exist. Try signing in or using Forgot Password.";
  }
  if (lower.includes("password should be at least") || lower.includes("weak password")) {
    return "Password must meet minimum length and strength requirements (at least 8 characters).";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Too many attempts. Please wait a moment before trying again.";
  }
  if (lower.includes("expired") || lower.includes("otp_expired") || lower.includes("invalid token")) {
    return "This verification or recovery link has expired or is no longer valid. Please request a new link.";
  }
  if (lower.includes("provider is not enabled") || lower.includes("unsupported provider")) {
    return "Google sign-in is not currently enabled in authentication settings. You can sign in with email and password.";
  }
  if (lower.includes("access_denied") || lower.includes("cancelled")) {
    return "Google sign-in was cancelled before completion.";
  }
  if (lower.includes("configuration is incomplete")) {
    return "Authentication service is not configured in this environment.";
  }
  return fallback;
}
