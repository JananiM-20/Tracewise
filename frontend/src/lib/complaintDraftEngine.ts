import {
  CaseFollowUp,
  ComplaintDraftRecord,
  ComplaintDraftSections,
  CyberXCase,
  SavedSupportEntry,
  makeProtectionKey,
} from "@/lib/caseSessionStore";
import {
  extractConfirmedObservedIndicators,
  extractSuspectedDetails,
  formatFieldValue,
  getCategoryMeta,
  getConfirmedFieldValue,
  getConfirmedIdentifierValue,
  isConversationalSentence,
  isFieldActiveForCategory,
  isFinancialContextForData,
  isUnconfirmedOptionValue,
} from "@/lib/discoveryEngine";
import { selectRelevantLegalReferences } from "@/lib/incidentIntelligenceEngine";
import { buildProtectionPlan } from "@/lib/protectionEngine";
import { IntakeFormData } from "@/types/intake";

export interface MissingFieldItem {
  id: string;
  sectionKey: keyof ComplaintDraftSections;
  label: string;
  status: "missing" | "unconfirmed";
  importance: "important" | "optional";
  guidance: string;
}

export interface ReadinessCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface DraftReadinessAssessment {
  checks: ReadinessCheckItem[];
  unresolvedMarkersCount: number;
  importantMissingCount: number;
  optionalMissingCount: number;
  sensitivePatternDetected: boolean;
  isReadyForExport: boolean;
}

export interface ComplaintSectionMeta {
  key: keyof ComplaintDraftSections;
  title: string;
  helper: string;
  rows: number;
}

export interface ComplaintGenerationContext {
  caseId?: string;
  protectionProgress?: Record<string, boolean>;
  savedSupport?: SavedSupportEntry[];
  followUps?: CaseFollowUp[];
}

export const ALL_COMPLAINT_SECTION_META: ComplaintSectionMeta[] = [
  {
    key: "recipientAuthority",
    title: "Addressee / Competent Authority",
    helper:
      "Formal recipient block for your local Cyber Crime Police Station / Station House Officer / Superintendent of Police.",
    rows: 4,
  },
  {
    key: "complainantDetails",
    title: "Complainant Particulars (Optional to Store)",
    helper:
      "Supply your contact particulars for official follow-up, or leave placeholders to complete offline after downloading PDF.",
    rows: 4,
  },
  {
    key: "subject",
    title: "Subject Line",
    helper: "Concise formal subject stating the nature of the cyber incident.",
    rows: 2,
  },
  {
    key: "incidentSummary",
    title: "Incident Summary (Confirmed Facts vs. Matters to Verify)",
    helper:
      "First-person factual narrative preserving your original statement verbatim alongside confirmed details and unconfirmed/suspected matters.",
    rows: 8,
  },
  {
    key: "chronologicalTimeline",
    title: "Chronology & Actions Already Taken",
    helper:
      "Chronological event sequence and containment/reporting actions already taken (bank freeze, helpline call, password reset, platform report).",
    rows: 6,
  },
  {
    key: "platformAccountDetails",
    title: "Platforms, Accounts & Identifiers",
    helper:
      "Bank, payment service, email/social handles, URLs, or suspect phone numbers involved. Never include passwords, PINs, OTPs, or CVVs.",
    rows: 4,
  },
  {
    key: "financialImpact",
    title: "Financial Details & Transaction Impact",
    helper:
      "Payment channel, debit status, approximate amount, and transaction reference (UTR/RRN) particulars.",
    rows: 4,
  },
  {
    key: "informationExposed",
    title: "Information / Credentials Potentially Exposed or Misused",
    helper:
      "Confirmed categories of personal, identity, or credential information affected (never secret values).",
    rows: 3,
  },
  {
    key: "evidenceAvailable",
    title: "Supporting Evidence & Annexures",
    helper:
      "Numbered list of Annexures preserved by you (uncropped screenshots, bank/UPI statements, URLs, call/SMS records).",
    rows: 5,
  },
  {
    key: "legalProvisions",
    title: "Statutory Context for Authority Verification",
    helper:
      "Conditional legal provisions presented strictly for official verification; never claims offences are established prior to inquiry.",
    rows: 5,
  },
  {
    key: "requestedAssistance",
    title: "Requested Assistance / Prayer",
    helper:
      "Incident-specific prayer requesting complaint registration, record preservation, takedown, or banking trace action.",
    rows: 5,
  },
  {
    key: "formalClosing",
    title: "Declaration, Date, Place & Signature",
    helper:
      "First-person declaration distinguishing confirmed facts from unverified matters, with date, place, and signature block.",
    rows: 5,
  },
];

// Keep alias for compatibility
export const COMPLAINT_SECTION_META = ALL_COMPLAINT_SECTION_META;

export function isFinancialComplaint(data: IntakeFormData): boolean {
  return isFinancialContextForData(data);
}

export function isExposureApplicable(data: IntakeFormData): boolean {
  if (
    data.category === "phishing" ||
    data.category === "identity_misuse" ||
    data.category === "account_compromise"
  ) {
    return true;
  }
  if (
    data.category === "online_harassment" &&
    (data.harassmentType === "doxxing" ||
      data.harassmentType === "impersonation")
  ) {
    return true;
  }
  return Boolean(!data.category && (data.infoShared || data.misusedInfoType));
}

