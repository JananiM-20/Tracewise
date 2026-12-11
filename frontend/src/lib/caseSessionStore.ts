import { DiscoveryMessage, IntakeFormData } from "@/types/intake";
import { deriveConciseCaseTitle } from "@/lib/discoveryEngine";

export type CaseStatus = "Active" | "Under Review" | "Resolved";

export interface AssessmentReviewData {
  executiveSummaryNote?: string;
  complainantContextNote?: string;
  reviewed?: boolean;
  updatedAt: string;
}

export interface CyberXCase {
  id: string;
  title: string;
  status: CaseStatus;
  createdAt: string;
  updatedAt: string;
  reportGenerated: boolean;
  data: IntakeFormData;
  conversationTranscript?: DiscoveryMessage[];
  assessmentReview?: AssessmentReviewData;
}

export type FollowUpStatus = "Pending" | "In Progress" | "Completed";

export type FollowUpSourceModule =
  | "Protection & Recovery"
  | "Discovery & Intelligence"
  | "My Cases & Reports"
  | "Support Marketplace";

export interface CaseFollowUp {
  id: string;
  caseId: string;
  sourceKey?: string;
  title: string;
  description?: string;
  sourceModule: FollowUpSourceModule;
  originNote: string;
  status: FollowUpStatus;
  dueDate?: string;
  createdAt: string;
  updatedAt: string;
}

export type SupportCategory =
  | "financial_grievance"
  | "legal_aid"
  | "technical_support"
  | "platform_support"
  | "emotional_support";

export type SupportProviderKind =
  | "official_government"
  | "institutional_guidance"
  | "independent_category";

export type SupportContactStatus =
  | "Saved"
  | "Planning to Contact"
  | "Contacted"
  | "No Longer Needed";

export interface SavedSupportEntry {
  id: string; // `${caseId}::support::${optionId}`
  caseId: string;
  optionId: string;
  title: string;
  category: SupportCategory;
  providerKind: SupportProviderKind;
  status: SupportContactStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type ComplaintDraftStatus = "Draft" | "Reviewed" | "Exported";

export interface ComplaintDraftSections {
  recipientAuthority: string;
  complainantDetails: string;
  subject: string;
  incidentSummary: string;
  chronologicalTimeline: string;
  platformAccountDetails: string;
  financialImpact: string;
  informationExposed: string;
  evidenceAvailable: string;
  legalProvisions: string;
  requestedAssistance: string;
  formalClosing: string;
}

export interface ComplaintDraftRecord {
  caseId: string;
  status: ComplaintDraftStatus;
  sections: ComplaintDraftSections;
  generatedSections: ComplaintDraftSections;
  confirmedFields: (keyof ComplaintDraftSections)[];
  editedFields: (keyof ComplaintDraftSections)[];
  lastSavedAt: string;
  exportedAt?: string;
}

const STORAGE_KEY = "cyberx_cases_v1";
const CASES_EVENT = "cyberx-cases-updated";
const BACKEND_SYNC_EVENT = "cyberx-backend-sync-updated";
const EMPTY_CASES: CyberXCase[] = [];

export interface BackendCaseSyncState {
  userId: string | null;
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  errorStatus: number | null;
  cases: CyberXCase[];
  protectionProgress: Record<string, boolean>;
  savedSupport: SavedSupportEntry[];
  followUps: CaseFollowUp[];
  complaintDrafts: Record<string, ComplaintDraftRecord>;
}

const DEFAULT_BACKEND_SYNC_STATE: BackendCaseSyncState = {
  userId: null,
  status: "idle",
  error: null,
  errorStatus: null,
  cases: EMPTY_CASES,
  protectionProgress: {},
  savedSupport: [],
  followUps: [],
  complaintDrafts: {},
};

let backendSyncState: BackendCaseSyncState = DEFAULT_BACKEND_SYNC_STATE;

const FOLLOWUPS_STORAGE_KEY = "cyberx_followups_v1";
const FOLLOWUPS_EVENT = "cyberx-followups-updated";
const EMPTY_FOLLOWUPS: CaseFollowUp[] = [];

const PROTECTION_STORAGE_KEY = "cyberx_protection_progress_v1";
const PROTECTION_EVENT = "cyberx-protection-updated";
const EMPTY_PROGRESS: Record<string, boolean> = {};

export interface CyberXPrivacySettings {
  showPrivacyReminders: boolean;
  includeNotesAndEvidenceInExport: boolean;
  includeComplaintDraftsInExport: boolean;
  showStorageDiagnostics: boolean;
}

export const DEFAULT_PRIVACY_SETTINGS: CyberXPrivacySettings = {
  showPrivacyReminders: true,
  includeNotesAndEvidenceInExport: true,
  includeComplaintDraftsInExport: true,
  showStorageDiagnostics: false,
};

const PRIVACY_SETTINGS_STORAGE_KEY = "cyberx_privacy_settings_v1";
const PRIVACY_SETTINGS_EVENT = "cyberx-privacy-settings-updated";

export const CYBERX_STORAGE_KEYS = {
  cases: "cyberx_cases_v1",
  followUps: "cyberx_followups_v1",
  protectionProgress: "cyberx_protection_progress_v1",
  savedSupport: "cyberx_saved_support_v1",
  complaintDrafts: "cyberx_complaint_drafts_v1",
  privacySettings: PRIVACY_SETTINGS_STORAGE_KEY,
} as const;

const SAVED_SUPPORT_STORAGE_KEY = "cyberx_saved_support_v1";
const SAVED_SUPPORT_EVENT = "cyberx-saved-support-updated";
const EMPTY_SAVED_SUPPORT: SavedSupportEntry[] = [];

const COMPLAINT_DRAFTS_STORAGE_KEY = "cyberx_complaint_drafts_v1";
const COMPLAINT_DRAFTS_EVENT = "cyberx-complaint-drafts-updated";
const EMPTY_COMPLAINT_DRAFTS: Record<string, ComplaintDraftRecord> = {};

let cachedRaw: string | null = null;
let cachedParsed: CyberXCase[] = EMPTY_CASES;

let cachedFollowUpsRaw: string | null = null;
let cachedFollowUpsParsed: CaseFollowUp[] = EMPTY_FOLLOWUPS;

let cachedProgressRaw: string | null = null;
let cachedProgressParsed: Record<string, boolean> = EMPTY_PROGRESS;

let cachedSavedSupportRaw: string | null = null;
let cachedSavedSupportParsed: SavedSupportEntry[] = EMPTY_SAVED_SUPPORT;

let cachedDraftsRaw: string | null = null;
let cachedDraftsParsed: Record<string, ComplaintDraftRecord> =
  EMPTY_COMPLAINT_DRAFTS;

let cachedSettingsRaw: string | null = null;
let cachedSettingsParsed: CyberXPrivacySettings = DEFAULT_PRIVACY_SETTINGS;

function sanitizeForStorage(data: IntakeFormData): IntakeFormData {
  return {
    ...data,
    // Blob object URLs do not survive browser reloads; keep file metadata cleanly.
    evidenceFiles: data.evidenceFiles.map((file) => ({
      id: file.id,
      name: file.name,
      size: file.size,
      type: file.type,
    })),
  };
}

export function deriveCaseTitle(data: IntakeFormData): string {
  return deriveConciseCaseTitle(data);
}

function notifyBackendSyncListeners(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CASES_EVENT));
  window.dispatchEvent(new Event(FOLLOWUPS_EVENT));
  window.dispatchEvent(new Event(PROTECTION_EVENT));
  window.dispatchEvent(new Event(SAVED_SUPPORT_EVENT));
  window.dispatchEvent(new Event(COMPLAINT_DRAFTS_EVENT));
  window.dispatchEvent(new Event(BACKEND_SYNC_EVENT));
}

