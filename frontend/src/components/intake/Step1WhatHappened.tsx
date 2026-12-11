import React from "react";
import {
  CreditCard,
  Mail,
  UserX,
  ShieldAlert,
  MessageSquareWarning,
  HelpCircle,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { IncidentCategory, IntakeFormData } from "@/types/intake";
import { PrivacyReminder } from "./PrivacyReminder";

interface Step1Props {
  data: IntakeFormData;
  updateData: (fields: Partial<IntakeFormData>) => void;
  onNext: () => void;
}

export const Step1WhatHappened: React.FC<Step1Props> = ({
  data,
  updateData,
  onNext,
}) => {
  const categories: {
    id: IncidentCategory;
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: "financial_fraud",
      title: "Financial Fraud",
      description:
        "Unauthorized UPI or bank transfer, card fraud, fake seller, or scam payment.",
      icon: CreditCard,
    },
    {
      id: "phishing",
      title: "Phishing & Suspicious Messages",
      description:
        "Deceptive SMS, email, WhatsApp/DM links, or fake banking/KYC pages.",
      icon: Mail,
    },
    {
      id: "account_compromise",
      title: "Account Compromise",
      description:
        "Locked out of an account, password changed, or unauthorized sign-in.",
      icon: UserX,
    },
    {
      id: "identity_misuse",
      title: "Identity Misuse",
      description:
        "Personal ID, PAN/Aadhaar, or financial details used without your permission.",
      icon: ShieldAlert,
    },
    {
      id: "online_harassment",
      title: "Online Harassment",
      description:
        "Threats, extortion, blackmail, impersonation, or persistent unwanted contact.",
      icon: MessageSquareWarning,
    },
    {
      id: "other",
      title: "Other Cybercrime",
      description:
        "Suspected malware, ransomware, device issue, or another online incident.",
      icon: HelpCircle,
    },
  ];

  const descriptionLength = data.description.trim().length;
  const isValid = data.category !== "" && descriptionLength >= 10;

  return (
    <div className="space-y-6">
      {/* Page Title & Reassuring Guidance */}
      <div className="space-y-2">
        <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs font-semibold tracking-wide">
          Step 1 of 3 • Tell Us What Happened
        </span>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1F3A]">
          What happened?
        </h1>
        <p className="text-sm sm:text-base text-[#334155] leading-relaxed max-w-2xl">
          Take your time. Share what went wrong in your own words so we can ask only the follow-up questions relevant to your situation.
        </p>
      </div>

      {/* Main White Form Container */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-8">
        {/* Category Selection */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-semibold text-[#0B1F3A]">
              Choose the category that best matches your situation{" "}
              <span className="text-[#0F766E] font-medium text-xs ml-1">
                (Required)
              </span>
            </label>
            <span className="text-xs text-[#475569]">Select 1 option</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {categories.map((cat) => {
              const Icon = cat.icon;
              const isSelected = data.category === cat.id;

              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => updateData({ category: cat.id })}
                  className={`p-4 rounded-xl text-left border transition-all flex flex-col justify-between cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#1E4E79]/30 ${
                    isSelected
                      ? "bg-[#EFF6FF] border-[#1E4E79] ring-1 ring-[#1E4E79] shadow-sm"
                      : "bg-white border-slate-200 hover:border-slate-300 hover:bg-[#F8FAFC]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div
                        className={`p-2 rounded-lg transition-colors ${
                          isSelected
                            ? "bg-[#1E4E79] text-white"
                            : "bg-slate-100 text-[#1E4E79]"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      {isSelected && (
                        <CheckCircle2 className="h-5 w-5 text-[#1E4E79]" />
                      )}
                    </div>
                    <h2 className="text-sm font-semibold text-[#0B1F3A]">
                      {cat.title}
                    </h2>
                    <p className="text-xs text-[#334155] mt-1 leading-relaxed">
                      {cat.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Narrative Description Field */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              className="text-sm font-semibold text-[#0B1F3A]"
              htmlFor="description"
            >
              Describe what happened in your own words{" "}
              <span className="text-[#0F766E] font-medium text-xs ml-1">
                (Required)
              </span>
            </label>
            <span className="text-xs text-[#475569]">
              {descriptionLength} / 10 minimum characters
            </span>
          </div>

          <textarea
            id="description"
            rows={5}
            value={data.description}
            onChange={(e) => updateData({ description: e.target.value })}
            placeholder="For example: Yesterday I received an urgent SMS asking me to verify my bank KYC. I clicked the link, noticed something felt wrong, and want to know what steps to take..."
            className="w-full rounded-xl bg-white border border-slate-300 focus:border-[#1E4E79] focus:ring-2 focus:ring-[#1E4E79]/15 p-4 text-sm text-[#0F172A] placeholder:text-slate-400 outline-none leading-relaxed transition"
          />

          <p className="text-xs text-[#475569]">
            Helpful details include approximate dates, the app or website involved, and any alerts you noticed.
          </p>
        </div>

        {/* Privacy Notice Reminder */}
        <PrivacyReminder />
      </div>

      {/* Navigation Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <p className="text-xs text-[#475569]">
          {!isValid
            ? "Select a category and enter at least 10 characters to continue."
            : "Your details are preserved if you return to edit them later."}
        </p>
        <button
          type="button"
          onClick={onNext}
          disabled={!isValid}
          className={`inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm transition-colors ${
            isValid
              ? "bg-[#1E4E79] hover:bg-[#163C5E] active:bg-[#102E4A] text-white shadow-sm cursor-pointer"
              : "bg-slate-200 text-slate-500 cursor-not-allowed"
          }`}
        >
          <span>Continue to Step 2</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
