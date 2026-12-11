"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  FileText,
  HardDrive,
  Info,
  LockKeyhole,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  buildCyberXExportBundle,
  CaseFollowUp,
  clearAllCyberXLocalData,
  clearCasesOnly,
  clearComplaintDraftsOnly,
  clearFollowUpsOnly,
  clearProtectionProgressOnly,
  clearSavedSupportOnly,
  ComplaintDraftRecord,
  CyberXCase,
  CyberXPrivacySettings,
  deleteCaseAndRelatedData,
  deleteComplaintDraft,
  deleteFollowUp,
  formatCyberXSummaryText,
  getCyberXStorageDiagnostics,
  removeSavedSupport,
  resetPrivacySettings,
  SavedSupportEntry,
  updatePrivacySettings,
} from "@/lib/caseSessionStore";
import { getCategoryMeta } from "@/lib/discoveryEngine";

interface TrustPrivacyViewProps {
  cases: CyberXCase[];
  followUps: CaseFollowUp[];
  protectionProgress: Record<string, boolean>;
  savedSupport: SavedSupportEntry[];
  complaintDrafts: Record<string, ComplaintDraftRecord>;
  settings: CyberXPrivacySettings;
}

type ManageTab = "cases" | "drafts" | "support" | "followups";

type PendingDeleteAction =
  | null
  | { kind: "case"; id: string; label: string }
  | { kind: "draft"; id: string; label: string }
  | { kind: "support"; id: string; label: string }
  | { kind: "followup"; id: string; label: string }
  | { kind: "clear_cases" }
  | { kind: "clear_drafts" }
  | { kind: "clear_protection" }
  | { kind: "clear_support" }
  | { kind: "clear_followups" }
  | { kind: "clear_all" };