export function getBackendSyncSnapshot(): BackendCaseSyncState {
  return backendSyncState;
}

export function getBackendSyncServerSnapshot(): BackendCaseSyncState {
  return DEFAULT_BACKEND_SYNC_STATE;
}

export function subscribeToBackendSync(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(BACKEND_SYNC_EVENT, handler);
  return () => {
    window.removeEventListener(BACKEND_SYNC_EVENT, handler);
  };
}

export function setBackendSessionUser(userId: string | null): void {
  if (userId === null) {
    if (backendSyncState.userId === null && backendSyncState.status === "idle") {
      return;
    }
    backendSyncState = DEFAULT_BACKEND_SYNC_STATE;
    notifyBackendSyncListeners();
    return;
  }

  if (backendSyncState.userId === userId) {
    return;
  }

  // Clear any prior user's in-memory records immediately without altering localStorage.
  backendSyncState = {
    userId,
    status: "loading",
    error: null,
    errorStatus: null,
    cases: EMPTY_CASES,
    protectionProgress: EMPTY_PROGRESS,
    savedSupport: EMPTY_SAVED_SUPPORT,
    followUps: EMPTY_FOLLOWUPS,
    complaintDrafts: EMPTY_COMPLAINT_DRAFTS,
  };
  notifyBackendSyncListeners();
}

export function setBackendCasesLoading(userId: string): void {
  const sameUser = backendSyncState.userId === userId;
  backendSyncState = {
    userId,
    status: "loading",
    error: null,
    errorStatus: null,
    cases: sameUser ? backendSyncState.cases : EMPTY_CASES,
    protectionProgress: sameUser
      ? backendSyncState.protectionProgress
      : EMPTY_PROGRESS,
    savedSupport: sameUser ? backendSyncState.savedSupport : EMPTY_SAVED_SUPPORT,
    followUps: sameUser ? backendSyncState.followUps : EMPTY_FOLLOWUPS,
    complaintDrafts: sameUser
      ? backendSyncState.complaintDrafts
      : EMPTY_COMPLAINT_DRAFTS,
  };
  notifyBackendSyncListeners();
}

export function setBackendCasesSuccess(userId: string, cases: CyberXCase[]): void {
  if (backendSyncState.userId !== userId) {
    return;
  }
  backendSyncState = {
    ...backendSyncState,
    userId,
    status: "ready",
    error: null,
    errorStatus: null,
    cases,
  };
  notifyBackendSyncListeners();
}

export function setBackendRecoveryDataSuccess(
  userId: string,
  payload: {
    protectionProgress?: Record<string, boolean>;
    savedSupport?: SavedSupportEntry[];
    followUps?: CaseFollowUp[];
  }
): void {
  if (backendSyncState.userId !== userId) {
    return;
  }
  backendSyncState = {
    ...backendSyncState,
    ...(payload.protectionProgress !== undefined
      ? { protectionProgress: payload.protectionProgress }
      : {}),
    ...(payload.savedSupport !== undefined
      ? { savedSupport: payload.savedSupport }
      : {}),
    ...(payload.followUps !== undefined ? { followUps: payload.followUps } : {}),
  };
  notifyBackendSyncListeners();
}

export function upsertBackendProtectionStep(
  userId: string,
  caseId: string,
  recommendationId: string,
  completed: boolean
): void {
  if (backendSyncState.userId !== userId) return;
  const key = makeProtectionKey(caseId, recommendationId);
  const nextFollowUps = backendSyncState.followUps.map((item) =>
    item.sourceModule === "Protection & Recovery" && item.sourceKey === key
      ? {
          ...item,
          status: (completed ? "Completed" : "Pending") as FollowUpStatus,
          updatedAt: new Date().toISOString(),
        }
      : item
  );
  backendSyncState = {
    ...backendSyncState,
    protectionProgress: {
      ...backendSyncState.protectionProgress,
      [key]: completed,
    },
    followUps: nextFollowUps,
  };
  notifyBackendSyncListeners();
}

export function upsertBackendSavedSupport(
  userId: string,
  entry: SavedSupportEntry
): void {
  if (backendSyncState.userId !== userId) return;
  const idx = backendSyncState.savedSupport.findIndex(
    (item) =>
      item.id === entry.id ||
      (item.caseId === entry.caseId && item.optionId === entry.optionId)
  );
  const nextSaved =
    idx >= 0
      ? backendSyncState.savedSupport.map((item, i) => (i === idx ? entry : item))
      : [entry, ...backendSyncState.savedSupport];

  const sourceKey = makeSupportSourceKey(entry.caseId, entry.optionId);
  const mappedStatus = mapSupportStatusToFollowUpStatus(entry.status);
  const nextFollowUps = backendSyncState.followUps.map((item) =>
    item.sourceModule === "Support Marketplace" && item.sourceKey === sourceKey
      ? { ...item, status: mappedStatus, updatedAt: entry.updatedAt }
      : item
  );

  backendSyncState = {
    ...backendSyncState,
    savedSupport: nextSaved,
    followUps: nextFollowUps,
  };
  notifyBackendSyncListeners();
}

