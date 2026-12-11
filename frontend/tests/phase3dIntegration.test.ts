import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { ApiError } from "@/services/apiClient";
import {
  clearStagedPendingEvidenceFiles,
  createEvidenceService,
  getStagedPendingEvidenceFile,
  MAX_EVIDENCE_FILE_BYTES,
  stagePendingEvidenceFile,
  unstagePendingEvidenceFile,
  validateEvidenceFileBeforeUpload,
  type BackendEvidenceFileResponse,
} from "@/services/evidenceService";
import {
  createComplaintDraftService,
  type BackendComplaintDraftResponse,
} from "@/services/complaintDraftService";
import {
  createRecoveryService,
  type BackendFollowUpResponse,
  type BackendProtectionProgressResponse,
  type BackendSavedSupportResponse,
} from "@/services/recoveryService";
import { reconcileDraftRecord } from "@/lib/complaintDraftEngine";
import {
  getBackendSyncSnapshot,
  loadCases,
  loadComplaintDrafts,
  loadFollowUps,
  loadProtectionProgress,
  loadSavedSupport,
  makeProtectionKey,
  makeSupportSourceKey,
  removeBackendFollowUp,
  removeBackendSavedSupport,
  saveCases,
  saveComplaintDraftsMap,
  saveFollowUps,
  saveProtectionProgress,
  saveSavedSupport,
  setBackendCasesSuccess,
  setBackendRecoveryDataSuccess,
  setBackendSessionUser,
  upsertBackendComplaintDraft,
  upsertBackendFollowUp,
  upsertBackendProtectionStep,
  upsertBackendSavedSupport,
  type CyberXCase,
} from "@/lib/caseSessionStore";
import { INITIAL_INTAKE_FORM } from "@/types/intake";

function installMockWindowStorage() {
  const storageMap = new Map<string, string>();
  const listeners = new Map<string, Set<() => void>>();

  const mockWindow = {
    localStorage: {
      getItem: (key: string) => storageMap.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storageMap.set(key, value);
      },
      removeItem: (key: string) => {
        storageMap.delete(key);
      },
      clear: () => {
        storageMap.clear();
      },
    },
    addEventListener: (event: string, fn: () => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(fn);
    },
    removeEventListener: (event: string, fn: () => void) => {
      listeners.get(event)?.delete(fn);
    },
    dispatchEvent: (event: Event) => {
      listeners.get(event.type)?.forEach((fn) => fn());
      return true;
    },
  };

  Object.defineProperty(globalThis, "window", {
    value: mockWindow,
    configurable: true,
    writable: true,
  });

  return storageMap;
}

describe("evidenceService upload, validation, private download & deletion", () => {
  beforeEach(() => {
    clearStagedPendingEvidenceFiles();
  });

  it("validates file size/type and stages pending binaries cleanly", () => {
    assert.equal(
      validateEvidenceFileBeforeUpload({
        name: "proof.png",
        size: 1024,
        type: "image/png",
      }),
      null
    );
    assert.match(
      validateEvidenceFileBeforeUpload({
        name: "empty.txt",
        size: 0,
        type: "text/plain",
      }) || "",
      /empty/i
    );
    assert.match(
      validateEvidenceFileBeforeUpload({
        name: "huge.pdf",
        size: MAX_EVIDENCE_FILE_BYTES + 1,
        type: "application/pdf",
      }) || "",
      /10 MB/i
    );
    assert.match(
      validateEvidenceFileBeforeUpload({
        name: "script.svg",
        size: 500,
        type: "image/svg+xml",
      }) || "",
      /not a supported evidence type/i
    );

    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    stagePendingEvidenceFile("tmp-1", file);
    assert.equal(getStagedPendingEvidenceFile("tmp-1"), file);
    unstagePendingEvidenceFile("tmp-1");
    assert.equal(getStagedPendingEvidenceFile("tmp-1"), undefined);
  });

  it("uploads multipart file, downloads blob via authenticated endpoint, and deletes cleanly", async () => {
    const caseId = "11111111-1111-4111-8111-111111111111";
    const evId = "22222222-2222-4222-8222-222222222222";
    const deletedPaths: string[] = [];

    const service = createEvidenceService(
      async (endpoint, options) => {
        if (endpoint === `/cases/${caseId}/evidence` && options?.method === "POST") {
          assert.ok(options.body instanceof FormData);
          const resp: BackendEvidenceFileResponse = {
            id: evId,
            case_id: caseId,
            user_id: "user-a",
            legacy_client_id: "tmp-9",
            file_name: "receipt.png",
            mime_type: "image/png",
            size_bytes: 5,
            storage_bucket: "evidence-private",
            storage_path: `user-a/${caseId}/${evId}/receipt.png`,
            sha256_checksum: "a".repeat(64),
            upload_status: "uploaded",
            download_url: `/api/v1/cases/${caseId}/evidence/${evId}/download`,
            created_at: "2026-12-09T10:00:00Z",
            updated_at: "2026-12-09T10:00:00Z",
          };
          return resp as never;
        }
        if (
          endpoint === `/cases/${caseId}/evidence/${evId}` &&
          options?.method === "DELETE"
        ) {
          deletedPaths.push(endpoint);
          return undefined as never;
        }
        throw new Error(`Unexpected call: ${endpoint}`);
      },
      async (endpoint) => {
        assert.equal(
          endpoint,
          `/cases/${caseId}/evidence/${evId}/download`
        );
        return {
          blob: new Blob(["png-bytes"], { type: "image/png" }),
          contentType: "image/png",
          filename: "receipt.png",
        };
      }
    );

    const file = new File(["12345"], "receipt.png", { type: "image/png" });
    const uploaded = await service.uploadEvidence(caseId, file, "tmp-9");
    assert.equal(uploaded.id, evId);
    assert.equal(uploaded.storageStatus, "uploaded");
    assert.equal(
      uploaded.downloadUrl,
      `/api/v1/cases/${caseId}/evidence/${evId}/download`
    );

    const downloaded = await service.downloadEvidence(caseId, evId);
    assert.equal(downloaded.filename, "receipt.png");
    assert.equal(await downloaded.blob.text(), "png-bytes");

    await service.deleteEvidence(caseId, evId);
    assert.equal(deletedPaths.length, 1);
  });
});

