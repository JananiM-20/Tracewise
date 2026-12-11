import { AttachedEvidenceFile, IntakeFormData, IncidentCategory } from "@/types/intake";
import {
  deriveConciseCaseTitle,
  extractAffectedAccounts,
  extractMissingReportFields,
  extractStructuredDetails,
  extractSuspectedDetails,
  extractUnconfirmedDetails,
  formatFieldValue,
  formatIndianCurrencyDisplay,
  getCategoryMeta,
  getConfirmedFieldValue,
  getConfirmedIdentifierValue,
  isFinancialContextForData,
  isImpersonationContext,
  isUnconfirmedOptionValue,
  type MissingReportField,
} from "@/lib/discoveryEngine";
import { buildProtectionPlan, ProtectionPlan } from "@/lib/protectionEngine";

export type RiskSeverityLevel = "Low" | "Moderate" | "High" | "Critical";
export type AssessmentConfidenceLevel = "Low" | "Moderate" | "High";
export type CompletenessLevel = "Substantial" | "Partial" | "Limited";
export type RecoveryOutlookTier =
  | "Time-Critical Containment Window"
  | "Actionable Institutional & Platform Path"
  | "Preservation & Formal Reporting Focus"
  | "Constrained — Depends on External Trail";

export type ConsequenceLevel =
  | "Elevated"
  | "Possible / Unconfirmed"
  | "Not Currently Indicated";

export interface RiskFactor {
  id: string;
  label: string;
  impact: "High" | "Elevated" | "Moderate" | "Low";
  reason: string;
}

export interface ExplainableScoringAssessment {
  riskSeverity: RiskSeverityLevel;
  riskSummary: string;
  riskFactors: RiskFactor[];
  assessmentConfidence: AssessmentConfidenceLevel;
  confidenceSummary: string;
  informationCompleteness: {
    level: CompletenessLevel;
    summary: string;
    answeredCoreCount: number;
    totalCoreCount: number;
    optionalPendingCount: number;
  };
  verificationStatus: {
    label: string;
    note: string;
  };
  evidenceStatus: {
    attachedCount: number;
    label: string;
    note: string;
  };
  confirmedSignalsCount: number;
  unconfirmedSignalsCount: number;
  missingSignalsCount: number;
  recoveryOutlook: RecoveryOutlookTier;
  recoveryOutlookReasoning: string;
  favorableFactors: string[];
  practicalBarriers: string[];
  protectiveProgress: {
    completedCount: number;
    totalCount: number;
    label: string;
    note: string;
  };
  methodologyAndLimitations: string;
}

export interface ReconstructionKnownEvent {
  id: string;
  stage: string;
  statement: string;
  sourceLabel: string;
}

export interface ReconstructionHypothesis {
  id: string;
  title: string;
  rationale: string;
  verificationNeeded: string;
}

export interface ConsequenceDimension {
  key: "financial" | "privacy" | "identity" | "personal" | "operational";
  title: string;
  level: ConsequenceLevel;
  assessment: string;
}

export interface AuthoritativeLegalReference {
  id: string;
  instrument: string;
  provision: string;
  summary: string;
  applicabilityCondition: string;
  officialSourceName: string;
  officialSourceUrl: string;
  effectiveOrDated: string;
}

export interface EvidenceAssessmentSummary {
  preservedItems: string[];
  recommendedAdditions: string[];
  preservationGuidance: string[];
}

export interface IntelligenceReviewState {
  caseId: string;
  executiveSummaryNote?: string;
  complainantContextNote?: string;
  reviewedByUser: boolean;
  lastUpdatedAt: string;
}

export interface IncidentIntelligenceAssessmentOptions {
  protectionCompletedCount?: number;
  protectionTotalCount?: number;
  storageMode?: "account" | "local";
  evidenceFilesOverride?: AttachedEvidenceFile[];
  caseTitle?: string;
}

export interface EvidenceTraceabilityBreakdown {
  confirmedFacts: string[];
  possibleImplications: string[];
  unknownsRequiringClarification: string[];
  externalChecksRequired: string[];
}

export interface IncidentIntelligenceAssessment {
  caseTitle: string;
  generatedAt: string;
  categoryTitle: string;
  executiveSummary: string;
  classification: {
    category: IncidentCategory | "";
    primaryLabel: string;
    specificPattern: string;
    patternSummary: string;
    reasoning: string;
    uncertaintyNote: string;
  };
  evidenceTraceability: EvidenceTraceabilityBreakdown;
  reconstruction: {
    knownEvents: ReconstructionKnownEvent[];
    hypotheses: ReconstructionHypothesis[];
  };
  technicalImpact: {
    summary: string;
    vectors: string[];
    forensicBoundary: string;
  };
  consequences: ConsequenceDimension[];
  scoring: ExplainableScoringAssessment;
  protectionPlan: ProtectionPlan;
  evidenceAssessment: EvidenceAssessmentSummary;
  legalContext: {
    references: AuthoritativeLegalReference[];
    disclaimer: string;
  };
  remainingUncertainties: {
    unconfirmedAnswers: { field: string; label: string; value: string }[];
    missingFacts: MissingReportField[];
    requiringExternalReview: string[];
  };
  limitationsAndPrivacy: string[];
}

