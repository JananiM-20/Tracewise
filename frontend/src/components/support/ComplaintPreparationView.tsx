"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  LockKeyhole,
  PhoneCall,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  CaseFollowUp,
  ComplaintDraftRecord,
  ComplaintDraftSections,
  ComplaintDraftStatus,
  CyberXCase,
  SavedSupportEntry,
  upsertBackendComplaintDraft,
  upsertComplaintDraft,
} from "@/lib/caseSessionStore";
import {
  assessDraftReadiness,
  ComplaintGenerationContext,
  createInitialDraftRecord,
  detectMissingOrUnconfirmed,
  formatComplaintPlainText,
  generateComplaintSections,
  getChangedSourceSections,
  getComplaintSectionsMeta,
  isFinancialComplaint,
  reconcileDraftRecord,
} from "@/lib/complaintDraftEngine";
import { downloadComplaintPdf } from "@/lib/pdfExport";
import { getCategoryMeta } from "@/lib/discoveryEngine";
import { ApiError } from "@/services/apiClient";
import { complaintDraftService } from "@/services/complaintDraftService";

interface ComplaintPreparationViewProps {
  caseItem: CyberXCase;
  savedDraft?: ComplaintDraftRecord;
  protectionProgress?: Record<string, boolean>;
  savedSupport?: SavedSupportEntry[];
  followUps?: CaseFollowUp[];
  onSwitchToSupport?: () => void;
}

type DraftFetchState = {
  requestKey: string;
  status: "loading" | "ready" | "error";
  error?: string;
  errorStatus?: number | null;
};

type DraftSaveBanner = {
  status: "idle" | "saving" | "saved" | "error";
  message?: string;
  isUnauthorized?: boolean;
};

export const ComplaintPreparationView: React.FC<
  ComplaintPreparationViewProps
