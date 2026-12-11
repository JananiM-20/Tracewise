import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";

import { ApiError } from "@/services/apiClient";
import {
  buildAssessmentUpsertPayload,
  buildCreateCasePayload,
  buildUpdateCasePayload,
  createCaseService,
  deriveSafeCaseTitle,
  type ApiRequestFn,
  type BackendCaseDetailResponse,
  type BackendCaseMessageResponse,
  type BackendCaseResponse,
  type BackendIntelligenceAssessmentResponse,
} from "@/services/caseService";
import {
  getBackendSyncSnapshot,
  loadCases,
  saveCases,
  setBackendCasesError,
  setBackendCasesSuccess,
  setBackendSessionUser,
  updateStoredCase,
  upsertBackendCase,
  type CyberXCase,
} from "@/lib/caseSessionStore";
import { INITIAL_INTAKE_FORM, type DiscoveryMessage } from "@/types/intake";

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

describe("caseService API & DTO mapping", () => {
  it("creates cases, syncs messages with ui_metadata, and upserts intelligence assessments", async () => {
    const calls: Array<{ endpoint: string; options?: RequestInit }> = [];
    const caseUuid = "11111111-1111-4111-8111-111111111111";
    const userUuid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

    const mockRequest: ApiRequestFn = async (endpoint, options) => {
      calls.push({ endpoint, options });
      if (endpoint === "/cases" && options?.method === "POST") {
        const body = JSON.parse(String(options.body));
        assert.equal("user_id" in body, false);
        const resp: BackendCaseResponse = {
          id: caseUuid,
          user_id: userUuid,
          legacy_client_id: null,
          title: body.title,
          status: body.status,
          category: body.category,
          incident_data: body.incident_data,
          report_generated: body.report_generated,
          created_at: "2026-12-09T10:00:00Z",
          updated_at: "2026-12-09T10:00:00Z",
        };
        return resp as never;
      }

      if (endpoint === `/cases/${caseUuid}/messages` && options?.method === "PUT") {
        const body = JSON.parse(String(options.body));
        const rows: BackendCaseMessageResponse[] = body.messages.map(
          (m: Record<string, unknown>, idx: number) => ({
            id: `msg-row-${idx}`,
            case_id: caseUuid,
            user_id: userUuid,
            client_msg_id: (m.client_msg_id as string) ?? null,
            sequence_no: idx,
            role: m.role as "assistant" | "user",
            content: String(m.content),
            question_id: (m.question_id as string) ?? null,
            ui_metadata: (m.ui_metadata as Record<string, unknown>) ?? {},
            created_at: "2026-12-09T10:01:00Z",
          })
        );
        return rows as never;
      }

      if (endpoint === `/cases/${caseUuid}/assessment` && options?.method === "PUT") {
        const body = JSON.parse(String(options.body));
        const resp: BackendIntelligenceAssessmentResponse = {
          id: "22222222-2222-4222-8222-222222222222",
          case_id: caseUuid,
          user_id: userUuid,
          risk_severity: body.risk_severity,
          assessment_confidence: body.assessment_confidence,
          recovery_outlook: body.recovery_outlook,
          assessment_snapshot: body.assessment_snapshot,
          executive_summary_note: body.executive_summary_note,
          complainant_context_note: body.complainant_context_note,
          reviewed_by_user: body.reviewed_by_user,
          reviewed_at: body.reviewed_at,
          created_at: "2026-12-09T10:02:00Z",
          updated_at: "2026-12-09T10:02:00Z",
        };
        return resp as never;
      }

      throw new Error(`Unexpected endpoint: ${endpoint}`);
    };

    const service = createCaseService(mockRequest);
    const formData = {
      ...INITIAL_INTAKE_FORM,
      category: "financial_fraud" as const,
      description: "Caller impersonated bank support and triggered UPI transfer.",
      transactionOccurred: "yes",
      approximateAmount: "INR 15,000",
      evidenceFiles: [
        {
          id: "ev-1",
          name: "upi-receipt.png",
          size: 4096,
          type: "image/png",
          previewUrl: "blob:http://localhost:3000/temp-blob",
        },
      ],
    };

    const created = await service.createCase(
      buildCreateCasePayload(formData, { reportGenerated: true })
    );
    assert.equal(created.id, caseUuid);
    assert.equal(created.status, "Under Review");
    assert.equal(created.data.evidenceFiles[0]?.previewUrl, undefined);

    const messages: DiscoveryMessage[] = [
      {
        id: "msg-welcome",
        role: "assistant",
        content: "Select a category",
        timestamp: "10:00",
        showCategoryChoices: true,
        suggestedCategories: ["financial_fraud"],
      },
      {
        id: "msg-user-1",
        role: "user",
        content: "Someone tricked me into an unauthorized payment.",
        timestamp: "10:01",
        pendingFact: {
          id: "pf-1",
          summaryLabel: "Add note",
          targetField: "description",
          value: "Someone tricked me",
          mode: "append_description",
          status: "confirmed",
        },
      },
    ];

    const syncedMsgs = await service.replaceMessages(caseUuid, messages);
    assert.equal(syncedMsgs.length, 2);
    assert.equal(syncedMsgs[0].showCategoryChoices, true);
    assert.deepEqual(syncedMsgs[0].suggestedCategories, ["financial_fraud"]);
    assert.equal(syncedMsgs[1].pendingFact?.status, "confirmed");

    const assessmentPayload = buildAssessmentUpsertPayload(formData, {
      executiveSummaryNote: "Called bank helpline 1930.",
      reviewed: true,
      updatedAt: "2026-12-09T10:02:00Z",
    });
    assert.ok(
      ["Low", "Moderate", "High", "Critical"].includes(
        String(assessmentPayload.risk_severity)
      )
    );
    assert.equal(assessmentPayload.reviewed_by_user, true);

    const savedAssessment = await service.upsertAssessment(
      caseUuid,
      assessmentPayload
    );
    assert.equal(
      savedAssessment.executive_summary_note,
      "Called bank helpline 1930."
    );
    assert.equal(calls.length, 3);
  });

  it("loads case detail with ordered transcript & assessment review and propagates 401 errors", async () => {
    const caseUuid = "33333333-3333-4333-8333-333333333333";
    const service = createCaseService(async (endpoint) => {
      if (endpoint === `/cases/${caseUuid}`) {
        const detail: BackendCaseDetailResponse = {
          id: caseUuid,
          user_id: "user-1",
          legacy_client_id: null,
          title: "Phishing link report",
          status: "Active",
          category: "phishing",
          incident_data: {
            category: "phishing",
            description: "Received suspicious KYC SMS link.",
          },
          report_generated: true,
          created_at: "2026-12-09T09:00:00Z",
          updated_at: "2026-12-09T09:30:00Z",
          messages: [
            {
              id: "row-2",
              case_id: caseUuid,
              user_id: "user-1",
              client_msg_id: "c-2",
              sequence_no: 1,
              role: "user",
              content: "Clicked link",
              question_id: null,
              ui_metadata: { timestamp: "09:05" },
              created_at: "2026-12-09T09:05:00Z",
            },
            {
              id: "row-1",
              case_id: caseUuid,
              user_id: "user-1",
              client_msg_id: "c-1",
              sequence_no: 0,
              role: "assistant",
              content: "How can I help?",
              question_id: "q-intro",
              ui_metadata: { timestamp: "09:00", allowSkip: true },
              created_at: "2026-12-09T09:00:00Z",
            },
          ],
          assessment: {
            id: "assess-1",
            case_id: caseUuid,
            user_id: "user-1",
            risk_severity: "Moderate",
            assessment_confidence: "Low",
            recovery_outlook: "Actionable Institutional & Platform Path",
            assessment_snapshot: {},
            executive_summary_note: "SIM blocked with carrier.",
            complainant_context_note: null,
            reviewed_by_user: true,
            reviewed_at: "2026-12-09T09:20:00Z",
            created_at: "2026-12-09T09:10:00Z",
            updated_at: "2026-12-09T09:20:00Z",
          },
        };
        return detail as never;
      }

      throw new ApiError(401, "Authentication required.");
    });

    const loaded = await service.getCaseDetail(caseUuid);
    assert.equal(loaded.conversationTranscript?.length, 2);
    assert.equal(loaded.conversationTranscript?.[0].id, "c-1");
    assert.equal(loaded.conversationTranscript?.[0].allowSkip, true);
    assert.equal(loaded.assessmentReview?.executiveSummaryNote, "SIM blocked with carrier.");
    assert.equal(loaded.assessmentReview?.reviewed, true);

    await assert.rejects(
      () => service.listCases(),
      (err: unknown) => err instanceof ApiError && err.status === 401
    );
  });

  it("derives non-blank titles and valid partial updates", () => {
    const title = deriveSafeCaseTitle({
      ...INITIAL_INTAKE_FORM,
      category: "account_compromise",
      description: "   ",
    });
    assert.equal(title, "Account Takeover");

    const patch = buildUpdateCasePayload({ status: "Resolved" });
    assert.deepEqual(patch, { status: "Resolved" });
  });
});