export const AUTHORITATIVE_LEGAL_REFERENCES: AuthoritativeLegalReference[] = [
  {
    id: "bns-318",
    instrument: "Bharatiya Nyaya Sanhita, 2023 (Act No. 45 of 2023)",
    provision: "Section 318 (Cheating)",
    summary:
      "Addresses deception or fraudulent inducement causing delivery of property or consent to retain property.",
    applicabilityCondition:
      "Considered only where factual investigation confirms deceptive inducement involving money, property, or payment authorisation.",
    officialSourceName: "India Code / Legislative Department (MHA Notification)",
    officialSourceUrl: "https://www.indiacode.nic.in/",
    effectiveOrDated: "Enforced w.e.f. 1 July 2024 (replaces IPC Sec. 415/420)",
  },
  {
    id: "bns-319",
    instrument: "Bharatiya Nyaya Sanhita, 2023 (Act No. 45 of 2023)",
    provision: "Section 319 (Cheating by Personation)",
    summary:
      "Addresses cheating by pretending to be another person, official, customer support representative, or spoofed profile.",
    applicabilityCondition:
      "Depends on actual conduct and verified evidence—discovering an unverified fake profile alone does not automatically establish cheating by personation without facts showing deceptive inducement, fraud, or unlawful gain.",
    officialSourceName: "India Code / Legislative Department",
    officialSourceUrl: "https://www.indiacode.nic.in/",
    effectiveOrDated: "Enforced w.e.f. 1 July 2024 (replaces IPC Sec. 416/419)",
  },
  {
    id: "bns-308",
    instrument: "Bharatiya Nyaya Sanhita, 2023 (Act No. 45 of 2023)",
    provision: "Section 308 (Extortion)",
    summary:
      "Addresses intentionally putting someone in fear of injury or reputational harm to dishonestly induce delivery of money or property.",
    applicabilityCondition:
      "Considered only when the complainant describes explicit blackmail, ransom demands, or threats tied to payment.",
    officialSourceName: "India Code / Legislative Department",
    officialSourceUrl: "https://www.indiacode.nic.in/",
    effectiveOrDated: "Enforced w.e.f. 1 July 2024 (replaces IPC Sec. 383/384)",
  },
  {
    id: "bns-351",
    instrument: "Bharatiya Nyaya Sanhita, 2023 (Act No. 45 of 2023)",
    provision: "Section 351 (Criminal Intimidation)",
    summary:
      "Addresses threats of injury to person, reputation, or property made with intent to cause alarm or compel action.",
    applicabilityCondition:
      "Considered where preserved communications reflect threats or coercive intimidation.",
    officialSourceName: "India Code / Legislative Department",
    officialSourceUrl: "https://www.indiacode.nic.in/",
    effectiveOrDated: "Enforced w.e.f. 1 July 2024 (replaces IPC Sec. 503/506)",
  },
  {
    id: "it-66",
    instrument: "Information Technology Act, 2000 (as amended in 2008)",
    provision: "Section 66 read with Section 43 (Computer-Related Offences)",
    summary:
      "Addresses dishonest or fraudulent unauthorised access, data alteration, or disruption of a computer system or digital account.",
    applicabilityCondition:
      "Considered where logs or facts indicate unauthorised sign-ins, credential hijacking, MFA tampering, or malware.",
    officialSourceName: "Ministry of Electronics & IT (MeitY) / India Code",
    officialSourceUrl: "https://www.meity.gov.in/content/information-technology-act",
    effectiveOrDated: "Act 21 of 2000; 2008 Amendment effective 27 October 2009",
  },
  {
    id: "it-66c",
    instrument: "Information Technology Act, 2000 (as amended in 2008)",
    provision: "Section 66C (Identity Theft)",
    summary:
      "Addresses fraudulent or dishonest use of another person's electronic signature, password, OTP, or unique identification feature.",
    applicabilityCondition:
      "Considered where passwords, authentication codes, Aadhaar/PAN/KYC details, or payment credentials appear misused.",
    officialSourceName: "MeitY / India Code",
    officialSourceUrl: "https://www.meity.gov.in/content/information-technology-act",
    effectiveOrDated: "2008 Amendment effective 27 October 2009",
  },
  {
    id: "it-66d",
    instrument: "Information Technology Act, 2000 (as amended in 2008)",
    provision: "Section 66D (Cheating by Personation by Using Computer Resource)",
    summary:
      "Addresses dishonestly or fraudulently cheating by personating any person using a communication device or computer resource.",
    applicabilityCondition:
      "Conditional on actual deceptive/fraudulent conduct and verified evidence; discovering a fake profile by itself does not establish an offence under this section.",
    officialSourceName: "MeitY / India Code",
    officialSourceUrl: "https://www.meity.gov.in/content/information-technology-act",
    effectiveOrDated: "2008 Amendment effective 27 October 2009",
  },
  {
    id: "it-66e",
    instrument: "Information Technology Act, 2000 (as amended in 2008)",
    provision: "Section 66E (Violation of Privacy)",
    summary:
      "Addresses intentionally capturing, publishing, or transmitting images of a private area of any person without consent.",
    applicabilityCondition:
      "Considered strictly if factual allegations involve private/intimate visual exposure or doxxing threats involving private images.",
    officialSourceName: "MeitY / India Code",
    officialSourceUrl: "https://www.meity.gov.in/content/information-technology-act",
    effectiveOrDated: "2008 Amendment effective 27 October 2009",
  },
  {
    id: "it-rules-2021",
    instrument:
      "IT (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021",
    provision: "Rule 3(2) (Platform Grievance Redressal & Impersonation Reporting)",
    summary:
      "Provides intermediary grievance officer complaint mechanisms and platform due-diligence obligations for impersonation and unlawful-content reports.",
    applicabilityCondition:
      "Relevant when submitting in-app impersonation reports or formal Grievance Officer requests to social/messaging platforms; review and removal depend on platform verification.",
    officialSourceName: "MeitY Official Gazette Notification G.S.R. 139(E)",
    officialSourceUrl: "https://www.meity.gov.in/",
    effectiveOrDated: "Notified 25 February 2021 (amended April 2023)",
  },
  {
    id: "rbi-2017",
    instrument:
      "RBI Circular DBR.No.Leg.BC.78/09.07.005/2017-18 (Unauthorised Electronic Banking Transactions)",
    provision: "Customer Protection — Zero / Limited Liability Framework",
    summary:
      "Sets customer liability rules and bank resolution/shadow-credit obligations depending on bank vs. customer delay in notifying unauthorised debits.",
    applicabilityCondition:
      "Relevant where unauthorised transactions occurred on an RBI-regulated bank account, wallet, or card and are reported promptly to the institution.",
    officialSourceName: "Reserve Bank of India (RBI Master Circular Archive)",
    officialSourceUrl: "https://www.rbi.org.in/",
    effectiveOrDated: "Circular dated 6 July 2017",
  },
  {
    id: "dpdp-2023",
    instrument: "Digital Personal Data Protection Act, 2023 (Act No. 22 of 2023)",
    provision: "Personal Data Breach & Data Principal Safeguards Context",
    summary:
      "Establishes statutory framework for lawful processing, security safeguards, and Data Principal rights regarding digital personal data in India.",
    applicabilityCondition:
      "Cited for context where personal data or KYC records were exposed; operational enforcement remains subject to notified rules/commencement timelines.",
    officialSourceName: "India Code / MeitY Gazette",
    officialSourceUrl: "https://www.indiacode.nic.in/",
    effectiveOrDated: "Assented 11 August 2023 (phased commencement notified separately)",
  },
];

function lowerDesc(data: IntakeFormData): string {
  return (data.description ?? "").toLowerCase();
}

export function selectRelevantLegalReferences(
  data: IntakeFormData
): AuthoritativeLegalReference[] {
  const byId = new Map(AUTHORITATIVE_LEGAL_REFERENCES.map((r) => [r.id, r]));
  const picked: AuthoritativeLegalReference[] = [];
  const add = (id: string) => {
    const item = byId.get(id);
    if (item && !picked.some((p) => p.id === id)) {
      picked.push(item);
    }
  };

  const text = lowerDesc(data);
  const financial = isFinancialContextForData(data);

  if (data.category === "financial_fraud" || financial) {
    add("it-66d");
    add("bns-318");
    if (/(bank|support|officer|kyc|impersonat|pretend|fake)/i.test(text)) {
      add("bns-319");
    }
    add("it-66c");
    if (
      data.transactionOccurred === "yes" ||
      data.paymentMethod === "p2p_app" ||
      data.paymentMethod === "wire_transfer" ||
      data.paymentMethod === "credit_debit"
    ) {
      add("rbi-2017");
    }
  } else if (data.category === "phishing") {
    add("it-66d");
    add("it-66c");
    if (data.infoShared === "financial") {
      add("bns-318");
      add("rbi-2017");
    } else if (data.infoShared === "personal") {
      add("dpdp-2023");
    }
  } else if (data.category === "account_compromise") {
    add("it-66");
    add("it-66c");
    add("it-rules-2021");
  } else if (data.category === "identity_misuse") {
    add("it-66c");
    add("it-66d");
    add("bns-319");
    add("dpdp-2023");
  } else if (data.category === "online_harassment") {
    add("it-rules-2021");
    if (data.harassmentType === "impersonation" || /impersonat|fake profile/i.test(text)) {
      add("it-66d");
      add("bns-319");
    }
    if (/(blackmail|extort|ransom|demand money)/i.test(text)) {
      add("bns-308");
    }
    if (
      data.harassmentType === "threats" ||
      /(threat|intimidat|harm)/i.test(text)
    ) {
      add("bns-351");
    }
    if (/(private photo|intimate|nude|morphed|video)/i.test(text)) {
      add("it-66e");
    }
    if (data.harassmentType === "doxxing") {
      add("dpdp-2023");
    }
  } else {
    add("it-66");
    if (/(extort|ransom|blackmail)/i.test(text)) add("bns-308");
    if (/(impersonat|spoof|phish)/i.test(text)) add("it-66d");
    add("it-rules-2021");
  }

  return picked;
}

