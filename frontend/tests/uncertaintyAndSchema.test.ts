import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildPlainTextReport,
  classifyEpistemicStatus,
  deriveReportedEvents,
  extractAffectedAccounts,
  extractMissingReportFields,
  extractStructuredDetails,
  extractSuspectedDetails,
  extractUnconfirmedDetails,
  formatFieldValue,
  getConfirmedFieldValue,
  getConfirmedIdentifierValue,
  getQuestionsForCategory,
  isConversationalSentence,
  isExplicitNegativeAnswer,
  isPureUncertaintyResponse,
  isSuspectedStatement,
  isUnconfirmedOptionValue,
  normalizeUncertaintyValue,
} from "@/lib/discoveryEngine";
import { buildIncidentIntelligenceAssessment } from "@/lib/incidentIntelligenceEngine";
import {
  detectMissingOrUnconfirmed,
  generateComplaintSections,
} from "@/lib/complaintDraftEngine";
import { sanitizeIncidentDataForApi } from "@/services/caseService";
import { INITIAL_INTAKE_FORM, type IntakeFormData } from "@/types/intake";

describe("Phase 4 Step 1 — Uncertainty normalization & backward-compatible schema", () => {
  it("normalizes all natural-language uncertainty variants to canonical 'unsure' while preserving confirmed values", () => {
    const uncertainInputs = [
      "I don't know",
      "I don’t know.",
      "not sure",
      "Not sure yet",
      "don't remember",
      "dont remember",
      "unknown",
      "unsure",
      "maybe",
      "Maybe?",
      "can't remember",
      "cannot remember",
      "not sure which account",
      "maybe yesterday around 4pm",
      "I don't remember the exact amount",
    ];

    for (const input of uncertainInputs) {
      assert.equal(
        normalizeUncertaintyValue(input),
        "unsure",
        `Expected "${input}" to normalize to "unsure"`
      );
      assert.equal(
        isUnconfirmedOptionValue(input),
        true,
        `Expected "${input}" to be flagged unconfirmed`
      );
      assert.equal(
        getConfirmedFieldValue(input),
        "",
        `Expected "${input}" to be excluded from confirmed values`
      );
    }

    const confirmedInputs = [
      "Instagram",
      "Gmail",
      "₹15,000",
      "UPI",
      "p2p_app",
      "none",
      "yes",
      "no",
      "2026-12-08",
      "Yesterday around 4 PM",
      "completely_locked",
    ];

    for (const input of confirmedInputs) {
      assert.equal(
        isUnconfirmedOptionValue(input),
        false,
        `Expected confirmed input "${input}" NOT to be flagged unconfirmed`
      );
      assert.equal(getConfirmedFieldValue(input), input);
    }

    assert.equal(normalizeUncertaintyValue(undefined), "");
    assert.equal(normalizeUncertaintyValue("   "), "");
  });

  it("never promotes uncertain free-text answers into confirmed facts, timeline, or complaint subjects", () => {
    const accountData: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "account_compromise",
      description: "Someone locked me out of one of my accounts and changed login settings.",
      affectedService: "I don't know",
      canAccessAccount: "completely_locked",
      unusualActivityObserved: "not sure",
      approximateIncidentDate: "don't remember",
      approximateIncidentTime: "maybe",
    };

    const structured = extractStructuredDetails(accountData);
    assert.deepEqual(
      structured.map((row) => row.field),
      ["canAccessAccount"]
    );

    const unconfirmed = extractUnconfirmedDetails(accountData);
    assert.deepEqual(
      unconfirmed.map((row) => row.field).sort(),
      ["affectedService", "unusualActivityObserved"]
    );

    assert.deepEqual(extractAffectedAccounts(accountData), []);

    const events = deriveReportedEvents(accountData);
    assert.equal(
      events.some((ev) => ev.id === "ev-time"),
      false,
      "Uncertain date/time must not become ev-time"
    );

    const missing = extractMissingReportFields(accountData);
    assert.equal(
      missing.some((m) => m.id === "missing-timeline"),
      true
    );

    const plainReport = buildPlainTextReport(accountData);
    assert.match(plainReport, /When First Noticed: Not provided/);
    assert.match(plainReport, /Unconfirmed Information:/);

    const intelligence = buildIncidentIntelligenceAssessment(accountData);
    assert.equal(
      intelligence.reconstruction.knownEvents.some((k) => k.id === "ke-time"),
      false
    );
    assert.equal(
      intelligence.remainingUncertainties.unconfirmedAnswers.some(
        (u) => u.field === "approximateIncidentDate"
      ),
      true
    );

    const sections = generateComplaintSections(accountData);
    assert.equal(sections.subject.includes("I don't know"), false);
    assert.equal(
      sections.subject,
      "Subject: Formal Complaint regarding Account Compromise — Request for Inquiry and Record Preservation"
    );
    assert.match(
      sections.incidentSummary,
      /Affected account or service identifier remains to be confirmed concisely/
    );
    assert.doesNotMatch(sections.incidentSummary, /Affected account\/service: I don't know/i);
    assert.doesNotMatch(sections.chronologicalTimeline, /On or around don't remember/i);
    assert.match(sections.chronologicalTimeline, /\[To confirm: Exact date and time/);
    assert.match(
      sections.platformAccountDetails,
      /\[To confirm: Email, Social, or Account Service Name\]/
    );
    assert.doesNotMatch(sections.informationExposed, /Unauthorised access to I don't know/i);

    const missingDraft = detectMissingOrUnconfirmed(accountData, sections);
    const serviceMiss = missingDraft.find((m) => m.id === "miss-service");
    assert.equal(serviceMiss?.status, "unconfirmed");
    const dateMiss = missingDraft.find((m) => m.id === "miss-date");
    assert.equal(dateMiss?.status, "unconfirmed");
  });

  it("prevents uncertain financial amount or harassment platform text from leaking into confirmed statements", () => {
    const finData: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "financial_fraud",
      description: "Money left my bank account via UPI without my consent.",
      paymentMethod: "p2p_app",
      transactionOccurred: "yes",
      approximateAmount: "can't remember",
    };

    const finSections = generateComplaintSections(finData);
    assert.doesNotMatch(finSections.incidentSummary, /can't remember/i);
    assert.match(
      finSections.financialImpact,
      /\[To confirm: Exact INR Amount from Bank Statement\]/
    );
    assert.doesNotMatch(finSections.financialImpact, /can't remember/i);

    const harassmentData: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "online_harassment",
      description: "Someone created a fake profile using my details.",
      harassmentPlatform: "not sure",
      harassmentType: "impersonation",
      isOngoing: "unsure",
    };

    const harSections = generateComplaintSections(harassmentData);
    assert.equal(
      harSections.subject,
      "Subject: Formal Complaint regarding Online Harassment — Request for Inquiry and Record Preservation"
    );
    assert.doesNotMatch(harSections.subject, /not sure/i);
    assert.match(
      harSections.platformAccountDetails,
      /\[To confirm: Platform or Messaging App Name\]/
    );
  });

  it("preserves legacy stored IntakeFormData fields alongside additive optional Step 1 fields", () => {
    const legacyCase: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "identity_misuse",
      description: "Received alerts about an unauthorized loan application using my PAN.",
      misusedInfoType: "ssn",
      misuseLocation: "credit_bureau",
      approximateIncidentDate: "2026-11-20",
    };

    const sanitizedLegacy = sanitizeIncidentDataForApi(legacyCase);
    assert.equal(sanitizedLegacy.misusedInfoType, "ssn");
    assert.equal(sanitizedLegacy.misuseLocation, "credit_bureau");
    assert.equal(sanitizedLegacy.observedIndicators, undefined);
    assert.equal(sanitizedLegacy.skippedQuestionIds, undefined);
    assert.equal(sanitizedLegacy.suspectIdentifiers, undefined);

    const legacyStructured = extractStructuredDetails(legacyCase);
    assert.equal(legacyStructured.length, 2);

    const photoProfileCase: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "identity_misuse",
      description: "Fake Instagram account using my photo is messaging my contacts.",
      misusedInfoType: "photo_profile",
      misuseLocation: "social_media",
      observedIndicators: ["impersonation", "photo_misuse"],
      skippedQuestionIds: ["approximateIncidentDate"],
      suspectIdentifiers: "@fake_handle_demo",
    };

    const questions = getQuestionsForCategory("identity_misuse");
    const infoOpts = questions.find((q) => q.id === "misusedInfoType")?.options ?? [];
    assert.equal(
      infoOpts.some((opt) => opt.value === "ssn"),
      true
    );
    assert.equal(
      infoOpts.some((opt) => opt.value === "photo_profile"),
      true
    );
    assert.equal(
      formatFieldValue("misusedInfoType", "photo_profile"),
      "Photo, Name, or Social Media Profile"
    );
    assert.equal(
      formatFieldValue("misuseLocation", "social_media"),
      "Social media or messaging app"
    );

    const sanitizedPhotoCase = sanitizeIncidentDataForApi(photoProfileCase);
    assert.deepEqual(sanitizedPhotoCase.observedIndicators, [
      "impersonation",
      "photo_misuse",
    ]);
    assert.deepEqual(sanitizedPhotoCase.skippedQuestionIds, [
      "approximateIncidentDate",
    ]);
    assert.equal(sanitizedPhotoCase.suspectIdentifiers, "@fake_handle_demo");
  });

  it("handles all 7 Step 1.1 edge-case inputs: pure uncertainty vs mixed narratives, suspected phrasing, identifiers, and negatives", () => {
    // 1. Mixed uncertainty + platform narrative
    const input1 = "I don't know who created the account, but it is on Instagram.";
    assert.equal(isPureUncertaintyResponse(input1), false);
    assert.equal(isPureUncertaintyResponse("I don't know"), true);
    assert.equal(isPureUncertaintyResponse("not sure"), true);
    assert.equal(isPureUncertaintyResponse("can't remember"), true);
    assert.equal(isConversationalSentence(input1), true);
    assert.equal(getConfirmedIdentifierValue(input1), "");

    // 2. Explicit negative must not be confused with uncertainty or suspicion
    const input2 = "No transaction occurred.";
    assert.equal(isPureUncertaintyResponse(input2), false);
    assert.equal(isExplicitNegativeAnswer(input2), true);
    assert.equal(classifyEpistemicStatus(input2), "confirmed");
    assert.equal(normalizeUncertaintyValue(input2), input2);

    // 3. Suspected event ("I suspect...") preserved in suspicions, never promoted to confirmed facts or subject
    const input3 = "I suspect someone accessed my Gmail.";
    assert.equal(isPureUncertaintyResponse(input3), false);
    assert.equal(isSuspectedStatement(input3), true);
    assert.equal(classifyEpistemicStatus(input3), "suspected");
    assert.equal(getConfirmedFieldValue(input3), "");
    assert.equal(getConfirmedIdentifierValue(input3), "");

    const suspectedGmailCase: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "account_compromise",
      description: input3,
      affectedService: input3,
    };
    assert.deepEqual(extractStructuredDetails(suspectedGmailCase), []);
    assert.deepEqual(extractAffectedAccounts(suspectedGmailCase), []);
    assert.equal(extractSuspectedDetails(suspectedGmailCase).length >= 1, true);
    const gmailSections = generateComplaintSections(suspectedGmailCase);
    assert.equal(
      gmailSections.subject,
      "Subject: Formal Complaint regarding Account Compromise — Request for Inquiry and Record Preservation"
    );
    const confirmedBlock =
      gmailSections.incidentSummary
        .split("Suspicions & Matters Pending Official Verification:")[0]
        .split("Confirmed Incident Facts:")[1] ?? "";
    assert.doesNotMatch(confirmedBlock, /Gmail/i);
    assert.match(gmailSections.incidentSummary, /Suspected \/ unverified detail pending official verification/i);
    const gmailIntel = buildIncidentIntelligenceAssessment(suspectedGmailCase);
    assert.equal(
      gmailIntel.remainingUncertainties.unconfirmedAnswers.some((u) =>
        u.value.includes("I suspect someone accessed my Gmail.")
      ),
      true
    );

    // Additional suspected phrasing ("I think", "possibly", "may have")
    for (const hedged of [
      "I think someone logged in yesterday.",
      "Credentials were possibly leaked on a fake page.",
      "An attacker may have changed my recovery email.",
    ]) {
      assert.equal(isSuspectedStatement(hedged), true, hedged);
      assert.equal(classifyEpistemicStatus(hedged), "suspected", hedged);
      assert.equal(getConfirmedFieldValue(hedged), "", hedged);
    }

    // 4. "Maybe ₹15,000 was debited." — preserved as narrative, treated as suspected/unconfirmed in amount field
    const input4 = "Maybe ₹15,000 was debited.";
    assert.equal(isPureUncertaintyResponse(input4), false);
    assert.equal(isSuspectedStatement(input4), true);
    assert.equal(classifyEpistemicStatus(input4), "suspected");
    assert.equal(getConfirmedFieldValue(input4), "");

    const maybeDebitCase: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "financial_fraud",
      description: input4,
      paymentMethod: "p2p_app",
      transactionOccurred: "yes",
      approximateAmount: input4,
    };
    const maybeDebitSections = generateComplaintSections(maybeDebitCase);
    assert.match(maybeDebitSections.incidentSummary, /Maybe ₹15,000 was debited\./);
    assert.doesNotMatch(
      maybeDebitSections.incidentSummary,
      /Confirmed Incident Facts:[\s\S]*approximate amount: Maybe/i
    );
    assert.match(
      maybeDebitSections.incidentSummary,
      /Suspected \/ unverified detail pending official verification/i
    );
    assert.doesNotMatch(maybeDebitSections.financialImpact, /Maybe ₹15,000/);

    // 5. Mixed narrative with unknown amount + UPI clause preserved for opening intake
    const input5 = "I don't remember the exact amount, but it was through UPI.";
    assert.equal(isPureUncertaintyResponse(input5), false);
    assert.equal(isUnconfirmedOptionValue(input5), true);
    assert.equal(getConfirmedFieldValue(input5), "");

    // 6. Strong assertion in platform field must not pollute complaint subject as full sentence
    const input6 = "I am sure my Instagram account was impersonated.";
    assert.equal(isPureUncertaintyResponse(input6), false);
    assert.equal(isConversationalSentence(input6), true);
    assert.equal(getConfirmedIdentifierValue(input6), "");
    const conversationalHarassment: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "online_harassment",
      description: input6,
      harassmentPlatform: input6,
      harassmentType: "impersonation",
    };
    const harSections = generateComplaintSections(conversationalHarassment);
    assert.equal(
      harSections.subject,
      "Subject: Formal Complaint regarding Online Harassment — Request for Inquiry and Record Preservation"
    );
    assert.doesNotMatch(harSections.subject, /I am sure/);
    assert.match(
      harSections.platformAccountDetails,
      /\[To confirm: Platform or Messaging App Name\]/
    );

    // 7. Explicit negative clarification ("No, I can still access my account.") preserved cleanly
    const input7 = "No, I can still access my account.";
    assert.equal(isPureUncertaintyResponse(input7), false);
    assert.equal(isExplicitNegativeAnswer(input7), true);
    assert.equal(classifyEpistemicStatus(input7), "confirmed");
    assert.equal(normalizeUncertaintyValue(input7), input7);
  });
});