export function getComplaintSectionsMeta(
  data: IntakeFormData,
  draft?: Pick<ComplaintDraftRecord, "editedFields" | "confirmedFields">
): ComplaintSectionMeta[] {
  const edited = new Set(draft?.editedFields ?? []);
  const includeFinancial =
    isFinancialComplaint(data) || edited.has("financialImpact");
  const includeExposure =
    isExposureApplicable(data) || edited.has("informationExposed");

  return ALL_COMPLAINT_SECTION_META.filter((meta) => {
    if (meta.key === "financialImpact") return includeFinancial;
    if (meta.key === "informationExposed") return includeExposure;
    return true;
  });
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatPaymentMethodDisplay(value?: string): string {
  if (!value) return "";
  const normalized = value.trim().toLowerCase();
  if (normalized === "upi") return "UPI";
  return formatFieldValue("paymentMethod", value);
}

function hasConfirmedCategoryFacts(data: IntakeFormData): boolean {
  const fields: (keyof IntakeFormData)[] = [
    "paymentMethod",
    "transactionOccurred",
    "approximateAmount",
    "linkOpened",
    "infoShared",
    "affectedService",
    "canAccessAccount",
    "unusualActivityObserved",
    "misusedInfoType",
    "misuseLocation",
    "harassmentPlatform",
    "harassmentType",
    "isOngoing",
    "otherClarification",
  ];
  return fields.some((f) => {
    if (!isFieldActiveForCategory(data.category, f)) return false;
    const raw = data[f];
    if (typeof raw !== "string") return false;
    if (f === "affectedService" || f === "harassmentPlatform") {
      return Boolean(getConfirmedIdentifierValue(raw));
    }
    return Boolean(getConfirmedFieldValue(raw));
  }) ||
    extractConfirmedObservedIndicators(data).length > 0 ||
    Boolean(getConfirmedFieldValue(data.suspectIdentifiers));
}

function buildConfirmedFactsList(data: IntakeFormData): string[] {
  const facts: string[] = [];
  const catTitle = getCategoryMeta(data.category)?.title;
  if (catTitle) {
    facts.push(`Reported incident category: ${catTitle}.`);
  }

  const datePart = getConfirmedFieldValue(data.approximateIncidentDate);
  const timePart = getConfirmedFieldValue(data.approximateIncidentTime);
  if (datePart || timePart) {
    const when = [datePart, timePart].filter(Boolean).join(" at ");
    facts.push(`Earliest noticed date/time: ${when}.`);
  }

  if (data.category === "financial_fraud") {
    if (data.paymentMethod && !isUnconfirmedOptionValue(data.paymentMethod)) {
      facts.push(
        `Payment instrument involved: ${formatPaymentMethodDisplay(data.paymentMethod)}.`
      );
    }
    const confirmedAmount = getConfirmedFieldValue(data.approximateAmount);
    if (data.transactionOccurred === "yes") {
      facts.push(
        confirmedAmount
          ? `Unauthorised monetary debit occurred (approximate amount: ${confirmedAmount}).`
          : "Unauthorised monetary debit occurred (exact amount pending bank statement verification)."
      );
    } else if (data.transactionOccurred === "no") {
      facts.push("No completed monetary debit observed as of this draft.");
    }
  } else if (data.category === "phishing") {
    if (data.linkOpened && !isUnconfirmedOptionValue(data.linkOpened)) {
      facts.push(
        `Suspicious link/attachment status: ${formatFieldValue("linkOpened", data.linkOpened)}.`
      );
    }
    if (data.infoShared && !isUnconfirmedOptionValue(data.infoShared)) {
      facts.push(
        `Information entered: ${formatFieldValue("infoShared", data.infoShared)}.`
      );
    }
  } else if (data.category === "account_compromise") {
    const confirmedService = getConfirmedIdentifierValue(data.affectedService);
    if (confirmedService) {
      facts.push(`Affected account/service: ${confirmedService}.`);
    }
    if (
      data.canAccessAccount &&
      !isUnconfirmedOptionValue(data.canAccessAccount)
    ) {
      facts.push(
        `Account access status: ${formatFieldValue("canAccessAccount", data.canAccessAccount)}.`
      );
    }
    if (
      data.unusualActivityObserved &&
      !isUnconfirmedOptionValue(data.unusualActivityObserved)
    ) {
      facts.push(
        `Observed security anomaly: ${formatFieldValue(
          "unusualActivityObserved",
          data.unusualActivityObserved
        )}.`
      );
    }
  } else if (data.category === "identity_misuse") {
    if (
      data.misusedInfoType &&
      !isUnconfirmedOptionValue(data.misusedInfoType)
    ) {
      facts.push(
        `Suspected misused ID/credential category: ${formatFieldValue(
          "misusedInfoType",
          data.misusedInfoType
        )}.`
      );
    }
    if (data.misuseLocation && !isUnconfirmedOptionValue(data.misuseLocation)) {
      facts.push(
        `Misuse detection point: ${formatFieldValue("misuseLocation", data.misuseLocation)}.`
      );
    }
  } else if (data.category === "online_harassment") {
    const confirmedPlatform = getConfirmedIdentifierValue(
      data.harassmentPlatform
    );
    if (confirmedPlatform) {
      facts.push(`Platform/channel involved: ${confirmedPlatform}.`);
    }
    if (data.harassmentType && !isUnconfirmedOptionValue(data.harassmentType)) {
      facts.push(
        `Reported conduct type: ${formatFieldValue("harassmentType", data.harassmentType)}.`
      );
    }
    if (data.isOngoing && !isUnconfirmedOptionValue(data.isOngoing)) {
      facts.push(
        `Activity status: ${formatFieldValue("isOngoing", data.isOngoing)}.`
      );
    }
  } else if (data.category === "other") {
    const confirmedOther = getConfirmedFieldValue(data.otherClarification);
    if (confirmedOther) {
      facts.push(`Additional clarification: ${confirmedOther}.`);
    }
  }

  const extraIndicators = extractConfirmedObservedIndicators(data).filter(
    (ind) =>
      ind.code !== data.unusualActivityObserved &&
      ind.code !== data.harassmentType
  );
  if (extraIndicators.length > 0) {
    facts.push(
      `Additional confirmed activity indicators: ${extraIndicators
        .map((i) => i.label)
        .join("; ")}.`
    );
  }

  const confirmedSuspectIds = getConfirmedFieldValue(data.suspectIdentifiers);
  if (confirmedSuspectIds) {
    facts.push(
      `User-reported external handles/URLs/contact identifiers (attribution pending official verification): ${confirmedSuspectIds}.`
    );
  }

  return facts;
}

function buildPendingOrSuspectedMatters(data: IntakeFormData): string[] {
  const pending: string[] = [];
  const lower = (data.description ?? "").toLowerCase();

  if (/(claim|pretend|impersonat|fake|spoof|unknown)/i.test(lower)) {
    pending.push(
      "True identity and technical origin of the suspected caller, sender, or impersonating account remain unverified and require official tracing."
    );
  } else {
    pending.push(
      "Identity and technical attribution of the person(s) behind this incident remain unknown pending official verification of logs."
    );
  }

  if (
    isFieldActiveForCategory(data.category, "transactionOccurred") &&
    isUnconfirmedOptionValue(data.transactionOccurred)
  ) {
    pending.push(
      "Whether any funds left the account has not yet been confirmed against a bank/UPI statement."
    );
  }
  if (
    isFieldActiveForCategory(data.category, "paymentMethod") &&
    isUnconfirmedOptionValue(data.paymentMethod)
  ) {
    pending.push("Exact payment rail/channel used remains unconfirmed.");
  }
  if (
    isFieldActiveForCategory(data.category, "linkOpened") &&
    isUnconfirmedOptionValue(data.linkOpened)
  ) {
    pending.push("Whether the deceptive link/attachment was opened remains unconfirmed.");
  }
  if (
    isFieldActiveForCategory(data.category, "infoShared") &&
    isUnconfirmedOptionValue(data.infoShared)
  ) {
    pending.push(
      "Whether credentials, personal data, or financial fields were captured remains unconfirmed."
    );
  }
  if (
    isFieldActiveForCategory(data.category, "canAccessAccount") &&
    isUnconfirmedOptionValue(data.canAccessAccount)
  ) {
    pending.push("Current sign-in / lockout state of the account remains to be verified.");
  }
  if (
    isFieldActiveForCategory(data.category, "misusedInfoType") &&
    isUnconfirmedOptionValue(data.misusedInfoType)
  ) {
    pending.push("Specific identity document category misused remains unconfirmed.");
  }
  if (
    isFieldActiveForCategory(data.category, "isOngoing") &&
    isUnconfirmedOptionValue(data.isOngoing)
  ) {
    pending.push("Whether harassing contact or impersonation remains active is unconfirmed.");
  }

  if (
    isUnconfirmedOptionValue(data.approximateIncidentDate) ||
    isUnconfirmedOptionValue(data.approximateIncidentTime)
  ) {
    pending.push("Exact date or time when the incident was first noticed remains unconfirmed.");
  }
  if (
    isFieldActiveForCategory(data.category, "approximateAmount") &&
    isUnconfirmedOptionValue(data.approximateAmount)
  ) {
    pending.push("Exact monetary amount involved remains unconfirmed pending statement review.");
  }
  if (
    isFieldActiveForCategory(data.category, "affectedService") &&
    (isUnconfirmedOptionValue(data.affectedService) ||
      isConversationalSentence(data.affectedService))
  ) {
    pending.push("Affected account or service identifier remains to be confirmed concisely.");
  }
  if (
    isFieldActiveForCategory(data.category, "harassmentPlatform") &&
    (isUnconfirmedOptionValue(data.harassmentPlatform) ||
      isConversationalSentence(data.harassmentPlatform))
  ) {
    pending.push("Platform or messaging app identifier remains to be confirmed concisely.");
  }

  if (isUnconfirmedOptionValue(data.suspectIdentifiers)) {
    pending.push("External suspect handles, URLs, or contact identifiers remain unconfirmed.");
  }

  for (const suspected of extractSuspectedDetails(data)) {
    pending.push(
      `Suspected / unverified detail pending official verification (${suspected.label}): "${suspected.value}".`
    );
  }

  return pending;
}

function buildActionsAlreadyTakenLines(
  data: IntakeFormData,
  context?: ComplaintGenerationContext
): string[] {
  const actions: string[] = [];
  const seen = new Set<string>();
  const addAction = (line: string) => {
    const trimmed = line.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      actions.push(`- ${trimmed}`);
    }
  };

  const caseId = context?.caseId;
  if (context?.protectionProgress && caseId) {
    const plan = buildProtectionPlan(data);
    for (const rec of plan.recommendations) {
      const key = makeProtectionKey(caseId, rec.id);
      if (context.protectionProgress[key]) {
        addAction(`Containment step completed: ${rec.title}`);
      }
    }
  }

  if (Array.isArray(context?.savedSupport) && caseId) {
    for (const entry of context.savedSupport) {
      if (entry.caseId !== caseId) continue;
      if (entry.status === "Contacted" || entry.status === "No Longer Needed") {
        const notePart = entry.notes?.trim() ? ` (${entry.notes.trim()})` : "";
        addAction(`${entry.status}: ${entry.title}${notePart}`);
      }
    }
  }

  if (Array.isArray(context?.followUps) && caseId) {
    for (const fu of context.followUps) {
      if (fu.caseId !== caseId) continue;
      if (fu.status === "Completed" || fu.status === "In Progress") {
        addAction(`${fu.status} follow-up: ${fu.title}`);
      }
    }
  }

  return actions;
}

