import { AttachedEvidenceFile, IntakeFormData } from "@/types/intake";
import {
  formatFieldValue,
  formatIndianCurrencyDisplay,
  getCategoryMeta,
  isFinancialContextForData,
} from "@/lib/discoveryEngine";

export type RecommendationPriority = "Immediate" | "Important" | "Preventive";

export type RecoveryPhase =
  | "Immediate Containment"
  | "Account & Data Security"
  | "Institutional & Official Reporting";

export interface OfficialResourceLink {
  label: string;
  href: string;
  authority: string;
}

export interface ProtectionRecommendation {
  id: string; // Stable rule ID per case
  priority: RecommendationPriority;
  phase: RecoveryPhase;
  title: string;
  description: string;
  rationale: string;
  officialLink?: OfficialResourceLink;
}

export interface ProtectionPlan {
  categoryTitle: string;
  unconfirmedItems: string[];
  recommendations: ProtectionRecommendation[];
  accountSecurityTips: string[];
  evidencePreservationSteps: string[];
  officialResources: OfficialResourceLink[];
}

const PRIORITY_ORDER: Record<RecommendationPriority, number> = {
  Immediate: 0,
  Important: 1,
  Preventive: 2,
};

export interface BuildProtectionPlanOptions {
  storageMode?: "account" | "local";
  evidenceFilesOverride?: AttachedEvidenceFile[];
}

