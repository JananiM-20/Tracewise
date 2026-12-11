import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  applyCandidateDecision,
  buildPlainTextReport,
  deriveReportedEvents,
  extractCandidateFactsFromText,
  extractConfirmedObservedIndicators,
  extractStructuredDetails,
  extractSuspectedDetails,
  extractUnconfirmedDetails,
} from "@/lib/discoveryEngine";
import { buildIncidentIntelligenceAssessment } from "@/lib/incidentIntelligenceEngine";
import { generateComplaintSections } from "@/lib/complaintDraftEngine";
import {
  backendCaseToCyberXCase,
  sanitizeIncidentDataForApi,
} from "@/services/caseService";
import { INITIAL_INTAKE_FORM, type IntakeFormData } from "@/types/intake";

describe("Phase 4 Step 3A.1 — Semantic integrity for suspectIdentifiers & observedIndicators", () => {
  it("preserves suspected status across extraction, Save Unconfirmed, intelligence, and complaint drafts for suspectIdentifiers", () => {
    const narrative = "I suspect someone accessed my Gmail from @suspected_handle99.";
    const candidates = extractCandidateFactsFromText(narrative, {
      category: "account_compromise",
    });

    const suspIdCand = candidates.find(
      (c) => c.targetField === "unconfirmedSuspectIdentifiers"
    );
    assert.ok(suspIdCand);
    assert.equal(suspIdCand.epistemic, "suspected");
    assert.match(suspIdCand.value, /@suspected_handle99/);

    // Simulate clicking "Save Unconfirmed" (decision: "confirm" on a suspected candidate)
    let data: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "account_compromise",
      description: narrative,
    };
    data = applyCandidateDecision(data, suspIdCand, "confirm").nextData;

    // Must NOT enter confirmed suspectIdentifiers
    assert.equal(data.suspectIdentifiers, undefined);
    assert.equal(data.unconfirmedSuspectIdentifiers, "@suspected_handle99");

    // Must NEVER appear in confirmed structured details, timeline events, or knownEvents
    assert.equal(
      extractStructuredDetails(data).some((r) => r.value.includes("@suspected_handle99")),
      false
    );
    assert.equal(
      deriveReportedEvents(data).some((ev) => ev.id === "ev-suspect-ids"),
      false
    );

    const intelligence = buildIncidentIntelligenceAssessment(data);
    assert.equal(
      intelligence.reconstruction.knownEvents.some(
        (k) =>
          k.id !== "ke-narrative" &&
          k.statement.includes("@suspected_handle99")
      ),
      false
    );
    assert.equal(
      intelligence.remainingUncertainties.unconfirmedAnswers.some((u) =>
        u.value.includes("@suspected_handle99")
      ),
      true
    );

    const complaint = generateComplaintSections(data);
    const confirmedSection =
      complaint.incidentSummary
        .split("Suspicions & Matters Pending Official Verification:")[0]
        .split("Confirmed Incident Facts:")[1] ?? "";
    assert.doesNotMatch(confirmedSection, /@suspected_handle99/);
    assert.match(complaint.incidentSummary, /@suspected_handle99/);
    assert.doesNotMatch(complaint.platformAccountDetails, /@suspected_handle99/);

    // Also appears cleanly under Unconfirmed Information in plain-text report
    assert.equal(
      extractUnconfirmedDetails(data).some((u) => u.value.includes("@suspected_handle99")),
      true
    );
    assert.match(buildPlainTextReport(data), /Unconfirmed Information:[\s\S]*@suspected_handle99/);
  });

  it("extracts per-identifier epistemic status for mixed confirmed and suspected identifiers without upgrading suspected ones", () => {
    const mixedMsg =
      "I contacted @support_official on Instagram, and I suspect @random_clone is behind the scam.";
    const candidates = extractCandidateFactsFromText(mixedMsg, {
      category: "online_harassment",
    });

    const confirmedCand = candidates.find(
      (c) => c.targetField === "suspectIdentifiers"
    );
    const suspectedCand = candidates.find(
      (c) => c.targetField === "unconfirmedSuspectIdentifiers"
    );

    assert.ok(confirmedCand, "Expected confirmed candidate for @support_official");
    assert.ok(suspectedCand, "Expected separate suspected candidate for @random_clone");
    assert.equal(confirmedCand.epistemic, "confirmed");
    assert.equal(confirmedCand.value, "@support_official");
    assert.equal(suspectedCand.epistemic, "suspected");
    assert.equal(suspectedCand.value, "@random_clone");

    // Apply both: confirmed @support_official + Save Unconfirmed @random_clone
    let data: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "online_harassment",
      description: mixedMsg,
      harassmentPlatform: "Instagram",
    };
    data = applyCandidateDecision(data, confirmedCand, "confirm").nextData;
    data = applyCandidateDecision(data, suspectedCand, "confirm").nextData;

    assert.equal(data.suspectIdentifiers, "@support_official");
    assert.equal(data.unconfirmedSuspectIdentifiers, "@random_clone");

    const structured = extractStructuredDetails(data);
    assert.equal(
      structured.some((r) => r.value.includes("@support_official")),
      true
    );
    assert.equal(
      structured.some((r) => r.value.includes("@random_clone")),
      false
    );
  });

  it("isolates suspected online_harassment secondary indicators from confirmed observedIndicators and includes confirmed harassment indicators in platformAccountDetails", () => {
    // 1. Suspected harassment secondary indicators stay strictly out of confirmed observedIndicators
    const suspectedMsg =
      "Someone created a fake Instagram profile impersonating me, and I suspect they may also threaten or doxx me.";
    const suspCands = extractCandidateFactsFromText(suspectedMsg, {
      category: "online_harassment",
    });

    const impCand = suspCands.find((c) => c.targetField === "harassmentType");
    const threatCand = suspCands.find(
      (c) => c.targetField === "suspectedIndicators" && c.value === "threats"
    );
    assert.equal(impCand?.epistemic, "confirmed");
    assert.ok(threatCand);
    assert.equal(threatCand.epistemic, "suspected");

    let suspData: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "online_harassment",
      description: suspectedMsg,
      harassmentPlatform: "Instagram",
    };
    if (impCand) suspData = applyCandidateDecision(suspData, impCand, "confirm").nextData;
    suspData = applyCandidateDecision(suspData, threatCand, "confirm").nextData;

    assert.deepEqual(extractConfirmedObservedIndicators(suspData), []);
    assert.deepEqual(suspData.suspectedIndicators, ["threats"]);
    assert.equal(
      extractStructuredDetails(suspData).some((r) => r.field === "observedIndicators"),
      false
    );
    assert.equal(
      extractSuspectedDetails(suspData).some((s) => /Threats, blackmail, or extortion/.test(s.value)),
      true
    );

    const suspComplaint = generateComplaintSections(suspData);
    assert.doesNotMatch(suspComplaint.platformAccountDetails, /Additional confirmed conduct indicators/);

    // 2. Explicitly confirmed secondary harassment indicator propagates cleanly into confirmed outputs & platformAccountDetails
    const confirmedMsg =
      "Fake Instagram profile impersonating me and sending blackmail threats.";
    const confCands = extractCandidateFactsFromText(confirmedMsg, {
      category: "online_harassment",
    });
    let confData: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "online_harassment",
      description: confirmedMsg,
    };
    for (const cand of confCands) {
      if (cand.epistemic === "confirmed") {
        confData = applyCandidateDecision(confData, cand, "confirm").nextData;
      }
    }

    assert.equal(confData.harassmentType, "impersonation");
    assert.deepEqual(confData.observedIndicators, ["threats"]);

    const confComplaint = generateComplaintSections(confData);
    assert.match(
      confComplaint.platformAccountDetails,
      /Additional confirmed conduct indicators: Threats, blackmail, or extortion\./
    );
  });

  it("uses neutral attribution wording in intelligence knownEvents and complaint output, and preserves legacy string-based suspectIdentifiers", () => {
    // Legacy confirmed handle string
    const legacyConfirmed: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "online_harassment",
      description: "Impersonation on Instagram.",
      harassmentPlatform: "Instagram",
      suspectIdentifiers: "@legacy_handle_01",
    };

    const intelligence = buildIncidentIntelligenceAssessment(legacyConfirmed);
    const idEvent = intelligence.reconstruction.knownEvents.find(
      (k) => k.id === "ke-suspectIdentifiers"
    );
    assert.ok(idEvent);
    assert.equal(idEvent.stage, "User-reported external identifiers");
    assert.doesNotMatch(idEvent.stage, /Suspected/);

    const complaint = generateComplaintSections(legacyConfirmed);
    assert.doesNotMatch(complaint.platformAccountDetails, /Confirmed external handle/);
    assert.match(
      complaint.platformAccountDetails,
      /User-reported external handle \/ URL \/ contact identifier \(attribution unverified\): @legacy_handle_01\./
    );

    // Legacy hedged string-based suspectIdentifiers stays out of confirmed facts
    const legacySuspected: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "account_compromise",
      description: "Suspicious login.",
      affectedService: "Gmail",
      suspectIdentifiers: "I suspect @legacy_suspected",
    };
    assert.equal(
      extractStructuredDetails(legacySuspected).some((r) => r.field === "suspectIdentifiers"),
      false
    );
    assert.equal(
      extractSuspectedDetails(legacySuspected).some((s) =>
        s.value.includes("@legacy_suspected")
      ),
      true
    );

    // Backend DTO round-trip preserves suspectedIndicators & unconfirmedSuspectIdentifiers cleanly
    const roundTripInput: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "online_harassment",
      description: "Mixed harassment case.",
      suspectIdentifiers: "@official_note",
      unconfirmedSuspectIdentifiers: "@suspected_handle99",
      suspectedIndicators: ["threats"],
    };
    const sanitized = sanitizeIncidentDataForApi(roundTripInput);
    const restored = backendCaseToCyberXCase({
      id: "case-3a1-rt",
      user_id: "user-1",
      legacy_client_id: null,
      title: "Mixed harassment case",
      status: "Active",
      category: "online_harassment",
      incident_data: sanitized as unknown as Record<string, unknown>,
      report_generated: false,
      created_at: "2026-12-10T10:00:00Z",
      updated_at: "2026-12-10T10:00:00Z",
    });
    assert.equal(restored.data.unconfirmedSuspectIdentifiers, "@suspected_handle99");
    assert.deepEqual(restored.data.suspectedIndicators, ["threats"]);
  });
});