function buildChronologyAndActions(
  data: IntakeFormData,
  context?: ComplaintGenerationContext
): string {
  const timelineLines: string[] = [];
  const datePart = getConfirmedFieldValue(data.approximateIncidentDate);
  const timePart = getConfirmedFieldValue(data.approximateIncidentTime);

  if (datePart || timePart) {
    const when = [datePart, timePart].filter(Boolean).join(" at ");
    timelineLines.push(`1. Initial discovery: On or around ${when}, I first observed the incident.`);
  } else {
    timelineLines.push(
      "1. Initial discovery: [To confirm: Exact date and time from call logs, SMS/email alerts, or platform activity]."
    );
  }

  if (data.category === "financial_fraud") {
    if (data.transactionOccurred === "yes") {
      timelineLines.push(
        "2. Transaction event: An unauthorised financial debit occurred following the reported contact/inducement."
      );
    } else if (data.transactionOccurred === "no") {
      timelineLines.push(
        "2. Attempted target: No completed debit occurred on my statement as of this filing."
      );
    } else {
      timelineLines.push(
        "2. Transaction status: [To confirm: Exact debit date/time from bank/UPI statement, if any]."
      );
    }
  } else if (data.category === "phishing") {
    if (data.linkOpened === "yes") {
      timelineLines.push(
        "2. Link interaction: I opened the suspicious URL/attachment before recognising the risk."
      );
    } else if (data.linkOpened === "no") {
      timelineLines.push(
        "2. Non-interaction: I did not open the suspicious link/attachment and retained the sender details."
      );
    } else {
      timelineLines.push(
        "2. Link interaction: [To confirm: Whether the suspicious link or file was opened and at what time]."
      );
    }
  } else if (data.category === "account_compromise") {
    if (data.canAccessAccount && !isUnconfirmedOptionValue(data.canAccessAccount)) {
      timelineLines.push(
        `2. Access check: When verifying my account, access status was: ${formatFieldValue(
          "canAccessAccount",
          data.canAccessAccount
        ).toLowerCase()}.`
      );
    } else {
      timelineLines.push(
        "2. Access check: [To confirm: When account lock/unusual activity was first detected]."
      );
    }
  } else if (data.category === "identity_misuse") {
    if (data.misuseLocation && !isUnconfirmedOptionValue(data.misuseLocation)) {
      timelineLines.push(
        `2. Misuse notice: Unauthorised identity activity surfaced via ${formatFieldValue(
          "misuseLocation",
          data.misuseLocation
        ).toLowerCase()}.`
      );
    } else {
      timelineLines.push(
        "2. Misuse notice: [To confirm: When and how the credit, loan, telecom, or tax alert was noticed]."
      );
    }
  } else if (data.category === "online_harassment") {
    if (data.isOngoing === "yes_active") {
      timelineLines.push(
        "2. Continuation: Unwanted contact, threats, or impersonation remains ongoing."
      );
    } else if (data.isOngoing === "ceased") {
      timelineLines.push(
        "2. Current status: Unwanted contact appears to have paused after initial events, though prior records are preserved."
      );
    } else {
      timelineLines.push(
        "2. Current status: [To confirm: Whether harassing messages or fake account activity continued]."
      );
    }
  }

  const stepNum = timelineLines.length + 1;
  if (Array.isArray(data.evidenceFiles) && data.evidenceFiles.length > 0) {
    timelineLines.push(
      `${stepNum}. Evidence preservation: Retained ${data.evidenceFiles.length} supporting record(s) for official inspection.`
    );
  } else {
    timelineLines.push(
      `${stepNum}. Record review: Prepared this complaint summary for official filing ([To confirm: Date/time evidence was backed up]).`
    );
  }

  const actionsTaken = buildActionsAlreadyTakenLines(data, context);
  const defaultActionPlaceholder = isFinancialComplaint(data)
    ? "No prior containment or reporting steps logged yet in CyberX. [To confirm: Note any bank dispute/freeze ticket, Helpline 1930 acknowledgement, or channel block submitted.]"
    : "No prior containment or reporting steps logged yet in CyberX. [To confirm: Note any password/2FA reset, platform abuse report, or institution alert submitted.]";
  const actionsBlock =
    actionsTaken.length > 0
      ? `Actions Already Taken:\n${actionsTaken.join("\n")}`
      : `Actions Already Taken:\n${defaultActionPlaceholder}`;

  return `Chronological Sequence:\n${timelineLines.join("\n")}\n\n${actionsBlock}`;
}

