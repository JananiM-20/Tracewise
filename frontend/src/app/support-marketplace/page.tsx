"use client";

import React, { Suspense, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  FileText,
  Info,
  LifeBuoy,
  Loader2,
  Plus,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  getBackendSyncServerSnapshot,
  getBackendSyncSnapshot,
  getCasesServerSnapshot,
  getComplaintDraftsServerSnapshot,
  getFollowUpsServerSnapshot,
  getProtectionProgressServerSnapshot,
  getSavedSupportServerSnapshot,
  loadCases,
  loadComplaintDrafts,
  loadFollowUps,
  loadProtectionProgress,
  loadSavedSupport,
  subscribeToBackendSync,
  subscribeToCases,
  subscribeToComplaintDrafts,
  subscribeToFollowUps,
  subscribeToProtectionProgress,
  subscribeToSavedSupport,
  upsertComplaintDraft,
} from "@/lib/caseSessionStore";
import { reconcileDraftRecord } from "@/lib/complaintDraftEngine";
import { SupportMarketplaceView } from "@/components/support/SupportMarketplaceView";
import { ComplaintPreparationView } from "@/components/support/ComplaintPreparationView";

const noopSubscribe = () => () => {};

function SupportMarketplaceContent() {
  const searchParams = useSearchParams();
  const { user, loading: authLoading, configured, refreshCases } = useAuth();

  const cases = useSyncExternalStore(
    subscribeToCases,
    loadCases,
    getCasesServerSnapshot
  );
  const savedSupport = useSyncExternalStore(
    subscribeToSavedSupport,
    loadSavedSupport,
    getSavedSupportServerSnapshot
  );
  const followUps = useSyncExternalStore(
    subscribeToFollowUps,
    loadFollowUps,
    getFollowUpsServerSnapshot
  );
  const complaintDrafts = useSyncExternalStore(
    subscribeToComplaintDrafts,
    loadComplaintDrafts,
    getComplaintDraftsServerSnapshot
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
  const urlTab: "support" | "complaint" =
    searchParams.get("tab") === "complaint" ? "complaint" : "support";
  const urlKey = `${urlCaseId ?? ""}::${urlTab}`;

  const [selection, setSelection] = useState<{
    urlKey: string;
    caseId: string | null;
    tab: "support" | "complaint";
  }>({
    urlKey,
    caseId: urlCaseId,
    tab: urlTab,
  });

  const effectiveSelection =
    selection.urlKey === urlKey
      ? selection
      : { urlKey, caseId: urlCaseId, tab: urlTab };

  const activeTab = effectiveSelection.tab;

  const activeCase = useMemo(() => {
    if (cases.length === 0) return null;
    if (effectiveSelection.caseId) {
      const matched = cases.find((c) => c.id === effectiveSelection.caseId);
      if (matched) return matched;
    }
    return cases[0]; // Default to latest case
  }, [cases, effectiveSelection.caseId]);

  const activeDraft = activeCase ? complaintDrafts[activeCase.id] : undefined;

  const syncBrowserUrl = (nextCaseId: string | null, nextTab: "support" | "complaint") => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (nextCaseId) params.set("caseId", nextCaseId);
    if (nextTab === "complaint") params.set("tab", "complaint");
    const qs = params.toString();
    const nextUrl = qs ? `/support-marketplace?${qs}` : "/support-marketplace";
    window.history.replaceState(null, "", nextUrl);
  };

  const handleCaseSwitch = (nextId: string) => {
    if (!configured && activeTab === "complaint") {
      const nextCase = cases.find((c) => c.id === nextId);
      if (nextCase) {
        const existingDraft = complaintDrafts[nextCase.id];
        const prepared = reconcileDraftRecord(nextCase, existingDraft);
        if (!existingDraft || prepared !== existingDraft) {
          upsertComplaintDraft(prepared);
        }
      }
    }
    setSelection({ urlKey, caseId: nextId, tab: activeTab });
    syncBrowserUrl(nextId, activeTab);
  };

  const handleTabSwitch = (nextTab: "support" | "complaint") => {
    const nextCaseId = activeCase?.id ?? effectiveSelection.caseId;
    if (!configured && nextTab === "complaint" && activeCase) {
      const prepared = reconcileDraftRecord(activeCase, activeDraft);
      if (!activeDraft || prepared !== activeDraft) {
        upsertComplaintDraft(prepared);
      }
    }
    setSelection({ urlKey, caseId: nextCaseId, tab: nextTab });
    syncBrowserUrl(nextCaseId, nextTab);
  };

  return (
    <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5] print:bg-white">
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
        {/* Page Introduction + Case Switcher */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 print:hidden">
          <div className="space-y-1.5">
            <p className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55]">
              Support &amp; Official Filing
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-normal tracking-tight text-[#23221F]">
              Support Marketplace
            </h1>
            <p className="text-sm sm:text-base text-[#57554E] max-w-2xl leading-relaxed">
              Find focused official portals, explore support categories, and prepare a structured complaint draft for independent filing.
            </p>
          </div>

          {loaded && cases.length > 0 && activeCase && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-shrink-0">
              {cases.length > 1 && (
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="support-case-select"
                    className="text-xs font-medium text-[#57554E] whitespace-nowrap"
                  >
                    Incident:
                  </label>
                  <select
                    id="support-case-select"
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
              {configured && user && (
                <button
                  type="button"
                  disabled={backendSync.status === "loading"}
                  onClick={() => void refreshCases()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#DDD8CE] bg-white text-xs font-medium text-[#23221F] hover:bg-[#F4F1EA] cursor-pointer disabled:opacity-60"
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
          )}
        </header>

        {/* Honest Transparency Banner */}
        <div className="rounded-xl bg-white border border-[#DDD8CE] px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-[#57554E] print:hidden">
          <Info className="h-4 w-4 text-[#005C55] flex-shrink-0 mt-0.5" />
          {configured ? (
            <p className="leading-relaxed">
              <strong className="font-semibold text-[#23221F]">
                Account-synced support &amp; drafting:
              </strong>{" "}
              Your saved support contacts, follow-ups, and complaint drafts save to your Tracewise account. Official submissions still must be completed independently on government portals — Tracewise never files automatically or shares data externally.
            </p>
          ) : (
            <p className="leading-relaxed">
              <strong className="font-semibold text-[#23221F]">
                Informational support &amp; local drafting:
              </strong>{" "}
              No independent professional directory, real referral transmission, automated complaint filing, or backend persistence exists yet. Drafts are saved locally in this browser and must be submitted independently on official portals.
            </p>
          )}
        </div>

        {configured && backendSync.status === "error" && (
          <div
            role="alert"
            className="rounded-lg bg-[#FDF2F2] border border-[#BA1A1A]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#BA1A1A] print:hidden"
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
          </div>
        )}

        {configured && authLoading ? (
          <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 text-sm text-[#57554E] flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#005C55]" />
            <span>Checking your session...</span>
          </section>
        ) : configured && !user ? (
          <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 space-y-4 max-w-xl">
            <h2 className="font-editorial text-xl font-normal text-[#23221F]">
              Sign in required for Support &amp; Complaint Preparation
            </h2>
            <p className="text-sm text-[#57554E]">
              Please sign in to save support contacts, track follow-ups, and persist your formal complaint drafts securely.
            </p>
            <Link
              href="/auth/login?next=/support-marketplace"
              className="inline-flex items-center px-5 py-2.5 rounded-md bg-[#005C55] text-white text-sm font-semibold hover:bg-[#004741]"
            >
              Sign In
            </Link>
          </section>
        ) : configured && backendSync.status === "loading" && cases.length === 0 ? (
          <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 text-sm text-[#57554E] flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#005C55]" />
            <span>Loading your support workspace...</span>
          </section>
        ) : (
          <>

        {/* Major Capability Workspace Tabs (when an active case exists) */}
        {loaded && activeCase && (
          <nav
            aria-label="Support Marketplace capabilities"
            className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-2 flex flex-col sm:flex-row gap-2 print:hidden"
          >
            <button
              type="button"
              onClick={() => handleTabSwitch("support")}
              className={`flex-1 px-4 py-3 rounded-lg text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                activeTab === "support"
                  ? "bg-[#E6F3F0] border border-[#005C55]/25 text-[#23221F]"
                  : "text-[#57554E] hover:bg-[#F4F1EA] hover:text-[#23221F] border border-transparent"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <LifeBuoy
                  className={`h-4 w-4 ${
                    activeTab === "support" ? "text-[#005C55]" : "text-[#74736A]"
                  }`}
                />
                <div>
                  <span className="text-sm font-semibold block">
                    Recommended Support &amp; Tracking
                  </span>
                  <span className="text-xs text-[#57554E] block">
                    Public portals, support categories &amp; saved contacts
                  </span>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleTabSwitch("complaint")}
              className={`flex-1 px-4 py-3 rounded-lg text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                activeTab === "complaint"
                  ? "bg-[#E6F3F0] border border-[#005C55]/25 text-[#23221F]"
                  : "text-[#57554E] hover:bg-[#F4F1EA] hover:text-[#23221F] border border-transparent"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <FileText
                  className={`h-4 w-4 ${
                    activeTab === "complaint"
                      ? "text-[#005C55]"
                      : "text-[#74736A]"
                  }`}
                />
                <div>
                  <span className="text-sm font-semibold block">
                    Complaint Preparation &amp; Filing
                  </span>
                  <span className="text-xs text-[#57554E] block">
                    Generate, review, edit &amp; export PDF complaint draft
                  </span>
                </div>
              </div>

              <span className="font-ui-mono text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-white text-[#004741] border border-[#005C55]/20 flex-shrink-0">
                {activeDraft ? activeDraft.status : "Ready to Draft"}
              </span>
            </button>
          </nav>
        )}

        {/* Empty State Notice when no cases exist */}
        {loaded && !activeCase && (
          <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 sm:p-10 text-center space-y-5">
            <div className="h-12 w-12 rounded-xl bg-[#E6F3F0] border border-[#005C55]/20 flex items-center justify-center text-[#005C55] mx-auto">
              <LifeBuoy className="h-6 w-6" />
            </div>

            <div className="space-y-2 max-w-md mx-auto">
              <h2 className="font-editorial text-xl sm:text-2xl font-normal text-[#23221F]">
                No incident recorded yet
              </h2>
              <p className="text-sm text-[#57554E] leading-relaxed">
                Start an incident in Discovery &amp; Intelligence to receive case-specific support recommendations and prepare a structured complaint draft, or browse the public support categories below.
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
        )}

        {/* Active Workspace Content */}
        {loaded &&
          (activeTab === "complaint" && activeCase ? (
            <ComplaintPreparationView
              key={activeCase.id}
              caseItem={activeCase}
              savedDraft={activeDraft}
              protectionProgress={protectionProgress}
              savedSupport={savedSupport}
              followUps={followUps}
              onSwitchToSupport={() => handleTabSwitch("support")}
            />
          ) : (
            <SupportMarketplaceView
              caseItem={activeCase}
              savedSupport={savedSupport}
              followUps={followUps}
              onOpenComplaintPreparation={
                activeCase ? () => handleTabSwitch("complaint") : undefined
              }
            />
          ))}
          </>
        )}
      </div>
    </main>
  );
}

export default function SupportMarketplacePage() {
  return (
    <Suspense
      fallback={
        <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
          <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
            <div className="bg-white rounded-xl border border-[#DDD8CE] p-8 text-sm text-[#57554E]">
              Loading Support Marketplace...
            </div>
          </div>
        </main>
      }
    >
      <SupportMarketplaceContent />
    </Suspense>
  );
}
