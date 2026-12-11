import { IntakeFormData } from "@/types/intake";
import { SupportCategory, SupportProviderKind } from "@/lib/caseSessionStore";
import { formatFieldValue, getCategoryMeta } from "@/lib/discoveryEngine";

export interface SupportExternalLink {
  label: string;
  href: string;
  authority: string;
}

export interface SupportOption {
  id: string; // Stable ID
  title: string;
  category: SupportCategory;
  providerKind: SupportProviderKind;
  purposeLabel: string;
  description: string;
  limitationsOrScope: string;
  externalLink?: SupportExternalLink;
}

export interface RecommendedSupportItem extends SupportOption {
  relevanceReason: string;
}

export interface SupportCategoryMeta {
  id: SupportCategory;
  title: string;
  summary: string;
}

export const SUPPORT_CATEGORIES: SupportCategoryMeta[] = [
  {
    id: "financial_grievance",
    title: "Financial Grievance",
    summary:
      "Bank fraud desks, RBI grievance escalation for regulated entities, unauthorised scheme reporting, and consumer disputes.",
  },
  {
    id: "legal_aid",
    title: "Legal Assistance",
    summary:
      "Public legal aid services (subject to eligibility) and guidance on consulting independent cyber-law advocates.",
  },
  {
    id: "technical_support",
    title: "Technical Support",
    summary:
      "National cybersecurity incident response, scam telecom checks, and guidance on independent technical cleanup.",
  },
  {
    id: "platform_support",
    title: "Platform Support",
    summary:
      "Official account recovery, in-app reporting, and statutory grievance officers for email, social, and messaging platforms.",
  },
  {
    id: "emotional_support",
    title: "Personal & Emotional Support",
    summary:
      "Confidential government tele-mental health support and independent counselling options for stress or harassment.",
  },
];

export const PROVIDER_KIND_LABELS: Record<SupportProviderKind, string> = {
  official_government: "Official Government Resource",
  institutional_guidance: "Institutional Channel",
  independent_category: "Independent Professional Category",
};