function buildQualifiedLegalProvisions(data: IntakeFormData): string {
  const cleanedDesc = (data.description ?? "").trim();
  const hasBaselineFacts =
    cleanedDesc.length >= 10 &&
    (Boolean(data.category) || hasConfirmedCategoryFacts(data));

  if (!hasBaselineFacts) {
    return [
      "No specific statutory provision is proposed at this stage because material incident facts remain incomplete or unconfirmed.",
      "Upon official inquiry and verification of primary bank, telecom, or platform records, the Investigating Authority will determine applicable provisions under Indian law.",
    ].join("\n");
  }

  const rawRefs = selectRelevantLegalReferences(data);
  const filteredRefs = rawRefs.filter((ref) => {
    if (
      ref.id === "it-66c" &&
      data.category === "phishing" &&
      data.infoShared === "none"
    ) {
      return false;
    }
    if (
      ref.id === "rbi-2017" &&
      data.category === "financial_fraud" &&
      data.transactionOccurred === "no"
    ) {
      return false;
    }
    return true;
  });

  if (filteredRefs.length === 0) {
    return [
      "Statutory classification depends on official verification of transaction, telecom, and platform logs by the Investigating Authority.",
      "No legal offence or applicability is asserted prior to inquiry.",
    ].join("\n");
  }

  const statutoryLines = filteredRefs.map(
    (ref) =>
      `- ${ref.instrument}, ${ref.provision} (${ref.effectiveOrDated}): ${ref.applicabilityCondition}`
  );

  return [
    "Subject strictly to official verification of primary logs and facts by the Investigating Authority, the Hon'ble Authority may consider whether the following provisions are relevant:",
    ...statutoryLines,
    "Disclaimer: These conditional references are provided solely for preliminary consideration and do not constitute legal advice, assert an offence, or substitute for police/judicial determination.",
  ].join("\n");
}

function buildTailoredRequestedAssistance(data: IntakeFormData): string {
  if (isFinancialComplaint(data)) {
    return [
      "In view of the facts submitted above, I respectfully request that your office:",
      "1. Register and acknowledge this complaint for inquiry into the reported financial fraud/attempted debit;",
      "2. Initiate urgent preservation and lien/freeze requests regarding beneficiary account(s), wallet trails, UTR/RRN transaction records, and telecom/IP logs where applicable; and",
      "3. Provide the complaint acknowledgement / NCRP reference details required for my bank dispute escalation.",
    ].join("\n");
  }

  if (data.category === "phishing") {
    return [
      "In view of the facts submitted above, I respectfully request that your office:",
      "1. Register and acknowledge this complaint regarding the deceptive link/message targeting my information;",
      "2. Coordinate preservation of domain registration/hosting logs, sender telecom/SMS headers, and any suspicious access records; and",
      data.infoShared && data.infoShared !== "none"
        ? "3. Advise on blocking/takedown of the phishing infrastructure and investigation into potential misuse of exposed particulars."
        : "3. Direct blocking/takedown of the phishing URL/sender to prevent wider targeting.",
    ].join("\n");
  }

  if (data.category === "account_compromise") {
    return [
      "In view of the facts submitted above, I respectfully request that your office:",
      "1. Register and acknowledge this complaint regarding unauthorised access to my account;",
      "2. Issue preservation requests to the platform/intermediary for login IP addresses, device fingerprints, and recovery/MFA change logs prior to retention expiry; and",
      "3. Take lawful action against the person(s) responsible upon technical verification.",
    ].join("\n");
  }

  if (data.category === "online_harassment") {
    if (data.harassmentType === "impersonation") {
      return [
        "In view of the facts submitted above, I respectfully request that your office:",
        "1. Register and acknowledge this complaint regarding impersonation using my name, identity, or likeness;",
        "2. Issue intermediary preservation and takedown directions for the impersonating profile/handle along with subscriber/IP records; and",
        "3. Take appropriate lawful action to halt ongoing misuse and protect against misrepresentation.",
      ].join("\n");
    }
    if (data.harassmentType === "doxxing") {
      return [
        "In view of the facts submitted above, I respectfully request that your office:",
        "1. Register and acknowledge this complaint regarding unauthorised publication of my private contact/personal details;",
        "2. Direct urgent removal/blocking of the exposed personal data and preserve uploader account/IP records; and",
        "3. Take appropriate protective and lawful action against those responsible.",
      ].join("\n");
    }
    return [
      "In view of the facts submitted above, I respectfully request that your office:",
      "1. Register and acknowledge this complaint regarding online harassment/intimidation and threats;",
      "2. Preserve platform/telecom subscriber and IP records to identify the sender(s) and restrict offending accounts; and",
      "3. Take necessary protective and lawful action.",
    ].join("\n");
  }

  if (data.category === "identity_misuse") {
    return [
      "In view of the facts submitted above, I respectfully request that your office:",
      "1. Register and acknowledge this complaint regarding unauthorised use of my identity particulars;",
      "2. Provide an official complaint acknowledgement to help me dispute unauthorised SIMs, loans, credit enquiries, or filings with the institutions concerned; and",
      "3. Preserve KYC/onboarding audit trails and conduct lawful inquiry.",
    ].join("\n");
  }

  return [
    "In view of the facts submitted above, I respectfully request that your office:",
    "1. Register and acknowledge this formal cybercrime complaint;",
    "2. Issue timely preservation requests for relevant digital, telecom, and platform logs; and",
    "3. Conduct necessary inquiry and take appropriate action under law.",
  ].join("\n");
}

/**
 * Generates formal, incident-specific first-person complaint sections strictly
 * from confirmed facts, recorded actions, and explicit verification markers.
 * Never fabricates names, dates, amounts, evidence, or legal conclusions.
 */
