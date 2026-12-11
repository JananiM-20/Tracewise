import { ApiError, apiClient } from "./apiClient";
import type { ApiRequestFn } from "./caseService";
import type {
  ComplaintDraftRecord,
  ComplaintDraftSections,
  ComplaintDraftStatus,
} from "../lib/caseSessionStore";

export interface BackendComplaintDraftResponse {
  id: string;
  case_id: string;
  user_id: string;
  status: ComplaintDraftStatus;
  sections: ComplaintDraftSections;
  generated_sections: ComplaintDraftSections;
  confirmed_fields: (keyof ComplaintDraftSections)[];
  edited_fields: (keyof ComplaintDraftSections)[];
  last_saved_at: string;
  exported_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackendComplaintDraftUpsertRequest {
  status: ComplaintDraftStatus;
  sections: ComplaintDraftSections;
  generated_sections: ComplaintDraftSections;
  confirmed_fields: (keyof ComplaintDraftSections)[];
  edited_fields: (keyof ComplaintDraftSections)[];
  last_saved_at?: string;
  exported_at?: string | null;
}

export function backendDraftToRecord(
  remote: BackendComplaintDraftResponse
): ComplaintDraftRecord {
  return {
    caseId: remote.case_id,
    status: remote.status,
    sections: remote.sections,
    generatedSections: remote.generated_sections,
    confirmedFields: Array.isArray(remote.confirmed_fields)
      ? remote.confirmed_fields
      : [],
    editedFields: Array.isArray(remote.edited_fields)
      ? remote.edited_fields
      : [],
    lastSavedAt: remote.last_saved_at || remote.updated_at,
    ...(remote.exported_at ? { exportedAt: remote.exported_at } : {}),
  };
}

export function recordToBackendDraftUpsert(
  record: ComplaintDraftRecord
): BackendComplaintDraftUpsertRequest {
  return {
    status: record.status,
    sections: record.sections,
    generated_sections: record.generatedSections,
    confirmed_fields: record.confirmedFields,
    edited_fields: record.editedFields,
    last_saved_at: record.lastSavedAt || new Date().toISOString(),
    exported_at: record.exportedAt ?? null,
  };
}

export function createComplaintDraftService(request: ApiRequestFn = apiClient) {
  return {
    async getDraft(caseId: string): Promise<ComplaintDraftRecord | null> {
      try {
        const row = await request<BackendComplaintDraftResponse>(
          `/cases/${encodeURIComponent(caseId)}/complaint-draft`
        );
        return backendDraftToRecord(row);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          return null;
        }
        throw err;
      }
    },

    async upsertDraft(
      record: ComplaintDraftRecord
    ): Promise<ComplaintDraftRecord> {
      const row = await request<BackendComplaintDraftResponse>(
        `/cases/${encodeURIComponent(record.caseId)}/complaint-draft`,
        {
          method: "PUT",
          body: JSON.stringify(recordToBackendDraftUpsert(record)),
        }
      );
      return backendDraftToRecord(row);
    },
  };
}

export const complaintDraftService = createComplaintDraftService(apiClient);