export function buildExplainableScoringAssessment(
  data: IntakeFormData,
  protectionCompletedCount = 0,
  protectionTotalCount?: number,
  options?: {
    storageMode?: "account" | "local";
    evidenceFilesOverride?: AttachedEvidenceFile[];
  }
): ExplainableScoringAssessment {
  const effectiveEvidenceFiles = options?.evidenceFilesOverride ?? data.evidenceFiles;
  const confirmed = extractStructuredDetails(data);
  const unconfirmed = [...extractUnconfirmedDetails(data)];
  for (const susp of extractSuspectedDetails(data)) {
    if (
      susp.source === "narrative" &&
      !unconfirmed.some((u) => u.value === susp.value)
    ) {
      unconfirmed.push({
        field: "description",
        label: susp.label,
        value: susp.value,
      });
    }
  }
  if (isUnconfirmedOptionValue(data.approximateIncidentDate)) {
    unconfirmed.push({
      field: "approximateIncidentDate",
      label: "Approximate incident date",
      value: data.approximateIncidentDate!.trim(),
    });
  }
  if (isUnconfirmedOptionValue(data.approximateIncidentTime)) {
    unconfirmed.push({
      field: "approximateIncidentTime",
      label: "Approximate incident time",
      value: data.approximateIncidentTime!.trim(),
    });
  }
  const missing = extractMissingReportFields(data);
  const coreMissing = missing.filter((m) => !m.isOptional && !m.isSkipped);
  const coreIntakeQuestionsMissing = coreMissing.filter(
    (m) => !m.isClarificationCheck
  );
  const optionalOrSkippedMissing = missing.filter(
    (m) => m.isOptional || m.isSkipped
  );
  const plan = buildProtectionPlan(data, {
    storageMode: options?.storageMode,
    evidenceFilesOverride: effectiveEvidenceFiles,
  });
  const totalActions =
    typeof protectionTotalCount === "number" && protectionTotalCount > 0
      ? protectionTotalCount
      : plan.recommendations.length;

  const text = lowerDesc(data);
  const factors: RiskFactor[] = [];
  let severityPoints = 1;

  // Factor 1: Ongoing exposure or lockout
  if (data.category === "online_harassment" && data.isOngoing === "yes_active") {
    severityPoints += 3;
    factors.push({
      id: "rf-ongoing",
      label: "Active / Ongoing Harm",
      impact: "High",
      reason:
        "You confirmed that unwanted contact, threats, or impersonation is still occurring.",
    });
  } else if (
    data.category === "account_compromise" &&
    data.canAccessAccount === "completely_locked"
  ) {
    severityPoints += 3;
    factors.push({
      id: "rf-lockout",
      label: "Complete Account Lockout",
      impact: "High",
      reason:
        "Loss of access to the affected service indicates an unauthorised party may control recovery settings or connected accounts.",
    });
  } else if (
    (data.category === "online_harassment" && isUnconfirmedOptionValue(data.isOngoing)) ||
    (data.category === "account_compromise" &&
      (data.canAccessAccount === "intermittent" ||
        isUnconfirmedOptionValue(data.canAccessAccount)))
  ) {
    severityPoints += 1;
    factors.push({
      id: "rf-uncertain-status",
      label: "Unconfirmed Active Access / Exposure",
      impact: "Moderate",
      reason:
        "Current control or ongoing contact status has not yet been confirmed.",
    });
  }

  // Factor 2: Financial exposure
  if (data.category === "financial_fraud" || isFinancialContextForData(data)) {
    if (data.transactionOccurred === "yes" || data.infoShared === "financial") {
      severityPoints += 3;
      factors.push({
        id: "rf-financial-confirmed",
        label: "Confirmed Financial Debit or Payment Exposure",
        impact: "High",
        reason: getConfirmedFieldValue(data.approximateAmount)
          ? `Funds transfer or payment credential exposure was reported (${formatIndianCurrencyDisplay(
              getConfirmedFieldValue(data.approximateAmount)
            )}), making rapid bank/1930 escalation time-sensitive.`
          : "Funds transfer or banking/card detail exposure was indicated, creating immediate onward-transfer risk.",
      });
    } else {
      severityPoints += 1;
      factors.push({
        id: "rf-financial-unconfirmed",
        label: "Potential Financial Targeting",
        impact: "Elevated",
        reason:
          "Financial targeting was described, though confirmed monetary debit has not been verified.",
      });
    }
  } else if (/(blackmail|extort|ransom|demand money)/i.test(text)) {
    severityPoints += 3;
    factors.push({
      id: "rf-coercion",
      label: "Coercion / Extortion Indicator",
      impact: "High",
      reason:
        "Incident description indicates extortion or coercive financial demands.",
    });
  }

  // Factor 3: Credentials / Identity / Doxxing exposure
  if (
    (data.category === "phishing" &&
      (data.infoShared === "credentials" || data.infoShared === "personal")) ||
    data.category === "identity_misuse" ||
    (data.category === "online_harassment" && data.harassmentType === "doxxing")
  ) {
    severityPoints += 1;
    factors.push({
      id: "rf-identity-cred",
      label: "Credential, Identity, or Doxxing Exposure",
      impact: "Elevated",
      reason:
        "Reported details indicate potentially exposed credentials, identity records, or private personal information.",
    });
  } else if (
    data.category === "online_harassment" &&
    data.harassmentType === "impersonation"
  ) {
    severityPoints += 1;
    factors.push({
      id: "rf-impersonation",
      label: "Reported Lookalike / Impersonation Profile",
      impact: "Moderate",
      reason:
        "A fake profile using your name or likeness may confuse contacts if still visible, though no threats, financial demands, or account compromise are reported.",
    });
  }

  if (
    data.category === "online_harassment" &&
    data.isOngoing === "ceased"
  ) {
    factors.push({
      id: "rf-activity-paused",
      label: "Activity Stopped for Now (Account Status Unconfirmed)",
      impact: "Low",
      reason:
        "Stopping of activity does not confirm the offending profile has been removed or that the matter is permanently resolved.",
    });
  }

  // Factor 4: Threat of harm or remote-access compromise indicators
  if (
    /(threat|suicide|self-harm|violence|blackmail|anydesk|teamviewer|apk|ransom)/i.test(
      text
    )
  ) {
    severityPoints += 2;
    factors.push({
      id: "rf-severe-vector",
      label: "Coercive Threat or Device-Control Indicator",
      impact: "High",
      reason:
        "Narrative keywords indicate possible physical/reputational threats or remote-access/malware tooling.",
    });
  }

  if (factors.length === 0) {
    factors.push({
      id: "rf-baseline",
      label: "Baseline Reported Incident Scope",
      impact: "Moderate",
      reason:
        "Based on confirmed intake inputs so far, no high-escalation multiplier (active lockout, confirmed debit, or extortion) is confirmed.",
    });
  }

  let riskSeverity: RiskSeverityLevel = "Low";
  if (severityPoints >= 6) riskSeverity = "Critical";
  else if (severityPoints >= 4) riskSeverity = "High";
  else if (severityPoints >= 2) riskSeverity = "Moderate";

  const riskSummary =
    riskSeverity === "Critical"
      ? "Multiple high-impact risks were reported (such as ongoing harm, account lockout, extortion, or money at risk). Take the immediate steps above right away."
      : riskSeverity === "High"
      ? "Significant risk was reported. Acting promptly to alert your bank or secure your account helps limit further harm."
      : riskSeverity === "Moderate"
      ? "Moderate preliminary risk based on the details shared so far. Confirming the remaining account or payment details will clarify urgency."
      : "Limited immediate impact has been reported so far, though standard account security and saving records remain worthwhile.";

  // Axis 2: Classification Confidence (independent of Risk Severity and independent of Evidence uploads!)
  const hasDesc = (data.description ?? "").trim().length >= 15;
  const confirmedDate = getConfirmedFieldValue(data.approximateIncidentDate);
  const confirmedTime = getConfirmedFieldValue(data.approximateIncidentTime);
  const hasTimeline = Boolean(confirmedDate || confirmedTime);
  const hasEvidence = effectiveEvidenceFiles.length > 0;
  const confirmedCategorySignals = confirmed.filter(
    (r) =>
      r.field !== "suspectIdentifiers" &&
      r.field !== "unconfirmedSuspectIdentifiers"
  );
  const confirmedCount =
    confirmed.length +
    (data.category ? 1 : 0) +
    (hasDesc ? 1 : 0) +
    (hasTimeline ? 1 : 0);

  let assessmentConfidence: AssessmentConfidenceLevel = "Low";
  if (
    Boolean(data.category) &&
    hasDesc &&
    coreIntakeQuestionsMissing.length === 0 &&
    confirmedCategorySignals.length >= 2 &&
    unconfirmed.length === 0
  ) {
    assessmentConfidence = "High";
  } else if (
    Boolean(data.category) &&
    (hasDesc || confirmedCategorySignals.length >= 1) &&
    (confirmedCategorySignals.length >= 1 ||
      coreIntakeQuestionsMissing.length <= 1)
  ) {
    assessmentConfidence = "Moderate";
  }

  const confidenceSummary =
    assessmentConfidence === "High"
      ? "The reported details clearly fit this incident pattern based on your answers (independent of whether files are attached or all follow-up details are known)."
      : assessmentConfidence === "Moderate"
      ? "The main pattern fits the details shared so far, though a few pattern questions are unanswered or marked uncertain."
      : "Too few confirmed details are available yet to be certain how this incident fits a single category.";

  // Axis 2b: Information Completeness (separate from Classification Confidence)
  const answeredCoreCount =
    (hasDesc ? 1 : 0) + confirmedCategorySignals.length;
  const totalCoreCount =
    answeredCoreCount + coreMissing.length + unconfirmed.length;
  const completenessLevel: CompletenessLevel =
    hasDesc && coreMissing.length === 0 && unconfirmed.length === 0
      ? "Substantial"
      : answeredCoreCount >= 2 || coreMissing.length <= 2
      ? "Partial"
      : "Limited";

  const completenessSummary =
    coreMissing.length === 0 && unconfirmed.length === 0
      ? optionalOrSkippedMissing.length > 0
        ? "All essential incident details have been provided. Optional or skipped details can be added later if needed."
        : "All essential incident details have been provided."
      : [
          coreMissing.length > 0
            ? `${coreMissing.length} key detail${
                coreMissing.length === 1 ? " is" : "s are"
              } still missing or unknown`
            : "",
          unconfirmed.length > 0
            ? `${unconfirmed.length} item${
                unconfirmed.length === 1 ? " is" : "s are"
              } marked unconfirmed or suspected`
            : "",
        ]
          .filter(Boolean)
          .join(", and ") + ".";

  const verificationStatus = {
    label: "Self-reported only",
    note: "Based solely on information you provided. CyberX has not independently verified bank transactions, caller identity, or platform logs.",
  };

  const evidenceStatus = {
    attachedCount: effectiveEvidenceFiles.length,
    label:
      effectiveEvidenceFiles.length > 0
        ? `${effectiveEvidenceFiles.length} file${
            effectiveEvidenceFiles.length === 1 ? "" : "s"
          } attached`
        : "No files attached yet",
    note:
      effectiveEvidenceFiles.length > 0
        ? options?.storageMode === "account"
          ? "Supporting files are saved privately under your signed-in CyberX account as user-supplied records (not independently verified)."
          : "Supporting file references are saved in this browser session as user-supplied records (not independently verified)."
        : "No screenshots or receipts are attached yet. You can still follow the steps above and attach supporting records whenever ready.",
  };

  // Axis 3: Recovery & Containment Outlook (qualitative, NO fake percentages!)
  const favorableFactors: string[] = [];
  const practicalBarriers: string[] = [];

  if (hasEvidence) {
    favorableFactors.push(
      `${effectiveEvidenceFiles.length} supporting file${
        effectiveEvidenceFiles.length === 1 ? "" : "s"
      } recorded in this case.`
    );
  } else {
    practicalBarriers.push(
      "No supporting screenshots, receipts, or logs have been attached yet—gather and save originals on your device."
    );
  }
  if (hasTimeline) {
    favorableFactors.push(
      `Approximate occurrence recorded (${[confirmedDate, confirmedTime]
        .filter(Boolean)
        .join(" ")
        .trim()}).`
    );
  } else {
    practicalBarriers.push(
      "Exact incident date/time is not confirmed—banks, platforms, and police rely on timestamps to preserve logs before automatic expiry."
    );
  }

  let recoveryOutlook: RecoveryOutlookTier =
    "Preservation & Formal Reporting Focus";
  let recoveryOutlookReasoning = "";

  if (data.category === "financial_fraud" || isFinancialContextForData(data)) {
    recoveryOutlook =
      data.transactionOccurred === "yes" || data.infoShared === "financial"
        ? "Time-Critical Containment Window"
        : "Actionable Institutional & Platform Path";
    recoveryOutlookReasoning =
      data.transactionOccurred === "yes"
        ? "Prompt reporting to your bank and Helpline 1930 / cybercrime.gov.in can enable beneficiary-account lien marking if funds have not already been withdrawn across layered accounts, though reversal is never guaranteed."
        : "Because unauthorised transfer is not confirmed as completed, blocking exposed payment credentials and monitoring statements offers a strong preventive path.";
    favorableFactors.push(
      "India maintains dedicated fast-response financial freeze coordination via Helpline 1930 and RBI grievance escalation channels."
    );
    practicalBarriers.push(
      "If funds were rapidly withdrawn via cash/ATM, crypto rails, or multi-hop mule accounts, bank-level reversal becomes substantially harder without formal law-enforcement tracing."
    );
  } else if (data.category === "account_compromise") {
    recoveryOutlook =
      data.canAccessAccount === "completely_locked"
        ? "Constrained — Depends on External Trail"
        : "Actionable Institutional & Platform Path";
    recoveryOutlookReasoning =
      data.canAccessAccount === "completely_locked"
        ? "When attackers alter recovery email/phone/2FA, recovery depends on the service provider's official identity-verification workflow and Grievance Officer review."
        : "Retaining partial or full access lets you revoke sessions, rotate passwords, and audit connected apps before persistent lockout occurs.";
    favorableFactors.push(
      "Official platform account-recovery channels and IT Rules 2021 Grievance Officers exist for regulated intermediaries."
    );
    practicalBarriers.push(
      "Deleted messages or altered recovery factors may require prompt platform-side log preservation initiated by official requests."
    );
  } else if (data.category === "online_harassment") {
    recoveryOutlook = "Actionable Institutional & Platform Path";
    recoveryOutlookReasoning =
      data.harassmentType === "impersonation"
        ? "Address fake-profile impersonation by preserving exact profile URLs and screenshots first, then submitting an in-app impersonation report; account removal depends on platform verification and cannot be guaranteed."
        : "Content takedown and safety reporting rely on preserving exact profile URLs/screenshots and submitting in-app reports alongside independent cybercrime reporting if warranted.";
    favorableFactors.push(
      "Major platforms provide in-app impersonation and abuse reporting plus Grievance Officer escalation under IT Rules 2021 (without fixed guaranteed removal outcomes)."
    );
    practicalBarriers.push(
      "Anonymous or third-party account attribution cannot be verified from client intake alone and requires formal platform or lawful law-enforcement requests."
    );
  } else if (data.category === "phishing") {
    recoveryOutlook = "Actionable Institutional & Platform Path";
    recoveryOutlookReasoning =
      data.infoShared === "none"
        ? "If no secrets or payment details were entered, closing the page, blocking the sender, and reporting on Chakshu largely contains exposure."
        : "Rapid credential rotation, MFA upgrade, and banking alerts address the highest downstream risk if login or financial data was entered.";
  } else {
    recoveryOutlookReasoning =
      "Recovery depends on isolating affected devices/IDs, preserving raw evidence before deletion, and submitting complete facts to the relevant institution or authority.";
  }

  return {
    riskSeverity,
    riskSummary,
    riskFactors: factors,
    assessmentConfidence,
    confidenceSummary,
    informationCompleteness: {
      level: completenessLevel,
      summary: completenessSummary,
      answeredCoreCount,
      totalCoreCount,
      optionalPendingCount: optionalOrSkippedMissing.length,
    },
    verificationStatus,
    evidenceStatus,
    confirmedSignalsCount: confirmedCount,
    unconfirmedSignalsCount: unconfirmed.length,
    missingSignalsCount: coreMissing.length,
    recoveryOutlook,
    recoveryOutlookReasoning,
    favorableFactors,
    practicalBarriers,
    protectiveProgress: {
      completedCount: protectionCompletedCount,
      totalCount: totalActions,
      label: `${protectionCompletedCount} of ${totalActions} protection actions completed`,
      note: "Tracked from your Protection & Recovery checklist and linked follow-ups. Completion tracks self-protection steps rather than guaranteed recovery outcomes.",
    },
    methodologyAndLimitations:
      "Qualitative rule-based guidance only: CyberX does not invent recovery probability percentages or verify external bank, telecom, or platform logs.",
  };
}

