"use client";

import React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Clock,
  Loader2,
  RefreshCw,
} from "lucide-react";
import {
  AssessmentReviewData,
  CaseStatus,
  CyberXCase,
} from "@/lib/caseSessionStore";
import { deriveConciseCaseTitle, getCategoryMeta } from "@/lib/discoveryEngine";
import { IntakeFormData } from "@/types/intake";
import { IncidentReportView } from "@/components/discovery/IncidentReportView";

interface CaseDetailViewProps {
  caseItem: CyberXCase;
  onBack: () => void;
  onUpdateData: (caseId: string, fields: Partial<IntakeFormData>) => void;
  onUpdateStatus: (caseId: string, status: CaseStatus) => void;
  updatingCase?: boolean;
  caseUpdateError?: string | null;
  onRetryUpdate?: () => void;
  onReviewSaved?: (caseId: string, review: AssessmentReviewData) => void;
}

export const CaseDetailView: React.FC<CaseDetailViewProps> = ({
  caseItem,
  onBack,
  onUpdateData,
  onUpdateStatus,
  updatingCase = false,
  caseUpdateError = null,
  onRetryUpdate,
  onReviewSaved,
}) => {
  const categoryMeta = getCategoryMeta(caseItem.data.category);
  const categoryLabel = categoryMeta?.title || "Uncategorized";
  const specificPattern = deriveConciseCaseTitle(caseItem.data);

  const formatTimestamp = (iso: string) => {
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

  return (
    <div className="space-y-6">
      {/* Top Bar: Back + Title + Status Control & Module Actions */}
      <div className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:border-0 print:shadow-none print:p-0">
        <div className="space-y-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#005C55] hover:text-[#004741] cursor-pointer print:hidden"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to All Cases</span>
          </button>

          <h2 className="font-editorial text-2xl sm:text-[1.75rem] font-normal text-[#23221F] break-words">
            {caseItem.title}
          </h2>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#57554E]">
            <span className="font-semibold text-[#005C55]">
              Category: {categoryLabel}
            </span>
            {specificPattern !== categoryLabel && (
              <span className="font-medium text-[#4F645D]">
                Pattern: {specificPattern}
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-[#74736A]" />
              Created {formatTimestamp(caseItem.createdAt)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-[#74736A]" />
              Updated {formatTimestamp(caseItem.updatedAt)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0 print:hidden">
          <div className="flex items-center gap-2">
            <label
              htmlFor="case-status-select"
              className="text-xs font-medium text-[#57554E]"
            >
              Status:
            </label>
            <select
              id="case-status-select"
              value={caseItem.status}
              disabled={updatingCase}
              onChange={(e) =>
                onUpdateStatus(caseItem.id, e.target.value as CaseStatus)
              }
              className="rounded-md bg-[#FAF8F5] border border-[#DDD8CE] px-3 py-2 text-xs sm:text-sm font-semibold text-[#23221F] outline-none focus:border-[#005C55] cursor-pointer disabled:opacity-60"
            >
              <option value="Active">Active</option>
              <option value="Under Review">Under Review</option>
              <option value="Resolved">Resolved</option>
            </select>
            {updatingCase && (
              <span className="inline-flex items-center gap-1 text-xs text-[#005C55]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Saving...</span>
              </span>
            )}
          </div>

          <Link
            href={`/follow-ups?caseId=${encodeURIComponent(caseItem.id)}`}
            className="inline-flex items-center justify-center px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium text-[#23221F] bg-white border border-[#DDD8CE] hover:bg-[#F4F1EA] transition-colors"
          >
            Case Follow-ups
          </Link>

          <Link
            href={`/support-marketplace?caseId=${encodeURIComponent(caseItem.id)}`}
            className="inline-flex items-center justify-center px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium text-[#23221F] bg-white border border-[#DDD8CE] hover:bg-[#F4F1EA] transition-colors"
          >
            Support Marketplace
          </Link>

          <Link
            href={`/support-marketplace?caseId=${encodeURIComponent(caseItem.id)}&tab=complaint`}
            className="inline-flex items-center justify-center px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold text-[#004741] bg-[#E6F3F0] border border-[#005C55]/25 hover:bg-[#DCECE9] transition-colors"
          >
            Prepare Complaint
          </Link>

          <Link
            href={`/incident-analysis?caseId=${encodeURIComponent(caseItem.id)}`}
            className="inline-flex items-center justify-center px-4 py-2 rounded-md text-xs sm:text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] transition-colors"
          >
            Continue in Discovery
          </Link>
        </div>
      </div>

      {caseUpdateError && (
        <div
          role="alert"
          className="rounded-lg bg-[#FDF2F2] border border-[#BA1A1A]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#BA1A1A]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{caseUpdateError}</span>
          </div>
          {onRetryUpdate && (
            <button
              type="button"
              onClick={onRetryUpdate}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-white border border-[#BA1A1A]/30 text-[#BA1A1A] text-xs font-semibold hover:bg-[#FDF2F2] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Associated Incident Assessment & Recovery Report */}
      <IncidentReportView
        key={caseItem.id}
        data={caseItem.data}
        updateData={(fields) => onUpdateData(caseItem.id, fields)}
        onBackToWorkspace={onBack}
        caseId={caseItem.id}
        caseTitle={caseItem.title}
        assessmentReview={caseItem.assessmentReview}
        onReviewSaved={(review) => onReviewSaved?.(caseItem.id, review)}
        backLabel="Back to My Cases & Reports"
        workspaceEditLabel="Return to Case List"
        reportTitle="Incident Assessment & Recovery Report"
        showReturnOverview={false}
        complaintHref={`/support-marketplace?caseId=${encodeURIComponent(caseItem.id)}&tab=complaint`}
        protectionHref={`/protection?caseId=${encodeURIComponent(caseItem.id)}`}
      />
    </div>
  );
};
