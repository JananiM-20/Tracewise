import { apiClient, type ApiClientOptions } from "./apiClient";
import type {
  AssessmentReviewData,
  CaseStatus,
  CyberXCase,
} from "../lib/caseSessionStore";
import { deriveConciseCaseTitle } from "../lib/discoveryEngine";
import {
  buildIncidentIntelligenceAssessment,
  type AssessmentConfidenceLevel,
  type RiskSeverityLevel,
} from "../lib/incidentIntelligenceEngine";
import {
  INITIAL_INTAKE_FORM,
  type CandidateFactItem,
  type DiscoveryMessage,
  type IncidentCategory,
  type IntakeFormData,
  type PendingFactProposal,
  type QuickReplyOption,
} from "../types/intake";

export type BackendMessageRole = "assistant" | "user";

export interface BackendCaseResponse {
  id: string;
  user_id: string;
  legacy_client_id: string | null;
  title: string;
  status: CaseStatus;
  category: IncidentCategory | "" | null;
  incident_data: Record<string, unknown>;
  report_generated: boolean;
  created_at: string;
  updated_at: string;
}

export interface BackendCaseMessageResponse {
  id: string;
  case_id: string;
  user_id: string;
  client_msg_id: string | null;
  sequence_no: number;
  role: BackendMessageRole;
  content: string;
  question_id: string | null;
  ui_metadata: Record<string, unknown>;
  created_at: string;
}

