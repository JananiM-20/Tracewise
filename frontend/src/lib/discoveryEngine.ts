import {
  CandidateEpistemicState,
  CandidateFactItem,
  DiscoveryQuestion,
  IncidentCategory,
  IntakeFormData,
  ReportedEvent,
} from "@/types/intake";

export interface CategoryMeta {
  id: IncidentCategory;
  title: string;
  shortTitle: string;
  description: string;
}

export const INCIDENT_CATEGORIES: CategoryMeta[] = [
  {
    id: "financial_fraud",
    title: "Financial Fraud",
    shortTitle: "Financial Fraud",
    description:
      "Unauthorized UPI or bank transfer, card fraud, fake seller, or scam payment.",
  },
  {
    id: "phishing",
    title: "Phishing & Suspicious Messages",
    shortTitle: "Phishing",
    description:
      "Deceptive SMS, email, WhatsApp/DM links, or fake banking/KYC pages.",
  },
  {
    id: "account_compromise",
    title: "Account Compromise",
    shortTitle: "Account Compromise",
    description:
      "Locked out of an account, password changed, or unauthorized sign-in.",
  },
  {
    id: "identity_misuse",
    title: "Identity Misuse",
    shortTitle: "Identity Misuse",
    description:
      "Personal ID, PAN/Aadhaar, or financial details used without your permission.",
  },
  {
    id: "online_harassment",
    title: "Online Harassment",
    shortTitle: "Online Harassment",
    description:
      "Threats, extortion, blackmail, impersonation, or persistent unwanted contact.",
  },
  {
    id: "other",
    title: "Other Cybercrime",
    shortTitle: "Other Cybercrime",
    description:
      "Suspected malware, ransomware, device issue, or another online incident.",
  },
];

export function getCategoryMeta(
  category: IncidentCategory | ""
): CategoryMeta | undefined {
  return INCIDENT_CATEGORIES.find((c) => c.id === category);
}

export interface CategoryDetectionResult {
  category: IncidentCategory | null;
  isAmbiguous: boolean;
  candidates: IncidentCategory[];
  isInferred: boolean;
}

/**
 * Intent-weighted deterministic classifier. Scores all six categories rather
 * than short-circuiting on a single keyword, distinguishes bank/payment
 * impersonation from social identity impersonation, fixes currency symbol
 * matching (including ₹ without word boundaries), preserves explicit existing
 * user categories, and surfaces multiple candidates whenever signals overlap.
 */
export function analyzeCategoryFromText(
  text: string,
  existingCategory?: IncidentCategory | ""
): CategoryDetectionResult {
  if (existingCategory) {
    return {
      category: existingCategory,
      isAmbiguous: false,
      candidates: [existingCategory],
      isInferred: false,
    };
  }

  const lower = text.toLowerCase().trim();
  if (!lower) {
    return {
      category: null,
      isAmbiguous: false,
      candidates: [],
      isInferred: false,
    };
  }

  const scores: Record<IncidentCategory, number> = {
    financial_fraud: 0,
    phishing: 0,
    account_compromise: 0,
    identity_misuse: 0,
    online_harassment: 0,
    other: 0,
  };

  // Shared domain context signals
  const hasIndianCurrency =
    /₹\s*\d[\d,]*(?:\.\d+)?|\b(?:inr|rs\.?|rupees)\s*\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s*(?:rupees|rs\.?|inr)\b|₹/i.test(
      lower
    );
  const hasPaymentRail =
    /\b(upi|gpay|google\s+pay|phonepe|paytm|bhim|neft|rtgs|imps|wire\s+transfer|net\s?banking|bank\s+account|savings\s+account|debit\s+card|credit\s+card|atm)\b/i.test(
      lower
    );
  const hasDebitOrTransfer =
    /\b(debited|deducted|transferred|withdrawn|withdrew|siphoned|lost\s+money|stolen\s+money|unauthorized\s+(?:(?:upi|bank|debit\s+card|credit\s+card|card|atm)\s+)?(?:transaction|transfer|debit|withdrawal|payment|charge|purchase))\b|\b(?:took|stolen|stole|lost)\s+(?:my\s+)?(?:money|funds|cash|rs\.?|inr|\d+|₹)/i.test(
      lower
    );
  const hasBankOrPaymentImpersonation =
    /\b(?:bank(?:'s)?\s+(?:customer\s+support|customer\s+care|support|staff|officer|official|representative)|claiming\s+to\s+be\s+(?:from\s+)?(?:my\s+|a\s+)?(?:bank|sbi|hdfc|icici|axis|kotak|upi|rbi|npci)|(?:impersonat\w*|pretend\w*|pos(?:e[sd]?|ing))\s+(?:to\s+be\s+|as\s+)?(?:my\s+|a\s+|an\s+|from\s+)?(?:bank\w*|sbi|hdfc|icici|axis|kotak|upi\s+(?:support|team)|rbi|npci|customer\s+(?:care|support)|bank\s+official)|fake\s+(?:bank|rbi|npci|customer\s+(?:care|support)))\b/i.test(
      lower
    );

  // Explicit harassment / extortion / stalking / threats / doxxing
  const hasExplicitHarassment =
    /\b(harass\w*|blackmail\w*|extort\w*|sextort\w*|doxx\w*|stalk\w*|threat\w*|intimidat\w*|abusive|abuse|morphed|revenge\s+porn|cyberbully\w*|bully\w*|unwanted\s+(?:messages|calls|contact)|defam\w*)\b/i.test(
      lower
    );

  // Social / likeness identity impersonation (strictly separated from bank impersonation)
  const hasFakeSocialProfile =
    !hasBankOrPaymentImpersonation &&
    /\b(?:fake\s+(?:[a-z]+\s+){0,2}(?:account|profile|page|handle|id)|cloned\s+(?:account|profile)|duplicate\s+(?:account|profile))\b/i.test(
      lower
    );
  const hasPersonalLikenessImpersonation =
    !hasBankOrPaymentImpersonation &&
    /\b(?:using\s+my\s+(?:photo\w*|picture\w*|pic\w*|image\w*|selfie\w*|face|name|likeness|identity|videos|dp)|in\s+my\s+name\s+and\s+(?:photo\w*|picture\w*)|(?:impersonat\w*|pretend\w*|pos(?:e[sd]?|ing))\s+(?:to\s+be\s+|as\s+)?(?:me\b|my\s+(?:identity|name|photo\w*|picture\w*|profile\w*)))\b/i.test(
      lower
    );

  // 1. Online harassment, extortion & threats
  if (hasExplicitHarassment) {
    scores.online_harassment += 5;
    if (
      /\b(blackmail\w*|extort\w*|sextort\w*|threat\w*|doxx\w*|abusive|morphed|revenge\s+porn)\b/i.test(
        lower
      )
    ) {
      scores.online_harassment += 2;
    }
    if (
      /\b(instagram|whatsapp|telegram|facebook|snapchat|twitter|x\.com|messages|dm|dms|photos|pictures|videos)\b/i.test(
        lower
      )
    ) {
      scores.online_harassment += 1;
    }
  } else if (hasFakeSocialProfile || hasPersonalLikenessImpersonation) {
    // Minor overlapping harassment weight without stealing pure social identity-misuse incidents
    scores.online_harassment += 2;
  }

  // 2. Identity misuse (official KYC/credit/SIM OR personal photo/name/profile impersonation)
  if (
    /\b(identity\s+(?:theft|misuse)|(?:loan|sim(?:\s+card)?|credit\s+card)\s+(?:taken|issued|opened|applied)\s+in\s+my\s+name|in\s+my\s+name\s+(?:loan|sim|credit\s+card)|sim\s+swap|cibil|credit\s+bureau|(?:pan|aadhaar|aadhar|ssn)\s+(?:misuse|used\s+without)|unauthorized\s+(?:loan|sim(?:\s+card)?|credit\s+card(?!\s+(?:transaction|transfer|debit|withdrawal|payment|charge|purchase))))\b/i.test(
      lower
    )
  ) {
    scores.identity_misuse += 5;
  } else if (
    /\b(aadhaar|aadhar|pan\s+card|pan\s+number|ssn|passport|driving\s+licence|driver'?s\s+license)\b/i.test(
      lower
    )
  ) {
    scores.identity_misuse += 2;
  }

  if (hasFakeSocialProfile && hasPersonalLikenessImpersonation) {
    scores.identity_misuse += 6;
  } else if (hasFakeSocialProfile || hasPersonalLikenessImpersonation) {
    scores.identity_misuse += 5;
  }
  if (
    scores.identity_misuse >= 5 &&
    /\b(instagram|facebook|whatsapp|telegram|snapchat|twitter|x\.com)\b/i.test(
      lower
    )
  ) {
    scores.identity_misuse += 1;
  }

  // 3. Phishing & suspicious links / credential lure
  if (
    /\b(phish\w*|smishing|vishing|suspicious\s+link|fake\s+link|deceptive\s+link|fraudulent\s+link|fake\s+website|fake\s+login|fake\s+kyc(?:\s+link|\s+page)?|kyc\s+link|otp\s+link|malicious\s+link|spoof\w*\s+(?:email|sms|link|website|page|login))\b/i.test(
      lower
    )
  ) {
    scores.phishing += 4;
  }
  if (
    /\b(clicked|opened|tapped|visited)\b.{0,35}\b(link|url|attachment|website|file)\b/i.test(
      lower
    )
  ) {
    scores.phishing += 3;
  }
  if (
    /\b(shared|entered|enter\w*|gave|submitted|disclosed|typing|typed)\b.{0,25}\b(otp|pin|cvv|password|passcode|login|credentials)\b/i.test(
      lower
    )
  ) {
    scores.phishing += 3;
  }
  if (
    scores.phishing > 0 &&
    /\b(sms|email|whatsapp|text\s+message|kyc)\b/i.test(lower)
  ) {
    scores.phishing += 1;
  }

  // 4. Account compromise (password, recovery, lockout, unauthorized access/sign-in)
  const hasStrongAccountCompromise =
    /\b(?:accessed\s+(?:my\s+)?(?:[\w.-]+\s+)?(?:account|email|gmail|instagram|whatsapp|facebook|profile|inbox)(?:\s+without\s+(?:my\s+)?permission|\s+without\s+(?:my\s+)?knowledge|\s+from\s+(?:an\s+)?unknown)?|unauthorized\s+(?:access|login|sign[- ]?in|session)|(?:logged|signed|broke|got)\s+into\s+(?:my\s+)?(?:[\w.-]+\s+)?(?:account|email|gmail|instagram|whatsapp|facebook|profile)|(?:locked\s+(?:me\s+)?out(?:\s+of\s+(?:my\s+)?account)?|can(?:'t|not)\s+(?:log\s?in|sign\s?in|access)\s+(?:to\s+)?(?:my\s+)?(?:[\w.-]+\s+)?(?:account|email|gmail|instagram|whatsapp|facebook)|unable\s+to\s+(?:log\s?in|sign\s?in|access\s+(?:my\s+)?account))|hacked\s+(?:my\s+)?(?:[\w.-]+\s+)?(?:account|email|gmail|instagram|whatsapp|facebook|profile)|(?:my\s+)?(?:[\w.-]+\s+)?(?:account|email|gmail|instagram|whatsapp|facebook|profile)\s+(?:was\s+|got\s+)?hacked|(?:my\s+)?(?:password|passcode)\s+(?:was\s+|got\s+)?changed|changed\s+(?:my\s+|the\s+)?(?:[\w.-]+\s+)?password|recovery\s+(?:email|phone|number|phone\s+number|details|settings)\s+(?:was\s+|were\s+|got\s+)?changed|changed\s+(?:my\s+)?(?:[\w.-]+\s+)?recovery\s+(?:email|phone|number|phone\s+number|details|settings)|(?:2fa|two[- ]?factor|mfa)\s+(?:was\s+)?(?:added|changed|disabled|enabled|bypassed)|account\s+takeover)\b/i.test(
      lower
    );

  const hasAccountContextNoun =
    /\b(account|email|gmail|instagram|whatsapp|facebook|profile|inbox|login|password)\b/i.test(
      lower
    );

  if (hasStrongAccountCompromise) {
    scores.account_compromise += 5;
  } else if (
    /\b(someone\s+else\s+(?:logged|signed)\s+in|unknown\s+(?:login|sign[- ]?in|device)|messages\s+(?:or\s+posts\s+)?sent\s+(?:from|without)|suspicious\s+(?:login|sign[- ]?in))\b/i.test(
      lower
    ) ||
    (hasAccountContextNoun &&
      !hasDebitOrTransfer &&
      /\bwithout\s+(?:my\s+)?(?:permission|knowledge|consent)\b/i.test(lower))
  ) {
    scores.account_compromise += 4;
  }

  // 5. Financial fraud (distinct bank/payment fraud & bank-impersonation signals)
  if (
    hasBankOrPaymentImpersonation ||
    /\b(unauthorized\s+(?:(?:upi|bank|debit\s+card|credit\s+card|card|atm)\s+)?(?:transaction|transfer|debit|withdrawal|payment|charge|purchase)|debited\s+without|money\s+(?:was\s+)?debited|lost\s+money|stolen\s+money|fraudulent\s+transaction|upi\s+fraud|card\s+fraud|bank\s+fraud|refund\s+scam|investment\s+scam|crypto\s+scam|fake\s+seller|otp\s+scam)\b/i.test(
      lower
    )
  ) {
    scores.financial_fraud += 5;
  }
  if (hasPaymentRail) {
    scores.financial_fraud += 2;
  }
  if (hasIndianCurrency) {
    scores.financial_fraud += 2;
  }
  if (hasDebitOrTransfer) {
    scores.financial_fraud += 2;
  }
  // Weak single financial/fraud keywords add minor weight only when not purely extortion
  if (
    !hasExplicitHarassment &&
    /\b(money|bank|card|payment|refund|scam|fraud)\b/i.test(lower)
  ) {
    scores.financial_fraud += 1;
  }

  // 6. Malware / device compromise ("other")
  if (
    /\b(ransomware|malware|virus|trojan|keylogger|spyware|encrypted\s+files|device\s+hacked|anydesk|teamviewer|remote\s+access|malicious\s+apk)\b/i.test(
      lower
    )
  ) {
    scores.other += 4;
  }

  const ranked = (Object.entries(scores) as [IncidentCategory, number][])
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1]);

  if (ranked.length === 0) {
    return {
      category: null,
      isAmbiguous: false,
      candidates: [],
      isInferred: false,
    };
  }

  const [topCategory, topScore] = ranked[0];
  // Require score >= 3 so a single generic word does not auto-classify
  if (topScore < 3) {
    const weakCandidates = ranked.filter(([, s]) => s >= 2).map(([cat]) => cat);
    return {
      category: null,
      isAmbiguous: weakCandidates.length > 1,
      candidates: weakCandidates,
      isInferred: false,
    };
  }

  const closeCompetitors = ranked
    .filter(([, score]) => score >= 4 || (score >= 3 && topScore - score < 2))
    .map(([cat]) => cat);

  if (closeCompetitors.length > 1) {
    return {
      category: null,
      isAmbiguous: true,
      candidates: closeCompetitors,
      isInferred: false,
    };
  }

  return {
    category: topCategory,
    isAmbiguous: false,
    candidates: [topCategory],
    isInferred: true,
  };
}

export function detectCategoryFromText(text: string): IncidentCategory | null {
  return analyzeCategoryFromText(text).category;
}

export type UserChatIntent = "question" | "instruction" | "possible_fact";

/**
 * Classifies a typed chat message into:
 * - "question": general cybercrime or process question (never alters incident data)
 * - "instruction": conversational greeting/acknowledgement/workflow command (never alters incident data)
 * - "possible_fact": declarative incident statement (requires explicit confirmation after initial description)
 */
export function classifyUserChatIntent(
  text: string,
  hasValidDescription: boolean
): UserChatIntent {
  const trimmed = text.trim();
  if (!trimmed) return "instruction";

  if (isLikelyUserQuestion(trimmed)) {
    return "question";
  }

  const lower = trimmed.toLowerCase();
  const isGreetingOrAck =
    /^(hi|hello|hey|good morning|good afternoon|good evening|thanks|thank you|thx|ok|okay|alright|got it|understood|cool|fine|sure|no thanks|skip|skip this|next|continue|go back|back|reset|start over|help|help me)\b[.!]*$/i.test(
      lower
    );
  const isWorkflowInstruction =
    /^(generate|create|make|prepare|build|show|open|view|export|download|copy|summarize|check|review|edit)\b.{0,45}\b(report|complaint|pdf|draft|summary|missing|case|cases|protection|support|follow[- ]?ups?)\b/i.test(
      lower
    ) ||
    /^(please\s+)?(explain|tell me about|help me with|ignore that|never mind|nvm|cancel)\b/i.test(
      lower
    );

  if (isGreetingOrAck || isWorkflowInstruction) {
    return "instruction";
  }

  // If no opening description exists yet and text is too short / generic single word without incident context
  if (!hasValidDescription && trimmed.length < 4) {
    return "instruction";
  }

  return "possible_fact";
}

export function answerInstructionMessage(
  text: string,
  data: IntakeFormData,
  activeQuestion: DiscoveryQuestion | null
): string {
  const lower = text.trim().toLowerCase();

  if (/^(thanks|thank you|thx|ok|okay|got it|understood|alright|cool|fine|sure)\b/.test(lower)) {
    return activeQuestion
      ? `You're welcome. Whenever you're ready, you can answer or skip the current question below:\n\n${activeQuestion.prompt}`
      : "You're welcome. Let me know if you have any questions or would like to review your report.";
  }

  if (/^(hi|hello|hey|good morning|good afternoon|good evening)\b/.test(lower)) {
    return data.description.trim().length < 10
      ? "Hello — take your time. Describe what happened in your own words, pick a category below, or ask any general cybercrime question."
      : "Hello — I'm here to help. You can ask questions, update details in the workspace on the right, or generate your report when ready.";
  }

  if (/\bskip\b/.test(lower)) {
    return activeQuestion
      ? `To skip the current question without entering an answer, click the "Skip this question" button directly below the options.`
      : "There is no active question to skip right now.";
  }

  if (/\b(reset|start over)\b/.test(lower)) {
    return `To clear this workspace and start fresh, click the "Reset" button at the top-right of this chat panel.`;
  }

  if (/\b(report|generate|summary|review)\b/.test(lower)) {
    return data.category && data.description.trim().length >= 10
      ? `You can generate or review your report anytime by clicking "Generate Incident Report" at the top-right of the workspace.`
      : `Before generating your report, please share a short description (at least 10 characters) and select an incident category.`;
  }

  if (/\b(complaint|pdf|draft)\b/.test(lower)) {
    return "After generating your Incident Intelligence Report, open Protection & Recovery or Support Marketplace -> Complaint Preparation & Filing to prepare and export a complaint draft.";
  }

  return activeQuestion
    ? `I can help answer cybercrime questions or organize your incident details. For the current question, please choose an option below or click "Skip this question":\n\n${activeQuestion.prompt}`
    : "You can ask general cybercrime questions here, share incident updates to confirm, or review your structured details in the workspace on the right.";
}

/**
 * Distinguishes informational questions (about cybercrime, reporting, recovery,
 * evidence, or support) from declarative incident reporting.
 */
export function isLikelyUserQuestion(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.endsWith("?")) return true;

  const lower = trimmed.toLowerCase();
  if (
    /^(what|how|why|when|where|who|which|can|could|should|would|is|are|do|does|did|will|explain|tell me)\b/.test(
      lower
    ) &&
    !/^(i\s+(received|clicked|lost|got|noticed|was|am)|yesterday|someone\s+(hacked|took|debited|blackmail|threat|impersonat|accessed))/.test(
      lower
    )
  ) {
    return true;
  }

  return false;
}