function buildReconstruction(
  data: IntakeFormData,
  options?: {
    storageMode?: "account" | "local";
    evidenceFilesOverride?: AttachedEvidenceFile[];
  }
): {
  knownEvents: ReconstructionKnownEvent[];
  hypotheses: ReconstructionHypothesis[];
} {
  const knownEvents: ReconstructionKnownEvent[] = [];
  const hypotheses: ReconstructionHypothesis[] = [];
  const catTitle = getCategoryMeta(data.category)?.title || "General Incident";
  const effectiveEvidenceFiles = options?.evidenceFilesOverride ?? data.evidenceFiles;

  const confirmedDate = getConfirmedFieldValue(data.approximateIncidentDate);
  const confirmedTime = getConfirmedFieldValue(data.approximateIncidentTime);
  if (confirmedDate || confirmedTime) {
    knownEvents.push({
      id: "ke-time",
      stage: "Initial Observation",
      statement: `Reported first noticed around ${[
        confirmedDate,
        confirmedTime,
      ]
        .filter(Boolean)
        .join(" ")}.`,
      sourceLabel: "Confirmed Timeline Input",
    });
  }

  for (const row of extractStructuredDetails(data)) {
    knownEvents.push({
      id: `ke-${String(row.field)}`,
      stage: row.label,
      statement: `${row.label}: ${row.value}`,
      sourceLabel: "Confirmed User Detail",
    });
  }

  if (effectiveEvidenceFiles.length > 0) {
    knownEvents.push({
      id: "ke-evidence",
      stage: "Attached Supporting Files",
      statement: `${effectiveEvidenceFiles.length} supporting file${
        effectiveEvidenceFiles.length === 1 ? "" : "s"
      } attached (${effectiveEvidenceFiles.map((f) => f.name).join(", ")}) — user-supplied records, not independently verified.`,
      sourceLabel:
        options?.storageMode === "account"
          ? "Private Account Storage"
          : "Browser Session Metadata",
    });
  }

  // Analytical Hypotheses (Explicitly labeled — NOT claimed as proven facts!)
  const text = lowerDesc(data);
  if (data.category === "financial_fraud") {
    if (/(call|support|kyc|officer|helpline)/i.test(text)) {
      hypotheses.push({
        id: "hyp-soc-eng",
        title: "Possible Authority / Support Social Engineering",
        rationale:
          "Mention of a caller posing as support suggests an impersonation lure designed to capture OTPs, PINs, or induce a spoofed UPI collect approval.",
        verificationNeeded:
          "Verify call logs, caller number, and whether any OTP, PIN, or screen-share app was active prior to the debit.",
      });
    }
    if (data.transactionOccurred !== "no") {
      hypotheses.push({
        id: "hyp-mule-trail",
        title: "Potential Multi-Hop Beneficiary Trail",
        rationale:
          "Online financial frauds typically route funds rapidly through intermediary accounts or wallets to evade manual freezes.",
        verificationNeeded:
          "Bank UTR/RRN trace and 1930 NCRP freeze request are required to determine where funds currently sit.",
      });
    }
  } else if (data.category === "phishing") {
    hypotheses.push({
      id: "hyp-phish-harvest",
      title: "Credential or Token Harvesting Vector",
      rationale:
        "Suspicious links generally mimic login or KYC portals to capture session tokens, passwords, or payment details.",
      verificationNeeded:
        "Inspect active account sign-in logs and SMS/email security alerts to verify whether an attacker used submitted details.",
    });
  } else if (data.category === "account_compromise") {
    hypotheses.push({
      id: "hyp-ato-vector",
      title: "Plausible Entry Vectors (Credential Reuse / Token Compromise / SIM Exposure)",
      rationale: `Observed anomaly on ${
        getConfirmedIdentifierValue(data.affectedService) || "the account"
      } suggests unauthorised session acquisition via reused passwords, phishing, leaked tokens, or SIM swap.`,
      verificationNeeded:
        "Review platform IP login history, linked devices, and third-party OAuth app grants if access remains available.",
    });
  } else if (data.category === "identity_misuse") {
    hypotheses.push({
      id: "hyp-kyc-reuse",
      title: "Possible Recycled Leak or Unauthorised KYC Submission",
      rationale:
        "Identity misuse typically stems either from previously leaked KYC scans/ID numbers or unauthorised SIM/loan onboarding by a third party.",
      verificationNeeded:
        "Check official credit bureau (CIBIL/Experian/Equifax/CRIF) enquiry logs and DoT TAFCOP SIM connections in your name.",
    });
  } else if (data.category === "online_harassment") {
    const confirmedPlatform = getConfirmedIdentifierValue(data.harassmentPlatform);
    if (data.harassmentType === "impersonation") {
      hypotheses.push({
        id: "hyp-har-vector",
        title: "Lookalike Profile Creation (Attribution & Intent Unverified)",
        rationale: `A fake or lookalike profile${
          confirmedPlatform ? ` on ${confirmedPlatform}` : ""
        } can be created externally using publicly visible name or photos without accessing your password or private account contents. Whether followers were contacted or anything else was requested remains unknown.`,
        verificationNeeded:
          "Preserve the exact profile URL, @username, and screenshots; confirm with trusted contacts if anyone was messaged; and verify whether the profile is still visible.",
      });
    } else {
      hypotheses.push({
        id: "hyp-har-vector",
        title: "Targeted Harassment / Coercive Escalation Pattern",
        rationale: `Based on reported ${catTitle.toLowerCase()} details${
          confirmedPlatform ? ` on ${confirmedPlatform}` : ""
        }, repeated unwanted contact or threats may involve cloned accounts or harvested public contact details.`,
        verificationNeeded:
          "Preserve exact sender profile URLs, account IDs, and uncropped screenshots; attribution requires platform/police disclosure orders.",
      });
    }
  } else {
    hypotheses.push({
      id: "hyp-general",
      title: "Preliminary Technical Vector Requires Verification",
      rationale:
        "Confirmed facts are still broad; further device, account, or communication details are needed to narrow the technical entry mechanism.",
      verificationNeeded:
        "Document any suspicious apps, emails, unfamiliar logins, or payment demands without interacting further with the source.",
    });
  }

  return { knownEvents, hypotheses };
}

