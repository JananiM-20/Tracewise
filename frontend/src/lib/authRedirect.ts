/**
 * Validates internal redirect paths so auth flows cannot be abused as open redirects.
 */
export function sanitizeNextPath(
  nextPath: string | null | undefined,
  fallback = "/cases"
): string {
  if (!nextPath) return fallback;
  const trimmed = nextPath.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (trimmed.includes("\r") || trimmed.includes("\n")) return fallback;
  return trimmed;
}

const PROTECTED_PREFIXES = [
  "/incident-analysis",
  "/cases",
  "/protection",
  "/support-marketplace",
  "/follow-ups",
];

const AUTH_PREFIXES = ["/auth/login", "/auth/register", "/auth/forgot-password"];

export function isProtectedRoute(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function isGuestOnlyAuthRoute(pathname: string): boolean {
  return AUTH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}