export function answerGeneralCybercrimeQuestion(
  questionText: string,
  data: IntakeFormData
): string {
  const q = questionText.toLowerCase();

  if (/\b(1930|helpline|report|cybercrime\.gov|portal|police|fir)\b/.test(q)) {
    return [
      "To report cybercrime officially in India:",
      "• Financial fraud (UPI, card, net banking): Call helpline 1930 immediately (24×7) so authorities can attempt a transaction freeze, and file a complaint at https://cybercrime.gov.in/.",
      "• Non-financial incidents (harassment, impersonation, phishing, compromised accounts): File directly at https://cybercrime.gov.in/ under the relevant category.",
      "• CyberX organizes your details locally—it does not submit complaints or call 1930 on your behalf.",
    ].join("\n");
  }

  if (/\b(evidence|proof|screenshot|preserve|save|utr|rrn|log)\b/.test(q)) {
    return [
      "Good evidence preservation steps before making changes or blocking senders:",
      "• Keep uncropped screenshots showing usernames/handles, phone numbers, URLs, timestamps, and full message threads.",
      "• Save bank/UPI transaction references (UTR/RRN), SMS alerts, and email headers without editing them.",
      "• Never store passwords, PINs, OTPs, or CVVs inside notes or drafts.",
    ].join("\n");
  }

  if (/\b(recover|refund|money back|freeze|chargeback|reverse|rbi|bank)\b/.test(q)) {
    return [
      "Regarding financial recovery possibilities:",
      "• Speed matters most: call 1930 immediately and report a written unauthorized-transaction dispute with your bank/payment app (ask for an acknowledgement/reference number).",
      "• Reversals depend on whether funds can be frozen in time and your bank's dispute review—no platform can guarantee recovery.",
      "• If an RBI-regulated bank or payment provider does not resolve a written complaint, you can escalate via RBI CMS (https://cms.rbi.org.in/).",
    ].join("\n");
  }

  if (/\b(password|otp|2fa|mfa|protect|prevent|safe|secure|hacked|lock)\b/.test(q)) {
    return [
      "Practical account protection & prevention steps:",
      "• Change passwords from a trusted device (never via links in SMS/emails), use unique passwords, and enable app-based 2FA.",
      "• Review active sessions, recovery email/phone numbers, OAuth app permissions, and mail forwarding rules.",
      "• Never share OTPs, PINs, or remote-access codes (such as AnyDesk/TeamViewer) with any caller claiming to be bank support.",
    ].join("\n");
  }

  if (/\b(chakshu|tafcop|sanchar|scam call|spam|sim|harass|mental|legal|nalsa|14416)\b/.test(q)) {
    return [
      "Specialized official support channels in India:",
      "• Scam calls/SMS or unknown SIMs in your name: Sanchar Saathi Chakshu / TAFCOP (https://sancharsaathi.gov.in/).",
      "• Eligible public legal aid: NALSA (https://nalsa.gov.in/).",
      "• 24×7 confidential mental health support: Tele-MANAS helpline 14416 (https://telemanas.mohfw.gov.in/).",
    ].join("\n");
  }

  const catLabel = getCategoryMeta(data.category)?.title;
  return [
    catLabel
      ? `Here is general guidance relevant to ${catLabel}:`
      : "Here is general cybercrime assistance guidance:",
    "• Reporting: Call 1930 immediately for financial fraud, or file at https://cybercrime.gov.in/ for any cybercrime.",
    "• Evidence: Preserve unedited screenshots, URLs, caller IDs, and transaction references (UTR/RRN).",
    "• Safety: Never share passwords, PINs, or OTPs. CyberX provides structured informational guidance (not legal advice).",
    "",
    "Asking questions here does not alter your recorded incident summary.",
  ].join("\n");
}