function buildTechnicalImpact(data: IntakeFormData): {
  summary: string;
  vectors: string[];
  forensicBoundary: string;
} {
  const vectors: string[] = [];
  let summary = "";

  if (data.category === "financial_fraud") {
    summary =
      "Primary technical risk involves compromised payment authorisation flows (UPI PIN/collect requests, card CVV/OTP exposure, or unauthorised net-banking/remote-access sessions).";
    vectors.push(
      data.paymentMethod && !isUnconfirmedOptionValue(data.paymentMethod)
        ? `Targeted payment rail: ${formatFieldValue("paymentMethod", data.paymentMethod)}.`
        : "Targeted payment rail remains to be confirmed against your bank statement."
    );
    if (/anydesk|teamviewer|apk|screen/i.test(lowerDesc(data))) {
      vectors.push(
        "Potential device-level remote-access or malicious APK exposure indicated in narrative—device audit recommended before mobile banking."
      );
    } else {
      vectors.push(
        "Check whether any unfamiliar UPI mandates, beneficiary additions, or SMS-forwarding rules exist."
      );
    }
  } else if (data.category === "phishing") {
    summary =
      data.infoShared === "none"
        ? "Technical exposure appears limited to link interaction/delivery unless a file was downloaded or browser permissions were granted."
        : "If information was entered on the deceptive destination, an external party may hold submitted credentials, personal data, or payment tokens.";
    if (data.linkOpened === "yes") {
      vectors.push(
        "Link/attachment was opened: inspect recent browser downloads, installed APKs, and suspicious extensions."
      );
    }
    if (data.infoShared === "credentials" || data.infoShared === "unsure") {
      vectors.push(
        "Account authentication perimeter requires password rotation, active session revocation, and MFA verification on every service sharing that password."
      );
    }
  } else if (data.category === "account_compromise") {
    summary = `Unauthorised control or tampering is indicated for ${
      getConfirmedIdentifierValue(data.affectedService) || "the target online account"
    }, carrying lateral risk to any connected services that rely on this account for password resets or OAuth sign-in.`;
    if (data.unusualActivityObserved && !isUnconfirmedOptionValue(data.unusualActivityObserved)) {
      vectors.push(
        `Observed technical indicator: ${formatFieldValue(
          "unusualActivityObserved",
          data.unusualActivityObserved
        )}.`
      );
    }
    vectors.push(
      "Attacker-added forwarding rules, backup codes, authenticator keys, or connected third-party apps can persist after a simple password change."
    );
  } else if (data.category === "identity_misuse") {
    summary =
      "Exposure involves misuse of static KYC/identity attributes outside your direct device security boundary, allowing third-party onboarding attempts on credit, telecom, or tax portals.";
    vectors.push(
      "Affected attributes cannot simply be 'reset' like a password; monitoring credit bureau queries and SIM issuances is required."
    );
  } else if (data.category === "online_harassment") {
    const confirmedPlatform = getConfirmedIdentifierValue(data.harassmentPlatform);
    if (data.harassmentType === "impersonation") {
      summary = `A lookalike or impersonating account${
        confirmedPlatform ? ` on ${confirmedPlatform}` : ""
      } operates outside your own account controls. Discovering a fake profile alone does not indicate unauthorised login, credential compromise, or exposure of your private communications.`;
      vectors.push(
        "Publicly visible profile elements (such as display name or photos) can be copied onto a separate lookalike account without logging into your account.",
        "Unknown: whether login credentials, private messages, or private personal data were compromised—none are indicated by current facts.",
        "Preserve exact profile URLs, @usernames, and timestamps before blocking or reporting, as profile edits or suspension can remove visible details."
      );
    } else {
      summary = `Harm is reported through messaging/social platform delivery${
        confirmedPlatform ? ` on ${confirmedPlatform}` : ""
      }; check privacy visibility and unauthorised follower/contact access.`;
      vectors.push(
        "Preserve exact account URLs/numeric IDs and message timestamps before blocking, as account deletion or handle changes erase superficial traces."
      );
    }
  } else {
    summary =
      "Technical impact requires targeted inspection of the affected device, browser, or account activity history based on your confirmed observations.";
    vectors.push(
      "Isolate unknown software or remote-access utilities and preserve exact error/log notices."
    );
  }

  return {
    summary,
    vectors,
    forensicBoundary:
      "Scope boundary: CyberX analyses user-supplied facts locally and cannot scan your device, query external servers, inspect ISP logs, or trace bank/platform backend records.",
  };
}