export function removeBackendSavedSupport(userId: string, savedId: string): void {
  if (backendSyncState.userId !== userId) return;
  const target = backendSyncState.savedSupport.find((item) => item.id === savedId);
  const nextSaved = backendSyncState.savedSupport.filter(
    (item) => item.id !== savedId
  );
  const nextFollowUps = target
    ? backendSyncState.followUps.filter(
        (f) =>
          !(
            f.sourceModule === "Support Marketplace" &&
            f.sourceKey === makeSupportSourceKey(target.caseId, target.optionId)
          )
      )
    : backendSyncState.followUps;

  backendSyncState = {
    ...backendSyncState,
    savedSupport: nextSaved,
    followUps: nextFollowUps,
  };
  notifyBackendSyncListeners();
}

export function upsertBackendFollowUp(userId: string, item: CaseFollowUp): void {
  if (backendSyncState.userId !== userId) return;
  const idx = backendSyncState.followUps.findIndex((f) => f.id === item.id);
  const nextFollowUps =
    idx >= 0
      ? backendSyncState.followUps.map((f, i) => (i === idx ? item : f))
      : [item, ...backendSyncState.followUps];

  let nextProgress = backendSyncState.protectionProgress;
  if (item.sourceModule === "Protection & Recovery" && item.sourceKey) {
    nextProgress = {
      ...nextProgress,
      [item.sourceKey]: item.status === "Completed",
    };
  }

  backendSyncState = {
    ...backendSyncState,
    followUps: nextFollowUps,
    protectionProgress: nextProgress,
  };
  notifyBackendSyncListeners();
}

export function removeBackendFollowUp(userId: string, followUpId: string): void {
  if (backendSyncState.userId !== userId) return;
  backendSyncState = {
    ...backendSyncState,
    followUps: backendSyncState.followUps.filter((f) => f.id !== followUpId),
  };
  notifyBackendSyncListeners();
}

export function upsertBackendComplaintDraft(
  userId: string,
  draft: ComplaintDraftRecord
): void {
  if (backendSyncState.userId !== userId) return;
  backendSyncState = {
    ...backendSyncState,
    complaintDrafts: {
      ...backendSyncState.complaintDrafts,
      [draft.caseId]: draft,
    },
  };
  notifyBackendSyncListeners();
}

export function setBackendCasesError(
  userId: string,
  error: string,
  errorStatus: number | null = null
): void {
  if (backendSyncState.userId !== userId) {
    return;
  }
  backendSyncState = {
    ...backendSyncState,
    status: "error",
    error,
    errorStatus,
  };
  notifyBackendSyncListeners();
}

export function upsertBackendCase(userId: string, caseItem: CyberXCase): void {
  if (backendSyncState.userId !== userId) {
    return;
  }
  const existingIndex = backendSyncState.cases.findIndex(
    (c) => c.id === caseItem.id
  );
  const nextCases =
    existingIndex >= 0
      ? backendSyncState.cases.map((existing, idx) =>
          idx === existingIndex
            ? {
                ...existing,
                ...caseItem,
                conversationTranscript:
                  caseItem.conversationTranscript !== undefined
                    ? caseItem.conversationTranscript
                    : existing.conversationTranscript,
                assessmentReview:
                  caseItem.assessmentReview !== undefined
                    ? caseItem.assessmentReview
                    : existing.assessmentReview,
              }
            : existing
        )
      : [caseItem, ...backendSyncState.cases];

  backendSyncState = {
    ...backendSyncState,
    status: "ready",
    error: null,
    errorStatus: null,
    cases: nextCases,
  };
  notifyBackendSyncListeners();
}

export function loadCases(): CyberXCase[] {
  if (typeof window === "undefined") return EMPTY_CASES;
  if (backendSyncState.userId !== null) {
    return backendSyncState.cases;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedRaw = null;
      cachedParsed = EMPTY_CASES;
      return EMPTY_CASES;
    }
    if (raw === cachedRaw) {
      return cachedParsed;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_CASES;
    cachedRaw = raw;
    cachedParsed = parsed as CyberXCase[];
    return cachedParsed;
  } catch {
    return EMPTY_CASES;
  }
}

export function getCasesServerSnapshot(): CyberXCase[] {
  return EMPTY_CASES;
}

export function subscribeToCases(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(CASES_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(CASES_EVENT, handler);
  };
}

