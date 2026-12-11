"use client";

import React, { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  FolderCheck,
  Info,
  LockKeyhole,
  PhoneCall,
  Printer,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { AttachedEvidenceFile, IntakeFormData } from "@/types/intake";
import {
  AssessmentReviewData,
  countCompletedProtectionActions,
  getCasesServerSnapshot,
  getFollowUpsServerSnapshot,
  getProtectionProgressServerSnapshot,
  loadCases,
  loadFollowUps,
  loadProtectionProgress,
  subscribeToCases,
  subscribeToFollowUps,
  subscribeToProtectionProgress,
  updateStoredCase,
  upsertBackendCase,
} from "@/lib/caseSessionStore";
import { useAuth } from "@/components/auth/AuthProvider";
import { ApiError } from "@/services/apiClient";
import {
  backendAssessmentToReviewData,
  buildAssessmentUpsertPayload,
  caseService,
} from "@/services/caseService";
import {
  extractStructuredDetails,
  extractSuspectedDetails,
  isFinancialContextForData,
} from "@/lib/discoveryEngine";
import { buildProtectionPlan } from "@/lib/protectionEngine";
import {
  buildIncidentIntelligenceAssessment,
  ConsequenceLevel,
  formatIntelligenceAssessmentText,
  RiskSeverityLevel,
} from "@/lib/incidentIntelligenceEngine";
import { downloadIntelligenceReportPdf } from "@/lib/pdfExport";
import { EvidenceUploader } from "@/components/intake/EvidenceUploader";
import { PrivacyReminder } from "@/components/intake/PrivacyReminder";

interface IncidentReportViewProps {
  data: IntakeFormData;
  updateData: (fields: Partial<IntakeFormData>) => void;
  onBackToWorkspace: () => void;
  caseId?: string;
  caseTitle?: string;
  assessmentReview?: AssessmentReviewData;
  onReviewSaved?: (review: AssessmentReviewData) => void;
  backLabel?: string;
  workspaceEditLabel?: string;
  reportTitle?: string;
  showReturnOverview?: boolean;
  protectionHref?: string;
  complaintHref?: string;
}

const SEVERITY_BADGE_MAP: Record<RiskSeverityLevel, string> = {
  Critical: "bg-[#FDF2F2] text-[#BA1A1A] border-[#BA1A1A]/30",
  High: "bg-[#F6ECE6] text-[#794225] border-[#794225]/25",
  Moderate: "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25",
  Low: "bg-[#EAE6DD] text-[#57554E] border-[#DDD8CE]",
};

const CONSEQUENCE_BADGE_MAP: Record<ConsequenceLevel, string> = {
  Elevated: "bg-[#F6ECE6] text-[#794225] border-[#794225]/25",
  "Possible / Unconfirmed": "bg-[#EAE6DD] text-[#57554E] border-[#DDD8CE]",
  "Not Currently Indicated": "bg-white text-[#74736A] border-[#DDD8CE]",
};

export const IncidentReportView: React.FC<IncidentReportViewProps> = ({
  data,
  updateData,
  onBackToWorkspace,
  caseId,
  caseTitle,
  assessmentReview,
  onReviewSaved,
  backLabel = "Back to Workspace",
  workspaceEditLabel = "Edit Details in Workspace",
  reportTitle = "Incident Assessment & Recovery Report",
  showReturnOverview = true,
  protectionHref,
  complaintHref,
}) => {
  const { user, configured } = useAuth();
  const storageMode: "account" | "local" =
    configured && user ? "account" : "local";

  const [copied, setCopied] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [editingDescription, setEditingDescription] = useState(false);
  const [draftDescription, setDraftDescription] = useState(data.description);
  const [editingReviewNote, setEditingReviewNote] = useState(false);
  const [savingReview, setSavingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSavedNotice, setReviewSavedNotice] = useState(false);
  const [showDetailedAnalysis, setShowDetailedAnalysis] = useState(false);
  const [liveBackendEvidence, setLiveBackendEvidence] = useState<{
    caseId: string;
    files: AttachedEvidenceFile[];
  } | null>(null);

  const cases = useSyncExternalStore(
    subscribeToCases,
    loadCases,
    getCasesServerSnapshot
  );
  const protectionProgress = useSyncExternalStore(
    subscribeToProtectionProgress,
    loadProtectionProgress,
    getProtectionProgressServerSnapshot
  );
  const followUps = useSyncExternalStore(
    subscribeToFollowUps,
    loadFollowUps,
    getFollowUpsServerSnapshot
  );

  const storedCase = useMemo(
    () => (caseId ? cases.find((c) => c.id === caseId) : undefined),
    [cases, caseId]
  );

  const effectiveEvidenceFiles = useMemo(() => {
    if (
      storageMode === "account" &&
      caseId &&
      liveBackendEvidence &&
      liveBackendEvidence.caseId === caseId
    ) {
      return liveBackendEvidence.files;
    }
    return data.evidenceFiles;
  }, [storageMode, caseId, liveBackendEvidence, data.evidenceFiles]);

  const [localReview, setLocalReview] = useState<AssessmentReviewData | undefined>(
    undefined
  );
  const activeReview = localReview ?? assessmentReview ?? storedCase?.assessmentReview;
  const [noteInput, setNoteInput] = useState<string>(
    activeReview?.executiveSummaryNote ?? ""
  );

  const basePlanRecommendations = useMemo(
    () =>
      buildProtectionPlan(data, {
        storageMode,
        evidenceFilesOverride: effectiveEvidenceFiles,
      }).recommendations,
    [data, storageMode, effectiveEvidenceFiles]
  );

  const completedProtectionCount = useMemo(
    () =>
      countCompletedProtectionActions(
        caseId,
        basePlanRecommendations.map((r) => r.id),
        protectionProgress,
        followUps
      ),
    [caseId, basePlanRecommendations, protectionProgress, followUps]
  );

  const resolvedCaseTitle = caseTitle?.trim() || storedCase?.title?.trim();

  const assessment = useMemo(
    () =>
      buildIncidentIntelligenceAssessment(data, {
        protectionCompletedCount: completedProtectionCount,
        protectionTotalCount: basePlanRecommendations.length,
        storageMode,
        evidenceFilesOverride: effectiveEvidenceFiles,
        caseTitle: resolvedCaseTitle,
      }),
    [
      data,
      completedProtectionCount,
      basePlanRecommendations.length,
      storageMode,
      effectiveEvidenceFiles,
      resolvedCaseTitle,
    ]
  );

  const confirmedDetails = useMemo(() => extractStructuredDetails(data), [data]);
  const suspectedNarrativeDetails = useMemo(
    () => extractSuspectedDetails(data),
    [data]
  );
  const coreMissingFacts = useMemo(
    () =>
      assessment.remainingUncertainties.missingFacts.filter(
        (m) => !m.isOptional && !m.isSkipped
      ),
    [assessment.remainingUncertainties.missingFacts]
  );
  const optionalOrSkippedFacts = useMemo(
    () =>
      assessment.remainingUncertainties.missingFacts.filter(
        (m) => m.isOptional || m.isSkipped
      ),
    [assessment.remainingUncertainties.missingFacts]
  );
  const relevantConsequences = useMemo(() => {
    const elevatedOrPossible = assessment.consequences.filter(
      (c) => c.level !== "Not Currently Indicated"
    );
    return elevatedOrPossible.length > 0
      ? elevatedOrPossible
      : assessment.consequences.slice(0, 2);
  }, [assessment.consequences]);

  const isFinancial = isFinancialContextForData(data);
  const progressPercent =
    assessment.scoring.protectiveProgress.totalCount > 0
      ? Math.round(
          (assessment.scoring.protectiveProgress.completedCount /
            assessment.scoring.protectiveProgress.totalCount) *
            100
        )
      : 0;

  const handleCopyReport = async () => {
    try {
      const reviewState = activeReview
        ? {
            caseId: caseId ?? "session",
            executiveSummaryNote: activeReview.executiveSummaryNote,
            complainantContextNote: activeReview.complainantContextNote,
            reviewedByUser: Boolean(activeReview.reviewed),
            lastUpdatedAt: activeReview.updatedAt,
          }
        : undefined;
      await navigator.clipboard.writeText(
        formatIntelligenceAssessmentText(data, {
          protectionCompletedCount: completedProtectionCount,
          protectionTotalCount: basePlanRecommendations.length,
          storageMode,
          evidenceFilesOverride: effectiveEvidenceFiles,
          caseTitle: assessment.caseTitle,
          reviewState,
        })
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleDownloadPdf = async () => {
    setPdfError(null);
    setExportingPdf(true);
    try {
      await downloadIntelligenceReportPdf(data, {
        caseTitle: assessment.caseTitle,
        caseId: caseId ?? storedCase?.id,
        protectionCompletedCount: completedProtectionCount,
        protectionTotalCount: basePlanRecommendations.length,
        storageMode,
        evidenceFilesOverride: effectiveEvidenceFiles,
        reviewState: activeReview,
      });
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : "Unable to generate PDF in this browser."
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleSaveDescription = () => {
    if (draftDescription.trim().length >= 10) {
      updateData({ description: draftDescription });
      setEditingDescription(false);
    }
  };

  const handleSaveReviewNote = async () => {
    const nextReview: AssessmentReviewData = {
      executiveSummaryNote: noteInput.trim() || undefined,
      reviewed: true,
      updatedAt: new Date().toISOString(),
    };

    if (configured && user && caseId) {
      setSavingReview(true);
      setReviewError(null);
      try {
        const saved = await caseService.upsertAssessment(
          caseId,
          buildAssessmentUpsertPayload(data, nextReview, {
            protectionCompletedCount: completedProtectionCount,
            protectionTotalCount: basePlanRecommendations.length,
            storageMode,
            caseTitle: assessment.caseTitle,
          })
        );
        const mappedReview = backendAssessmentToReviewData(saved);
        setLocalReview(mappedReview);
        if (storedCase) {
          upsertBackendCase(user.id, {
            ...storedCase,
            assessmentReview: mappedReview,
          });
        }
        onReviewSaved?.(mappedReview);
        setEditingReviewNote(false);
        setReviewSavedNotice(true);
        setTimeout(() => setReviewSavedNotice(false), 3000);
      } catch (err) {
        const status = err instanceof ApiError ? err.status : null;
        setReviewError(
          status === 401
            ? "Your session expired. Sign in again to save your assessment note."
            : err instanceof Error && err.message
            ? err.message
            : "Could not save assessment note."
        );
      } finally {
        setSavingReview(false);
      }
      return;
    }

    if (caseId && storedCase) {
      updateStoredCase(caseId, { assessmentReview: nextReview });
    } else {
      setLocalReview(nextReview);
    }
    onReviewSaved?.(nextReview);
    setEditingReviewNote(false);
  };

  return (
    <section
      aria-label="Incident Assessment and Recovery Report"
      className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm overflow-hidden print:border-0 print:shadow-none"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-[#DDD8CE] flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:px-0">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E6F3F0] border border-[#005C55]/20 text-[#004741] font-ui-mono text-[11px] font-medium">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#005C55]" />
              <span>Category: {assessment.categoryTitle}</span>
            </div>
            {assessment.classification.specificPattern !== assessment.categoryTitle && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#F4F1EA] border border-[#DDD8CE] text-[#57554E] font-ui-mono text-[11px] font-medium">
                Pattern: {assessment.classification.specificPattern}
              </span>
            )}
          </div>
          <h1 className="font-editorial text-2xl sm:text-[1.75rem] font-normal tracking-tight text-[#23221F]">
            {reportTitle}
          </h1>
          {showReturnOverview && (
            <p className="text-xs font-semibold text-[#005C55]">
              Case: {assessment.caseTitle}
            </p>
          )}
          <p className="text-xs sm:text-sm text-[#57554E] max-w-2xl leading-relaxed">
            Clear next steps, recorded incident facts, evidence status, and official reporting options based on your answers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden flex-shrink-0">
          <button
            type="button"
            onClick={handleCopyReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs sm:text-sm font-medium text-[#23221F] bg-white border border-[#DDD8CE] hover:bg-[#F4F1EA] transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-[#005C55]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-[#005C55]" />
                <span>Copy Report</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={exportingPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>{exportingPdf ? "Generating PDF..." : "Download PDF"}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs sm:text-sm font-medium text-[#23221F] bg-white border border-[#DDD8CE] hover:bg-[#F4F1EA] transition-colors cursor-pointer"
          >
            <Printer className="h-4 w-4 text-[#005C55]" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {pdfError && (
        <div className="px-6 py-3 bg-[#FDF2F2] border-b border-[#BA1A1A]/30 text-xs sm:text-sm text-[#BA1A1A] print:hidden">
          {pdfError}
        </div>
      )}

      {/* Body — Victim-First Hierarchy (Sections 1 to 8) */}
      <div className="divide-y divide-[#DDD8CE]">
        {/* 1. Immediate Actions */}
        <section aria-labelledby="section-immediate-actions" className="p-6 space-y-4 print:px-0">
          <div className="space-y-1">
            <h2
              id="section-immediate-actions"
              className="font-editorial text-lg sm:text-xl font-normal text-[#23221F] flex items-center gap-2"
            >
              <ShieldAlert className="h-4 w-4 text-[#005C55]" />
              <span>1. Immediate Actions</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#57554E]">
              Start with these priority steps tailored to this {assessment.categoryTitle.toLowerCase()} incident.
            </p>
          </div>

          <ol className="space-y-2.5">
            {assessment.protectionPlan.recommendations.map((rec, idx) => (
              <li
                key={rec.id}
                className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs sm:text-sm font-semibold text-[#23221F]">
                      Step {idx + 1}: {rec.title}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-ui-mono text-[10px] font-medium border ${
                        rec.priority === "Immediate"
                          ? "bg-[#F6ECE6] text-[#794225] border-[#794225]/25"
                          : rec.priority === "Important"
                          ? "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25"
                          : "bg-white text-[#57554E] border-[#DDD8CE]"
                      }`}
                    >
                      {rec.priority === "Preventive"
                        ? "Optional Precaution"
                        : rec.priority}
                    </span>
                  </div>
                  {rec.officialLink && (
                    <a
                      href={rec.officialLink.href}
                      target={rec.officialLink.href.startsWith("http") ? "_blank" : undefined}
                      rel={
                        rec.officialLink.href.startsWith("http")
                          ? "noopener noreferrer"
                          : undefined
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#005C55] hover:underline print:hidden"
                    >
                      <span>{rec.officialLink.label}</span>
                      {rec.officialLink.href.startsWith("http") && (
                        <ExternalLink className="h-3 w-3" />
                      )}
                    </a>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-[#57554E] leading-relaxed">
                  {rec.description}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* 2. What Happened */}
        <section aria-labelledby="section-what-happened" className="p-6 space-y-4 print:px-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="section-what-happened"
              className="font-editorial text-lg sm:text-xl font-normal text-[#23221F] flex items-center gap-2"
            >
              <FileText className="h-4 w-4 text-[#005C55]" />
              <span>2. What Happened</span>
            </h2>
            <div className="flex items-center gap-3 print:hidden">
              <button
                type="button"
                onClick={() => {
                  setNoteInput(activeReview?.executiveSummaryNote ?? "");
                  setEditingReviewNote((prev) => !prev);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#005C55] hover:text-[#004741] cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>
                  {editingReviewNote ? "Close Note" : "Add / Edit Reviewer Note"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftDescription(data.description);
                  setEditingDescription((prev) => !prev);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#57554E] hover:text-[#23221F] cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>{editingDescription ? "Close Narrative" : "Edit Narrative"}</span>
              </button>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#F4F1EA]/70 border border-[#DDD8CE] text-sm text-[#23221F] leading-relaxed">
            {assessment.executiveSummary}
          </div>

          {activeReview?.executiveSummaryNote && !editingReviewNote && (
            <div className="p-4 rounded-xl bg-[#E6F3F0] border border-[#005C55]/20 space-y-1">
              <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#004741] block">
                Your Note
              </span>
              <p className="text-sm text-[#23221F] whitespace-pre-wrap leading-relaxed">
                {activeReview.executiveSummaryNote}
              </p>
            </div>
          )}

          {reviewSavedNotice && !editingReviewNote && (
            <div className="px-3 py-2 rounded-lg bg-[#E6F3F0] border border-[#005C55]/25 text-xs font-medium text-[#004741] print:hidden">
              Note saved.
            </div>
          )}

          {editingReviewNote && (
            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-2.5 print:hidden">
              <label
                htmlFor="assessment-reviewer-note"
                className="text-xs font-semibold text-[#23221F] block"
              >
                Personal Context Note (Included in PDF &amp; Copy Export)
              </label>
              <textarea
                id="assessment-reviewer-note"
                rows={3}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Record bank reference numbers, call dates, or clarifying details..."
                className="w-full rounded-md bg-white border border-[#DDD8CE] focus:border-[#005C55] p-3 text-sm text-[#23221F] outline-none"
              />
              {reviewError && (
                <div className="p-2.5 rounded-md bg-[#FDF2F2] border border-[#BA1A1A]/30 text-xs text-[#BA1A1A]">
                  {reviewError}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={savingReview}
                  onClick={() => {
                    setReviewError(null);
                    setEditingReviewNote(false);
                  }}
                  className="px-3 py-1.5 rounded-md text-xs font-medium text-[#57554E] bg-white border border-[#DDD8CE] hover:bg-[#F4F1EA] cursor-pointer disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingReview}
                  onClick={() => void handleSaveReviewNote()}
                  className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#005C55] text-white hover:bg-[#004741] cursor-pointer disabled:opacity-60"
                >
                  {savingReview
                    ? "Saving Note..."
                    : reviewError
                    ? "Retry Save Note"
                    : "Save Note"}
                </button>
              </div>
            </div>
          )}

          {editingDescription ? (
            <div className="space-y-2 print:hidden">
              <textarea
                rows={4}
                value={draftDescription}
                onChange={(e) => setDraftDescription(e.target.value)}
                className="w-full rounded-md bg-white border border-[#DDD8CE] focus:border-[#005C55] p-3.5 text-sm text-[#23221F] outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#57554E]">
                  Minimum 10 characters required. Updating refreshes the summary without changing your case title.
                </span>
                <button
                  type="button"
                  disabled={draftDescription.trim().length < 10}
                  onClick={handleSaveDescription}
                  className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#005C55] text-white hover:bg-[#004741] disabled:bg-[#EAE6DD] disabled:text-[#74736A] cursor-pointer"
                >
                  Save Narrative Changes
                </button>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-white border border-[#DDD8CE] space-y-1">
              <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#57554E] block">
                Your Recorded Narrative
              </span>
              <p className="text-xs sm:text-sm text-[#57554E] whitespace-pre-wrap leading-relaxed">
                {data.description || "No written narrative supplied yet."}
              </p>
            </div>
          )}
        </section>

        {/* 3. Important Incident Details */}
        <section aria-labelledby="section-incident-details" className="p-6 space-y-4 print:px-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="section-incident-details"
              className="font-editorial text-lg sm:text-xl font-normal text-[#23221F]"
            >
              3. Important Incident Details
            </h2>
            <button
              type="button"
              onClick={onBackToWorkspace}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#005C55] hover:text-[#004741] cursor-pointer print:hidden"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>{workspaceEditLabel}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-white border border-[#DDD8CE] space-y-2.5">
              <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55] block">
                Confirmed Details
              </span>
              {confirmedDetails.length > 0 ? (
                <dl className="space-y-2">
                  {confirmedDetails.map((row) => (
                    <div
                      key={String(row.field)}
                      className="flex flex-col sm:flex-row sm:justify-between gap-1 text-xs sm:text-sm border-b border-[#DDD8CE]/70 last:border-0 pb-1.5 last:pb-0"
                    >
                      <dt className="text-[#57554E]">{row.label}</dt>
                      <dd className="font-semibold text-[#23221F] sm:text-right">
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-xs sm:text-sm text-[#57554E]">
                  No structured details confirmed yet.
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-3">
              <div className="space-y-1.5">
                <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#794225] block">
                  Suspected, Unconfirmed, or Missing
                </span>
                {assessment.remainingUncertainties.unconfirmedAnswers.length === 0 &&
                  suspectedNarrativeDetails.length === 0 &&
                  coreMissingFacts.length === 0 &&
                  optionalOrSkippedFacts.length === 0 && (
                    <p className="text-xs sm:text-sm text-[#005C55]">
                      All essential details for this incident type have been confirmed.
                    </p>
                  )}

                {(assessment.remainingUncertainties.unconfirmedAnswers.length > 0 ||
                  suspectedNarrativeDetails.length > 0) && (
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[#57554E]">
                    {assessment.remainingUncertainties.unconfirmedAnswers.map((u) => (
                      <li key={u.field}>
                        <strong className="text-[#23221F]">
                          {u.label} (Unconfirmed):
                        </strong>{" "}
                        {u.value}
                      </li>
                    ))}
                    {suspectedNarrativeDetails
                      .filter(
                        (s) =>
                          !assessment.remainingUncertainties.unconfirmedAnswers.some(
                            (u) => u.value === s.value
                          )
                      )
                      .map((s, idx) => (
                        <li key={idx}>
                          <strong className="text-[#23221F]">{s.label}:</strong>{" "}
                          {s.value}
                        </li>
                      ))}
                  </ul>
                )}

                {coreMissingFacts.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[#57554E]">
                    {coreMissingFacts.map((m) => (
                      <li key={m.id}>
                        <strong className="text-[#23221F]">Essential missing:</strong>{" "}
                        {m.label}
                      </li>
                    ))}
                  </ul>
                )}

                {optionalOrSkippedFacts.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[#74736A]">
                    {optionalOrSkippedFacts.map((m) => (
                      <li key={m.id}>
                        <span>{m.isSkipped ? "Skipped:" : "Optional:"}</span>{" "}
                        {m.label}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 4. Risk & Assessment */}
        <section aria-labelledby="section-risk-assessment" className="p-6 space-y-4 print:px-0">
          <div className="space-y-1">
            <h2
              id="section-risk-assessment"
              className="font-editorial text-lg sm:text-xl font-normal text-[#23221F]"
            >
              4. Risk &amp; Assessment
            </h2>
            <p className="text-xs sm:text-sm text-[#57554E]">
              Severity, pattern confidence, completeness, and verification are shown separately with no guessed recovery odds.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-ui-mono text-[10px] font-medium uppercase tracking-wider text-[#57554E]">
                  Risk Severity
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-ui-mono text-[10px] font-medium border ${
                    SEVERITY_BADGE_MAP[assessment.scoring.riskSeverity]
                  }`}
                >
                  {assessment.scoring.riskSeverity}
                </span>
              </div>
              <p className="text-xs text-[#57554E] leading-relaxed">
                {assessment.scoring.riskSummary}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-ui-mono text-[10px] font-medium uppercase tracking-wider text-[#57554E]">
                  Classification Confidence
                </span>
                <span className="px-2 py-0.5 rounded-full font-ui-mono text-[10px] font-medium bg-white border border-[#DDD8CE] text-[#23221F]">
                  {assessment.scoring.assessmentConfidence}
                </span>
              </div>
              <p className="text-xs text-[#57554E] leading-relaxed">
                {assessment.scoring.confidenceSummary}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-ui-mono text-[10px] font-medium uppercase tracking-wider text-[#57554E]">
                  Completeness
                </span>
                <span className="px-2 py-0.5 rounded-full font-ui-mono text-[10px] font-medium bg-white border border-[#DDD8CE] text-[#23221F]">
                  {assessment.scoring.informationCompleteness.level}
                </span>
              </div>
              <p className="text-xs text-[#57554E] leading-relaxed">
                {assessment.scoring.informationCompleteness.summary}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-ui-mono text-[10px] font-medium uppercase tracking-wider text-[#57554E]">
                  Verification
                </span>
                <span className="px-2 py-0.5 rounded-full font-ui-mono text-[10px] font-medium bg-white border border-[#DDD8CE] text-[#23221F]">
                  {assessment.scoring.verificationStatus.label}
                </span>
              </div>
              <p className="text-xs text-[#57554E] leading-relaxed">
                {assessment.scoring.verificationStatus.note}
              </p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-white border border-[#DDD8CE] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#57554E]">
                Containment &amp; Recovery Outlook
              </span>
              <span className="text-xs font-semibold text-[#005C55]">
                {assessment.scoring.recoveryOutlook}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#57554E] leading-relaxed">
              {assessment.scoring.recoveryOutlookReasoning}
            </p>
          </div>
        </section>

        {/* 5. Protection Progress */}
        <section aria-labelledby="section-protection-progress" className="p-6 space-y-3 print:px-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h2
                id="section-protection-progress"
                className="font-editorial text-lg sm:text-xl font-normal text-[#23221F] flex items-center gap-2"
              >
                <ShieldCheck className="h-4 w-4 text-[#005C55]" />
                <span>5. Protection Progress</span>
              </h2>
              <p className="text-xs sm:text-sm text-[#57554E]">
                {assessment.scoring.protectiveProgress.note}
              </p>
            </div>

            {protectionHref && (
              <Link
                href={protectionHref}
                className="inline-flex items-center justify-center px-4 py-2 rounded-md text-xs sm:text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] transition-colors flex-shrink-0 print:hidden"
              >
                Open Protection Checklist
              </Link>
            )}
          </div>

          <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="font-semibold text-[#23221F]">
                {assessment.scoring.protectiveProgress.label}
              </span>
              <span className="font-ui-mono font-medium text-[#005C55] tabular-nums">
                {progressPercent}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#EAE6DD] overflow-hidden">
              <div
                className="h-full bg-[#005C55] transition-all"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </section>

        {/* 6. Evidence & Supporting Information */}
        <section aria-labelledby="section-evidence" className="p-6 space-y-4 print:px-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="section-evidence"
              className="font-editorial text-lg sm:text-xl font-normal text-[#23221F] flex items-center gap-2"
            >
              <FolderCheck className="h-4 w-4 text-[#005C55]" />
              <span>6. Evidence &amp; Supporting Information</span>
            </h2>
            <span className="px-2.5 py-0.5 rounded-full font-ui-mono text-[11px] font-medium bg-[#FAF8F5] border border-[#DDD8CE] text-[#23221F]">
              {assessment.scoring.evidenceStatus.label}
            </span>
          </div>

          <p className="text-xs sm:text-sm text-[#57554E]">
            {assessment.scoring.evidenceStatus.note}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-1.5">
              <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#57554E] block">
                Attached Supporting Files
              </span>
              <ul className="list-disc pl-4 space-y-1 text-xs text-[#57554E]">
                {assessment.evidenceAssessment.preservedItems.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-1.5">
              <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55] block">
                Helpful Records to Keep Ready
              </span>
              <ul className="list-disc pl-4 space-y-1 text-xs text-[#57554E]">
                {assessment.evidenceAssessment.recommendedAdditions.map(
                  (item, idx) => (
                    <li key={idx}>{item}</li>
                  )
                )}
              </ul>
            </div>
          </div>

          <div className="print:hidden">
            <EvidenceUploader
              embedded
              caseId={caseId}
              files={data.evidenceFiles}
              onBackendFilesSynced={(syncedFiles) => {
                if (!caseId) return;
                setLiveBackendEvidence({ caseId, files: syncedFiles });
              }}
              onAddFiles={(newFiles) =>
                updateData({ evidenceFiles: [...data.evidenceFiles, ...newFiles] })
              }
              onRemoveFile={(fileId) =>
                updateData({
                  evidenceFiles: data.evidenceFiles.filter((f) => f.id !== fileId),
                })
              }
            />
          </div>
        </section>

        {/* 7. Official Reporting & Legal Information */}
        <section aria-labelledby="section-official-legal" className="p-6 space-y-4 print:px-0">
          <h2
            id="section-official-legal"
            className="font-editorial text-lg sm:text-xl font-normal text-[#23221F] flex items-center gap-2"
          >
            <Scale className="h-4 w-4 text-[#005C55]" />
            <span>7. Official Reporting &amp; Legal Information</span>
          </h2>

          <div className="rounded-xl bg-[#E6F3F0] border border-[#005C55]/20 p-4 flex items-start gap-3">
            <PhoneCall className="h-5 w-5 text-[#005C55] flex-shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-[#57554E] space-y-1.5">
              <p className="font-semibold text-[#23221F]">
                {isFinancial
                  ? "National Cyber Crime Helpline (1930) & Official Portal"
                  : "National Cyber Crime Reporting Portal (India)"}
              </p>
              <p className="leading-relaxed">
                {isFinancial ? (
                  <>
                    For financial cyber fraud (UPI, bank transfer, or card scams), call{" "}
                    <strong className="text-[#23221F]">1930</strong> immediately and file a complaint at{" "}
                  </>
                ) : (
                  <>
                    To submit an official complaint independently once your details are reviewed, visit{" "}
                  </>
                )}
                <a
                  href="https://cybercrime.gov.in/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#005C55] underline inline-flex items-center gap-1"
                >
                  cybercrime.gov.in
                  <ExternalLink className="h-3 w-3" />
                </a>
                . Suspected scam calls or SMS messages can also be reported at{" "}
                <a
                  href="https://sancharsaathi.gov.in/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#005C55] underline inline-flex items-center gap-1"
                >
                  sancharsaathi.gov.in
                  <ExternalLink className="h-3 w-3" />
                </a>
                .
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {assessment.legalContext.references.map((ref) => (
              <div
                key={ref.id}
                className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs sm:text-sm font-semibold text-[#23221F]">
                    {ref.instrument} — {ref.provision}
                  </p>
                  <span className="font-ui-mono text-[10px] font-medium text-[#74736A]">
                    {ref.effectiveOrDated}
                  </span>
                </div>
                <p className="text-xs text-[#57554E]">{ref.summary}</p>
                <p className="text-xs text-[#57554E]">
                  <strong className="text-[#23221F]">When relevant:</strong>{" "}
                  {ref.applicabilityCondition}
                </p>
                <a
                  href={ref.officialSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#005C55] hover:underline"
                >
                  <span>Source: {ref.officialSourceName}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-[#F4F1EA] border border-[#DDD8CE] p-3.5 text-xs text-[#57554E] flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-[#794225] flex-shrink-0 mt-0.5" />
            <p>{assessment.legalContext.disclaimer}</p>
          </div>
        </section>

        {/* 8. Detailed Technical Analysis (Collapsed by default on screen) */}
        <section aria-labelledby="section-technical-analysis" className="p-6 space-y-4 print:px-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2
                id="section-technical-analysis"
                className="font-editorial text-lg sm:text-xl font-normal text-[#23221F] flex items-center gap-2"
              >
                <Info className="h-4 w-4 text-[#005C55]" />
                <span>8. Detailed Technical Analysis</span>
              </h2>
              <p className="text-xs sm:text-sm text-[#57554E]">
                Pattern basis, technical vectors, hypotheses requiring official verification, and privacy scope.
              </p>
            </div>

            <button
              type="button"
              aria-expanded={showDetailedAnalysis}
              onClick={() => setShowDetailedAnalysis((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold text-[#004741] bg-[#E6F3F0] hover:bg-[#DCECE9] border border-[#005C55]/20 transition-colors cursor-pointer print:hidden"
            >
              <span>
                {showDetailedAnalysis
                  ? "Hide detailed analysis"
                  : "View detailed analysis"}
              </span>
              {showDetailedAnalysis ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          </div>

          <div
            className={
              showDetailedAnalysis
                ? "space-y-5 pt-2"
                : "hidden print:block space-y-5 pt-2"
            }
          >
            {/* Pattern Basis */}
            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-1.5">
              <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#57554E] block">
                Category &amp; Specific Pattern Basis
              </span>
              <p className="text-sm font-semibold text-[#23221F]">
                Category: {assessment.classification.primaryLabel}
                {assessment.classification.specificPattern !==
                  assessment.classification.primaryLabel &&
                  ` — Specific Pattern: ${assessment.classification.specificPattern}`}
              </p>
              <p className="text-xs sm:text-sm text-[#57554E]">
                {assessment.classification.reasoning}
              </p>
              <p className="text-xs text-[#74736A]">
                {assessment.classification.uncertaintyNote}
              </p>
            </div>

            {/* Epistemic Traceability: Confirmed vs Possible vs Unknowns vs External Checks */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-white border border-[#DDD8CE] space-y-2">
                <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55] block">
                  1. Confirmed Facts
                </span>
                <ul className="list-disc pl-4 space-y-1 text-xs text-[#57554E]">
                  {assessment.evidenceTraceability.confirmedFacts.map((item, idx) => (
                    <li key={`cf-${idx}`}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-2">
                <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#794225] block">
                  2. Possible Implications (Neutral — Not Proven Harm)
                </span>
                <ul className="list-disc pl-4 space-y-1 text-xs text-[#57554E]">
                  {assessment.evidenceTraceability.possibleImplications.map(
                    (item, idx) => (
                      <li key={`pi-${idx}`}>{item}</li>
                    )
                  )}
                </ul>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-2">
                <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#57554E] block">
                  3. Unknowns Requiring Clarification
                </span>
                {assessment.evidenceTraceability.unknownsRequiringClarification
                  .length > 0 ? (
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[#57554E]">
                    {assessment.evidenceTraceability.unknownsRequiringClarification.map(
                      (item, idx) => (
                        <li key={`uk-${idx}`}>{item}</li>
                      )
                    )}
                  </ul>
                ) : (
                  <p className="text-xs text-[#005C55]">
                    Key follow-up details have been clarified.
                  </p>
                )}
              </div>

              <div className="p-4 rounded-xl bg-white border border-[#DDD8CE] space-y-2">
                <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#57554E] block">
                  4. External Checks Requiring Platform / Authorities
                </span>
                <ul className="list-disc pl-4 space-y-1 text-xs text-[#57554E]">
                  {assessment.evidenceTraceability.externalChecksRequired.map(
                    (item, idx) => (
                      <li key={`ex-${idx}`}>{item}</li>
                    )
                  )}
                </ul>
              </div>
            </div>

            {/* Reconstruction & Hypotheses */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-white border border-[#DDD8CE] space-y-2.5">
                <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55] block">
                  Known / Confirmed Timeline &amp; Facts
                </span>
                {assessment.reconstruction.knownEvents.length > 0 ? (
                  <ul className="space-y-2">
                    {assessment.reconstruction.knownEvents.map((ev) => (
                      <li
                        key={ev.id}
                        className="text-xs text-[#57554E] border-l-2 border-[#005C55]/30 pl-3"
                      >
                        <span className="font-semibold text-[#23221F] block">
                          {ev.stage}{" "}
                          <span className="font-normal text-[#74736A]">
                            ({ev.sourceLabel})
                          </span>
                        </span>
                        <span>{ev.statement}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#74736A]">
                    No structured timeline or events confirmed yet.
                  </p>
                )}
              </div>

              <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-2.5">
                <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#794225] block">
                  Analytical Hypotheses (Require Official Verification)
                </span>
                <ul className="space-y-2.5">
                  {assessment.reconstruction.hypotheses.map((hyp) => (
                    <li key={hyp.id} className="text-xs text-[#57554E] space-y-0.5">
                      <p className="font-semibold text-[#23221F]">{hyp.title}</p>
                      <p>{hyp.rationale}</p>
                      <p className="text-[#74736A]">
                        <strong className="text-[#23221F]">Needs check:</strong>{" "}
                        {hyp.verificationNeeded}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Technical Attack Surface */}
            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-2">
              <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#57554E] block">
                Technical Attack Surface &amp; Boundary
              </span>
              <p className="text-xs sm:text-sm text-[#23221F]">
                {assessment.technicalImpact.summary}
              </p>
              <ul className="list-disc pl-4 space-y-1 text-xs text-[#57554E]">
                {assessment.technicalImpact.vectors.map((v, idx) => (
                  <li key={idx}>{v}</li>
                ))}
              </ul>
              <p className="text-[11px] text-[#74736A] pt-1">
                {assessment.technicalImpact.forensicBoundary}
              </p>
            </div>

            {/* Risk Drivers & Recovery Constraints */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-white border border-[#DDD8CE] space-y-2">
                <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#57554E] block">
                  Risk Drivers &amp; Supporting Factors
                </span>
                <ul className="list-disc pl-4 space-y-1 text-xs text-[#57554E]">
                  {assessment.scoring.riskFactors.map((factor) => (
                    <li key={factor.id}>
                      <strong className="text-[#23221F]">{factor.label}:</strong>{" "}
                      {factor.reason}
                    </li>
                  ))}
                  {assessment.scoring.favorableFactors.map((item, idx) => (
                    <li key={`fav-${idx}`}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] space-y-2">
                <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#57554E] block">
                  Practical Constraints &amp; External Checks Needed
                </span>
                <ul className="list-disc pl-4 space-y-1 text-xs text-[#57554E]">
                  {assessment.scoring.practicalBarriers.map((item, idx) => (
                    <li key={`bar-${idx}`}>{item}</li>
                  ))}
                  {assessment.remainingUncertainties.requiringExternalReview.map(
                    (q, idx) => (
                      <li key={`ext-${idx}`}>{q}</li>
                    )
                  )}
                </ul>
              </div>
            </div>

            {/* Relevant Consequences (excluding irrelevant 'Not Currently Indicated' cards) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {relevantConsequences.map((dim) => (
                <div
                  key={dim.key}
                  className="p-3.5 rounded-xl bg-white border border-[#DDD8CE] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#23221F]">
                      {dim.title}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-ui-mono text-[10px] font-medium border ${
                        CONSEQUENCE_BADGE_MAP[dim.level]
                      }`}
                    >
                      {dim.level}
                    </span>
                  </div>
                  <p className="text-xs text-[#57554E] leading-relaxed">
                    {dim.assessment}
                  </p>
                </div>
              ))}
            </div>

            {/* Storage Scope, Methodology & Privacy */}
            <div className="p-4 rounded-xl bg-[#E6F3F0] border border-[#005C55]/20 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#23221F]">
                <LockKeyhole className="h-4 w-4 text-[#005C55]" />
                <span>Privacy, Storage Scope &amp; Assessment Method</span>
              </div>
              <ul className="list-disc pl-4 space-y-1 text-xs text-[#57554E]">
                {assessment.limitationsAndPrivacy.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
                <li>{assessment.scoring.methodologyAndLimitations}</li>
              </ul>
            </div>

            <PrivacyReminder />
          </div>
        </section>
      </div>

      {/* Footer Navigation */}
      <div className="px-6 py-4 bg-[#FAF8F5] border-t border-[#DDD8CE] flex flex-col sm:flex-row items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={onBackToWorkspace}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium text-[#23221F] bg-white border border-[#DDD8CE] hover:bg-[#F4F1EA] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{backLabel}</span>
        </button>

        <div className="w-full sm:w-auto flex flex-col sm:flex-row items-center gap-2.5">
          {showReturnOverview && (
            <Link
              href="/"
              className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 rounded-md text-sm font-medium text-[#23221F] bg-white border border-[#DDD8CE] hover:bg-[#F4F1EA] transition-colors"
            >
              Return to Overview
            </Link>
          )}

          {complaintHref && (
            <Link
              href={complaintHref}
              className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 rounded-md text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] transition-colors"
            >
              Prepare Formal Complaint Letter
            </Link>
          )}
        </div>
      </div>
    </section>
  );
};