function buildConsequences(data: IntakeFormData): ConsequenceDimension[] {
  const financial = isFinancialContextForData(data);
  const text = lowerDesc(data);
  const extortion = /(blackmail|extort|ransom|demand money)/i.test(text);
  const impersonation = isImpersonationContext(data);
  const hasThreatsOrDistress =
    data.harassmentType === "threats" ||
    data.harassmentType === "stalking" ||
    extortion ||
    /\b(threat|intimidat|harm|violence|panic|stress|scared)\b/i.test(text);
  const hasPrivateExposureEvidence =
    data.category === "identity_misuse" ||
    data.harassmentType === "doxxing" ||
    (data.category === "phishing" &&
      (data.infoShared === "personal" || data.infoShared === "credentials")) ||
    data.category === "account_compromise" ||
    /\b(private\s+(?:photo|image|chat|message|video|info)|doxx|phone\s*number|home\s*address|aadhaar|pan|leaked)\b/i.test(
      text
    );

  const financialDim: ConsequenceDimension = financial
    ? {
        key: "financial",
        title: "Financial Consequences",
        level:
          data.transactionOccurred === "yes" || data.infoShared === "financial"
            ? "Elevated"
            : "Possible / Unconfirmed",
        assessment:
          data.transactionOccurred === "yes"
            ? getConfirmedFieldValue(data.approximateAmount)
              ? `Confirmed loss/debit reported (${formatIndianCurrencyDisplay(
                  getConfirmedFieldValue(data.approximateAmount)
                )}); secondary unauthorised debits remain a risk until compromised instruments are blocked.`
              : "Confirmed unauthorised transfer reported; verify exact statement debits and dispute promptly."
            : "Financial channel targeted, though completed monetary loss has not yet been confirmed.",
      }
    : extortion
    ? {
        key: "financial",
        title: "Financial Consequences",
        level: "Possible / Unconfirmed",
        assessment:
          "Coercive payment or extortion demand indicated; do not pay demands (payment rarely stops extortion).",
      }
    : {
        key: "financial",
        title: "Financial Consequences",
        level: "Not Currently Indicated",
        assessment: impersonation
          ? "No money request or financial loss has been reported; whether the fake profile asked contacts for money remains unknown."
          : "No confirmed financial debit or payment exposure is indicated by current facts.",
      };

  const privacyLevel: ConsequenceLevel = hasPrivateExposureEvidence
    ? "Elevated"
    : impersonation ||
      data.category === "online_harassment" ||
      data.infoShared === "unsure"
    ? "Possible / Unconfirmed"
    : "Not Currently Indicated";

  const privacyDim: ConsequenceDimension = {
    key: "privacy",
    title: "Privacy Consequences",
    level: privacyLevel,
    assessment:
      privacyLevel === "Elevated"
        ? "Reported facts indicate potential exposure of private personal data, communications, or account contents."
        : impersonation
        ? "A fake profile does not by itself show private communications or account contents were accessed. It remains unknown whether personal details beyond public profile information were used."
        : privacyLevel === "Possible / Unconfirmed"
        ? "Exposure of private personal details remains unconfirmed based on current facts."
        : "No direct private-data exposure beyond the incident surface has been confirmed.",
  };

  const identityLevel: ConsequenceLevel =
    data.category === "identity_misuse" || data.category === "account_compromise"
      ? "Elevated"
      : impersonation || (data.category === "phishing" && data.infoShared !== "none")
      ? "Possible / Unconfirmed"
      : "Not Currently Indicated";

  const identityDim: ConsequenceDimension = {
    key: "identity",
    title: "Identity & Reputational Consequences",
    level: identityLevel,
    assessment: impersonation
      ? "Possible misuse of your name, photos, or public likeness, and possible confusion among friends or followers. Whether contacts were actually contacted or misled remains unknown."
      : identityLevel === "Elevated"
      ? "Exposed KYC or primary account access can enable fraudulent loans, SIM cards, or deceptive messages sent under your identity."
      : identityLevel === "Possible / Unconfirmed"
      ? "Potential reuse of captured credentials or personal details to impersonate you cannot be ruled out yet."
      : "No broader identity theft or impersonation indicator is currently confirmed.",
  };

  const personalLevel: ConsequenceLevel = hasThreatsOrDistress
    ? "Elevated"
    : financial && data.transactionOccurred === "yes"
    ? "Possible / Unconfirmed"
    : "Not Currently Indicated";

  const personalDim: ConsequenceDimension = {
    key: "personal",
    title: "Personal & Safety Consequences",
    level: personalLevel,
    assessment: hasThreatsOrDistress
      ? "Threats, persistent harassment, or coercion can cause emotional distress or safety concerns; confidential support (such as Tele-MANAS 14416) and careful record preservation can help."
      : impersonation
      ? "No threats, extortion, or personal-safety harm have been reported."
      : "Cyber incidents can still create pressure to rush decisions—verify official helpline numbers carefully.",
  };

  const operationalLevel: ConsequenceLevel =
    data.category === "account_compromise" ||
    data.transactionOccurred === "yes" ||
    data.paymentMethod === "credit_debit"
      ? "Elevated"
      : "Not Currently Indicated";

  const operationalDim: ConsequenceDimension = {
    key: "operational",
    title: "Operational & Access Consequences",
    level: operationalLevel,
    assessment:
      data.category === "account_compromise"
        ? "Lockout or tampering may disrupt work/personal email, downstream SaaS logins, and two-factor authentication codes tied to the affected account."
        : data.transactionOccurred === "yes"
        ? "Card/UPI freezing during dispute investigation may temporarily interrupt routine payments."
        : impersonation
        ? "Your own account access appears unaffected; an external fake profile does not indicate your login credentials were compromised."
        : "Routine account access appears unaffected based on reported details.",
  };

  return [financialDim, privacyDim, identityDim, personalDim, operationalDim];
}

function buildEvidenceAssessment(
  data: IntakeFormData,
  options?: {
    storageMode?: "account" | "local";
    evidenceFilesOverride?: AttachedEvidenceFile[];
  }
): EvidenceAssessmentSummary {
  const effectiveEvidenceFiles = options?.evidenceFilesOverride ?? data.evidenceFiles;
  const isAccountStorage = options?.storageMode === "account";

  const preservedItems =
    effectiveEvidenceFiles.length > 0
      ? effectiveEvidenceFiles.map(
          (f) =>
            `${f.name} (${f.type || "file"}, ${f.size} B — ${
              isAccountStorage
                ? "stored privately in your case account; user-supplied"
                : "metadata recorded in browser storage; user-supplied"
            })`
        )
      : ["No supporting files have been attached to this case yet."];

  const recommendedAdditions: string[] = [];
  if (data.category === "financial_fraud" || isFinancialContextForData(data)) {
    recommendedAdditions.push(
      "Bank/UPI transaction statement showing exact amount, date/time, and 12-digit UTR/RRN or card reference ID.",
      "Screenshots of caller ID/SMS/WhatsApp chat or fraudulent payment link without cropping timestamps."
    );
  } else if (data.category === "online_harassment") {
    recommendedAdditions.push(
      "Full uncropped screenshots showing messages/posts, timestamps, and sender handle.",
      "Exact URL or profile link/username of the offending or impersonating account (copied as text)."
    );
  } else if (data.category === "account_compromise") {
    recommendedAdditions.push(
      "Security alert emails/SMS notices showing password, recovery, or unknown device sign-in timestamps and IP addresses if visible."
    );
  } else if (data.category === "phishing") {
    recommendedAdditions.push(
      "Original phishing SMS/email header, sender address/phone number, and exact URL string (do not re-open the link)."
    );
  } else if (data.category === "identity_misuse") {
    recommendedAdditions.push(
      "Copies of unexpected loan, SIM (TAFCOP), credit bureau, or tax alerts showing dates and institution names."
    );
  }

  return {
    preservedItems,
    recommendedAdditions,
    preservationGuidance: [
      isAccountStorage
        ? "Uploaded files stay private to your signed-in CyberX account, though you should keep the original uncropped screenshots and statements safely on your device too."
        : "In this browser-only session, keep original uncropped screenshots and raw files safely backed up on your own device.",
      "Record timestamps, URLs, phone numbers, and bank complaint acknowledgement references immediately—platforms and telecom logs purge metadata over time.",
      "Never store or share raw passwords, OTPs, UPI PINs, or CVVs inside notes or evidence summaries.",
    ],
  };
}