export function saveCases(cases: CyberXCase[]): void {
  if (typeof window === "undefined") return;
  try {
    const sanitized = cases.map((c) => ({
      ...c,
      data: sanitizeForStorage(c.data),
    }));
    const serialized = JSON.stringify(sanitized);
    cachedRaw = serialized;
    cachedParsed = sanitized;
    window.localStorage.setItem(STORAGE_KEY, serialized);
    window.dispatchEvent(new Event(CASES_EVENT));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function getCaseById(id: string): CyberXCase | undefined {
  return loadCases().find((c) => c.id === id);
}

function generateCaseId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `case-${crypto.randomUUID()}`;
  }
  return `case-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function upsertCaseFromIntake(
  data: IntakeFormData,
  existingCaseId?: string | null,
  reportGenerated = true,
  conversationTranscript?: DiscoveryMessage[]
): CyberXCase {
  const cases = loadCases();
  const nowIso = new Date().toISOString();
  const existingIndex = existingCaseId
    ? cases.findIndex((c) => c.id === existingCaseId)
    : -1;

  if (existingIndex >= 0) {
    const existing = cases[existingIndex];
    const isNarrativeOrEvidenceOnly =
      existing.data.category === data.category &&
      existing.data.paymentMethod === data.paymentMethod &&
      existing.data.affectedService === data.affectedService &&
      existing.data.harassmentPlatform === data.harassmentPlatform &&
      existing.data.harassmentType === data.harassmentType &&
      existing.data.infoShared === data.infoShared &&
      existing.data.misusedInfoType === data.misusedInfoType &&
      existing.data.transactionOccurred === data.transactionOccurred;
    const updated: CyberXCase = {
      ...existing,
      title:
        isNarrativeOrEvidenceOnly && existing.title.trim()
          ? existing.title
          : deriveCaseTitle(data),
      updatedAt: nowIso,
      reportGenerated: existing.reportGenerated || reportGenerated,
      status:
        existing.status === "Resolved"
          ? "Resolved"
          : reportGenerated
          ? "Under Review"
          : existing.status,
      data: sanitizeForStorage(data),
      ...(conversationTranscript !== undefined
        ? { conversationTranscript }
        : {}),
    };
    const nextCases = [...cases];
    nextCases[existingIndex] = updated;
    saveCases(nextCases);
    return updated;
  }

  const created: CyberXCase = {
    id: generateCaseId(),
    title: deriveCaseTitle(data),
    status: reportGenerated ? "Under Review" : "Active",
    createdAt: nowIso,
    updatedAt: nowIso,
    reportGenerated,
    data: sanitizeForStorage(data),
    ...(conversationTranscript !== undefined
      ? { conversationTranscript }
      : {}),
  };

  saveCases([created, ...cases]);
  return created;
}

export function updateStoredCase(
  caseId: string,
  updates: Partial<
    Pick<
      CyberXCase,
      "status" | "data" | "conversationTranscript" | "assessmentReview"
    >
  > & { preserveTitle?: boolean }
): CyberXCase[] {
  const nowIso = new Date().toISOString();
  const applyUpdate = (c: CyberXCase): CyberXCase => {
    if (c.id !== caseId) return c;
    const nextData = updates.data ? sanitizeForStorage(updates.data) : c.data;
    const onlyNarrativeOrEvidenceChanged = Boolean(
      updates.data &&
        c.data.category === nextData.category &&
        c.data.paymentMethod === nextData.paymentMethod &&
        c.data.affectedService === nextData.affectedService &&
        c.data.harassmentPlatform === nextData.harassmentPlatform &&
        c.data.harassmentType === nextData.harassmentType &&
        c.data.infoShared === nextData.infoShared &&
        c.data.misusedInfoType === nextData.misusedInfoType &&
        c.data.transactionOccurred === nextData.transactionOccurred
    );
    const shouldKeepTitle =
      updates.preserveTitle ||
      !updates.data ||
      (onlyNarrativeOrEvidenceChanged && Boolean(c.title.trim()));
    return {
      ...c,
      ...(updates.status ? { status: updates.status } : {}),
      ...(updates.conversationTranscript !== undefined
        ? { conversationTranscript: updates.conversationTranscript }
        : {}),
      ...(updates.assessmentReview !== undefined
        ? { assessmentReview: updates.assessmentReview }
        : {}),
      data: nextData,
      title: shouldKeepTitle ? c.title : deriveCaseTitle(nextData),
      updatedAt: nowIso,
    };
  };

  if (backendSyncState.userId !== null) {
    const nextBackendCases = backendSyncState.cases.map(applyUpdate);
    backendSyncState = {
      ...backendSyncState,
      cases: nextBackendCases,
    };
    notifyBackendSyncListeners();
    return nextBackendCases;
  }

  const cases = loadCases();
  const next = cases.map(applyUpdate);
  saveCases(next);
  return next;
}

/* Follow-ups (reusing CyberXCase IDs in browser session storage) */

export function loadFollowUps(): CaseFollowUp[] {
  if (typeof window === "undefined") return EMPTY_FOLLOWUPS;
  if (backendSyncState.userId !== null) {
    return backendSyncState.followUps;
  }
  try {
    const raw = window.localStorage.getItem(FOLLOWUPS_STORAGE_KEY);
    if (!raw) {
      cachedFollowUpsRaw = null;
      cachedFollowUpsParsed = EMPTY_FOLLOWUPS;
      return EMPTY_FOLLOWUPS;
    }
    if (raw === cachedFollowUpsRaw) {
      return cachedFollowUpsParsed;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_FOLLOWUPS;
    cachedFollowUpsRaw = raw;
    cachedFollowUpsParsed = parsed as CaseFollowUp[];
    return cachedFollowUpsParsed;
  } catch {
    return EMPTY_FOLLOWUPS;
  }
}

export function getFollowUpsServerSnapshot(): CaseFollowUp[] {
  return EMPTY_FOLLOWUPS;
}

export function subscribeToFollowUps(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(FOLLOWUPS_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(FOLLOWUPS_EVENT, handler);
  };
}

export function saveFollowUps(items: CaseFollowUp[]): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(items);
    cachedFollowUpsRaw = serialized;
    cachedFollowUpsParsed = items;
    window.localStorage.setItem(FOLLOWUPS_STORAGE_KEY, serialized);
    window.dispatchEvent(new Event(FOLLOWUPS_EVENT));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function createFollowUp(input: {
  caseId: string;
  sourceKey?: string;
  title: string;
  description?: string;
  sourceModule: FollowUpSourceModule;
  originNote: string;
  status?: FollowUpStatus;
  dueDate?: string;
}): CaseFollowUp {
  const existing = loadFollowUps();
  if (input.sourceKey) {
    const duplicate = existing.find((f) => f.sourceKey === input.sourceKey);
    if (duplicate) {
      return duplicate;
    }
  }

  const nowIso = new Date().toISOString();
  const item: CaseFollowUp = {
    id: `fu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    caseId: input.caseId,
    sourceKey: input.sourceKey,
    title: input.title.trim(),
    description: input.description?.trim() || undefined,
    sourceModule: input.sourceModule,
    originNote: input.originNote,
    status: input.status ?? "Pending",
    dueDate: input.dueDate?.trim() || undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  saveFollowUps([item, ...existing]);
  return item;
}