export function getQuestionsForCategory(
  category: IncidentCategory | ""
): DiscoveryQuestion[] {
  const timelineQuestions: DiscoveryQuestion[] = [
    {
      id: "approximateIncidentDate",
      field: "approximateIncidentDate",
      prompt: "When did you first notice something was wrong? (Optional)",
      helper:
        "You can type an approximate date and time (for example, 'Yesterday around 4 PM') or skip this.",
      allowSkip: true,
      inputPlaceholder: "e.g. Yesterday, or 6 Dec 2026",
    },
  ];

  switch (category) {
    case "financial_fraud":
      return [
        {
          id: "paymentMethod",
          field: "paymentMethod",
          prompt: "What payment method was used or targeted?",
          allowSkip: true,
          options: [
            { value: "p2p_app", label: "UPI / Payment App", sub: "GPay, PhonePe, Paytm, BHIM" },
            { value: "wire_transfer", label: "Bank Transfer (NEFT / RTGS / IMPS / Wire)" },
            { value: "credit_debit", label: "Credit or Debit Card" },
            { value: "crypto", label: "Cryptocurrency" },
            { value: "unsure", label: "I don't know / Other" },
          ],
        },
        {
          id: "transactionOccurred",
          field: "transactionOccurred",
          prompt: "Did a transaction or fund transfer actually occur?",
          allowSkip: true,
          options: [
            { value: "yes", label: "Yes, money left the account" },
            { value: "no", label: "No funds were debited" },
            { value: "unsure", label: "I don't know yet" },
          ],
        },
        {
          id: "approximateAmount",
          field: "approximateAmount",
          prompt: "What is the approximate amount involved? (Optional)",
          helper: "Type an amount (for example, ₹15,000) or skip if you prefer not to share.",
          allowSkip: true,
          inputPlaceholder: "e.g. ₹15,000",
        },
        ...timelineQuestions,
      ];

    case "phishing":
      return [
        {
          id: "linkOpened",
          field: "linkOpened",
          prompt: "Did you open or click the suspicious link or attachment?",
          allowSkip: true,
          options: [
            { value: "yes", label: "Yes, I clicked the link or opened the file" },
            { value: "no", label: "No, I did not open it" },
            { value: "unsure", label: "I don't know" },
          ],
        },
        {
          id: "infoShared",
          field: "infoShared",
          prompt: "Was any information shared or entered?",
          allowSkip: true,
          options: [
            { value: "credentials", label: "Login details or verification code" },
            { value: "financial", label: "Card, UPI, or bank details" },
            { value: "personal", label: "Name, phone, or personal ID details" },
            { value: "none", label: "None — closed before entering anything" },
            { value: "unsure", label: "I don't know" },
          ],
        },
        ...timelineQuestions,
      ];

    case "account_compromise":
      return [
        {
          id: "affectedService",
          field: "affectedService",
          prompt: "Which account or service is affected?",
          helper: "Type the platform or service (for example, Gmail, WhatsApp, Instagram, or Net Banking).",
          allowSkip: true,
          inputPlaceholder: "e.g. Gmail, Instagram, Net Banking",
        },
        {
          id: "canAccessAccount",
          field: "canAccessAccount",
          prompt: "Can you still access this account?",
          allowSkip: true,
          options: [
            { value: "completely_locked", label: "No, I am locked out" },
            { value: "yes_with_suspicion", label: "Yes, but I see unusual activity" },
            { value: "intermittent", label: "Access keeps dropping" },
            { value: "unsure", label: "I don't know / haven't checked" },
          ],
        },
        {
          id: "unusualActivityObserved",
          field: "unusualActivityObserved",
          prompt: "What unusual activity did you notice?",
          allowSkip: true,
          options: [
            { value: "password_changed", label: "Password or recovery email/phone changed" },
            { value: "mfa_added", label: "Unfamiliar security device or 2FA added" },
            { value: "messages_sent", label: "Messages or posts sent without my knowledge" },
            { value: "unknown", label: "I don't know / Not sure" },
          ],
        },
        ...timelineQuestions,
      ];

    case "identity_misuse":
      return [
        {
          id: "misusedInfoType",
          field: "misusedInfoType",
          prompt: "What personal information may have been misused?",
          allowSkip: true,
          options: [
            { value: "ssn", label: "National ID (Aadhaar / PAN / SSN)" },
            { value: "passport", label: "Passport or Driving Licence" },
            { value: "credit_card", label: "Bank account or credit details" },
            { value: "photo_profile", label: "Photo, Name, or Social Media Profile" },
            { value: "unknown", label: "I don't know" },
          ],
        },
        {
          id: "misuseLocation",
          field: "misuseLocation",
          prompt: "Where did you notice the misuse?",
          allowSkip: true,
          options: [
            { value: "credit_bureau", label: "Credit report or CIBIL / bureau alert" },
            { value: "loan_application", label: "Loan, SIM card, or credit application" },
            { value: "tax_filing", label: "Tax or government portal notice" },
            { value: "social_media", label: "Social media or messaging app (e.g., Instagram, WhatsApp)" },
            { value: "unsure", label: "I don't know / Other" },
          ],
        },
        ...timelineQuestions,
      ];

    case "online_harassment":
      return [
        {
          id: "harassmentPlatform",
          field: "harassmentPlatform",
          prompt: "Which platform or app is involved?",
          helper: "Type the app or channel (for example, WhatsApp, Instagram, Telegram, or SMS).",
          allowSkip: true,
          inputPlaceholder: "e.g. WhatsApp, Instagram, Telegram",
        },
        {
          id: "harassmentType",
          field: "harassmentType",
          prompt: "What type of incident is occurring?",
          allowSkip: true,
          options: [
            { value: "doxxing", label: "Sharing private info (Doxxing)" },
            { value: "threats", label: "Threats, blackmail, or extortion" },
            { value: "impersonation", label: "Fake profile / impersonation" },
            { value: "stalking", label: "Persistent unwanted messages" },
          ],
        },
        {
          id: "isOngoing",
          field: "isOngoing",
          prompt: "Is this contact currently ongoing?",
          allowSkip: true,
          options: [
            { value: "yes_active", label: "Yes, it is still happening" },
            { value: "ceased", label: "No, it stopped for now" },
            { value: "unsure", label: "I don't know" },
          ],
        },
        ...timelineQuestions,
      ];

    case "other":
      return [
        {
          id: "otherClarification",
          field: "otherClarification",
          prompt: "What unexpected device or online behavior did you notice?",
          helper: "Describe any suspicious apps, popups, or file changes, or skip if unsure.",
          allowSkip: true,
          inputPlaceholder: "e.g. Suspicious remote access app, locked files",
        },
        {
          id: "transactionOccurred",
          field: "transactionOccurred",
          prompt: "Has anyone demanded payment or ransom?",
          allowSkip: true,
          options: [
            { value: "yes", label: "Yes, payment was demanded" },
            { value: "no", label: "No payment demand" },
            { value: "unsure", label: "I don't know" },
          ],
        },
        ...timelineQuestions,
      ];

    default:
      return [];
  }
}

export function isQuestionAnsweredOrSkipped(
  data: IntakeFormData,
  question: DiscoveryQuestion,
  skippedFields?: Set<string>
): boolean {
  if (skippedFields?.has(question.id)) return true;
  if (
    Array.isArray(data.skippedQuestionIds) &&
    data.skippedQuestionIds.includes(question.id)
  ) {
    return true;
  }
  const val = data[question.field];
  if (typeof val === "string") {
    return val.trim() !== "";
  }
  if (Array.isArray(val)) {
    return val.length > 0;
  }
  return Boolean(val);
}

export function getNextUnansweredQuestion(
  data: IntakeFormData,
  skippedFields?: Set<string>
): DiscoveryQuestion | null {
  if (!data.category) return null;
  const questions = getQuestionsForCategory(data.category);
  for (const q of questions) {
    if (isQuestionAnsweredOrSkipped(data, q, skippedFields)) continue;
    return q;
  }
  return null;
}

const VALUE_LABELS: Record<string, Record<string, string>> = {
  paymentMethod: {
    p2p_app: "UPI / Payment App",
    wire_transfer: "Bank Transfer (NEFT / RTGS / IMPS / Wire)",
    credit_debit: "Credit or Debit Card",
    crypto: "Cryptocurrency",
    unsure: "I don't know / Other",
  },
  transactionOccurred: {
    yes: "Yes",
    no: "No",
    unsure: "I don't know yet",
  },
  linkOpened: {
    yes: "Yes, clicked link or opened file",
    no: "No, did not open",
    unsure: "I don't know",
  },
  infoShared: {
    credentials: "Login details or verification code",
    financial: "Card, UPI, or bank details",
    personal: "Name, phone, or personal ID details",
    none: "None — closed before entering details",
    unsure: "I don't know",
  },
  canAccessAccount: {
    completely_locked: "No, locked out",
    yes_with_suspicion: "Yes, with unusual activity",
    intermittent: "Intermittent access",
    unsure: "Not checked yet",
  },
  unusualActivityObserved: {
    password_changed: "Password or recovery email/phone changed",
    mfa_added: "Unfamiliar security device or 2FA added",
    messages_sent: "Messages or posts sent without knowledge",
    unknown: "Not sure yet",
  },
  misusedInfoType: {
    ssn: "National ID (Aadhaar / PAN / SSN)",
    passport: "Passport or Driving Licence",
    credit_card: "Bank account or credit details",
    photo_profile: "Photo, Name, or Social Media Profile",
    unknown: "I don't know",
  },
  misuseLocation: {
    credit_bureau: "Credit report or CIBIL / bureau alert",
    loan_application: "Loan, SIM card, or credit application",
    tax_filing: "Tax or government portal notice",
    social_media: "Social media or messaging app",
    unsure: "Other / Unsure",
  },
  harassmentType: {
    doxxing: "Sharing private info (Doxxing)",
    threats: "Threats, blackmail, or extortion",
    impersonation: "Fake profile / impersonation",
    stalking: "Persistent unwanted messages",
  },
  isOngoing: {
    yes_active: "Yes, currently ongoing",
    ceased: "Activity stopped for now (account removal unconfirmed)",
    unsure: "I don't know",
  },
};

export function formatIndianCurrencyDisplay(value?: string): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return "";

  const inrMatch = trimmed.match(
    /^(?:₹|inr|rs\.?|rupees)\s*(\d[\d,]*(?:\.\d+)?)\s*$/i
  ) ??
    trimmed.match(
      /^(\d[\d,]*(?:\.\d+)?)\s*(?:rupees|rs\.?|inr)\s*$/i
    ) ??
    trimmed.match(/^(\d[\d,]*(?:\.\d+)?)$/);

  if (!inrMatch) return trimmed;
  const numeric = Number(inrMatch[1].replace(/,/g, ""));
  if (!Number.isFinite(numeric)) return trimmed;

  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(numeric);
  return `₹${formatted}`;
}

export function formatFieldValue(field: keyof IntakeFormData, value?: string): string {
  if (!value) return "";
  const direct = VALUE_LABELS[field]?.[value];
  if (direct) return direct;
  if (normalizeUncertaintyValue(value) === "unsure") {
    return (
      VALUE_LABELS[field]?.unsure ??
      VALUE_LABELS[field]?.unknown ??
      value.trim()
    );
  }
  if (field === "approximateAmount") {
    return formatIndianCurrencyDisplay(value);
  }
  return value;
}

const SHORT_PLATFORM_TOKENS: { regex: RegExp; label: string }[] = [
  { regex: /\binstagram\b|\binsta\b/i, label: "Instagram" },
  { regex: /\bgmail\b/i, label: "Gmail" },
  { regex: /\bwhatsapp\b/i, label: "WhatsApp" },
  { regex: /\bfacebook\b/i, label: "Facebook" },
  { regex: /\btelegram\b/i, label: "Telegram" },
  { regex: /\bsnapchat\b/i, label: "Snapchat" },
  { regex: /\btwitter\b|\bx\.com\b/i, label: "Twitter" },
  { regex: /\byoutube\b/i, label: "YouTube" },
  { regex: /\blinkedin\b/i, label: "LinkedIn" },
  { regex: /\boutlook\b/i, label: "Outlook" },
  { regex: /\byahoo\b/i, label: "Yahoo" },
  { regex: /\bamazon\b/i, label: "Amazon" },
  { regex: /\bflipkart\b/i, label: "Flipkart" },
  { regex: /\bphonepe\b/i, label: "PhonePe" },
  { regex: /\bpaytm\b/i, label: "Paytm" },
  { regex: /\bgpay\b|\bgoogle\s*pay\b/i, label: "GPay" },
];

