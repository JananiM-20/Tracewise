import React from "react";
import { ArrowLeft, ArrowRight, Clock, Calendar, Check } from "lucide-react";
import { IntakeFormData } from "@/types/intake";
import { EvidenceUploader } from "./EvidenceUploader";
import { PrivacyReminder } from "./PrivacyReminder";

interface Step2Props {
  data: IntakeFormData;
  updateData: (fields: Partial<IntakeFormData>) => void;
  onBack: () => void;
  onNext: () => void;
}

export const Step2AFewQuestions: React.FC<Step2Props> = ({
  data,
  updateData,
  onBack,
  onNext,
}) => {
  const category = data.category;

  const renderSelectGroup = (
    label: string,
    options: { value: string; label: string; sub?: string }[],
    currentValue?: string,
    onSelect?: (val: string) => void
  ) => {
    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-sm font-semibold text-[#0B1F3A]">{label}</label>
          <span className="text-xs text-slate-500">Optional</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {options.map((opt) => {
            const isSelected = currentValue === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelect && onSelect(opt.value)}
                className={`p-3.5 rounded-xl text-left border transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#1E4E79]/30 ${
                  isSelected
                    ? "bg-[#EFF6FF] border-[#1E4E79] ring-1 ring-[#1E4E79] shadow-sm"
                    : "bg-white border-slate-200 hover:border-slate-300 hover:bg-[#F8FAFC]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#0B1F3A]">
                    {opt.label}
                  </span>
                  {isSelected && (
                    <span className="h-5 w-5 rounded-full bg-[#1E4E79] text-white flex items-center justify-center flex-shrink-0">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>
                {opt.sub && (
                  <p className="text-xs text-[#475569] mt-1">{opt.sub}</p>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-2">
        <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs font-semibold tracking-wide">
          Step 2 of 3 • Follow-Up Details
        </span>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1F3A]">
          A few quick questions
        </h1>
        <p className="text-sm sm:text-base text-[#334155] leading-relaxed max-w-2xl">
          Answer only what you know. You can choose “I don’t know” or skip any optional question and continue anytime.
        </p>
      </div>

      {/* Dynamic Category-Specific Question Container */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
        {/* 1. FINANCIAL FRAUD */}
        {category === "financial_fraud" && (
          <div className="space-y-6">
            {renderSelectGroup(
              "What payment method was used or targeted?",
              [
                {
                  value: "p2p_app",
                  label: "UPI / Payment App",
                  sub: "GPay, PhonePe, Paytm, BHIM, or P2P transfer",
                },
                {
                  value: "wire_transfer",
                  label: "Bank Transfer (NEFT / RTGS / IMPS / Wire)",
                  sub: "Direct bank-to-bank transfer",
                },
                {
                  value: "credit_debit",
                  label: "Credit or Debit Card",
                  sub: "Unauthorized card or POS/online charge",
                },
                {
                  value: "crypto",
                  label: "Cryptocurrency",
                  sub: "Digital wallet or exchange transfer",
                },
                {
                  value: "unsure",
                  label: "I don't know / Other",
                  sub: "Unspecified payment method",
                },
              ],
              data.paymentMethod,
              (val) => updateData({ paymentMethod: val })
            )}

            {renderSelectGroup(
              "Did a transaction or fund transfer actually occur?",
              [
                {
                  value: "yes",
                  label: "Yes, money left the account",
                  sub: "Prompt bank & 1930 reporting recommended",
                },
                {
                  value: "no",
                  label: "No funds were debited",
                  sub: "Attempt was blocked or stopped in time",
                },
                {
                  value: "unsure",
                  label: "I don't know yet",
                  sub: "Still checking bank statement",
                },
              ],
              data.transactionOccurred,
              (val) => updateData({ transactionOccurred: val })
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="approximateAmount"
                className="text-sm font-semibold text-[#0B1F3A] block"
              >
                Approximate amount involved{" "}
                <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                id="approximateAmount"
                type="text"
                placeholder="e.g. ₹15,000"
                value={data.approximateAmount || ""}
                onChange={(e) =>
                  updateData({ approximateAmount: e.target.value })
                }
                className="w-full sm:w-80 rounded-xl bg-white border border-slate-300 focus:border-[#1E4E79] focus:ring-2 focus:ring-[#1E4E79]/15 px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 outline-none transition"
              />
            </div>
          </div>
        )}

        {/* 2. PHISHING */}
        {category === "phishing" && (
          <div className="space-y-6">
            {renderSelectGroup(
              "Did you open or click the suspicious link or attachment?",
              [
                {
                  value: "yes",
                  label: "Yes, I clicked the link or opened the file",
                  sub: "Opened the webpage or attachment",
                },
                {
                  value: "no",
                  label: "No, I did not open it",
                  sub: "Only received or viewed the message",
                },
                {
                  value: "unsure",
                  label: "I don't know",
                  sub: "Not sure if it opened automatically",
                },
              ],
              data.linkOpened,
              (val) => updateData({ linkOpened: val })
            )}

            {renderSelectGroup(
              "Was any information shared or entered?",
              [
                {
                  value: "credentials",
                  label: "Login details or verification code",
                  sub: "Username, password, or OTP entered",
                },
                {
                  value: "financial",
                  label: "Card, UPI, or bank details",
                  sub: "Payment or account information shared",
                },
                {
                  value: "personal",
                  label: "Name, phone, or personal ID details",
                  sub: "Contact or identity information shared",
                },
                {
                  value: "none",
                  label: "None — closed before entering anything",
                  sub: "No details were submitted",
                },
                {
                  value: "unsure",
                  label: "I don't know",
                  sub: "Unclear what was shared",
                },
              ],
              data.infoShared,
              (val) => updateData({ infoShared: val })
            )}
          </div>
        )}

        {/* 3. ACCOUNT COMPROMISE */}
        {category === "account_compromise" && (
          <div className="space-y-6">
            <div className="space-y-1.5">
              <label
                htmlFor="affectedService"
                className="text-sm font-semibold text-[#0B1F3A] block"
              >
                Which account or service is affected?{" "}
                <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                id="affectedService"
                type="text"
                placeholder="e.g. Gmail, WhatsApp, Instagram, Net Banking, Microsoft 365"
                value={data.affectedService || ""}
                onChange={(e) =>
                  updateData({ affectedService: e.target.value })
                }
                className="w-full rounded-xl bg-white border border-slate-300 focus:border-[#1E4E79] focus:ring-2 focus:ring-[#1E4E79]/15 px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 outline-none transition"
              />
            </div>

            {renderSelectGroup(
              "Can you still access this account?",
              [
                {
                  value: "completely_locked",
                  label: "No, I am locked out",
                  sub: "Password or recovery options no longer work",
                },
                {
                  value: "yes_with_suspicion",
                  label: "Yes, but I see unusual activity",
                  sub: "Unknown logins, settings, or messages",
                },
                {
                  value: "intermittent",
                  label: "Access keeps dropping",
                  sub: "Frequent unexpected sign-outs",
                },
                {
                  value: "unsure",
                  label: "I don't know / haven't checked",
                  sub: "Not verified yet",
                },
              ],
              data.canAccessAccount,
              (val) => updateData({ canAccessAccount: val })
            )}

            {renderSelectGroup(
              "What unusual activity did you notice?",
              [
                {
                  value: "password_changed",
                  label: "Password or recovery email/phone changed",
                  sub: "Sign-in details were modified",
                },
                {
                  value: "mfa_added",
                  label: "Unfamiliar security device or 2FA added",
                  sub: "Two-factor verification altered",
                },
                {
                  value: "messages_sent",
                  label: "Messages or posts sent without my knowledge",
                  sub: "Contacts received spam or scam links",
                },
                {
                  value: "unknown",
                  label: "I don't know / Not sure",
                  sub: "No specific changes identified yet",
                },
              ],
              data.unusualActivityObserved,
              (val) => updateData({ unusualActivityObserved: val })
            )}
          </div>
        )}

        {/* 4. IDENTITY MISUSE */}
        {category === "identity_misuse" && (
          <div className="space-y-6">
            {renderSelectGroup(
              "What personal information may have been misused?",
              [
                {
                  value: "ssn",
                  label: "National ID (Aadhaar / PAN / SSN)",
                  sub: "Government tax or identity number",
                },
                {
                  value: "passport",
                  label: "Passport or Driving Licence",
                  sub: "Official photo identification",
                },
                {
                  value: "credit_card",
                  label: "Bank account or credit details",
                  sub: "Financial identity information",
                },
                {
                  value: "unknown",
                  label: "I don't know",
                  sub: "Received an alert without full details",
                },
              ],
              data.misusedInfoType,
              (val) => updateData({ misusedInfoType: val })
            )}

            {renderSelectGroup(
              "Where did you notice the misuse?",
              [
                {
                  value: "credit_bureau",
                  label: "Credit report or CIBIL / bureau alert",
                  sub: "Unfamiliar credit inquiry or account",
                },
                {
                  value: "loan_application",
                  label: "Loan, SIM card, or credit application",
                  sub: "Account opened in your name",
                },
                {
                  value: "tax_filing",
                  label: "Tax or government portal notice",
                  sub: "Unexpected filing or verification alert",
                },
                {
                  value: "unsure",
                  label: "I don't know / Other",
                  sub: "Notified elsewhere or unsure",
                },
              ],
              data.misuseLocation,
              (val) => updateData({ misuseLocation: val })
            )}
          </div>
        )}

        {/* 5. ONLINE HARASSMENT */}
        {category === "online_harassment" && (
          <div className="space-y-6">
            <div className="space-y-1.5">
              <label
                htmlFor="harassmentPlatform"
                className="text-sm font-semibold text-[#0B1F3A] block"
              >
                Platform or app involved{" "}
                <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                id="harassmentPlatform"
                type="text"
                placeholder="e.g. WhatsApp, Instagram, Telegram, Email, Phone/SMS"
                value={data.harassmentPlatform || ""}
                onChange={(e) =>
                  updateData({ harassmentPlatform: e.target.value })
                }
                className="w-full rounded-xl bg-white border border-slate-300 focus:border-[#1E4E79] focus:ring-2 focus:ring-[#1E4E79]/15 px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 outline-none transition"
              />
            </div>

            {renderSelectGroup(
              "What type of incident is occurring?",
              [
                {
                  value: "doxxing",
                  label: "Sharing private info (Doxxing)",
                  sub: "Phone number, address, or photos shared",
                },
                {
                  value: "threats",
                  label: "Threats, blackmail, or extortion",
                  sub: "Demanding money or threatening harm",
                },
                {
                  value: "impersonation",
                  label: "Fake profile / impersonation",
                  sub: "Account pretending to be you",
                },
                {
                  value: "stalking",
                  label: "Persistent unwanted messages",
                  sub: "Repeated contact across accounts",
                },
              ],
              data.harassmentType,
              (val) => updateData({ harassmentType: val })
            )}

            {renderSelectGroup(
              "Is this contact currently ongoing?",
              [
                {
                  value: "yes_active",
                  label: "Yes, it is still happening",
                  sub: "Ongoing messages or threats",
                },
                {
                  value: "ceased",
                  label: "No, it stopped for now",
                  sub: "Occurred recently but paused",
                },
                {
                  value: "unsure",
                  label: "I don't know",
                  sub: "Uncertain if contact will resume",
                },
              ],
              data.isOngoing,
              (val) => updateData({ isOngoing: val })
            )}
          </div>
        )}

        {/* 6. OTHER CYBERCRIME */}
        {category === "other" && (
          <div className="space-y-6">
            <div className="space-y-1.5">
              <label
                htmlFor="otherClarification"
                className="text-sm font-semibold text-[#0B1F3A] block"
              >
                What unexpected device or online behavior did you notice?{" "}
                <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                id="otherClarification"
                type="text"
                placeholder="e.g. Files encrypted on laptop, suspicious remote access app installed..."
                value={data.otherClarification || ""}
                onChange={(e) =>
                  updateData({ otherClarification: e.target.value })
                }
                className="w-full rounded-xl bg-white border border-slate-300 focus:border-[#1E4E79] focus:ring-2 focus:ring-[#1E4E79]/15 px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 outline-none transition"
              />
            </div>

            {renderSelectGroup(
              "Has anyone demanded payment or ransom?",
              [
                {
                  value: "yes",
                  label: "Yes, payment was demanded",
                  sub: "Avoid paying before getting guidance",
                },
                {
                  value: "no",
                  label: "No payment demand",
                  sub: "Suspicious device or account issue only",
                },
                {
                  value: "unsure",
                  label: "I don't know",
                  sub: "Not sure what caused the issue",
                },
              ],
              data.transactionOccurred,
              (val) => updateData({ transactionOccurred: val })
            )}
          </div>
        )}

        {/* General Optional Timeline Question */}
        <div className="pt-6 border-t border-slate-200 space-y-3">
          <label className="text-sm font-semibold text-[#0B1F3A] flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#0D9488]" />
            <span>
              When did you first notice something was wrong?{" "}
              <span className="text-slate-500 font-normal">(Optional)</span>
            </span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center gap-2.5 rounded-xl bg-white border border-slate-300 focus-within:border-[#1E4E79] focus-within:ring-2 focus-within:ring-[#1E4E79]/15 px-3.5 py-2.5">
              <Calendar className="h-4 w-4 text-slate-500 flex-shrink-0" />
              <input
                type="text"
                aria-label="Approximate incident date"
                placeholder="Approximate date (e.g. Yesterday)"
                value={data.approximateIncidentDate || ""}
                onChange={(e) =>
                  updateData({ approximateIncidentDate: e.target.value })
                }
                className="bg-transparent text-sm text-[#0F172A] placeholder:text-slate-400 outline-none w-full"
              />
            </div>
            <div className="flex items-center gap-2.5 rounded-xl bg-white border border-slate-300 focus-within:border-[#1E4E79] focus-within:ring-2 focus-within:ring-[#1E4E79]/15 px-3.5 py-2.5">
              <Clock className="h-4 w-4 text-slate-500 flex-shrink-0" />
              <input
                type="text"
                aria-label="Approximate incident time"
                placeholder="Approximate time (e.g. Afternoon)"
                value={data.approximateIncidentTime || ""}
                onChange={(e) =>
                  updateData({ approximateIncidentTime: e.target.value })
                }
                className="bg-transparent text-sm text-[#0F172A] placeholder:text-slate-400 outline-none w-full"
              />
            </div>
          </div>
        </div>
      </div>

      {/* File Evidence Attachment Module */}
      <EvidenceUploader
        files={data.evidenceFiles}
        onAddFiles={(newFiles) =>
          updateData({ evidenceFiles: [...data.evidenceFiles, ...newFiles] })
        }
        onRemoveFile={(fileId) =>
          updateData({
            evidenceFiles: data.evidenceFiles.filter((f) => f.id !== fileId),
          })
        }
      />

      {/* Privacy Notice Reminder */}
      <PrivacyReminder />

      {/* Navigation Buttons */}
      <div className="pt-2 flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-medium text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Step 1</span>
        </button>

        <button
          type="button"
          onClick={onNext}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm bg-[#1E4E79] hover:bg-[#163C5E] active:bg-[#102E4A] text-white shadow-sm transition-colors cursor-pointer"
        >
          <span>Continue to Review</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
