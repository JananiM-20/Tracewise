"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/config/env";
import { isProtectedRoute } from "@/lib/authRedirect";
import {
  getBackendSyncSnapshot,
  setBackendCasesError,
  setBackendCasesLoading,
  setBackendCasesSuccess,
  setBackendRecoveryDataSuccess,
  setBackendSessionUser,
} from "@/lib/caseSessionStore";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { ApiError } from "@/services/apiClient";
import { caseService } from "@/services/caseService";
import { recoveryService } from "@/services/recoveryService";

export interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  configured: boolean;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<Session | null>;
  refreshCases: () => Promise<void>;
}

const DEFAULT_AUTH_CONTEXT: AuthContextValue = {
  user: null,
  session: null,
  loading: false,
  configured: false,
  signOut: async () => {},
  refreshSession: async () => null,
  refreshCases: async () => {},
};

const AuthContext = createContext<AuthContextValue>(DEFAULT_AUTH_CONTEXT);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const configured = isSupabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(configured);
  const syncRequestCounter = useRef(0);
  const syncInFlightUserIdRef = useRef<string | null>(null);
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const syncUserCases = useCallback(async (userId: string | null, force = false) => {
    setBackendSessionUser(userId);
    if (!userId) {
      syncInFlightUserIdRef.current = null;
      syncRequestCounter.current += 1;
      return;
    }

    const currentSnap = getBackendSyncSnapshot();
    if (
      !force &&
      ((currentSnap.userId === userId && currentSnap.status === "ready") ||
        syncInFlightUserIdRef.current === userId)
    ) {
      return;
    }

    syncInFlightUserIdRef.current = userId;
    const reqId = ++syncRequestCounter.current;
    setBackendCasesLoading(userId);
    try {
      const [remoteCases, protectionProgress, savedSupport, followUps] =
        await Promise.all([
          caseService.listCases(),
          recoveryService.listAllProtectionProgress(),
          recoveryService.listAllSavedSupport(),
          recoveryService.listFollowUps(),
        ]);
      if (syncRequestCounter.current !== reqId) return;
      setBackendCasesSuccess(userId, remoteCases);
      setBackendRecoveryDataSuccess(userId, {
        protectionProgress,
        savedSupport,
        followUps,
      });
    } catch (err) {
      if (syncRequestCounter.current !== reqId) return;
      const errStatus = err instanceof ApiError ? err.status : null;
      const errMsg =
        err instanceof Error && err.message
          ? err.message
          : "Unable to load your saved cases from the backend.";
      setBackendCasesError(userId, errMsg, errStatus);
    } finally {
      if (syncRequestCounter.current === reqId) {
        syncInFlightUserIdRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    if (!configured) return;

    let active = true;
    let hydrated = false;
    const supabase = createSupabaseBrowserClient();

    const hydrate = async () => {
      try {
        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (!active) return;
        const verifiedUser = !userError ? userData.user ?? null : null;
        if (!verifiedUser) {
          setSession(null);
          setUser(null);
          setBackendSessionUser(null);
          return;
        }
        const { data: sessionData } = await supabase.auth.getSession();
        if (!active) return;
        setSession(sessionData.session ?? null);
        setUser(verifiedUser);
        void syncUserCases(verifiedUser.id);
      } catch {
        if (!active) return;
        setSession(null);
        setUser(null);
        setBackendSessionUser(null);
      } finally {
        hydrated = true;
        if (active) setLoading(false);
      }
    };

    void hydrate();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === "INITIAL_SESSION" && !hydrated) {
        return;
      }

      const nextUser = nextSession?.user ?? null;
      setSession(nextSession);
      setUser(nextUser);
      setLoading(false);

      if (nextUser) {
        const currentSnap = getBackendSyncSnapshot();
        const shouldForce =
          event === "SIGNED_IN" && currentSnap.userId !== nextUser.id;
        void syncUserCases(nextUser.id, shouldForce);
      } else {
        setBackendSessionUser(null);
      }

      const currentPath = pathnameRef.current;
      if (event === "SIGNED_OUT" && isProtectedRoute(currentPath)) {
        router.replace(`/auth/login?next=${encodeURIComponent(currentPath)}`);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [configured, router, syncUserCases]);

  useEffect(() => {
    if (configured && !loading && !user && isProtectedRoute(pathname)) {
      router.replace(`/auth/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [configured, loading, user, pathname, router]);

  const signOut = useCallback(async () => {
    if (!configured) return;
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    } finally {
      setSession(null);
      setUser(null);
      setBackendSessionUser(null);
    }
  }, [configured]);

  const refreshSession = useCallback(async (): Promise<Session | null> => {
    if (!configured) return null;
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.refreshSession();
      if (error || !data.session) {
        setSession(null);
        setUser(null);
        setBackendSessionUser(null);
        return null;
      }
      const nextUser = data.user ?? data.session.user ?? null;
      setSession(data.session);
      setUser(nextUser);
      return data.session;
    } catch {
      return null;
    }
  }, [configured]);

  const refreshCases = useCallback(async () => {
    if (!configured || !user) return;
    await syncUserCases(user.id, true);
  }, [configured, user, syncUserCases]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      loading,
      configured,
      signOut,
      refreshSession,
      refreshCases,
    }),
    [user, session, loading, configured, signOut, refreshSession, refreshCases]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