export function generateComplaintSections(
  data: IntakeFormData,
  context?: ComplaintGenerationContext
): ComplaintDraftSections {
  const categoryTitle =
    getCategoryMeta(data.category)?.title || "Cybercrime Incident";
  const cleanedDescription = (data.description ?? "").trim();

  // 1. Addressee
  const recipientAuthority = [
    "To,",
    "The Officer-in-Charge / Station House Officer,",
    "Cyber Crime Police Station / Concerned Police Authority,",
    "[To confirm: City / District, State & Police Jurisdiction]",
  ].join("\n");

  // 2. Complainant Details (never invented)
  const complainantDetails = [
    "Name: [To confirm: Your Full Legal Name]",
    "Mobile Number: [To confirm: Active Mobile Number]",
    "Email Address: [To confirm: Email Address]",
    "Address: [To confirm: Current Residential / Correspondence Address]",
  ].join("\n");

  // 3. Subject
  let subjectQualifier = "";
  const confirmedService = getConfirmedIdentifierValue(data.affectedService);
  const confirmedHarassmentPlatform = getConfirmedIdentifierValue(
    data.harassmentPlatform
  );
  if (data.category === "account_compromise" && confirmedService) {
    subjectQualifier = ` involving ${confirmedService}`;
  } else if (
    data.category === "online_harassment" &&
    confirmedHarassmentPlatform
  ) {
    subjectQualifier = ` on ${confirmedHarassmentPlatform}`;
  } else if (
    data.category === "financial_fraud" &&
    data.paymentMethod &&
    !isUnconfirmedOptionValue(data.paymentMethod)
  ) {
    subjectQualifier = ` via ${formatPaymentMethodDisplay(data.paymentMethod)}`;
  } else if (
    data.category === "identity_misuse" &&
    data.misuseLocation &&
    !isUnconfirmedOptionValue(data.misuseLocation)
  ) {
    subjectQualifier = ` (${formatFieldValue("misuseLocation", data.misuseLocation)})`;
  }
  const subject = `Subject: Formal Complaint regarding ${categoryTitle}${subjectQualifier} — Request for Inquiry and Record Preservation`;

  // 4. Incident Summary (Narrative + Confirmed Facts + Suspicions/Pending)
  const openingSentence = `Respected Sir/Madam,\n\nI respectfully submit this formal complaint regarding a ${categoryTitle.toLowerCase()} incident experienced by me, stating confirmed facts separately from matters requiring official investigation.`;

  const narrativeBlock =
    cleanedDescription.length > 0
      ? `\n\nFactual Narrative Supplied by Me:\n${cleanedDescription}`
      : `\n\nFactual Narrative Supplied by Me:\n[Missing: Please state in first person exactly what occurred, how contact/access happened, and what you observed.]`;

  const confirmedFacts = buildConfirmedFactsList(data);
  const confirmedBlock =
    confirmedFacts.length > 0
      ? `\n\nConfirmed Incident Facts:\n${confirmedFacts.map((f) => `- ${f}`).join("\n")}`
      : "";

  const pendingMatters = buildPendingOrSuspectedMatters(data);
  const pendingBlock = `\n\nSuspicions & Matters Pending Official Verification:\n${pendingMatters
    .map((p) => `- ${p}`)
    .join("\n")}`;

  const incidentSummary = `${openingSentence}${narrativeBlock}${confirmedBlock}${pendingBlock}`;

  // 5. Chronology & Actions Already Taken
  const chronologicalTimeline = buildChronologyAndActions(data, context);

  // 6. Platforms & Identifiers
  const channelDetails: string[] = [];
  if (data.category === "financial_fraud") {
    if (data.paymentMethod && !isUnconfirmedOptionValue(data.paymentMethod)) {
      channelDetails.push(
        `Payment rail reported: ${formatPaymentMethodDisplay(data.paymentMethod)}.`
      );
    }
    channelDetails.push(
      "Bank / Wallet & Suspect Identifiers: [To confirm: Bank/App Name, Masked Account/Card Last 4 Digits, Suspect Caller Number or UPI Handle — never enter PINs, OTPs, or passwords]."
    );
  } else if (data.category === "account_compromise") {
    if (confirmedService) {
      channelDetails.push(`Affected service/platform: ${confirmedService}.`);
    } else {
      channelDetails.push(
        "Affected service/platform: [To confirm: Email, Social, or Account Service Name]."
      );
    }
    if (
      data.unusualActivityObserved &&
      !isUnconfirmedOptionValue(data.unusualActivityObserved)
    ) {
      channelDetails.push(
        `Observed anomaly: ${formatFieldValue(
          "unusualActivityObserved",
          data.unusualActivityObserved
        )}.`
      );
    }
    const extraCompromiseIndicators = extractConfirmedObservedIndicators(data).filter(
      (i) => i.code !== data.unusualActivityObserved
    );
    if (extraCompromiseIndicators.length > 0) {
      channelDetails.push(
        `Additional indicators observed: ${extraCompromiseIndicators
          .map((i) => i.label)
          .join("; ")}.`
      );
    }
    channelDetails.push(
      "Account Handle / Registered Email (no password): [To confirm: Username / Email / Phone on account]."
    );
  } else if (data.category === "online_harassment") {
    if (confirmedHarassmentPlatform) {
      channelDetails.push(`Platform/App involved: ${confirmedHarassmentPlatform}.`);
    } else {
      channelDetails.push(
        "Platform/App involved: [To confirm: Platform or Messaging App Name]."
      );
    }
    if (data.harassmentType && !isUnconfirmedOptionValue(data.harassmentType)) {
      channelDetails.push(
        `Conduct category: ${formatFieldValue("harassmentType", data.harassmentType)}.`
      );
    }
    const extraHarassmentIndicators = extractConfirmedObservedIndicators(data).filter(
      (i) => i.code !== data.harassmentType
    );
    if (extraHarassmentIndicators.length > 0) {
      channelDetails.push(
        `Additional confirmed conduct indicators: ${extraHarassmentIndicators
          .map((i) => i.label)
          .join("; ")}.`
      );
    }
    channelDetails.push(
      "Perpetrator Handle / Profile URL / Number: [To confirm: Exact offending URL, username, or caller ID]."
    );
  } else if (data.category === "phishing") {
    channelDetails.push(
      "Suspicious Sender & Deceptive URL: [To confirm: Sender Number/Email/Handle and exact phishing URL observed]."
    );
  } else if (data.category === "identity_misuse") {
    if (data.misuseLocation && !isUnconfirmedOptionValue(data.misuseLocation)) {
      channelDetails.push(
        `Platform / Institution where misuse appeared: ${formatFieldValue(
          "misuseLocation",
          data.misuseLocation
        )}.`
      );
    }
    channelDetails.push(
      "Institution / Bureau / Telecom Reference: [To confirm: Lender, Bureau, Telecom Operator, or Reference ID]."
    );
  } else {
    channelDetails.push(
      "Affected Platform / Sender Identifier: [To confirm: Service Name, URL, Phone, or Handle]."
    );
  }
  const confirmedSuspectIds = getConfirmedFieldValue(data.suspectIdentifiers);
  if (confirmedSuspectIds) {
    channelDetails.push(
      `User-reported external handle / URL / contact identifier (attribution unverified): ${confirmedSuspectIds}.`
    );
  }
  const platformAccountDetails = channelDetails.join("\n");

  // 7. Financial Details (when applicable)
  let financialImpact = "";
  if (isFinancialComplaint(data)) {
    const finLines: string[] = [];
    if (data.category === "phishing" && data.infoShared === "financial") {
      finLines.push(
        "Financial or card/UPI credentials were reportedly entered on a deceptive phishing page."
      );
    } else if (data.category === "other" && data.transactionOccurred === "yes") {
      finLines.push(
        "A demand for money or extortion payment was reported in connection with this incident."
      );
    } else if (data.transactionOccurred === "yes") {
      const confirmedAmount = getConfirmedFieldValue(data.approximateAmount);
      finLines.push(
        confirmedAmount
          ? `Confirmed unauthorised debit of approximately ${confirmedAmount} from my account.`
          : "Unauthorised monetary debit occurred; exact amount to be confirmed: [To confirm: Exact INR Amount from Bank Statement]."
      );
    } else if (data.transactionOccurred === "no") {
      finLines.push(
        "No completed monetary debit observed so far; reporting attempted financial targeting."
      );
    } else {
      finLines.push(
        "Financial impact status under verification: [To confirm: Confirm whether any amount left the account and exact INR value]."
      );
    }

    finLines.push(
      "Transaction Reference (UTR / RRN / Dispute ID): [To confirm: 12-digit UTR / Bank Dispute Reference Number, if applicable]."
    );
    financialImpact = finLines.join("\n");
  }

  // 8. Information Exposed (when applicable)
  let informationExposed = "";
  if (isExposureApplicable(data)) {
    if (data.category === "phishing") {
      if (data.infoShared === "none") {
        informationExposed =
          "Closed the suspicious link/page before submitting credentials or payment details; preserving record of the phishing attempt.";
      } else if (
        data.infoShared &&
        !isUnconfirmedOptionValue(data.infoShared)
      ) {
        informationExposed = `Information category entered: ${formatFieldValue(
          "infoShared",
          data.infoShared
        )} (actual secrets excluded for security).`;
      } else {
        informationExposed =
          "Data exposure status under review: [To confirm: Specify whether credentials, personal info, or card details were entered without writing secret values].";
      }
    } else if (data.category === "identity_misuse") {
      if (
        data.misusedInfoType &&
        !isUnconfirmedOptionValue(data.misusedInfoType)
      ) {
        informationExposed = `Identity category believed misused: ${formatFieldValue(
          "misusedInfoType",
          data.misusedInfoType
        )} (full document numbers masked until official verification).`;
      } else {
        informationExposed =
          "Identity document category: [To confirm: Masked PAN / Aadhaar / Passport / Card Reference without writing full digits].";
      }
    } else if (data.category === "account_compromise") {
      informationExposed = `Unauthorised access to ${
        confirmedService || "the affected account"
      } may expose stored messages, contacts, recovery options, or linked services.`;
    } else if (data.category === "online_harassment") {
      informationExposed =
        data.harassmentType === "doxxing"
          ? "Private personal information or contact details appear published/shared without authorisation."
          : "My name, profile likeness, or public identity appears replicated without consent for impersonation.";
    } else {
      informationExposed =
        "Potentially affected data category: [To confirm: Specify affected personal details without entering passwords or OTPs].";
    }
  }

  // 9. Evidence References & Optional Annexures
  let evidenceAvailable = "";
  if (Array.isArray(data.evidenceFiles) && data.evidenceFiles.length > 0) {
    const annexList = data.evidenceFiles
      .map((file, idx) => {
        const letter = String.fromCharCode(65 + idx);
        const statusLabel =
          file.storageStatus === "uploaded"
            ? "stored in private account evidence vault"
            : "local reference preserved";
        const hashPart = file.sha256Checksum
          ? `, SHA-256: ${file.sha256Checksum.slice(0, 12)}...`
          : "";
        return `Annexure-${letter}: ${file.name} (${
          file.type || "file"
        }, ${formatSize(file.size)}, ${statusLabel}${hashPart})`;
      })
      .join("\n");
    evidenceAvailable = `I have preserved the following supporting records for production before the Investigating Officer:\n${annexList}`;
  } else {
    evidenceAvailable = isFinancialComplaint(data)
      ? "I am preserving relevant digital and transaction records (uncropped screenshots, call logs, bank SMS/alerts, and transaction references) to produce as labeled Annexures: [To confirm: List the specific screenshots, UTR statements, or call logs held by you]."
      : "I am preserving relevant digital records (uncropped screenshots, suspicious URLs, message/email headers, and platform/security alerts) to produce as labeled Annexures: [To confirm: List the specific screenshots, URLs, or headers held by you].";
  }

  // 10. Conditional Legal Provisions
  const legalProvisions = buildQualifiedLegalProvisions(data);

  // 11. Requested Assistance
  const requestedAssistance = buildTailoredRequestedAssistance(data);

  // 12. Declaration & Signature Block
  const formalClosing = [
    "Declaration: I hereby declare that the facts stated above are true and accurate to the best of my personal knowledge and belief, and that unconfirmed matters or suspicions requiring official investigation have been clearly identified.",
    "",
    "Yours faithfully,",
    "",
    "Signature: ____________________________",
    "Name: [To confirm: Your Full Legal Name]",
    "Place: [To confirm: City / District]",
    "Date: [To confirm: DD/MM/YYYY of Submission]",
  ].join("\n");

  return {
    recipientAuthority,
    complainantDetails,
    subject,
    incidentSummary,
    chronologicalTimeline,
    platformAccountDetails,
    financialImpact,
    informationExposed,
    evidenceAvailable,
    legalProvisions,
    requestedAssistance,
    formalClosing,
  };
}

