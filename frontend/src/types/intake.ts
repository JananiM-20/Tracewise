export type IncidentCategory =
  | "financial_fraud"
  | "phishing"
  | "account_compromise"
  | "identity_misuse"
  | "online_harassment"
  | "other";

export interface AttachedEvidenceFile {
  id: string;
  name: string;
  size: number;
  type: string;
  previewUrl?: string;
  storageStatus?: "metadata_only" | "pending_upload" | "uploaded";
  sha256Checksum?: string;
  downloadUrl?: string;
}

export interface IntakeFormData {
  // Step 1
  category: IncidentCategory | "";
  description: string;

  // Step 2 - Dynamic Category Answers
  // Financial Fraud
  paymentMethod?: string;
  transactionOccurred?: string; // "yes" | "no" | "unsure"
  approximateAmount?: string;

  // Phishing
  linkOpened?: string; // "yes" | "no" | "unsure"
  infoShared?: string; // "credentials" | "financial" | "personal" | "none" | "unsure"

  // Account Compromise
  canAccessAccount?: string; // "completely_locked" | "intermittent" | "yes_with_suspicion" | "unsure"
  unusualActivityObserved?: string; // "password_changed" | "mfa_added" | "messages_sent" | "unknown"
  affectedService?: string;

  // Identity Misuse
  misusedInfoType?: string; // "ssn" | "passport" | "driver_license" | "credit_card" | "unknown"
  misuseLocation?: string; // "credit_bureau" | "loan_application" | "tax_filing" | "unsure"

  // Online Harassment
  harassmentPlatform?: string;
  harassmentType?: string; // "doxxing" | "threats" | "impersonation" | "stalking"
  isOngoing?: string; // "yes_active" | "ceased" | "unsure"

  // Other
  otherClarification?: string;
  approximateIncidentDate?: string;
  approximateIncidentTime?: string;

  // Additive Step 1 / Step 3A.1 fields (optional, backward-compatible with legacy cases)
  observedIndicators?: string[];
  suspectedIndicators?: string[];
  skippedQuestionIds?: string[];
  suspectIdentifiers?: string;
  unconfirmedSuspectIdentifiers?: string;

  // Evidence Files
  evidenceFiles: AttachedEvidenceFile[];
}

export const INITIAL_INTAKE_FORM: IntakeFormData = {
  category: "",
  description: "",
  evidenceFiles: [],
};

export interface QuickReplyOption {
  value: string;
  label: string;
  sub?: string;
}

export interface DiscoveryQuestion {
  id: string;
  field: keyof IntakeFormData;
  prompt: string;
  helper?: string;
  options?: QuickReplyOption[];
  allowSkip?: boolean;
  inputPlaceholder?: string;
}

export type CandidateEpistemicState = "confirmed" | "uncertain" | "suspected";

export interface CandidateFactItem {
  id: string;
  label: string;
  targetField: keyof IntakeFormData;
  value: string;
  displayValue: string;
  mode: "set_field" | "add_indicator";
  epistemic: CandidateEpistemicState;
  sourceClause: string;
  status: "pending" | "confirmed" | "unknown" | "rejected";
}

export interface PendingFactProposal {
  id: string;
  summaryLabel: string;
  targetField: keyof IntakeFormData;
  value: string;
  mode: "set_field" | "append_description";
  status: "pending" | "confirmed" | "dismissed";
}

export interface DiscoveryMessage {
  id: string;
  role: "assistant" | "user";
  content: string;
  timestamp: string;
  questionId?: string;
  showCategoryChoices?: boolean;
  suggestedCategories?: IncidentCategory[];
  options?: QuickReplyOption[];
  allowSkip?: boolean;
  pendingFact?: PendingFactProposal;
  pendingCandidates?: CandidateFactItem[];
}

export interface ReportedEvent {
  id: string;
  title: string;
  detail: string;
  source: "user_narrative" | "intake_answer" | "evidence";
}
