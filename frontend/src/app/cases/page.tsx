"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  FolderOpen,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  AssessmentReviewData,
  CaseStatus,
  countCompletedProtectionActions,
  CyberXCase,
  getBackendSyncServerSnapshot,
  getBackendSyncSnapshot,
  getCasesServerSnapshot,
  loadCases,
  loadFollowUps,
  loadProtectionProgress,
  subscribeToBackendSync,
  subscribeToCases,
  updateStoredCase,
  upsertBackendCase,
} from "@/lib/caseSessionStore";
import { useAuth } from "@/components/auth/AuthProvider";
import { getCategoryMeta } from "@/lib/discoveryEngine";
import { buildProtectionPlan } from "@/lib/protectionEngine";
import { ApiError } from "@/services/apiClient";
import {
  buildAssessmentUpsertPayload,
  buildUpdateCasePayload,
  caseService,
} from "@/services/caseService";
import { IntakeFormData } from "@/types/intake";
import { CaseDetailView } from "@/components/cases/CaseDetailView";

const noopSubscribe = () => () => {};

type DetailFetchState = {
  requestKey: string;
  status: "loading" | "ready" | "error" | "not_found";
  caseItem?: CyberXCase;
  error?: string;
  errorStatus?: number | null;
};

function MyCasesContent() {
  const searchParams = useSearchParams();
  const { user, loading: authLoading, configured, refreshCases } = useAuth();
  const cases = useSyncExternalStore(
    subscribeToCases,
    loadCases,
    getCasesServerSnapshot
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
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | CaseStatus>("All");
  const [detailReloadNonce, setDetailReloadNonce] = useState(0);
  const [detailState, setDetailState] = useState<DetailFetchState | null>(null);
  const [updatingCase, setUpdatingCase] = useState(false);
  const [caseUpdateErrorState, setCaseUpdateErrorState] = useState<{
    message: string;
    retry: () => Promise<void>;
  } | null>(null);

  const effectiveSelectedId =
    selection.urlCaseId === urlCaseId ? selection.caseId : urlCaseId;

  const userId = user?.id ?? null;
  const detailRequestKey =
    configured && !authLoading && userId && effectiveSelectedId
      ? `${userId}::${effectiveSelectedId}::${detailReloadNonce}`
      : "";

  useEffect(() => {
    if (!detailRequestKey || !userId || !effectiveSelectedId) return;
    let active = true;

    const loadDetail = async () => {
      setDetailState({ requestKey: detailRequestKey, status: "loading" });
      try {
        const detail = await caseService.getCaseDetail(effectiveSelectedId);
        if (!active) return;
        upsertBackendCase(userId, detail);
        setDetailState({
          requestKey: detailRequestKey,
          status: "ready",
          caseItem: detail,
        });
      } catch (err) {
        if (!active) return;
        const errStatus = err instanceof ApiError ? err.status : null;
        if (errStatus === 404) {
          setDetailState({
            requestKey: detailRequestKey,
            status: "not_found",
            errorStatus: 404,
            error: "This case could not be found or is not accessible under your account.",
          });
          return;
        }
        setDetailState({
          requestKey: detailRequestKey,
          status: "error",
          errorStatus: errStatus,
          error:
            errStatus === 401
              ? "Your session expired. Sign in again to view this case."
              : err instanceof Error && err.message
              ? err.message
              : "Unable to load case details.",
        });
      }
    };

    void loadDetail();
    return () => {
      active = false;
    };
  }, [detailRequestKey, userId, effectiveSelectedId]);

  const currentDetailState =
    detailRequestKey && detailState?.requestKey === detailRequestKey
      ? detailState
      : null;

  const selectedCase = useMemo(() => {
    if (!effectiveSelectedId) return null;
    if (configured) {
      if (currentDetailState?.status === "ready" && currentDetailState.caseItem) {
        return currentDetailState.caseItem;
      }
      return null;
    }
    return cases.find((c) => c.id === effectiveSelectedId) || null;
  }, [effectiveSelectedId, configured, currentDetailState, cases]);

  const handleOpenCase = (caseId: string) => {
    setCaseUpdateErrorState(null);
    setSelection({ urlCaseId, caseId });
    if (typeof window !== "undefined") {
      window.history.pushState(
        null,
        "",
        `/cases?caseId=${encodeURIComponent(caseId)}`
      );
    }
  };

  const handleBackToAll = () => {
    setCaseUpdateErrorState(null);
    setSelection({ urlCaseId, caseId: null });
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", "/cases");
    }
  };

  const counts = useMemo(() => {
    const total = cases.length;
    const resolved = cases.filter((c) => c.status === "Resolved").length;
    const active = cases.filter((c) => c.status !== "Resolved").length;
    return { total, active, resolved };
  }, [cases]);

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cases.filter((c) => {
      if (statusFilter !== "All" && c.status !== statusFilter) return false;
      if (!q) return true;
      const catTitle = getCategoryMeta(c.data.category)?.title.toLowerCase() || "";
      return (
        c.title.toLowerCase().includes(q) ||
        c.data.description.toLowerCase().includes(q) ||
        catTitle.includes(q)
      );
    });
  }, [cases, searchQuery, statusFilter]);

  const persistCaseDataUpdate = useCallback(
    async (caseId: string, fields: Partial<IntakeFormData>) => {
      const target =
        (selectedCase && selectedCase.id === caseId ? selectedCase : undefined) ||
        cases.find((c) => c.id === caseId);
      if (!target) return;

      const nextData = { ...target.data, ...fields };

      if (!configured || !user) {
        updateStoredCase(caseId, { data: nextData });
        return;
      }

      const execute = async () => {
        setUpdatingCase(true);
        setCaseUpdateErrorState(null);
        try {
          const isNarrativeOrEvidenceOnly = Object.keys(fields).every(
            (k) => k === "description" || k === "evidenceFiles"
          );
          const updated = await caseService.updateCase(
            caseId,
            buildUpdateCasePayload({
              data: nextData,
              ...(isNarrativeOrEvidenceOnly && target.title.trim()
                ? { title: target.title }
                : {}),
            })
          );
          const planIds = buildProtectionPlan(nextData, {
            storageMode: "account",
          }).recommendations.map((r) => r.id);
          const protectionCompletedCount = countCompletedProtectionActions(
            caseId,
            planIds,
            loadProtectionProgress(),
            loadFollowUps()
          );
          await caseService.upsertAssessment(
            caseId,
            buildAssessmentUpsertPayload(nextData, target.assessmentReview, {
              protectionCompletedCount,
              protectionTotalCount: planIds.length,
              storageMode: "account",
              caseTitle: updated.title,
            })
          );
          const merged: CyberXCase = {
            ...updated,
            conversationTranscript: target.conversationTranscript,
            assessmentReview: target.assessmentReview,
          };
          upsertBackendCase(user.id, merged);
          setDetailState((prev) =>
            prev && prev.caseItem?.id === caseId
              ? { ...prev, caseItem: merged }
              : prev
          );
        } catch (err) {
          const errMsg =
            err instanceof ApiError && err.status === 401
              ? "Your session expired. Sign in again to save incident edits."
              : err instanceof Error && err.message
              ? err.message
              : "Could not save incident details.";
          setCaseUpdateErrorState({ message: errMsg, retry: execute });
        } finally {
          setUpdatingCase(false);
        }
      };

      await execute();
    },
    [selectedCase, cases, configured, user]
  );

  const persistCaseStatusUpdate = useCallback(
    async (caseId: string, status: CaseStatus) => {
      const target =
        (selectedCase && selectedCase.id === caseId ? selectedCase : undefined) ||
        cases.find((c) => c.id === caseId);
      if (!target) return;

      if (!configured || !user) {
        updateStoredCase(caseId, { status });
        return;
      }

      const execute = async () => {
        setUpdatingCase(true);
        setCaseUpdateErrorState(null);
        try {
          const updated = await caseService.updateCase(
            caseId,
            buildUpdateCasePayload({ status })
          );
          const merged: CyberXCase = {
            ...updated,
            conversationTranscript: target.conversationTranscript,
            assessmentReview: target.assessmentReview,
          };
          upsertBackendCase(user.id, merged);
          setDetailState((prev) =>
            prev && prev.caseItem?.id === caseId
              ? { ...prev, caseItem: merged }
              : prev
          );
        } catch (err) {
          const errMsg =
            err instanceof ApiError && err.status === 401
              ? "Your session expired. Sign in again to update case status."
              : err instanceof Error && err.message
              ? err.message
              : "Could not update case status.";
          setCaseUpdateErrorState({ message: errMsg, retry: execute });
        } finally {
          setUpdatingCase(false);
        }
      };

      await execute();
    },
    [selectedCase, cases, configured, user]
  );

  const handleUpdateCaseData = (
    caseId: string,
    fields: Partial<IntakeFormData>
  ) => {
    void persistCaseDataUpdate(caseId, fields);
  };

  const handleUpdateCaseStatus = (caseId: string, status: CaseStatus) => {
    void persistCaseStatusUpdate(caseId, status);
  };

  const handleReviewSaved = (caseId: string, review: AssessmentReviewData) => {
    setDetailState((prev) =>
      prev && prev.caseItem?.id === caseId
        ? { ...prev, caseItem: { ...prev.caseItem, assessmentReview: review } }
        : prev
    );
  };

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return iso;
    }
  };

  const getStatusBadgeClass = (status: CaseStatus) => {
    switch (status) {
      case "Resolved":
        return "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25";
      case "Under Review":
        return "bg-[#F6ECE6] text-[#794225] border-[#794225]/25";
      case "Active":
      default:
        return "bg-[#EAE6DD] text-[#23221F] border-[#DDD8CE]";
    }
  };

  return (
    <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5] print:bg-white">
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
        {/* Page Introduction */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 print:hidden">
          <div className="space-y-1.5">
            <p className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55]">
              Case Records &amp; Reports
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-normal tracking-tight text-[#23221F]">
              My Cases &amp; Reports
            </h1>
            <p className="text-sm sm:text-base text-[#57554E] max-w-2xl leading-relaxed">
              Revisit incidents you have recorded, review details, and open assessments generated in Discovery &amp; Intelligence.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 flex-shrink-0">
            <Link
              href="/follow-ups"
              className="inline-flex items-center justify-center px-4 py-2.5 rounded-md border border-[#DDD8CE] bg-white hover:bg-[#F4F1EA] text-[#23221F] text-sm font-medium transition-colors"
            >
              Follow-ups
            </Link>

            <Link
              href="/incident-analysis"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-[#005C55] hover:bg-[#004741] text-white font-semibold text-sm shadow-sm transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>Start New Incident</span>
            </Link>
          </div>
        </header>

        {/* Storage / Account Sync Notice */}
        <div className="rounded-xl bg-white border border-[#DDD8CE] px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-[#57554E] print:hidden">
          <div className="flex items-start gap-2.5">
            <Info className="h-4 w-4 text-[#005C55] flex-shrink-0 mt-0.5" />
            {configured ? (
              <p>
                <strong className="font-semibold text-[#23221F]">
                  Account case persistence:
                </strong>{" "}
                Cases, conversation transcripts, and intelligence assessments load securely for your signed-in account. Local browser session data remains preserved on this device.
              </p>
            ) : (
              <p>
                <strong className="font-semibold text-[#23221F]">
                  Local session storage:
                </strong>{" "}
                Backend authentication is not configured in this environment. Incidents recorded in Discovery &amp; Intelligence are kept in this browser only.
              </p>
            )}
          </div>

          {configured && user && !effectiveSelectedId && (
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
              Sign in required to view your cases
            </h2>
            <p className="text-sm text-[#57554E]">
              Please sign in to access your saved cases, transcripts, and assessments.
            </p>
            <Link
              href={`/auth/login?next=${encodeURIComponent(
                effectiveSelectedId ? `/cases?caseId=${effectiveSelectedId}` : "/cases"
              )}`}
              className="inline-flex items-center px-5 py-2.5 rounded-md bg-[#005C55] text-white text-sm font-semibold hover:bg-[#004741]"
            >
              Sign In
            </Link>
          </section>
        ) : configured &&
          effectiveSelectedId &&
          (!currentDetailState || currentDetailState.status === "loading") ? (
          <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 text-sm text-[#57554E] flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#005C55]" />
            <span>Loading case details...</span>
          </section>
        ) : configured &&
          effectiveSelectedId &&
          currentDetailState &&
          (currentDetailState.status === "error" ||
            currentDetailState.status === "not_found") ? (
          <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 space-y-4">
            <div className="flex items-start gap-2.5 text-[#BA1A1A]">
              <AlertCircle className="h-5 w-5 text-[#BA1A1A] flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="font-editorial text-lg font-normal text-[#23221F]">
                  {currentDetailState.status === "not_found"
                    ? "Case not available"
                    : "Could not load case"}
                </h2>
                <p className="text-sm text-[#57554E]">
                  {currentDetailState.error}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleBackToAll}
                className="px-4 py-2 rounded-md border border-[#DDD8CE] bg-white text-[#23221F] text-sm font-medium hover:bg-[#F4F1EA] cursor-pointer"
              >
                Back to All Cases
              </button>
              {currentDetailState.errorStatus === 401 ? (
                <Link
                  href={`/auth/login?next=${encodeURIComponent(
                    `/cases?caseId=${effectiveSelectedId}`
                  )}`}
                  className="px-4 py-2 rounded-md bg-[#005C55] text-white text-sm font-semibold hover:bg-[#004741]"
                >
                  Sign In
                </Link>
              ) : (
                currentDetailState.status === "error" && (
                  <button
                    type="button"
                    onClick={() => setDetailReloadNonce((n) => n + 1)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#005C55] text-white text-sm font-semibold hover:bg-[#004741] cursor-pointer"
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span>Retry</span>
                  </button>
                )
              )}
            </div>
          </section>
        ) : loaded && selectedCase ? (
          <CaseDetailView
            caseItem={selectedCase}
            onBack={handleBackToAll}
            onUpdateData={handleUpdateCaseData}
            onUpdateStatus={handleUpdateCaseStatus}
            updatingCase={updatingCase}
            caseUpdateError={caseUpdateErrorState?.message ?? null}
            onRetryUpdate={
              caseUpdateErrorState
                ? () => void caseUpdateErrorState.retry()
                : undefined
            }
            onReviewSaved={handleReviewSaved}
          />
        ) : (
          <>
            {configured && backendSync.status === "error" && (
              <div
                role="alert"
                className="rounded-lg bg-[#FDF2F2] border border-[#BA1A1A]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#BA1A1A]"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 flex-shrink-0" />
                  <span>{backendSync.error}</span>
                </div>
                <div className="flex items-center gap-2">
                  {backendSync.errorStatus === 401 && (
                    <Link
                      href="/auth/login?next=/cases"
                      className="px-3 py-1.5 rounded-md bg-[#005C55] text-white text-xs font-semibold hover:bg-[#004741]"
                    >
                      Sign In
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => void refreshCases()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-white border border-[#BA1A1A]/30 text-[#BA1A1A] text-xs font-semibold hover:bg-[#FDF2F2] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Retry</span>
                  </button>
                </div>
              </div>
            )}

            {/* Understated Case Overview Strip */}
            <section
              aria-label="Case overview"
              className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm px-6 py-4 flex flex-wrap items-center gap-x-10 gap-y-3"
            >
              <div className="flex items-baseline gap-2.5">
                <span className="font-editorial text-2xl font-normal text-[#23221F] tabular-nums">
                  {loaded ? counts.total : 0}
                </span>
                <span className="text-sm text-[#57554E]">Total cases</span>
              </div>

              <div className="h-5 w-px bg-[#DDD8CE] hidden sm:block" aria-hidden="true" />

              <div className="flex items-baseline gap-2.5">
                <span className="font-editorial text-2xl font-normal text-[#794225] tabular-nums">
                  {loaded ? counts.active : 0}
                </span>
                <span className="text-sm text-[#57554E]">
                  Active / Under Review
                </span>
              </div>

              <div className="h-5 w-px bg-[#DDD8CE] hidden sm:block" aria-hidden="true" />

              <div className="flex items-baseline gap-2.5">
                <span className="font-editorial text-2xl font-normal text-[#005C55] tabular-nums">
                  {loaded ? counts.resolved : 0}
                </span>
                <span className="text-sm text-[#57554E]">Resolved</span>
              </div>
            </section>

            {/* Loading vs. Empty State vs. Case List */}
            {configured && backendSync.status === "loading" && cases.length === 0 ? (
              <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 text-sm text-[#57554E] flex items-center gap-2.5">
                <Loader2 className="h-4 w-4 animate-spin text-[#005C55]" />
                <span>Loading your saved cases...</span>
              </section>
            ) : loaded && cases.length === 0 ? (
              <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 sm:p-12 text-center space-y-5">
                <div className="h-12 w-12 rounded-xl bg-[#E6F3F0] border border-[#005C55]/20 flex items-center justify-center text-[#005C55] mx-auto">
                  <FolderOpen className="h-6 w-6" />
                </div>

                <div className="space-y-2 max-w-md mx-auto">
                  <h2 className="font-editorial text-xl sm:text-2xl font-normal text-[#23221F]">
                    {backendSync.status === "error"
                      ? "Unable to load cases right now"
                      : "No cases recorded yet"}
                  </h2>
                  <p className="text-sm text-[#57554E] leading-relaxed">
                    Your incidents and organized reports will appear here once you describe what happened and generate an assessment in Discovery &amp; Intelligence.
                  </p>
                </div>

                <div>
                  <Link
                    href="/incident-analysis"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-md bg-[#005C55] hover:bg-[#004741] text-white font-semibold text-sm shadow-sm transition-colors"
                  >
                    <span>Begin Your First Incident</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </section>
            ) : loaded ? (
              <section
                aria-label="Recorded cases"
                className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm overflow-hidden"
              >
                {/* Search & Status Filter Bar */}
                <div className="p-4 sm:p-5 border-b border-[#DDD8CE] flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="h-4 w-4 text-[#74736A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by description or category..."
                      aria-label="Search cases"
                      className="w-full rounded-md bg-[#FAF8F5] border border-[#DDD8CE] focus:bg-white focus:border-[#005C55] pl-10 pr-3.5 py-2 text-sm text-[#23221F] placeholder:text-[#74736A] outline-none transition"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["All", "Active", "Under Review", "Resolved"] as const).map(
                      (status) => {
                        const isSelected = statusFilter === status;
                        return (
                          <button
                            key={status}
                            type="button"
                            onClick={() => setStatusFilter(status)}
                            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-[#E6F3F0] text-[#004741] font-semibold border border-[#005C55]/25"
                                : "text-[#57554E] hover:text-[#23221F] hover:bg-[#F4F1EA] border border-transparent"
                            }`}
                          >
                            {status}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                {/* Cases List */}
                {filteredCases.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <p className="text-sm text-[#57554E]">
                      No cases match your current search or filter.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setStatusFilter("All");
                      }}
                      className="text-xs font-semibold text-[#005C55] hover:underline cursor-pointer"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-[#DDD8CE]">
                    {filteredCases.map((item) => {
                      const categoryTitle =
                        getCategoryMeta(item.data.category)?.title ||
                        "Uncategorized";

                      return (
                        <div
                          key={item.id}
                          className="p-5 hover:bg-[#FAF8F5] transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
                        >
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-ui-mono text-[11px] font-medium border ${getStatusBadgeClass(
                                  item.status
                                )}`}
                              >
                                {item.status}
                              </span>
                              <span className="text-xs font-medium text-[#005C55]">
                                {categoryTitle}
                              </span>
                            </div>

                            <h3 className="font-editorial text-base sm:text-lg font-normal text-[#23221F] truncate">
                              {item.title}
                            </h3>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#57554E]">
                              <span>Created {formatDate(item.createdAt)}</span>
                              {item.updatedAt && (
                                <span>
                                  Last updated {formatDate(item.updatedAt)}
                                </span>
                              )}
                              <span>
                                {item.data.evidenceFiles.length} supporting file
                                {item.data.evidenceFiles.length === 1 ? "" : "s"}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-shrink-0">
                            <button
                              type="button"
                              onClick={() => handleOpenCase(item.id)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs sm:text-sm font-semibold text-[#004741] bg-[#E6F3F0] hover:bg-[#DCECE9] border border-[#005C55]/25 transition-colors cursor-pointer"
                            >
                              <span>Open Case</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}

export default function MyCasesPage() {
  return (
    <Suspense
      fallback={
        <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
          <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
            <div className="bg-white rounded-xl border border-[#DDD8CE] p-8 text-sm text-[#57554E]">
              Loading My Cases &amp; Reports...
            </div>
          </div>
        </main>
      }
    >
      <MyCasesContent />
    </Suspense>
  );
}