export function updateFollowUpStatus(
  followUpId: string,
  status: FollowUpStatus
): CaseFollowUp[] {
  const existing = loadFollowUps();
  const nowIso = new Date().toISOString();
  let linkedSourceKey: string | undefined;
  let linkedSourceModule: FollowUpSourceModule | undefined;

  const next = existing.map((item) => {
    if (item.id !== followUpId) return item;
    linkedSourceKey = item.sourceKey;
    linkedSourceModule = item.sourceModule;
    return { ...item, status, updatedAt: nowIso };
  });
  saveFollowUps(next);

  // Keep Protection & Recovery completion state synchronized if linked to a Protection step
  if (linkedSourceKey && linkedSourceModule === "Protection & Recovery") {
    const currentProgress = loadProtectionProgress();
    const nextCompleted = status === "Completed";
    if (Boolean(currentProgress[linkedSourceKey]) !== nextCompleted) {
      saveProtectionProgress({
        ...currentProgress,
        [linkedSourceKey]: nextCompleted,
      });
    }
  }

  return next;
}

/* Protection & Recovery completion tracking (keyed by `${caseId}::${recommendationId}`) */

export function makeProtectionKey(caseId: string, recommendationId: string): string {
  return `${caseId}::${recommendationId}`;
}

/**
 * Single source of truth for protection step completion across ProtectionPlanView
 * and IncidentReportView, reconciling Follow-up completion with protectionProgress.
 */
export function isProtectionRecommendationCompleted(
  caseId: string | undefined,
  recommendationId: string,
  protectionProgress: Record<string, boolean>,
  followUps: CaseFollowUp[]
): boolean {
  if (!caseId) return false;
  const key = makeProtectionKey(caseId, recommendationId);
  const linked = followUps.find(
    (fu) => fu.caseId === caseId && fu.sourceKey === key
  );
  if (linked) {
    return linked.status === "Completed";
  }
  return Boolean(protectionProgress[key]);
}

export function countCompletedProtectionActions(
  caseId: string | undefined,
  recommendationIds: string[],
  protectionProgress: Record<string, boolean>,
  followUps: CaseFollowUp[]
): number {
  if (!caseId || recommendationIds.length === 0) return 0;
  return recommendationIds.filter((recId) =>
    isProtectionRecommendationCompleted(
      caseId,
      recId,
      protectionProgress,
      followUps
    )
  ).length;
}

export function loadProtectionProgress(): Record<string, boolean> {
  if (typeof window === "undefined") return EMPTY_PROGRESS;
  if (backendSyncState.userId !== null) {
    return backendSyncState.protectionProgress;
  }
  try {
    const raw = window.localStorage.getItem(PROTECTION_STORAGE_KEY);
    if (!raw) {
      cachedProgressRaw = null;
      cachedProgressParsed = EMPTY_PROGRESS;
      return EMPTY_PROGRESS;
    }
    if (raw === cachedProgressRaw) {
      return cachedProgressParsed;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return EMPTY_PROGRESS;
    }
    cachedProgressRaw = raw;
    cachedProgressParsed = parsed as Record<string, boolean>;
    return cachedProgressParsed;
  } catch {
    return EMPTY_PROGRESS;
  }
}

export function getProtectionProgressServerSnapshot(): Record<string, boolean> {
  return EMPTY_PROGRESS;
}

export function subscribeToProtectionProgress(
  onStoreChange: () => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(PROTECTION_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(PROTECTION_EVENT, handler);
  };
}

export function saveProtectionProgress(
  progress: Record<string, boolean>
): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(progress);
    cachedProgressRaw = serialized;
    cachedProgressParsed = progress;
    window.localStorage.setItem(PROTECTION_STORAGE_KEY, serialized);
    window.dispatchEvent(new Event(PROTECTION_EVENT));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function setProtectionStepCompleted(
  caseId: string,
  recommendationId: string,
  completed: boolean
): void {
  const key = makeProtectionKey(caseId, recommendationId);
  const current = loadProtectionProgress();
  saveProtectionProgress({ ...current, [key]: completed });

  // Synchronize matching Follow-up status if this recommendation was added to Follow-ups
  const followUps = loadFollowUps();
  const linked = followUps.find((f) => f.sourceKey === key);
  if (linked) {
    const nextStatus: FollowUpStatus = completed ? "Completed" : "Pending";
    if (linked.status !== nextStatus) {
      const nowIso = new Date().toISOString();
      const updated = followUps.map((item) =>
        item.id === linked.id
          ? { ...item, status: nextStatus, updatedAt: nowIso }
          : item
      );
      saveFollowUps(updated);
    }
  }
}

/* Support Marketplace — Saved Support & Contact Tracking */

export function makeSupportSourceKey(caseId: string, optionId: string): string {
  return `${caseId}::support::${optionId}`;
}

export function mapSupportStatusToFollowUpStatus(
  status: SupportContactStatus
): FollowUpStatus {
  switch (status) {
    case "Contacted":
      return "In Progress";
    case "No Longer Needed":
      return "Completed";
    case "Planning to Contact":
    case "Saved":
    default:
      return "Pending";
  }
}

