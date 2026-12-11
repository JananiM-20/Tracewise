import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { PDFDocument } from "pdf-lib";

import {
  assessDraftReadiness,
  createInitialDraftRecord,
  detectMissingOrUnconfirmed,
  formatComplaintPlainText,
  generateComplaintSections,
  getChangedSourceSections,
  getComplaintSectionsMeta,
  reconcileDraftRecord,
} from "@/lib/complaintDraftEngine";
import { buildComplaintPdfBytes, type PdfFontBundle } from "@/lib/pdfExport";
import { makeProtectionKey, type CyberXCase } from "@/lib/caseSessionStore";
import { INITIAL_INTAKE_FORM } from "@/types/intake";

const BACKEND_SECTION_KEYS = [
  "recipientAuthority",
  "complainantDetails",
  "subject",
  "incidentSummary",
  "chronologicalTimeline",
  "platformAccountDetails",
  "financialImpact",
  "informationExposed",
  "evidenceAvailable",
  "legalProvisions",
  "requestedAssistance",
  "formalClosing",
].sort();

const fontsDir = path.resolve(process.cwd(), "public", "fonts");

async function loadRealFonts(): Promise<PdfFontBundle> {
  return {
    latinBytes: new Uint8Array(
      readFileSync(path.join(fontsDir, "NotoSans-Regular.ttf"))
    ),
    devanagariBytes: new Uint8Array(
      readFileSync(path.join(fontsDir, "NotoSansDevanagari-Regular.ttf"))
    ),
    tamilBytes: new Uint8Array(
      readFileSync(path.join(fontsDir, "NotoSansTamil-Regular.ttf"))
    ),
  };
}

