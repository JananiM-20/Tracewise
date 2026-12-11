import { apiClient } from "./apiClient";
import type { ApiRequestFn } from "./caseService";
import {
  makeProtectionKey,
  type CaseFollowUp,
  type FollowUpSourceModule,
  type FollowUpStatus,
  type SavedSupportEntry,
  type SupportCategory,
  type SupportContactStatus,
  type SupportProviderKind,
} from "../lib/caseSessionStore";

export interface BackendProtectionProgressResponse {
  id: string;
  case_id: string;
  user_id: string;
  recommendation_id: string;
  completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface BackendSavedSupportResponse {
  id: string;
  case_id: string;
  user_id: string;
  option_id: string;
  title: string;
  category: SupportCategory;
  provider_kind: SupportProviderKind;
  status: SupportContactStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackendFollowUpResponse {
  id: string;
  case_id: string;
  user_id: string;
  legacy_client_id: string | null;
  source_key: string | null;
  title: string;
  description: string | null;
  source_module: FollowUpSourceModule;
  origin_note: string;
  status: FollowUpStatus;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

export function backendProtectionListToMap(
  rows: BackendProtectionProgressResponse[]
): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  for (const row of rows) {
    next[makeProtectionKey(row.case_id, row.recommendation_id)] = Boolean(
      row.completed
    );
  }
  return next;
}

export function backendSavedSupportToEntry(
  row: BackendSavedSupportResponse
): SavedSupportEntry {
  return {
    id: row.id,
    caseId: row.case_id,
    optionId: row.option_id,
    title: row.title,
    category: row.category,
    providerKind: row.provider_kind,
    status: row.status,
    ...(row.notes ? { notes: row.notes } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function backendFollowUpToItem(
  row: BackendFollowUpResponse
): CaseFollowUp {
  return {
    id: row.id,
    caseId: row.case_id,
    ...(row.source_key ? { sourceKey: row.source_key } : {}),
    title: row.title,
    ...(row.description ? { description: row.description } : {}),
    sourceModule: row.source_module,
    originNote: row.origin_note,
    status: row.status,
    ...(row.due_date ? { dueDate: row.due_date } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createRecoveryService(request: ApiRequestFn = apiClient) {
  return {
    async listAllProtectionProgress(): Promise<Record<string, boolean>> {
      const rows = await request<BackendProtectionProgressResponse[]>(
        "/protection-progress"
      );
      return backendProtectionListToMap(rows);
    },

    async listCaseProtectionProgress(
      caseId: string
    ): Promise<Record<string, boolean>> {
      const rows = await request<BackendProtectionProgressResponse[]>(
        `/cases/${encodeURIComponent(caseId)}/protection-progress`
      );
      return backendProtectionListToMap(rows);
    },

    async setProtectionStepCompleted(
      caseId: string,
      recommendationId: string,
      completed: boolean
    ): Promise<BackendProtectionProgressResponse> {
      return request<BackendProtectionProgressResponse>(
        `/cases/${encodeURIComponent(caseId)}/protection-progress/${encodeURIComponent(
          recommendationId
        )}`,
        {
          method: "PUT",
          body: JSON.stringify({ completed }),
        }
      );
    },

    async listAllSavedSupport(): Promise<SavedSupportEntry[]> {
      const rows = await request<BackendSavedSupportResponse[]>("/saved-support");
      return rows.map(backendSavedSupportToEntry);
    },

    async listCaseSavedSupport(caseId: string): Promise<SavedSupportEntry[]> {
      const rows = await request<BackendSavedSupportResponse[]>(
        `/cases/${encodeURIComponent(caseId)}/saved-support`
      );
      return rows.map(backendSavedSupportToEntry);
    },

    async upsertSavedSupport(input: {
      caseId: string;
      optionId: string;
      title: string;
      category: SupportCategory;
      providerKind: SupportProviderKind;
      status?: SupportContactStatus;
      notes?: string;
    }): Promise<SavedSupportEntry> {
      const row = await request<BackendSavedSupportResponse>(
        `/cases/${encodeURIComponent(input.caseId)}/saved-support/${encodeURIComponent(
          input.optionId
        )}`,
        {
          method: "PUT",
          body: JSON.stringify({
            title: input.title,
            category: input.category,
            provider_kind: input.providerKind,
            status: input.status ?? "Saved",
            notes: input.notes?.trim() || null,
          }),
        }
      );
      return backendSavedSupportToEntry(row);
    },

    async updateSavedSupport(
      savedId: string,
      updates: { status?: SupportContactStatus; notes?: string | null }
    ): Promise<SavedSupportEntry> {
      const payload: Record<string, unknown> = {};
      if (updates.status !== undefined) {
        payload.status = updates.status;
      }
      if (updates.notes !== undefined) {
        payload.notes = updates.notes === null ? null : updates.notes.trim() || null;
      }
      const row = await request<BackendSavedSupportResponse>(
        `/saved-support/${encodeURIComponent(savedId)}`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        }
      );
      return backendSavedSupportToEntry(row);
    },

    async deleteSavedSupport(savedId: string): Promise<void> {
      await request<void>(`/saved-support/${encodeURIComponent(savedId)}`, {
        method: "DELETE",
      });
    },

    async listFollowUps(filters?: {
      caseId?: string;
      status?: FollowUpStatus;
    }): Promise<CaseFollowUp[]> {
      const params = new URLSearchParams();
      if (filters?.caseId) params.set("case_id", filters.caseId);
      if (filters?.status) params.set("status", filters.status);
      const qs = params.toString();
      const rows = await request<BackendFollowUpResponse[]>(
        qs ? `/follow-ups?${qs}` : "/follow-ups"
      );
      return rows.map(backendFollowUpToItem);
    },

    async listCaseFollowUps(caseId: string): Promise<CaseFollowUp[]> {
      const rows = await request<BackendFollowUpResponse[]>(
        `/cases/${encodeURIComponent(caseId)}/follow-ups`
      );
      return rows.map(backendFollowUpToItem);
    },

    async createFollowUp(input: {
      caseId: string;
      title: string;
      description?: string;
      sourceModule: FollowUpSourceModule;
      originNote: string;
      status?: FollowUpStatus;
      dueDate?: string;
      sourceKey?: string;
    }): Promise<CaseFollowUp> {
      const row = await request<BackendFollowUpResponse>(
        `/cases/${encodeURIComponent(input.caseId)}/follow-ups`,
        {
          method: "POST",
          body: JSON.stringify({
            title: input.title.trim(),
            description: input.description?.trim() || null,
            source_module: input.sourceModule,
            origin_note: input.originNote,
            status: input.status ?? "Pending",
            due_date: input.dueDate?.trim() || null,
            source_key: input.sourceKey?.trim() || null,
          }),
        }
      );
      return backendFollowUpToItem(row);
    },

    async updateFollowUp(
      followUpId: string,
      updates: {
        status?: FollowUpStatus;
        title?: string;
        description?: string | null;
        dueDate?: string | null;
      }
    ): Promise<CaseFollowUp> {
      const payload: Record<string, unknown> = {};
      if (updates.status !== undefined) payload.status = updates.status;
      if (updates.title !== undefined) payload.title = updates.title.trim();
      if (updates.description !== undefined) {
        payload.description =
          updates.description === null ? null : updates.description.trim() || null;
      }
      if (updates.dueDate !== undefined) {
        payload.due_date =
          updates.dueDate === null ? null : updates.dueDate.trim() || null;
      }
      const row = await request<BackendFollowUpResponse>(
        `/follow-ups/${encodeURIComponent(followUpId)}`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        }
      );
      return backendFollowUpToItem(row);
    },

    async deleteFollowUp(followUpId: string): Promise<void> {
      await request<void>(`/follow-ups/${encodeURIComponent(followUpId)}`, {
        method: "DELETE",
      });
    },
  };
}

export const recoveryService = createRecoveryService(apiClient);
