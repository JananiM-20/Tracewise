import { env, isSupabaseConfigured } from "@/config/env";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiClientOptions extends RequestInit {
  skipAuth?: boolean;
}

const TOKEN_REFRESH_SKEW_SECONDS = 30;

let inflightRefreshPromise: Promise<string | null> | null = null;

async function refreshBrowserAccessToken(): Promise<string | null> {
  if (typeof window === "undefined" || !isSupabaseConfigured()) {
    return null;
  }

  if (inflightRefreshPromise) {
    return inflightRefreshPromise;
  }

  inflightRefreshPromise = (async () => {
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.refreshSession();
      if (error || !data.session?.access_token) {
        return null;
      }
      return data.session.access_token;
    } catch {
      return null;
    } finally {
      inflightRefreshPromise = null;
    }
  })();

  return inflightRefreshPromise;
}

async function resolveBrowserAccessToken(forceRefresh = false): Promise<string | null> {
  if (typeof window === "undefined" || !isSupabaseConfigured()) {
    return null;
  }

  try {
    if (forceRefresh) {
      return await refreshBrowserAccessToken();
    }

    const supabase = createSupabaseBrowserClient();
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      return await refreshBrowserAccessToken();
    }

    const currentSession = data.session;
    if (!currentSession?.access_token) {
      return await refreshBrowserAccessToken();
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof currentSession.expires_at === "number" &&
      currentSession.expires_at - nowSec <= TOKEN_REFRESH_SKEW_SECONDS
    ) {
      const refreshedToken = await refreshBrowserAccessToken();
      if (refreshedToken) {
        return refreshedToken;
      }
      return currentSession.expires_at > nowSec
        ? currentSession.access_token
        : null;
    }

    return currentSession.access_token;
  } catch {
    return null;
  }
}

async function parseSafeErrorMessage(response: Response): Promise<string> {
  try {
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const data = (await response.json()) as { detail?: unknown; message?: unknown };
      if (typeof data.detail === "string" && data.detail.trim()) {
        return data.detail.trim();
      }
      if (typeof data.message === "string" && data.message.trim()) {
        return data.message.trim();
      }
    }
    const text = (await response.text()).trim();
    return text || `Request failed (${response.status})`;
  } catch {
    return `Request failed (${response.status})`;
  }
}

export interface ApiBlobResult {
  blob: Blob;
  contentType: string | null;
  filename: string | null;
}

function parseContentDispositionFilename(header: string | null): string | null {
  if (!header) return null;
  const utfMatch = /filename\*=UTF-8''([^;\s]+)/i.exec(header);
  if (utfMatch?.[1]) {
    try {
      return decodeURIComponent(utfMatch[1]);
    } catch {
      return utfMatch[1];
    }
  }
  const quotedMatch = /filename="([^"]+)"/i.exec(header) || /filename=([^;\s]+)/i.exec(header);
  return quotedMatch?.[1] ?? null;
}

async function executeAuthenticatedFetch(
  endpoint: string,
  options: ApiClientOptions = {},
  defaultJsonContentType = true
): Promise<Response> {
  const { skipAuth = false, headers: customHeaders, ...fetchOptions } = options;
  const url = `${env.apiUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;

  const headers = new Headers(customHeaders);
  if (
    defaultJsonContentType &&
    !headers.has("Content-Type") &&
    !(fetchOptions.body instanceof FormData)
  ) {
    headers.set("Content-Type", "application/json");
  }

  const hasExplicitAuth = headers.has("Authorization");
  const requiresBrowserAuth =
    !skipAuth &&
    !hasExplicitAuth &&
    typeof window !== "undefined" &&
    isSupabaseConfigured();

  let initialToken: string | null = null;
  if (!skipAuth && !hasExplicitAuth) {
    initialToken = await resolveBrowserAccessToken(false);
    if (initialToken) {
      headers.set("Authorization", `Bearer ${initialToken}`);
    } else if (requiresBrowserAuth) {
      throw new ApiError(401, "Your session expired. Please sign in again.");
    }
  }

  let response = await fetch(url, {
    ...fetchOptions,
    headers,
  });

  // On 401, attempt one transparent session refresh and retry once with a distinct token.
  if (response.status === 401 && !skipAuth && !hasExplicitAuth) {
    const refreshedToken = await resolveBrowserAccessToken(true);
    if (refreshedToken && refreshedToken !== initialToken) {
      headers.set("Authorization", `Bearer ${refreshedToken}`);
      response = await fetch(url, {
        ...fetchOptions,
        headers,
      });
    }
  }

  if (!response.ok) {
    const message = await parseSafeErrorMessage(response);
    throw new ApiError(response.status, message);
  }

  return response;
}

export async function apiClient<T>(
  endpoint: string,
  options: ApiClientOptions = {}
): Promise<T> {
  const response = await executeAuthenticatedFetch(endpoint, options, true);

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export async function apiClientBlob(
  endpoint: string,
  options: ApiClientOptions = {}
): Promise<ApiBlobResult> {
  const response = await executeAuthenticatedFetch(endpoint, options, false);
  const blob = await response.blob();
  return {
    blob,
    contentType: response.headers.get("content-type"),
    filename: parseContentDispositionFilename(
      response.headers.get("content-disposition")
    ),
  };
}