export function createInitialDraftRecord(
  caseItem: CyberXCase,
  context?: ComplaintGenerationContext
): ComplaintDraftRecord {
  const mergedContext: ComplaintGenerationContext = {
    caseId: context?.caseId ?? caseItem.id,
    ...context,
  };
  const generated = generateComplaintSections(caseItem.data, mergedContext);
  return {
    caseId: caseItem.id,
    status: "Draft",
    sections: { ...generated },
    generatedSections: { ...generated },
    confirmedFields: [],
    editedFields: [],
    lastSavedAt: new Date().toISOString(),
  };
}

export function reconcileDraftRecord(
  caseItem: CyberXCase,
  savedDraft?: ComplaintDraftRecord,
  context?: ComplaintGenerationContext
): ComplaintDraftRecord {
  const mergedContext: ComplaintGenerationContext = {
    caseId: context?.caseId ?? caseItem.id,
    ...context,
  };
  if (
    !savedDraft ||
    typeof savedDraft !== "object" ||
    !savedDraft.sections ||
    typeof savedDraft.sections !== "object"
  ) {
    return createInitialDraftRecord(caseItem, mergedContext);
  }

  const freshGenerated = generateComplaintSections(caseItem.data, mergedContext);
  const confirmedFields = Array.isArray(savedDraft.confirmedFields)
    ? savedDraft.confirmedFields
    : [];
  const editedFields = Array.isArray(savedDraft.editedFields)
    ? savedDraft.editedFields
    : [];
  const prevGenerated =
    savedDraft.generatedSections &&
    typeof savedDraft.generatedSections === "object"
      ? savedDraft.generatedSections
      : freshGenerated;

  let changed =
    !Array.isArray(savedDraft.confirmedFields) ||
    !Array.isArray(savedDraft.editedFields) ||
    !savedDraft.generatedSections;

  const nextSections: ComplaintDraftSections = {
    ...freshGenerated,
    ...savedDraft.sections,
  };
  const nextGenerated: ComplaintDraftSections = {
    ...freshGenerated,
    ...prevGenerated,
  };

  for (const { key } of ALL_COMPLAINT_SECTION_META) {
    const userTouched =
      editedFields.includes(key) || confirmedFields.includes(key);
    const freshVal = freshGenerated[key];
    const currentVal = savedDraft.sections[key];

    if (!userTouched) {
      if (currentVal !== freshVal || prevGenerated[key] !== freshVal) {
        nextSections[key] = freshVal;
        nextGenerated[key] = freshVal;
        changed = true;
      }
    } else if (typeof currentVal !== "string") {
      nextSections[key] = freshVal;
      changed = true;
    }
  }

  if (!changed) {
    return savedDraft;
  }

  return {
    ...savedDraft,
    caseId: caseItem.id,
    status: savedDraft.status || "Draft",
    sections: nextSections,
    generatedSections: nextGenerated,
    confirmedFields,
    editedFields,
    lastSavedAt: savedDraft.lastSavedAt || new Date().toISOString(),
  };
}

export function getChangedSourceSections(
  caseItem: CyberXCase,
  draft: ComplaintDraftRecord,
  context?: ComplaintGenerationContext
): (keyof ComplaintDraftSections)[] {
  const mergedContext: ComplaintGenerationContext = {
    caseId: context?.caseId ?? caseItem.id,
    ...context,
  };
  const freshGenerated = generateComplaintSections(caseItem.data, mergedContext);
  const activeKeys = new Set(
    getComplaintSectionsMeta(caseItem.data, draft).map((m) => m.key)
  );
  const touched = new Set([
    ...(draft.editedFields ?? []),
    ...(draft.confirmedFields ?? []),
  ]);

  const changed: (keyof ComplaintDraftSections)[] = [];
  for (const key of touched) {
    if (!activeKeys.has(key)) continue;
    if (draft.generatedSections?.[key] !== freshGenerated[key]) {
      changed.push(key);
    }
  }
  return changed;
}

