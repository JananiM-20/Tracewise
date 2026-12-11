"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { ApiError } from "@/services/apiClient";
import {
  evidenceService,
  stagePendingEvidenceFile,
  unstagePendingEvidenceFile,
  validateEvidenceFileBeforeUpload,
} from "@/services/evidenceService";
import { AttachedEvidenceFile } from "@/types/intake";

interface EvidenceUploaderProps {
  files: AttachedEvidenceFile[];
  onAddFiles: (files: AttachedEvidenceFile[]) => void;
  onRemoveFile: (fileId: string) => void;
  caseId?: string;
  embedded?: boolean;
  onBackendFilesSynced?: (files: AttachedEvidenceFile[]) => void;
}

type FailedUpload = {
  tempId: string;
  file: File;
  error: string;
};

function createTempEvidenceId(idx?: number): string {
  const suffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  return idx !== undefined ? `ev-${idx}-${suffix}` : `ev-${suffix}`;
}

export const EvidenceUploader: React.FC<EvidenceUploaderProps> = ({
  files,
  onAddFiles,
  onRemoveFile,
  caseId,
  embedded = false,
  onBackendFilesSynced,
}) => {
  const onBackendFilesSyncedRef = useRef(onBackendFilesSynced);
  useEffect(() => {
    onBackendFilesSyncedRef.current = onBackendFilesSynced;
  }, [onBackendFilesSynced]);
  const { user, configured } = useAuth();
  const isBackendMode = Boolean(configured && user && caseId);
  const requestKey =
    isBackendMode && user && caseId ? `${user.id}::${caseId}` : "";

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [backendListState, setBackendListState] = useState<{
    key: string;
    items: AttachedEvidenceFile[];
  } | null>(null);
  const [loadingListKey, setLoadingListKey] = useState<string | null>(null);
  const [listErrorState, setListErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [listReloadNonce, setListReloadNonce] = useState(0);

  const backendFiles =
    requestKey && backendListState?.key === requestKey
      ? backendListState.items
      : null;
  const loadingList = Boolean(requestKey && loadingListKey === requestKey);
  const listError =
    requestKey && listErrorState?.key === requestKey
      ? listErrorState.message
      : null;

  const [uploadProgress, setUploadProgress] = useState<{
    completed: number;
    total: number;
    currentFileName: string;
  } | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [failedUploads, setFailedUploads] = useState<FailedUpload[]>([]);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!requestKey || !caseId) {
      return;
    }
    let active = true;

    const loadBackendEvidence = async () => {
      setLoadingListKey(requestKey);
      setListErrorState(null);
      try {
        const items = await evidenceService.listEvidence(caseId);
        if (!active) return;
        setBackendListState({ key: requestKey, items });
        onBackendFilesSyncedRef.current?.(items);
      } catch (err) {
        if (!active) return;
        const msg =
          err instanceof ApiError && err.status === 401
            ? "Session expired. Sign in again to view private evidence."
            : err instanceof Error && err.message
            ? err.message
            : "Could not load evidence records.";
        setListErrorState({ key: requestKey, message: msg });
      } finally {
        if (active) {
          setLoadingListKey((prev) => (prev === requestKey ? null : prev));
        }
      }
    };

    void loadBackendEvidence();
    return () => {
      active = false;
    };
  }, [requestKey, caseId, listReloadNonce]);

  const uploadSingleFileToBackend = async (
    targetCaseId: string,
    file: File,
    tempId: string
  ): Promise<boolean> => {
    try {
      const uploaded = await evidenceService.uploadEvidence(
        targetCaseId,
        file,
        tempId
      );
      const baseList =
        backendListState?.key === requestKey ? backendListState.items : files;
      const nextItems = [
        ...baseList.filter(
          (item) => item.id !== tempId && item.id !== uploaded.id
        ),
        uploaded,
      ];
      setBackendListState({ key: requestKey, items: nextItems });
      onBackendFilesSyncedRef.current?.(nextItems);
      onAddFiles([uploaded]);
      setFailedUploads((prev) => prev.filter((f) => f.tempId !== tempId));
      return true;
    } catch (err) {
      const msg =
        err instanceof ApiError && err.status === 401
          ? "Session expired. Sign in and retry uploading."
          : err instanceof Error && err.message
          ? err.message
          : "Upload failed.";
      setFailedUploads((prev) => [
        ...prev.filter((f) => f.tempId !== tempId),
        { tempId, file, error: msg },
      ]);
      return false;
    }
  };

  const processFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const selectedFiles = Array.from(fileList);
    setValidationError(null);
    setUploadSuccess(null);
    setActionError(null);

    const validFiles: File[] = [];
    const errors: string[] = [];

    for (const f of selectedFiles) {
      const errMsg = validateEvidenceFileBeforeUpload(f);
      if (errMsg) {
        errors.push(errMsg);
      } else {
        validFiles.push(f);
      }
    }

    if (errors.length > 0) {
      setValidationError(errors.join(" "));
    }
    if (validFiles.length === 0) return;

    if (!isBackendMode || !caseId) {
      const newAttached: AttachedEvidenceFile[] = validFiles.map((f) => {
        const tempId = createTempEvidenceId();
        if (configured && user) {
          stagePendingEvidenceFile(tempId, f);
        }
        return {
          id: tempId,
          name: f.name,
          size: f.size,
          type: f.type,
          storageStatus: configured && user ? "pending_upload" : "metadata_only",
          previewUrl: f.type.startsWith("image/")
            ? URL.createObjectURL(f)
            : undefined,
        };
      });
      onAddFiles(newAttached);
      return;
    }

    let successCount = 0;
    for (let idx = 0; idx < validFiles.length; idx += 1) {
      const f = validFiles[idx];
      const tempId = createTempEvidenceId(idx);
      setUploadProgress({
        completed: idx,
        total: validFiles.length,
        currentFileName: f.name,
      });
      const ok = await uploadSingleFileToBackend(caseId, f, tempId);
      if (ok) successCount += 1;
    }
    setUploadProgress(null);

    if (successCount > 0) {
      setUploadSuccess(
        `${successCount} evidence file${
          successCount === 1 ? "" : "s"
        } uploaded securely to private storage.`
      );
    }
  };

  const handleRetryFailed = async (item: FailedUpload) => {
    if (!caseId) return;
    setUploadProgress({
      completed: 0,
      total: 1,
      currentFileName: item.file.name,
    });
    const ok = await uploadSingleFileToBackend(caseId, item.file, item.tempId);
    setUploadProgress(null);
    if (ok) {
      setUploadSuccess(`"${item.file.name}" uploaded securely to private storage.`);
    }
  };

  const handleDownloadFile = async (file: AttachedEvidenceFile) => {
    if (!caseId || !isBackendMode) return;
    setDownloadingId(file.id);
    setActionError(null);
    try {
      const result = await evidenceService.downloadEvidence(caseId, file.id);
      const blobUrl = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = result.filename || file.name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (err) {
      setActionError(
        err instanceof Error && err.message
          ? err.message
          : "Could not download evidence file."
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmDelete = async (file: AttachedEvidenceFile) => {
    setActionError(null);
    if (isBackendMode && caseId && file.storageStatus) {
      setDeletingId(file.id);
      try {
        await evidenceService.deleteEvidence(caseId, file.id);
        if (backendListState && backendListState.key === requestKey) {
          const nextItems = backendListState.items.filter(
            (item) => item.id !== file.id
          );
          setBackendListState({ key: requestKey, items: nextItems });
          onBackendFilesSyncedRef.current?.(nextItems);
        }
        setConfirmDeleteId(null);
        onRemoveFile(file.id);
      } catch (err) {
        setActionError(
          err instanceof Error && err.message
            ? err.message
            : "Could not remove evidence file."
        );
      } finally {
        setDeletingId(null);
      }
      return;
    }

    unstagePendingEvidenceFile(file.id);
    setConfirmDeleteId(null);
    onRemoveFile(file.id);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    void processFiles(e.target.files);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    void processFiles(e.dataTransfer.files);
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const displayedFiles = isBackendMode && backendFiles !== null ? backendFiles : files;
  const progressPercent = uploadProgress
    ? Math.max(
        10,
        Math.round((uploadProgress.completed / uploadProgress.total) * 100)
      )
    : 0;

  const content = (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <span className="text-sm font-semibold text-[#23221F] block">
            Supporting Evidence{" "}
            <span className="text-[#74736A] font-normal">(Optional)</span>
          </span>
          <p className="text-xs text-[#57554E] mt-0.5">
            Attach screenshots of suspicious messages, transaction receipts, or emails (max 10 MB each).
          </p>
        </div>

        {configured && user && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E6F3F0] border border-[#005C55]/20 text-[#004741] text-xs font-medium self-start">
            <Lock className="h-3 w-3 text-[#005C55]" />
            <span>Private account storage</span>
          </span>
        )}
      </div>

      {!isBackendMode && configured && user && files.length > 0 && (
        <div className="rounded-lg bg-[#F4F1EA] border border-[#DDD8CE] px-3.5 py-2.5 text-xs text-[#57554E]">
          Files attached before saving your case will upload securely to private storage when you click <strong>Generate Incident Report</strong>.
        </div>
      )}

      {/* Upload Dropzone */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-colors flex flex-col items-center justify-center gap-2 ${
          isDragging
            ? "border-[#005C55] bg-[#E6F3F0]/60"
            : "border-[#DDD8CE] bg-[#FAF8F5] hover:border-[#005C55]/60 hover:bg-[#F4F1EA]"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={handleFileChange}
          accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.eml,.txt,.log"
        />
        <div className="h-9 w-9 rounded-full bg-[#E6F3F0] border border-[#005C55]/20 flex items-center justify-center text-[#005C55]">
          <UploadCloud className="h-4 w-4" />
        </div>
        <div className="space-y-0.5">
          <p className="text-xs sm:text-sm font-medium text-[#23221F]">
            <span className="text-[#005C55] font-semibold underline decoration-[#005C55]/40 underline-offset-2">
              Choose files
            </span>{" "}
            or drag and drop here
          </p>
          <p className="text-xs text-[#57554E]">
            PNG, JPG, WEBP, GIF, PDF, EML, or TXT/LOG (up to 10 MB).
          </p>
        </div>
      </div>

      {/* Upload Progress */}
      {uploadProgress && (
        <div
          role="status"
          className="rounded-lg bg-[#F4F1EA] border border-[#DDD8CE] p-3.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#23221F]">
            <span className="inline-flex items-center gap-2 truncate">
              <Loader2 className="h-3.5 w-3.5 animate-spin flex-shrink-0 text-[#005C55]" />
              <span className="truncate">
                Uploading {uploadProgress.currentFileName} (
                {uploadProgress.completed + 1} of {uploadProgress.total})...
              </span>
            </span>
            <span className="font-ui-mono tabular-nums">{progressPercent}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#DDD8CE] overflow-hidden">
            <div
              className="h-full bg-[#005C55] transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Upload Success */}
      {uploadSuccess && (
        <div
          role="status"
          className="rounded-lg bg-[#E6F3F0] border border-[#005C55]/25 px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#004741]"
        >
          <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-[#005C55]" />
          <span>{uploadSuccess}</span>
        </div>
      )}

      {/* Validation / Action / List Errors */}
      {(validationError || actionError || listError) && (
        <div
          role="alert"
          className="rounded-lg bg-[#FDF2F2] border border-[#BA1A1A]/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#BA1A1A]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{validationError || actionError || listError}</span>
          </div>
          {listError && (
            <button
              type="button"
              onClick={() => setListReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#BA1A1A]/30 text-xs font-semibold hover:bg-[#FDF2F2] cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Failed Uploads Retry Queue */}
      {failedUploads.length > 0 && (
        <div className="space-y-2">
          {failedUploads.map((failed) => (
            <div
              key={failed.tempId}
              className="rounded-lg bg-[#FDF2F2] border border-[#BA1A1A]/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#BA1A1A]"
            >
              <div className="min-w-0">
                <p className="font-semibold truncate">{failed.file.name}</p>
                <p>{failed.error}</p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => void handleRetryFailed(failed)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#BA1A1A]/30 font-semibold hover:bg-[#FDF2F2] cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Retry Upload</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFailedUploads((prev) =>
                      prev.filter((f) => f.tempId !== failed.tempId)
                    )
                  }
                  className="px-2 py-1 hover:underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Loading Indicator */}
      {isBackendMode && loadingList && (
        <div className="text-xs text-[#57554E] flex items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#005C55]" />
          <span>Loading private evidence records...</span>
        </div>
      )}

      {/* Attached Files List */}
      {displayedFiles.length > 0 && (
        <div className="space-y-2 pt-1">
          {displayedFiles.map((file) => {
            const isConfirming = confirmDeleteId === file.id;
            const isDeleting = deletingId === file.id;
            const isDownloading = downloadingId === file.id;
            const canDownload =
              isBackendMode &&
              caseId &&
              (file.storageStatus === "uploaded" || Boolean(file.downloadUrl));

            return (
              <div
                key={file.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg bg-[#FAF8F5] border border-[#DDD8CE] gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {file.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={file.previewUrl}
                      alt={file.name}
                      className="h-10 w-10 rounded-md object-cover border border-[#DDD8CE] flex-shrink-0 bg-white"
                    />
                  ) : (
                    <div className="h-10 w-10 rounded-md bg-white border border-[#DDD8CE] flex items-center justify-center text-[#005C55] flex-shrink-0">
                      <FileText className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-[#23221F] truncate">
                        {file.name}
                      </p>
                      {file.storageStatus === "uploaded" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-ui-mono text-[10px] font-medium bg-[#E6F3F0] text-[#004741] border border-[#005C55]/20">
                          Stored privately
                        </span>
                      )}
                      {file.storageStatus === "metadata_only" && isBackendMode && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded font-ui-mono text-[10px] font-medium bg-[#EAE6DD] text-[#57554E] border border-[#DDD8CE]">
                          Metadata only
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#57554E]">
                      {formatSize(file.size)} • {file.type || "Document"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                  {canDownload && (
                    <button
                      type="button"
                      disabled={isDownloading || isDeleting}
                      onClick={() => void handleDownloadFile(file)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-[#005C55] bg-white border border-[#DDD8CE] hover:bg-[#E6F3F0]/50 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {isDownloading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      <span>{isDownloading ? "Downloading..." : "Download"}</span>
                    </button>
                  )}

                  {isConfirming ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleConfirmDelete(file)}
                        className="px-2.5 py-1.5 rounded-md text-xs font-semibold bg-[#BA1A1A] text-white hover:bg-[#991515] cursor-pointer disabled:opacity-60"
                      >
                        {isDeleting ? "Removing..." : "Confirm Remove"}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-white border border-[#DDD8CE] text-[#57554E] hover:bg-[#F4F1EA] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setConfirmDeleteId(file.id)}
                      className="p-2 rounded-md text-[#74736A] hover:text-[#BA1A1A] hover:bg-[#FDF2F2] transition-colors cursor-pointer flex-shrink-0"
                      aria-label={`Remove ${file.name}`}
                      title="Remove file"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <div className="bg-white rounded-xl border border-[#DDD8CE] p-6 shadow-sm">
      {content}
    </div>
  );
};