describe("complaintDraftService persistence and non-destructive edit reconciliation", () => {
  it("handles 404 vs network errors cleanly and preserves edited fields on case changes", async () => {
    const caseId = "33333333-3333-4333-8333-333333333333";
    let mode: "not_found" | "server_error" | "ok" = "not_found";
    let savedRow: BackendComplaintDraftResponse | null = null;

    const service = createComplaintDraftService(async (endpoint, options) => {
      assert.equal(endpoint, `/cases/${caseId}/complaint-draft`);
      if (!options?.method || options.method === "GET") {
        if (mode === "not_found") throw new ApiError(404, "Draft not found");
        if (mode === "server_error") throw new ApiError(502, "Upstream error");
        return savedRow as never;
      }
      if (options.method === "PUT") {
        const body = JSON.parse(String(options.body));
        savedRow = {
          id: "draft-uuid",
          case_id: caseId,
          user_id: "user-a",
          status: body.status,
          sections: body.sections,
          generated_sections: body.generated_sections,
          confirmed_fields: body.confirmed_fields,
          edited_fields: body.edited_fields,
          last_saved_at: body.last_saved_at || "2026-12-09T10:00:00Z",
          exported_at: body.exported_at ?? null,
          created_at: "2026-12-09T10:00:00Z",
          updated_at: "2026-12-09T10:00:00Z",
        };
        return savedRow as never;
      }
      throw new Error("Unexpected method");
    });

    assert.equal(await service.getDraft(caseId), null);

    mode = "server_error";
    await assert.rejects(
      () => service.getDraft(caseId),
      (err: unknown) => err instanceof ApiError && err.status === 502
    );

    const caseObj: CyberXCase = {
      id: caseId,
      title: "Bank Impersonation",
      status: "Under Review",
      createdAt: "2026-12-09T09:00:00Z",
      updatedAt: "2026-12-09T09:00:00Z",
      reportGenerated: true,
      data: {
        ...INITIAL_INTAKE_FORM,
        category: "financial_fraud",
        description: "Received a call from someone claiming to be bank support.",
      },
    };

    const initial = reconcileDraftRecord(caseObj, undefined);
    const userEdited = {
      ...initial,
      status: "Reviewed" as const,
      sections: {
        ...initial.sections,
        subject: "USER CUSTOM SUBJECT THAT MUST NOT BE OVERWRITTEN",
      },
      editedFields: ["subject" as const],
      confirmedFields: ["incidentSummary" as const],
    };

    mode = "ok";
    const persisted = await service.upsertDraft(userEdited);
    assert.equal(persisted.status, "Reviewed");
    assert.deepEqual(persisted.editedFields, ["subject"]);
    assert.deepEqual(persisted.confirmedFields, ["incidentSummary"]);

    // Updating source case data must NEVER overwrite user-edited sections
    const updatedCase: CyberXCase = {
      ...caseObj,
      data: {
        ...caseObj.data,
        description: "Updated narrative after follow-up call with bank.",
      },
    };
    const reconciled = reconcileDraftRecord(updatedCase, persisted);
    assert.equal(
      reconciled.sections.subject,
      "USER CUSTOM SUBJECT THAT MUST NOT BE OVERWRITTEN"
    );
  });
});

