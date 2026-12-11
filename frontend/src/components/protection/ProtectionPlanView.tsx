"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Circle,
  ExternalLink,
  FileWarning,
  Loader2,
  LockKeyhole,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  CaseFollowUp,
  countCompletedProtectionActions,
  createFollowUp,
  CyberXCase,
  isProtectionRecommendationCompleted,
  makeProtectionKey,
  setProtectionStepCompleted,
  upsertBackendFollowUp,
  upsertBackendProtectionStep,
} from "@/lib/caseSessionStore";
import {
  buildProtectionPlan,
  ProtectionRecommendation,
  RecommendationPriority,
} from "@/lib/protectionEngine";
import { ApiError } from "@/services/apiClient";
import { recoveryService } from "@/services/recoveryService";

interface ProtectionPlanViewProps {
  caseItem: CyberXCase;
  followUps: CaseFollowUp[];
  protectionProgress: Record<string, boolean>;
}

export const ProtectionPlanView: React.FC<ProtectionPlanViewProps> = ({
  caseItem,
  followUps,
  protectionProgress,
}) => {
  const { user, configured } = useAuth();
  const isBackendMode = Boolean(configured && user);
  const plan = buildProtectionPlan(caseItem.data, {
    storageMode: isBackendMode ? "account" : "local",
  });

  const [busyStepIds, setBusyStepIds] = useState<Set<string>>(() => new Set());
  const [addingFollowUpIds, setAddingFollowUpIds] = useState<Set<string>>(
    () => new Set()
  );
  const [actionErrorState, setActionErrorState] = useState<{
    message: string;
    retry: () => Promise<void>;
  } | null>(null);

  // Map existing Follow-ups by sourceKey for O(1) duplicate prevention & status sync
  const followUpBySourceKey = new Map<string, CaseFollowUp>();
  for (const fu of followUps) {
    if (fu.caseId === caseItem.id && fu.sourceKey) {
      followUpBySourceKey.set(fu.sourceKey, fu);
    }
  }

  const isRecommendationCompleted = (recId: string): boolean =>
    isProtectionRecommendationCompleted(
      caseItem.id,
      recId,
      protectionProgress,
      followUps
    );

  const completedCount = countCompletedProtectionActions(
    caseItem.id,
    plan.recommendations.map((r) => r.id),
    protectionProgress,
    followUps
  );

  const handleToggleStep = async (recId: string, nextCompleted: boolean) => {
    if (busyStepIds.has(recId)) return;

    if (!isBackendMode || !user) {
      setProtectionStepCompleted(caseItem.id, recId, nextCompleted);
      return;
    }

    const execute = async () => {
      setActionErrorState(null);
      setBusyStepIds((prev) => new Set(prev).add(recId));
      try {
        await recoveryService.setProtectionStepCompleted(
          caseItem.id,
          recId,
          nextCompleted
        );
        upsertBackendProtectionStep(user.id, caseItem.id, recId, nextCompleted);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status === 401
            ? "Session expired. Sign in again to save step progress."
            : err instanceof Error && err.message
            ? err.message
            : "Could not save protection step progress.";
        setActionErrorState({ message: msg, retry: execute });
      } finally {
        setBusyStepIds((prev) => {
          const next = new Set(prev);
          next.delete(recId);
          return next;
        });
      }
    };

    await execute();
  };

  const handleAddToFollowUps = async (rec: ProtectionRecommendation) => {
    const key = makeProtectionKey(caseItem.id, rec.id);
    if (followUpBySourceKey.has(key) || addingFollowUpIds.has(rec.id)) {
      return;
    }

    const currentlyCompleted = isRecommendationCompleted(rec.id);

    if (!isBackendMode || !user) {
      createFollowUp({
        caseId: caseItem.id,
        sourceKey: key,
        title: rec.title,
        description: rec.description,
        sourceModule: "Protection & Recovery",
        originNote: `Protection & Recovery — ${rec.priority} priority`,
        status: currentlyCompleted ? "Completed" : "Pending",
      });
      return;
    }

    const execute = async () => {
      setActionErrorState(null);
      setAddingFollowUpIds((prev) => new Set(prev).add(rec.id));
      try {
        const created = await recoveryService.createFollowUp({
          caseId: caseItem.id,
          sourceKey: key,
          title: rec.title,
          description: rec.description,
          sourceModule: "Protection & Recovery",
          originNote: `Protection & Recovery — ${rec.priority} priority`,
          status: currentlyCompleted ? "Completed" : "Pending",
        });
        upsertBackendFollowUp(user.id, created);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status === 401
            ? "Session expired. Sign in again to add follow-up."
            : err instanceof Error && err.message
            ? err.message
            : "Could not create follow-up action.";
        setActionErrorState({ message: msg, retry: execute });
      } finally {
        setAddingFollowUpIds((prev) => {
          const next = new Set(prev);
          next.delete(rec.id);
          return next;
        });
      }
    };

    await execute();
  };

  const getPriorityBadgeClass = (priority: RecommendationPriority) => {
    switch (priority) {
      case "Immediate":
        return "bg-[#EFF6FF] text-[#1E4E79] border-blue-200";
      case "Important":
        return "bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]";
      case "Preventive":
      default:
        return "bg-slate-100 text-[#475569] border-slate-300";
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden divide-y divide-slate-200">
      {/* 1. Incident Context & Progress Header */}
      <div className="p-6 sm:p-7 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]">
                {plan.categoryTitle}
              </span>
              <span className="text-xs text-[#475569]">
                Case Status: <strong className="text-[#0B1F3A]">{caseItem.status}</strong>
              </span>
            </div>

            <h2 className="text-lg sm:text-xl font-bold text-[#0B1F3A] break-words">
              {caseItem.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
            <span className="px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs sm:text-sm font-semibold text-[#0B1F3A] tabular-nums">
              {completedCount} of {plan.recommendations.length} actions completed
            </span>

            <Link
              href={`/support-marketplace?caseId=${encodeURIComponent(caseItem.id)}&tab=complaint`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium text-[#0F766E] bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#99F6E4] transition-colors"
            >
              <span>Prepare Complaint</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>

            <Link
              href={`/support-marketplace?caseId=${encodeURIComponent(caseItem.id)}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium text-[#0B1F3A] bg-white hover:bg-slate-50 border border-slate-300 transition-colors"
            >
              <span>Find Support</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>

            <Link
              href={`/cases?caseId=${encodeURIComponent(caseItem.id)}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium text-[#1E4E79] bg-[#EFF6FF] hover:bg-blue-100 border border-blue-200 transition-colors"
            >
              <span>View Case Report</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Unconfirmed / Missing Details Notice */}
        {plan.unconfirmedItems.length > 0 && (
          <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 flex items-start gap-3">
            <AlertCircle className="h-4 w-4 text-[#1E4E79] flex-shrink-0 mt-0.5" />
            <div className="space-y-1.5 text-xs sm:text-sm text-[#334155]">
              <p className="font-semibold text-[#0B1F3A]">
                Details still unconfirmed in this incident
              </p>
              <ul className="list-disc pl-4 space-y-1">
                {plan.unconfirmedItems.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
              <p className="pt-0.5">
                <Link
                  href={`/incident-analysis?caseId=${encodeURIComponent(caseItem.id)}`}
                  className="font-semibold text-[#1E4E79] hover:underline"
                >
                  Update incident details in Discovery & Intelligence
                </Link>{" "}
                if you confirm any of these items.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* 2. Prioritised Protection & Recovery Actions (Main Focus) */}
      <section aria-label="Prioritised recovery actions" className="p-6 sm:p-7 space-y-5">
        <div className="space-y-1">
          <h3 className="text-base sm:text-lg font-bold text-[#0B1F3A]">
            Prioritised Protection & Recovery Actions
          </h3>
          <p className="text-xs sm:text-sm text-[#475569]">
            Rule-based recommendations tailored to what you reported. Mark steps complete as you go or add items to Follow-ups.
          </p>
        </div>

        {actionErrorState && (
          <div
            role="alert"
            className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-rose-900"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>{actionErrorState.message}</span>
            </div>
            <button
              type="button"
              onClick={() => void actionErrorState.retry()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-rose-300 text-rose-900 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}

        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
          {plan.recommendations.map((rec) => {
            const key = makeProtectionKey(caseItem.id, rec.id);
            const linkedFollowUp = followUpBySourceKey.get(key);
            const completed = isRecommendationCompleted(rec.id);
            const isToggling = busyStepIds.has(rec.id);
            const isAddingFollowUp = addingFollowUpIds.has(rec.id);

            return (
              <div
                key={rec.id}
                className={`p-4 sm:p-5 transition-colors ${
                  completed ? "bg-[#F8FAFC]/80" : "bg-white"
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <button
                      type="button"
                      disabled={isToggling}
                      onClick={() => void handleToggleStep(rec.id, !completed)}
                      aria-label={
                        completed
                          ? `Mark "${rec.title}" as not completed`
                          : `Mark "${rec.title}" as completed`
                      }
                      aria-pressed={completed}
                      className="mt-0.5 text-[#1E4E79] hover:text-[#0F766E] transition-colors cursor-pointer flex-shrink-0 disabled:opacity-60"
                    >
                      {isToggling ? (
                        <Loader2 className="h-5 w-5 animate-spin text-[#1E4E79]" />
                      ) : completed ? (
                        <CheckCircle2 className="h-5 w-5 text-[#0F766E]" />
                      ) : (
                        <Circle className="h-5 w-5 text-slate-400 hover:text-[#1E4E79]" />
                      )}
                    </button>

                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getPriorityBadgeClass(
                            rec.priority
                          )}`}
                        >
                          {rec.priority}
                        </span>
                        <span className="text-xs font-medium text-[#475569]">
                          {rec.phase}
                        </span>
                      </div>

                      <h4
                        className={`text-sm sm:text-base font-semibold ${
                          completed
                            ? "text-slate-500 line-through"
                            : "text-[#0B1F3A]"
                        }`}
                      >
                        {rec.title}
                      </h4>

                      <p className="text-sm text-[#334155] leading-relaxed">
                        {rec.description}
                      </p>

                      <p className="text-xs text-[#475569]">
                        <strong className="font-medium text-[#0B1F3A]">Why shown:</strong>{" "}
                        {rec.rationale}
                      </p>

                      {rec.officialLink && (
                        <div className="pt-0.5">
                          <a
                            href={rec.officialLink.href}
                            target={
                              rec.officialLink.href.startsWith("http")
                                ? "_blank"
                                : undefined
                            }
                            rel={
                              rec.officialLink.href.startsWith("http")
                                ? "noopener noreferrer"
                                : undefined
                            }
                            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#1E4E79] hover:text-[#0B1F3A] underline decoration-[#1E4E79]/40 underline-offset-2"
                          >
                            <span>{rec.officialLink.label}</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Follow-up Integration */}
                  <div className="flex items-center gap-2 flex-shrink-0 pl-8 lg:pl-0">
                    {linkedFollowUp ? (
                      <Link
                        href={`/follow-ups?caseId=${encodeURIComponent(caseItem.id)}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4] hover:bg-[#CCFBF1] transition-colors"
                      >
                        <span>In Follow-ups: {linkedFollowUp.status}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={isAddingFollowUp}
                        onClick={() => void handleAddToFollowUps(rec)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#1E4E79] bg-white hover:bg-[#EFF6FF] border border-slate-300 hover:border-blue-200 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {isAddingFollowUp ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {isAddingFollowUp ? "Adding..." : "Add to Follow-ups"}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Evidence Preservation (Distinct from Recovery Actions) */}
      <section aria-label="Evidence preservation" className="p-6 sm:p-7 space-y-3 bg-[#F8FAFC]/60">
        <div className="flex items-center gap-2">
          <FileWarning className="h-4 w-4 text-[#0F766E]" />
          <h3 className="text-base font-bold text-[#0B1F3A]">
            Evidence Preservation (Separate from Active Recovery)
          </h3>
        </div>
        <p className="text-xs sm:text-sm text-[#475569]">
          Before blocking contacts, resetting devices, or clearing chats, keep unmodified records in case your bank or law enforcement asks for proof.
        </p>
        <ul className="space-y-2 text-sm text-[#334155] list-disc pl-5">
          {plan.evidencePreservationSteps.map((step) => (
            <li key={step} className="leading-relaxed">
              {step}
            </li>
          ))}
        </ul>
      </section>

      {/* 4. Account & Information Security Guidance + Official Resources */}
      <section aria-label="Account security and official reporting" className="p-6 sm:p-7 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Account & Information Security Guidance */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#0F766E]" />
              <h3 className="text-base font-bold text-[#0B1F3A]">
                Account & Information Security Guidance
              </h3>
            </div>
            <ul className="space-y-2.5 text-sm text-[#334155] list-disc pl-5">
              {plan.accountSecurityTips.map((tip) => (
                <li key={tip} className="leading-relaxed">
                  {tip}
                </li>
              ))}
            </ul>
          </div>

          {/* Official Indian Reporting Resources */}
          <div className="space-y-3">
            <h3 className="text-base font-bold text-[#0B1F3A]">
              Official Indian Reporting & Support Channels
            </h3>
            <p className="text-xs sm:text-sm text-[#475569]">
              CyberX does not file complaints or contact banks on your behalf. Use official channels directly:
            </p>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-[#F8FAFC]">
              {plan.officialResources.map((res) => (
                <a
                  key={res.label}
                  href={res.href}
                  target={res.href.startsWith("http") ? "_blank" : undefined}
                  rel={
                    res.href.startsWith("http")
                      ? "noopener noreferrer"
                      : undefined
                  }
                  className="px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm hover:bg-white transition-colors first:rounded-t-xl last:rounded-b-xl"
                >
                  <span className="font-medium text-[#0B1F3A]">
                    {res.label}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-[#1E4E79] flex-shrink-0">
                    {res.authority}
                    {res.href.startsWith("http") && (
                      <ExternalLink className="h-3.5 w-3.5" />
                    )}
                  </span>
                </a>
              ))}
            </div>
          </div>
        </div>

        {/* Privacy & Scope Disclaimer */}
        <div className="rounded-xl bg-[#F0FDFA] border border-[#99F6E4] p-4 flex items-start gap-3 text-xs sm:text-sm text-[#334155]">
          <LockKeyhole className="h-4 w-4 text-[#0F766E] flex-shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="font-semibold text-[#0B1F3A]">
              Guidance & Privacy Notice:
            </strong>{" "}
            Never share passwords, PINs, or OTPs. Recommendations here are structured guidance based solely on your recorded answers—CyberX cannot guarantee fund reversals or account restoration.
          </p>
        </div>
      </section>
    </div>
  );
};