function extractSinglePlatformWord(raw?: string): string {
  const confirmed = getConfirmedIdentifierValue(raw);
  if (!confirmed) return "";
  for (const rule of SHORT_PLATFORM_TOKENS) {
    if (rule.regex.test(confirmed)) {
      return rule.label;
    }
  }
  const cleanFirstWord = confirmed
    .replace(/^[@#]+/, "")
    .split(/[\s/|,-]+/)
    .find((part) => /^[a-z0-9]{2,14}$/i.test(part));
  return cleanFirstWord ?? "";
}

function clampToTwoOrThreeWords(candidate: string, fallback = "Cyber Incident"): string {
  const words = candidate.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2 && words.length <= 3) {
    return words.join(" ");
  }
  if (words.length > 3) {
    return words.slice(0, 3).join(" ");
  }
  return fallback;
}

/**
 * Generates a clean 2–3 word case title from the incident category and structured
 * platform/payment context (never slicing raw narrative descriptions).
 */
export function deriveConciseCaseTitle(data: IntakeFormData): string {
  switch (data.category) {
    case "financial_fraud": {
      if (data.paymentMethod === "p2p_app") {
        return "UPI Payment Fraud";
      }
      if (data.paymentMethod === "credit_debit") {
        return "Card Payment Fraud";
      }
      if (data.paymentMethod === "wire_transfer") {
        return "Bank Transfer Fraud";
      }
      if (data.paymentMethod === "crypto") {
        return "Crypto Payment Fraud";
      }
      return "Financial Fraud";
    }
    case "phishing": {
      if (data.infoShared === "financial") {
        return "Payment Phishing Attempt";
      }
      if (data.infoShared === "credentials") {
        return "Credential Phishing Attempt";
      }
      return "Phishing Attempt";
    }
    case "account_compromise": {
      const platform = extractSinglePlatformWord(data.affectedService);
      return platform
        ? clampToTwoOrThreeWords(`${platform} Account Takeover`, "Account Takeover")
        : "Account Takeover";
    }
    case "online_harassment": {
      const platform = extractSinglePlatformWord(data.harassmentPlatform);
      if (data.harassmentType === "impersonation") {
        return platform
          ? clampToTwoOrThreeWords(`${platform} Impersonation`, "Online Impersonation")
          : "Online Impersonation";
      }
      if (data.harassmentType === "threats") {
        return platform
          ? clampToTwoOrThreeWords(`${platform} Extortion Threats`, "Online Extortion Threats")
          : "Online Extortion Threats";
      }
      if (data.harassmentType === "doxxing") {
        return platform
          ? clampToTwoOrThreeWords(`${platform} Privacy Exposure`, "Online Privacy Exposure")
          : "Online Privacy Exposure";
      }
      return platform
        ? clampToTwoOrThreeWords(`${platform} Harassment`, "Online Harassment")
        : "Online Harassment";
    }
    case "identity_misuse": {
      if (data.misusedInfoType === "ssn") {
        return "Identity Document Misuse";
      }
      if (data.misusedInfoType === "credit_card") {
        return "Financial Identity Misuse";
      }
      if (data.misusedInfoType === "photo_profile") {
        return "Profile Identity Misuse";
      }
      return "Identity Misuse";
    }
    case "other":
      return data.transactionOccurred === "yes"
        ? "Cyber Extortion Incident"
        : "Cyber Incident";
    default:
      return "Cyber Incident";
  }
}

const CATEGORY_SPECIFIC_FIELDS: Record<
  IncidentCategory,
  Set<keyof IntakeFormData>
> = {
  financial_fraud: new Set([
    "paymentMethod",
    "transactionOccurred",
    "approximateAmount",
  ]),
  phishing: new Set(["linkOpened", "infoShared"]),
  account_compromise: new Set([
    "affectedService",
    "canAccessAccount",
    "unusualActivityObserved",
  ]),
  identity_misuse: new Set(["misusedInfoType", "misuseLocation"]),
  online_harassment: new Set([
    "harassmentPlatform",
    "harassmentType",
    "isOngoing",
  ]),
  other: new Set(["otherClarification", "transactionOccurred"]),
};

const ALL_CATEGORY_SPECIFIC_FIELDS: (keyof IntakeFormData)[] = [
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

export function isFieldActiveForCategory(
  category: IncidentCategory | "",
  field: keyof IntakeFormData
): boolean {
  if (!category) return false;
  return CATEGORY_SPECIFIC_FIELDS[category]?.has(field) ?? false;
}

const EXACT_UNCERTAINTY_VALUES = new Set([
  "unsure",
  "unsure yet",
  "unknown",
  "not sure",
  "not sure yet",
  "not certain",
  "not clear",
  "i am not sure",
  "i'm not sure",
  "im not sure",
  "i don't know",
  "i dont know",
  "i do not know",
  "don't know",
  "dont know",
  "do not know",
  "don't know yet",
  "dont know yet",
  "idk",
  "don't remember",
  "dont remember",
  "do not remember",
  "i don't remember",
  "i dont remember",
  "i do not remember",
  "can't remember",
  "cant remember",
  "cannot remember",
  "i can't remember",
  "i cant remember",
  "i cannot remember",
  "don't recall",
  "dont recall",
  "can't recall",
  "cant recall",
  "cannot recall",
  "i don't recall",
  "i can't recall",
  "no idea",
  "hard to say",
  "haven't checked",
  "have not checked",
  "not checked",
  "not checked yet",
  "maybe",
  "perhaps",
  "possibly",
  "probably",
  "unconfirmed",
  "unclear",
  "forgot",
  "forgotten",
  "tbd",
  "to be confirmed",
]);

function normalizeUncertaintyPhrase(value: string): string {
  return value
    .replace(/[\u2018\u2019\u201B\u02BC]/g, "'")
    .trim()
    .replace(/^[\s.,;!?'"-]+|[\s.,;!?'"-]+$/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export type EpistemicClassification =
  | "empty"
  | "confirmed"
  | "unconfirmed"
  | "suspected";

export function isExplicitNegativeAnswer(value?: string): boolean {
  if (!value) return false;
  const normalized = normalizeUncertaintyPhrase(value);
  if (!normalized) return false;
  if (
    /\b(?:not\s+(?:really\s+)?sure|unsure|i\s+don'?t\s+know|don'?t\s+know|don'?t\s+remember|can'?t\s+remember|maybe|perhaps|possibly|suspect)\b/i.test(
      normalized
    )
  ) {
    return false;
  }
  return (
    normalized === "no" ||
    normalized === "none" ||
    normalized === "never" ||
    /^(?:no|nope|nah|none|never)\b(?:[,\s]+|$)/i.test(normalized) ||
    /\b(?:no\s+(?:transaction|transfer|debit|money|funds|loss|information|details|link|contact)|did\s+not\s+(?:open|click|share|enter|occur|happen)|didn'?t\s+(?:open|click|share|enter)|can\s+still\s+access|closed\s+before)\b/i.test(
      normalized
    )
  );
}

/**
 * Returns true ONLY for standalone pure uncertainty responses (e.g. "I don't know",
 * "not sure", "can't remember", "maybe", "unsure") without descriptive incident
 * facts or clauses attached. Prevents discarding mixed opening narratives.
 */
export function isPureUncertaintyResponse(value?: string): boolean {
  if (!value) return false;
  const normalized = normalizeUncertaintyPhrase(value);
  if (!normalized) return false;

  const stripped = normalized
    .replace(/^(?:sorry|actually|honestly|well|umm?|hmm?)\s*,?\s*/i, "")
    .replace(/\s*(?:right now|at the moment|for now|honestly|sorry)$/i, "")
    .trim();

  if (EXACT_UNCERTAINTY_VALUES.has(stripped)) {
    return true;
  }

  const words = stripped.split(/\s+/);
  return (
    words.length <= 5 &&
    !/\b(but|however|although|except|because|on|via|through|inr|rs|\d)\b/i.test(
      stripped
    ) &&
    !/₹/.test(stripped) &&
    (/\b(?:i\s+)?(?:do\s+not|don'?t|can'?t|cannot|unable\s+to)\s+(?:know|remember|recall|verify|tell|say|confirm|recollect)\b/i.test(
      stripped
    ) ||
      /\b(?:not\s+(?:really\s+)?sure|unsure|uncertain|not\s+certain|hard\s+to\s+say|no\s+idea|haven'?t\s+checked|have\s+not\s+checked|maybe|unknown)\b/i.test(
        stripped
      ))
  );
}

/**
 * Recognizes hedged or suspected statements ("I suspect...", "I think...",
 * "possibly...", "may have...", "Maybe ₹15,000 was debited.") separately
 * from pure ignorance or confirmed facts.
 */
export function isSuspectedStatement(value?: string): boolean {
  if (!value) return false;
  const normalized = normalizeUncertaintyPhrase(value);
  if (!normalized) return false;
  if (EXACT_UNCERTAINTY_VALUES.has(normalized)) return false;

  return (
    /\b(?:i\s+)?suspect(?:ed|s|ing)?\b/i.test(normalized) ||
    /\b(?:i\s+)?(?:think|thought|believe|guess)\b/i.test(normalized) ||
    /\b(?:may|might|could)\s+have\b/i.test(normalized) ||
    /\b(?:possibly|probably|perhaps|allegedly|apparently|seemingly|presum(?:ably|ed))\b/i.test(
      normalized
    ) ||
    /\bmaybe\s+\S+/i.test(normalized) ||
    /\b(?:it\s+)?(?:seems|appears|looks)\s+(?:like|as\s+if|that|to\s+be)\b/i.test(
      normalized
    )
  );
}

/**
 * Normalizes canonical and natural-language uncertainty responses
 * (e.g. "I don't know", "not sure", "don't remember", "can't remember",
 * "maybe", "unknown", "unsure") to canonical "unsure".
 * Explicit negative answers (e.g. "No transaction occurred.") remain preserved.
 */
export function normalizeUncertaintyValue(value?: string): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed) return "";

  if (isExplicitNegativeAnswer(trimmed)) {
    return trimmed;
  }

  const normalized = normalizeUncertaintyPhrase(trimmed);
  if (!normalized) return "";

  if (EXACT_UNCERTAINTY_VALUES.has(normalized)) {
    return "unsure";
  }

  if (
    /\b(?:i\s+)?(?:do\s+not|don'?t|can'?t|cannot|unable\s+to)\s+(?:know|remember|recall|verify|tell|say|confirm|recollect)\b/i.test(
      normalized
    ) ||
    /\b(?:not\s+(?:really\s+)?sure|unsure|uncertain|not\s+certain|hard\s+to\s+say|no\s+idea|haven'?t\s+checked|have\s+not\s+checked)\b/i.test(
      normalized
    ) ||
    /\b(?:maybe|perhaps|possibly|unknown|unconfirmed)\b/i.test(normalized)
  ) {
    return "unsure";
  }

  return trimmed;
}

export function classifyEpistemicStatus(value?: string): EpistemicClassification {
  if (!value || !value.trim()) return "empty";
  if (isExplicitNegativeAnswer(value)) return "confirmed";
  if (isPureUncertaintyResponse(value)) return "unconfirmed";
  if (isSuspectedStatement(value)) return "suspected";
  if (normalizeUncertaintyValue(value) === "unsure") return "unconfirmed";
  return "confirmed";
}

export function isUnconfirmedOptionValue(value?: string): boolean {
  return Boolean(value?.trim()) && normalizeUncertaintyValue(value) === "unsure";
}

export function getConfirmedFieldValue(value?: string): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return "";
  const status = classifyEpistemicStatus(trimmed);
  return status === "confirmed" ? trimmed : "";
}

/**
 * Detects conversational narrative sentences so they are not accidentally stored
 * directly inside short platform/service identifier fields (e.g. "Instagram").
 */
export function isConversationalSentence(value?: string): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (isExplicitNegativeAnswer(trimmed)) return true;
  if (isSuspectedStatement(trimmed)) return true;
  const words = trimmed.split(/\s+/);
  if (words.length > 5) return true;
  if (/[.!?]$/.test(trimmed) && words.length >= 3) return true;
  return /\b(?:i\s+(?:am|was|had|have|can|cannot|can't|don't|dont|do|noticed|received|created|think|suspect)|someone|anyone|they|because|already\s+told|was\s+(?:impersonated|hacked|debited|accessed|created)|still\s+access)\b/i.test(
    trimmed
  );
}

export function getConfirmedIdentifierValue(value?: string): string {
  const confirmed = getConfirmedFieldValue(value);
  if (!confirmed) return "";
  return isConversationalSentence(confirmed) ? "" : confirmed;
}

export interface StructuredDetailRow {
  field: keyof IntakeFormData;
  label: string;
  value: string;
  isUnconfirmed: boolean;
  epistemicStatus: EpistemicClassification;
}

export function isFinancialContextForData(data: IntakeFormData): boolean {
  return (
    data.category === "financial_fraud" ||
    (data.category === "other" && data.transactionOccurred === "yes") ||
    (data.category === "phishing" && data.infoShared === "financial")
  );
}

export function getPreservedOtherCategoryFields(
  data: IntakeFormData
): (keyof IntakeFormData)[] {
  return ALL_CATEGORY_SPECIFIC_FIELDS.filter((field) => {
    if (isFieldActiveForCategory(data.category, field)) return false;
    const val = data[field];
    return typeof val === "string" && val.trim().length > 0;
  });
}

export function formatIndicatorLabel(code: string): string {
  const trimmed = code.trim();
  if (!trimmed) return "";
  return (
    VALUE_LABELS.unusualActivityObserved?.[trimmed] ??
    VALUE_LABELS.harassmentType?.[trimmed] ??
    VALUE_LABELS.misusedInfoType?.[trimmed] ??
    trimmed
  );
}

export function extractConfirmedObservedIndicators(
  data: IntakeFormData
): { code: string; label: string }[] {
  if (!Array.isArray(data.observedIndicators)) return [];
  const seen = new Set<string>();
  const results: { code: string; label: string }[] = [];
  for (const raw of data.observedIndicators) {
    if (typeof raw !== "string") continue;
    const code = raw.trim();
    if (!code || isUnconfirmedOptionValue(code) || seen.has(code)) continue;
    seen.add(code);
    results.push({ code, label: formatIndicatorLabel(code) });
  }
  return results;
}

export function extractSuspectedIndicators(
  data: IntakeFormData
): { code: string; label: string }[] {
  if (!Array.isArray(data.suspectedIndicators)) return [];
  const seen = new Set<string>();
  const results: { code: string; label: string }[] = [];
  for (const raw of data.suspectedIndicators) {
    if (typeof raw !== "string") continue;
    const code = raw.trim();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    results.push({ code, label: formatIndicatorLabel(code) });
  }
  return results;
}

const CANONICAL_UNUSUAL_ACTIVITY_CODES = new Set([
  "password_changed",
  "mfa_added",
  "messages_sent",
]);

const CANONICAL_HARASSMENT_TYPE_CODES = new Set([
  "doxxing",
  "threats",
  "impersonation",
  "stalking",
]);

/**
 * Removes an activity indicator consistently across observedIndicators and
 * matching scalar fields (unusualActivityObserved / harassmentType), promoting
 * any remaining compatible indicator cleanly without leaving stale entries.
 */
export function removeActivityIndicator(
  data: IntakeFormData,
  indicatorCode: string
): Partial<IntakeFormData> {
  const target = indicatorCode.trim();
  const nextIndicators = Array.isArray(data.observedIndicators)
    ? data.observedIndicators.filter((c) => c !== target)
    : undefined;

  const updates: Partial<IntakeFormData> = {};
  if (Array.isArray(data.observedIndicators)) {
    updates.observedIndicators = nextIndicators;
  }

  if (data.unusualActivityObserved === target) {
    const replacement = (nextIndicators ?? []).find((c) =>
      CANONICAL_UNUSUAL_ACTIVITY_CODES.has(c)
    );
    updates.unusualActivityObserved = replacement ?? "";
  }

  if (data.harassmentType === target) {
    const replacement = (nextIndicators ?? []).find((c) =>
      CANONICAL_HARASSMENT_TYPE_CODES.has(c)
    );
    updates.harassmentType = replacement ?? "";
  }

  return updates;
}

/**
 * Clears a structured detail field while synchronizing observedIndicators so
 * no orphaned indicator codes remain when a scalar field is removed.
 */
export function clearStructuredDetailField(
  data: IntakeFormData,
  field: keyof IntakeFormData
): Partial<IntakeFormData> {
  if (field === "unusualActivityObserved") {
    const current = data.unusualActivityObserved?.trim();
    if (current) {
      return removeActivityIndicator(data, current);
    }
    return {
      unusualActivityObserved: "",
      ...(Array.isArray(data.observedIndicators)
        ? { observedIndicators: [] }
        : {}),
    };
  }

  if (field === "harassmentType") {
    const current = data.harassmentType?.trim();
    if (current) {
      return removeActivityIndicator(data, current);
    }
    return { harassmentType: "" };
  }

  if (field === "observedIndicators") {
    const keepScalar =
      data.unusualActivityObserved?.trim() || data.harassmentType?.trim() || "";
    const filtered = keepScalar
      ? (data.observedIndicators ?? []).filter((c) => c === keepScalar)
      : [];
    return { observedIndicators: filtered };
  }

  return { [field]: "" };
}

/**
 * Synchronizes a scalar indicator change (e.g. from quick-reply selection)
 * with observedIndicators so stale previous scalar values are replaced.
 */
export function syncScalarIndicatorUpdate(
  data: IntakeFormData,
  field: "unusualActivityObserved" | "harassmentType",
  nextValue: string
): Partial<IntakeFormData> {
  const previous = data[field]?.trim() ?? "";
  const updates: Partial<IntakeFormData> = { [field]: nextValue };

  if (Array.isArray(data.observedIndicators)) {
    let nextIndicators = data.observedIndicators.filter((c) => c !== previous);
    if (
      nextValue &&
      !isUnconfirmedOptionValue(nextValue) &&
      !nextIndicators.includes(nextValue)
    ) {
      nextIndicators = [nextValue, ...nextIndicators];
    }
    updates.observedIndicators = nextIndicators;
  }

  return updates;
}

export function extractAffectedAccounts(data: IntakeFormData): string[] {
  const items: string[] = [];
  const affectedService = getConfirmedIdentifierValue(data.affectedService);
  if (
    isFieldActiveForCategory(data.category, "affectedService") &&
    affectedService
  ) {
    items.push(affectedService);
  }
  const harassmentPlatform = getConfirmedIdentifierValue(data.harassmentPlatform);
  if (
    isFieldActiveForCategory(data.category, "harassmentPlatform") &&
    harassmentPlatform
  ) {
    items.push(harassmentPlatform);
  }
  if (
    isFieldActiveForCategory(data.category, "paymentMethod") &&
    data.paymentMethod &&
    !isUnconfirmedOptionValue(data.paymentMethod)
  ) {
    items.push(formatFieldValue("paymentMethod", data.paymentMethod));
  }
  if (
    isFieldActiveForCategory(data.category, "misuseLocation") &&
    data.misuseLocation &&
    !isUnconfirmedOptionValue(data.misuseLocation)
  ) {
    items.push(formatFieldValue("misuseLocation", data.misuseLocation));
  }
  return items;
}

function collectActiveDetailRows(data: IntakeFormData): StructuredDetailRow[] {
  const fieldDefs: {
    field: keyof IntakeFormData;
    label: string;
    rawValue?: string;
    format?: boolean;
    identifierOnly?: boolean;
    alwaysActive?: boolean;
  }[] = [
    { field: "paymentMethod", label: "Payment method", rawValue: data.paymentMethod, format: true },
    {
      field: "transactionOccurred",
      label: data.category === "other" ? "Payment or ransom demanded" : "Transaction occurred",
      rawValue: data.transactionOccurred,
      format: true,
    },
    { field: "approximateAmount", label: "Approximate amount", rawValue: data.approximateAmount, format: true },
    { field: "linkOpened", label: "Link or attachment opened", rawValue: data.linkOpened, format: true },
    { field: "infoShared", label: "Information shared", rawValue: data.infoShared, format: true },
    { field: "affectedService", label: "Affected account or service", rawValue: data.affectedService, format: false, identifierOnly: true },
    { field: "canAccessAccount", label: "Account access status", rawValue: data.canAccessAccount, format: true },
    { field: "unusualActivityObserved", label: "Unusual activity noticed", rawValue: data.unusualActivityObserved, format: true },
    { field: "misusedInfoType", label: "Information potentially misused", rawValue: data.misusedInfoType, format: true },
    { field: "misuseLocation", label: "Where misuse was noticed", rawValue: data.misuseLocation, format: true },
    { field: "harassmentPlatform", label: "Platform or app involved", rawValue: data.harassmentPlatform, format: false, identifierOnly: true },
    { field: "harassmentType", label: "Incident type", rawValue: data.harassmentType, format: true },
    { field: "isOngoing", label: "Ongoing status", rawValue: data.isOngoing, format: true },
    { field: "otherClarification", label: "Observed behavior", rawValue: data.otherClarification, format: false },
    { field: "suspectIdentifiers", label: "User-reported external identifiers", rawValue: data.suspectIdentifiers, format: false, alwaysActive: true },
    { field: "unconfirmedSuspectIdentifiers", label: "Suspected / unverified external identifiers", rawValue: data.unconfirmedSuspectIdentifiers, format: false, alwaysActive: true },
  ];

  const rows: StructuredDetailRow[] = [];
  for (const def of fieldDefs) {
    if (!def.alwaysActive && !isFieldActiveForCategory(data.category, def.field)) continue;
    const trimmed = def.rawValue?.trim();
    if (!trimmed) continue;
    let status = classifyEpistemicStatus(trimmed);
    if (def.field === "unconfirmedSuspectIdentifiers") {
      status = "suspected";
    } else if (
      status === "confirmed" &&
      def.identifierOnly &&
      isConversationalSentence(trimmed)
    ) {
      status = "unconfirmed";
    }
    rows.push({
      field: def.field,
      label: def.label,
      value: def.format ? formatFieldValue(def.field, trimmed) : trimmed,
      isUnconfirmed: status !== "confirmed",
      epistemicStatus: status,
    });
  }

  const confirmedIndicators = extractConfirmedObservedIndicators(data).filter(
    (ind) =>
      ind.code !== data.unusualActivityObserved &&
      ind.code !== data.harassmentType
  );
  if (confirmedIndicators.length > 0) {
    rows.push({
      field: "observedIndicators",
      label: "Additional observed indicators",
      value: confirmedIndicators.map((i) => i.label).join("; "),
      isUnconfirmed: false,
      epistemicStatus: "confirmed",
    });
  }

  return rows;
}

/**
 * Returns ONLY confirmed category-active incident facts (excludes unconfirmed & suspected values).
 */
export function extractStructuredDetails(
  data: IntakeFormData
): { field: keyof IntakeFormData; label: string; value: string }[] {
  return collectActiveDetailRows(data)
    .filter((row) => row.epistemicStatus === "confirmed")
    .map(({ field, label, value }) => ({ field, label, value }));
}

/**
 * Returns category-active fields marked unconfirmed ("unsure"/"unknown"/uncertain/conversational)
 * or suspected by the user.
 */
export function extractUnconfirmedDetails(
  data: IntakeFormData
): { field: keyof IntakeFormData; label: string; value: string }[] {
  return collectActiveDetailRows(data)
    .filter((row) => row.isUnconfirmed)
    .map(({ field, label, value }) => ({ field, label, value }));
}

/**
 * Extracts suspected/hedged statements separately from confirmed facts across
 * active fields and the user's narrative ("I suspect...", "I think...", "may have...", "Maybe ...").
 */
export function extractSuspectedDetails(
  data: IntakeFormData
): { source: "narrative" | "field"; label: string; value: string }[] {
  const results: { source: "narrative" | "field"; label: string; value: string }[] = [];
  const seen = new Set<string>();

  for (const row of collectActiveDetailRows(data)) {
    if (row.epistemicStatus === "suspected") {
      const key = row.value.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        results.push({ source: "field", label: row.label, value: row.value });
      }
    }
  }

  for (const suspInd of extractSuspectedIndicators(data)) {
    const key = `suspected-ind::${suspInd.label.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      results.push({
        source: "field",
        label: "Suspected conduct indicator (unverified)",
        value: suspInd.label,
      });
    }
  }

  const desc = data.description?.trim() ?? "";
  if (desc) {
    const clauses = desc
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const clause of clauses) {
      if (isSuspectedStatement(clause)) {
        const key = clause.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          results.push({
            source: "narrative",
            label: "Suspected statement in narrative",
            value: clause,
          });
        }
      }
    }
  }

  return results;
}

export interface MissingReportField {
  id: string;
  label: string;
  isOptional?: boolean;
  isSkipped?: boolean;
  isClarificationCheck?: boolean;
}

export function isImpersonationContext(data: IntakeFormData): boolean {
  return (
    (data.category === "online_harassment" &&
      data.harassmentType === "impersonation") ||
    (data.category === "identity_misuse" &&
      data.misusedInfoType === "photo_profile")
  );
}

/**
 * Lists important unanswered fields and incident-specific clarifications for the
 * active incident pattern, distinguishing optional/skipped prompts from essential details.
 */
export function extractMissingReportFields(
  data: IntakeFormData
): MissingReportField[] {
  const missing: MissingReportField[] = [];
  const skipped = new Set(data.skippedQuestionIds ?? []);
  const impersonation = isImpersonationContext(data);
  const desc = data.description ?? "";

  if (
    !getConfirmedFieldValue(data.approximateIncidentDate) &&
    !getConfirmedFieldValue(data.approximateIncidentTime)
  ) {
    missing.push({
      id: "missing-timeline",
      label: impersonation
        ? "When the impersonating profile was first noticed"
        : "Approximate date or time when first noticed",
      isOptional: !impersonation,
      isSkipped: skipped.has("approximateIncidentDate"),
      isClarificationCheck: impersonation,
    });
  }

  if (data.category) {
    for (const q of getQuestionsForCategory(data.category)) {
      if (q.field === "approximateIncidentDate") continue;
      const val = data[q.field];
      if (!val || (typeof val === "string" && val.trim() === "")) {
        const isOptional = /\(Optional\)$/i.test(q.prompt);
        missing.push({
          id: `missing-${q.id}`,
          label: q.prompt.replace(/\s*\(Optional\)$/i, ""),
          isOptional,
          isSkipped: skipped.has(q.id),
        });
      }
    }
  }

  if (impersonation) {
    if (!getConfirmedFieldValue(data.suspectIdentifiers)) {
      missing.push({
        id: "missing-profile-identifier",
        label: "Exact offending profile URL or username",
        isOptional: false,
        isSkipped: skipped.has("suspectIdentifiers"),
        isClarificationCheck: true,
      });
    }

    if (
      data.isOngoing === "ceased" &&
      !/\b(?:removed|deleted|taken down|deactivated|suspended|no longer exists)\b/i.test(
        desc
      )
    ) {
      missing.push({
        id: "missing-account-removal-status",
        label:
          "Whether the impersonating profile is still visible or has been removed (activity stopping does not confirm removal)",
        isOptional: false,
        isClarificationCheck: true,
      });
    }

    if (
      !/\b(?:follower|followers|friend|friends|contact|contacts|messaged|dm|reached out)\b/i.test(
        desc
      ) &&
      !(data.observedIndicators ?? []).includes("messages_sent")
    ) {
      missing.push({
        id: "missing-contacted-followers",
        label: "Whether the impersonating account contacted followers or friends",
        isOptional: false,
        isClarificationCheck: true,
      });
    }

    if (
      !/\b(?:money|pay|payment|upi|rs\.?|rupee|rupees|transfer|loan|extort|blackmail|fund|cash)\b/i.test(
        desc
      ) &&
      !/₹/.test(desc)
    ) {
      missing.push({
        id: "missing-money-requested",
        label: "Whether the account requested money or financial details",
        isOptional: false,
        isClarificationCheck: true,
      });
    }

    if (
      !/\b(?:photo|photos|picture|pictures|image|images|dp|avatar|selfie|name|bio|phone|number|aadhaar|pan)\b/i.test(
        desc
      ) &&
      !data.misusedInfoType
    ) {
      missing.push({
        id: "missing-identifying-info-used",
        label: "Whether your photos, name, or other identifying details were used",
        isOptional: false,
        isClarificationCheck: true,
      });
    }
  }

  return missing;
}

export function deriveReportedEvents(data: IntakeFormData): ReportedEvent[] {
  const events: ReportedEvent[] = [];
  const datePart = getConfirmedFieldValue(data.approximateIncidentDate);
  const timePart = getConfirmedFieldValue(data.approximateIncidentTime);

  if (datePart || timePart) {
    events.push({
      id: "ev-time",
      title: "First noticed by reporter",
      detail: `${datePart} ${timePart}`.trim(),
      source: "intake_answer",
    });
  }

  if (data.description.trim().length > 0) {
    events.push({
      id: "ev-narrative",
      title: "Incident described",
      detail:
        data.description.trim().length > 140
          ? `${data.description.trim().slice(0, 140)}…`
          : data.description.trim(),
      source: "user_narrative",
    });
  }

  if (
    isFieldActiveForCategory(data.category, "transactionOccurred") &&
    data.transactionOccurred === "yes"
  ) {
    const confirmedAmount = getConfirmedFieldValue(data.approximateAmount);
    events.push({
      id: "ev-tx",
      title: "Funds transfer reported",
      detail:
        isFieldActiveForCategory(data.category, "approximateAmount") &&
        confirmedAmount
          ? `Reported amount: ${confirmedAmount}`
          : "Reporter indicated funds left the account.",
      source: "intake_answer",
    });
  }

  if (
    isFieldActiveForCategory(data.category, "linkOpened") &&
    data.linkOpened === "yes"
  ) {
    events.push({
      id: "ev-link",
      title: "Suspicious link or attachment opened",
      detail:
        isFieldActiveForCategory(data.category, "infoShared") && data.infoShared
          ? `Information shared: ${formatFieldValue("infoShared", data.infoShared)}`
          : "Link/file interaction reported.",
      source: "intake_answer",
    });
  }

  if (
    isFieldActiveForCategory(data.category, "canAccessAccount") &&
    data.canAccessAccount === "completely_locked"
  ) {
    events.push({
      id: "ev-locked",
      title: "Account lockout reported",
      detail:
        getConfirmedIdentifierValue(data.affectedService) ||
        "Affected service access lost.",
      source: "intake_answer",
    });
  }

  const indicatorLabels: string[] = [];
  if (
    isFieldActiveForCategory(data.category, "unusualActivityObserved") &&
    data.unusualActivityObserved &&
    !isUnconfirmedOptionValue(data.unusualActivityObserved)
  ) {
    indicatorLabels.push(
      formatFieldValue("unusualActivityObserved", data.unusualActivityObserved)
    );
  }
  for (const ind of extractConfirmedObservedIndicators(data)) {
    if (!indicatorLabels.includes(ind.label)) {
      indicatorLabels.push(ind.label);
    }
  }
  if (indicatorLabels.length > 0) {
    events.push({
      id: "ev-indicators",
      title: "Confirmed incident indicators",
      detail: indicatorLabels.join("; "),
      source: "intake_answer",
    });
  }

  const confirmedSuspectIds = getConfirmedFieldValue(data.suspectIdentifiers);
  if (confirmedSuspectIds) {
    events.push({
      id: "ev-suspect-ids",
      title: "User-reported external identifiers",
      detail: confirmedSuspectIds,
      source: "intake_answer",
    });
  }

  if (data.evidenceFiles.length > 0) {
    events.push({
      id: "ev-files",
      title: "Supporting files attached",
      detail: `${data.evidenceFiles.length} file${
        data.evidenceFiles.length === 1 ? "" : "s"
      } added by reporter.`,
      source: "evidence",
    });
  }

  return events;
}

export function buildPlainTextReport(data: IntakeFormData): string {
  const catTitle = getCategoryMeta(data.category)?.title || "Not specified";
  const confirmed = extractStructuredDetails(data);
  const unconfirmed = [...extractUnconfirmedDetails(data)];
  const missing = extractMissingReportFields(data);
  const datePart = getConfirmedFieldValue(data.approximateIncidentDate);
  const timePart = getConfirmedFieldValue(data.approximateIncidentTime);
  const timeline = `${datePart} ${timePart}`.trim();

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

  const lines: string[] = [
    "CYBERX — ORGANIZED INCIDENT REPORT (SELF-REPORTED SUMMARY)",
    "==========================================================",
    `Category: ${catTitle}`,
    timeline ? `When First Noticed: ${timeline}` : "When First Noticed: Not provided",
    "",
    "User-Provided Incident Description:",
    data.description.trim() || "Not provided",
    "",
    "Confirmed Incident Facts:",
    ...(confirmed.length > 0
      ? confirmed.map((d) => `- ${d.label}: ${d.value}`)
      : ["- None specified yet"]),
    "",
    "Unconfirmed Information:",
    ...(unconfirmed.length > 0
      ? unconfirmed.map((u) => `- ${u.label}: ${u.value}`)
      : ["- None marked unconfirmed"]),
    "",
    "Missing Details:",
    ...(missing.length > 0
      ? missing.map((m) => `- ${m.label}`)
      : ["- All key intake prompts answered"]),
    "",
    "Supporting Evidence Attached (Metadata Only):",
    ...(data.evidenceFiles.length > 0
      ? data.evidenceFiles.map((f) => `- ${f.name} (${f.type || "Document"})`)
      : ["- None attached"]),
    "",
    isFinancialContextForData(data)
      ? "Official Reporting (India): National Cyber Crime Reporting Portal (https://cybercrime.gov.in/) | Helpline 1930 for financial cyber fraud."
      : "Official Reporting (India): National Cyber Crime Reporting Portal (https://cybercrime.gov.in/).",
    "Note: This summary organizes confirmed information provided by the user during guided intake. It does not replace official law enforcement or bank reporting.",
  ];

  const hasSuspectedNote = extractSuspectedDetails(data).length > 0;
  return lines.join("\n") + (hasSuspectedNote ? "" : "");
}

// ============================================================================
// Phase 4 Step 2B — Deterministic Candidate Fact Extraction & Resolution
// ============================================================================

export interface CandidateExtractionOptions {
  category?: IncidentCategory | "";
  existingData?: IntakeFormData;
  idPrefix?: string;
}

interface EpistemicClause {
  text: string;
  epistemic: CandidateEpistemicState;
}

const KNOWN_PLATFORM_RULES: { label: string; regex: RegExp; isPaymentOnly?: boolean }[] = [
  { label: "Instagram", regex: /\b(?:instagram|insta)\b/i },
  { label: "Gmail", regex: /\bgmail\b/i },
  { label: "WhatsApp", regex: /\bwhatsapp\b/i },
  { label: "Facebook", regex: /\bfacebook\b/i },
  { label: "Telegram", regex: /\btelegram\b/i },
  { label: "Snapchat", regex: /\bsnapchat\b/i },
  { label: "X / Twitter", regex: /\b(?:twitter|x\.com)\b/i },
  { label: "YouTube", regex: /\byoutube\b/i },
  { label: "LinkedIn", regex: /\blinkedin\b/i },
  { label: "Outlook", regex: /\boutlook\b/i },
  { label: "Yahoo Mail", regex: /\byahoo(?:\s+mail)?\b/i },
  { label: "Amazon", regex: /\bamazon\b/i },
  { label: "Flipkart", regex: /\bflipkart\b/i },
  { label: "GPay / Google Pay", regex: /\b(?:gpay|google\s+pay)\b/i, isPaymentOnly: true },
  { label: "PhonePe", regex: /\bphonepe\b/i, isPaymentOnly: true },
  { label: "Paytm", regex: /\bpaytm\b/i, isPaymentOnly: true },
  { label: "Net Banking", regex: /\bnet\s?banking\b/i, isPaymentOnly: true },
];

function splitIntoEpistemicClauses(text: string): EpistemicClause[] {
  const rawParts = text
    .split(/(?<!\b(?:rs|mr|ms|dr|st))\.(?:\s+|$)|;\s*|\n+|,\s+(?!\d)|\s+(?=(?:but|however|although|though|yet)\b|(?:and|or)\s+(?:i\s+)?(?:suspect|think|believe|maybe|perhaps|possibly|probably|don'?t\s+know|not\s+sure)\b)/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const clauses: EpistemicClause[] = rawParts.map((part) => {
    const status = classifyEpistemicStatus(part);
    const epistemic: CandidateEpistemicState =
      status === "suspected"
        ? "suspected"
        : status === "unconfirmed" ||
            /\b(?:not\s+(?:certain|sure)|uncertain|don'?t\s+(?:know|remember)|can'?t\s+(?:remember|recall))\b/i.test(
              part
            )
          ? "uncertain"
          : "confirmed";
    return { text: part, epistemic };
  });

  // If a trailing pure-uncertainty clause follows ("... , but I'm not certain."), mark the preceding clause unconfirmed/suspected too
  for (let i = 1; i < clauses.length; i++) {
    const cur = clauses[i];
    if (
      cur.epistemic === "uncertain" &&
      /\b(?:but|however|though)\s+(?:i'?m\s+)?not\s+(?:certain|sure)\b/i.test(
        cur.text
      )
    ) {
      if (clauses[i - 1].epistemic === "confirmed") {
        clauses[i - 1].epistemic = "suspected";
      }
    }
  }

  return clauses;
}

function getAlreadyConfirmedSet(existingData?: IntakeFormData): Set<keyof IntakeFormData> {
  const confirmed = new Set<keyof IntakeFormData>();
  if (!existingData) return confirmed;

  if (getConfirmedIdentifierValue(existingData.affectedService)) {
    confirmed.add("affectedService");
  }
  if (getConfirmedIdentifierValue(existingData.harassmentPlatform)) {
    confirmed.add("harassmentPlatform");
  }
  if (getConfirmedFieldValue(existingData.approximateAmount)) {
    confirmed.add("approximateAmount");
  }
  if (getConfirmedFieldValue(existingData.approximateIncidentDate)) {
    confirmed.add("approximateIncidentDate");
  }
  if (getConfirmedFieldValue(existingData.approximateIncidentTime)) {
    confirmed.add("approximateIncidentTime");
  }
  if (getConfirmedFieldValue(existingData.suspectIdentifiers)) {
    confirmed.add("suspectIdentifiers");
  }

  const scalarFields: (keyof IntakeFormData)[] = [
    "paymentMethod",
    "transactionOccurred",
    "linkOpened",
    "infoShared",
    "canAccessAccount",
    "unusualActivityObserved",
    "misusedInfoType",
    "misuseLocation",
    "harassmentType",
    "isOngoing",
    "otherClarification",
  ];
  for (const field of scalarFields) {
    const val = existingData[field];
    if (typeof val === "string" && val.trim() && !isUnconfirmedOptionValue(val)) {
      confirmed.add(field);
    }
  }

  return confirmed;
}

/**
 * Deterministically extracts structured candidate facts from user incident text
 * without modifying IntakeFormData. Separates confirmed clauses from uncertain
 * or suspected clauses so UI can require explicit confirm/unknown/reject review.
 */
export function extractCandidateFactsFromText(
  text: string,
  options?: CandidateExtractionOptions
): CandidateFactItem[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const clauses = splitIntoEpistemicClauses(trimmed);
  const existingData = options?.existingData;
  const effectiveCategory: IncidentCategory | "" =
    options?.category ||
    existingData?.category ||
    analyzeCategoryFromText(trimmed).category ||
    "";

  const alreadyConfirmed = getAlreadyConfirmedSet(existingData);
  const existingIndicators = new Set([
    ...(existingData?.observedIndicators ?? []),
    ...(existingData?.suspectedIndicators ?? []),
  ]);
  const idPrefix = options?.idPrefix || "cand";

  const candidates: CandidateFactItem[] = [];
  const seenKeys = new Set<string>();

  const pushCandidate = (
    item: Omit<CandidateFactItem, "id" | "status">
  ) => {
    const dedupKey = `${item.targetField}::${item.mode}::${item.value}`;
    if (seenKeys.has(dedupKey)) return;
    if (item.mode === "set_field" && alreadyConfirmed.has(item.targetField)) {
      // Never ask to re-confirm an already-confirmed field unless changing from unsure
      return;
    }
    if (item.mode === "add_indicator" && existingIndicators.has(item.value)) {
      return;
    }
    seenKeys.add(dedupKey);
    candidates.push({
      ...item,
      id: `${idPrefix}-${candidates.length + 1}`,
      status: "pending",
    });
  };

  // 1. Platform / Account / Service (clause-matched)
  for (const clause of clauses) {
    for (const rule of KNOWN_PLATFORM_RULES) {
      if (!rule.regex.test(clause.text)) continue;
      if (rule.isPaymentOnly && effectiveCategory !== "account_compromise") {
        // Payment apps map to paymentMethod under financial_fraud/general rather than affectedService
        continue;
      }

      if (effectiveCategory === "identity_misuse") {
        pushCandidate({
          label: "Where identity misuse appeared",
          targetField: "misuseLocation",
          value: "social_media",
          displayValue: `Social media or messaging app (${rule.label})`,
          mode: "set_field",
          epistemic: clause.epistemic,
          sourceClause: clause.text,
        });
      } else if (effectiveCategory === "online_harassment") {
        pushCandidate({
          label: "Platform or app involved",
          targetField: "harassmentPlatform",
          value: rule.label,
          displayValue: rule.label,
          mode: "set_field",
          epistemic: clause.epistemic,
          sourceClause: clause.text,
        });
      } else {
        pushCandidate({
          label: "Affected account or service",
          targetField: "affectedService",
          value: rule.label,
          displayValue: rule.label,
          mode: "set_field",
          epistemic: clause.epistemic,
          sourceClause: clause.text,
        });
      }
      break;
    }
  }

  // 2. Payment Method
  for (const clause of clauses) {
    let method: { value: string; label: string } | null = null;
    if (/\b(upi|gpay|google\s+pay|phonepe|paytm|bhim)\b/i.test(clause.text)) {
      method = { value: "p2p_app", label: "UPI / Payment App" };
    } else if (/\b(neft|rtgs|imps|wire\s+transfer|net\s?banking|bank\s+transfer)\b/i.test(clause.text)) {
      method = { value: "wire_transfer", label: "Bank Transfer (NEFT / RTGS / IMPS / Wire)" };
    } else if (/\b(credit\s+card|debit\s+card|visa\s+card|mastercard|rupay)\b/i.test(clause.text)) {
      method = { value: "credit_debit", label: "Credit or Debit Card" };
    } else if (/\b(crypto(?:currency)?|bitcoin|btc|usdt|ethereum|eth)\b/i.test(clause.text)) {
      method = { value: "crypto", label: "Cryptocurrency" };
    }

    if (method) {
      pushCandidate({
        label: "Payment method",
        targetField: "paymentMethod",
        value: method.value,
        displayValue: method.label,
        mode: "set_field",
        epistemic: clause.epistemic,
        sourceClause: clause.text,
      });
    }
  }

  // 3. Transaction Occurrence
  for (const clause of clauses) {
    if (
      /\b(no\s+(?:transaction|transfer|debit|money\s+left|funds\s+debited|payment)\b|(?:transaction|debit|transfer)\s+did\s+not\s+(?:occur|happen)|nothing\s+was\s+debited)\b/i.test(
        clause.text
      )
    ) {
      pushCandidate({
        label: "Transaction occurrence",
        targetField: "transactionOccurred",
        value: "no",
        displayValue: "No funds were debited",
        mode: "set_field",
        epistemic: clause.epistemic,
        sourceClause: clause.text,
      });
    } else if (
      /\b(debited|deducted|transferred|withdrawn|withdrew|siphoned|money\s+left|unauthorized\s+(?:(?:upi|bank|debit\s+card|credit\s+card|card|atm)\s+)?(?:transaction|transfer|debit|withdrawal|payment|charge|purchase))\b|\b(?:took|stolen|stole|lost)\s+(?:my\s+)?(?:money|funds|cash|rs\.?|inr|\d+|₹)/i.test(
        clause.text
      )
    ) {
      pushCandidate({
        label: "Transaction occurrence",
        targetField: "transactionOccurred",
        value: clause.epistemic === "confirmed" ? "yes" : "unsure",
        displayValue:
          clause.epistemic === "confirmed"
            ? "Yes, money left the account"
            : "Possible debit (unconfirmed — requires statement verification)",
        mode: "set_field",
        epistemic: clause.epistemic,
        sourceClause: clause.text,
      });
    }
  }

  // 4. Approximate Amount (numeric amount OR explicit amount uncertainty)
  for (const clause of clauses) {
    const amountMatch = clause.text.match(
      /(?:₹\s*\d[\d,]*(?:\.\d+)?|\b(?:inr|rs\.?|rupees)\s*\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s*(?:rupees|rs\.?|inr)\b)/i
    );
    if (amountMatch) {
      const rawAmt = amountMatch[0].replace(/\s+/g, " ").trim();
      pushCandidate({
        label: "Approximate amount",
        targetField: "approximateAmount",
        value: clause.epistemic === "confirmed" ? rawAmt : clause.text,
        displayValue:
          clause.epistemic === "confirmed"
            ? rawAmt
            : `${rawAmt} (${clause.epistemic})`,
        mode: "set_field",
        epistemic: clause.epistemic,
        sourceClause: clause.text,
      });
    } else if (
      clause.epistemic === "uncertain" &&
      /\b(amount|how\s+much|money|rs|rupees|inr)\b/i.test(clause.text)
    ) {
      pushCandidate({
        label: "Approximate amount",
        targetField: "approximateAmount",
        value: "unsure",
        displayValue: "Uncertain / Not remembered",
        mode: "set_field",
        epistemic: "uncertain",
        sourceClause: clause.text,
      });
    }
  }

  // 5. Incident Date and Time
  for (const clause of clauses) {
    const dateMatch = clause.text.match(
      /\b(today|yesterday|this\s+morning|this\s+afternoon|this\s+evening|last\s+night|tonight|earlier\s+today|last\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week)|\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+\d{4})?|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:,?\s+\d{4})?)\b/i
    );
    if (dateMatch) {
      const cleanDate = dateMatch[0].trim();
      pushCandidate({
        label: "Incident date",
        targetField: "approximateIncidentDate",
        value: clause.epistemic === "confirmed" ? cleanDate : clause.text,
        displayValue:
          clause.epistemic === "confirmed"
            ? cleanDate
            : `${cleanDate} (${clause.epistemic})`,
        mode: "set_field",
        epistemic: clause.epistemic,
        sourceClause: clause.text,
      });
    }

    const timeMatch = clause.text.match(
      /(?:around|about|approx\.?|at|near)?\s*\b\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)\b|\b\d{1,2}:\d{2}\b(?:\s*hrs)?/i
    );
    if (timeMatch) {
      const cleanTime = timeMatch[0].replace(/^at\s+/i, "").trim();
      pushCandidate({
        label: "Incident time",
        targetField: "approximateIncidentTime",
        value: clause.epistemic === "confirmed" ? cleanTime : clause.text,
        displayValue:
          clause.epistemic === "confirmed"
            ? cleanTime
            : `${cleanTime} (${clause.epistemic})`,
        mode: "set_field",
        epistemic: clause.epistemic,
        sourceClause: clause.text,
      });
    }
  }

  // 6. Account Access Status
  for (const clause of clauses) {
    if (
      /\b(locked\s+(?:me\s+)?out(?:\s+of\s+(?:my\s+)?account)?|cannot\s+(?:log\s?in|sign\s?in|access(?:\s+my\s+account)?)|can'?t\s+(?:log\s?in|sign\s?in|access(?:\s+my\s+account)?)|unable\s+to\s+(?:log\s?in|sign\s?in|access(?:\s+my\s+account)?)|lost\s+access\s+to\s+(?:my\s+)?account)\b/i.test(
        clause.text
      )
    ) {
      pushCandidate({
        label: "Account access status",
        targetField: "canAccessAccount",
        value: clause.epistemic === "confirmed" ? "completely_locked" : "unsure",
        displayValue:
          clause.epistemic === "confirmed"
            ? "No, I am locked out"
            : "Access status uncertain / suspected",
        mode: "set_field",
        epistemic: clause.epistemic,
        sourceClause: clause.text,
      });
    } else if (
      /\b(still\s+(?:able\s+to\s+)?access(?:\s+my\s+account)?|can\s+still\s+(?:log\s?in|sign\s?in|access(?:\s+my\s+account)?))\b/i.test(
        clause.text
      )
    ) {
      pushCandidate({
        label: "Account access status",
        targetField: "canAccessAccount",
        value: clause.epistemic === "confirmed" ? "yes_with_suspicion" : "unsure",
        displayValue: "Yes, but I see unusual activity",
        mode: "set_field",
        epistemic: clause.epistemic,
        sourceClause: clause.text,
      });
    } else if (/\b(access\s+keeps\s+dropping|intermittent\s+access)\b/i.test(clause.text)) {
      pushCandidate({
        label: "Account access status",
        targetField: "canAccessAccount",
        value: clause.epistemic === "confirmed" ? "intermittent" : "unsure",
        displayValue: "Access keeps dropping",
        mode: "set_field",
        epistemic: clause.epistemic,
        sourceClause: clause.text,
      });
    }
  }

  // 7. Unusual Account Activity (supports multiple indicators via observedIndicators!)
  let scalarUnusualUsed = alreadyConfirmed.has("unusualActivityObserved");
  const addActivityIndicator = (
    code: string,
    labelText: string,
    clause: EpistemicClause
  ) => {
    const isUnknownCode = code === "unknown";
    if (!scalarUnusualUsed) {
      scalarUnusualUsed = true;
      pushCandidate({
        label: "Unusual account activity",
        targetField: "unusualActivityObserved",
        value: clause.epistemic === "confirmed" && !isUnknownCode ? code : "unknown",
        displayValue:
          clause.epistemic === "confirmed" && !isUnknownCode
            ? labelText
            : `${labelText} (suspected / unconfirmed)`,
        mode: "set_field",
        epistemic: clause.epistemic,
        sourceClause: clause.text,
      });
    } else if (clause.epistemic === "confirmed" && !isUnknownCode) {
      pushCandidate({
        label: "Additional suspicious activity",
        targetField: "observedIndicators",
        value: code,
        displayValue: labelText,
        mode: "add_indicator",
        epistemic: clause.epistemic,
        sourceClause: clause.text,
      });
    }
  };

  for (const clause of clauses) {
    if (
      /\b(?:password|passcode)\s+(?:was\s+|got\s+)?changed|changed\s+(?:my\s+|the\s+)?(?:\w+\s+)?password|recovery\s+(?:email|phone(?:\s+number)?|details)\s+(?:was\s+|were\s+|got\s+)?changed|changed\s+(?:my\s+)?(?:\w+\s+)?recovery\s+(?:email|phone(?:\s+number)?)\b/i.test(
        clause.text
      )
    ) {
      addActivityIndicator(
        "password_changed",
        "Password or recovery email/phone changed",
        clause
      );
    }
    if (
      /\b(?:2fa|two[- ]?factor|mfa)\s+(?:was\s+)?(?:added|changed|enabled)|unfamiliar\s+(?:security\s+)?device\b/i.test(
        clause.text
      )
    ) {
      addActivityIndicator(
        "mfa_added",
        "Unfamiliar security device or 2FA added",
        clause
      );
    }
    if (
      /\b(?:spam\s+messages|scam\s+messages|messages|posts)\s+(?:were\s+)?sent(?:\s+to|\s+from|\s+without)\b|\bmessaging\s+my\s+contacts\b/i.test(
        clause.text
      )
    ) {
      addActivityIndicator(
        "messages_sent",
        "Messages or posts sent without knowledge",
        clause
      );
    }
    if (
      clause.epistemic !== "confirmed" &&
      /\b(?:accessed|logged\s+into|hacked)\s+(?:my\s+)?(?:account|email|gmail|profile)\b/i.test(
        clause.text
      )
    ) {
      addActivityIndicator(
        "unknown",
        "Suspected unauthorised access",
        clause
      );
    }
  }

  // 8. Harassment / Impersonation Type / Identity Info Type (multi-indicator safe)
  for (const clause of clauses) {
    const matchesPhotoOrFakeProfile =
      /\b(?:fake\s+(?:[a-z]+\s+){0,2}(?:account|profile|page)|cloned\s+(?:account|profile)|using\s+my\s+(?:photo\w*|picture\w*|pic\w*|image\w*|name)|impersonat\w*|pretend\w*\s+to\s+be\s+me)\b/i.test(
        clause.text
      );

    if (effectiveCategory === "identity_misuse") {
      if (matchesPhotoOrFakeProfile) {
        pushCandidate({
          label: "Personal information misused",
          targetField: "misusedInfoType",
          value: "photo_profile",
          displayValue: "Photo, Name, or Social Media Profile",
          mode: "set_field",
          epistemic: clause.epistemic,
          sourceClause: clause.text,
        });
      }
      if (/\b(?:aadhaar|aadhar|pan\s+card|pan\s+number|ssn)\b/i.test(clause.text)) {
        pushCandidate({
          label: "Personal information misused",
          targetField: "misusedInfoType",
          value: "ssn",
          displayValue: "National ID (Aadhaar / PAN / SSN)",
          mode: "set_field",
          epistemic: clause.epistemic,
          sourceClause: clause.text,
        });
      }
    } else if (effectiveCategory === "online_harassment") {
      let scalarHarUsed = alreadyConfirmed.has("harassmentType") ||
        candidates.some((c) => c.targetField === "harassmentType");
      const pushHarIndicator = (
        code: string,
        labelText: string
      ) => {
        if (clause.epistemic !== "confirmed") {
          pushCandidate({
            label: "Suspected harassment / conduct indicator",
            targetField: "suspectedIndicators",
            value: code,
            displayValue: `${labelText} (${clause.epistemic} — unverified)`,
            mode: "add_indicator",
            epistemic: clause.epistemic,
            sourceClause: clause.text,
          });
          return;
        }
        if (!scalarHarUsed) {
          scalarHarUsed = true;
          pushCandidate({
            label: "Incident / impersonation type",
            targetField: "harassmentType",
            value: code,
            displayValue: labelText,
            mode: "set_field",
            epistemic: clause.epistemic,
            sourceClause: clause.text,
          });
        } else {
          pushCandidate({
            label: "Additional harassment indicator",
            targetField: "observedIndicators",
            value: code,
            displayValue: labelText,
            mode: "add_indicator",
            epistemic: clause.epistemic,
            sourceClause: clause.text,
          });
        }
      };

      if (matchesPhotoOrFakeProfile) {
        pushHarIndicator("impersonation", "Fake profile / impersonation");
      }
      if (/\b(threat\w*|blackmail\w*|extort\w*|sextort\w*|intimidat\w*)\b/i.test(clause.text)) {
        pushHarIndicator("threats", "Threats, blackmail, or extortion");
      }
      if (/\b(doxx\w*|published\s+my\s+(?:number|address|private))\b/i.test(clause.text)) {
        pushHarIndicator("doxxing", "Sharing private info (Doxxing)");
      }
      if (/\b(stalk\w*|persistent\s+unwanted|harass\w*)\b/i.test(clause.text)) {
        pushHarIndicator("stalking", "Persistent unwanted messages");
      }
    }
  }

  // 9. External Identifiers (per-clause/per-identifier epistemic tracking — never upgrade suspected to confirmed!)
  const confirmedIdentifierMatches: { raw: string; clause: string }[] = [];
  const unconfirmedIdentifierMatches: {
    raw: string;
    epistemic: CandidateEpistemicState;
    clause: string;
  }[] = [];

  for (const clause of clauses) {
    if (/\b(password|passcode|otp|pin|cvv)\s*[:=]\s*\S+/i.test(clause.text)) {
      continue;
    }
    const localIds: string[] = [];
    const handleMatches = clause.text.match(/(?:^|\s)(@[a-z0-9._]{3,30})\b/gi) ?? [];
    for (const m of handleMatches) localIds.push(m.trim());
    const urlMatches = clause.text.match(/https?:\/\/[^\s<>"')]+/gi) ?? [];
    for (const m of urlMatches) localIds.push(m.trim());
    const upiIdMatches =
      clause.text.match(
        /\b[a-z0-9._-]{2,}@(?:okicici|okhdfcbank|okaxis|oksbi|ybl|ibl|axl|paytm|upi|apl|sbi|hdfcbank|icici|barodampay|kotak)\b/gi
      ) ?? [];
    for (const m of upiIdMatches) localIds.push(m.trim());
    const phoneMatches = clause.text.match(/(?:\+91[\s-]?)?[6-9]\d{9}\b/g) ?? [];
    for (const m of phoneMatches) localIds.push(m.trim());

    for (const raw of localIds) {
      if (clause.epistemic === "confirmed") {
        confirmedIdentifierMatches.push({ raw, clause: clause.text });
      } else {
        unconfirmedIdentifierMatches.push({
          raw,
          epistemic: clause.epistemic,
          clause: clause.text,
        });
      }
    }
  }

  if (confirmedIdentifierMatches.length > 0) {
    const uniqueConfirmed = Array.from(
      new Set(confirmedIdentifierMatches.map((i) => i.raw))
    );
    pushCandidate({
      label: "User-reported external identifiers",
      targetField: "suspectIdentifiers",
      value: uniqueConfirmed.join(", "),
      displayValue: `${uniqueConfirmed.join(", ")} (reported detail — attribution unverified)`,
      mode: "set_field",
      epistemic: "confirmed",
      sourceClause: confirmedIdentifierMatches[0].clause,
    });
  }

  if (unconfirmedIdentifierMatches.length > 0) {
    const confirmedSet = new Set(confirmedIdentifierMatches.map((i) => i.raw));
    const uniqueUnconfirmed = Array.from(
      new Set(
        unconfirmedIdentifierMatches
          .map((i) => i.raw)
          .filter((raw) => !confirmedSet.has(raw))
      )
    );
    if (uniqueUnconfirmed.length > 0) {
      const ep: CandidateEpistemicState = unconfirmedIdentifierMatches.some(
        (i) => i.epistemic === "suspected"
      )
        ? "suspected"
        : "uncertain";
      pushCandidate({
        label: "Suspected / unverified external identifiers",
        targetField: "unconfirmedSuspectIdentifiers",
        value: uniqueUnconfirmed.join(", "),
        displayValue: `${uniqueUnconfirmed.join(", ")} (${ep} — requires official verification)`,
        mode: "set_field",
        epistemic: ep,
        sourceClause: unconfirmedIdentifierMatches[0].clause,
      });
    }
  }

  return candidates;
}

const UNKNOWN_VALUE_BY_FIELD: Partial<Record<keyof IntakeFormData, string>> = {
  unusualActivityObserved: "unknown",
  misusedInfoType: "unknown",
};

function mergeCommaSeparatedValues(existing?: string, addition?: string): string {
  const parts = [
    ...(existing ? existing.split(",").map((s) => s.trim()) : []),
    ...(addition ? addition.split(",").map((s) => s.trim()) : []),
  ].filter(Boolean);
  return Array.from(new Set(parts)).join(", ");
}

/**
 * Applies explicit user confirmation, "mark unknown", or rejection to a candidate
 * fact proposal. Never writes data when rejected; keeps suspected/uncertain
 * identifiers and harassment indicators strictly isolated from confirmed fields.
 */
export function applyCandidateDecision(
  data: IntakeFormData,
  candidate: CandidateFactItem,
  decision: "confirm" | "unknown" | "reject"
): { nextData: IntakeFormData; nextCandidate: CandidateFactItem } {
  if (decision === "reject") {
    return {
      nextData: data,
      nextCandidate: { ...candidate, status: "rejected" },
    };
  }

  if (decision === "unknown") {
    if (candidate.mode === "add_indicator") {
      if (candidate.epistemic !== "confirmed") {
        const existingSusp = Array.isArray(data.suspectedIndicators)
          ? data.suspectedIndicators
          : [];
        const nextSusp = existingSusp.includes(candidate.value)
          ? existingSusp
          : [...existingSusp, candidate.value];
        return {
          nextData: { ...data, suspectedIndicators: nextSusp },
          nextCandidate: { ...candidate, status: "unknown" },
        };
      }
      return {
        nextData: data,
        nextCandidate: { ...candidate, status: "unknown" },
      };
    }

    if (
      candidate.targetField === "suspectIdentifiers" ||
      candidate.targetField === "unconfirmedSuspectIdentifiers"
    ) {
      const mergedUnconfirmed = candidate.value && !isUnconfirmedOptionValue(candidate.value)
        ? mergeCommaSeparatedValues(data.unconfirmedSuspectIdentifiers, candidate.value)
        : data.unconfirmedSuspectIdentifiers;
      return {
        nextData: {
          ...data,
          ...(mergedUnconfirmed
            ? { unconfirmedSuspectIdentifiers: mergedUnconfirmed }
            : !data.suspectIdentifiers
            ? { suspectIdentifiers: "unsure" }
            : {}),
        },
        nextCandidate: { ...candidate, status: "unknown" },
      };
    }

    const unknownVal = UNKNOWN_VALUE_BY_FIELD[candidate.targetField] ?? "unsure";
    return {
      nextData: { ...data, [candidate.targetField]: unknownVal },
      nextCandidate: { ...candidate, status: "unknown" },
    };
  }

  // decision === "confirm"
  if (candidate.mode === "add_indicator") {
    if (
      candidate.targetField === "suspectedIndicators" ||
      candidate.epistemic !== "confirmed"
    ) {
      const existingSusp = Array.isArray(data.suspectedIndicators)
        ? data.suspectedIndicators
        : [];
      const nextSusp = existingSusp.includes(candidate.value)
        ? existingSusp
        : [...existingSusp, candidate.value];
      return {
        nextData: { ...data, suspectedIndicators: nextSusp },
        nextCandidate: { ...candidate, status: "confirmed" },
      };
    }

    const existing = Array.isArray(data.observedIndicators)
      ? data.observedIndicators
      : [];
    const nextIndicators = existing.includes(candidate.value)
      ? existing
      : [...existing, candidate.value];
    const nextData: IntakeFormData = {
      ...data,
      observedIndicators: nextIndicators,
    };
    if (
      !nextData.unusualActivityObserved &&
      (candidate.value === "password_changed" ||
        candidate.value === "mfa_added" ||
        candidate.value === "messages_sent")
    ) {
      nextData.unusualActivityObserved = candidate.value;
    }
    return {
      nextData,
      nextCandidate: { ...candidate, status: "confirmed" },
    };
  }

  // Never allow non-confirmed ("Save Unconfirmed") suspectIdentifiers to promote into confirmed suspectIdentifiers!
  if (
    candidate.targetField === "unconfirmedSuspectIdentifiers" ||
    (candidate.targetField === "suspectIdentifiers" &&
      candidate.epistemic !== "confirmed")
  ) {
    return {
      nextData: {
        ...data,
        unconfirmedSuspectIdentifiers: mergeCommaSeparatedValues(
          data.unconfirmedSuspectIdentifiers,
          candidate.value
        ),
      },
      nextCandidate: { ...candidate, status: "confirmed" },
    };
  }

  // mode === "set_field"
  const nextData: IntakeFormData = {
    ...data,
    [candidate.targetField]:
      candidate.targetField === "suspectIdentifiers"
        ? mergeCommaSeparatedValues(data.suspectIdentifiers, candidate.value)
        : candidate.value,
  };

  // Sync canonical account-compromise activity indicators when confirming unusualActivityObserved
  if (
    candidate.targetField === "unusualActivityObserved" &&
    candidate.epistemic === "confirmed" &&
    candidate.value !== "unknown"
  ) {
    const existing = Array.isArray(data.observedIndicators)
      ? data.observedIndicators
      : [];
    if (!existing.includes(candidate.value)) {
      nextData.observedIndicators = [...existing, candidate.value];
    }
  }

  return {
    nextData,
    nextCandidate: { ...candidate, status: "confirmed" },
  };
}