export function buildIncidentIntelligenceAssessment(
  data: IntakeFormData,
  options?: IncidentIntelligenceAssessmentOptions
): IncidentIntelligenceAssessment {
  const catMeta = getCategoryMeta(data.category);
  const categoryTitle = catMeta?.title || "General Cyber Incident";
  const resolvedCaseTitle = options?.caseTitle?.trim() || deriveConciseCaseTitle(data);
  const effectiveEvidenceFiles = options?.evidenceFilesOverride ?? data.evidenceFiles;
  const storageMode = options?.storageMode ?? "local";

  const scoring = buildExplainableScoringAssessment(
    data,
    options?.protectionCompletedCount ?? 0,
    options?.protectionTotalCount,
    {
      storageMode,
      evidenceFilesOverride: effectiveEvidenceFiles,
    }
  );
  const reconstruction = buildReconstruction(data, {
    storageMode,
    evidenceFilesOverride: effectiveEvidenceFiles,
  });
  const technicalImpact = buildTechnicalImpact(data);
  const consequences = buildConsequences(data);
  const protectionPlan = buildProtectionPlan(data, {
    storageMode,
    evidenceFilesOverride: effectiveEvidenceFiles,
  });
  const evidenceAssessment = buildEvidenceAssessment(data, {
    storageMode,
    evidenceFilesOverride: effectiveEvidenceFiles,
  });
  const legalRefs = selectRelevantLegalReferences(data);
  const unconfirmed = [...extractUnconfirmedDetails(data)];
  for (const susp of extractSuspectedDetails(data)) {
    if (
      susp.source === "narrative" &&
      !unconfirmed.some((u) => u.value === susp.value)
    ) {
      unconfirmed.push({
        field: "description",
        label: susp.label,
        value: susp.value,
      });
    }
  }
  if (isUnconfirmedOptionValue(data.approximateIncidentDate)) {
    unconfirmed.push({
      field: "approximateIncidentDate",
      label: "Approximate incident date",
      value: data.approximateIncidentDate!.trim(),
    });
  }
  if (isUnconfirmedOptionValue(data.approximateIncidentTime)) {
    unconfirmed.push({
      field: "approximateIncidentTime",
      label: "Approximate incident time",
      value: data.approximateIncidentTime!.trim(),
    });
  }
  const missing = extractMissingReportFields(data);
  const affected = extractAffectedAccounts(data);
  const specificPattern = deriveConciseCaseTitle(data);
  const impersonation = isImpersonationContext(data);

  // Victim-first plain-language executive summary (no raw internal counters or system jargon)
  const channelPhrase =
    affected.length > 0 ? ` involving ${affected.join(", ")}` : "";
  const formattedAmount = formatIndianCurrencyDisplay(
    getConfirmedFieldValue(data.approximateAmount)
  );
  const amountPhrase =
    isFinancialContextForData(data) && formattedAmount
      ? ` for a reported amount of ${formattedAmount}`
      : "";
  const priorityGuidance =
    scoring.riskSeverity === "Critical" || scoring.riskSeverity === "High"
      ? "Prompt action is recommended—focus first on the Immediate Actions steps below to secure your accounts and report through official channels."
      : impersonation && data.isOngoing === "ceased"
      ? "You noted that activity has stopped for now, though whether the fake profile has been removed is not confirmed. Focus first on preserving profile details and reporting it in the app."
      : "Follow the Immediate Actions below to preserve records, strengthen account safety, and report if needed.";

  const executiveSummary = impersonation
    ? `You reported a ${specificPattern.toLowerCase()} incident${
        categoryTitle !== specificPattern
          ? ` (recorded under the ${categoryTitle} category)`
          : ""
      }. Based on the details shared so far, preliminary risk is assessed as ${scoring.riskSeverity}. ${priorityGuidance}`
    : `You reported a ${categoryTitle.toLowerCase()} incident${channelPhrase}${amountPhrase}. Based on what you have shared so far, preliminary risk is assessed as ${scoring.riskSeverity}. ${priorityGuidance}`;

  const classificationReasoning = confirmedClassificationReasoning(
    data,
    categoryTitle,
    specificPattern
  );
  const evidenceTraceability = buildEvidenceTraceabilityBreakdown(
    data,
    categoryTitle,
    specificPattern,
    missing,
    unconfirmed
  );

  return {
    caseTitle: resolvedCaseTitle,
    generatedAt: new Date().toISOString(),
    categoryTitle,
    executiveSummary,
    classification: {
      category: data.category,
      primaryLabel: categoryTitle,
      specificPattern,
      patternSummary:
        catMeta?.description ||
        "General cyber or digital safety incident pending further factual clarification.",
      reasoning: classificationReasoning,
      uncertaintyNote:
        unconfirmed.length > 0 || missing.some((m) => !m.isOptional && !m.isSkipped)
          ? "Classification remains preliminary because key details are unconfirmed or missing; platform or police review may refine it once underlying records are examined."
          : "Classification is based on your confirmed answers and has not been independently verified against external bank or platform logs.",
    },
    evidenceTraceability,
    reconstruction,
    technicalImpact,
    consequences,
    scoring,
    protectionPlan,
    evidenceAssessment,
    legalContext: {
      references: legalRefs,
      disclaimer:
        "Legal context note: Provisions listed here are informational only and depend on actual conduct and verified evidence. Discovering a fake profile or suspicious message does not by itself establish a criminal offence; CyberX does not verify external records, provide legal advice, determine guilt, or file complaints or contact platforms on your behalf.",
    },
    remainingUncertainties: {
      unconfirmedAnswers: unconfirmed.map((u) => ({
        field: String(u.field),
        label: u.label,
        value: u.value,
      })),
      missingFacts: missing,
      requiringExternalReview: evidenceTraceability.externalChecksRequired,
    },
    limitationsAndPrivacy: [
      "No automatic filing: CyberX organizes your report and checklist, but never files complaints with Helpline 1930, cybercrime.gov.in, banks, or social platforms on your behalf.",
      storageMode === "account"
        ? "Account & private evidence storage: Your cases, assessment notes, and uploaded evidence files are stored privately under your signed-in CyberX account. Never store passwords, PINs, OTPs, or full card CVVs."
        : "Browser-local session storage: In this offline/local session, case data stays in this browser only and evidence files are stored as metadata only. Never store passwords, PINs, OTPs, or full card CVVs.",
      "Self-reported analysis only: CyberX uses deterministic rules on what you provide and cannot scan devices, query external systems, independently verify evidence, or calculate recovery probability percentages.",
    ],
  };
}

function buildEvidenceTraceabilityBreakdown(
  data: IntakeFormData,
  categoryTitle: string,
  specificPattern: string,
  missing: MissingReportField[],
  unconfirmed: { field: keyof IntakeFormData; label: string; value: string }[]
): EvidenceTraceabilityBreakdown {
  const confirmed = extractStructuredDetails(data);
  const confirmedFacts: string[] = [];
  const possibleImplications: string[] = [];
  const unknownsRequiringClarification: string[] = [];
  const externalChecksRequired: string[] = [];

  if (data.category) {
    confirmedFacts.push(
      `Broad category selected: ${categoryTitle}${
        specificPattern !== categoryTitle
          ? `; specific pattern: ${specificPattern}`
          : ""
      }.`
    );
  }
  if (data.description.trim()) {
    confirmedFacts.push(`User-reported account: "${data.description.trim()}"`);
  }
  for (const row of confirmed) {
    if (
      data.category === "online_harassment" &&
      row.field === "isOngoing" &&
      data.isOngoing === "ceased"
    ) {
      confirmedFacts.push(
        "Reported activity status: stopped for now (this confirms activity paused, not that any offending account/content was removed)."
      );
    } else {
      confirmedFacts.push(`${row.label}: ${row.value}.`);
    }
  }

  if (isImpersonationContext(data)) {
    const text = lowerDesc(data);
    possibleImplications.push(
      "Possible misuse of your name, photos, or public likeness on a lookalike profile.",
      "Possible confusion to contacts or followers if the profile remains visible."
    );
    for (const u of unconfirmed) {
      unknownsRequiringClarification.push(`Unconfirmed (${u.label}): ${u.value}`);
    }
    for (const m of missing) {
      unknownsRequiringClarification.push(`Unknown: ${m.label}.`);
    }
    if (
      !/(private\s+(?:photo|chat|message|info)|doxx|aadhaar|pan|phone\s*number|leaked)/i.test(
        text
      ) &&
      data.harassmentType !== "doxxing"
    ) {
      unknownsRequiringClarification.push(
        "Unknown: whether any private information beyond public profile details was exposed."
      );
    }
    if (data.category !== "account_compromise") {
      unknownsRequiringClarification.push(
        "Unknown: whether login credentials were compromised (impersonation on an external lookalike account does not by itself show account takeover)."
      );
    }
    const platformName =
      getConfirmedIdentifierValue(data.harassmentPlatform) || "The platform";
    externalChecksRequired.push(
      `${platformName}'s impersonation verification and profile-takedown review.`
    );
  } else {
    if (data.category === "financial_fraud" || isFinancialContextForData(data)) {
      possibleImplications.push(
        "Potential onward transfer risk until compromised payment instruments or mandates are reviewed and frozen."
      );
    } else if (data.category === "account_compromise") {
      possibleImplications.push(
        "Possible lateral access risk across connected apps or accounts sharing the same credentials or recovery email."
      );
    } else {
      possibleImplications.push(
        "Further impact depends on clarifying unconfirmed technical, account, or communication details."
      );
    }
    for (const u of unconfirmed) {
      unknownsRequiringClarification.push(`Unconfirmed (${u.label}): ${u.value}`);
    }
    for (const m of missing) {
      unknownsRequiringClarification.push(`Missing/unknown: ${m.label}.`);
    }
  }

  externalChecksRequired.push(
    "Attribution of unknown perpetrators (account-creation logs, caller KYC, IP logs, or beneficiary KYC) requires lawful requests by police or authorised authorities.",
    "Final applicability of statutory sections under BNS 2023 or IT Act 2000 must be evaluated by police officers or legal counsel based on admissible evidence.",
    data.category === "financial_fraud" || isFinancialContextForData(data)
      ? "Exact fund traceability and freeze/reversal feasibility depend on issuing and beneficiary bank/NPCI trail logs."
      : "Any content takedown, account restoration, or subscriber disclosure depends on official platform/Grievance Officer or law-enforcement review."
  );

  return {
    confirmedFacts,
    possibleImplications,
    unknownsRequiringClarification,
    externalChecksRequired,
  };
}