describe("recoveryService & user-isolated store across Phase 3D modules", () => {
  let storageMap: Map<string, string>;

  beforeEach(() => {
    storageMap = installMockWindowStorage();
    setBackendSessionUser(null);
  });

  it("maps protection progress, saved support, and follow-ups cleanly", async () => {
    const caseId = "44444444-4444-4444-8444-444444444444";
    const service = createRecoveryService(async (endpoint, options) => {
      if (endpoint === "/protection-progress") {
        const rows: BackendProtectionProgressResponse[] = [
          {
            id: "p-1",
            case_id: caseId,
            user_id: "user-a",
            recommendation_id: "freeze-upi",
            completed: true,
            created_at: "2026-12-09T10:00:00Z",
            updated_at: "2026-12-09T10:00:00Z",
          },
        ];
        return rows as never;
      }
      if (
        endpoint === `/cases/${caseId}/saved-support/cyber-1930` &&
        options?.method === "PUT"
      ) {
        const resp: BackendSavedSupportResponse = {
          id: "sup-uuid-1",
          case_id: caseId,
          user_id: "user-a",
          option_id: "cyber-1930",
          title: "Helpline 1930",
          category: "financial_grievance",
          provider_kind: "official_government",
          status: "Saved",
          notes: null,
          created_at: "2026-12-09T10:00:00Z",
          updated_at: "2026-12-09T10:00:00Z",
        };
        return resp as never;
      }
      if (
        endpoint === `/cases/${caseId}/follow-ups` &&
        options?.method === "POST"
      ) {
        const resp: BackendFollowUpResponse = {
          id: "fu-uuid-1",
          case_id: caseId,
          user_id: "user-a",
          legacy_client_id: null,
          source_key: makeSupportSourceKey(caseId, "cyber-1930"),
          title: "Call 1930",
          description: "Report immediately",
          source_module: "Support Marketplace",
          origin_note: "Support Marketplace — Official Government Portal / Helpline",
          status: "Pending",
          due_date: null,
          created_at: "2026-12-09T10:00:00Z",
          updated_at: "2026-12-09T10:00:00Z",
        };
        return resp as never;
      }
      throw new Error(`Unexpected: ${endpoint}`);
    });

    const prog = await service.listAllProtectionProgress();
    assert.equal(prog[makeProtectionKey(caseId, "freeze-upi")], true);

    const savedSup = await service.upsertSavedSupport({
      caseId,
      optionId: "cyber-1930",
      title: "Helpline 1930",
      category: "financial_grievance",
      providerKind: "official_government",
    });
    assert.equal(savedSup.id, "sup-uuid-1");
    assert.equal(savedSup.optionId, "cyber-1930");

    const fu = await service.createFollowUp({
      caseId,
      title: "Call 1930",
      description: "Report immediately",
      sourceModule: "Support Marketplace",
      originNote: "Support Marketplace — Official Government Portal / Helpline",
      sourceKey: makeSupportSourceKey(caseId, "cyber-1930"),
    });
    assert.equal(fu.id, "fu-uuid-1");
    assert.equal(fu.sourceKey, makeSupportSourceKey(caseId, "cyber-1930"));
  });

  it("isolates User A vs User B across all stores and preserves pre-existing localStorage", () => {
    const localCase: CyberXCase = {
      id: "local-case-1",
      title: "Local Incident",
      status: "Active",
      createdAt: "2026-12-08T10:00:00Z",
      updatedAt: "2026-12-08T10:00:00Z",
      reportGenerated: true,
      data: { ...INITIAL_INTAKE_FORM, category: "phishing", description: "Local phishing" },
    };
    saveCases([localCase]);
    saveProtectionProgress({ "local-case-1::step-1": true });
    saveSavedSupport([
      {
        id: "local-case-1::support::cert",
        caseId: "local-case-1",
        optionId: "cert",
        title: "Local Support",
        category: "technical_support",
        providerKind: "official_government",
        status: "Saved",
        createdAt: "2026-12-08T10:00:00Z",
        updatedAt: "2026-12-08T10:00:00Z",
      },
    ]);
    saveFollowUps([
      {
        id: "local-fu-1",
        caseId: "local-case-1",
        title: "Local Follow-up",
        sourceModule: "My Cases & Reports",
        originNote: "Local",
        status: "Pending",
        createdAt: "2026-12-08T10:00:00Z",
        updatedAt: "2026-12-08T10:00:00Z",
      },
    ]);
    saveComplaintDraftsMap({
      "local-case-1": reconcileDraftRecord(localCase, undefined),
    });

    const snapshotBefore = new Map(storageMap);

    // Authenticate User A and mutate backend-synced state
    const caseAId = "aaaa1111-1111-4111-8111-111111111111";
    const caseA: CyberXCase = { ...localCase, id: caseAId, title: "User A Case" };
    setBackendSessionUser("user-a");
    setBackendCasesSuccess("user-a", [caseA]);
    setBackendRecoveryDataSuccess("user-a", {
      protectionProgress: { [makeProtectionKey(caseAId, "rec-1")]: false },
      savedSupport: [
        {
          id: "sup-a-1",
          caseId: caseAId,
          optionId: "cyber-1930",
          title: "1930 Helpline",
          category: "financial_grievance",
          providerKind: "official_government",
          status: "Saved",
          createdAt: "2026-12-09T10:00:00Z",
          updatedAt: "2026-12-09T10:00:00Z",
        },
      ],
      followUps: [
        {
          id: "fu-a-prot",
          caseId: caseAId,
          sourceKey: makeProtectionKey(caseAId, "rec-1"),
          title: "Freeze card",
          sourceModule: "Protection & Recovery",
          originNote: "Immediate",
          status: "Pending",
          createdAt: "2026-12-09T10:00:00Z",
          updatedAt: "2026-12-09T10:00:00Z",
        },
        {
          id: "fu-a-sup",
          caseId: caseAId,
          sourceKey: makeSupportSourceKey(caseAId, "cyber-1930"),
          title: "Call 1930",
          sourceModule: "Support Marketplace",
          originNote: "Saved channel",
          status: "Pending",
          createdAt: "2026-12-09T10:00:00Z",
          updatedAt: "2026-12-09T10:00:00Z",
        },
      ],
    });
    upsertBackendComplaintDraft("user-a", reconcileDraftRecord(caseA, undefined));

    // Synchronized mutations for User A
    upsertBackendProtectionStep("user-a", caseAId, "rec-1", true);
    assert.equal(loadProtectionProgress()[makeProtectionKey(caseAId, "rec-1")], true);
    assert.equal(
      loadFollowUps().find((f) => f.id === "fu-a-prot")?.status,
      "Completed"
    );

    upsertBackendSavedSupport("user-a", {
      id: "sup-a-1",
      caseId: caseAId,
      optionId: "cyber-1930",
      title: "1930 Helpline",
      category: "financial_grievance",
      providerKind: "official_government",
      status: "Contacted",
      createdAt: "2026-12-09T10:00:00Z",
      updatedAt: "2026-12-09T10:05:00Z",
    });
    assert.equal(
      loadFollowUps().find((f) => f.id === "fu-a-sup")?.status,
      "In Progress"
    );

    // Removing saved support removes linked Support Marketplace follow-up
    removeBackendSavedSupport("user-a", "sup-a-1");
    assert.equal(loadSavedSupport().length, 0);
    assert.equal(
      loadFollowUps().find((f) => f.id === "fu-a-sup"),
      undefined
    );

    // Follow-up status reverting also syncs protectionProgress
    upsertBackendFollowUp("user-a", {
      id: "fu-a-prot",
      caseId: caseAId,
      sourceKey: makeProtectionKey(caseAId, "rec-1"),
      title: "Freeze card",
      sourceModule: "Protection & Recovery",
      originNote: "Immediate",
      status: "Pending",
      createdAt: "2026-12-09T10:00:00Z",
      updatedAt: "2026-12-09T10:06:00Z",
    });
    assert.equal(
      loadProtectionProgress()[makeProtectionKey(caseAId, "rec-1")],
      false
    );

    removeBackendFollowUp("user-a", "fu-a-prot");
    assert.equal(loadFollowUps().length, 0);

    // Switch to User B -> User A's synced records clear completely
    setBackendSessionUser("user-b");
    assert.deepEqual(loadCases(), []);
    assert.deepEqual(loadProtectionProgress(), {});
    assert.deepEqual(loadSavedSupport(), []);
    assert.deepEqual(loadFollowUps(), []);
    assert.deepEqual(loadComplaintDrafts(), {});
    assert.equal(getBackendSyncSnapshot().userId, "user-b");

    // Stale User A writes are ignored for User B
    upsertBackendProtectionStep("user-a", caseAId, "rec-1", true);
    assert.deepEqual(loadProtectionProgress(), {});

    // Sign out -> all pre-existing localStorage entries remain untouched!
    setBackendSessionUser(null);
    for (const [k, v] of snapshotBefore.entries()) {
      assert.equal(storageMap.get(k), v);
    }
    assert.equal(loadCases()[0]?.id, "local-case-1");
    assert.equal(loadFollowUps()[0]?.id, "local-fu-1");
  });
});
