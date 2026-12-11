import {
  apiClient,
  apiClientBlob,
  type ApiBlobResult,
  type ApiClientOptions,
} from "./apiClient";
import type { ApiRequestFn } from "./caseService";
import type { AttachedEvidenceFile } from "../types/intake";

export const MAX_EVIDENCE_FILE_BYTES = 10485760;

export const ALLOWED_EVIDENCE_MIME_TYPES = new Set<string>([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "message/rfc822",
  "text/plain",
]);

const ALLOWED_EXTENSIONS = new Set<string>([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".pdf",
  ".eml",
  ".txt",
  ".log",
]);

export interface BackendEvidenceFileResponse {
  id: string;
  case_id: string;
  user_id: string;
  legacy_client_id: string | null;
  file_name: string;
  mime_type: string | null;
  size_bytes: number;
  storage_bucket: string;
  storage_path: string | null;
  sha256_checksum: string | null;
  upload_status: "metadata_only" | "pending_upload" | "uploaded";
  download_url: string | null;
  created_at: string;
  updated_at: string;
}

export type BlobRequestFn = (
  endpoint: string,
  options?: ApiClientOptions
) => Promise<ApiBlobResult>;

const stagedRawFiles = new Map<string, File>();

export function stagePendingEvidenceFile(tempId: string, file: File): void {
  stagedRawFiles.set(tempId, file);
}

export function getStagedPendingEvidenceFile(tempId: string): File | undefined {
  return stagedRawFiles.get(tempId);
}

export function unstagePendingEvidenceFile(tempId: string): void {
  stagedRawFiles.delete(tempId);
}

export function clearStagedPendingEvidenceFiles(): void {
  stagedRawFiles.clear();
}

export function validateEvidenceFileBeforeUpload(file: {
  name: string;
  size: number;
  type: string;
}): string | null {
  if (!file.name.trim()) {
    return "Selected file has an invalid name.";
  }
  if (file.size <= 0) {
    return `"${file.name}" is empty (0 bytes) and cannot be uploaded.`;
  }
  if (file.size > MAX_EVIDENCE_FILE_BYTES) {
    return `"${file.name}" exceeds the 10 MB private storage limit.`;
  }

  const lowerName = file.name.toLowerCase();
  const dotIdx = lowerName.lastIndexOf(".");
  const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : "";
  const cleanedMime = (file.type || "").split(";")[0].trim().toLowerCase();

  if (cleanedMime && ALLOWED_EVIDENCE_MIME_TYPES.has(cleanedMime)) {
    return null;
  }
  if ((!cleanedMime || cleanedMime === "application/octet-stream") && ALLOWED_EXTENSIONS.has(ext)) {
    return null;
  }

  return `"${file.name}" is not a supported evidence type. Allowed: PNG, JPG, WEBP, GIF, PDF, EML, TXT/LOG.`;
}

export function backendEvidenceToAttachedFile(
  row: BackendEvidenceFileResponse
): AttachedEvidenceFile {
  return {
    id: row.id,
    name: row.file_name,
    size: row.size_bytes,
    type: row.mime_type || "application/octet-stream",
    storageStatus: row.upload_status,
    ...(row.sha256_checksum ? { sha256Checksum: row.sha256_checksum } : {}),
    ...(row.download_url ? { downloadUrl: row.download_url } : {}),
  };
}

export function createEvidenceService(
  request: ApiRequestFn = apiClient,
  blobRequest: BlobRequestFn = apiClientBlob
) {
  return {
    async listEvidence(caseId: string): Promise<AttachedEvidenceFile[]> {
      const rows = await request<BackendEvidenceFileResponse[]>(
        `/cases/${encodeURIComponent(caseId)}/evidence`
      );
      return rows.map(backendEvidenceToAttachedFile);
    },

    async uploadEvidence(
      caseId: string,
      file: File,
      legacyClientId?: string
    ): Promise<AttachedEvidenceFile> {
      const formData = new FormData();
      formData.append("file", file);
      if (legacyClientId?.trim()) {
        formData.append("legacy_client_id", legacyClientId.trim());
      }

      const row = await request<BackendEvidenceFileResponse>(
        `/cases/${encodeURIComponent(caseId)}/evidence`,
        {
          method: "POST",
          body: formData,
        }
      );
      return backendEvidenceToAttachedFile(row);
    },

    async registerEvidenceMetadata(
      caseId: string,
      file: { id?: string; name: string; size: number; type?: string }
    ): Promise<AttachedEvidenceFile> {
      const row = await request<BackendEvidenceFileResponse>(
        `/cases/${encodeURIComponent(caseId)}/evidence/metadata`,
        {
          method: "POST",
          body: JSON.stringify({
            file_name: file.name,
            mime_type: file.type || null,
            size_bytes: file.size,
            ...(file.id ? { legacy_client_id: file.id } : {}),
          }),
        }
      );
      return backendEvidenceToAttachedFile(row);
    },

    async downloadEvidence(
      caseId: string,
      evidenceId: string
    ): Promise<ApiBlobResult> {
      return blobRequest(
        `/cases/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(
          evidenceId
        )}/download`
      );
    },

    async deleteEvidence(caseId: string, evidenceId: string): Promise<void> {
      await request<void>(
        `/cases/${encodeURIComponent(caseId)}/evidence/${encodeURIComponent(
          evidenceId
        )}`,
        {
          method: "DELETE",
        }
      );
    },
  };
}

export const evidenceService = createEvidenceService(apiClient, apiClientBlob);