export const SUPPORT_CATALOG: SupportOption[] = [
  // Financial Grievance
  {
    id: "sup-cybercrime-portal",
    title: "National Cyber Crime Reporting Portal & Helpline 1930",
    category: "financial_grievance",
    providerKind: "official_government",
    purposeLabel: "Official Cybercrime Reporting",
    description:
      "Official Government of India (MHA / I4C) portal for cybercrime complaints, paired with the 24×7 helpline 1930 for urgent online financial fraud.",
    limitationsOrScope:
      "Call 1930 immediately if money was lost online. CyberX does not submit complaints or contact 1930 on your behalf.",
    externalLink: {
      label: "Open cybercrime.gov.in",
      href: "https://cybercrime.gov.in/",
      authority: "cybercrime.gov.in",
    },
  },
  {
    id: "sup-bank-grievance",
    title: "Your Bank or Payment App Fraud & Grievance Desk",
    category: "financial_grievance",
    providerKind: "institutional_guidance",
    purposeLabel: "Financial Dispute",
    description:
      "Use the official customer support number on the back of your card or inside your banking/UPI app to file a written unauthorized-transaction dispute and request an acknowledgement reference.",
    limitationsOrScope:
      "CyberX does not list private phone numbers or contact banks for you. Keep your complaint reference number for any RBI escalation.",
  },
  {
    id: "sup-rbi-cms",
    title: "RBI Complaint Management System (CMS)",
    category: "financial_grievance",
    providerKind: "official_government",
    purposeLabel: "Regulatory Escalation",
    description:
      "Reserve Bank of India portal to lodge eligible complaints against RBI-regulated banks, NBFCs, and payment system participants.",
    limitationsOrScope:
      "Generally intended for eligible grievances after you have first approached the regulated financial institution directly and either received an unsatisfactory reply or no resolution within the prescribed period.",
    externalLink: {
      label: "Open cms.rbi.org.in",
      href: "https://cms.rbi.org.in/",
      authority: "cms.rbi.org.in",
    },
  },
  {
    id: "sup-rbi-sachet",
    title: "RBI Sachet Portal",
    category: "financial_grievance",
    providerKind: "official_government",
    purposeLabel: "Unauthorised Schemes",
    description:
      "Reserve Bank of India portal for checking registered entities and reporting unauthorised deposit collection, illegal Ponzi schemes, and related financial schemes.",
    limitationsOrScope:
      "Specifically concerns unauthorised deposit-taking and related financial schemes rather than routine card or UPI disputes.",
    externalLink: {
      label: "Open sachet.rbi.org.in",
      href: "https://sachet.rbi.org.in/",
      authority: "sachet.rbi.org.in",
    },
  },
  {
    id: "sup-nch-1915",
    title: "National Consumer Helpline (NCH — 1915)",
    category: "financial_grievance",
    providerKind: "official_government",
    purposeLabel: "Consumer Dispute",
    description:
      "Department of Consumer Affairs portal and toll-free helpline (1915) for consumer disputes involving e-commerce merchants, undelivered orders, or service providers.",
    limitationsOrScope:
      "Intended for consumer grievances against businesses and merchants—not a general banking fraud helpline (use 1930 and your bank for financial cybercrime).",
    externalLink: {
      label: "Open consumerhelpline.gov.in",
      href: "https://consumerhelpline.gov.in/",
      authority: "consumerhelpline.gov.in",
    },
  },

  // Legal Assistance
  {
    id: "sup-nalsa-legal-aid",
    title: "NALSA — National Legal Services Authority",
    category: "legal_aid",
    providerKind: "official_government",
    purposeLabel: "Public Legal Aid",
    description:
      "Statutory body providing free legal services and legal aid clinics across India through State and District Legal Services Authorities.",
    limitationsOrScope:
      "Free legal aid under NALSA has statutory eligibility requirements (such as specified categories or income thresholds under the Legal Services Authorities Act, 1987).",
    externalLink: {
      label: "Open nalsa.gov.in",
      href: "https://nalsa.gov.in/",
      authority: "nalsa.gov.in",
    },
  },
  {
    id: "sup-independent-legal",
    title: "Independent Cyber-Law Advocate (Category Guidance)",
    category: "legal_aid",
    providerKind: "independent_category",
    purposeLabel: "Legal Counsel",
    description:
      "Independent legal practitioners handling cybercrime FIR follow-ups, disputed bank liability, defamation, or identity-theft notices.",
    limitationsOrScope:
      "No verified lawyer directory is connected yet. CyberX does not endorse, verify, or arrange consultations with independent advocates—confirm Bar Council enrollment and fee terms independently.",
  },

  // Technical Support
  {
    id: "sup-sanchar-chakshu",
    title: "Sanchar Saathi — Chakshu & TAFCOP (DoT)",
    category: "technical_support",
    providerKind: "official_government",
    purposeLabel: "Telecom & Scam Check",
    description:
      "Department of Telecommunications portal to report suspected fraudulent calls, SMS, or WhatsApp messages (Chakshu) and inspect mobile connections issued under your name (TAFCOP).",
    limitationsOrScope:
      "Chakshu is for reporting suspected fraudulent communications to block telecom misuse—not for completed financial cybercrime (if money was lost, call 1930 and file on cybercrime.gov.in).",
    externalLink: {
      label: "Open sancharsaathi.gov.in",
      href: "https://sancharsaathi.gov.in/",
      authority: "sancharsaathi.gov.in",
    },
  },
  {
    id: "sup-cert-in",
    title: "CERT-In (Indian Computer Emergency Response Team)",
    category: "technical_support",
    providerKind: "official_government",
    purposeLabel: "Cybersecurity Incident Response",
    description:
      "National nodal agency for technical cybersecurity incident reporting, malware/vulnerability advisories, and organizational security alerts.",
    limitationsOrScope:
      "CERT-In is a national cybersecurity incident response organisation—not a general consumer device-repair directory or personal account unlock desk.",
    externalLink: {
      label: "Open cert-in.org.in",
      href: "https://www.cert-in.org.in/",
      authority: "cert-in.org.in",
    },
  },
  {
    id: "sup-independent-tech",
    title: "Independent Device & Cybersecurity Specialist (Category Guidance)",
    category: "technical_support",
    providerKind: "independent_category",
    purposeLabel: "Device & Technical Cleanup",
    description:
      "Independent local or qualified technical specialists who assist with malware removal, OS reinstallation, or preserving digital logs on compromised devices.",
    limitationsOrScope:
      "No verified technical provider directory is connected yet. Never share account passwords, PINs, OTPs, or unattended remote access to financial apps with any technician.",
  },

  // Platform Support
  {
    id: "sup-platform-grievance",
    title: "Official Platform Recovery & Grievance Officer Channel",
    category: "platform_support",
    providerKind: "institutional_guidance",
    purposeLabel: "Account & Platform Support",
    description:
      "Official in-app help center, compromised-account recovery flow, and the platform's published Grievance Officer contact for impersonation, account takeover, or abusive content takedowns.",
    limitationsOrScope:
      "Always navigate to the platform's official help URL directly—avoid paid third-party 'account recovery' agents.",
  },

  // Personal & Emotional Support
  {
    id: "sup-telemanas-14416",
    title: "Tele-MANAS — Government Mental Health Support (Call 14416)",
    category: "emotional_support",
    providerKind: "official_government",
    purposeLabel: "Mental Health Support",
    description:
      "24×7 Government of India (MoHFW) tele-mental health initiative offering free, confidential counselling in regional languages via helpline 14416.",
    limitationsOrScope:
      "Provides mental health and emotional support rather than legal or police investigation assistance. Helpline: 14416.",
    externalLink: {
      label: "Open telemanas.mohfw.gov.in",
      href: "https://telemanas.mohfw.gov.in/",
      authority: "telemanas.mohfw.gov.in",
    },
  },
  {
    id: "sup-independent-counselor",
    title: "Independent Trauma / Victim Counsellor (Category Guidance)",
    category: "emotional_support",
    providerKind: "independent_category",
    purposeLabel: "Personal Counselling",
    description:
      "Licensed independent psychologists or counsellors for ongoing support following extortion, blackmail, doxxing, or severe financial stress.",
    limitationsOrScope:
      "No verified counsellor directory is connected yet. Verify professional licensing independently before sharing sensitive details.",
  },
];