export function buildProtectionPlan(
  data: IntakeFormData,
  options?: BuildProtectionPlanOptions
): ProtectionPlan {
  const categoryTitle =
    getCategoryMeta(data.category)?.title || "General Cyber Incident";
  const recommendations: ProtectionRecommendation[] = [];
  const unconfirmedItems: string[] = [];
  const accountSecurityTips: string[] = [];
  const effectiveEvidenceFiles = options?.evidenceFilesOverride ?? data.evidenceFiles;
  const isAccountStorage = options?.storageMode === "account";
  const isFinancial = isFinancialContextForData(data);

  const evidencePreservationSteps: string[] = [
    "Keep screenshots, full chat threads, suspicious SMS/emails, and transaction receipts without cropping or editing them.",
    "Record transaction reference numbers (UTR/RRN), sender phone numbers, handles, and suspicious URLs as text without opening links again.",
    "Do not reply to, negotiate with, or test suspicious accounts, links, or senders—preserve what you already have and block further contact after saving records.",
  ];

  const officialResources: OfficialResourceLink[] = [
    ...(isFinancial
      ? [
          {
            label: "National Cyber Crime Helpline — Call 1930 (24×7 Financial Fraud)",
            href: "tel:1930",
            authority: "1930",
          },
        ]
      : []),
    {
      label: "National Cyber Crime Reporting Portal",
      href: "https://cybercrime.gov.in/",
      authority: "cybercrime.gov.in",
    },
    {
      label: "Sanchar Saathi — Chakshu (Suspected Scam Calls / SMS / Mobile Check)",
      href: "https://sancharsaathi.gov.in/",
      authority: "sancharsaathi.gov.in",
    },
  ];

  if (effectiveEvidenceFiles.length > 0) {
    evidencePreservationSteps.push(
      isAccountStorage
        ? `You currently have ${effectiveEvidenceFiles.length} supporting file${
            effectiveEvidenceFiles.length === 1 ? "" : "s"
          } attached to this case. Keep original uncropped files backed up on your device as well.`
        : `You currently have ${effectiveEvidenceFiles.length} supporting file${
            effectiveEvidenceFiles.length === 1 ? "" : "s"
          } listed in this browser session. Keep the original files safely stored on your device as well.`
    );
  }

  // 1. FINANCIAL FRAUD
  if (data.category === "financial_fraud") {
    const methodLabel = data.paymentMethod
      ? formatFieldValue("paymentMethod", data.paymentMethod)
      : "";

    if (!data.paymentMethod || data.paymentMethod === "unsure") {
      unconfirmedItems.push(
        "Payment method is not confirmed. Check your bank or payment app statement to confirm whether UPI, card, or bank transfer was used."
      );
    }
    if (!data.transactionOccurred || data.transactionOccurred === "unsure") {
      unconfirmedItems.push(
        "Whether money actually left the account is unconfirmed. Verify your recent account balance and transaction history first."
      );
    }
    if (!data.approximateAmount?.trim()) {
      unconfirmedItems.push(
        "Approximate transaction amount is not recorded yet—note exact amounts and UTR/reference IDs before contacting your bank."
      );
    }

    const txOccurredOrUnsure =
      data.transactionOccurred === "yes" ||
      data.transactionOccurred === "unsure" ||
      !data.transactionOccurred;

    recommendations.push({
      id: "fin-contact-bank",
      priority: txOccurredOrUnsure ? "Immediate" : "Important",
      phase: "Immediate Containment",
      title: methodLabel
        ? `Contact your bank or ${methodLabel} provider immediately`
        : "Contact your bank or payment provider via official channels",
      description:
        "Use the phone number on the back of your card or your official banking app (never numbers from unsolicited messages) to report the incident, block compromised cards/UPI handles, and request a freeze or dispute review. Reversal cannot be guaranteed, but prompt reporting improves containment.",
      rationale:
        data.transactionOccurred === "yes"
          ? "Prioritized because you reported that funds left the account."
          : data.transactionOccurred === "no"
          ? "Recommended to confirm no pending authorizations or exposed payment credentials remain."
          : "Prioritized because payment status is currently unconfirmed.",
    });

    if (txOccurredOrUnsure) {
      recommendations.push({
        id: "fin-helpline-1930",
        priority: "Immediate",
        phase: "Institutional & Official Reporting",
        title: "Call 1930 and file on cybercrime.gov.in",
        description:
          "Call India's National Cyber Crime Helpline (1930) as soon as possible and submit your transaction reference numbers at cybercrime.gov.in. Reporting quickly helps authorities coordinate with banks to flag the recipient trail, though fund recovery is not guaranteed.",
        rationale:
          data.approximateAmount?.trim()
            ? `Prioritized for financial incident reporting (reported amount: ${formatIndianCurrencyDisplay(
                data.approximateAmount
              )}).`
            : "Prioritized because financial cyber fraud or an unconfirmed debit was indicated.",
        officialLink: {
          label: "Report at cybercrime.gov.in",
          href: "https://cybercrime.gov.in/",
          authority: "cybercrime.gov.in",
        },
      });
    }

    if (data.paymentMethod === "p2p_app" || data.paymentMethod === "credit_debit") {
      recommendations.push({
        id: "fin-review-autopay",
        priority: "Important",
        phase: "Account & Data Security",
        title: "Review UPI mandates, beneficiaries, and card limits",
        description:
          "Check your payment app and net banking for unfamiliar UPI autopay mandates, newly added beneficiaries, or international/online transaction limits, and disable anything you do not recognize.",
        rationale: `Shown because ${methodLabel || "card/app payment"} was indicated.`,
      });
    }

    recommendations.push({
      id: "fin-rbi-escalation",
      priority: "Preventive",
      phase: "Institutional & Official Reporting",
      title: "Check RBI Sachet or escalate unresolved bank grievances via RBI CMS",
      description:
        "If the incident involved an unfamiliar lending app or deposit scheme, verify/report it on RBI Sachet. If a regulated Indian bank or wallet does not resolve a formal dispute within statutory timelines, you can escalate via RBI CMS.",
      rationale:
        "Provides official RBI verification and grievance escalation channels for Indian financial services.",
      officialLink: {
        label: "Open RBI Sachet Portal",
        href: "https://sachet.rbi.org.in/",
        authority: "sachet.rbi.org.in",
      },
    });

    officialResources.push(
      {
        label: "RBI Sachet Portal (Unverified Lending Apps & Schemes)",
        href: "https://sachet.rbi.org.in/",
        authority: "sachet.rbi.org.in",
      },
      {
        label: "RBI Complaint Management System (CMS)",
        href: "https://cms.rbi.org.in/",
        authority: "cms.rbi.org.in",
      }
    );

    accountSecurityTips.push(
      "Never share UPI PINs, card CVVs, or OTPs with anyone—including callers claiming to be bank support or fraud investigators.",
      "Disable screen-sharing apps (such as AnyDesk or TeamViewer) if you were asked to install any during the incident."
    );
  }

  // 2. PHISHING
  if (data.category === "phishing") {
    if (!data.linkOpened || data.linkOpened === "unsure") {
      unconfirmedItems.push(
        "Whether the suspicious link or attachment was opened is unconfirmed."
      );
    }
    if (!data.infoShared || data.infoShared === "unsure") {
      unconfirmedItems.push(
        "Whether credentials, banking details, or personal info were entered on the page is unconfirmed."
      );
    }

    if (data.infoShared === "credentials" || data.infoShared === "unsure" || !data.infoShared) {
      recommendations.push({
        id: "phish-reset-credentials",
        priority: data.infoShared === "credentials" ? "Immediate" : "Important",
        phase: "Immediate Containment",
        title: "Change passwords and sign out of active sessions",
        description:
          "Go directly to the official app or website (not via the message link) to update your password to a unique one, sign out of all active sessions, and verify recovery email/phone settings.",
        rationale:
          data.infoShared === "credentials"
            ? "Prioritized because login details or a verification code were entered."
            : "Recommended because what was entered on the suspicious page is unconfirmed.",
      });
    }

    if (data.infoShared === "financial") {
      recommendations.push({
        id: "phish-bank-alert",
        priority: "Immediate",
        phase: "Immediate Containment",
        title: "Alert your bank/card provider and monitor for unauthorized debits",
        description:
          "Because card, UPI, or bank details were shared, contact your bank via its official number to block or replace the payment instrument. If any money was debited, call 1930 and report on cybercrime.gov.in immediately.",
        rationale:
          "Prioritized because payment or banking details were entered on a phishing destination.",
        officialLink: {
          label: "Report financial fraud at cybercrime.gov.in",
          href: "https://cybercrime.gov.in/",
          authority: "cybercrime.gov.in",
        },
      });
    }

    if (data.linkOpened === "yes") {
      recommendations.push({
        id: "phish-device-check",
        priority: "Important",
        phase: "Account & Data Security",
        title: "Check browser downloads, extensions, and device permissions",
        description:
          "Close the suspicious tab without interacting further, remove any unfamiliar APK/downloaded files or browser extensions, and run an updated device security scan.",
        rationale:
          "Shown because you reported clicking the link or opening the attachment.",
      });
    }

    recommendations.push({
      id: "phish-report-chakshu",
      priority: "Preventive",
      phase: "Institutional & Official Reporting",
      title: "Report suspected scam SMS, calls, or WhatsApp numbers on Chakshu",
      description:
        "After saving screenshots, submit the scam caller ID, SMS header, or message details through the Department of Telecommunications Chakshu portal to help block telecom misuse (use 1930 / cybercrime.gov.in separately if money was lost).",
      rationale:
        "Helps telecom authorities trace and restrict deceptive numbers and headers in India.",
      officialLink: {
        label: "Open Sanchar Saathi (Chakshu)",
        href: "https://sancharsaathi.gov.in/",
        authority: "sancharsaathi.gov.in",
      },
    });

    accountSecurityTips.push(
      "Do not reopen the suspicious link to inspect or verify it—bookmark and visit official banking/service URLs manually.",
      "Enable app-based two-factor authentication (2FA) where supported rather than relying only on SMS codes."
    );
  }

  // 3. ACCOUNT COMPROMISE
  if (data.category === "account_compromise") {
    const serviceLabel = data.affectedService?.trim() || "the affected account";

    if (!data.affectedService?.trim()) {
      unconfirmedItems.push(
        "The specific affected account or service name was not entered."
      );
    }
    if (!data.canAccessAccount || data.canAccessAccount === "unsure") {
      unconfirmedItems.push(
        "Whether you can still sign into the account is unconfirmed."
      );
    }
    if (!data.unusualActivityObserved || data.unusualActivityObserved === "unknown") {
      unconfirmedItems.push(
        "Specific account changes (password, recovery details, 2FA, or sent messages) have not been confirmed yet."
      );
    }

    if (data.canAccessAccount === "completely_locked") {
      recommendations.push({
        id: "acc-official-recovery",
        priority: "Immediate",
        phase: "Immediate Containment",
        title: `Use official account recovery for ${serviceLabel}`,
        description:
          "Follow only the service provider's verified recovery workflow from an official domain or app. Avoid third-party 'account recovery' services or individuals offering paid unblocking—restoration depends on the provider's identity checks and cannot be guaranteed.",
        rationale: `Prioritized because you reported being locked out of ${serviceLabel}.`,
      });
    } else {
      recommendations.push({
        id: "acc-secure-sessions",
        priority: "Immediate",
        phase: "Immediate Containment",
        title: `Change password and terminate active sessions on ${serviceLabel}`,
        description:
          "Update the password to a new, unique passphrase, sign out of all other devices/sessions, and re-verify your recovery email and mobile number.",
        rationale:
          data.canAccessAccount === "yes_with_suspicion" ||
          data.canAccessAccount === "intermittent"
            ? "Prioritized because you still have access while unusual activity or session drops are occurring."
            : "Recommended immediately if you confirm sign-in access.",
      });
    }

    if (
      data.unusualActivityObserved === "mfa_added" ||
      data.unusualActivityObserved === "password_changed" ||
      data.unusualActivityObserved === "unknown" ||
      !data.unusualActivityObserved
    ) {
      recommendations.push({
        id: "acc-audit-2fa-rules",
        priority: "Important",
        phase: "Account & Data Security",
        title: "Audit two-factor devices, connected apps, and mail forwarding",
        description:
          "Check security settings for unfamiliar authenticator apps, linked phone numbers, OAuth/third-party app permissions, and hidden email forwarding or filter rules.",
        rationale:
          data.unusualActivityObserved === "mfa_added"
            ? "Shown because an unfamiliar 2FA or security device was observed."
            : "Recommended to ensure no hidden persistence remains after password reset.",
      });
    }

    if (data.unusualActivityObserved === "messages_sent") {
      recommendations.push({
        id: "acc-warn-contacts",
        priority: "Important",
        phase: "Immediate Containment",
        title: "Alert trusted contacts about unauthorized messages",
        description:
          "Let close contacts or colleagues know via a separate verified channel that messages or payment requests from that account may not be from you.",
        rationale:
          "Shown because messages or posts were sent from the account without your knowledge.",
      });
    }

    recommendations.push({
      id: "acc-report-portal",
      priority: "Preventive",
      phase: "Institutional & Official Reporting",
      title: "Document account takeover details for cybercrime.gov.in if needed",
      description:
        "If the compromise caused financial loss, impersonation, or data theft, save screenshots of unauthorized login alerts and file a report at cybercrime.gov.in.",
      rationale:
        "Provides an official record if downstream misuse or impersonation occurs.",
      officialLink: {
        label: "Open cybercrime.gov.in",
        href: "https://cybercrime.gov.in/",
        authority: "cybercrime.gov.in",
      },
    });

    accountSecurityTips.push(
      `If you reused the password from ${serviceLabel} on banking, email, or social accounts, update those accounts separately with unique passwords.`,
      "Secure your primary email account first, as attackers often use it to intercept password resets for other services."
    );
  }

  // 4. IDENTITY MISUSE
  if (data.category === "identity_misuse") {
    if (!data.misusedInfoType || data.misusedInfoType === "unknown") {
      unconfirmedItems.push(
        "Which specific identity document or number was exposed is not yet confirmed."
      );
    }
    if (!data.misuseLocation || data.misuseLocation === "unsure") {
      unconfirmedItems.push(
        "Where the identity details were used (credit bureau, loan app, SIM, or tax portal) is unconfirmed."
      );
    }

    recommendations.push({
      id: "id-check-mobile-tafcop",
      priority: "Immediate",
      phase: "Immediate Containment",
      title: "Check mobile numbers issued in your name via Sanchar Saathi (TAFCOP)",
      description:
        "Use the Government of India's Sanchar Saathi portal to view mobile connections registered against your ID and flag any unfamiliar numbers immediately.",
      rationale:
        data.misuseLocation === "loan_application"
          ? "Prioritized because unauthorized SIM or loan activity was indicated."
          : "Helps detect unauthorized telecom accounts opened using misused identity details.",
      officialLink: {
        label: "Check on sancharsaathi.gov.in",
        href: "https://sancharsaathi.gov.in/",
        authority: "sancharsaathi.gov.in",
      },
    });

    recommendations.push({
      id: "id-credit-bureau-check",
      priority:
        data.misuseLocation === "credit_bureau" ||
        data.misuseLocation === "loan_application"
          ? "Immediate"
          : "Important",
      phase: "Account & Data Security",
      title: "Review credit reports and dispute unfamiliar inquiries or loans",
      description:
        "Check your credit report across major bureaus (such as CIBIL, Experian, Equifax, or CRIF High Mark) for unrecognized loan inquiries or accounts, and contact the listed lender's official fraud desk in writing.",
      rationale:
        data.misuseLocation === "credit_bureau"
          ? "Prioritized because a credit report or bureau alert was reported."
          : "Recommended to verify whether credit facilities were opened without authorization.",
    });

    if (data.misusedInfoType === "ssn") {
      recommendations.push({
        id: "id-aadhaar-biometric-lock",
        priority: "Important",
        phase: "Account & Data Security",
        title: "Review Aadhaar authentication history and biometric lock options",
        description:
          "If Aadhaar details were exposed, check authentication history through official UIDAI channels (myAadhaar) and consider enabling biometric locking when not actively needed.",
        rationale:
          "Shown because national ID details (Aadhaar / PAN / SSN) were flagged.",
      });
    }

    recommendations.push({
      id: "id-report-portal",
      priority: "Important",
      phase: "Institutional & Official Reporting",
      title: "Report identity theft on cybercrime.gov.in",
      description:
        "File an official complaint with copies of notices, loan alerts, or misused document references so you have an official acknowledgement number for banks or lenders.",
      rationale:
        "Provides formal documentation when disputing fraudulent accounts or loans.",
      officialLink: {
        label: "File at cybercrime.gov.in",
        href: "https://cybercrime.gov.in/",
        authority: "cybercrime.gov.in",
      },
    });

    accountSecurityTips.push(
      "Avoid sharing masked or unmasked ID copies over unverified messaging apps or unverified loan links.",
      "Verify unknown lenders on RBI Sachet (sachet.rbi.org.in) before responding to recovery or loan notices."
    );
  }

  // 5. ONLINE HARASSMENT & IMPERSONATION
  if (data.category === "online_harassment") {
    const platformLabel = data.harassmentPlatform?.trim() || "the platform";
    const isImpersonation = data.harassmentType === "impersonation";

    if (!data.harassmentPlatform?.trim()) {
      unconfirmedItems.push(
        "The specific platform or app involved was not named."
      );
    }
    if (!data.harassmentType) {
      unconfirmedItems.push("The specific pattern of harassment was not selected.");
    }
    if (!data.isOngoing || data.isOngoing === "unsure") {
      unconfirmedItems.push(
        "Whether the activity is still ongoing is unconfirmed."
      );
    } else if (data.isOngoing === "ceased" && isImpersonation) {
      unconfirmedItems.push(
        "Activity is marked stopped for now, though whether the fake profile has been removed or remains visible is unconfirmed."
      );
    }

    if (isImpersonation) {
      recommendations.push({
        id: "har-preserve-and-block",
        priority: "Immediate",
        phase: "Immediate Containment",
        title: `Preserve the profile URL, username, screenshots, and timestamps on ${platformLabel}`,
        description:
          "Before reporting or blocking (which can hide the profile from your view), copy the exact profile URL and @username as plain text and save uncropped screenshots showing handles and timestamps.",
        rationale:
          "Prioritized so profile details are preserved even if the fake account changes its handle or disappears later.",
      });

      recommendations.push({
        id: "har-impersonation-report",
        priority: "Immediate",
        phase: "Institutional & Official Reporting",
        title: `Use ${platformLabel}'s official impersonation reporting process`,
        description: `Submit an impersonation report directly inside the official ${platformLabel} app or help settings using your preserved profile link and screenshots. Submitting a report requests platform review, though it does not guarantee account removal.`,
        rationale: `Prioritized because fake-profile impersonation on ${platformLabel} requires platform-level verification and action.`,
      });

      recommendations.push({
        id: "har-warn-contacts",
        priority: "Important",
        phase: "Immediate Containment",
        title: "Warn friends or followers if they may be contacted",
        description:
          "If there is a risk the fake profile could message people you know or solicit money/favours in your name, post a brief notice from your real account or alert close contacts directly via a trusted channel.",
        rationale:
          "Reduces the chance of contacts being misled while whether anyone was contacted remains unconfirmed.",
      });

      recommendations.push({
        id: "har-privacy-lockdown",
        priority: "Preventive",
        phase: "Account & Data Security",
        title: `Review ${platformLabel} privacy settings if personal information is exposed`,
        description:
          "Optional precaution: check who can view your posts, tag you, send message requests, or see your followers/following list. Note that impersonation by a lookalike account does not by itself mean your own login was hacked.",
        rationale:
          "Helps limit public scraping of follower lists or profile details as a precaution.",
      });

      recommendations.push({
        id: "har-report-portal",
        priority: data.isOngoing === "yes_active" ? "Important" : "Preventive",
        phase: "Institutional & Official Reporting",
        title: "Consider filing at cybercrime.gov.in if misuse continues or harm occurs",
        description:
          "If the impersonation involves fraud, extortion, harassment, or remains unresolved, submit your saved profile URLs, @username, and screenshots independently at cybercrime.gov.in.",
        rationale:
          "Provides an official cybercrime complaint option without requiring immediate filing when impact is unconfirmed.",
        officialLink: {
          label: "Report at cybercrime.gov.in",
          href: "https://cybercrime.gov.in/",
          authority: "cybercrime.gov.in",
        },
      });

      accountSecurityTips.push(
        "Preserve exact profile URLs/usernames and timestamps before blocking, as blocking can make it harder to view the fake profile later.",
        "Review follower-list and profile-tagging visibility settings on your genuine account if you want to limit public exposure."
      );
    } else {
      recommendations.push({
        id: "har-preserve-and-block",
        priority: data.isOngoing === "yes_active" ? "Immediate" : "Important",
        phase: "Immediate Containment",
        title: `Save records first, then block and report the account on ${platformLabel}`,
        description:
          "Before blocking (which can hide message history on some platforms), capture clear screenshots including profile URLs/handles and timestamps. Then use the platform's in-app report and block tools, and do not reply or engage.",
        rationale:
          data.isOngoing === "yes_active"
            ? "Prioritized because unwanted contact or threats are currently ongoing."
            : "Recommended to stop further contact while keeping evidence intact.",
      });

      if (data.harassmentType === "threats") {
        recommendations.push({
          id: "har-no-extortion-payment",
          priority: "Immediate",
          phase: "Immediate Containment",
          title: "Do not pay extortion demands or share additional personal info",
          description:
            "Paying blackmail or extortion demands rarely stops further threats and often leads to repeated demands. Cut off communication, preserve all threat messages, and report through official law enforcement channels.",
          rationale:
            "Prioritized because threats, blackmail, or extortion were reported.",
        });
      }

      recommendations.push({
        id: "har-privacy-lockdown",
        priority: "Important",
        phase: "Account & Data Security",
        title: "Tighten privacy settings across social and messaging apps",
        description:
          "Restrict who can message, tag, call, or view your profile photo, phone number, and contact lists across platforms where you have accounts.",
        rationale:
          "Reduces avenues for impersonation, doxxing, or repeated harassment across linked accounts.",
      });

      recommendations.push({
        id: "har-report-portal",
        priority: data.isOngoing === "yes_active" ? "Immediate" : "Important",
        phase: "Institutional & Official Reporting",
        title: "Report harassment, impersonation, or extortion at cybercrime.gov.in",
        description:
          "Submit preserved screenshots, profile links, and dates on the National Cyber Crime Reporting Portal (which includes dedicated reporting options, including anonymous reporting for sensitive cases involving women or children).",
        rationale:
          "Creates an official complaint record for cybercrime authorities.",
        officialLink: {
          label: "Report at cybercrime.gov.in",
          href: "https://cybercrime.gov.in/",
          authority: "cybercrime.gov.in",
        },
      });

      accountSecurityTips.push(
        "If any intimate or private images are threatened to be shared, do not delete the threat messages—keep URLs/handles and report them via official portal mechanisms.",
        "Review whether your phone number or email is publicly searchable in messaging apps and set visibility to contacts only."
      );
    }
  }

  // 6. OTHER CYBERCRIME
  if (data.category === "other" || !data.category) {
    if (!data.otherClarification?.trim()) {
      unconfirmedItems.push(
        "Specific unexpected device or online behavior details are not yet recorded."
      );
    }
    if (!data.transactionOccurred || data.transactionOccurred === "unsure") {
      unconfirmedItems.push(
        "Whether any payment or ransom was demanded is unconfirmed."
      );
    }

    recommendations.push({
      id: "other-disconnect-isolate",
      priority: "Immediate",
      phase: "Immediate Containment",
      title: "Disconnect suspicious remote-access tools and isolate affected devices",
      description:
        "If an unfamiliar remote access tool is running or files behave unexpectedly, disconnect the device from Wi-Fi/internet and avoid signing into banking or primary email from that device until checked.",
      rationale:
        "Limits potential unauthorized remote control or spreading across connected accounts.",
    });

    if (data.transactionOccurred === "yes") {
      recommendations.push({
        id: "other-no-ransom",
        priority: "Immediate",
        phase: "Immediate Containment",
        title: "Avoid paying ransom demands and seek technical/official guidance",
        description:
          "Do not send cryptocurrency or payments for ransom popups—paying does not guarantee file decryption or safety. Keep photos of any ransom message and report the incident.",
        rationale:
          "Prioritized because a payment or ransom demand was indicated.",
      });
    }

    recommendations.push({
      id: "other-report-cert-portal",
      priority: "Important",
      phase: "Institutional & Official Reporting",
      title: "Report cybercrime on cybercrime.gov.in (or technical incidents to CERT-In)",
      description:
        "For personal cybercrime or fraud impact, file on cybercrime.gov.in (or call 1930 if money was lost). For technical vulnerabilities or organizational malware incidents, CERT-In provides incident reporting channels.",
      rationale:
        "Provides appropriate Indian reporting channels depending on personal vs. technical impact.",
      officialLink: {
        label: "Open CERT-In",
        href: "https://www.cert-in.org.in/",
        authority: "cert-in.org.in",
      },
    });

    officialResources.push({
      label: "CERT-In (Indian Computer Emergency Response Team)",
      href: "https://www.cert-in.org.in/",
      authority: "cert-in.org.in",
    });

    accountSecurityTips.push(
      "Use a separate, clean device to change important passwords (such as email and banking) if you suspect malware or remote access on your primary device.",
      "Do not plug personal USB backup drives into a suspected infected device without wiping or scanning safely, as ransomware can affect connected drives."
    );
  }

  recommendations.sort(
    (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]
  );

  return {
    categoryTitle,
    unconfirmedItems,
    recommendations,
    accountSecurityTips,
    evidencePreservationSteps,
    officialResources,
  };
}
