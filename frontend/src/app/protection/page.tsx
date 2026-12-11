"use client";

import React, { Suspense, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Shield,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  getBackendSyncServerSnapshot,
  getBackendSyncSnapshot,
  getCasesServerSnapshot,
  getFollowUpsServerSnapshot,
  getProtectionProgressServerSnapshot,
  loadCases,
  loadFollowUps,
  loadProtectionProgress,
  subscribeToBackendSync,
  subscribeToCases,
  subscribeToFollowUps,
  subscribeToProtectionProgress,
} from "@/lib/caseSessionStore";
import { ProtectionPlanView } from "@/components/protection/ProtectionPlanView";

const noopSubscribe = () => () => {};

function ProtectionContent() {
  const searchParams = useSearchParams();
  const { user, loading: authLoading, configured, refreshCases } = useAuth();
  const cases = useSyncExternalStore(
    subscribeToCases,
    loadCases,
    getCasesServerSnapshot
  );
  const followUps = useSyncExternalStore(
    subscribeToFollowUps,
    loadFollowUps,
    getFollowUpsServerSnapshot
  );
  const protectionProgress = useSyncExternalStore(
    subscribeToProtectionProgress,
    loadProtectionProgress,
    getProtectionProgressServerSnapshot
  );
  const backendSync = useSyncExternalStore(
    subscribeToBackendSync,
    getBackendSyncSnapshot,
    getBackendSyncServerSnapshot
  );
  const loaded = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  const urlCaseId = searchParams.get("caseId");
  const [selection, setSelection] = useState<{
    urlCaseId: string | null;
    caseId: string | null;
  }>({
    urlCaseId,
    caseId: urlCaseId,
  });

  const effectiveCaseId =
    selection.urlCaseId === urlCaseId ? selection.caseId : urlCaseId;

  const activeCase = useMemo(() => {
    if (cases.length === 0) return null;
    if (effectiveCaseId) {
      const matched = cases.find((c) => c.id === effectiveCaseId);
      if (matched) return matched;
    }
    return cases[0]; // Default to most recent case
  }, [cases, effectiveCaseId]);

  const handleCaseSwitch = (nextId: string) => {
    setSelection({ urlCaseId, caseId: nextId });
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("caseId", nextId);
      window.history.replaceState(null, "", `${url.pathname}${url.search}`);
    }
  };

  return (
    <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
        {/* Page Introduction + Case Selector */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55]">
              Recovery Guidance
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-normal tracking-tight text-[#23221F]">
              Protection &amp; Recovery
            </h1>
            <p className="text-sm sm:text-base text-[#57554E] max-w-2xl leading-relaxed">
              Prioritised containment, account security, and recovery steps generated from your recorded incident details.
            </p>
          </div>

          {loaded && cases.length > 0 && activeCase && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-shrink-0">
              {cases.length > 1 && (
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="protection-case-select"
                    className="text-xs font-medium text-[#57554E] whitespace-nowrap"
                  >
                    Incident:
                  </label>
                  <select
                    id="protection-case-select"
                    value={activeCase.id}
                    onChange={(e) => handleCaseSwitch(e.target.value)}
                    className="rounded-md bg-white border border-[#DDD8CE] px-3 py-2 text-xs sm:text-sm font-medium text-[#23221F] outline-none focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 max-w-[260px] cursor-pointer"
                  >
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <Link
                href={`/follow-ups?caseId=${encodeURIComponent(activeCase.id)}`}
                className="inline-flex items-center justify-center px-4 py-2 rounded-md border border-[#DDD8CE] bg-white hover:bg-[#F4F1EA] text-[#23221F] text-xs sm:text-sm font-medium transition-colors"
              >
                Follow-ups
              </Link>
            </div>
          )}
        </header>

        {/* Honest Guidance & Sync Mode Notice */}
        <div className="rounded-xl bg-white border border-[#DDD8CE] px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-[#57554E]">
          <div className="flex items-start gap-2.5">
            <Info className="h-4 w-4 text-[#005C55] flex-shrink-0 mt-0.5" />
            {configured ? (
              <p>
                <strong className="font-semibold text-[#23221F]">
                  Structured guidance &amp; account sync:
                </strong>{" "}
                Recommendations are produced by deterministic rules from your case details, and completion progress syncs securely to your Tracewise account.
              </p>
            ) : (
              <p>
                <strong className="font-semibold text-[#23221F]">
                  Structured local guidance:
                </strong>{" "}
                Recommendations are produced by deterministic rules from your session incident data (not AI or backend services). Progress is saved in this browser only.
              </p>
            )}
          </div>
          {configured && user && (
            <button
              type="button"
              disabled={backendSync.status === "loading"}
              onClick={() => void refreshCases()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#DDD8CE] bg-white text-xs font-medium text-[#23221F] hover:bg-[#F4F1EA] flex-shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  backendSync.status === "loading" ? "animate-spin" : ""
                }`}
              />
              <span>Refresh</span>
            </button>
          )}
        </div>

        {configured && authLoading ? (
          <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 text-sm text-[#57554E] flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#005C55]" />
            <span>Checking your session...</span>
          </section>
        ) : configured && !user ? (
          <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 space-y-4 max-w-xl">
            <h2 className="font-editorial text-xl font-normal text-[#23221F]">
              Sign in required for Protection &amp; Recovery
            </h2>
            <p className="text-sm text-[#57554E]">
              Please sign in to view case-specific recovery steps and save your progress securely.
            </p>
            <Link
              href="/auth/login?next=/protection"
              className="inline-flex items-center px-5 py-2.5 rounded-md bg-[#005C55] text-white text-sm font-semibold hover:bg-[#004741]"
            >
              Sign In
            </Link>
          </section>
        ) : configured && backendSync.status === "error" ? (
          <section
            role="alert"
            className="rounded-lg bg-[#FDF2F2] border border-[#BA1A1A]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#BA1A1A]"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>{backendSync.error}</span>
            </div>
            <button
              type="button"
              onClick={() => void refreshCases()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-white border border-[#BA1A1A]/30 text-[#BA1A1A] text-xs font-semibold hover:bg-[#FDF2F2] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
          </section>
        ) : configured && backendSync.status === "loading" && cases.length === 0 ? (
          <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 text-sm text-[#57554E] flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#005C55]" />
            <span>Loading your protection plan...</span>
          </section>
        ) : loaded && !activeCase ? (
          <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 sm:p-12 text-center space-y-5">
            <div className="h-12 w-12 rounded-xl bg-[#E6F3F0] border border-[#005C55]/20 flex items-center justify-center text-[#005C55] mx-auto">
              <Shield className="h-6 w-6" />
            </div>

            <div className="space-y-2 max-w-md mx-auto">
              <h2 className="font-editorial text-xl sm:text-2xl font-normal text-[#23221F]">
                No incident recorded yet
              </h2>
              <p className="text-sm text-[#57554E] leading-relaxed">
                Protection &amp; Recovery automatically uses the details you provide in Discovery &amp; Intelligence so you never have to repeat your story. Start an incident first to see tailored containment and recovery steps here.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                href="/incident-analysis"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-md bg-[#005C55] hover:bg-[#004741] text-white font-semibold text-sm shadow-sm transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>Start New Incident</span>
              </Link>
              <Link
                href="/cases"
                className="inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-md border border-[#DDD8CE] bg-white hover:bg-[#F4F1EA] text-[#23221F] font-medium text-sm transition-colors"
              >
                <span>My Cases &amp; Reports</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </section>
        ) : loaded && activeCase ? (
          <ProtectionPlanView
            caseItem={activeCase}
            followUps={followUps}
            protectionProgress={protectionProgress}
          />
        ) : null}
      </div>
    </main>
  );
}

export default function ProtectionPage() {
  return (
    <Suspense
      fallback={
        <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
          <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
            <div className="bg-white rounded-xl border border-[#DDD8CE] p-8 text-sm text-[#57554E]">
              Loading Protection &amp; Recovery...
            </div>
          </div>
        </main>
      }
    >
      <ProtectionContent />
    </Suspense>
  );
}