export function detectMissingOrUnconfirmed(
  data: IntakeFormData,
  sections: ComplaintDraftSections,
  draft?: Pick<ComplaintDraftRecord, "editedFields" | "confirmedFields">
): MissingFieldItem[] {
  const items: MissingFieldItem[] = [];
  const activeKeys = new Set(
    getComplaintSectionsMeta(data, draft).map((m) => m.key)
  );

  if (!data.description?.trim()) {
    items.push({
      id: "miss-description",
      sectionKey: "incidentSummary",
      label: "Factual incident narrative",
      status: "missing",
      importance: "important",
      guidance: "Describe what occurred in neutral, first-person terms.",
    });
  }

  if (!getConfirmedFieldValue(data.approximateIncidentDate)) {
    const hasUncertainDate = isUnconfirmedOptionValue(
      data.approximateIncidentDate
    );
    items.push({
      id: "miss-date",
      sectionKey: "chronologicalTimeline",
      label: "Approximate incident date",
      status: hasUncertainDate ? "unconfirmed" : "missing",
      importance: "important",
      guidance:
        "Check SMS/email alerts or bank history for when you first noticed the incident.",
    });
  }

  if (data.category === "financial_fraud" && activeKeys.has("financialImpact")) {
    if (!data.paymentMethod || isUnconfirmedOptionValue(data.paymentMethod)) {
      items.push({
        id: "miss-payment-method",
        sectionKey: "platformAccountDetails",
        label: "Payment rail (UPI, card, bank transfer)",
        status: "unconfirmed",
        importance: "important",
        guidance:
          "Confirm whether UPI, bank transfer, or card was involved from your app or statement.",
      });
    }
    if (
      !data.transactionOccurred ||
      isUnconfirmedOptionValue(data.transactionOccurred)
    ) {
      items.push({
        id: "miss-tx-occurred",
        sectionKey: "financialImpact",
        label: "Whether funds left the account",
        status: "unconfirmed",
        importance: "important",
        guidance: "Confirm recent balance/statement debits before submitting.",
      });
    }
    const confirmedAmount = getConfirmedFieldValue(data.approximateAmount);
    if (
      data.transactionOccurred !== "no" &&
      (!confirmedAmount ||
        /\[To confirm:.*UTR/i.test(sections.financialImpact ?? ""))
    ) {
      items.push({
        id: "miss-amount",
        sectionKey: "financialImpact",
        label: "Exact debited amount & UTR/RRN reference",
        status: confirmedAmount || isUnconfirmedOptionValue(data.approximateAmount) ? "unconfirmed" : "missing",
        importance: "important",
        guidance:
          "Add exact INR amount and 12-digit UTR/RRN from bank statement if known.",
      });
    }
  }

  if (data.category === "phishing") {
    if (!data.linkOpened || isUnconfirmedOptionValue(data.linkOpened)) {
      items.push({
        id: "miss-link",
        sectionKey: "chronologicalTimeline",
        label: "Whether the suspicious link was opened",
        status: "unconfirmed",
        importance: "important",
        guidance:
          "Confirm whether you clicked the URL or opened an attachment.",
      });
    }
    if (
      activeKeys.has("informationExposed") &&
      (!data.infoShared || isUnconfirmedOptionValue(data.infoShared))
    ) {
      items.push({
        id: "miss-infoshared",
        sectionKey: "informationExposed",
        label: "Category of information entered",
        status: "unconfirmed",
        importance: "important",
        guidance:
          "Clarify whether credentials, financial details, personal info, or nothing was entered.",
      });
    }
  }

  if (data.category === "account_compromise") {
    if (!getConfirmedIdentifierValue(data.affectedService)) {
      items.push({
        id: "miss-service",
        sectionKey: "platformAccountDetails",
        label: "Affected service / account name",
        status: data.affectedService?.trim() ? "unconfirmed" : "missing",
        importance: "important",
        guidance:
          "Specify which email, social, or service account was compromised.",
      });
    }
    if (
      !data.canAccessAccount ||
      isUnconfirmedOptionValue(data.canAccessAccount)
    ) {
      items.push({
        id: "miss-access",
        sectionKey: "chronologicalTimeline",
        label: "Current account access status",
        status: "unconfirmed",
        importance: "important",
        guidance:
          "Confirm whether you are locked out or still able to sign in.",
      });
    }
  }

  if (data.category === "identity_misuse") {
    if (!data.misusedInfoType || isUnconfirmedOptionValue(data.misusedInfoType)) {
      items.push({
        id: "miss-id-type",
        sectionKey: "informationExposed",
        label: "Category of identity details misused",
        status: "unconfirmed",
        importance: "important",
        guidance: "Confirm which ID category may have been misused.",
      });
    }
    if (!data.misuseLocation || isUnconfirmedOptionValue(data.misuseLocation)) {
      items.push({
        id: "miss-id-loc",
        sectionKey: "platformAccountDetails",
        label: "Where identity misuse surfaced",
        status: "unconfirmed",
        importance: "important",
        guidance: "Specify which credit bureau, lender, telecom, or tax portal alert appeared.",
      });
    }
  }

  if (data.category === "online_harassment") {
    if (!getConfirmedIdentifierValue(data.harassmentPlatform)) {
      items.push({
        id: "miss-har-plat",
        sectionKey: "platformAccountDetails",
        label: "Platform or app involved",
        status: data.harassmentPlatform?.trim() ? "unconfirmed" : "missing",
        importance: "important",
        guidance: "Specify the app or website where the incident occurred.",
      });
    }
    if (!data.isOngoing || isUnconfirmedOptionValue(data.isOngoing)) {
      items.push({
        id: "miss-har-ongoing",
        sectionKey: "chronologicalTimeline",
        label: "Whether contact is ongoing",
        status: "unconfirmed",
        importance: "important",
        guidance: "Confirm if unwanted messages, threats, or impersonation continue.",
      });
    }
  }

  // Optional / Helpful Additions (never block victims from drafting or exporting)
  if (/\[(To confirm|Missing):/i.test(sections.recipientAuthority ?? "")) {
    items.push({
      id: "miss-jurisdiction",
      sectionKey: "recipientAuthority",
      label: "Police jurisdiction / City & State",
      status: "missing",
      importance: "optional",
      guidance:
        "Add your local City/District & State Cyber Crime Police Station before submitting.",
    });
  }

  if (/\[(To confirm|Missing):/i.test(sections.complainantDetails ?? "")) {
    items.push({
      id: "miss-complainant",
      sectionKey: "complainantDetails",
      label: "Complainant name & contact particulars",
      status: "missing",
      importance: "optional",
      guidance:
        "Add Name, Mobile, Email, and Address now, or leave blank to write offline after exporting PDF.",
    });
  }

  const evidenceCount = Array.isArray(data.evidenceFiles)
    ? data.evidenceFiles.length
    : 0;
  if (
    evidenceCount === 0 &&
    /\[To confirm:/i.test(sections.evidenceAvailable ?? "")
  ) {
    items.push({
      id: "miss-evidence",
      sectionKey: "evidenceAvailable",
      label: "Supporting evidence annexures",
      status: "missing",
      importance: "optional",
      guidance:
        "Attach file references in Discovery/Cases or note screenshots/statements in your possession.",
    });
  }

  return items;
}

export function countUnresolvedPlaceholders(
  sections: ComplaintDraftSections,
  activeMeta: ComplaintSectionMeta[] = ALL_COMPLAINT_SECTION_META
): number {
  let count = 0;
  for (const meta of activeMeta) {
    const val = sections[meta.key] ?? "";
    const matches = val.match(/\[(To confirm|Missing):/gi);
    if (matches) {
      count += matches.length;
    }
  }
  return count;
}

export function hasSensitiveSecretPattern(
  sections: ComplaintDraftSections,
  activeMeta: ComplaintSectionMeta[] = ALL_COMPLAINT_SECTION_META
): boolean {
  const combined = activeMeta.map((m) => sections[m.key] ?? "").join("\n");
  return /\b(password|passcode|pin|otp|cvv)\s*[:=]\s*\S+/i.test(combined);
}

export function assessDraftReadiness(
  draft: ComplaintDraftRecord,
  data: IntakeFormData
): DraftReadinessAssessment {
  const activeMeta = getComplaintSectionsMeta(data, draft);
  const activeKeys = new Set(activeMeta.map((m) => m.key));
  const missingItems = detectMissingOrUnconfirmed(data, draft.sections, draft);
  const importantMissingCount = missingItems.filter(
    (m) => m.importance === "important"
  ).length;
  const optionalMissingCount = missingItems.filter(
    (m) => m.importance === "optional"
  ).length;

  const unresolvedMarkersCount = countUnresolvedPlaceholders(
    draft.sections,
    activeMeta
  );
  const sensitivePatternDetected = hasSensitiveSecretPattern(
    draft.sections,
    activeMeta
  );

  const hasSubject =
    draft.sections.subject.trim().length > 5 &&
    !/\[(To confirm|Missing):/i.test(draft.sections.subject);
  const hasSummary =
    draft.sections.incidentSummary.trim().length >= 30 &&
    !/\[Missing:/i.test(draft.sections.incidentSummary);
  const hasTimelineConfirmed = !/\[(To confirm|Missing):/i.test(
    draft.sections.chronologicalTimeline
  );
  const hasDetailsConfirmed =
    !/\[(To confirm|Missing):/i.test(draft.sections.platformAccountDetails) &&
    (!activeKeys.has("financialImpact") ||
      !/\[(To confirm|Missing):/i.test(draft.sections.financialImpact)) &&
    (!activeKeys.has("informationExposed") ||
      !/\[(To confirm|Missing):/i.test(draft.sections.informationExposed));
  const hasEvidenceListed =
    (Array.isArray(data.evidenceFiles) && data.evidenceFiles.length > 0) ||
    !/\[(To confirm|Missing):/i.test(draft.sections.evidenceAvailable);

  const checks: ReadinessCheckItem[] = [
    {
      id: "chk-subject-summary",
      label: "Subject and first-person narrative drafted",
      passed: hasSubject && hasSummary,
      detail:
        hasSubject && hasSummary
          ? "Subject line and first-person factual narrative are present."
          : "Verify that both Subject and Incident Summary contain clear first-person facts.",
    },
    {
      id: "chk-timeline",
      label: "Chronology & actions taken reviewed",
      passed: hasTimelineConfirmed,
      detail: hasTimelineConfirmed
        ? "Chronology and prior actions contain no unresolved placeholders."
        : "Update [To confirm: ...] with known dates/times or already-taken actions where available.",
    },
    {
      id: "chk-details",
      label: activeKeys.has("financialImpact")
        ? "Platform, account & financial details reviewed"
        : "Platform, account & exposure details reviewed",
      passed: hasDetailsConfirmed,
      detail: hasDetailsConfirmed
        ? "Incident-specific identifier and impact paragraphs contain no unresolved placeholders."
        : "Review [To confirm: ...] markers in Platform/Account, Financial, or Exposure paragraphs if known.",
    },
    {
      id: "chk-evidence",
      label: "Supporting evidence & annexures listed",
      passed: hasEvidenceListed,
      detail: hasEvidenceListed
        ? "Evidence annexures or preserved record notes are documented."
        : "Optional: attach or list preserved screenshots, UTR statements, or URLs before submission.",
    },
    {
      id: "chk-placeholders",
      label: "Placeholders identified cleanly for final submission",
      passed: unresolvedMarkersCount === 0,
      detail:
        unresolvedMarkersCount === 0
          ? "Zero unresolved placeholders remain across the letter."
          : `${unresolvedMarkersCount} marker(s) remain (${importantMissingCount} important, ${optionalMissingCount} optional) — you can still export and complete offline if details are unknown.`,
    },
    {
      id: "chk-privacy",
      label: "No passwords, PINs, OTPs, or CVVs included",
      passed: !sensitivePatternDetected,
      detail: sensitivePatternDetected
        ? "Possible secret credential (password/PIN/OTP/CVV) detected — redact before copying or exporting."
        : "No obvious password/PIN/OTP patterns detected.",
    },
  ];

  // Never block export due to unknown or optional fields.
  const isReadyForExport =
    hasSubject && hasSummary && !sensitivePatternDetected;

  return {
    checks,
    unresolvedMarkersCount,
    importantMissingCount,
    optionalMissingCount,
    sensitivePatternDetected,
    isReadyForExport,
  };
}

/**
 * Renders the formal first-person complaint letter cleanly as plain text
 * directly from the reviewed/edited ComplaintDraftSections.
 */
export function formatComplaintPlainText(
  draft: ComplaintDraftRecord,
  caseItem: CyberXCase
): string {
  const activeMeta = getComplaintSectionsMeta(caseItem.data, draft);
  const activeKeys = new Set(activeMeta.map((m) => m.key));
  const unresolvedCount = countUnresolvedPlaceholders(
    draft.sections,
    activeMeta
  );
  const financial = isFinancialComplaint(caseItem.data);

  const lines: string[] = [];

  if (unresolvedCount > 0) {
    lines.push(
      `[WORKING DRAFT NOTICE — CONTAINS ${unresolvedCount} [To confirm: ...] / [Missing: ...] PLACEHOLDER(S). VERIFY UNKNOWN FIELDS BEFORE SUBMISSION.]`,
      ""
    );
  }

  lines.push((draft.sections.recipientAuthority ?? "").trim(), "");
  lines.push("FROM (COMPLAINANT PARTICULARS):", (draft.sections.complainantDetails ?? "").trim(), "");
  lines.push((draft.sections.subject ?? "").trim(), "");
  lines.push((draft.sections.incidentSummary ?? "").trim(), "");
  lines.push((draft.sections.chronologicalTimeline ?? "").trim(), "");
  lines.push("Platform / Account / Channel Identifiers:", (draft.sections.platformAccountDetails ?? "").trim(), "");

  if (activeKeys.has("financialImpact") && draft.sections.financialImpact?.trim()) {
    lines.push("Financial Details & Transaction Impact:", draft.sections.financialImpact.trim(), "");
  }
  if (activeKeys.has("informationExposed") && draft.sections.informationExposed?.trim()) {
    lines.push("Information / Credentials Potentially Exposed:", draft.sections.informationExposed.trim(), "");
  }

  lines.push("Supporting Evidence & Annexures:", (draft.sections.evidenceAvailable ?? "").trim(), "");
  lines.push("Statutory Context for Authority Verification:", (draft.sections.legalProvisions ?? "").trim(), "");
  lines.push("Requested Assistance / Prayer:", (draft.sections.requestedAssistance ?? "").trim(), "");
  lines.push((draft.sections.formalClosing ?? "").trim(), "");

  lines.push(
    "------------------------------------------------------------",
    financial
      ? "Independent Filing Channel: https://cybercrime.gov.in/ | Urgent Financial Fraud Helpline: 1930 (India)"
      : "Independent Filing Channel: https://cybercrime.gov.in/",
    "Disclaimer: Drafted locally by CyberX strictly from user-provided facts for independent review. CyberX does not verify external records, provide legal advice, guarantee legal approval, or submit complaints on your behalf."
  );

  return lines.join("\n");
}