export interface BackendIntelligenceAssessmentResponse {
  id: string;
  case_id: string;
  user_id: string;
  risk_severity: RiskSeverityLevel | null;
  assessment_confidence: AssessmentConfidenceLevel | null;
  recovery_outlook: string | null;
  assessment_snapshot: Record<string, unknown>;
  executive_summary_note: string | null;
  complainant_context_note: string | null;
  reviewed_by_user: boolean;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackendCaseDetailResponse extends BackendCaseResponse {
  messages: BackendCaseMessageResponse[];
  assessment: BackendIntelligenceAssessmentResponse | null;
}

export interface BackendCaseCreateRequest {
  title: string;
  status?: CaseStatus;
  category?: IncidentCategory | "" | null;
  incident_data?: Record<string, unknown>;
  report_generated?: boolean;
  legacy_client_id?: string | null;
}

export interface BackendCaseUpdateRequest {
  title?: string;
  status?: CaseStatus;
  category?: IncidentCategory | "" | null;
  incident_data?: Record<string, unknown>;
  report_generated?: boolean;
}

export interface BackendCaseMessageInput {
  role: BackendMessageRole;
  content: string;
  sequence_no?: number;
  client_msg_id?: string | null;
  question_id?: string | null;
  ui_metadata?: Record<string, unknown>;
}

export interface BackendIntelligenceAssessmentUpsert {
  risk_severity?: RiskSeverityLevel | null;
  assessment_confidence?: AssessmentConfidenceLevel | null;
  recovery_outlook?: string | null;
  assessment_snapshot?: Record<string, unknown>;
  executive_summary_note?: string | null;
  complainant_context_note?: string | null;
  reviewed_by_user?: boolean;
  reviewed_at?: string | null;
}

export type ApiRequestFn = <T>(
  endpoint: string,
  options?: ApiClientOptions
) => Promise<T>;

export function sanitizeIncidentDataForApi(data: IntakeFormData): IntakeFormData {
  return {
    ...INITIAL_INTAKE_FORM,
    ...data,
    evidenceFiles: Array.isArray(data.evidenceFiles)
      ? data.evidenceFiles.map((file) => ({
          id: file.id,
          name: file.name,
          size: file.size,
          type: file.type,
        }))
      : [],
  };
}

export function deriveSafeCaseTitle(
  data: IntakeFormData,
  explicitTitle?: string
): string {
  const manual = explicitTitle?.trim();
  if (manual) return manual;

  return deriveConciseCaseTitle(data);
}

function normalizeIncidentDataFromBackend(
  raw: Record<string, unknown> | undefined,
  fallbackCategory: IncidentCategory | "" | null | undefined
): IntakeFormData {
  const source = raw && typeof raw === "object" ? raw : {};
  const rawCategory =
    typeof source.category === "string"
      ? source.category
      : typeof fallbackCategory === "string"
      ? fallbackCategory
      : "";

  const evidenceFiles = Array.isArray(source.evidenceFiles)
    ? source.evidenceFiles
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
        .map((f, idx) => ({
          id: typeof f.id === "string" && f.id ? f.id : `file-${idx}`,
          name: typeof f.name === "string" ? f.name : "Attachment",
          size: typeof f.size === "number" ? f.size : 0,
          type: typeof f.type === "string" ? f.type : "",
        }))
    : [];

  const observedIndicators = Array.isArray(source.observedIndicators)
    ? source.observedIndicators.filter(
        (v): v is string => typeof v === "string" && v.trim().length > 0
      )
    : undefined;
  const suspectedIndicators = Array.isArray(source.suspectedIndicators)
    ? source.suspectedIndicators.filter(
        (v): v is string => typeof v === "string" && v.trim().length > 0
      )
    : undefined;
  const skippedQuestionIds = Array.isArray(source.skippedQuestionIds)
    ? source.skippedQuestionIds.filter(
        (v): v is string => typeof v === "string" && v.trim().length > 0
      )
    : undefined;

  return {
    ...INITIAL_INTAKE_FORM,
    ...(source as Partial<IntakeFormData>),
    category: rawCategory as IncidentCategory | "",
    description: typeof source.description === "string" ? source.description : "",
    ...(observedIndicators ? { observedIndicators } : {}),
    ...(suspectedIndicators ? { suspectedIndicators } : {}),
    ...(skippedQuestionIds ? { skippedQuestionIds } : {}),
    evidenceFiles,
  };
}

function formatFallbackTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Saved";
  return parsed.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function backendMessageToDiscoveryMessage(
  msg: BackendCaseMessageResponse
): DiscoveryMessage {
  const meta =
    msg.ui_metadata && typeof msg.ui_metadata === "object"
      ? msg.ui_metadata
      : {};

  return {
    id: msg.client_msg_id || msg.id,
    role: msg.role,
    content: msg.content,
    timestamp:
      typeof meta.timestamp === "string" && meta.timestamp
        ? meta.timestamp
        : formatFallbackTimestamp(msg.created_at),
    ...(msg.question_id ? { questionId: msg.question_id } : {}),
    ...(typeof meta.showCategoryChoices === "boolean"
      ? { showCategoryChoices: meta.showCategoryChoices }
      : {}),
    ...(Array.isArray(meta.suggestedCategories)
      ? { suggestedCategories: meta.suggestedCategories as IncidentCategory[] }
      : {}),
    ...(Array.isArray(meta.options)
      ? { options: meta.options as QuickReplyOption[] }
      : {}),
    ...(typeof meta.allowSkip === "boolean" ? { allowSkip: meta.allowSkip } : {}),
    ...(meta.pendingFact && typeof meta.pendingFact === "object"
      ? { pendingFact: meta.pendingFact as PendingFactProposal }
      : {}),
    ...(Array.isArray(meta.pendingCandidates)
      ? { pendingCandidates: meta.pendingCandidates as CandidateFactItem[] }
      : {}),
  };
}

export function discoveryMessageToBackendInput(
  msg: DiscoveryMessage,
  sequenceNo?: number
): BackendCaseMessageInput {
  const uiMetadata: Record<string, unknown> = {
    timestamp: msg.timestamp,
  };
  if (msg.showCategoryChoices !== undefined) {
    uiMetadata.showCategoryChoices = msg.showCategoryChoices;
  }
  if (msg.suggestedCategories !== undefined) {
    uiMetadata.suggestedCategories = msg.suggestedCategories;
  }
  if (msg.options !== undefined) {
    uiMetadata.options = msg.options;
  }
  if (msg.allowSkip !== undefined) {
    uiMetadata.allowSkip = msg.allowSkip;
  }
  if (msg.pendingFact !== undefined) {
    uiMetadata.pendingFact = msg.pendingFact;
  }
  if (msg.pendingCandidates !== undefined) {
    uiMetadata.pendingCandidates = msg.pendingCandidates;
  }

  return {
    role: msg.role,
    content: msg.content,
    ...(sequenceNo !== undefined ? { sequence_no: sequenceNo } : {}),
    client_msg_id: msg.id || null,
    question_id: msg.questionId ?? null,
    ui_metadata: uiMetadata,
  };
}

export function backendAssessmentToReviewData(
  assessment: BackendIntelligenceAssessmentResponse
): AssessmentReviewData {
  return {
    ...(assessment.executive_summary_note
      ? { executiveSummaryNote: assessment.executive_summary_note }
      : {}),
    ...(assessment.complainant_context_note
      ? { complainantContextNote: assessment.complainant_context_note }
      : {}),
    reviewed: assessment.reviewed_by_user,
    updatedAt: assessment.updated_at || assessment.created_at,
  };
}

export function backendCaseToCyberXCase(
  remote: BackendCaseResponse | BackendCaseDetailResponse
): CyberXCase {
  const detail = remote as Partial<BackendCaseDetailResponse>;
  const messages = Array.isArray(detail.messages)
    ? [...detail.messages]
        .sort((a, b) => a.sequence_no - b.sequence_no)
        .map(backendMessageToDiscoveryMessage)
    : undefined;
  const assessmentReview = detail.assessment
    ? backendAssessmentToReviewData(detail.assessment)
    : undefined;

  return {
    id: remote.id,
    title: remote.title,
    status: remote.status,
    createdAt: remote.created_at,
    updatedAt: remote.updated_at,
    reportGenerated: remote.report_generated,
    data: normalizeIncidentDataFromBackend(remote.incident_data, remote.category),
    ...(messages !== undefined ? { conversationTranscript: messages } : {}),
    ...(assessmentReview !== undefined ? { assessmentReview } : {}),
  };
}

export function buildCreateCasePayload(
  data: IntakeFormData,
  options?: {
    title?: string;
    status?: CaseStatus;
    reportGenerated?: boolean;
    legacyClientId?: string | null;
  }
): BackendCaseCreateRequest {
  const sanitized = sanitizeIncidentDataForApi(data);
  return {
    title: deriveSafeCaseTitle(sanitized, options?.title),
    status: options?.status ?? (options?.reportGenerated ? "Under Review" : "Active"),
    category: sanitized.category,
    incident_data: sanitized as unknown as Record<string, unknown>,
    report_generated: options?.reportGenerated ?? false,
    ...(options?.legacyClientId ? { legacy_client_id: options.legacyClientId } : {}),
  };
}

export function buildUpdateCasePayload(updates: {
  data?: IntakeFormData;
  status?: CaseStatus;
  reportGenerated?: boolean;
  title?: string;
}): BackendCaseUpdateRequest {
  const payload: BackendCaseUpdateRequest = {};
  if (updates.data) {
    const sanitized = sanitizeIncidentDataForApi(updates.data);
    payload.title = deriveSafeCaseTitle(sanitized, updates.title);
    payload.category = sanitized.category;
    payload.incident_data = sanitized as unknown as Record<string, unknown>;
  } else if (updates.title !== undefined) {
    payload.title = updates.title.trim() || "Untitled Incident";
  }
  if (updates.status !== undefined) {
    payload.status = updates.status;
  }
  if (updates.reportGenerated !== undefined) {
    payload.report_generated = updates.reportGenerated;
  }
  return payload;
}

export function buildAssessmentUpsertPayload(
  data: IntakeFormData,
  review?: AssessmentReviewData,
  options?: {
    protectionCompletedCount?: number;
    protectionTotalCount?: number;
    storageMode?: "account" | "local";
    caseTitle?: string;
  }
): BackendIntelligenceAssessmentUpsert {
  const sanitized = sanitizeIncidentDataForApi(data);
  const assessment = buildIncidentIntelligenceAssessment(sanitized, {
    protectionCompletedCount: options?.protectionCompletedCount ?? 0,
    protectionTotalCount: options?.protectionTotalCount,
    storageMode: options?.storageMode ?? "account",
    caseTitle: options?.caseTitle,
  });

  return {
    risk_severity: assessment.scoring.riskSeverity,
    assessment_confidence: assessment.scoring.assessmentConfidence,
    recovery_outlook: assessment.scoring.recoveryOutlook,
    assessment_snapshot: {
      generatedAt: assessment.generatedAt,
      categoryTitle: assessment.categoryTitle,
      executiveSummary: assessment.executiveSummary,
      classification: assessment.classification,
      scoring: assessment.scoring,
      consequences: assessment.consequences,
    },
    executive_summary_note: review?.executiveSummaryNote ?? null,
    complainant_context_note: review?.complainantContextNote ?? null,
    reviewed_by_user: Boolean(review?.reviewed),
    reviewed_at: review?.reviewed ? review.updatedAt : null,
  };
}

export function createCaseService(request: ApiRequestFn = apiClient) {
  return {
    async listCases(): Promise<CyberXCase[]> {
      const rows = await request<BackendCaseResponse[]>("/cases");
      return rows.map(backendCaseToCyberXCase);
    },

    async createCase(
      payload: BackendCaseCreateRequest
    ): Promise<CyberXCase> {
      const row = await request<BackendCaseResponse>("/cases", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return backendCaseToCyberXCase(row);
    },

    async getCaseDetail(caseId: string): Promise<CyberXCase> {
      const row = await request<BackendCaseDetailResponse>(
        `/cases/${encodeURIComponent(caseId)}`
      );
      return backendCaseToCyberXCase(row);
    },

    async updateCase(
      caseId: string,
      payload: BackendCaseUpdateRequest
    ): Promise<CyberXCase> {
      const row = await request<BackendCaseResponse>(
        `/cases/${encodeURIComponent(caseId)}`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        }
      );
      return backendCaseToCyberXCase(row);
    },

    async listMessages(caseId: string): Promise<DiscoveryMessage[]> {
      const rows = await request<BackendCaseMessageResponse[]>(
        `/cases/${encodeURIComponent(caseId)}/messages`
      );
      return [...rows]
        .sort((a, b) => a.sequence_no - b.sequence_no)
        .map(backendMessageToDiscoveryMessage);
    },

    async replaceMessages(
      caseId: string,
      messages: DiscoveryMessage[]
    ): Promise<DiscoveryMessage[]> {
      const payload = {
        messages: messages.map((msg, idx) =>
          discoveryMessageToBackendInput(msg, idx)
        ),
      };
      const rows = await request<BackendCaseMessageResponse[]>(
        `/cases/${encodeURIComponent(caseId)}/messages`,
        {
          method: "PUT",
          body: JSON.stringify(payload),
        }
      );
      return [...rows]
        .sort((a, b) => a.sequence_no - b.sequence_no)
        .map(backendMessageToDiscoveryMessage);
    },

    async appendMessage(
      caseId: string,
      message: DiscoveryMessage,
      sequenceNo?: number
    ): Promise<DiscoveryMessage> {
      const payload = discoveryMessageToBackendInput(message, sequenceNo);
      const row = await request<BackendCaseMessageResponse>(
        `/cases/${encodeURIComponent(caseId)}/messages`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      );
      return backendMessageToDiscoveryMessage(row);
    },

    async getAssessment(
      caseId: string
    ): Promise<BackendIntelligenceAssessmentResponse> {
      return request<BackendIntelligenceAssessmentResponse>(
        `/cases/${encodeURIComponent(caseId)}/assessment`
      );
    },

    async upsertAssessment(
      caseId: string,
      payload: BackendIntelligenceAssessmentUpsert
    ): Promise<BackendIntelligenceAssessmentResponse> {
      return request<BackendIntelligenceAssessmentResponse>(
        `/cases/${encodeURIComponent(caseId)}/assessment`,
        {
          method: "PUT",
          body: JSON.stringify(payload),
        }
      );
    },
  };
}

export const caseService = createCaseService(apiClient);