function triggerTextDownload(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatDateShort(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

export const TrustPrivacyView: React.FC<TrustPrivacyViewProps> = ({
  cases,
  followUps,
  protectionProgress,
  savedSupport,
  complaintDrafts,
  settings,
}) => {
  const [manageTab, setManageTab] = useState<ManageTab>("cases");
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteAction>(null);
  const [alsoResetSettingsOnClearAll, setAlsoResetSettingsOnClearAll] =
    useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const draftList = useMemo(
    () =>
      Object.values(complaintDrafts).sort((a, b) =>
        b.lastSavedAt.localeCompare(a.lastSavedAt)
      ),
    [complaintDrafts]
  );

  const completedProtectionCount = useMemo(
    () => Object.values(protectionProgress).filter(Boolean).length,
    [protectionProgress]
  );

  const caseTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of cases) {
      map.set(c.id, c.title);
    }
    return map;
  }, [cases]);

  const diagnostics = useMemo(() => {
    if (!settings.showStorageDiagnostics) return [];
    return getCyberXStorageDiagnostics();
    // Recompute whenever any stored entity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settings.showStorageDiagnostics,
    cases,
    followUps,
    protectionProgress,
    savedSupport,
    complaintDrafts,
    settings,
  ]);

  const totalRecordsCount =
    cases.length +
    draftList.length +
    savedSupport.length +
    followUps.length +
    Object.keys(protectionProgress).length;

  const showNotice = (message: string) => {
    setStatusNotice(message);
  };

  const handleExportJson = () => {
    const bundle = buildCyberXExportBundle(settings);
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerTextDownload(
      `cyberx-local-data-${dateStamp}.json`,
      JSON.stringify(bundle, null, 2),
      "application/json"
    );
    showNotice("Downloaded your latest Tracewise session data as JSON.");
  };

  const handleExportSummary = () => {
    const summary = formatCyberXSummaryText(settings);
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerTextDownload(
      `cyberx-session-summary-${dateStamp}.txt`,
      summary,
      "text/plain;charset=utf-8"
    );
    showNotice("Downloaded a readable plain-text summary of your Tracewise data.");
  };

  const executeConfirmedDelete = () => {
    if (!pendingDelete) return;

    switch (pendingDelete.kind) {
      case "case":
        deleteCaseAndRelatedData(pendingDelete.id);
        showNotice(`Deleted case "${pendingDelete.label}" and its linked local records.`);
        break;
      case "draft":
        deleteComplaintDraft(pendingDelete.id);
        showNotice(`Deleted complaint draft for "${pendingDelete.label}".`);
        break;
      case "support":
        removeSavedSupport(pendingDelete.id);
        showNotice(`Removed saved support item "${pendingDelete.label}".`);
        break;
      case "followup":
        deleteFollowUp(pendingDelete.id);
        showNotice(`Removed follow-up "${pendingDelete.label}".`);
        break;
      case "clear_cases":
        clearCasesOnly();
        showNotice("Cleared all stored cases (linked follow-ups or drafts remain unless deleted separately).");
        break;
      case "clear_drafts":
        clearComplaintDraftsOnly();
        showNotice("Cleared all saved complaint drafts from this browser.");
        break;
      case "clear_protection":
        clearProtectionProgressOnly();
        showNotice("Cleared all Protection & Recovery completion checkmarks.");
        break;
      case "clear_support":
        clearSavedSupportOnly();
        showNotice("Cleared all Saved Support & Contact Tracking entries.");
        break;
      case "clear_followups":
        clearFollowUpsOnly();
        showNotice("Cleared all Follow-up action items.");
        break;
      case "clear_all":
        clearAllCyberXLocalData(alsoResetSettingsOnClearAll);
        setAlsoResetSettingsOnClearAll(false);
        showNotice(
          alsoResetSettingsOnClearAll
            ? "Deleted all Tracewise local data and reset preferences in this browser."
            : "Deleted all Tracewise incident data in this browser (unrelated browser data was not touched)."
        );
        break;
    }

    setPendingDelete(null);
  };

  const renderConfirmationBanner = () => {
    if (!pendingDelete) return null;

    let title = "";
    let detail = "";
    switch (pendingDelete.kind) {
      case "case":
        title = `Delete case "${pendingDelete.label}"?`;
        detail =
          "This permanently removes this case from browser storage along with its complaint draft, protection progress, saved support entries, and linked follow-ups.";
        break;
      case "draft":
        title = `Delete complaint draft for "${pendingDelete.label}"?`;
        detail =
          "The underlying Discovery case remains intact, and you can regenerate a fresh draft anytime from Support Marketplace.";
        break;
      case "support":
        title = `Remove saved support "${pendingDelete.label}"?`;
        detail =
          "Removes this saved support tracker entry and its contact notes from this browser.";
        break;
      case "followup":
        title = `Delete follow-up "${pendingDelete.label}"?`;
        detail = "Removes this action item from your Follow-ups list.";
        break;
      case "clear_cases":
        title = "Clear all stored Tracewise cases?";
        detail =
          "Removes all recorded incident details and Discovery answers from this browser. Export first if you want a backup.";
        break;
      case "clear_drafts":
        title = "Clear all complaint drafts?";
        detail =
          "Removes all locally edited complaint drafts. Your original recorded cases will stay intact.";
        break;
      case "clear_protection":
        title = "Clear all protection action progress?";
        detail =
          "Resets all completed action checkmarks in Protection & Recovery.";
        break;
      case "clear_support":
        title = "Clear all saved support entries?";
        detail =
          "Removes every saved support resource, contact status, and note.";
        break;
      case "clear_followups":
        title = "Clear all follow-up items?";
        detail = "Removes every item in Follow-ups.";
        break;
      case "clear_all":
        title = "Delete all Tracewise local data from this browser?";
        detail =
          "This permanently removes all Tracewise cases, complaint drafts, protection progress, saved support entries, and follow-ups stored in this browser. Unrelated browser data is never touched.";
        break;
    }

    return (
      <div
        role="alertdialog"
        aria-labelledby="confirm-delete-title"
        className="rounded-xl border border-[#BA1A1A]/30 bg-[#FDF2F2] p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-[#BA1A1A] flex-shrink-0 mt-0.5" />
          <div className="space-y-1 flex-1 min-w-0">
            <h4
              id="confirm-delete-title"
              className="text-sm font-bold text-[#23221F]"
            >
              {title}
            </h4>
            <p className="text-xs sm:text-sm text-[#57554E] leading-relaxed">
              {detail}
            </p>

            {pendingDelete.kind === "clear_all" && (
              <label className="flex items-center gap-2 pt-1.5 text-xs text-[#57554E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoResetSettingsOnClearAll}
                  onChange={(e) =>
                    setAlsoResetSettingsOnClearAll(e.target.checked)
                  }
                  className="rounded border-[#DDD8CE] text-[#005C55] focus:ring-[#005C55]"
                />
                <span>Also reset Application Settings to defaults</span>
              </label>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          {pendingDelete.kind === "clear_all" && (
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-[#005C55] bg-white border border-[#DDD8CE] hover:bg-[#F4F1EA] transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON Backup First</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setPendingDelete(null)}
            className="px-3.5 py-1.5 rounded-md text-xs font-medium text-[#23221F] bg-white border border-[#DDD8CE] hover:bg-[#F4F1EA] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={executeConfirmedDelete}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold text-white bg-[#BA1A1A] hover:bg-[#991515] transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Confirm Delete</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {/* Feedback banner for completed export / delete / settings actions */}
      {statusNotice && (
        <div
          role="status"
          className="rounded-xl bg-[#E6F3F0] border border-[#005C55]/25 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#004741]"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-[#005C55] flex-shrink-0" />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-xs font-semibold text-[#005C55] hover:underline cursor-pointer flex-shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. Privacy Overview */}
      <section
        aria-label="Privacy Overview"
        className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm overflow-hidden divide-y divide-[#DDD8CE]"
      >
        <div className="p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#E6F3F0] border border-[#005C55]/20 flex items-center justify-center text-[#005C55] flex-shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-editorial text-xl sm:text-2xl font-normal text-[#23221F]">
                1. Privacy Overview
              </h2>
              <p className="text-sm text-[#57554E] leading-relaxed max-w-3xl">
                When working offline or unauthenticated, Tracewise stores session records in{" "}
                <code className="font-ui-mono text-xs bg-[#F4F1EA] px-1.5 py-0.5 rounded text-[#23221F]">
                  localStorage
                </code>
                . When signed in with authentication enabled, your cases, drafts, progress, and private evidence sync with your private Tracewise account; nothing is sent to third-party AI APIs.
              </p>
            </div>
          </div>

          {/* Live Session Summary Strip */}
          <div className="rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] px-5 py-4 flex flex-wrap items-center gap-x-8 gap-y-3">
            <div className="flex items-baseline gap-2">
              <span className="font-editorial text-2xl font-normal text-[#23221F] tabular-nums">
                {cases.length}
              </span>
              <span className="text-xs sm:text-sm text-[#57554E]">
                Recorded cases
              </span>
            </div>
            <div className="h-4 w-px bg-[#DDD8CE] hidden sm:block" aria-hidden="true" />
            <div className="flex items-baseline gap-2">
              <span className="font-editorial text-2xl font-normal text-[#794225] tabular-nums">
                {draftList.length}
              </span>
              <span className="text-xs sm:text-sm text-[#57554E]">
                Complaint drafts
              </span>
            </div>
            <div className="h-4 w-px bg-[#DDD8CE] hidden sm:block" aria-hidden="true" />
            <div className="flex items-baseline gap-2">
              <span className="font-editorial text-2xl font-normal text-[#005C55] tabular-nums">
                {completedProtectionCount}
              </span>
              <span className="text-xs sm:text-sm text-[#57554E]">
                Protection checks done
              </span>
            </div>
            <div className="h-4 w-px bg-[#DDD8CE] hidden sm:block" aria-hidden="true" />
            <div className="flex items-baseline gap-2">
              <span className="font-editorial text-2xl font-normal text-[#23221F] tabular-nums">
                {savedSupport.length}
              </span>
              <span className="text-xs sm:text-sm text-[#57554E]">
                Saved support
              </span>
            </div>
            <div className="h-4 w-px bg-[#DDD8CE] hidden sm:block" aria-hidden="true" />
            <div className="flex items-baseline gap-2">
              <span className="font-editorial text-2xl font-normal text-[#23221F] tabular-nums">
                {followUps.length}
              </span>
              <span className="text-xs sm:text-sm text-[#57554E]">
                Follow-ups
              </span>
            </div>
          </div>

          {/* What Tracewise Stores Locally */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm text-[#57554E]">
            <div className="rounded-xl border border-[#DDD8CE] p-4 space-y-1.5">
              <span className="font-semibold text-[#23221F] block">
                What is stored in browser storage
              </span>
              <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                <li>Incident descriptions, categories, and Discovery answers</li>
                <li>Attached evidence metadata (file name, size, MIME type) plus private account storage uploads when signed in</li>
                <li>Protection checklist progress and Follow-up tasks/statuses</li>
                <li>Saved Support entries, contact notes, and complaint drafts</li>
              </ul>
            </div>

            <div className="rounded-xl border border-[#DDD8CE] p-4 space-y-1.5">
              <span className="font-semibold text-[#23221F] block">
                What Tracewise never does automatically
              </span>
              <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                <li>Never sends your narrative to third-party public AI APIs</li>
                <li>Never files complaints automatically to police, banks, or government portals</li>
                <li>Never exposes private evidence files publicly</li>
                <li>Never shares or deletes unrelated site data when you clear Tracewise browser records</li>
              </ul>
            </div>
          </div>

          {/* Optional Storage Key Diagnostics */}
          {settings.showStorageDiagnostics && (
            <div className="rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#23221F]">
                <HardDrive className="h-4 w-4 text-[#005C55]" />
                <span>Browser localStorage Inspection (Tracewise keys only)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DDD8CE] text-[#57554E]">
                      <th className="py-1.5 pr-4 font-semibold">Data Group</th>
                      <th className="py-1.5 pr-4 font-semibold">Storage Key</th>
                      <th className="py-1.5 pr-4 font-semibold">Status</th>
                      <th className="py-1.5 font-semibold text-right">Size</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDD8CE]/70 text-[#57554E]">
                    {diagnostics.map((row) => (
                      <tr key={row.id}>
                        <td className="py-1.5 pr-4 font-medium text-[#23221F]">
                          {row.label}
                        </td>
                        <td className="py-1.5 pr-4 font-ui-mono text-[11px]">
                          {row.key}
                        </td>
                        <td className="py-1.5 pr-4">
                          {row.present ? "Stored" : "Empty"}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">
                          {row.bytes} B
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. Data Management & Export */}
      <section
        aria-label="Data Management and Export"
        className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm overflow-hidden divide-y divide-[#DDD8CE]"
      >
        <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#F4F1EA] border border-[#DDD8CE] flex items-center justify-center text-[#005C55] flex-shrink-0">
              <Database className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-editorial text-xl sm:text-2xl font-normal text-[#23221F]">
                2. Data Management &amp; Export
              </h2>
              <p className="text-sm text-[#57554E] leading-relaxed max-w-2xl">
                Download a complete copy of your latest stored Tracewise records before clearing browser data, switching devices, or reviewing details offline.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] shadow-sm transition-colors cursor-pointer"
            >
              <FileJson className="h-4 w-4" />
              <span>Export JSON Backup</span>
            </button>
            <button
              type="button"
              onClick={handleExportSummary}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-semibold text-[#23221F] bg-white hover:bg-[#F4F1EA] border border-[#DDD8CE] transition-colors cursor-pointer"
            >
              <FileText className="h-4 w-4 text-[#005C55]" />
              <span>Export Summary (.txt)</span>
            </button>
          </div>
        </div>

        {/* Review & Manage Stored Records */}
        <div className="p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Stored data categories"
              className="flex flex-wrap items-center gap-2"
            >
              {(
                [
                  { id: "cases", label: `Cases (${cases.length})` },
                  { id: "drafts", label: `Complaint Drafts (${draftList.length})` },
                  { id: "support", label: `Saved Support (${savedSupport.length})` },
                  { id: "followups", label: `Follow-ups (${followUps.length})` },
                ] as { id: ManageTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={manageTab === tab.id}
                  onClick={() => setManageTab(tab.id)}
                  className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
                    manageTab === tab.id
                      ? "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25"
                      : "bg-[#FAF8F5] text-[#57554E] border-[#DDD8CE] hover:bg-white hover:text-[#23221F]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Inline Confirmation Banner when an item or category delete is requested */}
          {renderConfirmationBanner()}

          {/* Cases Tab */}
          {manageTab === "cases" &&
            (cases.length === 0 ? (
              <div className="rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] p-6 text-center space-y-2">
                <p className="text-sm font-medium text-[#23221F]">
                  No cases stored in this browser.
                </p>
                <p className="text-xs text-[#57554E]">
                  Start an incident in Discovery &amp; Intelligence when ready.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#DDD8CE] border border-[#DDD8CE] rounded-xl overflow-hidden">
                {cases.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-ui-mono text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#E6F3F0] text-[#004741] border border-[#005C55]/20">
                          {getCategoryMeta(c.data.category)?.shortTitle ||
                            "Incident"}
                        </span>
                        <span className="text-xs text-[#57554E]">
                          Status: {c.status} • Updated{" "}
                          {formatDateShort(c.updatedAt)}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#23221F] break-words">
                        {c.title}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                      <Link
                        href={`/cases?caseId=${encodeURIComponent(c.id)}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold text-[#004741] bg-[#E6F3F0] hover:bg-[#DCECE9] border border-[#005C55]/20 transition-colors"
                      >
                        <span>Open Case</span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            kind: "case",
                            id: c.id,
                            label: c.title,
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium text-[#BA1A1A] bg-white hover:bg-[#FDF2F2] border border-[#DDD8CE] hover:border-[#BA1A1A]/30 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}

          {/* Complaint Drafts Tab */}
          {manageTab === "drafts" &&
            (draftList.length === 0 ? (
              <div className="rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] p-6 text-center space-y-1">
                <p className="text-sm font-medium text-[#23221F]">
                  No complaint drafts saved in this browser.
                </p>
                <p className="text-xs text-[#57554E]">
                  Drafts appear here once generated inside Support Marketplace &rarr; Complaint Preparation &amp; Filing.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#DDD8CE] border border-[#DDD8CE] rounded-xl overflow-hidden">
                {draftList.map((draft) => {
                  const label =
                    caseTitleMap.get(draft.caseId) ||
                    draft.sections.subject ||
                    draft.caseId;
                  return (
                    <div
                      key={draft.caseId}
                      className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-ui-mono text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#F6ECE6] text-[#794225] border border-[#794225]/25">
                            {draft.status}
                          </span>
                          <span className="text-xs text-[#57554E]">
                            Saved {formatDateShort(draft.lastSavedAt)} •{" "}
                            {draft.editedFields.length} edited field
                            {draft.editedFields.length === 1 ? "" : "s"}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#23221F] break-words">
                          {label}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                        <Link
                          href={`/support-marketplace?caseId=${encodeURIComponent(
                            draft.caseId
                          )}&tab=complaint`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold text-[#004741] bg-[#E6F3F0] hover:bg-[#DCECE9] border border-[#005C55]/20 transition-colors"
                        >
                          <span>Open Draft</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              kind: "draft",
                              id: draft.caseId,
                              label,
                            })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium text-[#BA1A1A] bg-white hover:bg-[#FDF2F2] border border-[#DDD8CE] hover:border-[#BA1A1A]/30 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}

          {/* Saved Support Tab */}
          {manageTab === "support" &&
            (savedSupport.length === 0 ? (
              <div className="rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] p-6 text-center space-y-1">
                <p className="text-sm font-medium text-[#23221F]">
                  No saved support channels stored in this browser.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#DDD8CE] border border-[#DDD8CE] rounded-xl overflow-hidden">
                {savedSupport.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-ui-mono text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#EAE6DD] text-[#23221F] border border-[#DDD8CE]">
                          {entry.status}
                        </span>
                        <span className="text-xs text-[#57554E]">
                          Case:{" "}
                          {caseTitleMap.get(entry.caseId) || entry.caseId}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#23221F] break-words">
                        {entry.title}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                      <Link
                        href={`/support-marketplace?caseId=${encodeURIComponent(
                          entry.caseId
                        )}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold text-[#004741] bg-[#E6F3F0] hover:bg-[#DCECE9] border border-[#005C55]/20 transition-colors"
                      >
                        <span>View</span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            kind: "support",
                            id: entry.id,
                            label: entry.title,
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium text-[#BA1A1A] bg-white hover:bg-[#FDF2F2] border border-[#DDD8CE] hover:border-[#BA1A1A]/30 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}

          {/* Follow-ups Tab */}
          {manageTab === "followups" &&
            (followUps.length === 0 ? (
              <div className="rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] p-6 text-center space-y-1">
                <p className="text-sm font-medium text-[#23221F]">
                  No follow-up items stored in this browser.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#DDD8CE] border border-[#DDD8CE] rounded-xl overflow-hidden">
                {followUps.map((fu) => (
                  <div
                    key={fu.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-ui-mono text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#E6F3F0] text-[#004741] border border-[#005C55]/20">
                          {fu.status}
                        </span>
                        <span className="text-xs text-[#57554E]">
                          {fu.sourceModule} • Case:{" "}
                          {caseTitleMap.get(fu.caseId) || fu.caseId}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#23221F] break-words">
                        {fu.title}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                      <Link
                        href={`/follow-ups?caseId=${encodeURIComponent(
                          fu.caseId
                        )}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold text-[#004741] bg-[#E6F3F0] hover:bg-[#DCECE9] border border-[#005C55]/20 transition-colors"
                      >
                        <span>Open</span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            kind: "followup",
                            id: fu.id,
                            label: fu.title,
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium text-[#BA1A1A] bg-white hover:bg-[#FDF2F2] border border-[#DDD8CE] hover:border-[#BA1A1A]/30 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
        </div>
      </section>

      {/* 3. Data Deletion */}
      <section
        aria-label="Data Deletion Controls"
        className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm overflow-hidden divide-y divide-[#DDD8CE]"
      >
        <div className="p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#FDF2F2] border border-[#BA1A1A]/25 flex items-center justify-center text-[#BA1A1A] flex-shrink-0">
              <Trash2 className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-editorial text-xl sm:text-2xl font-normal text-[#23221F]">
                3. Data Deletion
              </h2>
              <p className="text-sm text-[#57554E] leading-relaxed max-w-3xl">
                Remove specific Tracewise categories or clear all Tracewise data from this browser. Deletion applies only to Tracewise&apos;s own storage keys—unrelated site data is never touched—and requires confirmation.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <button
              type="button"
              disabled={cases.length === 0}
              onClick={() => setPendingDelete({ kind: "clear_cases" })}
              className="p-3.5 rounded-xl border border-[#DDD8CE] bg-[#FAF8F5] hover:bg-white hover:border-[#BA1A1A]/40 disabled:opacity-50 disabled:cursor-not-allowed text-left transition-colors cursor-pointer space-y-0.5"
            >
              <span className="text-xs sm:text-sm font-semibold text-[#23221F] block">
                Clear Cases ({cases.length})
              </span>
              <span className="text-xs text-[#57554E] block">
                Deletes stored Discovery incidents
              </span>
            </button>

            <button
              type="button"
              disabled={draftList.length === 0}
              onClick={() => setPendingDelete({ kind: "clear_drafts" })}
              className="p-3.5 rounded-xl border border-[#DDD8CE] bg-[#FAF8F5] hover:bg-white hover:border-[#BA1A1A]/40 disabled:opacity-50 disabled:cursor-not-allowed text-left transition-colors cursor-pointer space-y-0.5"
            >
              <span className="text-xs sm:text-sm font-semibold text-[#23221F] block">
                Clear Complaint Drafts ({draftList.length})
              </span>
              <span className="text-xs text-[#57554E] block">
                Deletes locally saved complaint text
              </span>
            </button>

            <button
              type="button"
              disabled={Object.keys(protectionProgress).length === 0}
              onClick={() => setPendingDelete({ kind: "clear_protection" })}
              className="p-3.5 rounded-xl border border-[#DDD8CE] bg-[#FAF8F5] hover:bg-white hover:border-[#BA1A1A]/40 disabled:opacity-50 disabled:cursor-not-allowed text-left transition-colors cursor-pointer space-y-0.5"
            >
              <span className="text-xs sm:text-sm font-semibold text-[#23221F] block">
                Clear Protection Progress ({completedProtectionCount})
              </span>
              <span className="text-xs text-[#57554E] block">
                Resets completed protection steps
              </span>
            </button>

            <button
              type="button"
              disabled={savedSupport.length === 0}
              onClick={() => setPendingDelete({ kind: "clear_support" })}
              className="p-3.5 rounded-xl border border-[#DDD8CE] bg-[#FAF8F5] hover:bg-white hover:border-[#BA1A1A]/40 disabled:opacity-50 disabled:cursor-not-allowed text-left transition-colors cursor-pointer space-y-0.5"
            >
              <span className="text-xs sm:text-sm font-semibold text-[#23221F] block">
                Clear Saved Support ({savedSupport.length})
              </span>
              <span className="text-xs text-[#57554E] block">
                Deletes saved support channels &amp; notes
              </span>
            </button>

            <button
              type="button"
              disabled={followUps.length === 0}
              onClick={() => setPendingDelete({ kind: "clear_followups" })}
              className="p-3.5 rounded-xl border border-[#DDD8CE] bg-[#FAF8F5] hover:bg-white hover:border-[#BA1A1A]/40 disabled:opacity-50 disabled:cursor-not-allowed text-left transition-colors cursor-pointer space-y-0.5"
            >
              <span className="text-xs sm:text-sm font-semibold text-[#23221F] block">
                Clear Follow-ups ({followUps.length})
              </span>
              <span className="text-xs text-[#57554E] block">
                Deletes tracked follow-up tasks
              </span>
            </button>

            <button
              type="button"
              disabled={totalRecordsCount === 0}
              onClick={() => setPendingDelete({ kind: "clear_all" })}
              className="p-3.5 rounded-xl border border-[#BA1A1A]/30 bg-[#FDF2F2]/80 hover:bg-[#FDF2F2] disabled:opacity-50 disabled:cursor-not-allowed text-left transition-colors cursor-pointer space-y-0.5"
            >
              <span className="text-xs sm:text-sm font-bold text-[#BA1A1A] block">
                Delete All Tracewise Local Data
              </span>
              <span className="text-xs text-[#BA1A1A]/90 block">
                Clears all 5 Tracewise browser stores at once
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* 4. Security & Safety */}
      <section
        aria-label="Security and Safety"
        className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-6 sm:p-8 space-y-5"
      >
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-[#E6F3F0] border border-[#005C55]/20 flex items-center justify-center text-[#005C55] flex-shrink-0">
            <LockKeyhole className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h2 className="font-editorial text-xl sm:text-2xl font-normal text-[#23221F]">
              4. Security &amp; Safety
            </h2>
            <p className="text-sm text-[#57554E] leading-relaxed max-w-3xl">
              Practical credential-safety steps along with transparent disclosure of Tracewise&apos;s current technical boundaries.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-[#E6F3F0] border border-[#005C55]/20 p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#23221F]">
              <CheckCircle2 className="h-4 w-4 text-[#005C55]" />
              <span>Credential &amp; Evidence Safety Reminders</span>
            </div>
            <ul className="list-disc pl-4 space-y-1.5 text-xs sm:text-sm text-[#57554E] leading-relaxed">
              <li>Never enter passwords, UPI PINs, OTPs, CVVs, or full card numbers into incident notes or complaint drafts.</li>
              <li>Keep original screenshots, bank SMS alerts, and payment UTR receipts safely stored; local browser mode records metadata only, while signed-in uploads go to private account storage.</li>
              <li>Verify official portals directly (such as cybercrime.gov.in and helpline 1930 in India) before sharing sensitive documentation.</li>
            </ul>
          </div>

          <div className="rounded-xl bg-[#FAF8F5] border border-[#DDD8CE] p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#23221F]">
              <ShieldAlert className="h-4 w-4 text-[#794225]" />
              <span>Current Technical Limitations (Honest Scope)</span>
            </div>
            <ul className="list-disc pl-4 space-y-1.5 text-xs sm:text-sm text-[#57554E] leading-relaxed">
              <li><strong className="text-[#23221F]">Unlocked browser session caution:</strong> Anyone with unlocked access to this browser profile may view cached localStorage records.</li>
              <li><strong className="text-[#23221F]">Plain browser localStorage:</strong> Browser cache data is not client-side encrypted by Tracewise; sign out and clear local data on shared devices.</li>
              <li><strong className="text-[#23221F]">No automated external submission:</strong> Tracewise never files police/cybercrime complaints or contacts banks automatically on your behalf.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* 5. Application Settings */}
      <section
        aria-label="Application Settings"
        className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm overflow-hidden divide-y divide-[#DDD8CE]"
      >
        <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#F4F1EA] border border-[#DDD8CE] flex items-center justify-center text-[#005C55] flex-shrink-0">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-editorial text-xl sm:text-2xl font-normal text-[#23221F]">
                5. Application Settings
              </h2>
              <p className="text-sm text-[#57554E]">
                Working local preferences stored in your browser. Changes apply immediately across Tracewise.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              resetPrivacySettings();
              showNotice("Reset Application Settings to defaults.");
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium text-[#23221F] bg-white hover:bg-[#F4F1EA] border border-[#DDD8CE] transition-colors cursor-pointer self-start sm:self-auto"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Defaults</span>
          </button>
        </div>

        <div className="divide-y divide-[#DDD8CE]">
          <label className="p-5 sm:px-8 flex items-start justify-between gap-4 cursor-pointer hover:bg-[#FAF8F5] transition-colors">
            <div className="space-y-0.5">
              <span className="text-sm font-semibold text-[#23221F] block">
                Show privacy reminder banners during intake &amp; reporting
              </span>
              <span className="text-xs sm:text-sm text-[#57554E] block">
                Displays inline credential-safety callouts inside Discovery &amp; Case Reports. Secret-pattern checks prior to complaint export stay enabled automatically.
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.showPrivacyReminders}
              onChange={(e) => {
                updatePrivacySettings({
                  showPrivacyReminders: e.target.checked,
                });
                showNotice(
                  e.target.checked
                    ? "Enabled inline privacy reminder banners."
                    : "Hid inline privacy reminder banners."
                );
              }}
              className="mt-1 h-4 w-4 rounded border-[#DDD8CE] text-[#005C55] focus:ring-[#005C55] cursor-pointer"
            />
          </label>

          <label className="p-5 sm:px-8 flex items-start justify-between gap-4 cursor-pointer hover:bg-[#FAF8F5] transition-colors">
            <div className="space-y-0.5">
              <span className="text-sm font-semibold text-[#23221F] block">
                Include personal notes &amp; evidence filenames in Trust &amp; Privacy exports
              </span>
              <span className="text-xs sm:text-sm text-[#57554E] block">
                When turned off, JSON and summary exports omit saved support notes, follow-up descriptions, and evidence file names.
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.includeNotesAndEvidenceInExport}
              onChange={(e) => {
                updatePrivacySettings({
                  includeNotesAndEvidenceInExport: e.target.checked,
                });
                showNotice("Updated export note & filename preference.");
              }}
              className="mt-1 h-4 w-4 rounded border-[#DDD8CE] text-[#005C55] focus:ring-[#005C55] cursor-pointer"
            />
          </label>

          <label className="p-5 sm:px-8 flex items-start justify-between gap-4 cursor-pointer hover:bg-[#FAF8F5] transition-colors">
            <div className="space-y-0.5">
              <span className="text-sm font-semibold text-[#23221F] block">
                Include full complaint draft text in Trust &amp; Privacy exports
              </span>
              <span className="text-xs sm:text-sm text-[#57554E] block">
                When turned off, JSON and summary exports record draft status without exporting edited complaint sections.
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.includeComplaintDraftsInExport}
              onChange={(e) => {
                updatePrivacySettings({
                  includeComplaintDraftsInExport: e.target.checked,
                });
                showNotice("Updated complaint draft export preference.");
              }}
              className="mt-1 h-4 w-4 rounded border-[#DDD8CE] text-[#005C55] focus:ring-[#005C55] cursor-pointer"
            />
          </label>

          <label className="p-5 sm:px-8 flex items-start justify-between gap-4 cursor-pointer hover:bg-[#FAF8F5] transition-colors">
            <div className="space-y-0.5">
              <span className="text-sm font-semibold text-[#23221F] block">
                Show browser storage keys &amp; byte sizes in Privacy Overview
              </span>
              <span className="text-xs sm:text-sm text-[#57554E] block">
                Displays the exact localStorage keys and estimated data footprint used by Tracewise.
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.showStorageDiagnostics}
              onChange={(e) => {
                updatePrivacySettings({
                  showStorageDiagnostics: e.target.checked,
                });
                showNotice(
                  e.target.checked
                    ? "Enabled browser storage key diagnostics in Privacy Overview."
                    : "Hid browser storage key diagnostics."
                );
              }}
              className="mt-1 h-4 w-4 rounded border-[#DDD8CE] text-[#005C55] focus:ring-[#005C55] cursor-pointer"
            />
          </label>
        </div>

        <div className="px-6 py-4 sm:px-8 bg-[#FAF8F5] flex items-start gap-2.5 text-xs text-[#57554E]">
          <Info className="h-4 w-4 text-[#005C55] flex-shrink-0 mt-0.5" />
          <span>
            These settings control local UI and Trust &amp; Privacy export behavior in this browser only.
          </span>
        </div>
      </section>
    </div>
  );
};