describe("caseSessionStore user isolation and localStorage preservation", () => {
  let storageMap: Map<string, string>;

  beforeEach(() => {
    storageMap = installMockWindowStorage();
    setBackendSessionUser(null);
  });

  it("preserves pre-existing localStorage sessions and isolates User A vs User B", () => {
    const legacyCase: CyberXCase = {
      id: "case-local-legacy",
      title: "Legacy Local Incident",
      status: "Active",
      createdAt: "2026-12-08T10:00:00Z",
      updatedAt: "2026-12-08T10:00:00Z",
      reportGenerated: true,
      data: {
        ...INITIAL_INTAKE_FORM,
        category: "phishing",
        description: "Legacy browser-only case.",
      },
    };
    saveCases([legacyCase]);
    const originalStorageJson = storageMap.get("cyberx_cases_v1");
    assert.ok(originalStorageJson);
    assert.equal(loadCases()[0]?.id, "case-local-legacy");

    // Sign in User A -> User A sees only User A's backend cases
    const caseA: CyberXCase = {
      ...legacyCase,
      id: "aaaa1111-1111-4111-8111-111111111111",
      title: "User A Bank Fraud",
    };
    setBackendSessionUser("user-a");
    assert.deepEqual(loadCases(), []);
    setBackendCasesSuccess("user-a", [caseA]);
    assert.deepEqual(
      loadCases().map((c) => c.id),
      [caseA.id]
    );

    // Updating in-memory synced case preserves localStorage intact
    updateStoredCase(caseA.id, { status: "Resolved" });
    assert.equal(loadCases()[0]?.status, "Resolved");
    assert.equal(storageMap.get("cyberx_cases_v1"), originalStorageJson);

    // Switch to User B -> clears User A immediately & ignores late User A response
    setBackendSessionUser("user-b");
    assert.deepEqual(loadCases(), []);

    setBackendCasesSuccess("user-a", [caseA]);
    setBackendCasesError("user-a", "Stale error");
    assert.equal(getBackendSyncSnapshot().userId, "user-b");
    assert.deepEqual(loadCases(), []);

    const caseB: CyberXCase = {
      ...legacyCase,
      id: "bbbb2222-2222-4222-8222-222222222222",
      title: "User B Harassment Report",
    };
    upsertBackendCase("user-b", caseB);
    assert.deepEqual(
      loadCases().map((c) => c.id),
      [caseB.id]
    );

    // Sign out -> localStorage legacy cases are completely preserved and untouched
    setBackendSessionUser(null);
    assert.equal(storageMap.get("cyberx_cases_v1"), originalStorageJson);
    assert.deepEqual(
      loadCases().map((c) => c.id),
      ["case-local-legacy"]
    );
  });
});
