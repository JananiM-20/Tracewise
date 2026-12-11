"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  RotateCcw,
  LockKeyhole,
  SkipForward,
} from "lucide-react";
import {
  DiscoveryMessage,
  IncidentCategory,
  IntakeFormData,
} from "@/types/intake";
import { INCIDENT_CATEGORIES } from "@/lib/discoveryEngine";

interface DiscoveryConversationProps {
  messages: DiscoveryMessage[];
  data: IntakeFormData;
  activePromptPlaceholder: string;
  activeQuestionId?: string | null;
  onSendMessage: (text: string) => void;
  onSelectCategory: (category: IncidentCategory) => void;
  onSelectOption: (questionId: string, value: string, label: string) => void;
  onSkipQuestion: (questionId: string) => void;
  onConfirmPendingFact?: (messageId: string) => void;
  onDismissPendingFact?: (messageId: string) => void;
  onResolveCandidate?: (
    messageId: string,
    candidateId: string,
    decision: "confirm" | "unknown" | "reject"
  ) => void;
  onConfirmAllCandidates?: (messageId: string) => void;
  onReset: () => void;
}

export const DiscoveryConversation: React.FC<DiscoveryConversationProps> = ({
  messages,
  data,
  activePromptPlaceholder,
  activeQuestionId,
  onSendMessage,
  onSelectCategory,
  onSelectOption,
  onSkipQuestion,
  onConfirmPendingFact,
  onDismissPendingFact,
  onResolveCandidate,
  onConfirmAllCandidates,
  onReset,
}) => {
  const [inputValue, setInputValue] = useState("");
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setInputValue("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const trimmed = inputValue.trim();
      if (!trimmed) return;
      onSendMessage(trimmed);
      setInputValue("");
    }
  };

  return (
    <section
      aria-label="Guided incident intake conversation"
      className="flex flex-col h-[640px] lg:h-[calc(100vh-10rem)] lg:sticky lg:top-20 lg:pr-6 lg:border-r lg:border-[#DDD8CE] overflow-hidden"
    >
      {/* Conversation Header */}
      <div className="pb-4 border-b border-[#DDD8CE] flex items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <span className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55] block">
            Adaptive Discovery
          </span>
          <h2 className="font-editorial text-2xl font-normal tracking-tight text-[#23221F] truncate">
            Explain what happened
          </h2>
        </div>

        <button
          type="button"
          onClick={onReset}
          title="Start a new intake conversation"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-[#57554E] hover:text-[#23221F] hover:bg-[#EAE6DD]/70 transition-colors cursor-pointer flex-shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset</span>
        </button>
      </div>

      {/* Scrollable Conversation History */}
      <div className="flex-1 overflow-y-auto py-5 pr-1 space-y-4">
        {messages.map((msg, index) => {
          const isLastMessage = index === messages.length - 1;
          const isUser = msg.role === "user";

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
            >
              <div
                className={`w-full rounded-xl px-4 py-3.5 text-sm leading-relaxed ${
                  isUser
                    ? "max-w-[92%] bg-[#EAE6DD]/85 border border-[#DDD8CE] text-[#23221F]"
                    : "bg-white border border-[#DDD8CE]/90 text-[#23221F] shadow-[0_1px_2px_rgba(35,34,31,0.03)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#23221F]">
                    {!isUser && (
                      <span
                        className="h-2 w-2 rounded-full bg-[#005C55] inline-block"
                        aria-hidden="true"
                      />
                    )}
                    <span>{isUser ? "You" : "Tracewise"}</span>
                  </span>
                  <span className="font-ui-mono text-[11px] text-[#74736A]">
                    {msg.timestamp}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-[#23221F]">
                  {msg.content}
                </p>
              </div>

              {/* Category Quick Chips when category is needed */}
              {!isUser && isLastMessage && msg.showCategoryChoices && !data.category && (
                <div className="mt-3 w-full space-y-2.5">
                  {msg.suggestedCategories && msg.suggestedCategories.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold text-[#005C55] block">
                        Possible matching categories — select one to confirm:
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {INCIDENT_CATEGORIES.filter((cat) =>
                          msg.suggestedCategories?.includes(cat.id)
                        ).map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => onSelectCategory(cat.id)}
                            className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#E6F3F0] border border-[#005C55]/25 text-[#004741] hover:bg-[#DCECE9] transition-colors cursor-pointer text-left"
                          >
                            {cat.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <span className="text-xs font-medium text-[#57554E] block">
                    {msg.suggestedCategories && msg.suggestedCategories.length > 0
                      ? "Or pick another category:"
                      : "Or choose a category directly:"}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {INCIDENT_CATEGORIES.filter(
                      (cat) => !msg.suggestedCategories?.includes(cat.id)
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => onSelectCategory(cat.id)}
                        className="px-3 py-1.5 rounded-md text-xs font-medium bg-white border border-[#DDD8CE] text-[#23221F] hover:border-[#005C55] hover:bg-[#F4F1EA] transition-colors cursor-pointer text-left"
                      >
                        {cat.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Explicit Confirmation for Possible Incident Fact */}
              {!isUser && msg.pendingFact && (
                <div className="mt-2.5 w-full rounded-xl bg-white border border-[#DDD8CE] p-3.5 space-y-2">
                  <span className="text-xs font-semibold text-[#23221F] block">
                    {msg.pendingFact.summaryLabel}
                  </span>
                  <p className="text-xs text-[#57554E] bg-[#FAF8F5] border border-[#DDD8CE] rounded-md px-2.5 py-2 whitespace-pre-wrap">
                    {msg.pendingFact.value}
                  </p>
                  {msg.pendingFact.status === "pending" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onConfirmPendingFact?.(msg.id)}
                        className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#005C55] hover:bg-[#004741] text-white transition-colors cursor-pointer"
                      >
                        Confirm &amp; Add to Case
                      </button>
                      <button
                        type="button"
                        onClick={() => onDismissPendingFact?.(msg.id)}
                        className="px-3 py-1.5 rounded-md text-xs font-medium text-[#57554E] bg-[#FAF8F5] hover:bg-[#EAE6DD] border border-[#DDD8CE] transition-colors cursor-pointer"
                      >
                        Keep in Chat Only
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] font-medium text-[#005C55] block">
                      {msg.pendingFact.status === "confirmed"
                        ? "Confirmed and added to incident details."
                        : "Kept in chat transcript only (case details unchanged)."}
                    </span>
                  )}
                </div>
              )}

              {/* Extracted Candidate Facts Requiring Explicit Confirmation */}
              {!isUser && msg.pendingCandidates && msg.pendingCandidates.length > 0 && (
                <div className="mt-2.5 w-full rounded-xl bg-white border border-[#DDD8CE] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <span className="text-xs font-semibold text-[#23221F] block">
                        Detected Candidate Details — Review Before Saving
                      </span>
                      <span className="text-[11px] text-[#57554E] block">
                        Confirming verifies what you observed or reported; external ownership or attribution still requires official verification.
                      </span>
                    </div>
                    {msg.pendingCandidates.filter(
                      (c) => c.status === "pending" && c.epistemic === "confirmed"
                    ).length >= 2 && (
                      <button
                        type="button"
                        onClick={() => onConfirmAllCandidates?.(msg.id)}
                        className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#005C55] hover:bg-[#004741] text-white transition-colors cursor-pointer"
                      >
                        Confirm Detected Details
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {msg.pendingCandidates.map((cand) => (
                      <div
                        key={cand.id}
                        className="rounded-lg bg-[#FAF8F5] border border-[#DDD8CE] p-2.5 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#23221F]">
                            {cand.label}:{" "}
                            <span className="font-normal text-[#57554E]">
                              {cand.displayValue}
                            </span>
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-ui-mono text-[10px] font-medium border ${
                              cand.epistemic === "confirmed"
                                ? "bg-[#E6F3F0] text-[#004741] border-[#005C55]/20"
                                : cand.epistemic === "suspected"
                                ? "bg-[#F6ECE6] text-[#794225] border-[#794225]/25"
                                : "bg-[#EAE6DD] text-[#57554E] border-[#DDD8CE]"
                            }`}
                          >
                            {cand.epistemic === "confirmed"
                              ? "Candidate Fact"
                              : cand.epistemic === "suspected"
                              ? "Suspected"
                              : "Uncertain"}
                          </span>
                        </div>

                        <p className="text-[11px] text-[#74736A]">
                          Matched clause: &ldquo;{cand.sourceClause}&rdquo;
                        </p>

                        {cand.status === "pending" ? (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                onResolveCandidate?.(msg.id, cand.id, "confirm")
                              }
                              className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#005C55] hover:bg-[#004741] text-white transition-colors cursor-pointer"
                            >
                              {cand.epistemic === "confirmed"
                                ? "Confirm"
                                : "Save Unconfirmed"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onResolveCandidate?.(msg.id, cand.id, "unknown")
                              }
                              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-white hover:bg-[#F4F1EA] text-[#23221F] border border-[#DDD8CE] transition-colors cursor-pointer"
                            >
                              Mark Unknown
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onResolveCandidate?.(msg.id, cand.id, "reject")
                              }
                              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-white hover:bg-[#FDF2F2] text-[#57554E] hover:text-[#BA1A1A] border border-[#DDD8CE] transition-colors cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span
                            className={`text-[11px] font-medium block ${
                              cand.status === "confirmed"
                                ? "text-[#005C55]"
                                : cand.status === "unknown"
                                ? "text-[#57554E]"
                                : "text-[#74736A]"
                            }`}
                          >
                            {cand.status === "confirmed"
                              ? cand.epistemic === "confirmed"
                                ? "Confirmed and added to case."
                                : "Saved as unconfirmed / pending verification."
                              : cand.status === "unknown"
                              ? "Marked as unknown / unconfirmed."
                              : "Rejected — not added to case."}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Contextual Follow-Up Quick Options */}
              {!isUser &&
                isLastMessage &&
                msg.options &&
                msg.options.length > 0 &&
                (activeQuestionId === undefined ||
                  Boolean(activeQuestionId && msg.questionId === activeQuestionId)) && (
                <div className="mt-3 w-full space-y-2">
                  <div className="flex flex-col gap-1.5">
                    {msg.options.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          msg.questionId &&
                          onSelectOption(msg.questionId, opt.value, opt.label)
                        }
                        className="w-full text-left px-3.5 py-2.5 rounded-lg bg-white border border-[#DDD8CE] hover:border-[#005C55] hover:bg-[#E6F3F0]/45 transition-colors cursor-pointer"
                      >
                        <span className="text-xs sm:text-sm font-medium text-[#23221F] block">
                          {opt.label}
                        </span>
                        {opt.sub && (
                          <span className="text-xs text-[#57554E] block mt-0.5">
                            {opt.sub}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Skip Option */}
              {!isUser &&
                isLastMessage &&
                msg.allowSkip &&
                msg.questionId &&
                (activeQuestionId === undefined ||
                  Boolean(activeQuestionId && msg.questionId === activeQuestionId)) && (
                <button
                  type="button"
                  onClick={() => onSkipQuestion(msg.questionId!)}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#57554E] hover:text-[#23221F] px-2 py-1 rounded-md hover:bg-[#EAE6DD]/60 transition-colors cursor-pointer"
                >
                  <SkipForward className="h-3 w-3" />
                  <span>Skip this question</span>
                </button>
              )}

              <span className="sr-only">
                {isUser ? "You" : "Tracewise"} • {msg.timestamp}
              </span>
            </div>
          );
        })}
        <div ref={scrollEndRef} />
      </div>

      {/* Message Composer */}
      <form
        onSubmit={handleSubmit}
        className="mt-2 rounded-xl border border-[#DDD8CE] bg-white p-3.5 shadow-sm space-y-3"
      >
        <textarea
          rows={3}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={activePromptPlaceholder}
          aria-label="Describe your cybercrime incident or answer the current question"
          className="w-full resize-none rounded-lg bg-[#FAF8F5] border border-[#DDD8CE]/80 focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/10 px-3.5 py-2.5 text-sm text-[#23221F] placeholder:text-[#74736A] outline-none transition"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#57554E]">
            <LockKeyhole className="h-3.5 w-3.5 text-[#005C55] flex-shrink-0" />
            <span>
              You remain in control of every detail. Never share passwords or OTPs.
            </span>
          </div>

          <button
            type="submit"
            disabled={!inputValue.trim()}
            aria-label="Send message"
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold transition-colors flex-shrink-0 ${
              inputValue.trim()
                ? "bg-[#005C55] hover:bg-[#004741] text-white shadow-sm cursor-pointer"
                : "bg-[#EAE6DD] text-[#74736A] cursor-not-allowed"
            }`}
          >
            <span>Share</span>
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </section>
  );
};