export function loadSavedSupport(): SavedSupportEntry[] {
  if (typeof window === "undefined") return EMPTY_SAVED_SUPPORT;
  if (backendSyncState.userId !== null) {
    return backendSyncState.savedSupport;
  }
  try {
    const raw = window.localStorage.getItem(SAVED_SUPPORT_STORAGE_KEY);
    if (!raw) {
      cachedSavedSupportRaw = null;
      cachedSavedSupportParsed = EMPTY_SAVED_SUPPORT;
      return EMPTY_SAVED_SUPPORT;
    }
    if (raw === cachedSavedSupportRaw) {
      return cachedSavedSupportParsed;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY_SAVED_SUPPORT;
    cachedSavedSupportRaw = raw;
    cachedSavedSupportParsed = parsed as SavedSupportEntry[];
    return cachedSavedSupportParsed;
  } catch {
    return EMPTY_SAVED_SUPPORT;
  }
}

export function getSavedSupportServerSnapshot(): SavedSupportEntry[] {
  return EMPTY_SAVED_SUPPORT;
}

export function subscribeToSavedSupport(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(SAVED_SUPPORT_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(SAVED_SUPPORT_EVENT, handler);
  };
}

export function saveSavedSupport(entries: SavedSupportEntry[]): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(entries);
    cachedSavedSupportRaw = serialized;
    cachedSavedSupportParsed = entries;
    window.localStorage.setItem(SAVED_SUPPORT_STORAGE_KEY, serialized);
    window.dispatchEvent(new Event(SAVED_SUPPORT_EVENT));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function upsertSavedSupport(input: {
  caseId: string;
  optionId: string;
  title: string;
  category: SupportCategory;
  providerKind: SupportProviderKind;
  status?: SupportContactStatus;
  notes?: string;
}): SavedSupportEntry {
  const existing = loadSavedSupport();
  const id = makeSupportSourceKey(input.caseId, input.optionId);
  const nowIso = new Date().toISOString();
  const idx = existing.findIndex((item) => item.id === id);

  if (idx >= 0) {
    const prev = existing[idx];
    const nextStatus = input.status ?? prev.status;
    const updated: SavedSupportEntry = {
      ...prev,
      status: nextStatus,
      notes: input.notes !== undefined ? input.notes : prev.notes,
      updatedAt: nowIso,
    };
    const nextList = [...existing];
    nextList[idx] = updated;
    saveSavedSupport(nextList);

    if (input.status) {
      syncLinkedSupportFollowUp(id, nextStatus);
    }
    return updated;
  }

  const created: SavedSupportEntry = {
    id,
    caseId: input.caseId,
    optionId: input.optionId,
    title: input.title,
    category: input.category,
    providerKind: input.providerKind,
    status: input.status ?? "Saved",
    notes: input.notes?.trim() || undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  saveSavedSupport([created, ...existing]);
  return created;
}

export function updateSavedSupportStatus(
  entryId: string,
  status: SupportContactStatus
): void {
  const existing = loadSavedSupport();
  const nowIso = new Date().toISOString();
  const next = existing.map((item) =>
    item.id === entryId ? { ...item, status, updatedAt: nowIso } : item
  );
  saveSavedSupport(next);
  syncLinkedSupportFollowUp(entryId, status);
}

export function updateSavedSupportNotes(entryId: string, notes: string): void {
  const existing = loadSavedSupport();
  const nowIso = new Date().toISOString();
  const next = existing.map((item) =>
    item.id === entryId
      ? { ...item, notes: notes.trim() || undefined, updatedAt: nowIso }
      : item
  );
  saveSavedSupport(next);
}

export function removeSavedSupport(entryId: string): void {
  const existing = loadSavedSupport();
  saveSavedSupport(existing.filter((item) => item.id !== entryId));

  // Prevent orphaned/stale Support Marketplace Follow-ups when the saved support item is removed
  const followUps = loadFollowUps();
  const nextFollowUps = followUps.filter(
    (item) =>
      !(item.sourceModule === "Support Marketplace" && item.sourceKey === entryId)
  );
  if (nextFollowUps.length !== followUps.length) {
    saveFollowUps(nextFollowUps);
  }
}

function syncLinkedSupportFollowUp(
  sourceKey: string,
  supportStatus: SupportContactStatus
): void {
  const followUps = loadFollowUps();
  const linked = followUps.find((f) => f.sourceKey === sourceKey);
  if (!linked) return;

  const mappedStatus = mapSupportStatusToFollowUpStatus(supportStatus);
  if (linked.status !== mappedStatus) {
    const nowIso = new Date().toISOString();
    const updated = followUps.map((item) =>
      item.id === linked.id
        ? { ...item, status: mappedStatus, updatedAt: nowIso }
        : item
    );
    saveFollowUps(updated);
  }
}

/* Complaint Preparation & Filing — Local Draft Persistence keyed by caseId */

export function loadComplaintDrafts(): Record<string, ComplaintDraftRecord> {
  if (typeof window === "undefined") return EMPTY_COMPLAINT_DRAFTS;
  if (backendSyncState.userId !== null) {
    return backendSyncState.complaintDrafts;
  }
  try {
    const raw = window.localStorage.getItem(COMPLAINT_DRAFTS_STORAGE_KEY);
    if (!raw) {
      cachedDraftsRaw = null;
      cachedDraftsParsed = EMPTY_COMPLAINT_DRAFTS;
      return EMPTY_COMPLAINT_DRAFTS;
    }
    if (raw === cachedDraftsRaw) {
      return cachedDraftsParsed;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return EMPTY_COMPLAINT_DRAFTS;
    }
    const sanitized: Record<string, ComplaintDraftRecord> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        sanitized[key] = value as ComplaintDraftRecord;
      }
    }
    cachedDraftsRaw = raw;
    cachedDraftsParsed = sanitized;
    return cachedDraftsParsed;
  } catch {
    return EMPTY_COMPLAINT_DRAFTS;
  }
}

export function getComplaintDraftsServerSnapshot(): Record<
  string,
  ComplaintDraftRecord
> {
  return EMPTY_COMPLAINT_DRAFTS;
}

export function subscribeToComplaintDrafts(
  onStoreChange: () => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(COMPLAINT_DRAFTS_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(COMPLAINT_DRAFTS_EVENT, handler);
  };
}

export function saveComplaintDraftsMap(
  drafts: Record<string, ComplaintDraftRecord>
): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(drafts);
    cachedDraftsRaw = serialized;
    cachedDraftsParsed = drafts;
    window.localStorage.setItem(COMPLAINT_DRAFTS_STORAGE_KEY, serialized);
    window.dispatchEvent(new Event(COMPLAINT_DRAFTS_EVENT));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function upsertComplaintDraft(
  record: ComplaintDraftRecord
): ComplaintDraftRecord {
  const existing = loadComplaintDrafts();
  const nextRecord: ComplaintDraftRecord = {
    ...record,
    lastSavedAt: new Date().toISOString(),
  };
  saveComplaintDraftsMap({
    ...existing,
    [record.caseId]: nextRecord,
  });
  return nextRecord;
}

/* Trust & Privacy Center — Settings, Export & Scoped Deletion */