> = ({
  caseItem,
  savedDraft,
  protectionProgress,
  savedSupport,
  followUps,
  onSwitchToSupport,
}) => {
  const { user, configured } = useAuth();
  const isBackendMode = Boolean(configured && user);

  const generationContext: ComplaintGenerationContext = useMemo(
    () => ({
      caseId: caseItem.id,
      protectionProgress,
      savedSupport,
      followUps,
    }),
    [caseItem.id, protectionProgress, savedSupport, followUps]
  );

  const generationContextRef = useRef(generationContext);
  useEffect(() => {
    generationContextRef.current = generationContext;
  }, [generationContext]);

  const [copied, setCopied] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [documentMode, setDocumentMode] = useState<"edit" | "preview">("edit");
  const [pendingIncompleteExport, setPendingIncompleteExport] = useState<
    null | "copy" | "pdf" | "print"
  >(null);

  const userId = user?.id ?? null;
  const [reloadNonce, setReloadNonce] = useState(0);
  const requestKey =
    isBackendMode && userId ? `${userId}::${caseItem.id}::${reloadNonce}` : "";

  const [fetchState, setFetchState] = useState<DraftFetchState | null>(null);
  const [localBackendDraft, setLocalBackendDraft] = useState<
    ComplaintDraftRecord | undefined
  >(undefined);
  const [saveBanner, setSaveBanner] = useState<DraftSaveBanner>({
    status: "idle",
  });

  const draftRef = useRef<ComplaintDraftRecord | undefined>(undefined);
  const caseItemRef = useRef(caseItem);
  useEffect(() => {
    caseItemRef.current = caseItem;
  }, [caseItem]);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!requestKey || !userId) return;
    let active = true;
    const currentCase = caseItemRef.current;

    const loadOrCreateDraft = async () => {
      setFetchState({ requestKey, status: "loading" });
      try {
        let remote = await complaintDraftService.getDraft(currentCase.id);
        if (!active) return;

        if (!remote) {
          const initial = createInitialDraftRecord(
            currentCase,
            generationContextRef.current
          );
          remote = await complaintDraftService.upsertDraft(initial);
          if (!active) return;
        }

        const reconciled = reconcileDraftRecord(
          currentCase,
          remote,
          generationContextRef.current
        );
        draftRef.current = reconciled;
        setLocalBackendDraft(reconciled);
        upsertBackendComplaintDraft(userId, reconciled);
        setFetchState({ requestKey, status: "ready" });
        setSaveBanner({ status: "idle" });
      } catch (err) {
        if (!active) return;
        const errStatus = err instanceof ApiError ? err.status : null;
        setFetchState({
          requestKey,
          status: "error",
          errorStatus: errStatus,
          error:
            errStatus === 401
              ? "Your session expired. Sign in again to load your complaint draft."
              : err instanceof Error && err.message
              ? err.message
              : "Could not load complaint draft from your account.",
        });
      }
    };

    void loadOrCreateDraft();
    return () => {
      active = false;
    };
  }, [requestKey, userId, caseItem.id]);

  const activeFetchState =
    requestKey && fetchState?.requestKey === requestKey ? fetchState : null;

  const draft: ComplaintDraftRecord = useMemo(() => {
    if (isBackendMode) {
      return (
        localBackendDraft ??
        savedDraft ??
        createInitialDraftRecord(caseItem, generationContext)
      );
    }
    return reconcileDraftRecord(caseItem, savedDraft, generationContext);
  }, [isBackendMode, localBackendDraft, savedDraft, caseItem, generationContext]);

  useEffect(() => {
    if (!isBackendMode) {
      if (!savedDraft || draft !== savedDraft) {
        upsertComplaintDraft(draft);
      }
    }
  }, [isBackendMode, savedDraft, draft]);

  const persistDraftToBackend = useCallback(
    async (nextDraft: ComplaintDraftRecord) => {
      if (!isBackendMode || !user) return;
      const seq = ++saveSeqRef.current;
      setSaveBanner({ status: "saving", message: "Saving draft..." });
      try {
        const persisted = await complaintDraftService.upsertDraft(nextDraft);
        if (saveSeqRef.current !== seq) return;
        // Preserve newer local edits if user typed while request was in flight
        const merged =
          draftRef.current && draftRef.current.lastSavedAt > nextDraft.lastSavedAt
            ? draftRef.current
            : persisted;
        upsertBackendComplaintDraft(user.id, merged);
        setSaveBanner({ status: "saved", message: "Saved to account" });
      } catch (err) {
        if (saveSeqRef.current !== seq) return;
        const errStatus = err instanceof ApiError ? err.status : null;
        setSaveBanner({
          status: "error",
          isUnauthorized: errStatus === 401,
          message:
            errStatus === 401
              ? "Session expired. Sign in to save draft changes."
              : err instanceof Error && err.message
              ? err.message
              : "Could not save complaint draft.",
        });
      }
    },
    [isBackendMode, user]
  );

  const activeSectionMeta = useMemo(
    () => getComplaintSectionsMeta(caseItem.data, draft),
    [caseItem.data, draft]
  );

  const changedSourceSections = useMemo(
    () => getChangedSourceSections(caseItem, draft, generationContext),
    [caseItem, draft, generationContext]
  );

  const missingItems = useMemo(
    () => detectMissingOrUnconfirmed(caseItem.data, draft.sections, draft),
    [caseItem.data, draft]
  );

  const readiness = useMemo(
    () => assessDraftReadiness(draft, caseItem.data),
    [draft, caseItem.data]
  );

  const financial = isFinancialComplaint(caseItem.data);

  const updateDraft = useCallback(
    (next: ComplaintDraftRecord, immediate = false) => {
      const stamped: ComplaintDraftRecord = {
        ...next,
        lastSavedAt: new Date().toISOString(),
      };

      if (!isBackendMode || !user) {
        upsertComplaintDraft(stamped);
        return;
      }

      draftRef.current = stamped;
      setLocalBackendDraft(stamped);
      upsertBackendComplaintDraft(user.id, stamped);

      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      if (immediate) {
        void persistDraftToBackend(stamped);
      } else {
        setSaveBanner({ status: "saving", message: "Unsaved changes..." });
        saveTimerRef.current = setTimeout(() => {
          void persistDraftToBackend(draftRef.current ?? stamped);
        }, 650);
      }
    },
    [isBackendMode, user, persistDraftToBackend]
  );

  const handleManualSave = () => {
    if (!isBackendMode) return;
    updateDraft(draft, true);
  };

  const handleSectionChange = (
    key: keyof ComplaintDraftSections,
    value: string
  ) => {
    const isSameAsGenerated = value === draft.generatedSections[key];
    const nextEdited = isSameAsGenerated
      ? draft.editedFields.filter((f) => f !== key)
      : Array.from(new Set([...draft.editedFields, key]));

    updateDraft({
      ...draft,
      status: draft.status === "Exported" ? "Draft" : draft.status,
      sections: {
        ...draft.sections,
        [key]: value,
      },
      editedFields: nextEdited,
    });
  };

  const handleToggleConfirmSection = (key: keyof ComplaintDraftSections) => {
    const isConfirmed = draft.confirmedFields.includes(key);
    const nextConfirmed = isConfirmed
      ? draft.confirmedFields.filter((f) => f !== key)
      : [...draft.confirmedFields, key];

    updateDraft(
      {
        ...draft,
        confirmedFields: nextConfirmed,
      },
      true
    );
  };

  const handleResetSection = (key: keyof ComplaintDraftSections) => {
    const fresh = generateComplaintSections(caseItem.data, generationContext);
    updateDraft(
      {
        ...draft,
        sections: {
          ...draft.sections,
          [key]: fresh[key],
        },
        generatedSections: {
          ...draft.generatedSections,
          [key]: fresh[key],
        },
        editedFields: draft.editedFields.filter((f) => f !== key),
        confirmedFields: draft.confirmedFields.filter((f) => f !== key),
      },
      true
    );
  };

  const handleSyncUneditedFromCase = () => {
    const fresh = generateComplaintSections(caseItem.data, generationContext);
    const touched = new Set([
      ...draft.editedFields,
      ...draft.confirmedFields,
    ]);
    const nextSections = { ...draft.sections };
    const nextGenerated = { ...draft.generatedSections };

    (Object.keys(fresh) as (keyof ComplaintDraftSections)[]).forEach((key) => {
      if (!touched.has(key)) {
        nextSections[key] = fresh[key];
        nextGenerated[key] = fresh[key];
      }
    });

    updateDraft(
      {
        ...draft,
        sections: nextSections,
        generatedSections: nextGenerated,
      },
      true
    );
  };

  const handleSetStatus = (status: ComplaintDraftStatus) => {
    updateDraft(
      {
        ...draft,
        status,
      },
      true
    );
  };

  const markExported = () => {
    updateDraft(
      {
        ...draft,
        status: "Exported",
        exportedAt: new Date().toISOString(),
      },
      true
    );
  };

  const executeCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        formatComplaintPlainText(draft, caseItem)
      );
      setCopied(true);
      setPendingIncompleteExport(null);
      markExported();
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const executePdf = async () => {
    setPdfError(null);
    setExportingPdf(true);
    try {
      await downloadComplaintPdf(draft, caseItem);
      setPendingIncompleteExport(null);
      markExported();
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : "Could not generate PDF in this browser."
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const executePrint = () => {
    setPendingIncompleteExport(null);
    markExported();
    window.print();
  };

  const handleCopyComplaint = () => {
    if (readiness.unresolvedMarkersCount > 0) {
      setPendingIncompleteExport("copy");
      return;
    }
    void executeCopy();
  };

  const handleDownloadPdf = () => {
    if (readiness.unresolvedMarkersCount > 0) {
      setPendingIncompleteExport("pdf");
      return;
    }
    void executePdf();
  };

  const handlePrint = () => {
    if (readiness.unresolvedMarkersCount > 0) {
      setPendingIncompleteExport("print");
      return;
    }
    executePrint();
  };

  const getStatusBadgeClass = (status: ComplaintDraftStatus) => {
    switch (status) {
      case "Exported":
        return "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25";
      case "Reviewed":
        return "bg-[#F6ECE6] text-[#794225] border-[#794225]/25";
      case "Draft":
      default:
        return "bg-[#EAE6DD] text-[#23221F] border-[#DDD8CE]";
    }
  };

  const jumpToSection = (key: keyof ComplaintDraftSections) => {
    setDocumentMode("edit");
    setTimeout(() => {
      const el = document.getElementById(`draft-section-${key}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 30);
  };

  const activeStage =
    draft.status === "Exported"
      ? 4
      : draft.status === "Reviewed" || readiness.isReadyForExport
      ? 3
      : missingItems.length > 0
      ? 2
      : 1;

  const progressSteps = [
    { num: 1, label: "Import Intake" },
    { num: 2, label: "Confirm Missing Details" },
    { num: 3, label: "Review & Edit Draft" },
    { num: 4, label: "Export & Submit Independently" },
  ];

  const categoryTitle =
    getCategoryMeta(caseItem.data.category)?.title || "Cybercrime Incident";

  if (
    isBackendMode &&
    (!activeFetchState || activeFetchState.status === "loading")
  ) {
    return (
      <div className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 text-sm text-[#57554E] flex items-center gap-2.5">
        <Loader2 className="h-4 w-4 animate-spin text-[#005C55]" />
        <span>Loading saved complaint draft...</span>
      </div>
    );
  }

  if (isBackendMode && activeFetchState?.status === "error") {
    return (
      <div className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 space-y-4">
        <div className="flex items-start gap-2.5 text-[#BA1A1A]">
          <AlertCircle className="h-5 w-5 text-[#BA1A1A] flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="font-editorial text-lg font-normal text-[#23221F]">
              Could not load complaint draft
            </h2>
            <p className="text-sm text-[#57554E]">{activeFetchState.error}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {activeFetchState.errorStatus === 401 ? (
            <Link
              href={`/auth/login?next=${encodeURIComponent(
                `/support-marketplace?caseId=${caseItem.id}&tab=complaint`
              )}`}
              className="px-4 py-2 rounded-md bg-[#005C55] text-white text-sm font-semibold hover:bg-[#004741]"
            >
              Sign In
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#005C55] text-white text-sm font-semibold hover:bg-[#004741] cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Retry</span>
            </button>
          )}
          {onSwitchToSupport && (
            <button
              type="button"
              onClick={onSwitchToSupport}
              className="px-4 py-2 rounded-md border border-[#DDD8CE] bg-white text-[#23221F] text-sm font-medium hover:bg-[#F4F1EA] cursor-pointer"
            >
              Back to Support Options
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {isBackendMode && saveBanner.status === "error" && (
        <div
          role="alert"
          className="rounded-lg bg-[#FDF2F2] border border-[#BA1A1A]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#BA1A1A] print:hidden"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{saveBanner.message}</span>
          </div>
          <div className="flex items-center gap-2">
            {saveBanner.isUnauthorized && (
              <Link
                href={`/auth/login?next=${encodeURIComponent(
                  `/support-marketplace?caseId=${caseItem.id}&tab=complaint`
                )}`}
                className="px-3 py-1 rounded-md bg-[#005C55] text-white text-xs font-semibold hover:bg-[#004741]"
              >
                Sign In
              </Link>
            )}
            <button
              type="button"
              onClick={handleManualSave}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-white border border-[#BA1A1A]/30 text-[#BA1A1A] text-xs font-semibold hover:bg-[#FDF2F2] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry Save</span>
            </button>
          </div>
        </div>
      )}

      {/* Guided Progress Bar & Document Header */}
      <div className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-6 sm:p-7 space-y-5 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full font-ui-mono text-[11px] font-medium bg-[#E6F3F0] text-[#004741] border border-[#005C55]/20">
                Formal Complaint Letter (Document 2 of 2)
              </span>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-ui-mono text-[11px] font-medium border ${getStatusBadgeClass(
                  draft.status
                )}`}
              >
                Status: {draft.status}
              </span>
              <span className="text-xs font-medium text-[#005C55]">
                {categoryTitle}
              </span>
              {isBackendMode ? (
                <span className="text-xs text-[#57554E]">
                  •{" "}
                  {saveBanner.status === "saving"
                    ? saveBanner.message || "Saving draft..."
                    : saveBanner.status === "saved"
                    ? "Saved to account"
                    : "Synced with account"}
                </span>
              ) : (
                savedDraft && (
                  <span className="text-xs text-[#57554E]">
                    • Autosaved locally
                  </span>
                )
              )}
            </div>

            <h2 className="font-editorial text-xl sm:text-2xl font-normal text-[#23221F] break-words">
              Formal Cybercrime Complaint Letter
            </h2>
            <p className="text-xs sm:text-sm text-[#57554E]">
              First-person formal representation prepared from:{" "}
              <strong className="font-medium text-[#23221F]">
                {caseItem.title}
              </strong>
              . Separate from your Intelligence Assessment; Tracewise does not act as legal counsel or file complaints automatically.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
            {isBackendMode && (
              <button
                type="button"
                disabled={saveBanner.status === "saving"}
                onClick={handleManualSave}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] transition-colors cursor-pointer disabled:opacity-60"
              >
                {saveBanner.status === "saving" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>
                  {saveBanner.status === "saving" ? "Saving..." : "Save Draft"}
                </span>
              </button>
            )}

            <Link
              href={`/cases?caseId=${encodeURIComponent(caseItem.id)}`}
              className="px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium text-[#23221F] bg-white border border-[#DDD8CE] hover:bg-[#F4F1EA] transition-colors"
            >
              Intelligence Assessment
            </Link>

            {onSwitchToSupport && (
              <button
                type="button"
                onClick={onSwitchToSupport}
                className="px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium text-[#23221F] bg-white border border-[#DDD8CE] hover:bg-[#F4F1EA] transition-colors cursor-pointer"
              >
                Support Options
              </button>
            )}

            <button
              type="button"
              onClick={handleSyncUneditedFromCase}
              title="Sync unedited sections with latest case details (preserves your manual edits)"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold text-[#004741] bg-[#E6F3F0] hover:bg-[#DCECE9] border border-[#005C55]/20 transition-colors cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Sync Unedited Info</span>
            </button>
          </div>
        </div>

        {/* 4-Stage Guided Progress Indicator */}
        <ol className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#DDD8CE]/70">
          {progressSteps.map((step) => {
            const done = activeStage > step.num;
            const current = activeStage === step.num;
            return (
              <li
                key={step.num}
                className={`rounded-lg border px-3.5 py-2.5 flex items-center gap-2.5 ${
                  current
                    ? "bg-[#E6F3F0] border-[#005C55]/25 text-[#23221F]"
                    : done
                    ? "bg-[#F4F1EA] border-[#DDD8CE] text-[#004741]"
                    : "bg-[#FAF8F5] border-[#DDD8CE] text-[#57554E]"
                }`}
              >
                <span
                  className={`h-6 w-6 rounded-full font-ui-mono text-xs font-medium flex items-center justify-center flex-shrink-0 ${
                    current || done
                      ? "bg-[#005C55] text-white"
                      : "bg-[#EAE6DD] text-[#57554E]"
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : step.num}
                </span>
                <span className="text-xs font-semibold leading-tight">
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Missing / Unconfirmed Details Panel */}
      {(missingItems.length > 0 || readiness.unresolvedMarkersCount > 0) && (
        <section
          aria-label="Details requiring confirmation"
          className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-6 space-y-4 print:hidden"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-[#794225] flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-editorial text-base sm:text-lg font-normal text-[#23221F]">
                Completeness Overview ({readiness.unresolvedMarkersCount}{" "}
                placeholder{readiness.unresolvedMarkersCount === 1 ? "" : "s"}{" "}
                in draft)
              </h3>
              <p className="text-xs sm:text-sm text-[#57554E]">
                Tracewise never invents dates, amounts, identifiers, or legal conclusions. You can still export and submit even if some details are unknown — review highlighted gaps below before filing.
              </p>
            </div>
          </div>

          {missingItems.some((m) => m.importance === "important") && (
            <div className="space-y-2">
              <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#794225] block">
                Important Incident Details ({readiness.importantMissingCount})
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {missingItems
                  .filter((m) => m.importance === "important")
                  .map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg bg-[#F6ECE6]/60 border border-[#794225]/20 p-3 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <span className="text-xs font-semibold text-[#23221F] block">
                          {item.label}{" "}
                          <span className="font-normal text-[#794225]">
                            ({item.status})
                          </span>
                        </span>
                        <p className="text-xs text-[#57554E]">{item.guidance}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => jumpToSection(item.sectionKey)}
                        className="text-xs font-semibold text-[#005C55] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Go to section
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {missingItems.some((m) => m.importance === "optional") && (
            <div className="space-y-2">
              <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#57554E] block">
                Optional Details / Fill Offline ({readiness.optionalMissingCount})
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {missingItems
                  .filter((m) => m.importance === "optional")
                  .map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg bg-[#FAF8F5] border border-[#DDD8CE] p-3 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <span className="text-xs font-semibold text-[#23221F] block">
                          {item.label}{" "}
                          <span className="font-normal text-[#57554E]">
                            ({item.status})
                          </span>
                        </span>
                        <p className="text-xs text-[#57554E]">{item.guidance}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => jumpToSection(item.sectionKey)}
                        className="text-xs font-semibold text-[#005C55] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Go to section
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Notification when source case changed after user edited sections */}
      {changedSourceSections.length > 0 && (
        <div
          role="status"
          className="rounded-xl bg-[#E6F3F0] border border-[#005C55]/25 p-4 sm:p-5 flex items-start gap-3 print:hidden"
        >
          <AlertCircle className="h-5 w-5 text-[#005C55] flex-shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs sm:text-sm text-[#57554E]">
            <p className="font-semibold text-[#23221F]">
              Source case details changed after you edited{" "}
              {changedSourceSections.length} section
              {changedSourceSections.length === 1 ? "" : "s"}
            </p>
            <p>
              Your manual edits were preserved safely and were not overwritten. Use{" "}
              <strong className="text-[#23221F]">Sync with latest case</strong> inside those sections if you want to pull the new case details.
            </p>
          </div>
        </div>
      )}

      {/* Main Editable Document Sheet */}
      <section
        aria-label="Editable complaint document"
        className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm overflow-hidden divide-y divide-[#DDD8CE]"
      >
        <div className="px-6 py-4 bg-[#FAF8F5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#005C55]" />
            <span className="font-editorial text-base font-normal text-[#23221F]">
              Formal Complaint Letter ({activeSectionMeta.length} Tailored Letter Sections)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs print:hidden">
            <button
              type="button"
              onClick={() => setDocumentMode("edit")}
              className={`px-3 py-1.5 rounded-md font-semibold border transition-colors cursor-pointer ${
                documentMode === "edit"
                  ? "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25"
                  : "bg-white text-[#57554E] border-[#DDD8CE] hover:text-[#23221F]"
              }`}
            >
              Edit Letter Sections
            </button>
            <button
              type="button"
              onClick={() => setDocumentMode("preview")}
              className={`px-3 py-1.5 rounded-md font-semibold border transition-colors cursor-pointer ${
                documentMode === "preview"
                  ? "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25"
                  : "bg-white text-[#57554E] border-[#DDD8CE] hover:text-[#23221F]"
              }`}
            >
              Preview Formal Letter
            </button>
          </div>
        </div>

        {documentMode === "preview" ? (
          <div className="p-6 sm:p-8 bg-white space-y-4">
            <pre className="whitespace-pre-wrap font-sans text-sm text-[#23221F] leading-relaxed bg-[#FAF8F5] border border-[#DDD8CE] rounded-xl p-5 sm:p-6">
              {formatComplaintPlainText(draft, caseItem)}
            </pre>
          </div>
        ) : (
          activeSectionMeta.map((meta, index) => {
            const value = draft.sections[meta.key] ?? "";
            const isEdited = draft.editedFields.includes(meta.key);
            const isConfirmed = draft.confirmedFields.includes(meta.key);
            const hasUnresolvedMarker = /\[(To confirm|Missing):/i.test(value);
            const sourceChangedForSection = changedSourceSections.includes(
              meta.key
            );

            let originBadge = {
              label: "Generated from Intake",
              className: "bg-[#F4F1EA] text-[#57554E] border-[#DDD8CE]",
            };
            if (hasUnresolvedMarker) {
              originBadge = {
                label: "Needs Confirmation",
                className: "bg-[#F6ECE6] text-[#794225] border-[#794225]/25",
              };
            } else if (isEdited || isConfirmed) {
              originBadge = {
                label: isEdited ? "User Edited" : "User Confirmed",
                className: "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25",
              };
            }

            return (
              <div
                key={meta.key}
                id={`draft-section-${meta.key}`}
                className={`p-6 space-y-3 ${
                  isEdited || isConfirmed
                    ? "bg-white"
                    : hasUnresolvedMarker
                    ? "bg-[#FAF8F5]/70"
                    : "bg-white"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label
                        htmlFor={`input-${meta.key}`}
                        className="text-sm sm:text-base font-semibold text-[#23221F]"
                      >
                        {index + 1}. {meta.title}
                      </label>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-ui-mono text-[10px] font-medium border ${originBadge.className}`}
                      >
                        {originBadge.label}
                      </span>
                      {sourceChangedForSection && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full font-ui-mono text-[10px] font-medium bg-[#E6F3F0] text-[#004741] border border-[#005C55]/25">
                          Source case updated — edit preserved
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#57554E]">{meta.helper}</p>
                  </div>

                  <div className="flex items-center gap-2 print:hidden flex-shrink-0">
                    {(isEdited || sourceChangedForSection) && (
                      <button
                        type="button"
                        onClick={() => handleResetSection(meta.key)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-[#57554E] hover:text-[#23221F] hover:bg-[#F4F1EA] transition-colors cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>
                          {sourceChangedForSection
                            ? "Sync with latest case"
                            : "Reset"}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleToggleConfirmSection(meta.key)}
                      disabled={hasUnresolvedMarker}
                      title={
                        hasUnresolvedMarker
                          ? "Replace [To confirm: ...] or [Missing: ...] before confirming"
                          : "Mark this section as verified by you"
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                        hasUnresolvedMarker
                          ? "bg-[#EAE6DD] text-[#74736A] border-[#DDD8CE] cursor-not-allowed"
                          : isConfirmed
                          ? "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25 cursor-pointer"
                          : "bg-white text-[#005C55] border-[#DDD8CE] hover:bg-[#F4F1EA] cursor-pointer"
                      }`}
                    >
                      <Check className="h-3 w-3" />
                      <span>{isConfirmed ? "Confirmed" : "Confirm"}</span>
                    </button>
                  </div>
                </div>

                {meta.key === "subject" ? (
                  <input
                    id={`input-${meta.key}`}
                    type="text"
                    value={value}
                    onChange={(e) =>
                      handleSectionChange(meta.key, e.target.value)
                    }
                    className={`w-full rounded-md px-4 py-2.5 text-sm font-medium text-[#23221F] outline-none border transition focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 ${
                      isEdited || isConfirmed
                        ? "bg-white border-[#005C55]/40"
                        : "bg-[#FAF8F5] border-[#DDD8CE] focus:bg-white"
                    }`}
                  />
                ) : (
                  <textarea
                    id={`input-${meta.key}`}
                    rows={meta.rows}
                    value={value}
                    onChange={(e) =>
                      handleSectionChange(meta.key, e.target.value)
                    }
                    className={`w-full rounded-md px-4 py-3 text-sm text-[#23221F] leading-relaxed outline-none border transition focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 ${
                      isEdited || isConfirmed
                        ? "bg-white border-[#005C55]/40"
                        : "bg-[#FAF8F5] border-[#DDD8CE] focus:bg-white"
                    }`}
                  />
                )}
              </div>
            );
          })
        )}
      </section>

      {/* Completeness / Readiness Review + Export & Official Filing Handoff */}
      <section
        aria-label="Readiness review and official filing handoff"
        className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm overflow-hidden divide-y divide-[#DDD8CE] print:hidden"
      >
        <div className="p-6 sm:p-7 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h3 className="font-editorial text-lg sm:text-xl font-normal text-[#23221F]">
                Completeness &amp; Readiness Review
              </h3>
              <p className="text-xs sm:text-sm text-[#57554E]">
                Review this checklist before copying or downloading your complaint draft.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleSetStatus(
                    draft.status === "Reviewed" ? "Draft" : "Reviewed"
                  )
                }
                className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
                  draft.status === "Reviewed"
                    ? "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25"
                    : "bg-white text-[#23221F] border-[#DDD8CE] hover:bg-[#F4F1EA]"
                }`}
              >
                {draft.status === "Reviewed"
                  ? "Marked as Reviewed"
                  : "Mark as Reviewed"}
              </button>
            </div>
          </div>

          <ul className="space-y-2.5">
            {readiness.checks.map((chk) => (
              <li
                key={chk.id}
                className="flex items-start gap-2.5 text-xs sm:text-sm"
              >
                {chk.passed ? (
                  <CheckCircle2 className="h-4 w-4 text-[#005C55] flex-shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-[#794225] flex-shrink-0 mt-0.5" />
                )}
                <div>
                  <span className="font-semibold text-[#23221F]">
                    {chk.label}
                  </span>
                  <span className="text-[#57554E]"> — {chk.detail}</span>
                </div>
              </li>
            ))}
          </ul>

          {/* Privacy Warning */}
          <div className="rounded-xl bg-[#E6F3F0] border border-[#005C55]/20 p-4 flex items-start gap-3 text-xs sm:text-sm text-[#57554E]">
            <LockKeyhole className="h-4 w-4 text-[#005C55] flex-shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="font-semibold text-[#23221F]">
                Privacy check:
              </strong>{" "}
              Never include passwords, PINs, OTPs, CVVs, or full banking credentials in your complaint document.
            </p>
          </div>
        </div>

        {/* Export Actions + Final Official Filing Handoff */}
        <div className="p-6 sm:p-7 bg-[#FAF8F5] space-y-5">
          {pendingIncompleteExport && (
            <div
              role="alertdialog"
              aria-label="Confirm exporting draft with unresolved placeholders"
              className="rounded-xl bg-white border border-[#794225]/30 p-4 space-y-3"
            >
              <p className="text-xs sm:text-sm font-semibold text-[#23221F]">
                Unresolved placeholders remain ({readiness.unresolvedMarkersCount})
              </p>
              <p className="text-xs sm:text-sm text-[#57554E]">
                This draft still contains [To confirm: ...] or [Missing: ...] markers. Complete them in the document above before official filing, or export now clearly labeled as containing unconfirmed details.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingIncompleteExport(null)}
                  className="px-3.5 py-1.5 rounded-md text-xs font-medium text-[#23221F] bg-white border border-[#DDD8CE] hover:bg-[#F4F1EA] cursor-pointer"
                >
                  Return &amp; Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (pendingIncompleteExport === "copy") void executeCopy();
                    else if (pendingIncompleteExport === "pdf") void executePdf();
                    else executePrint();
                  }}
                  className="px-3.5 py-1.5 rounded-md text-xs font-semibold text-white bg-[#005C55] hover:bg-[#004741] cursor-pointer"
                >
                  Export Working Draft with Unconfirmed Notice
                </button>
              </div>
            </div>
          )}

          {pdfError && (
            <div className="rounded-lg bg-[#FDF2F2] border border-[#BA1A1A]/30 px-4 py-3 text-xs sm:text-sm text-[#BA1A1A]">
              {pdfError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleCopyComplaint}
              disabled={readiness.sensitivePatternDetected}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-semibold text-[#23221F] bg-white hover:bg-[#F4F1EA] border border-[#DDD8CE] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-[#005C55]" />
                  <span>Complaint Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-[#005C55]" />
                  <span>Copy Complaint</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={readiness.sensitivePatternDetected || exportingPdf}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] disabled:bg-[#EAE6DD] disabled:text-[#74736A] disabled:cursor-not-allowed shadow-sm transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>{exportingPdf ? "Preparing PDF..." : "Download as PDF"}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={readiness.sensitivePatternDetected}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium text-[#57554E] hover:text-[#23221F] bg-white hover:bg-[#F4F1EA] border border-[#DDD8CE] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>Print View</span>
            </button>
          </div>

          {/* Independent Official Filing Handoff */}
          <div className="rounded-xl bg-white border border-[#DDD8CE] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <h4 className="font-editorial text-lg font-normal text-[#23221F]">
                Ready to submit independently?
              </h4>
              <p className="text-xs sm:text-sm text-[#57554E] leading-relaxed max-w-2xl">
                Tracewise prepares this draft for your review only—it does not file complaints or connect to government portals automatically. Submit your verified details directly on India’s National Cyber Crime Reporting Portal.
              </p>
              {financial && (
                <p className="text-xs font-medium text-[#005C55] inline-flex items-center gap-1.5 pt-0.5">
                  <PhoneCall className="h-3.5 w-3.5" />
                  <span>
                    For urgent financial cyber fraud in India, also call helpline 1930 immediately.
                  </span>
                </p>
              )}
            </div>

            <a
              href="https://cybercrime.gov.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] shadow-sm transition-colors flex-shrink-0"
            >
              <span>Go to cybercrime.gov.in</span>
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
};
