"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Loader2,
  LockKeyhole,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  CaseFollowUp,
  createFollowUp,
  CyberXCase,
  makeSupportSourceKey,
  mapSupportStatusToFollowUpStatus,
  removeBackendSavedSupport,
  removeSavedSupport,
  SavedSupportEntry,
  SupportCategory,
  SupportContactStatus,
  SupportProviderKind,
  updateSavedSupportNotes,
  updateSavedSupportStatus,
  upsertBackendFollowUp,
  upsertBackendSavedSupport,
  upsertSavedSupport,
} from "@/lib/caseSessionStore";
import {
  buildRecommendedSupport,
  PROVIDER_KIND_LABELS,
  SUPPORT_CATALOG,
  SUPPORT_CATEGORIES,
  SupportOption,
} from "@/lib/supportEngine";
import { getCategoryMeta } from "@/lib/discoveryEngine";
import { ApiError } from "@/services/apiClient";
import { recoveryService } from "@/services/recoveryService";

interface SupportMarketplaceViewProps {
  caseItem: CyberXCase | null;
  savedSupport: SavedSupportEntry[];
  followUps: CaseFollowUp[];
  onOpenComplaintPreparation?: () => void;
}

export const SupportMarketplaceView: React.FC<SupportMarketplaceViewProps> = ({
  caseItem,
  savedSupport,
  followUps,
  onOpenComplaintPreparation,
}) => {
  const { user, configured } = useAuth();
  const isBackendMode = Boolean(configured && user);

  // Collapsed by default: resources reveal only when the user selects a category
  const [exploreCategory, setExploreCategory] = useState<SupportCategory | null>(
    null
  );
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState("");
  const [busyOptionIds, setBusyOptionIds] = useState<Set<string>>(
    () => new Set()
  );
  const [busyEntryIds, setBusyEntryIds] = useState<Set<string>>(() => new Set());
  const [actionErrorState, setActionErrorState] = useState<{
    message: string;
    retry: () => Promise<void>;
  } | null>(null);

  const recommendations = useMemo(
    () => (caseItem ? buildRecommendedSupport(caseItem.data) : []),
    [caseItem]
  );

  const recommendedIds = useMemo(
    () => new Set(recommendations.map((r) => r.id)),
    [recommendations]
  );

  const activeCaseSaved = useMemo(() => {
    if (!caseItem) return [];
    return savedSupport.filter((item) => item.caseId === caseItem.id);
  }, [caseItem, savedSupport]);

  const savedByOptionId = useMemo(() => {
    const map = new Map<string, SavedSupportEntry>();
    for (const item of activeCaseSaved) {
      map.set(item.optionId, item);
    }
    return map;
  }, [activeCaseSaved]);

  const followUpBySourceKey = useMemo(() => {
    const map = new Map<string, CaseFollowUp>();
    for (const fu of followUps) {
      if (fu.sourceKey) {
        map.set(fu.sourceKey, fu);
      }
    }
    return map;
  }, [followUps]);

  const selectedCategoryMeta = useMemo(
    () =>
      exploreCategory
        ? SUPPORT_CATEGORIES.find((c) => c.id === exploreCategory)
        : undefined,
    [exploreCategory]
  );

  // Exclude items already shown in Recommended Support above to avoid duplicate cards/links
  const categoryOptions = useMemo(() => {
    if (!exploreCategory) return [];
    return SUPPORT_CATALOG.filter(
      (item) =>
        item.category === exploreCategory && !recommendedIds.has(item.id)
    );
  }, [exploreCategory, recommendedIds]);

  const hiddenDuplicateCount = useMemo(() => {
    if (!exploreCategory) return 0;
    return SUPPORT_CATALOG.filter(
      (item) =>
        item.category === exploreCategory && recommendedIds.has(item.id)
    ).length;
  }, [exploreCategory, recommendedIds]);

  const getProviderKindBadgeClass = (kind: SupportProviderKind) => {
    switch (kind) {
      case "official_government":
        return "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25";
      case "institutional_guidance":
        return "bg-[#F6ECE6] text-[#794225] border-[#794225]/25";
      case "independent_category":
      default:
        return "bg-[#EAE6DD] text-[#57554E] border-[#DDD8CE]";
    }
  };

  const handleSaveOption = async (option: SupportOption) => {
    if (!caseItem || busyOptionIds.has(option.id)) return;
    const existing = savedByOptionId.get(option.id);

    if (!isBackendMode || !user) {
      if (existing) {
        removeSavedSupport(existing.id);
        return;
      }
      upsertSavedSupport({
        caseId: caseItem.id,
        optionId: option.id,
        title: option.title,
        category: option.category,
        providerKind: option.providerKind,
        status: "Saved",
      });
      return;
    }

    const execute = async () => {
      setActionErrorState(null);
      setBusyOptionIds((prev) => new Set(prev).add(option.id));
      try {
        if (existing) {
          await recoveryService.deleteSavedSupport(existing.id);
          removeBackendSavedSupport(user.id, existing.id);
        } else {
          const saved = await recoveryService.upsertSavedSupport({
            caseId: caseItem.id,
            optionId: option.id,
            title: option.title,
            category: option.category,
            providerKind: option.providerKind,
            status: "Saved",
          });
          upsertBackendSavedSupport(user.id, saved);
        }
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status === 401
            ? "Session expired. Sign in again to save support resources."
            : err instanceof Error && err.message
            ? err.message
            : "Could not update saved support resource.";
        setActionErrorState({ message: msg, retry: execute });
      } finally {
        setBusyOptionIds((prev) => {
          const next = new Set(prev);
          next.delete(option.id);
          return next;
        });
      }
    };

    await execute();
  };

  const handleAddOptionToFollowUps = async (option: {
    id: string;
    title: string;
    category: SupportCategory;
    providerKind: SupportProviderKind;
    description: string;
  }) => {
    if (!caseItem || busyOptionIds.has(option.id)) return;
    const sourceKey = makeSupportSourceKey(caseItem.id, option.id);
    if (followUpBySourceKey.has(sourceKey)) return;

    const existingSaved = savedByOptionId.get(option.id);
    const contactStatus: SupportContactStatus =
      existingSaved?.status ?? "Planning to Contact";

    if (!isBackendMode || !user) {
      if (!existingSaved) {
        upsertSavedSupport({
          caseId: caseItem.id,
          optionId: option.id,
          title: option.title,
          category: option.category,
          providerKind: option.providerKind,
          status: contactStatus,
        });
      }

      createFollowUp({
        caseId: caseItem.id,
        sourceKey,
        title: `Contact / Review: ${option.title}`,
        description: option.description,
        sourceModule: "Support Marketplace",
        originNote: `Support Marketplace — ${PROVIDER_KIND_LABELS[option.providerKind]}`,
        status: mapSupportStatusToFollowUpStatus(contactStatus),
      });
      return;
    }

    const execute = async () => {
      setActionErrorState(null);
      setBusyOptionIds((prev) => new Set(prev).add(option.id));
      try {
        if (!existingSaved) {
          const saved = await recoveryService.upsertSavedSupport({
            caseId: caseItem.id,
            optionId: option.id,
            title: option.title,
            category: option.category,
            providerKind: option.providerKind,
            status: contactStatus,
          });
          upsertBackendSavedSupport(user.id, saved);
        }

        const created = await recoveryService.createFollowUp({
          caseId: caseItem.id,
          sourceKey,
          title: `Contact / Review: ${option.title}`,
          description: option.description,
          sourceModule: "Support Marketplace",
          originNote: `Support Marketplace — ${PROVIDER_KIND_LABELS[option.providerKind]}`,
          status: mapSupportStatusToFollowUpStatus(contactStatus),
        });
        upsertBackendFollowUp(user.id, created);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status === 401
            ? "Session expired. Sign in again to add follow-up."
            : err instanceof Error && err.message
            ? err.message
            : "Could not add support channel to follow-ups.";
        setActionErrorState({ message: msg, retry: execute });
      } finally {
        setBusyOptionIds((prev) => {
          const next = new Set(prev);
          next.delete(option.id);
          return next;
        });
      }
    };

    await execute();
  };

  const handleSavedStatusChange = async (
    entry: SavedSupportEntry,
    nextStatus: SupportContactStatus
  ) => {
    if (busyEntryIds.has(entry.id)) return;
    if (!isBackendMode || !user) {
      updateSavedSupportStatus(entry.id, nextStatus);
      return;
    }

    const execute = async () => {
      setActionErrorState(null);
      setBusyEntryIds((prev) => new Set(prev).add(entry.id));
      try {
        const updated = await recoveryService.updateSavedSupport(entry.id, {
          status: nextStatus,
        });
        upsertBackendSavedSupport(user.id, updated);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status === 401
            ? "Session expired. Sign in again to update support status."
            : err instanceof Error && err.message
            ? err.message
            : "Could not update support contact status.";
        setActionErrorState({ message: msg, retry: execute });
      } finally {
        setBusyEntryIds((prev) => {
          const next = new Set(prev);
          next.delete(entry.id);
          return next;
        });
      }
    };

    await execute();
  };

  const handleSaveEntryNote = async (entry: SavedSupportEntry) => {
    if (busyEntryIds.has(entry.id)) return;
    if (!isBackendMode || !user) {
      updateSavedSupportNotes(entry.id, draftNote);
      setEditingNoteId(null);
      return;
    }

    const execute = async () => {
      setActionErrorState(null);
      setBusyEntryIds((prev) => new Set(prev).add(entry.id));
      try {
        const updated = await recoveryService.updateSavedSupport(entry.id, {
          notes: draftNote,
        });
        upsertBackendSavedSupport(user.id, updated);
        setEditingNoteId(null);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status === 401
            ? "Session expired. Sign in again to save note."
            : err instanceof Error && err.message
            ? err.message
            : "Could not save note for support resource.";
        setActionErrorState({ message: msg, retry: execute });
      } finally {
        setBusyEntryIds((prev) => {
          const next = new Set(prev);
          next.delete(entry.id);
          return next;
        });
      }
    };

    await execute();
  };

  const handleRemoveSavedEntry = async (entry: SavedSupportEntry) => {
    if (busyEntryIds.has(entry.id)) return;
    if (!isBackendMode || !user) {
      removeSavedSupport(entry.id);
      return;
    }

    const execute = async () => {
      setActionErrorState(null);
      setBusyEntryIds((prev) => new Set(prev).add(entry.id));
      try {
        await recoveryService.deleteSavedSupport(entry.id);
        removeBackendSavedSupport(user.id, entry.id);
      } catch (err) {
        const msg =
          err instanceof ApiError && err.status === 401
            ? "Session expired. Sign in again to remove saved support."
            : err instanceof Error && err.message
            ? err.message
            : "Could not remove saved support resource.";
        setActionErrorState({ message: msg, retry: execute });
      } finally {
        setBusyEntryIds((prev) => {
          const next = new Set(prev);
          next.delete(entry.id);
          return next;
        });
      }
    };

    await execute();
  };

  const renderOptionActions = (option: SupportOption) => {
    if (!caseItem) return null;
    const saved = savedByOptionId.get(option.id);
    const sourceKey = makeSupportSourceKey(caseItem.id, option.id);
    const linkedFollowUp = followUpBySourceKey.get(sourceKey);
    const isBusy = busyOptionIds.has(option.id);

    return (
      <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleSaveOption(option)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
            saved
              ? "bg-[#E6F3F0] text-[#004741] border-[#005C55]/25 hover:bg-[#DCECE9]"
              : "bg-white text-[#23221F] border-[#DDD8CE] hover:bg-[#F4F1EA]"
          }`}
        >
          {isBusy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : saved ? (
            <BookmarkCheck className="h-3.5 w-3.5" />
          ) : (
            <Bookmark className="h-3.5 w-3.5" />
          )}
          <span>{saved ? "Saved" : "Save"}</span>
        </button>

        {linkedFollowUp ? (
          <Link
            href={`/follow-ups?caseId=${encodeURIComponent(caseItem.id)}`}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-[#E6F3F0] text-[#004741] border border-[#005C55]/20 hover:bg-[#DCECE9] transition-colors"
          >
            <span>In Follow-ups: {linkedFollowUp.status}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        ) : (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleAddOptionToFollowUps(option)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold text-[#005C55] bg-white hover:bg-[#E6F3F0]/50 border border-[#DDD8CE] hover:border-[#005C55]/40 transition-colors cursor-pointer disabled:opacity-60"
          >
            {isBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            <span>Add to Follow-ups</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm overflow-hidden divide-y divide-[#DDD8CE]">
      {/* 1. Incident Context + Focused Top 2–3 Recommendations */}
      {actionErrorState && (
        <div
          role="alert"
          className="bg-[#FDF2F2] px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-[#BA1A1A]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{actionErrorState.message}</span>
          </div>
          <button
            type="button"
            onClick={() => void actionErrorState.retry()}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-white border border-[#BA1A1A]/30 text-[#BA1A1A] text-xs font-semibold hover:bg-[#FDF2F2] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {caseItem && (
        <>
          <div className="p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full font-ui-mono text-[11px] font-medium bg-[#E6F3F0] text-[#004741] border border-[#005C55]/20">
                  {getCategoryMeta(caseItem.data.category)?.title ||
                    "General Incident"}
                </span>
                <span className="text-xs text-[#57554E]">
                  Case Status:{" "}
                  <strong className="text-[#23221F]">{caseItem.status}</strong>
                </span>
              </div>
              <h2 className="font-editorial text-xl sm:text-2xl font-normal text-[#23221F] break-words">
                {caseItem.title}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              {onOpenComplaintPreparation && (
                <button
                  type="button"
                  onClick={onOpenComplaintPreparation}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs sm:text-sm font-semibold text-white bg-[#005C55] hover:bg-[#004741] shadow-sm transition-colors cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Prepare Complaint Draft</span>
                </button>
              )}
              <Link
                href={`/protection?caseId=${encodeURIComponent(caseItem.id)}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium text-[#23221F] bg-white hover:bg-[#F4F1EA] border border-[#DDD8CE] transition-colors"
              >
                <span>Protection &amp; Recovery</span>
              </Link>
              <Link
                href={`/cases?caseId=${encodeURIComponent(caseItem.id)}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold text-[#004741] bg-[#E6F3F0] hover:bg-[#DCECE9] border border-[#005C55]/20 transition-colors"
              >
                <span>View Case Report</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <section
            aria-label="Recommended support for this case"
            className="p-6 sm:p-7 space-y-4"
          >
            <div className="space-y-1">
              <h3 className="font-editorial text-lg sm:text-xl font-normal text-[#23221F]">
                Top Recommended Support ({recommendations.length})
              </h3>
              <p className="text-xs sm:text-sm text-[#57554E]">
                Focused support channels matched from your incident details. Explore additional categories below if needed.
              </p>
            </div>

            <div className="divide-y divide-[#DDD8CE] border border-[#DDD8CE] rounded-xl overflow-hidden">
              {recommendations.map((item) => (
                <div
                  key={item.id}
                  className="p-4 sm:p-5 bg-white flex flex-col lg:flex-row lg:items-start justify-between gap-4"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-ui-mono text-[10px] font-medium border ${getProviderKindBadgeClass(
                          item.providerKind
                        )}`}
                      >
                        {PROVIDER_KIND_LABELS[item.providerKind]}
                      </span>
                      <span className="text-xs font-medium text-[#57554E]">
                        {item.purposeLabel}
                      </span>
                    </div>

                    <h4 className="text-sm sm:text-base font-semibold text-[#23221F]">
                      {item.title}
                    </h4>

                    <p className="text-sm text-[#57554E] leading-relaxed">
                      {item.description}
                    </p>

                    <p className="text-xs text-[#23221F] bg-[#FAF8F5] border border-[#DDD8CE] rounded-lg px-3 py-2">
                      <strong className="font-semibold text-[#005C55]">
                        Why relevant:{" "}
                      </strong>
                      {item.relevanceReason}
                    </p>

                    <p className="text-xs text-[#57554E] leading-relaxed">
                      {item.limitationsOrScope}
                    </p>

                    {item.externalLink && (
                      <div className="pt-0.5">
                        <a
                          href={item.externalLink.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#005C55] hover:text-[#004741] underline decoration-[#005C55]/40 underline-offset-2"
                        >
                          <span>{item.externalLink.label}</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    )}
                  </div>

                  {renderOptionActions(item)}
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {/* 2. Explore Support Categories (Progressive Disclosure) */}
      <section
        aria-label="Explore support categories"
        className="p-6 sm:p-7 space-y-4"
      >
        <div className="space-y-1">
          <h3 className="font-editorial text-lg sm:text-xl font-normal text-[#23221F]">
            Explore Support Categories
          </h3>
          <p className="text-xs sm:text-sm text-[#57554E]">
            Select a category below to view additional official portals or independent professional categories.
          </p>
        </div>

        {/* Category Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {SUPPORT_CATEGORIES.map((cat) => {
            const isSelected = exploreCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-expanded={isSelected}
                onClick={() =>
                  setExploreCategory((prev) =>
                    prev === cat.id ? null : cat.id
                  )
                }
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                  isSelected
                    ? "bg-[#E6F3F0] border-[#005C55] text-[#23221F]"
                    : "bg-[#FAF8F5] border-[#DDD8CE] hover:border-[#74736A] hover:bg-white text-[#23221F]"
                }`}
              >
                <span className="text-sm font-semibold">{cat.title}</span>
                {isSelected ? (
                  <ChevronUp className="h-4 w-4 text-[#005C55] flex-shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#74736A] flex-shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {/* Revealed Resources ONLY when a user selects a category */}
        {selectedCategoryMeta && (
          <div className="space-y-3 pt-2">
            <p className="text-xs sm:text-sm text-[#57554E] bg-[#FAF8F5] border border-[#DDD8CE] rounded-xl px-4 py-3">
              <strong className="font-semibold text-[#23221F]">
                {selectedCategoryMeta.title}:{" "}
              </strong>
              {selectedCategoryMeta.summary}
              {hiddenDuplicateCount > 0 && (
                <span className="text-[#57554E]">
                  {" "}
                  ({hiddenDuplicateCount} primary recommendation
                  {hiddenDuplicateCount === 1 ? "" : "s"} in this category{" "}
                  {hiddenDuplicateCount === 1 ? "is" : "are"} already shown above.)
                </span>
              )}
            </p>

            {categoryOptions.length === 0 ? (
              <p className="text-xs sm:text-sm text-[#57554E] px-1">
                All resources in {selectedCategoryMeta.title} are already shown in Top Recommended Support above.
              </p>
            ) : (
              <div className="divide-y divide-[#DDD8CE] border border-[#DDD8CE] rounded-xl overflow-hidden">
                {categoryOptions.map((option) => (
                  <div
                    key={option.id}
                    className="p-4 sm:p-5 bg-white flex flex-col lg:flex-row lg:items-start justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-ui-mono text-[10px] font-medium border ${getProviderKindBadgeClass(
                            option.providerKind
                          )}`}
                        >
                          {PROVIDER_KIND_LABELS[option.providerKind]}
                        </span>
                      </div>

                      <h4 className="text-sm sm:text-base font-semibold text-[#23221F]">
                        {option.title}
                      </h4>

                      <p className="text-sm text-[#57554E] leading-relaxed">
                        {option.description}
                      </p>

                      <p className="text-xs text-[#57554E] leading-relaxed">
                        {option.limitationsOrScope}
                      </p>

                      {option.externalLink && (
                        <div className="pt-0.5">
                          <a
                            href={option.externalLink.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#005C55] hover:text-[#004741] underline decoration-[#005C55]/40 underline-offset-2"
                          >
                            <span>{option.externalLink.label}</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      )}
                    </div>

                    {renderOptionActions(option)}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Saved Support & Contact Tracking */}
      {caseItem && (
        <section
          aria-label="Saved support and contact tracking"
          className="p-6 sm:p-7 space-y-5 bg-[#FAF8F5]"
        >
          <div className="space-y-1">
            <h3 className="font-editorial text-lg sm:text-xl font-normal text-[#23221F]">
              Saved Support &amp; Contact Tracking
            </h3>
            <p className="text-xs sm:text-sm text-[#57554E]">
              Track which support channels you plan to contact for this incident. Updating status does not send messages or book appointments automatically.
            </p>
          </div>

          <div className="rounded-xl bg-[#E6F3F0] border border-[#005C55]/20 p-3.5 flex items-start gap-2.5 text-xs sm:text-sm text-[#57554E]">
            <LockKeyhole className="h-4 w-4 text-[#005C55] flex-shrink-0 mt-0.5" />
            <p>
              <strong className="font-semibold text-[#23221F]">
                Privacy reminder:
              </strong>{" "}
              Keep notes brief and never store passwords, OTPs, PINs, card numbers, or sensitive banking credentials here.
            </p>
          </div>

          {activeCaseSaved.length === 0 ? (
            <div className="rounded-xl bg-white border border-[#DDD8CE] p-6 text-center text-sm text-[#57554E]">
              No support options saved for this incident yet. Click{" "}
              <strong className="text-[#23221F]">Save</strong> on any option above to track your contact progress.
            </div>
          ) : (
            <div className="divide-y divide-[#DDD8CE] border border-[#DDD8CE] rounded-xl bg-white overflow-hidden">
              {activeCaseSaved.map((entry) => {
                const catalogOption = SUPPORT_CATALOG.find(
                  (c) => c.id === entry.optionId
                );
                const linkedFollowUp = followUpBySourceKey.get(
                  makeSupportSourceKey(entry.caseId, entry.optionId)
                );
                const isEditingNote = editingNoteId === entry.id;
                const isEntryBusy = busyEntryIds.has(entry.id);

                return (
                  <div key={entry.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full font-ui-mono text-[10px] font-medium border ${getProviderKindBadgeClass(
                              entry.providerKind
                            )}`}
                          >
                            {PROVIDER_KIND_LABELS[entry.providerKind]}
                          </span>
                          {linkedFollowUp && (
                            <Link
                              href={`/follow-ups?caseId=${encodeURIComponent(
                                caseItem.id
                              )}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-ui-mono text-[10px] font-medium bg-[#E6F3F0] text-[#004741] border border-[#005C55]/20 hover:bg-[#DCECE9]"
                            >
                              Follow-up: {linkedFollowUp.status}
                            </Link>
                          )}
                        </div>
                        <h4 className="text-sm sm:text-base font-semibold text-[#23221F]">
                          {entry.title}
                        </h4>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                        <label
                          htmlFor={`sup-status-${entry.id}`}
                          className="sr-only"
                        >
                          Contact status for {entry.title}
                        </label>
                        <select
                          id={`sup-status-${entry.id}`}
                          value={entry.status}
                          disabled={isEntryBusy}
                          onChange={(e) =>
                            void handleSavedStatusChange(
                              entry,
                              e.target.value as SupportContactStatus
                            )
                          }
                          className="rounded-md bg-[#FAF8F5] border border-[#DDD8CE] px-3 py-2 text-xs sm:text-sm font-semibold text-[#23221F] outline-none focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 cursor-pointer disabled:opacity-60"
                        >
                          <option value="Saved">Saved</option>
                          <option value="Planning to Contact">
                            Planning to Contact
                          </option>
                          <option value="Contacted">Contacted</option>
                          <option value="No Longer Needed">
                            No Longer Needed
                          </option>
                        </select>

                        {!linkedFollowUp && catalogOption && (
                          <button
                            type="button"
                            disabled={busyOptionIds.has(catalogOption.id)}
                            onClick={() =>
                              void handleAddOptionToFollowUps(catalogOption)
                            }
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-md text-xs font-semibold text-[#005C55] bg-white hover:bg-[#E6F3F0]/50 border border-[#DDD8CE] transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Add to Follow-ups</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isEntryBusy}
                          onClick={() => void handleRemoveSavedEntry(entry)}
                          aria-label={`Remove ${entry.title} from saved support`}
                          title="Remove saved support"
                          className="p-2 rounded-md text-[#74736A] hover:text-[#BA1A1A] hover:bg-[#FDF2F2] transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {isEntryBusy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isEditingNote ? (
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          value={draftNote}
                          onChange={(e) => setDraftNote(e.target.value)}
                          placeholder="Optional reference note (no passwords, OTPs, PINs, or account numbers)..."
                          className="w-full rounded-md bg-white border border-[#DDD8CE] px-3.5 py-2 text-xs sm:text-sm text-[#23221F] placeholder:text-[#74736A] outline-none focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={isEntryBusy}
                            onClick={() => setEditingNoteId(null)}
                            className="px-3 py-1.5 rounded-md text-xs font-medium text-[#57554E] hover:bg-[#F4F1EA] cursor-pointer disabled:opacity-60"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isEntryBusy}
                            onClick={() => void handleSaveEntryNote(entry)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#005C55] text-white hover:bg-[#004741] cursor-pointer disabled:opacity-60"
                          >
                            {isEntryBusy && (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            )}
                            <span>{isEntryBusy ? "Saving..." : "Save Note"}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57554E]">
                        <span>
                          {entry.notes
                            ? `Note: ${entry.notes}`
                            : "No notes added (optional)."}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftNote(entry.notes || "");
                            setEditingNoteId(entry.id);
                          }}
                          className="font-semibold text-[#005C55] hover:underline cursor-pointer"
                        >
                          {entry.notes ? "Edit note" : "Add note"}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