export function loadPrivacySettings(): CyberXPrivacySettings {
  if (typeof window === "undefined") return DEFAULT_PRIVACY_SETTINGS;
  try {
    const raw = window.localStorage.getItem(PRIVACY_SETTINGS_STORAGE_KEY);
    if (!raw) {
      cachedSettingsRaw = null;
      cachedSettingsParsed = DEFAULT_PRIVACY_SETTINGS;
      return DEFAULT_PRIVACY_SETTINGS;
    }
    if (raw === cachedSettingsRaw) {
      return cachedSettingsParsed;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return DEFAULT_PRIVACY_SETTINGS;
    }
    const normalized: CyberXPrivacySettings = {
      showPrivacyReminders:
        typeof parsed.showPrivacyReminders === "boolean"
          ? parsed.showPrivacyReminders
          : DEFAULT_PRIVACY_SETTINGS.showPrivacyReminders,
      includeNotesAndEvidenceInExport:
        typeof parsed.includeNotesAndEvidenceInExport === "boolean"
          ? parsed.includeNotesAndEvidenceInExport
          : DEFAULT_PRIVACY_SETTINGS.includeNotesAndEvidenceInExport,
      includeComplaintDraftsInExport:
        typeof parsed.includeComplaintDraftsInExport === "boolean"
          ? parsed.includeComplaintDraftsInExport
          : DEFAULT_PRIVACY_SETTINGS.includeComplaintDraftsInExport,
      showStorageDiagnostics:
        typeof parsed.showStorageDiagnostics === "boolean"
          ? parsed.showStorageDiagnostics
          : DEFAULT_PRIVACY_SETTINGS.showStorageDiagnostics,
    };
    cachedSettingsRaw = raw;
    cachedSettingsParsed = normalized;
    return cachedSettingsParsed;
  } catch {
    return DEFAULT_PRIVACY_SETTINGS;
  }
}

export function getPrivacySettingsServerSnapshot(): CyberXPrivacySettings {
  return DEFAULT_PRIVACY_SETTINGS;
}

export function subscribeToPrivacySettings(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(PRIVACY_SETTINGS_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(PRIVACY_SETTINGS_EVENT, handler);
  };
}

export function savePrivacySettings(settings: CyberXPrivacySettings): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(settings);
    cachedSettingsRaw = serialized;
    cachedSettingsParsed = settings;
    window.localStorage.setItem(PRIVACY_SETTINGS_STORAGE_KEY, serialized);
    window.dispatchEvent(new Event(PRIVACY_SETTINGS_EVENT));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function updatePrivacySettings(
  updates: Partial<CyberXPrivacySettings>
): CyberXPrivacySettings {
  const next = { ...loadPrivacySettings(), ...updates };
  savePrivacySettings(next);
  return next;
}

export function resetPrivacySettings(): CyberXPrivacySettings {
  savePrivacySettings(DEFAULT_PRIVACY_SETTINGS);
  return DEFAULT_PRIVACY_SETTINGS;
}

export function deleteFollowUp(followUpId: string): void {
  const existing = loadFollowUps();
  saveFollowUps(existing.filter((item) => item.id !== followUpId));
}

export function deleteComplaintDraft(caseId: string): void {
  const existing = loadComplaintDrafts();
  if (!(caseId in existing)) return;
  const next = { ...existing };
  delete next[caseId];
  saveComplaintDraftsMap(next);
}

export function deleteCaseAndRelatedData(caseId: string): void {
  saveCases(loadCases().filter((c) => c.id !== caseId));
  saveFollowUps(loadFollowUps().filter((f) => f.caseId !== caseId));

  const progress = loadProtectionProgress();
  const prefix = `${caseId}::`;
  const nextProgress: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(progress)) {
    if (!k.startsWith(prefix)) {
      nextProgress[k] = v;
    }
  }
  saveProtectionProgress(nextProgress);

  saveSavedSupport(loadSavedSupport().filter((s) => s.caseId !== caseId));
  deleteComplaintDraft(caseId);
}

function removeKeyAndNotify(
  key: string,
  resetCache: () => void,
  eventName: string
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore restricted storage contexts
  }
  resetCache();
  window.dispatchEvent(new Event(eventName));
}

export function clearCasesOnly(): void {
  removeKeyAndNotify(
    STORAGE_KEY,
    () => {
      cachedRaw = null;
      cachedParsed = EMPTY_CASES;
    },
    CASES_EVENT
  );
}

export function clearFollowUpsOnly(): void {
  removeKeyAndNotify(
    FOLLOWUPS_STORAGE_KEY,
    () => {
      cachedFollowUpsRaw = null;
      cachedFollowUpsParsed = EMPTY_FOLLOWUPS;
    },
    FOLLOWUPS_EVENT
  );
}

export function clearProtectionProgressOnly(): void {
  removeKeyAndNotify(
    PROTECTION_STORAGE_KEY,
    () => {
      cachedProgressRaw = null;
      cachedProgressParsed = EMPTY_PROGRESS;
    },
    PROTECTION_EVENT
  );
}

export function clearSavedSupportOnly(): void {
  removeKeyAndNotify(
    SAVED_SUPPORT_STORAGE_KEY,
    () => {
      cachedSavedSupportRaw = null;
      cachedSavedSupportParsed = EMPTY_SAVED_SUPPORT;
    },
    SAVED_SUPPORT_EVENT
  );
}

export function clearComplaintDraftsOnly(): void {
  removeKeyAndNotify(
    COMPLAINT_DRAFTS_STORAGE_KEY,
    () => {
      cachedDraftsRaw = null;
      cachedDraftsParsed = EMPTY_COMPLAINT_DRAFTS;
    },
    COMPLAINT_DRAFTS_EVENT
  );
}

export function clearAllCyberXLocalData(includeSettings = false): void {
  clearCasesOnly();
  clearFollowUpsOnly();
  clearProtectionProgressOnly();
  clearSavedSupportOnly();
  clearComplaintDraftsOnly();
  if (includeSettings) {
    removeKeyAndNotify(
      PRIVACY_SETTINGS_STORAGE_KEY,
      () => {
        cachedSettingsRaw = null;
        cachedSettingsParsed = DEFAULT_PRIVACY_SETTINGS;
      },
      PRIVACY_SETTINGS_EVENT
    );
  }
}

export interface CyberXStorageDiagnostic {
  id: keyof typeof CYBERX_STORAGE_KEYS;
  label: string;
  key: string;
  present: boolean;
  bytes: number;
}

