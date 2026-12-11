import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildPlainTextReport,
  clearStructuredDetailField,
  deriveReportedEvents,
  extractStructuredDetails,
  getNextUnansweredQuestion,
  removeActivityIndicator,
  syncScalarIndicatorUpdate,
} from "@/lib/discoveryEngine";
import { buildIncidentIntelligenceAssessment } from "@/lib/incidentIntelligenceEngine";
import { generateComplaintSections } from "@/lib/complaintDraftEngine";
import {
  backendCaseToCyberXCase,
  sanitizeIncidentDataForApi,
} from "@/services/caseService";
import { INITIAL_INTAKE_FORM, type IntakeFormData } from "@/types/intake";

describe("Phase 4 Step 3A — Data Synchronization & Question Progression", () => {
  it("propagates confirmed observedIndicators and suspectIdentifiers into discovery, intelligence, and complaint outputs", () => {
    const data: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "account_compromise",
      description:
        "My Instagram was hacked, password changed, and spam messages were sent by @fake_imposter_99.",
      affectedService: "Instagram",
      unusualActivityObserved: "password_changed",
      observedIndicators: ["password_changed", "messages_sent"],
      suspectIdentifiers: "@fake_imposter_99, http://phish.example",
    };

    // Discovery structured details & timeline
    const structured = extractStructuredDetails(data);
    assert.equal(
      structured.some(
        (r) =>
          r.field === "observedIndicators" &&
          r.value.includes("Messages or posts sent without knowledge")
      ),
      true
    );
    assert.equal(
      structured.some(
        (r) =>
          r.field === "suspectIdentifiers" &&
          r.value === "@fake_imposter_99, http://phish.example"
      ),
      true
    );

    const events = deriveReportedEvents(data);
    assert.equal(events.some((e) => e.id === "ev-indicators"), true);
    assert.equal(events.some((e) => e.id === "ev-suspect-ids"), true);

    const plainText = buildPlainTextReport(data);
    assert.match(plainText, /Messages or posts sent without knowledge/);
    assert.match(plainText, /@fake_imposter_99/);

    // Incident Intelligence (knownEvents only; scoring & legal refs untouched)
    const intelligence = buildIncidentIntelligenceAssessment(data);
    assert.equal(
      intelligence.reconstruction.knownEvents.some(
        (k) => k.id === "ke-observedIndicators"
      ),
      true
    );
    assert.equal(
      intelligence.reconstruction.knownEvents.some(
        (k) => k.id === "ke-suspectIdentifiers"
      ),
      true
    );

    // Complaint Draft (neutral attribution-unverified wording)
    const complaint = generateComplaintSections(data);
    assert.match(
      complaint.incidentSummary,
      /Additional confirmed activity indicators: Messages or posts sent without knowledge\./
    );
    assert.match(
      complaint.incidentSummary,
      /User-reported external handles\/URLs\/contact identifiers \(attribution pending official verification\): @fake_imposter_99, http:\/\/phish\.example\./
    );
    assert.match(
      complaint.platformAccountDetails,
      /User-reported external handle \/ URL \/ contact identifier \(attribution unverified\): @fake_imposter_99, http:\/\/phish\.example\./
    );
  });

  it("keeps unconfirmed suspectIdentifiers out of confirmed structured facts and complaint", () => {
    const uncertainSuspect: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "online_harassment",
      description: "Harassing messages sent via Telegram.",
      harassmentPlatform: "Telegram",
      suspectIdentifiers: "I don't know",
    };
    const structured = extractStructuredDetails(uncertainSuspect);
    assert.equal(
      structured.some((r) => r.field === "suspectIdentifiers"),
      false
    );
    const complaint = generateComplaintSections(uncertainSuspect);
    assert.doesNotMatch(complaint.platformAccountDetails, /I don't know/);
  });

  it("removes or updates activity indicators across both scalar and array fields without leaving stale entries", () => {
    const base: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "account_compromise",
      description: "Instagram compromise with multiple anomalies.",
      affectedService: "Instagram",
      unusualActivityObserved: "password_changed",
      observedIndicators: ["password_changed", "messages_sent"],
    };

    // Removing the primary scalar indicator promotes remaining indicator cleanly
    const afterRemovePrimary: IntakeFormData = {
      ...base,
      ...removeActivityIndicator(base, "password_changed"),
    };
    assert.equal(afterRemovePrimary.unusualActivityObserved, "messages_sent");
    assert.deepEqual(afterRemovePrimary.observedIndicators, ["messages_sent"]);

    // Removing the last remaining indicator clears both completely
    const afterRemoveAll: IntakeFormData = {
      ...afterRemovePrimary,
      ...removeActivityIndicator(afterRemovePrimary, "messages_sent"),
    };
    assert.equal(afterRemoveAll.unusualActivityObserved, "");
    assert.deepEqual(afterRemoveAll.observedIndicators, []);

    // clearStructuredDetailField("unusualActivityObserved") also synchronizes observedIndicators
    const clearedScalar: IntakeFormData = {
      ...base,
      ...clearStructuredDetailField(base, "unusualActivityObserved"),
    };
    assert.equal(clearedScalar.unusualActivityObserved, "messages_sent");
    assert.deepEqual(clearedScalar.observedIndicators, ["messages_sent"]);

    // Updating scalar option via quick-reply removes previous stale code from observedIndicators
    const syncedUpdate: IntakeFormData = {
      ...base,
      ...syncScalarIndicatorUpdate(base, "unusualActivityObserved", "mfa_added"),
    };
    assert.equal(syncedUpdate.unusualActivityObserved, "mfa_added");
    assert.deepEqual(syncedUpdate.observedIndicators, [
      "mfa_added",
      "messages_sent",
    ]);
  });

  it("persists skippedQuestionIds in IntakeFormData, survives API serialization, and prevents re-asking", () => {
    const data: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "financial_fraud",
      description: "Unauthorized transfer noticed.",
      skippedQuestionIds: ["paymentMethod", "approximateAmount"],
    };

    // Survives backend sanitize & hydrate round-trip
    const sanitized = sanitizeIncidentDataForApi(data);
    assert.deepEqual(sanitized.skippedQuestionIds, [
      "paymentMethod",
      "approximateAmount",
    ]);

    const restoredCase = backendCaseToCyberXCase({
      id: "case-3a-skip",
      user_id: "user-1",
      legacy_client_id: null,
      title: "Unauthorized transfer",
      status: "Active",
      category: "financial_fraud",
      incident_data: sanitized as unknown as Record<string, unknown>,
      report_generated: false,
      created_at: "2026-12-10T09:00:00Z",
      updated_at: "2026-12-10T09:00:00Z",
    });

    // Even with a fresh empty Set (after page refresh), skipped questions stay skipped!
    const nextQ = getNextUnansweredQuestion(restoredCase.data, new Set());
    assert.equal(nextQ?.id, "transactionOccurred");

    // Legacy cases without skippedQuestionIds continue asking Q1 cleanly
    const legacyQ = getNextUnansweredQuestion(
      {
        ...INITIAL_INTAKE_FORM,
        category: "financial_fraud",
        description: "Unauthorized transfer noticed.",
      },
      new Set()
    );
    assert.equal(legacyQ?.id, "paymentMethod");
  });
});