describe("Incident-specific complaint preparation, integrity & PDF output", () => {
  it("builds formal Financial Fraud complaint with Actions Taken, verified evidence, and multi-page PDF", async () => {
    const caseId = "case-fin-1";
    const caseItem: CyberXCase = {
      id: caseId,
      title: "Bank Impersonation UPI Call",
      status: "Under Review",
      createdAt: "2026-12-09T10:00:00Z",
      updatedAt: "2026-12-09T10:00:00Z",
      reportGenerated: true,
      data: {
        ...INITIAL_INTAKE_FORM,
        category: "financial_fraud",
        description:
          "I received a call claiming to be my bank's customer support requesting urgent UPI approval for INR 18,500.",
        paymentMethod: "upi",
        transactionOccurred: "yes",
        approximateAmount: "₹18,500",
        approximateIncidentDate: "2026-12-08",
        approximateIncidentTime: "15:10",
        evidenceFiles: [
          {
            id: "ev-1",
            name: "bank-debit-sms.png",
            size: 2048,
            type: "image/png",
            storageStatus: "uploaded",
            sha256Checksum: "abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890",
            downloadUrl: `/api/v1/cases/${caseId}/evidence/ev-1/download`,
          },
        ],
      },
    };

    const draft = createInitialDraftRecord(caseItem, {
      caseId,
      protectionProgress: {
        [makeProtectionKey(caseId, "fin-freeze-bank")]: true,
      },
      savedSupport: [
        {
          id: "sup-1",
          caseId,
          optionId: "cyber-1930",
          title: "National Cyber Crime Helpline 1930",
          category: "financial_grievance",
          providerKind: "official_government",
          status: "Contacted",
          notes: "Ticket logged with helpline operator",
          createdAt: "2026-12-09T10:05:00Z",
          updatedAt: "2026-12-09T10:05:00Z",
        },
      ],
      followUps: [
        {
          id: "fu-1",
          caseId,
          title: "Email bank grievance officer",
          sourceModule: "My Cases & Reports",
          originNote: "Manual action",
          status: "In Progress",
          createdAt: "2026-12-09T10:06:00Z",
          updatedAt: "2026-12-09T10:06:00Z",
        },
      ],
    });

    assert.deepEqual(Object.keys(draft.sections).sort(), BACKEND_SECTION_KEYS);
    assert.match(draft.sections.subject, /via UPI/);
    assert.match(draft.sections.incidentSummary, /Confirmed Incident Facts:/);
    assert.match(
      draft.sections.incidentSummary,
      /Suspicions & Matters Pending Official Verification:/
    );
    assert.match(
      draft.sections.incidentSummary,
      /I received a call claiming to be my bank's customer support/
    );
    assert.match(draft.sections.chronologicalTimeline, /Actions Already Taken:/);
    assert.match(
      draft.sections.chronologicalTimeline,
      /National Cyber Crime Helpline 1930/
    );
    assert.match(
      draft.sections.chronologicalTimeline,
      /Email bank grievance officer/
    );
    assert.match(draft.sections.financialImpact, /₹18,500/);
    assert.match(
      draft.sections.evidenceAvailable,
      /Annexure-A: bank-debit-sms\.png.*abcdef123456/
    );
    // Must never leak internal storage paths or raw download URLs into complaint text
    assert.doesNotMatch(draft.sections.evidenceAvailable, /\/api\/v1\//);
    assert.match(draft.sections.formalClosing, /Declaration:/);

    const pdfBytes = await buildComplaintPdfBytes(draft, caseItem, loadRealFonts);
    const pdfDoc = await PDFDocument.load(pdfBytes);
    assert.ok(pdfDoc.getPageCount() >= 2);
  });

  it("adapts Phishing without loss, Account Compromise, Online Harassment, and Identity Misuse cleanly", () => {
    // 1. Phishing without submission (no financial section, no IT 66C, no 1930 helpline)
    const phishingData = {
      ...INITIAL_INTAKE_FORM,
      category: "phishing" as const,
      description:
        "Received a deceptive KYC SMS claiming my account would be suspended unless I clicked an external link.",
      linkOpened: "yes",
      infoShared: "none",
    };
    const phishSections = generateComplaintSections(phishingData);
    assert.equal(phishSections.financialImpact, "");
    assert.doesNotMatch(phishSections.legalProvisions, /66C/);
    assert.match(phishSections.requestedAssistance, /domain registration\/hosting logs/i);
    const phishText = formatComplaintPlainText(
      createInitialDraftRecord({
        id: "c-phish",
        title: "Phishing SMS",
        status: "Active",
        createdAt: "2026-12-09T10:00:00Z",
        updatedAt: "2026-12-09T10:00:00Z",
        reportGenerated: true,
        data: phishingData,
      }),
      {
        id: "c-phish",
        title: "Phishing SMS",
        status: "Active",
        createdAt: "2026-12-09T10:00:00Z",
        updatedAt: "2026-12-09T10:00:00Z",
        reportGenerated: true,
        data: phishingData,
      }
    );
    assert.doesNotMatch(phishText, /1930/);

    // 2. Account Compromise
    const acctData = {
      ...INITIAL_INTAKE_FORM,
      category: "account_compromise" as const,
      description: "Someone took over my primary Gmail account overnight.",
      affectedService: "Gmail",
      canAccessAccount: "completely_locked",
      unusualActivityObserved: "mfa_added",
    };
    const acctSections = generateComplaintSections(acctData);
    assert.match(acctSections.subject, /involving Gmail/);
    assert.match(acctSections.requestedAssistance, /recovery\/MFA change logs/i);
    assert.equal(acctSections.financialImpact, "");

    // 3. Online Harassment (Impersonation vs Doxxing)
    const impData = {
      ...INITIAL_INTAKE_FORM,
      category: "online_harassment" as const,
      description: "Someone created a fake Instagram profile using my photos.",
      harassmentPlatform: "Instagram",
      harassmentType: "impersonation",
      isOngoing: "yes_active",
    };
    const impSections = generateComplaintSections(impData);
    assert.match(impSections.subject, /on Instagram/);
    assert.match(impSections.requestedAssistance, /impersonating profile\/handle/i);
    assert.equal(impSections.financialImpact, "");

    const doxSections = generateComplaintSections({
      ...impData,
      harassmentType: "doxxing",
    });
    assert.match(doxSections.requestedAssistance, /exposed personal data/i);

    // 4. Identity Misuse
    const idSections = generateComplaintSections({
      ...INITIAL_INTAKE_FORM,
      category: "identity_misuse",
      description: "Found an unknown loan inquiry on my CIBIL report.",
      misusedInfoType: "ssn",
      misuseLocation: "credit_bureau",
    });
    assert.match(idSections.informationExposed, /National ID/);
    assert.match(idSections.requestedAssistance, /credit enquiries/i);
  });

  it("enforces factual integrity on sparse/unknown details without inventing statutes or blocking export", () => {
    const sparseCase: CyberXCase = {
      id: "case-sparse",
      title: "Untitled Incident",
      status: "Active",
      createdAt: "2026-12-09T10:00:00Z",
      updatedAt: "2026-12-09T10:00:00Z",
      reportGenerated: true,
      data: {
        ...INITIAL_INTAKE_FORM,
        category: "financial_fraud",
        description: "",
        transactionOccurred: "unsure",
        paymentMethod: "unsure",
      },
    };

    const draft = createInitialDraftRecord(sparseCase);
    // Sparse / blank description must NOT invent statutory sections
    assert.match(
      draft.sections.legalProvisions,
      /No specific statutory provision is proposed at this stage/
    );
    assert.doesNotMatch(draft.sections.legalProvisions, /Section 318|Section 66D/);

    const missing = detectMissingOrUnconfirmed(sparseCase.data, draft.sections, draft);
    assert.ok(missing.some((m) => m.importance === "important" && m.id === "miss-description"));
    assert.ok(missing.some((m) => m.importance === "optional" && m.id === "miss-complainant"));

    // Completeness check reports missing important/optional counts honestly;
    // when narrative & subject exist, optional/unknown details NEVER block export.
    const exportableCase: CyberXCase = {
      ...sparseCase,
      data: {
        ...sparseCase.data,
        description: "Suspicious caller asked for card details, exact debit status unknown.",
      },
    };
    const exportableDraft = createInitialDraftRecord(exportableCase);
    const readiness = assessDraftReadiness(exportableDraft, exportableCase.data);
    assert.ok(readiness.importantMissingCount > 0);
    assert.ok(readiness.optionalMissingCount > 0);
    assert.equal(readiness.isReadyForExport, true);
  });

  it("preserves user edits and confirmed fields when case source data updates", () => {
    const initialCase: CyberXCase = {
      id: "case-edit-1",
      title: "Phishing Link",
      status: "Under Review",
      createdAt: "2026-12-09T10:00:00Z",
      updatedAt: "2026-12-09T10:00:00Z",
      reportGenerated: true,
      data: {
        ...INITIAL_INTAKE_FORM,
        category: "phishing",
        description: "Clicked suspicious bank KYC link via SMS.",
        linkOpened: "yes",
      },
    };

    const initialDraft = createInitialDraftRecord(initialCase);
    const editedDraft = {
      ...initialDraft,
      sections: {
        ...initialDraft.sections,
        subject: "USER EDITED SUBJECT — KEEP INTACT",
        complainantDetails: "Name: Meera Nair\nMobile Number: +91-9811111111",
      },
      editedFields: ["subject" as const],
      confirmedFields: ["complainantDetails" as const],
    };

    const updatedCase: CyberXCase = {
      ...initialCase,
      data: {
        ...initialCase.data,
        description: "Clicked suspicious bank KYC link via SMS and noted domain URL.",
        infoShared: "credentials",
      },
    };

    const reconciled = reconcileDraftRecord(updatedCase, editedDraft);
    assert.equal(reconciled.sections.subject, "USER EDITED SUBJECT — KEEP INTACT");
    assert.equal(
      reconciled.sections.complainantDetails,
      "Name: Meera Nair\nMobile Number: +91-9811111111"
    );
    // Unedited sections update automatically to incorporate new intake details
    assert.match(reconciled.sections.informationExposed, /Login details or verification code/);
    assert.equal(
      getComplaintSectionsMeta(updatedCase.data, reconciled).some(
        (m) => m.key === "informationExposed"
      ),
      true
    );
    assert.ok(Array.isArray(getChangedSourceSections(updatedCase, reconciled)));
  });
});
