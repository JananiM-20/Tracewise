"use client";

import React, { Suspense, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  ClipboardList,
  Clock,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  createFollowUp,
  FollowUpStatus,
  getBackendSyncServerSnapshot,
  getBackendSyncSnapshot,
  getCasesServerSnapshot,
  getFollowUpsServerSnapshot,
  loadCases,
  loadFollowUps,
  removeBackendFollowUp,
  saveFollowUps,
  subscribeToBackendSync,
  subscribeToCases,
  subscribeToFollowUps,
  updateFollowUpStatus,
  upsertBackendFollowUp,
} from "@/lib/caseSessionStore";
import { getCategoryMeta } from "@/lib/discoveryEngine";
import { ApiError } from "@/services/apiClient";
import { recoveryService } from "@/services/recoveryService";

const noopSubscribe = () => () => {};

function syncCaseIdInUrl(caseId: string) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (caseId) {
    url.searchParams.set("caseId", caseId);
  } else {
    url.searchParams.delete("caseId");
  }
  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(null, "", nextUrl);
}

function formatDisplayDate(value: string): string {
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    return new Date(year, month, day).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function FollowUpsContent() {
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

  const isBackendMode = Boolean(configured && user);
  const urlCaseFilter = searchParams.get("caseId");
  const [statusFilter, setStatusFilter] = useState<"All" | FollowUpStatus>("All");
  const [caseSelection, setCaseSelection] = useState<{
    urlCaseId: string | null;
    caseId: string;
  }>({
    urlCaseId: urlCaseFilter,
    caseId: urlCaseFilter || "",
  });
  const [showAddForm, setShowAddForm] = useState(false);

  // Add Follow-up Form state (only enabled when real cases exist)
  const [formCaseId, setFormCaseId] = useState("");
  const [formTitle, setFormTitle] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formDueDate, setFormDueDate] = useState("");
  const [formStatus, setFormStatus] = useState<FollowUpStatus>("Pending");
  const [submittingForm, setSubmittingForm] = useState(false);

  const [busyFollowUpIds, setBusyFollowUpIds] = useState<Set<string>>(
    () => new Set()
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionErrorState, setActionErrorState] = useState<{
    message: string;
    retry: () => Promise<void>;
  } | null>(null);

  const activeCaseFilter =
    caseSelection.urlCaseId === urlCaseFilter
      ? caseSelection.caseId
      : urlCaseFilter || "";

  const caseMap = useMemo(() => {
    const map = new Map<string, (typeof cases)[number]>();
    for (const c of cases) {
      map.set(c.id, c);
    }
    return map;
  }, [cases]);

  const counts = useMemo(() => {
    const pending = followUps.filter((f) => f.status === "Pending").length;
    const inProgress = followUps.filter(
      (f) => f.status === "In Progress"
    ).length;
    const completed = followUps.filter((f) => f.status === "Completed").length;
    return { pending, inProgress, completed };
  }, [followUps]);

  const filteredFollowUps = useMemo(() => {
    return followUps.filter((item) => {
      if (statusFilter !== "All" && item.status !== statusFilter) return false;
      if (activeCaseFilter && item.caseId !== activeCaseFilter) return false;
      return true;
    });
  }, [followUps, statusFilter, activeCaseFilter]);

  const effectiveSelectedCaseId =
    formCaseId || activeCaseFilter || cases[0]?.id || "";

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSelectedCaseId || !formTitle.trim() || submittingForm) return;

    if (!isBackendMode || !user) {
      createFollowUp({
        caseId: effectiveSelectedCaseId,
        title: formTitle,
        description: formDescription,
        sourceModule: "My Cases & Reports",
        originNote: "Added manually by you for this incident",
        status: formStatus,
        dueDate: formDueDate || undefined,
      });

      setFormTitle("");
      setFormDescription("");
      setFormDueDate("");
      setFormStatus("Pending");
      setShowAddForm(false);
      return;
    }

    const execute = async () => {
      setSubmittingForm(true);
      setActionErrorState(null);
      try {
        const created = await recoveryService.createFollowUp({
          caseId: effectiveSelectedCaseId,
          title: formTitle,
          description: formDescription,
          sourceModule: "My Cases & Reports",
          originNote: "Added manually by you for this incident",
          status: formStatus,
          dueDate: formDueDate || undefined,
        });
        upsertBackendFollowUp(user.id, created);
        setFormTitle("");
        setFormDescription("");
        setFormDueDate("");
        setFormStatus("Pending");
        setShowAddForm(false);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status === 401
            ? "Session expired. Sign in again to save follow-up."
            : err instanceof Error && err.message
            ? err.message
            : "Could not create follow-up action.";
        setActionErrorState({ message: msg, retry: execute });
      } finally {
        setSubmittingForm(false);
      }
    };

    await execute();
  };

  const handleStatusChange = async (
    followUpId: string,
    nextStatus: FollowUpStatus
  ) => {
    if (busyFollowUpIds.has(followUpId)) return;

    if (!isBackendMode || !user) {
      updateFollowUpStatus(followUpId, nextStatus);
      return;
    }

    const execute = async () => {
      setActionErrorState(null);
      setBusyFollowUpIds((prev) => new Set(prev).add(followUpId));
      try {
        const updated = await recoveryService.updateFollowUp(followUpId, {
          status: nextStatus,
        });
        upsertBackendFollowUp(user.id, updated);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status === 401
            ? "Session expired. Sign in again to update follow-up."
            : err instanceof Error && err.message
            ? err.message
            : "Could not update follow-up status.";
        setActionErrorState({ message: msg, retry: execute });
      } finally {
        setBusyFollowUpIds((prev) => {
          const next = new Set(prev);
          next.delete(followUpId);
          return next;
        });
      }
    };

    await execute();
  };

  const handleConfirmDelete = async (followUpId: string) => {
    if (busyFollowUpIds.has(followUpId)) return;

    if (!isBackendMode || !user) {
      saveFollowUps(loadFollowUps().filter((item) => item.id !== followUpId));
      setConfirmDeleteId(null);
      return;
    }

    const execute = async () => {
      setActionErrorState(null);
      setBusyFollowUpIds((prev) => new Set(prev).add(followUpId));
      try {
        await recoveryService.deleteFollowUp(followUpId);
        removeBackendFollowUp(user.id, followUpId);
        setConfirmDeleteId(null);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status === 401
            ? "Session expired. Sign in again to delete follow-up."
            : err instanceof Error && err.message
            ? err.message
            : "Could not delete follow-up.";
        setActionErrorState({ message: msg, retry: execute });
      } finally {
        setBusyFollowUpIds((prev) => {
          const next = new Set(prev);
          next.delete(followUpId);
          return next;
        });
      }
    };

    await execute();
  };

  const handleCaseFilterChange = (nextCaseId: string) => {
    setCaseSelection({ urlCaseId: urlCaseFilter, caseId: nextCaseId });
    syncCaseIdInUrl(nextCaseId);
  };

  const handleClearFilters = () => {
    setStatusFilter("All");
    setCaseSelection({ urlCaseId: urlCaseFilter, caseId: "" });
    syncCaseIdInUrl("");
  };

  const getStatusBadgeClass = (status: FollowUpStatus) => {
    switch (status) {
      case "Completed":
        return "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25";
      case "In Progress":
        return "bg-[#F6ECE6] text-[#794225] border-[#794225]/25";
      case "Pending":
      default:
        return "bg-[#EAE6DD] text-[#23221F] border-[#DDD8CE]";
    }
  };

  const inputClassName =
    "w-full rounded-md bg-white border border-[#DDD8CE] px-3.5 py-2.5 text-sm text-[#23221F] placeholder:text-[#74736A] outline-none focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 transition";

  const selectClassName =
    "w-full rounded-md bg-[#FAF8F5] border border-[#DDD8CE] px-3.5 py-2.5 text-sm text-[#23221F] outline-none focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 transition cursor-pointer";

  return (
    <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
        {/* Page Introduction */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55]">
              Action Tracker
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-normal tracking-tight text-[#23221F]">
              Follow-ups
            </h1>
            <p className="text-sm sm:text-base text-[#57554E] max-w-2xl leading-relaxed">
              Keep track of important actions, pending updates and progress related to your cybercrime incidents.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 flex-shrink-0">
            {loaded && followUps.length > 0 && (
              <Link
                href="/cases"
                className="inline-flex items-center justify-center px-4 py-2.5 rounded-md border border-[#DDD8CE] bg-white hover:bg-[#F4F1EA] text-[#23221F] text-sm font-medium transition-colors"
              >
                My Cases &amp; Reports
              </Link>
            )}

            {loaded && cases.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-[#005C55] hover:bg-[#004741] text-white font-semibold text-sm shadow-sm transition-colors cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add Follow-up</span>
              </button>
            )}
          </div>
        </header>

        {/* Storage & Sync Status Notice */}
        <div className="rounded-xl bg-white border border-[#DDD8CE] px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-[#57554E]">
          <div className="flex items-start gap-2.5">
            <Info className="h-4 w-4 text-[#005C55] flex-shrink-0 mt-0.5" />
            {configured ? (
              <p>
                <strong className="font-semibold text-[#23221F]">
                  Account task sync:
                </strong>{" "}
                Follow-ups added from Protection &amp; Recovery, Support Marketplace, or manually sync with your Tracewise account and stay synchronized with your protection steps, while never submitting anything to external authorities automatically.
              </p>
            ) : (
              <p>
                <strong className="font-semibold text-[#23221F]">
                  Local session tracking:
                </strong>{" "}
                Backend task persistence is not connected yet. Actions added from Protection &amp; Recovery, Support Marketplace, or manually remain in this browser session and are never sent to external authorities on your behalf.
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

        {(actionErrorState || (configured && backendSync.status === "error")) && (
          <div
            role="alert"
            className="rounded-lg bg-[#FDF2F2] border border-[#BA1A1A]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#BA1A1A]"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>{actionErrorState?.message || backendSync.error}</span>
            </div>
            <button
              type="button"
              onClick={() =>
                actionErrorState
                  ? void actionErrorState.retry()
                  : void refreshCases()
              }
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
              Sign in required for Follow-ups
            </h2>
            <p className="text-sm text-[#57554E]">
              Please sign in to view, create, update, and track follow-ups across your cases.
            </p>
            <Link
              href="/auth/login?next=/follow-ups"
              className="inline-flex items-center px-5 py-2.5 rounded-md bg-[#005C55] text-white text-sm font-semibold hover:bg-[#004741]"
            >
              Sign In
            </Link>
          </section>
        ) : configured && backendSync.status === "loading" && cases.length === 0 ? (
          <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 text-sm text-[#57554E] flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#005C55]" />
            <span>Loading follow-ups...</span>
          </section>
        ) : (
          <>

        {/* Understated Overview Strip */}
        <section
          aria-label="Follow-ups overview"
          className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm px-6 py-4 flex flex-wrap items-center gap-x-10 gap-y-3"
        >
          <div className="flex items-baseline gap-2.5">
            <span className="font-editorial text-2xl font-normal text-[#23221F] tabular-nums">
              {loaded ? counts.pending : 0}
            </span>
            <span className="text-sm text-[#57554E]">Pending</span>
          </div>

          <div className="h-5 w-px bg-[#DDD8CE] hidden sm:block" aria-hidden="true" />

          <div className="flex items-baseline gap-2.5">
            <span className="font-editorial text-2xl font-normal text-[#794225] tabular-nums">
              {loaded ? counts.inProgress : 0}
            </span>
            <span className="text-sm text-[#57554E]">In Progress</span>
          </div>

          <div className="h-5 w-px bg-[#DDD8CE] hidden sm:block" aria-hidden="true" />

          <div className="flex items-baseline gap-2.5">
            <span className="font-editorial text-2xl font-normal text-[#005C55] tabular-nums">
              {loaded ? counts.completed : 0}
            </span>
            <span className="text-sm text-[#57554E]">Completed</span>
          </div>
        </section>

        {/* Optional Add Follow-up Form (only when real cases exist) */}
        {loaded && showAddForm && cases.length > 0 && (
          <section
            aria-label="Add a case follow-up"
            className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-[#DDD8CE]/70 pb-3">
              <h2 className="font-editorial text-lg font-normal text-[#23221F]">
                Add a Personal Follow-up Action
              </h2>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="p-1.5 rounded-md text-[#74736A] hover:text-[#23221F] hover:bg-[#F4F1EA] cursor-pointer"
                aria-label="Close form"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="fu-case"
                    className="text-xs font-semibold text-[#23221F] block"
                  >
                    Linked Incident / Case
                  </label>
                  <select
                    id="fu-case"
                    value={effectiveSelectedCaseId}
                    onChange={(e) => setFormCaseId(e.target.value)}
                    className={selectClassName}
                  >
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="fu-title"
                    className="text-xs font-semibold text-[#23221F] block"
                  >
                    Action Title
                  </label>
                  <input
                    id="fu-title"
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="e.g. Contact bank fraud desk with transaction reference"
                    className={inputClassName}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="fu-desc"
                  className="text-xs font-semibold text-[#23221F] block"
                >
                  Short Description{" "}
                  <span className="text-[#74736A] font-normal">(Optional)</span>
                </label>
                <textarea
                  id="fu-desc"
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Optional notes, reference numbers to gather, or next step details..."
                  className={inputClassName}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="fu-due"
                    className="text-xs font-semibold text-[#23221F] block"
                  >
                    Target Date{" "}
                    <span className="text-[#74736A] font-normal">(Optional)</span>
                  </label>
                  <input
                    id="fu-due"
                    type="date"
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    className={inputClassName}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="fu-status"
                    className="text-xs font-semibold text-[#23221F] block"
                  >
                    Initial Status
                  </label>
                  <select
                    id="fu-status"
                    value={formStatus}
                    onChange={(e) =>
                      setFormStatus(e.target.value as FollowUpStatus)
                    }
                    className={selectClassName}
                  >
                    <option value="Pending">Pending</option>
                    <option value="In Progress">In Progress</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submittingForm}
                  onClick={() => setShowAddForm(false)}
                  className="px-4 py-2 rounded-md text-sm font-medium text-[#57554E] hover:bg-[#F4F1EA] cursor-pointer disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!formTitle.trim() || submittingForm}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-md text-sm font-semibold bg-[#005C55] hover:bg-[#004741] text-white disabled:bg-[#EAE6DD] disabled:text-[#74736A] cursor-pointer"
                >
                  {submittingForm && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{submittingForm ? "Saving..." : "Save Follow-up"}</span>
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Empty State vs. Follow-up List */}
        {loaded && followUps.length === 0 ? (
          <section className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 sm:p-12 text-center space-y-5">
            <div className="h-12 w-12 rounded-xl bg-[#E6F3F0] border border-[#005C55]/20 flex items-center justify-center text-[#005C55] mx-auto">
              <ClipboardList className="h-6 w-6" />
            </div>

            <div className="space-y-2 max-w-md mx-auto">
              <h2 className="font-editorial text-xl sm:text-2xl font-normal text-[#23221F]">
                No follow-ups yet
              </h2>
              <p className="text-sm text-[#57554E] leading-relaxed">
                Relevant actions and updates will appear here as you progress through Tracewise.{" "}
                {cases.length > 0
                  ? "You can add a follow-up for an existing incident or revisit your recorded incidents in My Cases & Reports."
                  : "Start by recording an incident in Discovery & Intelligence or reviewing My Cases & Reports."}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              {cases.length === 0 ? (
                <>
                  <Link
                    href="/incident-analysis"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-md bg-[#005C55] hover:bg-[#004741] text-white font-semibold text-sm shadow-sm transition-colors"
                  >
                    <span>Start New Incident</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/cases"
                    className="inline-flex items-center justify-center px-5 py-3 rounded-md border border-[#DDD8CE] bg-white hover:bg-[#F4F1EA] text-[#23221F] font-medium text-sm transition-colors"
                  >
                    My Cases &amp; Reports
                  </Link>
                </>
              ) : (
                <Link
                  href="/cases"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-md bg-[#005C55] hover:bg-[#004741] text-white font-semibold text-sm shadow-sm transition-colors"
                >
                  <span>Go to My Cases &amp; Reports</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
            </div>
          </section>
        ) : loaded ? (
          <section
            aria-label="Follow-up actions"
            className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm overflow-hidden"
          >
            {/* Filter Bar */}
            <div className="p-4 sm:p-5 border-b border-[#DDD8CE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(["All", "Pending", "In Progress", "Completed"] as const).map(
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

              {cases.length > 0 && (
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="fu-filter-case"
                    className="text-xs font-medium text-[#57554E] whitespace-nowrap"
                  >
                    Case:
                  </label>
                  <select
                    id="fu-filter-case"
                    value={activeCaseFilter}
                    onChange={(e) => handleCaseFilterChange(e.target.value)}
                    className="rounded-md bg-[#FAF8F5] border border-[#DDD8CE] px-3 py-1.5 text-xs sm:text-sm text-[#23221F] outline-none focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 transition max-w-[240px] cursor-pointer"
                  >
                    <option value="">All recorded cases</option>
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Items */}
            {filteredFollowUps.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-[#57554E]">
                  No follow-ups match the selected filter.
                </p>
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="text-xs font-semibold text-[#005C55] hover:underline cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#DDD8CE]">
                {filteredFollowUps.map((item) => {
                  const linkedCase = caseMap.get(item.caseId);
                  const categoryTitle = linkedCase
                    ? getCategoryMeta(linkedCase.data.category)?.title
                    : undefined;

                  return (
                    <div
                      key={item.id}
                      className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-4 hover:bg-[#FAF8F5] transition-colors"
                    >
                      <div className="space-y-2.5 min-w-0 flex-1">
                        {/* Badges */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-ui-mono text-[11px] font-medium border ${getStatusBadgeClass(
                              item.status
                            )}`}
                          >
                            {item.status}
                          </span>
                          <span className="font-ui-mono text-[11px] font-medium text-[#004741] bg-[#E6F3F0] border border-[#005C55]/20 px-2.5 py-0.5 rounded-md">
                            Source: {item.sourceModule}
                          </span>
                        </div>

                        {/* Title & Description */}
                        <div className="space-y-1">
                          <h3
                            className={`font-editorial text-base sm:text-lg font-normal ${
                              item.status === "Completed"
                                ? "text-[#74736A] line-through"
                                : "text-[#23221F]"
                            }`}
                          >
                            {item.title}
                          </h3>

                          {item.description && (
                            <p className="text-sm text-[#57554E] leading-relaxed">
                              {item.description}
                            </p>
                          )}
                        </div>

                        {/* Separated Linked Incident Line */}
                        {linkedCase && (
                          <div className="text-xs sm:text-sm text-[#57554E]">
                            <span>Incident: </span>
                            <span className="font-semibold text-[#005C55]">
                              {linkedCase.title}
                            </span>
                            {categoryTitle && (
                              <span> ({categoryTitle})</span>
                            )}
                          </div>
                        )}

                        {/* Clean Metadata Line: Origin, Target Date, Updated */}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#57554E]">
                          <span>
                            Origin:{" "}
                            <strong className="font-medium text-[#23221F]">
                              {item.originNote}
                            </strong>
                          </span>

                          {item.dueDate && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5 text-[#74736A]" />
                              Target {formatDisplayDate(item.dueDate)}
                            </span>
                          )}

                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-[#74736A]" />
                            Updated {formatDisplayDate(item.updatedAt)}
                          </span>
                        </div>
                      </div>

                      {/* Compact Status Control, Case Navigation & Delete Confirmation */}
                      <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0 lg:pt-1">
                        <div className="flex items-center gap-1.5">
                          <label
                            htmlFor={`status-${item.id}`}
                            className="sr-only"
                          >
                            Status for {item.title}
                          </label>
                          <select
                            id={`status-${item.id}`}
                            value={item.status}
                            disabled={busyFollowUpIds.has(item.id)}
                            onChange={(e) =>
                              void handleStatusChange(
                                item.id,
                                e.target.value as FollowUpStatus
                              )
                            }
                            aria-label={`Status for ${item.title}`}
                            className="rounded-md bg-white border border-[#DDD8CE] px-3 py-2 text-xs sm:text-sm font-semibold text-[#23221F] outline-none focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 transition cursor-pointer disabled:opacity-60"
                          >
                            <option value="Pending">Pending</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                          </select>
                        </div>

                        {linkedCase && (
                          <Link
                            href={`/cases?caseId=${encodeURIComponent(
                              linkedCase.id
                            )}`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold text-[#004741] bg-[#E6F3F0] hover:bg-[#DCECE9] border border-[#005C55]/20 transition-colors"
                          >
                            <span>Open Case</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        )}

                        {confirmDeleteId === item.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyFollowUpIds.has(item.id)}
                              onClick={() => void handleConfirmDelete(item.id)}
                              className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-[#BA1A1A] text-white hover:bg-[#991515] cursor-pointer disabled:opacity-60"
                            >
                              {busyFollowUpIds.has(item.id)
                                ? "Removing..."
                                : "Confirm Remove"}
                            </button>
                            <button
                              type="button"
                              disabled={busyFollowUpIds.has(item.id)}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-white border border-[#DDD8CE] text-[#57554E] hover:bg-[#F4F1EA] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyFollowUpIds.has(item.id)}
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Delete follow-up "${item.title}"`}
                            title="Delete follow-up"
                            className="p-2 rounded-md text-[#74736A] hover:text-[#BA1A1A] hover:bg-[#FDF2F2] transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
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

export default function FollowUpsPage() {
  return (
    <Suspense
      fallback={
        <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
          <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
            <div className="bg-white rounded-xl border border-[#DDD8CE] p-8 text-sm text-[#57554E]">
              Loading Follow-ups...
            </div>
          </div>
        </main>
      }
    >
      <FollowUpsContent />
    </Suspense>
  );
}