export function getCyberXStorageDiagnostics(): CyberXStorageDiagnostic[] {
  const entries: { id: keyof typeof CYBERX_STORAGE_KEYS; label: string; key: string }[] = [
    { id: "cases", label: "Recorded Cases & Intake Data", key: CYBERX_STORAGE_KEYS.cases },
    { id: "complaintDrafts", label: "Complaint Drafts", key: CYBERX_STORAGE_KEYS.complaintDrafts },
    { id: "protectionProgress", label: "Protection Action Completion", key: CYBERX_STORAGE_KEYS.protectionProgress },
    { id: "savedSupport", label: "Saved Support & Contact Notes", key: CYBERX_STORAGE_KEYS.savedSupport },
    { id: "followUps", label: "Follow-ups & Action Tracking", key: CYBERX_STORAGE_KEYS.followUps },
    { id: "privacySettings", label: "Application Preferences", key: CYBERX_STORAGE_KEYS.privacySettings },
  ];

  if (typeof window === "undefined") {
    return entries.map((e) => ({ ...e, present: false, bytes: 0 }));
  }

  return entries.map((e) => {
    try {
      const raw = window.localStorage.getItem(e.key);
      return {
        ...e,
        present: raw !== null,
        bytes: raw ? new Blob([raw]).size : 0,
      };
    } catch {
      return { ...e, present: false, bytes: 0 };
    }
  });
}

export function buildCyberXExportBundle(settings = loadPrivacySettings()) {
  const cases = loadCases().map((c) =>
    settings.includeNotesAndEvidenceInExport
      ? c
      : {
          ...c,
          data: {
            ...c.data,
            evidenceFiles: [],
          },
        }
  );

  const followUps = loadFollowUps().map((f) =>
    settings.includeNotesAndEvidenceInExport
      ? f
      : {
          ...f,
          description: undefined,
        }
  );

  const savedSupport = loadSavedSupport().map((s) =>
    settings.includeNotesAndEvidenceInExport
      ? s
      : {
          ...s,
          notes: undefined,
        }
  );

  const protectionProgress = loadProtectionProgress();
  const rawDrafts = loadComplaintDrafts();
  const complaintDrafts = settings.includeComplaintDraftsInExport
    ? rawDrafts
    : Object.fromEntries(
        Object.entries(rawDrafts).map(([caseId, draft]) => [
          caseId,
          {
            caseId: draft.caseId,
            status: draft.status,
            editedFields: draft.editedFields,
            confirmedFields: draft.confirmedFields,
            lastSavedAt: draft.lastSavedAt,
            exportedAt: draft.exportedAt,
            omittedByPrivacySetting: true,
          },
        ])
      );

  return {
    exportFormat: "cyberx-local-session-export-v1",
    exportedAt: new Date().toISOString(),
    storageScope: "browser-localStorage-only",
    exportOptionsApplied: {
      includeNotesAndEvidenceInExport: settings.includeNotesAndEvidenceInExport,
      includeComplaintDraftsInExport: settings.includeComplaintDraftsInExport,
    },
    counts: {
      cases: cases.length,
      complaintDrafts: Object.keys(rawDrafts).length,
      savedSupport: savedSupport.length,
      followUps: followUps.length,
      completedProtectionActions: Object.values(protectionProgress).filter(Boolean).length,
    },
    cases,
    complaintDrafts,
    protectionProgress,
    savedSupport,
    followUps,
  };
}

export function formatCyberXSummaryText(settings = loadPrivacySettings()): string {
  const bundle = buildCyberXExportBundle(settings);
  const lines: string[] = [
    "CYBERX — LOCAL SESSION DATA SUMMARY",
    "====================================",
    `Exported At: ${bundle.exportedAt}`,
    "Storage Scope: Browser localStorage only (no backend persistence or cloud copy)",
    `Cases: ${bundle.counts.cases} | Complaint Drafts: ${bundle.counts.complaintDrafts} | Saved Support: ${bundle.counts.savedSupport} | Follow-ups: ${bundle.counts.followUps}`,
    "",
  ];

  if (bundle.cases.length === 0) {
    lines.push("No recorded CyberX cases in this browser.");
  } else {
    lines.push("RECORDED CASES");
    lines.push("--------------");
    for (const c of bundle.cases) {
      lines.push(`• [${c.status}] ${c.title} (ID: ${c.id})`);
      lines.push(`  Category: ${c.data.category || "unspecified"} | Updated: ${c.updatedAt}`);
      if (c.data.description?.trim()) {
        lines.push(`  Summary: ${c.data.description.trim()}`);
      }
      if (settings.includeNotesAndEvidenceInExport && c.data.evidenceFiles.length > 0) {
        lines.push(
          `  Evidence metadata: ${c.data.evidenceFiles.map((f) => f.name).join(", ")}`
        );
      }
      lines.push("");
    }
  }

  if (bundle.followUps.length > 0) {
    lines.push("FOLLOW-UPS");
    lines.push("----------");
    for (const fu of bundle.followUps) {
      lines.push(`• [${fu.status}] ${fu.title} (${fu.sourceModule}, Case: ${fu.caseId})`);
      if (settings.includeNotesAndEvidenceInExport && fu.description) {
        lines.push(`  Note: ${fu.description}`);
      }
    }
    lines.push("");
  }

  if (bundle.savedSupport.length > 0) {
    lines.push("SAVED SUPPORT CHANNELS");
    lines.push("----------------------");
    for (const sup of bundle.savedSupport) {
      lines.push(`• [${sup.status}] ${sup.title} (Case: ${sup.caseId})`);
      if (settings.includeNotesAndEvidenceInExport && sup.notes) {
        lines.push(`  User note: ${sup.notes}`);
      }
    }
    lines.push("");
  }

  const rawDrafts = loadComplaintDrafts();
  const draftList = Object.values(rawDrafts);
  if (draftList.length > 0) {
    lines.push("COMPLAINT DRAFTS");
    lines.push("----------------");
    for (const draft of draftList) {
      lines.push(`• Case ${draft.caseId} — Status: ${draft.status} (Saved: ${draft.lastSavedAt})`);
      if (settings.includeComplaintDraftsInExport) {
        lines.push(`  Subject: ${draft.sections.subject}`);
        lines.push(`  Incident Summary: ${draft.sections.incidentSummary}`);
      } else {
        lines.push("  Draft text omitted per Application Settings.");
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}
