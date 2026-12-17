"use client";

import React, { useMemo, useState } from "react";
import {
  FileText,
  Edit3,
  Check,
  X,
  Clock,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { IncidentCategory, IntakeFormData } from "@/types/intake";
import {
  INCIDENT_CATEGORIES,
  clearStructuredDetailField,
  extractAffectedAccounts,
  extractConfirmedObservedIndicators,
  extractStructuredDetails,
  deriveReportedEvents,
  getCategoryMeta,
  getConfirmedFieldValue,
  getPreservedOtherCategoryFields,
  isUnconfirmedOptionValue,
  removeActivityIndicator,
} from "@/lib/discoveryEngine";
import { buildIncidentIntelligenceAssessment } from "@/lib/incidentIntelligenceEngine";
import { EvidenceUploader } from "@/components/intake/EvidenceUploader";

interface AdaptiveWorkspaceProps {
  data: IntakeFormData;
  updateData: (fields: Partial<IntakeFormData>) => void;
  onGenerateReport: () => void;
  isGeneratingReport?: boolean;
  caseId?: string;
}

export const AdaptiveWorkspace: React.FC<AdaptiveWorkspaceProps> = ({
  data,
  updateData,
  onGenerateReport,
  isGeneratingReport = false,
  caseId,
}) => {
  const [editingOverview, setEditingOverview] = useState(false);
  const [draftDescription, setDraftDescription] = useState(data.description);
  const [editingTimeline, setEditingTimeline] = useState(false);
  const [draftDate, setDraftDate] = useState(data.approximateIncidentDate || "");
  const [draftTime, setDraftTime] = useState(data.approximateIncidentTime || "");

  const categoryMeta = getCategoryMeta(data.category);
  const affectedAccounts = extractAffectedAccounts(data);
  const structuredDetails = extractStructuredDetails(data);
  const confirmedIndicators = extractConfirmedObservedIndicators(data);
  const reportedEvents = deriveReportedEvents(data);
  const preservedOtherFields = getPreservedOtherCategoryFields(data);

  const assessment = useMemo(
    () => buildIncidentIntelligenceAssessment(data),
    [data]
  );

  const isDescriptionValid = data.description.trim().length >= 10;
  const isReadyForReport = data.category !== "" && isDescriptionValid;

  const hasInitialActivity =
    Boolean(data.description.trim()) ||
    Boolean(data.category) ||
    structuredDetails.length > 0 ||
    confirmedIndicators.length > 0 ||
    data.evidenceFiles.length > 0;

  const openOverviewEditor = () => {
    setDraftDescription(data.description);
    setEditingOverview(true);
  };

  const saveOverviewEditor = () => {
    updateData({ description: draftDescription });
    setEditingOverview(false);
  };

  const openTimelineEditor = () => {
    setDraftDate(data.approximateIncidentDate || "");
    setDraftTime(data.approximateIncidentTime || "");
    setEditingTimeline(true);
  };

  const saveTimelineEditor = () => {
    updateData({
      approximateIncidentDate: draftDate.trim(),
      approximateIncidentTime: draftTime.trim(),
    });
    setEditingTimeline(false);
  };

  const statusPill = isReadyForReport
    ? {
        dot: "bg-[#005C55]",
        wrap: "bg-[#E6F3F0] border-[#005C55]/25 text-[#004741]",
        label: "Ready for Incident Report",
      }
    : hasInitialActivity
    ? {
        dot: "bg-[#794225]",
        wrap: "bg-[#F6ECE6] border-[#794225]/25 text-[#794225]",
        label: "Active discovery",
      }
    : {
        dot: "bg-[#005C55]",
        wrap: "bg-[#F4F1EA] border-[#DDD8CE] text-[#57554E]",
        label: "Awaiting your explanation",
      };

  const unknownsList = useMemo(() => {
    const items: string[] = [];
    assessment.remainingUncertainties.unconfirmedAnswers.forEach((u) => {
      items.push(`${u.label}: ${u.value}`);
    });
    assessment.remainingUncertainties.missingFacts.forEach((m) => {
      if (!m.isOptional && !m.isSkipped) {
        items.push(m.label);
      }
    });
    return items.slice(0, 6);
  }, [assessment]);

  const possibilitiesList = useMemo(() => {
    return assessment.reconstruction.hypotheses.slice(0, 4);
  }, [assessment]);

  return (
    <section
      aria-label="Adaptive Incident Intelligence Workspace"
      className="space-y-6"
    >
      {/* Workspace Header */}
      <div className="pb-4 border-b border-[#DDD8CE] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55] block">
            Structured Intelligence
          </span>
          <h1 className="font-editorial text-2xl sm:text-[1.85rem] font-normal tracking-tight text-[#23221F]">
            Evolving incident analysis
          </h1>
        </div>

        <span
          className={`inline-flex items-center gap-2 px-3 py-1 rounded-full font-ui-mono text-[11px] font-medium border self-start sm:self-auto ${statusPill.wrap}`}
        >
          <span className={`h-2 w-2 rounded-full ${statusPill.dot}`} aria-hidden="true" />
          <span>{statusPill.label}</span>
        </span>
      </div>

      {/* INITIAL CALM STATE (Stitch Reference #2) */}
      {!hasInitialActivity ? (
        <div className="space-y-6">
          <div className="rounded-xl bg-[#F4F1EA]/85 border border-[#DDD8CE] p-6 sm:p-7 space-y-6">
            <div className="space-y-2.5 max-w-2xl">
              <h2 className="font-editorial text-xl sm:text-[1.45rem] font-normal text-[#23221F] leading-snug">
                Analysis builds here as you explain what happened.
              </h2>
              <p className="text-sm text-[#57554E] leading-relaxed">
                Nothing is assumed before you speak. As details emerge in the conversation on the left, Tracewise organizes them into clear categories so you can distinguish what is verified from what still needs clarification.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2 border-t border-[#DDD8CE]/70">
              <div className="space-y-2 pt-2">
                <span className="inline-block px-2.5 py-0.5 rounded bg-[#E6F3F0] text-[#004741] font-ui-mono text-[11px] font-medium">
                  Confirmed facts
                </span>
                <p className="text-xs text-[#57554E] leading-relaxed">
                  Direct observations, messages, and events you have verified.
                </p>
              </div>
              <div className="space-y-2 pt-2">
                <span className="inline-block px-2.5 py-0.5 rounded bg-[#F6ECE6] text-[#794225] font-ui-mono text-[11px] font-medium">
                  Possibilities
                </span>
                <p className="text-xs text-[#57554E] leading-relaxed">
                  Working hypotheses and potential risks inferred from your account.
                </p>
              </div>
              <div className="space-y-2 pt-2">
                <span className="inline-block px-2.5 py-0.5 rounded bg-[#EAE6DD] text-[#57554E] font-ui-mono text-[11px] font-medium">
                  Unknowns
                </span>
                <p className="text-xs text-[#57554E] leading-relaxed">
                  Missing details that Adaptive Discovery will help you clarify.
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-[#DDD8CE]/80 flex flex-wrap items-center justify-between gap-2 text-xs text-[#57554E]">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#74736A]" />
                <span>A chronological timeline and clarifying questions emerge once discovery begins.</span>
              </span>
              <span className="font-ui-mono text-[11px] text-[#74736A]">
                Stage 1 of 2
              </span>
            </div>
          </div>

          {/* Direct Category Selection option even before typing */}
          <div className="rounded-xl bg-white border border-[#DDD8CE] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 flex-1">
              <label
                htmlFor="workspace-category"
                className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#57554E] block"
              >
                Or Choose Suspected Category Directly
              </label>
              <select
                id="workspace-category"
                value={data.category}
                onChange={(e) =>
                  updateData({
                    category: e.target.value as IncidentCategory | "",
                  })
                }
                className="w-full sm:max-w-xs rounded-md bg-[#FAF8F5] border border-[#DDD8CE] focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 px-3 py-2 text-sm font-medium text-[#23221F] outline-none transition cursor-pointer"
              >
                <option value="">Select a category...</option>
                {INCIDENT_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.title}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={openOverviewEditor}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#005C55] hover:text-[#004741] cursor-pointer self-start sm:self-center"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Write summary manually</span>
            </button>
          </div>
        </div>
      ) : (
        /* ACTIVE DISCOVERY STATE (Stitch Reference #3) */
        <div className="space-y-6">
          {/* WORKING UNDERSTANDING CARD */}
          <div className="rounded-xl bg-[#F4F1EA]/85 border border-[#DDD8CE] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55]">
                Working Understanding
              </span>
              {!editingOverview && (
                <button
                  type="button"
                  onClick={openOverviewEditor}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#005C55] hover:text-[#004741] cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit Overview</span>
                </button>
              )}
            </div>

            {editingOverview ? (
              <div className="space-y-2.5">
                <textarea
                  rows={4}
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  placeholder="Describe what happened in your own words (minimum 10 characters)..."
                  className="w-full rounded-md bg-white border border-[#DDD8CE] focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 p-3 text-sm text-[#23221F] outline-none leading-relaxed"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingOverview(false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium text-[#57554E] hover:bg-[#EAE6DD] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Cancel</span>
                  </button>
                  <button
                    type="button"
                    onClick={saveOverviewEditor}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#005C55] text-white hover:bg-[#004741] cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Save</span>
                  </button>
                </div>
              </div>
            ) : data.description.trim() ? (
              <p className="text-sm text-[#23221F] leading-relaxed whitespace-pre-wrap">
                {data.description}
              </p>
            ) : (
              <p className="text-sm text-[#57554E]">
                No incident description yet. Share what happened on the left, or click Edit Overview.
              </p>
            )}

            <div className="pt-3 border-t border-[#DDD8CE]/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <label
                  htmlFor="workspace-category"
                  className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#57554E]"
                >
                  Suspected Category:
                </label>
                <select
                  id="workspace-category"
                  value={data.category}
                  onChange={(e) =>
                    updateData({
                      category: e.target.value as IncidentCategory | "",
                    })
                  }
                  className="rounded-md bg-white border border-[#DDD8CE] focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 px-3 py-1.5 text-xs font-semibold text-[#23221F] outline-none transition cursor-pointer"
                >
                  <option value="">Select a category...</option>
                  {INCIDENT_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.title}
                    </option>
                  ))}
                </select>
              </div>

              {categoryMeta && (
                <span className="text-xs text-[#57554E]">
                  {categoryMeta.title}
                </span>
              )}
            </div>

            {preservedOtherFields.length > 0 && (
              <p className="text-xs text-[#005C55] leading-relaxed">
                Earlier answers from another category remain preserved if you switch back and are excluded from this category&apos;s summary.
              </p>
            )}
          </div>

          {!isReadyForReport && (
            <div className="rounded-lg bg-[#F6ECE6] border border-[#794225]/25 px-4 py-3 flex items-center gap-2.5 text-xs text-[#794225]">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>
                To generate your organized report, please share what happened (at least 10 characters) and choose or confirm an incident category.
              </span>
            </div>
          )}

          {/* TOP-RULED THREE-COLUMN EPISTEMIC GRID (Stitch Reference #3) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Column 1: Confirmed facts */}
            <div className="bg-white rounded-xl border border-[#DDD8CE] border-t-2 border-t-[#005C55] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-block px-2.5 py-0.5 rounded bg-[#E6F3F0] text-[#004741] font-ui-mono text-[11px] font-medium">
                  Confirmed facts
                </span>
              </div>

              {affectedAccounts.length === 0 &&
              structuredDetails.length === 0 &&
              confirmedIndicators.length === 0 ? (
                <p className="text-xs text-[#57554E] leading-relaxed">
                  Confirmed platforms, dates, losses, and indicators appear here once you verify them.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {affectedAccounts.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {affectedAccounts.map((acc) => (
                        <span
                          key={acc}
                          className="inline-flex items-center px-2 py-0.5 rounded bg-[#FAF8F5] border border-[#DDD8CE] text-[11px] font-semibold text-[#23221F]"
                        >
                          {acc}
                        </span>
                      ))}
                    </div>
                  )}

                  {structuredDetails.map((row) => (
                    <div
                      key={row.field}
                      className="flex items-start justify-between gap-2 pt-2 border-t border-[#DDD8CE]/60 first:border-t-0 first:pt-0"
                    >
                      <div className="min-w-0">
                        <span className="text-[11px] text-[#57554E] block">
                          {row.label}
                        </span>
                        <span className="text-xs font-semibold text-[#23221F] block break-words">
                          {row.value}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateData(clearStructuredDetailField(data, row.field))}
                        title={`Clear ${row.label}`}
                        aria-label={`Clear ${row.label}`}
                        className="p-0.5 text-[#74736A] hover:text-[#BA1A1A] rounded transition-colors cursor-pointer flex-shrink-0"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}

                  {confirmedIndicators.length > 0 && (
                    <div className="pt-2 border-t border-[#DDD8CE]/60 space-y-1.5">
                      <span className="font-ui-mono text-[10px] uppercase tracking-wider text-[#57554E] block">
                        Confirmed Activity
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {confirmedIndicators.map((ind) => (
                          <span
                            key={ind.code}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#E6F3F0] border border-[#005C55]/20 text-[11px] font-medium text-[#004741]"
                          >
                            <span>{ind.label}</span>
                            <button
                              type="button"
                              onClick={() => updateData(removeActivityIndicator(data, ind.code))}
                              title={`Remove ${ind.label}`}
                              aria-label={`Remove indicator ${ind.label}`}
                              className="p-0.5 text-[#004741]/70 hover:text-[#BA1A1A] rounded cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Column 2: Possibilities */}
            <div className="bg-white rounded-xl border border-[#DDD8CE] border-t-2 border-t-[#794225] p-4 space-y-3">
              <span className="inline-block px-2.5 py-0.5 rounded bg-[#F6ECE6] text-[#794225] font-ui-mono text-[11px] font-medium">
                Possibilities
              </span>
              {possibilitiesList.length === 0 ? (
                <p className="text-xs text-[#57554E] leading-relaxed">
                  Working hypotheses and suspected vectors appear here as context develops.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {possibilitiesList.map((hyp) => (
                    <div
                      key={hyp.id}
                      className="pt-2 border-t border-[#DDD8CE]/60 first:border-t-0 first:pt-0 space-y-0.5"
                    >
                      <p className="text-xs font-semibold text-[#23221F] leading-snug">
                        {hyp.title}
                      </p>
                      <p className="font-ui-mono text-[10px] text-[#74736A] leading-snug">
                        {hyp.verificationNeeded}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Column 3: Unknowns */}
            <div className="bg-white rounded-xl border border-[#DDD8CE] border-t-2 border-t-[#74736A] p-4 space-y-3">
              <span className="inline-block px-2.5 py-0.5 rounded bg-[#EAE6DD] text-[#57554E] font-ui-mono text-[11px] font-medium">
                Unknowns
              </span>
              {unknownsList.length === 0 ? (
                <p className="text-xs text-[#57554E] leading-relaxed">
                  No major clarifying gaps detected for this category so far.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {unknownsList.map((item) => (
                    <li
                      key={item}
                      className="pt-2 border-t border-[#DDD8CE]/60 first:border-t-0 first:pt-0 space-y-0.5"
                    >
                      <p className="text-xs font-medium text-[#23221F] leading-snug">
                        {item}
                      </p>
                      <span className="font-ui-mono text-[10px] text-[#74736A] block">
                        Needs clarification
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* CHRONOLOGICAL INCIDENT TIMELINE */}
          <div className="rounded-xl bg-white border border-[#DDD8CE] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#005C55]" />
                <h2 className="font-editorial text-lg font-normal text-[#23221F]">
                  Chronological incident timeline
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-ui-mono text-[11px] text-[#74736A] hidden sm:inline">
                  Derived from confirmed answers
                </span>
                {!editingTimeline && (
                  <button
                    type="button"
                    onClick={openTimelineEditor}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#005C55] hover:text-[#004741] cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Edit Timeline</span>
                  </button>
                )}
              </div>
            </div>

            {editingTimeline ? (
              <div className="rounded-lg bg-[#FAF8F5] border border-[#DDD8CE] p-3.5 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={draftDate}
                    onChange={(e) => setDraftDate(e.target.value)}
                    placeholder="Date (e.g. Yesterday)"
                    className="rounded-md bg-white border border-[#DDD8CE] px-3 py-2 text-xs text-[#23221F] outline-none focus:border-[#005C55]"
                  />
                  <input
                    type="text"
                    value={draftTime}
                    onChange={(e) => setDraftTime(e.target.value)}
                    placeholder="Time (e.g. ~4:30 PM)"
                    className="rounded-md bg-white border border-[#DDD8CE] px-3 py-2 text-xs text-[#23221F] outline-none focus:border-[#005C55]"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingTimeline(false)}
                    className="text-xs font-medium text-[#57554E] px-2.5 py-1 hover:bg-[#EAE6DD] rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveTimelineEditor}
                    className="text-xs font-semibold bg-[#005C55] text-white px-3 py-1 rounded-md hover:bg-[#004741] cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-xs text-[#57554E]">
                {getConfirmedFieldValue(data.approximateIncidentDate) ||
                getConfirmedFieldValue(data.approximateIncidentTime) ? (
                  <span className="font-semibold text-[#23221F]">
                    Reported timeframe:{" "}
                    {`${getConfirmedFieldValue(
                      data.approximateIncidentDate
                    )} ${getConfirmedFieldValue(data.approximateIncidentTime)}`.trim()}
                  </span>
                ) : isUnconfirmedOptionValue(data.approximateIncidentDate) ||
                  isUnconfirmedOptionValue(data.approximateIncidentTime) ? (
                  <span>
                    Timeline marked unconfirmed — add approximate date/time when known.
                  </span>
                ) : (
                  <span>Approximate date/time not specified yet.</span>
                )}
              </div>
            )}

            {reportedEvents.length > 0 ? (
              <ol className="space-y-3 border-l-2 border-[#005C55]/25 pl-4 ml-1.5">
                {reportedEvents.map((ev) => (
                  <li key={ev.id} className="relative">
                    <span
                      className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#005C55] ring-4 ring-white"
                      aria-hidden="true"
                    />
                    <p className="text-sm font-semibold text-[#23221F]">
                      {ev.title}
                    </p>
                    <p className="text-xs text-[#57554E] leading-relaxed">
                      {ev.detail}
                    </p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-xs text-[#57554E]">
                Events appear here as you share and confirm details on the left.
              </p>
            )}
          </div>

          {/* EVIDENCE */}
          <div className="rounded-xl bg-white border border-[#DDD8CE] p-5">
            <EvidenceUploader
              embedded
              caseId={caseId}
              files={data.evidenceFiles}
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
        </div>
      )}

      {/* FINAL STAGE FOOTER BAR (Stitch References #2 & #3) */}
      <div className="pt-4 border-t border-[#DDD8CE] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <span className="text-xs font-semibold text-[#23221F] block">
            Final stage: Incident Report
          </span>
          <span className="text-xs text-[#57554E] block">
            {isReadyForReport
              ? "When discovery feels complete, generate a clean, structured report in the final stage."
              : "Generated separately once discovery has gathered enough clarity for a structured summary."}
          </span>
        </div>

        <button
          type="button"
          onClick={onGenerateReport}
          disabled={!isReadyForReport || isGeneratingReport}
          className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md text-xs sm:text-sm font-semibold transition-colors flex-shrink-0 ${
            isReadyForReport && !isGeneratingReport
              ? "bg-[#005C55] hover:bg-[#004741] text-white shadow-sm cursor-pointer"
              : "bg-[#EAE6DD] text-[#74736A] cursor-not-allowed"
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>
            {isGeneratingReport
              ? "Saving & Generating Report..."
              : "Generate Incident Report"}
          </span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
};
