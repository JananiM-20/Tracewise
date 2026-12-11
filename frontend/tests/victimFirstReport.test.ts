import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, it } from "node:test";
import { PDFDocument } from "pdf-lib";

import {
  countCompletedProtectionActions,
  createFollowUp,
  deriveCaseTitle,
  loadCases,
  loadFollowUps,
  loadProtectionProgress,
  makeProtectionKey,
  saveCases,
  setBackendSessionUser,
  setProtectionStepCompleted,
  updateFollowUpStatus,
  updateStoredCase,
  upsertCaseFromIntake,
} from "@/lib/caseSessionStore";
import {
  deriveConciseCaseTitle,
  extractStructuredDetails,
  formatIndianCurrencyDisplay,
} from "@/lib/discoveryEngine";
import {
  buildIncidentIntelligenceAssessment,
  formatIntelligenceAssessmentText,
} from "@/lib/incidentIntelligenceEngine";
import { buildIntelligenceReportPdfBytes, type PdfFontBundle } from "@/lib/pdfExport";
import { buildProtectionPlan } from "@/lib/protectionEngine";
import {
  backendCaseToCyberXCase,
  buildAssessmentUpsertPayload,
  buildUpdateCasePayload,
  deriveSafeCaseTitle,
} from "@/services/caseService";
import { INITIAL_INTAKE_FORM, type IntakeFormData } from "@/types/intake";

