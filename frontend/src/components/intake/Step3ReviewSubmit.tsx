import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Edit3,
  FileText,
  CheckCircle2,
  PhoneCall,
  ExternalLink,
} from "lucide-react";
import { IntakeFormData } from "@/types/intake";
import { PrivacyReminder } from "./PrivacyReminder";

interface Step3Props {
  data: IntakeFormData;
  onBack: () => void;
  onGoToStep: (step: 1 | 2 | 3) => void;
}

export const Step3ReviewSubmit: React.FC<Step3Props> = ({
  data,
  onBack,
  onGoToStep,
}) => {
  const [submitted, setSubmitted] = useState(false);

  const getCategoryTitle = (cat: string) => {
    switch (cat) {
      case "financial_fraud":
        return "Financial Fraud";
      case "phishing":
        return "Phishing & Suspicious Messages";
      case "account_compromise":
        return "Account Compromise";
      case "identity_misuse":
        return "Identity Misuse";
      case "online_harassment":
        return "Online Harassment";
      case "other":
      default:
        return "Other Cybercrime";
    }
  };

  const getSpecificDetails = () => {
    const list: { label: string; value: string }[] = [];

    if (data.paymentMethod) {
      const labels: Record<string, string> = {
        p2p_app: "UPI / Payment App",
        wire_transfer: "Bank Transfer (NEFT / RTGS / IMPS / Wire)",
        credit_debit: "Credit or Debit Card",
        crypto: "Cryptocurrency",
        unsure: "I don't know / Other",
      };
      list.push({
        label: "Payment method",
        value: labels[data.paymentMethod] || data.paymentMethod,
      });
    }
    if (data.transactionOccurred) {
      const labels: Record<string, string> = {
        yes: "Yes",
        no: "No",
        unsure: "I don't know yet",
      };
      list.push({
        label:
          data.category === "other"
            ? "Payment or ransom demanded"
            : "Transaction occurred",
        value: labels[data.transactionOccurred] || data.transactionOccurred,
      });
    }
    if (data.approximateAmount) {
      list.push({
        label: "Approximate amount",
        value: data.approximateAmount,
      });
    }
    if (data.linkOpened) {
      const labels: Record<string, string> = {
        yes: "Yes, link or file was opened",
        no: "No, did not open it",
        unsure: "I don't know",
      };
      list.push({
        label: "Suspicious link or attachment",
        value: labels[data.linkOpened] || data.linkOpened,
      });
    }
    if (data.infoShared) {
      const labels: Record<string, string> = {
        credentials: "Login details or verification code",
        financial: "Card, UPI, or bank details",
        personal: "Name, phone, or personal ID details",
        none: "None — closed before entering details",
        unsure: "I don't know",
      };
      list.push({
        label: "Information shared",
        value: labels[data.infoShared] || data.infoShared,
      });
    }
    if (data.affectedService) {
      list.push({
        label: "Affected account or service",
        value: data.affectedService,
      });
    }
    if (data.canAccessAccount) {
      const labels: Record<string, string> = {
        completely_locked: "No, locked out",
        yes_with_suspicion: "Yes, with unusual activity",
        intermittent: "Intermittent access",
        unsure: "Not checked yet",
      };
      list.push({
        label: "Current account access",
        value: labels[data.canAccessAccount] || data.canAccessAccount,
      });
    }
    if (data.unusualActivityObserved) {
      const labels: Record<string, string> = {
        password_changed: "Password or recovery options changed",
        mfa_added: "Unfamiliar 2FA or security device added",
        messages_sent: "Messages or posts sent without knowledge",
        unknown: "Not sure yet",
      };
      list.push({
        label: "Unusual activity noticed",
        value:
          labels[data.unusualActivityObserved] || data.unusualActivityObserved,
      });
    }
    if (data.misusedInfoType) {
      const labels: Record<string, string> = {
        ssn: "National ID (Aadhaar / PAN / SSN)",
        passport: "Passport or Driving Licence",
        credit_card: "Bank account or credit details",
        unknown: "I don't know",
      };
      list.push({
        label: "Information potentially misused",
        value: labels[data.misusedInfoType] || data.misusedInfoType,
      });
    }
    if (data.misuseLocation) {
      const labels: Record<string, string> = {
        credit_bureau: "Credit report or bureau alert",
        loan_application: "Loan, SIM card, or credit application",
        tax_filing: "Tax or government portal notice",
        unsure: "Other / Unsure",
      };
      list.push({
        label: "Where misuse was noticed",
        value: labels[data.misuseLocation] || data.misuseLocation,
      });
    }
    if (data.harassmentPlatform) {
      list.push({
        label: "Platform or app involved",
        value: data.harassmentPlatform,
      });
    }
    if (data.harassmentType) {
      const labels: Record<string, string> = {
        doxxing: "Sharing private info (Doxxing)",
        threats: "Threats, blackmail, or extortion",
        impersonation: "Fake profile / impersonation",
        stalking: "Persistent unwanted messages",
      };
      list.push({
        label: "Incident type",
        value: labels[data.harassmentType] || data.harassmentType,
      });
    }
    if (data.isOngoing) {
      const labels: Record<string, string> = {
        yes_active: "Yes, currently ongoing",
        ceased: "Stopped for now",
        unsure: "I don't know",
      };
      list.push({
        label: "Ongoing status",
        value: labels[data.isOngoing] || data.isOngoing,
      });
    }
    if (data.otherClarification) {
      list.push({
        label: "Observed device or online behavior",
        value: data.otherClarification,
      });
    }
    if (data.approximateIncidentDate || data.approximateIncidentTime) {
      list.push({
        label: "When it was first noticed",
        value: `${data.approximateIncidentDate || ""} ${
          data.approximateIncidentTime || ""
        }`.trim(),
      });
    }

    return list;
  };

  const specificDetails = getSpecificDetails();

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  if (submitted) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 sm:p-10 max-w-2xl mx-auto text-center space-y-6">
        <div className="h-14 w-14 rounded-full bg-[#F0FDFA] border border-[#99F6E4] flex items-center justify-center text-[#0F766E] mx-auto">
          <CheckCircle2 className="h-7 w-7" />
        </div>

        <div className="space-y-2">
          <span className="inline-block text-xs font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#99F6E4] px-3 py-1 rounded-full">
            Incident Summary Recorded
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0B1F3A]">
            Your details are organized
          </h1>
          <p className="text-sm text-[#334155] max-w-lg mx-auto leading-relaxed">
            Your answers and attachments have been compiled for this session. Automated AI analysis and case persistence are not connected yet, so use the official channels below if urgent action is needed.
          </p>
        </div>

        {data.category === "financial_fraud" && (
          <div className="rounded-xl bg-[#F0FDFA] border border-[#99F6E4] p-4 text-left flex items-start gap-3">
            <PhoneCall className="h-5 w-5 text-[#0F766E] flex-shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-[#334155] space-y-1">
              <p className="font-semibold text-[#0B1F3A]">
                For urgent financial fraud in India: Call 1930
              </p>
              <p>
                Report immediately by calling{" "}
                <strong className="text-[#0B1F3A]">1930</strong> and filing on{" "}
                <a
                  href="https://cybercrime.gov.in/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#1E4E79] underline inline-flex items-center gap-1"
                >
                  cybercrime.gov.in
                  <ExternalLink className="h-3 w-3" />
                </a>
                .
              </p>
            </div>
          </div>
        )}

        <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 text-left text-xs sm:text-sm space-y-2 text-[#334155]">
          <div className="flex justify-between gap-4">
            <span className="text-[#475569]">Category:</span>
            <span className="font-semibold text-[#0B1F3A]">
              {getCategoryTitle(data.category)}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-[#475569]">Supporting files attached:</span>
            <span className="font-semibold text-[#0B1F3A]">
              {data.evidenceFiles.length} file
              {data.evidenceFiles.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => setSubmitted(false)}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-sm font-medium text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Review or Edit Answers
          </button>
          <Link
            href="/"
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#1E4E79] hover:bg-[#163C5E] transition-colors text-center"
          >
            Return to Overview
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-2">
        <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs font-semibold tracking-wide">
          Step 3 of 3 • Review & Submit
        </span>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1F3A]">
          Review your information
        </h1>
        <p className="text-sm sm:text-base text-[#334155] leading-relaxed max-w-2xl">
          Please check the summary below. You can go back to edit any section before submitting.
        </p>
      </div>

      {/* 1. Incident Category & Description Card */}
      <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-[#0B1F3A]">
            Incident Category & Description
          </h2>
          <button
            type="button"
            onClick={() => onGoToStep(1)}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-[#1E4E79] hover:text-[#0B1F3A] font-semibold cursor-pointer"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>Edit Step 1</span>
          </button>
        </div>

        <div className="space-y-1">
          <span className="text-xs font-medium text-[#475569] block">
            Selected Category
          </span>
          <p className="text-sm font-semibold text-[#1E4E79]">
            {getCategoryTitle(data.category)}
          </p>
        </div>

        <div className="space-y-1">
          <span className="text-xs font-medium text-[#475569] block">
            Your Description
          </span>
          <div className="bg-[#F8FAFC] rounded-xl p-4 border border-slate-200 text-sm text-[#334155] leading-relaxed whitespace-pre-wrap">
            {data.description}
          </div>
        </div>
      </section>

      {/* 2. Follow-Up Details Card */}
      <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-[#0B1F3A]">
            Follow-Up Details
          </h2>
          <button
            type="button"
            onClick={() => onGoToStep(2)}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-[#1E4E79] hover:text-[#0B1F3A] font-semibold cursor-pointer"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>Edit Step 2</span>
          </button>
        </div>

        {specificDetails.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {specificDetails.map((detail, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200"
              >
                <span className="text-xs text-[#475569] block font-medium">
                  {detail.label}
                </span>
                <span className="text-sm font-semibold text-[#0B1F3A] mt-0.5 block">
                  {detail.value}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[#475569]">
            No optional follow-up details were entered. You can add them anytime by editing Step 2.
          </p>
        )}
      </section>

      {/* 3. Attached Evidence Files Card */}
      <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-[#0B1F3A]">
            Attached Evidence ({data.evidenceFiles.length} file
            {data.evidenceFiles.length === 1 ? "" : "s"})
          </h2>
          <button
            type="button"
            onClick={() => onGoToStep(2)}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-[#1E4E79] hover:text-[#0B1F3A] font-semibold cursor-pointer"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>Manage Files</span>
          </button>
        </div>

        {data.evidenceFiles.length > 0 ? (
          <div className="space-y-2.5">
            {data.evidenceFiles.map((file) => (
              <div
                key={file.id}
                className="flex items-center justify-between p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {file.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={file.previewUrl}
                      alt={file.name}
                      className="h-9 w-9 rounded-lg object-cover border border-slate-200 flex-shrink-0 bg-white"
                    />
                  ) : (
                    <div className="h-9 w-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[#1E4E79] flex-shrink-0">
                      <FileText className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0B1F3A] truncate">
                      {file.name}
                    </p>
                    <p className="text-xs text-[#475569]">
                      {formatSize(file.size)} • {file.type || "Document"}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[#475569]">
            No supporting files attached (optional).
          </p>
        )}
      </section>

      {/* 4. Understandable Next Steps */}
      <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
        <h2 className="text-base font-bold text-[#0B1F3A]">
          What happens next
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 space-y-1.5">
            <p className="text-sm font-semibold text-[#0B1F3A]">
              1. Organized summary
            </p>
            <p className="text-xs text-[#334155] leading-relaxed">
              Your incident category, timeline, and attachments are kept structured in one place.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 space-y-1.5">
            <p className="text-sm font-semibold text-[#0B1F3A]">
              2. Official reporting readiness
            </p>
            <p className="text-xs text-[#334155] leading-relaxed">
              Use these details when calling 1930, contacting your bank, or filing on cybercrime.gov.in.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 space-y-1.5">
            <p className="text-sm font-semibold text-[#0B1F3A]">
              3. Keep your records safe
            </p>
            <p className="text-xs text-[#334155] leading-relaxed">
              Save your original screenshots, transaction IDs, and messages without modifying them.
            </p>
          </div>
        </div>
      </section>

      {/* Privacy Notice Reminder */}
      <PrivacyReminder />

      {/* Bottom Action Controls */}
      <div className="pt-2 flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-medium text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Step 2</span>
        </button>

        <button
          type="button"
          onClick={() => setSubmitted(true)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm bg-[#1E4E79] hover:bg-[#163C5E] active:bg-[#102E4A] text-white shadow-sm transition-colors cursor-pointer"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>Confirm & Submit Summary</span>
        </button>
      </div>
    </div>
  );
};