function confirmedClassificationReasoning(
  data: IntakeFormData,
  categoryTitle: string,
  specificPattern: string
): string {
  const details = extractStructuredDetails(data);
  const summaryFacts =
    details.length > 0
      ? details.map((d) => `${d.label}: ${d.value}`).join("; ")
      : "your incident description";

  if (
    data.category === "online_harassment" &&
    data.harassmentType === "impersonation"
  ) {
    return `Broad category: ${categoryTitle}. Specific pattern: ${specificPattern}. Fake-profile impersonation is grouped under the ${categoryTitle} intake category here based on your confirmed inputs (${summaryFacts}), without assuming harassment threats, extortion, fraud, or login compromise occurred.`;
  }

  return `Broad category: ${categoryTitle}. Specific pattern: ${specificPattern}. Matched using your selected category and confirmed details (${summaryFacts}); unconfirmed or suspected mentions are kept separate.`;
}

export function formatIntelligenceAssessmentText(
  data: IntakeFormData,
  options?: {
    protectionCompletedCount?: number;
    protectionTotalCount?: number;
    storageMode?: "account" | "local";
    evidenceFilesOverride?: AttachedEvidenceFile[];
    caseTitle?: string;
    reviewState?: IntelligenceReviewState;
  }
): string {
  const a = buildIncidentIntelligenceAssessment(data, options);
  const confirmed = extractStructuredDetails(data);
  const suspected = extractSuspectedDetails(data);
  const coreMissing = a.remainingUncertainties.missingFacts.filter(
    (m) => !m.isOptional && !m.isSkipped
  );
  const optionalOrSkippedMissing = a.remainingUncertainties.missingFacts.filter(
    (m) => m.isOptional || m.isSkipped
  );
  const relevantConsequences = a.consequences.filter(
    (c) => c.level !== "Not Currently Indicated"
  );
  const consequencesToDisplay =
    relevantConsequences.length > 0 ? relevantConsequences : a.consequences.slice(0, 2);
  const isFinancial = isFinancialContextForData(data);

  const lines: string[] = [
    "CYBERX — INCIDENT INTELLIGENCE & RECOVERY REPORT",
    "=================================================",
    `Case Title: ${a.caseTitle}`,
    `Category: ${a.categoryTitle}`,
    ...(a.classification.specificPattern !== a.categoryTitle
      ? [`Incident Pattern: ${a.classification.specificPattern}`]
      : []),
    `Generated: ${a.generatedAt}`,
    "",
    "1. IMMEDIATE ACTIONS",
    ...a.protectionPlan.recommendations.map(
      (r, idx) =>
        `${idx + 1}. [${r.priority}] ${r.title} — ${r.description}${
          r.officialLink ? ` (${r.officialLink.label}: ${r.officialLink.href})` : ""
        }`
    ),
    "",
    "2. WHAT HAPPENED",
    a.executiveSummary,
    "",
    "Recorded Incident Narrative:",
    data.description?.trim() || "No written narrative supplied yet.",
    ...(options?.reviewState?.executiveSummaryNote?.trim()
      ? ["", `Reviewer Note: ${options.reviewState.executiveSummaryNote.trim()}`]
      : []),
    "",
    "3. IMPORTANT INCIDENT DETAILS",
    "Confirmed Details:",
    ...(confirmed.length > 0
      ? confirmed.map((d) => `- ${d.label}: ${d.value}`)
      : ["- No confirmed structured details recorded yet."]),
    ...(a.remainingUncertainties.unconfirmedAnswers.length > 0 || suspected.length > 0
      ? [
          "",
          "Suspected or Unconfirmed Details:",
          ...a.remainingUncertainties.unconfirmedAnswers.map(
            (u) => `- ${u.label}: ${u.value}`
          ),
          ...suspected
            .filter(
              (s) =>
                !a.remainingUncertainties.unconfirmedAnswers.some(
                  (u) => u.value === s.value
                )
            )
            .map((s) => `- ${s.label}: ${s.value}`),
        ]
      : []),
    ...(coreMissing.length > 0 || optionalOrSkippedMissing.length > 0
      ? [
          "",
          "Still Missing:",
          ...coreMissing.map((m) => `- [Essential] ${m.label}`),
          ...optionalOrSkippedMissing.map(
            (m) => `- [${m.isSkipped ? "Skipped" : "Optional"}] ${m.label}`
          ),
        ]
      : []),
    "",
    "4. RISK & ASSESSMENT",
    `- Risk Severity: ${a.scoring.riskSeverity} — ${a.scoring.riskSummary}`,
    ...a.scoring.riskFactors.map((f) => `  * [${f.impact}] ${f.label}: ${f.reason}`),
    `- Classification Confidence: ${a.scoring.assessmentConfidence} — ${a.scoring.confidenceSummary}`,
    `- Information Completeness: ${a.scoring.informationCompleteness.level} — ${a.scoring.informationCompleteness.summary}`,
    `- Independent Verification: ${a.scoring.verificationStatus.label} — ${a.scoring.verificationStatus.note}`,
    `- Containment & Recovery Outlook: ${a.scoring.recoveryOutlook} — ${a.scoring.recoveryOutlookReasoning}`,
    ...a.scoring.favorableFactors.map((f) => `  * Supporting: ${f}`),
    ...a.scoring.practicalBarriers.map((b) => `  * Constraint: ${b}`),
    `- Assessment Method: ${a.scoring.methodologyAndLimitations}`,
    "",
    "5. PROTECTION PROGRESS",
    `- ${a.scoring.protectiveProgress.label}`,
    `- ${a.scoring.protectiveProgress.note}`,
    "",
    "6. EVIDENCE & SUPPORTING INFORMATION",
    `- Evidence Status: ${a.scoring.evidenceStatus.label} — ${a.scoring.evidenceStatus.note}`,
    "Attached Files:",
    ...a.evidenceAssessment.preservedItems.map((i) => `- ${i}`),
    ...(a.evidenceAssessment.recommendedAdditions.length > 0
      ? [
          "Recommended Supporting Records:",
          ...a.evidenceAssessment.recommendedAdditions.map((r) => `- ${r}`),
        ]
      : []),
    "",
    "7. OFFICIAL REPORTING & LEGAL INFORMATION",
    isFinancial
      ? "- Official Channels (Financial Incident): Call Helpline 1930 immediately and file a complaint at https://cybercrime.gov.in/. Report scam calls/SMS on https://sancharsaathi.gov.in/."
      : "- Official Channels: File your complaint independently at https://cybercrime.gov.in/. Report suspicious scam calls or SMS on https://sancharsaathi.gov.in/.",
    "Relevant Indian Legal Provisions (Conditional on Verified Facts):",
    ...a.legalContext.references.map(
      (l) =>
        `- ${l.instrument} — ${l.provision} (${l.effectiveOrDated}): ${l.summary} [Condition: ${l.applicabilityCondition}] [Source: ${l.officialSourceName} — ${l.officialSourceUrl}]`
    ),
    a.legalContext.disclaimer,
    "",
    "8. DETAILED TECHNICAL ANALYSIS",
    `Category: ${a.classification.primaryLabel} | Specific Pattern: ${a.classification.specificPattern}`,
    `Pattern Basis: ${a.classification.reasoning}`,
    `Scope Note: ${a.classification.uncertaintyNote}`,
    "",
    "Confirmed Facts:",
    ...a.evidenceTraceability.confirmedFacts.map((item) => `- ${item}`),
    "",
    "Possible Implications (Neutral — Not Proven Harm):",
    ...a.evidenceTraceability.possibleImplications.map((item) => `- ${item}`),
    ...(a.evidenceTraceability.unknownsRequiringClarification.length > 0
      ? [
          "",
          "Unknowns Requiring Clarification:",
          ...a.evidenceTraceability.unknownsRequiringClarification.map(
            (item) => `- ${item}`
          ),
        ]
      : []),
    "",
    "External Checks Requiring Platform or Authorities:",
    ...a.evidenceTraceability.externalChecksRequired.map((item) => `- ${item}`),
    "",
    "Timeline & Structured Reconstruction:",
    ...(a.reconstruction.knownEvents.length > 0
      ? a.reconstruction.knownEvents.map(
          (e) => `- [${e.sourceLabel}] ${e.stage}: ${e.statement}`
        )
      : ["- No timeline or structured events confirmed yet."]),
    "",
    "Analytical Hypotheses (Require Official Verification):",
    ...a.reconstruction.hypotheses.map(
      (h) => `- ${h.title}: ${h.rationale} (Check: ${h.verificationNeeded})`
    ),
    "",
    "Technical Attack Surface:",
    a.technicalImpact.summary,
    ...a.technicalImpact.vectors.map((v) => `- ${v}`),
    a.technicalImpact.forensicBoundary,
    "",
    "Potential Impact Areas:",
    ...consequencesToDisplay.map((c) => `- ${c.title} [${c.level}]: ${c.assessment}`),
    "",
    "Privacy & Storage Scope:",
    ...a.limitationsAndPrivacy.map((n) => `- ${n}`),
  ];

  if (options?.reviewState?.complainantContextNote?.trim()) {
    lines.push(
      "",
      "USER-ADDED ASSESSMENT CONTEXT NOTE:",
      options.reviewState.complainantContextNote.trim()
    );
  }

  return lines.join("\n");
}