function installMockStorage(): void {
  const store = new Map<string, string>();
  const mockWindow = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
      key: (idx: number) => Array.from(store.keys())[idx] ?? null,
      get length() {
        return store.size;
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
  Object.defineProperty(globalThis, "window", {
    value: mockWindow,
    writable: true,
    configurable: true,
  });
}

function loadRealFonts(): Promise<PdfFontBundle> {
  const fontsDir = path.join(process.cwd(), "public", "fonts");
  return Promise.resolve({
    latinBytes: new Uint8Array(fs.readFileSync(path.join(fontsDir, "NotoSans-Regular.ttf"))),
    devanagariBytes: new Uint8Array(
      fs.readFileSync(path.join(fontsDir, "NotoSansDevanagari-Regular.ttf"))
    ),
    tamilBytes: new Uint8Array(
      fs.readFileSync(path.join(fontsDir, "NotoSansTamil-Regular.ttf"))
    ),
  });
}

describe("Victim-first My Cases & Reports Assessment Redesign", () => {
  beforeEach(() => {
    installMockStorage();
    setBackendSessionUser(null);
  });

  it("derives unified 2–3 word case titles from category/context and preserves them on narrative edits", () => {
    const gpayData: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "financial_fraud",
      paymentMethod: "p2p_app",
      transactionOccurred: "yes",
      approximateAmount: "4000",
      description:
        "I sent ₹4,000 via Google Pay to a caller pretending to be my bank support team.",
    };
    assert.equal(deriveConciseCaseTitle(gpayData), "UPI Payment Fraud");
    assert.equal(deriveCaseTitle(gpayData), "UPI Payment Fraud");
    assert.equal(deriveSafeCaseTitle(gpayData), "UPI Payment Fraud");

    const igImpersonation: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "online_harassment",
      harassmentPlatform: "Instagram",
      harassmentType: "impersonation",
      isOngoing: "yes_active",
      description: "Someone created a fake Instagram profile with my photos.",
    };
    assert.equal(deriveConciseCaseTitle(igImpersonation), "Instagram Impersonation");

    const gmailTakeover: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "account_compromise",
      affectedService: "Gmail",
      canAccessAccount: "completely_locked",
      description: "My recovery phone number was changed.",
    };
    assert.equal(deriveConciseCaseTitle(gmailTakeover), "Gmail Account Takeover");

    const genericPhish: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "phishing",
      description: "Received a suspicious SMS link.",
    };
    assert.equal(deriveConciseCaseTitle(genericPhish), "Phishing Attempt");

    const fallback: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "",
      description: "Not sure what happened yet.",
    };
    assert.equal(deriveConciseCaseTitle(fallback), "Cyber Incident");

    // Verify 2-3 word length constraint across all cases
    for (const sample of [gpayData, igImpersonation, gmailTakeover, genericPhish, fallback]) {
      const words = deriveConciseCaseTitle(sample).split(/\s+/);
      assert.ok(words.length >= 2 && words.length <= 3);
    }

    // Saving & editing narrative must never overwrite case title
    const created = upsertCaseFromIntake(gpayData, null, true);
    assert.equal(created.title, "UPI Payment Fraud");

    updateStoredCase(created.id, {
      data: {
        ...created.data,
        description: "Updated narrative mentioning more details about the fake bank call.",
      },
    });
    const afterEdit = loadCases().find((c) => c.id === created.id);
    assert.equal(afterEdit?.title, "UPI Payment Fraud");

    // Even a manually preserved title stays intact across narrative edits
    saveCases([{ ...created, title: "Custom GPay Case" }]);
    updateStoredCase(created.id, {
      data: {
        ...created.data,
        description: "Another narrative revision.",
      },
    });
    assert.equal(loadCases()[0]?.title, "Custom GPay Case");
  });

  it("formats INR amounts consistently as ₹4,000 across details, assessment, plan, and export", () => {
    for (const raw of ["4000", "₹4000", "Rs 4000", "INR 4,000", "Rs. 4000"]) {
      assert.equal(formatIndianCurrencyDisplay(raw), "₹4,000");
    }

    const gpayData: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "financial_fraud",
      paymentMethod: "p2p_app",
      transactionOccurred: "yes",
      approximateAmount: "4000",
      approximateIncidentDate: "Yesterday",
      description: "Caller claiming to be bank support made me authorize ₹4,000 on Google Pay.",
    };

    const details = extractStructuredDetails(gpayData);
    assert.equal(
      details.find((d) => d.field === "approximateAmount")?.value,
      "₹4,000"
    );

    const assessment = buildIncidentIntelligenceAssessment(gpayData, {
      storageMode: "account",
    });
    assert.match(assessment.executiveSummary, /₹4,000/);
    assert.equal(assessment.scoring.riskSeverity, "High");
    // No evidence file uploaded must NOT degrade classification confidence
    assert.equal(assessment.scoring.assessmentConfidence, "High");
    assert.equal(assessment.scoring.verificationStatus.label, "Self-reported only");
    assert.equal(assessment.scoring.evidenceStatus.attachedCount, 0);

    const text = formatIntelligenceAssessmentText(gpayData, {
      storageMode: "account",
      caseTitle: "UPI Payment Fraud",
    });
    assert.match(text, /Case Title: UPI Payment Fraud/);
    assert.match(text, /1\. IMMEDIATE ACTIONS/);
    assert.match(text, /2\. WHAT HAPPENED/);
    assert.match(text, /3\. IMPORTANT INCIDENT DETAILS/);
    assert.match(text, /4\. RISK & ASSESSMENT/);
    assert.match(text, /5\. PROTECTION PROGRESS/);
    assert.match(text, /6\. EVIDENCE & SUPPORTING INFORMATION/);
    assert.match(text, /7\. OFFICIAL REPORTING & LEGAL INFORMATION/);
    assert.match(text, /8\. DETAILED TECHNICAL ANALYSIS/);
    assert.ok(text.indexOf("1. IMMEDIATE ACTIONS") < text.indexOf("2. WHAT HAPPENED"));
    assert.ok(text.indexOf("7. OFFICIAL REPORTING") < text.indexOf("8. DETAILED TECHNICAL ANALYSIS"));
    assert.match(text, /₹4,000/);
    assert.match(text, /1930/);
    // Signed-in mode must not claim browser-localStorage-only storage
    assert.doesNotMatch(text, /stay in your browser localStorage/i);
    assert.doesNotMatch(text, /No backend/i);
  });

  it("keeps financial instructions out of Instagram impersonation & account compromise and respects optional/skipped completeness", () => {
    const igData: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "online_harassment",
      harassmentPlatform: "Instagram",
      harassmentType: "impersonation",
      isOngoing: "yes_active",
      description: "A fake Instagram account is using my profile picture and DMing friends.",
    };
    const igPlan = buildProtectionPlan(igData, { storageMode: "account" });
    assert.equal(
      igPlan.officialResources.some((r) => r.authority === "1930"),
      false
    );
    const igText = formatIntelligenceAssessmentText(igData, { storageMode: "account" });
    assert.doesNotMatch(igText, /Call Helpline 1930/i);

    const atoIncomplete: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "account_compromise",
      affectedService: "Gmail",
      skippedQuestionIds: ["canAccessAccount", "unusualActivityObserved"],
      description: "I think my Gmail was accessed from a new device.",
    };
    const atoAssessment = buildIncidentIntelligenceAssessment(atoIncomplete);
    // Skipped fields must not inflate core missing count
    assert.equal(atoAssessment.scoring.missingSignalsCount, 0);
    assert.equal(atoAssessment.scoring.verificationStatus.label, "Self-reported only");

    // Backend-synced evidence status updates without claiming independent verification
    const withBackendEvidence = buildIncidentIntelligenceAssessment(atoIncomplete, {
      storageMode: "account",
      evidenceFilesOverride: [
        {
          id: "ev-1",
          name: "security-alert.png",
          size: 45200,
          type: "image/png",
          storageStatus: "uploaded",
        },
      ],
    });
    assert.equal(withBackendEvidence.scoring.evidenceStatus.attachedCount, 1);
    assert.equal(withBackendEvidence.scoring.evidenceStatus.label, "1 file attached");
    assert.match(withBackendEvidence.scoring.evidenceStatus.note, /not independently verified/i);
  });

  it("synchronizes protection completion identically across protectionProgress and linked Follow-ups", () => {
    const gpayData: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "financial_fraud",
      paymentMethod: "p2p_app",
      transactionOccurred: "yes",
      description: "GPay fraud transfer.",
    };
    const caseId = "case-sync-test";
    const planIds = buildProtectionPlan(gpayData).recommendations.map((r) => r.id);
    assert.ok(planIds.length >= 2);

    // Step 1 marked complete via protectionProgress
    setProtectionStepCompleted(caseId, planIds[0], true);
    assert.equal(
      countCompletedProtectionActions(
        caseId,
        planIds,
        loadProtectionProgress(),
        loadFollowUps()
      ),
      1
    );

    // Step 2 added to Follow-ups and marked Completed via Follow-up status
    const fu = createFollowUp({
      caseId,
      sourceKey: makeProtectionKey(caseId, planIds[1]),
      title: "Call 1930",
      sourceModule: "Protection & Recovery",
      originNote: "Immediate",
      status: "Pending",
    });
    updateFollowUpStatus(fu.id, "Completed");

    assert.equal(
      countCompletedProtectionActions(
        caseId,
        planIds,
        loadProtectionProgress(),
        loadFollowUps()
      ),
      2
    );

    // Un-completing Follow-up reduces completion consistently
    updateFollowUpStatus(fu.id, "Pending");
    assert.equal(
      countCompletedProtectionActions(
        caseId,
        planIds,
        loadProtectionProgress(),
        loadFollowUps()
      ),
      1
    );
  });

  it("exports a multi-page Unicode PDF matching the updated 8-section structure", async () => {
    const gpayData: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "financial_fraud",
      paymentMethod: "p2p_app",
      transactionOccurred: "yes",
      approximateAmount: "4000",
      description: "Authorized ₹4,000 on Google Pay after fake bank customer care call.",
    };

    const bytes = await buildIntelligenceReportPdfBytes(
      gpayData,
      {
        caseTitle: "UPI Payment Fraud",
        storageMode: "account",
        protectionCompletedCount: 1,
        protectionTotalCount: 4,
      },
      loadRealFonts
    );
    const doc = await PDFDocument.load(bytes);
    assert.ok(doc.getPageCount() >= 2);
  });

  it("handles the Instagram fake-profile impersonation scenario accurately without fabricated claims or overstated severity", async () => {
    const scenario: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "online_harassment",
      harassmentPlatform: "Instagram",
      harassmentType: "impersonation",
      isOngoing: "ceased",
      suspectIdentifiers: "",
      approximateIncidentDate: "",
      evidenceFiles: [],
      description:
        "A fake Instagram account is impersonating me. Check whether it suggests online harassment.",
    };

    // 1. Concise title + Facebook/Online Harassment examples
    assert.equal(deriveConciseCaseTitle(scenario), "Instagram Impersonation");
    assert.equal(deriveCaseTitle(scenario), "Instagram Impersonation");
    assert.equal(deriveSafeCaseTitle(scenario), "Instagram Impersonation");
    assert.equal(
      deriveConciseCaseTitle({
        ...scenario,
        harassmentPlatform: "Facebook",
      }),
      "Facebook Impersonation"
    );
    assert.equal(
      deriveConciseCaseTitle({
        ...INITIAL_INTAKE_FORM,
        category: "online_harassment",
      }),
      "Online Harassment"
    );

    // 2. Category vs Specific Pattern separation & classification confidence independent of 0 evidence
    const intel = buildIncidentIntelligenceAssessment(scenario, {
      storageMode: "account",
    });
    assert.equal(intel.categoryTitle, "Online Harassment");
    assert.equal(intel.classification.primaryLabel, "Online Harassment");
    assert.equal(intel.classification.specificPattern, "Instagram Impersonation");
    assert.equal(intel.scoring.assessmentConfidence, "High");
    assert.equal(intel.scoring.verificationStatus.label, "Self-reported only");

    // 3. 'Stopped for now' does NOT imply removal or resolution
    const details = extractStructuredDetails(scenario);
    const ongoingDetail = details.find((d) => d.field === "isOngoing");
    assert.match(ongoingDetail?.value ?? "", /Stopped for now.*account removal unconfirmed/i);
    assert.doesNotMatch(intel.executiveSummary, /resolved|account (?:was )?removed/i);

    // 4. Information completeness must NOT be 'Substantial' when profile URL, date, follower outreach, etc. are missing
    assert.notEqual(intel.scoring.informationCompleteness.level, "Substantial");
    assert.equal(intel.scoring.informationCompleteness.level, "Partial");
    const missingLabels = intel.remainingUncertainties.missingFacts.map((m) => m.label).join(" | ");
    assert.match(missingLabels, /profile URL or username/i);
    assert.match(missingLabels, /first noticed/i);
    assert.match(missingLabels, /contacted followers/i);
    assert.match(missingLabels, /requested money/i);

    // 5. Evidence-aware consequences & technical impact (no unsubstantiated Elevated claims!)
    const elevatedConsequences = intel.consequences.filter((c) => c.level === "Elevated");
    assert.equal(
      elevatedConsequences.length,
      0,
      "Pure unverified impersonation without threats/takeover/money loss must not fabricate Elevated consequences"
    );
    const finDim = intel.consequences.find((c) => c.key === "financial");
    const privDim = intel.consequences.find((c) => c.key === "privacy");
    const persDim = intel.consequences.find((c) => c.key === "personal");
    const opDim = intel.consequences.find((c) => c.key === "operational");
    assert.equal(finDim?.level, "Not Currently Indicated");
    assert.equal(privDim?.level, "Possible / Unconfirmed");
    assert.equal(persDim?.level, "Not Currently Indicated");
    assert.equal(opDim?.level, "Not Currently Indicated");
    assert.match(intel.technicalImpact.summary, /does not indicate unauthorised login, credential compromise/i);

    // 4-part epistemic traceability
    const unknownsText = intel.evidenceTraceability.unknownsRequiringClarification.join("\n");
    assert.match(unknownsText, /login credentials were compromised/i);
    assert.match(unknownsText, /private information/i);
    assert.match(unknownsText, /contacted followers/i);
    assert.match(unknownsText, /requested money/i);

    // 6. Impersonation immediate actions prioritize URL/screenshots, Instagram reporting, warn contacts, privacy precaution, NO 1930
    const titles = intel.protectionPlan.recommendations.map((r) => r.title);
    assert.ok(titles[0]?.includes("Preserve the profile URL"));
    assert.ok(titles[1]?.includes("Instagram's official impersonation reporting"));
    assert.ok(titles.some((t) => t.includes("Warn friends or followers")));
    assert.ok(titles.some((t) => t.includes("privacy settings")));
    assert.equal(
      intel.protectionPlan.officialResources.some((r) => r.authority === "1930"),
      false
    );

    // 7. Legal context omits blanket 24-hour promises and clarifies discovering a fake profile != offence
    const itRules = intel.legalContext.references.find((r) => r.id === "it-rules-2021");
    assert.ok(itRules);
    assert.doesNotMatch(itRules.summary, /24 hours|expedited action/i);
    assert.match(intel.legalContext.disclaimer, /does not by itself establish a criminal offence/i);

    // 8. Export & PDF consistency + authenticated payload mapping preservation
    const exportedText = formatIntelligenceAssessmentText(scenario, {
      storageMode: "account",
      caseTitle: "Instagram Impersonation",
    });
    assert.match(exportedText, /Case Title: Instagram Impersonation/);
    assert.match(exportedText, /Category: Online Harassment/);
    assert.match(exportedText, /Incident Pattern: Instagram Impersonation/);
    assert.doesNotMatch(exportedText, /Call Helpline 1930|1930 immediately/i);

    const pdfBytes = await buildIntelligenceReportPdfBytes(
      scenario,
      { caseTitle: "Instagram Impersonation", storageMode: "account" },
      loadRealFonts
    );
    const pdfDoc = await PDFDocument.load(pdfBytes);
    assert.ok(pdfDoc.getPageCount() >= 2);

    // Authenticated persistence mapping & title preservation on narrative-only PATCH
    const updatePatch = buildUpdateCasePayload({
      data: {
        ...scenario,
        description: "Updated narrative after noting friend mention.",
      },
      title: "Custom Profile Title",
    });
    assert.equal(updatePatch.title, "Custom Profile Title");

    const assessmentPayload = buildAssessmentUpsertPayload(scenario, undefined, {
      storageMode: "account",
      caseTitle: "Instagram Impersonation",
    });
    assert.equal(assessmentPayload.assessment_confidence, "High");

    const roundTripped = backendCaseToCyberXCase({
      id: "case-ig-auth",
      user_id: "user-1",
      legacy_client_id: null,
      title: "Instagram Impersonation",
      status: "Under Review",
      category: "online_harassment",
      incident_data: {
        ...scenario,
        evidenceFiles: [
          { id: "ev-auth-1", name: "profile.png", size: 12000, type: "image/png" },
        ],
      } as unknown as Record<string, unknown>,
      report_generated: true,
      created_at: "2026-12-10T10:00:00Z",
      updated_at: "2026-12-10T10:00:00Z",
    });
    assert.equal(roundTripped.title, "Instagram Impersonation");
    assert.equal(roundTripped.data.evidenceFiles.length, 1);
  });
});