function getOption(id: string): SupportOption {
  const found = SUPPORT_CATALOG.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Unknown support option id: ${id}`);
  }
  return found;
}

/**
 * Returns strictly 2–3 highest-relevance support recommendations for the selected incident.
 * Remaining resources stay organized inside Explore Support Categories.
 */
export function buildRecommendedSupport(
  data: IntakeFormData
): RecommendedSupportItem[] {
  const results: RecommendedSupportItem[] = [];
  const seen = new Set<string>();

  const addRec = (id: string, relevanceReason: string) => {
    if (seen.has(id) || results.length >= 3) return;
    seen.add(id);
    results.push({ ...getOption(id), relevanceReason });
  };

  const catTitle = getCategoryMeta(data.category)?.title || "this incident";

  switch (data.category) {
    case "financial_fraud": {
      const methodLabel = data.paymentMethod
        ? formatFieldValue("paymentMethod", data.paymentMethod)
        : "your payment channel";

      addRec(
        "sup-bank-grievance",
        data.transactionOccurred === "yes"
          ? `Contact first because funds left via ${methodLabel}—a bank/app dispute reference is needed for recovery review.`
          : `Recommended to verify card/account status and document any attempted ${methodLabel} activity.`
      );

      addRec(
        "sup-cybercrime-portal",
        data.transactionOccurred === "yes"
          ? "Call 1930 immediately and file on cybercrime.gov.in because online financial loss was reported."
          : "Official portal for reporting financial cybercrime attempts or filing if a debit is confirmed."
      );

      const isCallOrMessageScam =
        data.transactionOccurred !== "yes" &&
        /\b(call|phone|sms|whatsapp|message|caller|impersonat|vishing)\b/i.test(
          data.description ?? ""
        );

      if (isCallOrMessageScam) {
        addRec(
          "sup-sanchar-chakshu",
          "Report the suspected bank-impersonation call or message on Chakshu (DoT) to help block scam telecom numbers."
        );
      } else {
        addRec(
          "sup-rbi-cms",
          "Use if your bank or RBI-regulated payment provider does not resolve your written fraud complaint after you approach them first."
        );
      }
      break;
    }

    case "phishing": {
      if (data.infoShared === "financial") {
        addRec(
          "sup-bank-grievance",
          "Recommended immediately because banking or card details were entered on a suspicious page."
        );
        addRec(
          "sup-cybercrime-portal",
          "Use 1930 and cybercrime.gov.in if any unauthorized debit occurred after entering financial details."
        );
      }

      addRec(
        "sup-sanchar-chakshu",
        "Report the suspected deceptive SMS, call, or WhatsApp sender via Chakshu to help block telecom misuse."
      );

      if (data.infoShared === "credentials" || !data.infoShared || data.infoShared === "unsure") {
        addRec(
          "sup-platform-grievance",
          "Use the affected service's official recovery flow to secure your account and review sessions."
        );
      } else if (data.linkOpened === "yes") {
        addRec(
          "sup-independent-tech",
          "Helpful if you opened an unknown attachment or suspect unwanted software was installed on your device."
        );
      }
      break;
    }

    case "account_compromise": {
      const serviceText = data.affectedService?.trim()
        ? data.affectedService.trim()
        : "the compromised service";

      addRec(
        "sup-platform-grievance",
        `Primary channel for ${serviceText}—use only official account recovery or its published Grievance Officer.`
      );

      addRec(
        "sup-cybercrime-portal",
        data.canAccessAccount === "completely_locked"
          ? `Recommended because you are locked out of ${serviceText} and may need an official complaint record.`
          : "Relevant if unauthorized access led to impersonation, data theft, or financial misuse."
      );

      if (data.unusualActivityObserved === "messages_sent") {
        addRec(
          "sup-telemanas-14416",
          "Confidential 24×7 support (call 14416) if account misuse involving your contacts is causing severe distress."
        );
      } else {
        addRec(
          "sup-independent-tech",
          "Relevant if you need technical help checking devices for unauthorized remote-access tools or malware."
        );
      }
      break;
    }

    case "identity_misuse": {
      addRec(
        "sup-sanchar-chakshu",
        "Check mobile numbers registered in your name (TAFCOP) and flag unauthorized telecom connections."
      );

      addRec(
        "sup-cybercrime-portal",
        "Create an official cybercrime complaint record for disputing unauthorized loans, SIMs, or accounts."
      );

      if (
        data.misuseLocation === "credit_bureau" ||
        data.misuseLocation === "loan_application"
      ) {
        addRec(
          "sup-rbi-cms",
          "Relevant for escalating unresolved disputes against an RBI-regulated bank or NBFC after approaching them first."
        );
      } else {
        addRec(
          "sup-nalsa-legal-aid",
          "Check eligibility for public legal aid when disputing identity-based loans or official records."
        );
      }
      break;
    }

    case "online_harassment": {
      const platformText = data.harassmentPlatform?.trim()
        ? data.harassmentPlatform.trim()
        : "the platform involved";

      addRec(
        "sup-cybercrime-portal",
        data.isOngoing === "yes_active"
          ? "Recommended immediately because harassment or threats are ongoing."
          : "Recommended to file an official record of threats, impersonation, or harassment."
      );

      addRec(
        "sup-platform-grievance",
        `Report the offending profile or content directly to ${platformText} and its Grievance Officer.`
      );

      addRec(
        "sup-telemanas-14416",
        "Confidential 24×7 government mental health support (call 14416) for stress from harassment or extortion."
      );
      break;
    }

    case "other":
    default: {
      addRec(
        "sup-cybercrime-portal",
        `Official Indian cybercrime reporting channel for ${catTitle}.`
      );

      addRec(
        "sup-cert-in",
        "Relevant for technical cybersecurity incident reporting, malware advisories, or vulnerability reports."
      );

      if (data.transactionOccurred === "yes") {
        addRec(
          "sup-bank-grievance",
          "Contact your bank immediately if any payment was made in response to a ransom or scam demand."
        );
      } else {
        addRec(
          "sup-independent-tech",
          "Relevant if you need qualified local technical help inspecting an affected personal device."
        );
      }
      break;
    }
  }

  return results;
}
