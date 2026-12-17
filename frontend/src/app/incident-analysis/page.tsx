"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import {
  CandidateFactItem,
  DiscoveryMessage,
  IncidentCategory,
  INITIAL_INTAKE_FORM,
  IntakeFormData,
} from "@/types/intake";
import {
  analyzeCategoryFromText,
  answerGeneralCybercrimeQuestion,
  answerInstructionMessage,
  applyCandidateDecision,
  classifyEpistemicStatus,
  classifyUserChatIntent,
  extractCandidateFactsFromText,
  getCategoryMeta,
  getNextUnansweredQuestion,
  getQuestionsForCategory,
  isConversationalSentence,
  isPureUncertaintyResponse,
  normalizeUncertaintyValue,
  syncScalarIndicatorUpdate,
} from "@/lib/discoveryEngine";
import {
  AssessmentReviewData,
  countCompletedProtectionActions,
  CyberXCase,
  deriveCaseTitle,
  getCasesServerSnapshot,
  loadCases,
  loadFollowUps,
  loadProtectionProgress,
  subscribeToCases,
  updateStoredCase,
  upsertBackendCase,
  upsertCaseFromIntake,
} from "@/lib/caseSessionStore";
import { buildProtectionPlan } from "@/lib/protectionEngine";
import { useAuth } from "@/components/auth/AuthProvider";
import { ApiError } from "@/services/apiClient";
import {
  backendAssessmentToReviewData,
  buildAssessmentUpsertPayload,
  buildCreateCasePayload,
  buildUpdateCasePayload,
  caseService,
} from "@/services/caseService";
import {
  evidenceService,
  getStagedPendingEvidenceFile,
  unstagePendingEvidenceFile,
} from "@/services/evidenceService";
import { DiscoveryConversation } from "@/components/discovery/DiscoveryConversation";
import { AdaptiveWorkspace } from "@/components/discovery/AdaptiveWorkspace";
import { IncidentReportView } from "@/components/discovery/IncidentReportView";

function formatNow(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function createInitialMessages(timestamp = "Now"): DiscoveryMessage[] {
  return [
    {
      id: "msg-welcome",
      role: "assistant",
      content:
        "Take a breath — I'm here to help organize what happened. Tell me in your own words what went wrong, or select a category below to begin.",
      timestamp,
      showCategoryChoices: true,
    },
  ];
}

const noopSubscribe = () => () => {};

type SyncBannerState = {
  kind: "saving" | "saved" | "error";
  message: string;
  isUnauthorized?: boolean;
  retryTarget?: "messages" | "case" | "report";
} | null;

function DiscoverySession({
  initialCase,
  onCasePersisted,
  onSessionReset,
}: {
  initialCase?: CyberXCase;
  onCasePersisted?: (caseId: string) => void;
  onSessionReset?: () => void;
}) {
  const { user, configured } = useAuth();
  const [formData, setFormData] = useState<IntakeFormData>(
    () => initialCase?.data ?? INITIAL_INTAKE_FORM
  );
  const [messages, setMessages] = useState<DiscoveryMessage[]>(() => {
    if (!initialCase) return createInitialMessages();
    if (
      Array.isArray(initialCase.conversationTranscript) &&
      initialCase.conversationTranscript.length > 0
    ) {
      return initialCase.conversationTranscript;
    }
    const catTitle =
      getCategoryMeta(initialCase.data.category)?.title || "your incident";
    return [
      {
        id: `msg-loaded-${initialCase.id}`,
        role: "assistant",
        content: `Loaded your saved ${catTitle} details into the workspace. You can continue answering questions, ask general cybercrime questions, edit sections directly, or regenerate your report.`,
        timestamp: "Loaded",
      },
    ];
  });
  const [skippedFields, setSkippedFields] = useState<Set<string>>(
    () => new Set(initialCase?.data.skippedQuestionIds ?? [])
  );
  const [viewMode, setViewMode] = useState<"workspace" | "report">("workspace");
  const [activeCaseId, setActiveCaseId] = useState<string | null>(
    () => initialCase?.id ?? null
  );
  const [caseStatus, setCaseStatus] = useState<CyberXCase["status"]>(
    () => initialCase?.status ?? "Active"
  );
  const [assessmentReview, setAssessmentReview] = useState<
    AssessmentReviewData | undefined
  >(() => initialCase?.assessmentReview);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [syncBanner, setSyncBanner] = useState<SyncBannerState>(null);

  const formDataRef = useRef(formData);
  const messagesRef = useRef(messages);
  const activeCaseIdRef = useRef(activeCaseId);
  const caseStatusRef = useRef(caseStatus);
  const assessmentReviewRef = useRef(assessmentReview);
  const patchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageSyncSeqRef = useRef(0);
  const casePatchSeqRef = useRef(0);

  useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    activeCaseIdRef.current = activeCaseId;
  }, [activeCaseId]);

  useEffect(() => {
    caseStatusRef.current = caseStatus;
  }, [caseStatus]);

  useEffect(() => {
    assessmentReviewRef.current = assessmentReview;
  }, [assessmentReview]);

  useEffect(() => {
    return () => {
      if (patchTimerRef.current) {
        clearTimeout(patchTimerRef.current);
      }
    };
  }, []);

  const syncMessagesToBackend = useCallback(
    async (caseId: string, nextMessages: DiscoveryMessage[]) => {
      if (!configured || !user) return;
      const seq = ++messageSyncSeqRef.current;
      setSyncBanner({ kind: "saving", message: "Saving conversation..." });
      try {
        await caseService.replaceMessages(caseId, nextMessages);
        if (messageSyncSeqRef.current !== seq) return;
        setSyncBanner({ kind: "saved", message: "Conversation saved." });
      } catch (err) {
        if (messageSyncSeqRef.current !== seq) return;
        const status = err instanceof ApiError ? err.status : null;
        setSyncBanner({
          kind: "error",
          message:
            status === 401
              ? "Your session expired. Sign in again to save conversation updates."
              : err instanceof Error && err.message
              ? err.message
              : "Could not save conversation messages.",
          isUnauthorized: status === 401,
          retryTarget: "messages",
        });
      }
    },
    [configured, user]
  );

  const syncCasePatchToBackend = useCallback(
    async (caseId: string, nextData: IntakeFormData) => {
      if (!configured || !user) return;
      const seq = ++casePatchSeqRef.current;
      setSyncBanner({ kind: "saving", message: "Saving incident details..." });
      try {
        const updated = await caseService.updateCase(
          caseId,
          buildUpdateCasePayload({ data: nextData })
        );
        if (casePatchSeqRef.current !== seq) return;
        upsertBackendCase(user.id, {
          ...updated,
          conversationTranscript: messagesRef.current,
          assessmentReview: assessmentReviewRef.current,
        });
        setSyncBanner({ kind: "saved", message: "Changes saved to your account." });
      } catch (err) {
        if (casePatchSeqRef.current !== seq) return;
        const status = err instanceof ApiError ? err.status : null;
        setSyncBanner({
          kind: "error",
          message:
            status === 401
              ? "Your session expired. Sign in again to save incident edits."
              : err instanceof Error && err.message
              ? err.message
              : "Could not save incident changes.",
          isUnauthorized: status === 401,
          retryTarget: "case",
        });
      }
    },
    [configured, user]
  );

  const commitMessagesTranscript = useCallback(
    (nextMessages: DiscoveryMessage[]) => {
      messagesRef.current = nextMessages;
      setMessages(nextMessages);
      const currentId = activeCaseIdRef.current;
      if (currentId) {
        updateStoredCase(currentId, { conversationTranscript: nextMessages });
        if (configured && user) {
          void syncMessagesToBackend(currentId, nextMessages);
        }
      }
    },
    [configured, user, syncMessagesToBackend]
  );

  const appendMessages = (newMessages: DiscoveryMessage[]) => {
    const next = [...messagesRef.current, ...newMessages];
    commitMessagesTranscript(next);
  };

  const updateFormData = (fields: Partial<IntakeFormData>): IntakeFormData => {
    const next = { ...formDataRef.current, ...fields };
    formDataRef.current = next;
    setFormData(next);
    const currentId = activeCaseIdRef.current;
    if (currentId) {
      updateStoredCase(currentId, { data: next });
      if (configured && user) {
        if (patchTimerRef.current) {
          clearTimeout(patchTimerRef.current);
        }
        patchTimerRef.current = setTimeout(() => {
          void syncCasePatchToBackend(currentId, formDataRef.current);
        }, 450);
      }
    }
    return next;
  };

  const activeQuestion = useMemo(() => {
    if (!formData.category || formData.description.trim().length < 10) {
      return null;
    }
    return getNextUnansweredQuestion(formData, skippedFields);
  }, [formData, skippedFields]);

  const activePromptPlaceholder = useMemo(() => {
    if (formData.description.trim().length < 10) {
      return "Explain what happened in your own words...";
    }
    if (!formData.category) {
      return "Describe the type of incident or pick a category above...";
    }
    if (activeQuestion?.inputPlaceholder) {
      return activeQuestion.inputPlaceholder;
    }
    if (activeQuestion) {
      return "Select an option above, type a question, or share a detail to confirm...";
    }
    return "Ask a cybercrime question or share an update to confirm...";
  }, [formData.description, formData.category, activeQuestion]);

  const appendAssistantNextPrompt = (
    nextData: IntakeFormData,
    nextSkipped: Set<string>,
    introPrefix?: string,
    suggestedCategories?: IncidentCategory[],
    precedingMessages: DiscoveryMessage[] = [],
    pendingCandidates?: CandidateFactItem[]
  ) => {
    const candidateProps =
      pendingCandidates && pendingCandidates.length > 0
        ? { pendingCandidates }
        : {};

    if (!nextData.category) {
      appendMessages([
        ...precedingMessages,
        {
          id: `msg-${Date.now()}-cat`,
          role: "assistant",
          content:
            introPrefix ||
            "Which category best fits this incident? Please choose one below.",
          timestamp: formatNow(),
          showCategoryChoices: true,
          suggestedCategories,
          ...candidateProps,
        },
      ]);
      return;
    }

    if (nextData.description.trim().length < 10) {
      const catTitle = getCategoryMeta(nextData.category)?.title || "this incident";
      appendMessages([
        ...precedingMessages,
        {
          id: `msg-${Date.now()}-desc`,
          role: "assistant",
          content: introPrefix
            ? `${introPrefix}\n\nPlease share a short description of what happened (at least 10 characters) so I can organize your ${catTitle} summary.`
            : `I've noted the category as ${catTitle}. Could you briefly describe what happened in your own words?`,
          timestamp: formatNow(),
          ...candidateProps,
        },
      ]);
      return;
    }

    const nextQ = getNextUnansweredQuestion(nextData, nextSkipped);
    const lastMsg = messagesRef.current[messagesRef.current.length - 1];
    const isSilentFollowUpOnly =
      precedingMessages.length === 0 &&
      !introPrefix &&
      (!pendingCandidates || pendingCandidates.length === 0);

    if (nextQ) {
      if (
        isSilentFollowUpOnly &&
        lastMsg?.role === "assistant" &&
        lastMsg.questionId === nextQ.id
      ) {
        return;
      }
      const promptText = nextQ.helper
        ? `${nextQ.prompt}\n${nextQ.helper}`
        : nextQ.prompt;
      appendMessages([
        ...precedingMessages,
        {
          id: `msg-${Date.now()}-${nextQ.id}`,
          role: "assistant",
          content: introPrefix ? `${introPrefix}\n\n${promptText}` : promptText,
          timestamp: formatNow(),
          questionId: nextQ.id,
          options: nextQ.options,
          allowSkip: nextQ.allowSkip,
          ...candidateProps,
        },
      ]);
    } else {
      if (
        isSilentFollowUpOnly &&
        lastMsg?.role === "assistant" &&
        !lastMsg.questionId &&
        !lastMsg.showCategoryChoices &&
        /covered the key follow-up questions/i.test(lastMsg.content)
      ) {
        return;
      }
      appendMessages([
        ...precedingMessages,
        {
          id: `msg-${Date.now()}-done`,
          role: "assistant",
          content: introPrefix
            ? `${introPrefix}\n\nWe've covered the key follow-up questions. You can still ask questions here, attach supporting files, edit sections on the right, or click Generate Incident Report.`
            : "Thank you — we've covered the key follow-up questions. You can still ask general cybercrime questions here, edit any details on the right, or click Generate Incident Report when ready.",
          timestamp: formatNow(),
          ...candidateProps,
        },
      ]);
    }
  };

  const handleSelectCategory = (category: IncidentCategory) => {
    const meta = getCategoryMeta(category);
    const title = meta?.title || category;

    const nextData: IntakeFormData = { ...formData, category };
    updateFormData({ category });

    const userMsg: DiscoveryMessage = {
      id: `msg-${Date.now()}-user-cat`,
      role: "user",
      content: title,
      timestamp: formatNow(),
    };

    appendAssistantNextPrompt(
      nextData,
      skippedFields,
      `Understood — categorized under ${title}.`,
      undefined,
      [userMsg]
    );
  };

  const handleSelectOption = (
    questionId: string,
    value: string,
    label: string
  ) => {
    const questions = getQuestionsForCategory(formData.category);
    const question = questions.find((q) => q.id === questionId);
    if (!question) return;

    const fieldUpdates: Partial<IntakeFormData> =
      question.field === "unusualActivityObserved" ||
      question.field === "harassmentType"
        ? syncScalarIndicatorUpdate(formDataRef.current, question.field, value)
        : { [question.field]: value };

    const nextData = updateFormData(fieldUpdates);

    const userMsg: DiscoveryMessage = {
      id: `msg-${Date.now()}-user-opt`,
      role: "user",
      content: label,
      timestamp: formatNow(),
    };

    appendAssistantNextPrompt(nextData, skippedFields, undefined, undefined, [
      userMsg,
    ]);
  };

  const handleSkipQuestion = (questionId: string) => {
    const nextSkipped = new Set([
      ...skippedFields,
      ...(formDataRef.current.skippedQuestionIds ?? []),
      questionId,
    ]);
    setSkippedFields(nextSkipped);
    const nextData = updateFormData({
      skippedQuestionIds: Array.from(nextSkipped),
    });

    const userMsg: DiscoveryMessage = {
      id: `msg-${Date.now()}-user-skip`,
      role: "user",
      content: "Skipped this question",
      timestamp: formatNow(),
    };

    appendAssistantNextPrompt(nextData, nextSkipped, undefined, undefined, [
      userMsg,
    ]);
  };

  const handleWorkspaceUpdate = (fields: Partial<IntakeFormData>) => {
    const prevData = formDataRef.current;
    const prevActiveQ =
      prevData.category && prevData.description.trim().length >= 10
        ? getNextUnansweredQuestion(prevData, skippedFields)
        : null;

    const nextData = updateFormData(fields);

    if ("category" in fields && fields.category !== prevData.category) {
      if (nextData.category) {
        const title = getCategoryMeta(nextData.category)?.title || nextData.category;
        appendAssistantNextPrompt(
          nextData,
          skippedFields,
          `Switched category to ${title}.`
        );
      } else {
        appendAssistantNextPrompt(
          nextData,
          skippedFields,
          "Category cleared — please choose the category that best fits this incident."
        );
      }
      return;
    }

    if (nextData.category && nextData.description.trim().length >= 10) {
      const nextActiveQ = getNextUnansweredQuestion(nextData, skippedFields);
      const descriptionJustCompleted = prevData.description.trim().length < 10;
      const activeQuestionWasAnsweredInWorkspace = Boolean(
        prevActiveQ && nextActiveQ?.id !== prevActiveQ.id
      );
      if (descriptionJustCompleted || activeQuestionWasAnsweredInWorkspace) {
        appendAssistantNextPrompt(nextData, skippedFields);
      }
    }
  };

  const handleConfirmPendingFact = (messageId: string) => {
    const targetMsg = messagesRef.current.find((m) => m.id === messageId);
    const proposal = targetMsg?.pendingFact;
    if (!proposal || proposal.status !== "pending") return;

    let nextData: IntakeFormData;
    if (proposal.mode === "append_description") {
      const updatedDesc = formDataRef.current.description.trim()
        ? `${formDataRef.current.description.trim()}\n\n${proposal.value}`
        : proposal.value;
      nextData = { ...formDataRef.current, description: updatedDesc };
      updateFormData({ description: updatedDesc });
    } else {
      nextData = { ...formDataRef.current, [proposal.targetField]: proposal.value };
      updateFormData({ [proposal.targetField]: proposal.value });
    }

    const updated = messagesRef.current.map((m) =>
      m.id === messageId && m.pendingFact
        ? { ...m, pendingFact: { ...m.pendingFact, status: "confirmed" as const } }
        : m
    );
    commitMessagesTranscript(updated);

    if (proposal.mode === "set_field") {
      appendAssistantNextPrompt(nextData, skippedFields);
    }
  };

  const handleDismissPendingFact = (messageId: string) => {
    const updated = messagesRef.current.map((m) =>
      m.id === messageId && m.pendingFact
        ? { ...m, pendingFact: { ...m.pendingFact, status: "dismissed" as const } }
        : m
    );
    commitMessagesTranscript(updated);
  };

  const handleResolveCandidate = (
    messageId: string,
    candidateId: string,
    decision: "confirm" | "unknown" | "reject"
  ) => {
    const targetMsg = messagesRef.current.find((m) => m.id === messageId);
    const list = targetMsg?.pendingCandidates;
    if (!targetMsg || !list) return;
    const candidate = list.find((c) => c.id === candidateId);
    if (!candidate || candidate.status !== "pending") return;

    const { nextData, nextCandidate } = applyCandidateDecision(
      formDataRef.current,
      candidate,
      decision
    );
    if (nextData !== formDataRef.current) {
      updateFormData(nextData);
    }

    const updatedList = list.map((c) =>
      c.id === candidateId ? nextCandidate : c
    );
    const updatedMessages = messagesRef.current.map((m) =>
      m.id === messageId ? { ...m, pendingCandidates: updatedList } : m
    );
    commitMessagesTranscript(updatedMessages);

    const hasRemainingPending = updatedList.some((c) => c.status === "pending");
    const nextUnanswered = getNextUnansweredQuestion(nextData, skippedFields);
    const lastAssistantWithQ = [...updatedMessages]
      .reverse()
      .find((m) => m.role === "assistant" && m.questionId);
    const refQuestionId = targetMsg.questionId ?? lastAssistantWithQ?.questionId;
    if (
      !hasRemainingPending &&
      nextData.category &&
      (!refQuestionId || nextUnanswered?.id !== refQuestionId)
    ) {
      appendAssistantNextPrompt(nextData, skippedFields);
    }
  };

  const handleConfirmAllCandidates = (messageId: string) => {
    const targetMsg = messagesRef.current.find((m) => m.id === messageId);
    const list = targetMsg?.pendingCandidates;
    if (!targetMsg || !list) return;

    let workingData = formDataRef.current;
    const updatedList = list.map((c) => {
      if (c.status === "pending" && c.epistemic === "confirmed") {
        const res = applyCandidateDecision(workingData, c, "confirm");
        workingData = res.nextData;
        return res.nextCandidate;
      }
      return c;
    });

    if (workingData !== formDataRef.current) {
      updateFormData(workingData);
    }

    const updatedMessages = messagesRef.current.map((m) =>
      m.id === messageId ? { ...m, pendingCandidates: updatedList } : m
    );
    commitMessagesTranscript(updatedMessages);

    const hasRemainingPending = updatedList.some((c) => c.status === "pending");
    const nextUnanswered = getNextUnansweredQuestion(workingData, skippedFields);
    const lastAssistantWithQ = [...updatedMessages]
      .reverse()
      .find((m) => m.role === "assistant" && m.questionId);
    const refQuestionId = targetMsg.questionId ?? lastAssistantWithQ?.questionId;
    if (
      !hasRemainingPending &&
      workingData.category &&
      (!refQuestionId || nextUnanswered?.id !== refQuestionId)
    ) {
      appendAssistantNextPrompt(workingData, skippedFields);
    }
  };

  const handleSendMessage = (text: string) => {
    const now = formatNow();
    const userMsg: DiscoveryMessage = {
      id: `msg-${Date.now()}-user`,
      role: "user",
      content: text,
      timestamp: now,
    };

    const hasValidDesc = formData.description.trim().length >= 10;
    const intent = classifyUserChatIntent(text, hasValidDesc);

    // 1. General cybercrime questions NEVER modify structured incident data or select options
    if (intent === "question") {
      const answer = answerGeneralCybercrimeQuestion(text, formData);
      appendMessages([
        userMsg,
        {
          id: `msg-${Date.now()}-qa`,
          role: "assistant",
          content: answer,
          timestamp: formatNow(),
          showCategoryChoices: !formData.category && hasValidDesc,
          questionId: activeQuestion?.id,
          options: activeQuestion?.options,
          allowSkip: activeQuestion?.allowSkip,
        },
      ]);
      return;
    }

    // 2. Instructions, greetings & unrelated acknowledgements NEVER alter description or propose facts
    if (intent === "instruction") {
      const reply = answerInstructionMessage(text, formData, activeQuestion);
      appendMessages([
        userMsg,
        {
          id: `msg-${Date.now()}-inst`,
          role: "assistant",
          content: reply,
          timestamp: formatNow(),
          showCategoryChoices: !formData.category,
          questionId: activeQuestion?.id,
          options: activeQuestion?.options,
          allowSkip: activeQuestion?.allowSkip,
        },
      ]);
      return;
    }

    // 3. Initial incident description (only before a valid description exists)
    if (!hasValidDesc) {
      if (isPureUncertaintyResponse(text)) {
        appendMessages([
          userMsg,
          {
            id: `msg-${Date.now()}-uncertain-init`,
            role: "assistant",
            content:
              "No problem — take your time. Whenever you're ready, share what happened in your own words or pick an incident category below.",
            timestamp: formatNow(),
            showCategoryChoices: !formData.category,
          },
        ]);
        return;
      }

      const combined = formData.description.trim()
        ? `${formData.description.trim()} ${text}`
        : text;

      if (combined.trim().length < 10) {
        updateFormData({ description: combined });
        appendMessages([
          userMsg,
          {
            id: `msg-${Date.now()}-more`,
            role: "assistant",
            content:
              "Could you share just a little more detail about what happened (a full sentence or two)?",
            timestamp: formatNow(),
            showCategoryChoices: !formData.category,
          },
        ]);
        return;
      }

      const analysis = analyzeCategoryFromText(combined, formData.category);

      const detected = analysis.category;
      const nextData: IntakeFormData = {
        ...formData,
        description: combined,
        category: detected || "",
      };
      updateFormData({
        description: combined,
        category: detected || "",
      });

      const candidates = extractCandidateFactsFromText(combined, {
        category: detected || formData.category,
        existingData: nextData,
        idPrefix: `cand-${Date.now()}`,
      });
      const candidateIntroNote =
        candidates.length > 0
          ? " Please also review the details I spotted below before adding them to your case."
          : "";

      if (detected && !formData.category) {
        const title = getCategoryMeta(detected)?.title || detected;
        appendAssistantNextPrompt(
          nextData,
          skippedFields,
          `Thank you for sharing that. Based on your description, I've set the suspected category to ${title} (you can change it anytime in the workspace).${candidateIntroNote}`,
          undefined,
          [userMsg],
          candidates
        );
      } else if (!detected) {
        const prompt =
          analysis.isAmbiguous && analysis.candidates.length > 1
            ? `Thank you — your description touches on more than one type of incident. Please select the category below that best matches your main concern.${candidateIntroNote}`
            : `Thank you — I've added your description to the workspace. Please select the category below that best fits what happened.${candidateIntroNote}`;
        appendAssistantNextPrompt(
          nextData,
          skippedFields,
          prompt,
          analysis.candidates,
          [userMsg],
          candidates
        );
      } else {
        appendAssistantNextPrompt(
          nextData,
          skippedFields,
          `Thank you — I've added your description to the workspace.${candidateIntroNote}`,
          undefined,
          [userMsg],
          candidates
        );
      }
      return;
    }

    // 3. Description exists, category not yet confirmed: suggest category, extract candidates, ask confirmation before altering description
    if (!formData.category) {
      const analysis = analyzeCategoryFromText(text);
      const candidates = extractCandidateFactsFromText(text, {
        category: analysis.category || "",
        existingData: formData,
        idPrefix: `cand-${Date.now()}`,
      });
      appendMessages([
        userMsg,
        {
          id: `msg-${Date.now()}-pick-cat`,
          role: "assistant",
          content:
            analysis.isAmbiguous && analysis.candidates.length > 1
              ? "That could fit more than one category. Please select the category below that fits best."
              : "Please select a category below to continue. If you also want this message added to your Incident Summary, confirm below.",
          timestamp: formatNow(),
          showCategoryChoices: true,
          suggestedCategories: analysis.candidates,
          ...(candidates.length > 0 ? { pendingCandidates: candidates } : {}),
          pendingFact: {
            id: `pf-${Date.now()}`,
            summaryLabel: "Add this detail to your Incident Summary?",
            targetField: "description",
            value: text,
            mode: "append_description",
            status: "pending",
          },
        },
      ]);
      return;
    }

    // 4. Category set & natural-language reply: extract candidate facts for explicit review first
    const extractedCandidates = extractCandidateFactsFromText(text, {
      category: formData.category,
      existingData: formData,
      idPrefix: `cand-${Date.now()}`,
    });
    if (extractedCandidates.length > 0) {
      appendMessages([
        userMsg,
        {
          id: `msg-${Date.now()}-candidates`,
          role: "assistant",
          content:
            "I identified candidate detail(s) in your message. Please confirm, mark unknown, or reject each item below before I update your case record.",
          timestamp: formatNow(),
          questionId: activeQuestion?.id,
          options: activeQuestion?.options,
          allowSkip: activeQuestion?.allowSkip,
          pendingCandidates: extractedCandidates,
        },
      ]);
      return;
    }

    // 4. Category set & an intake question is active:
    //    - Option questions ONLY accept explicit quick-reply clicks (never substring matching).
    //    - Free-text questions ask explicit confirmation before saving into formData.
    if (activeQuestion) {
      if (activeQuestion.options && activeQuestion.options.length > 0) {
        appendMessages([
          userMsg,
          {
            id: `msg-${Date.now()}-clarify`,
            role: "assistant",
            content: `Typed messages do not automatically select structured options. Please choose one of the options below (or Skip):\n\n${activeQuestion.prompt}`,
            timestamp: formatNow(),
            questionId: activeQuestion.id,
            options: activeQuestion.options,
            allowSkip: activeQuestion.allowSkip,
            pendingFact: {
              id: `pf-${Date.now()}`,
              summaryLabel: "Also add this note to your Incident Summary?",
              targetField: "description",
              value: text,
              mode: "append_description",
              status: "pending",
            },
          },
        ]);
      } else {
        const isIdentifierField =
          activeQuestion.field === "affectedService" ||
          activeQuestion.field === "harassmentPlatform";
        const epistemic = classifyEpistemicStatus(text);
        const isPureUncertain = isPureUncertaintyResponse(text);

        if (isIdentifierField && !isPureUncertain && isConversationalSentence(text)) {
          appendMessages([
            userMsg,
            {
              id: `msg-${Date.now()}-clarify-ident`,
              role: "assistant",
              content:
                `To keep your complaint Subject and Accounts clean, please reply with only the short platform or service name (for example, Instagram or Gmail) for "${activeQuestion.prompt}". Would you like to add your full note to the Incident Narrative instead?`,
              timestamp: formatNow(),
              questionId: activeQuestion.id,
              allowSkip: activeQuestion.allowSkip,
              pendingFact: {
                id: `pf-${Date.now()}`,
                summaryLabel:
                  "Add this statement to Incident Narrative (without overwriting platform/service name)",
                targetField: "description",
                value: text,
                mode: "append_description",
                status: "pending",
              },
            },
          ]);
        } else {
          const isUncertainReply =
            epistemic === "unconfirmed" || isPureUncertain;
          const isSuspectedReply = epistemic === "suspected";
          const proposedValue = isUncertainReply
            ? normalizeUncertaintyValue(text)
            : text;
          appendMessages([
            userMsg,
            {
              id: `msg-${Date.now()}-confirm-field`,
              role: "assistant",
              content: isUncertainReply
                ? `You indicated you're not sure yet. Would you like me to mark "${activeQuestion.prompt}" as unconfirmed so you can update it later?`
                : isSuspectedReply
                ? `I noted this as a suspected detail (requiring verification) rather than a confirmed fact. Save it under "${activeQuestion.prompt}" for review?`
                : `Would you like me to save this as your answer to "${activeQuestion.prompt}"?`,
              timestamp: formatNow(),
              questionId: activeQuestion.id,
              allowSkip: activeQuestion.allowSkip,
              pendingFact: {
                id: `pf-${Date.now()}`,
                summaryLabel: isUncertainReply
                  ? `Mark as unconfirmed: ${activeQuestion.prompt}`
                  : isSuspectedReply
                  ? `Save as suspected (unverified): ${activeQuestion.prompt}`
                  : activeQuestion.prompt,
                targetField: activeQuestion.field,
                value: proposedValue,
                mode: "set_field",
                status: "pending",
              },
            },
          ]);
        }
      }
      return;
    }

    // 5. All structured questions handled: never auto-append chat text to description; ask confirmation first
    appendMessages([
      userMsg,
      {
        id: `msg-${Date.now()}-confirm-note`,
        role: "assistant",
        content:
          "Got it. Your conversation stays separate from your incident record unless you confirm adding this detail.",
        timestamp: formatNow(),
        pendingFact: {
          id: `pf-${Date.now()}`,
          summaryLabel: "Add this detail to your Incident Summary?",
          targetField: "description",
          value: text,
          mode: "append_description",
          status: "pending",
        },
      },
    ]);
  };

  const handleReset = () => {
    if (patchTimerRef.current) {
      clearTimeout(patchTimerRef.current);
    }
    const freshMessages = createInitialMessages(formatNow());
    formDataRef.current = INITIAL_INTAKE_FORM;
    messagesRef.current = freshMessages;
    activeCaseIdRef.current = null;
    caseStatusRef.current = "Active";
    assessmentReviewRef.current = undefined;
    setFormData(INITIAL_INTAKE_FORM);
    setSkippedFields(new Set());
    setViewMode("workspace");
    setActiveCaseId(null);
    setCaseStatus("Active");
    setAssessmentReview(undefined);
    setSyncBanner(null);
    setMessages(freshMessages);
    onSessionReset?.();
  };

  const handleGenerateReport = useCallback(async () => {
    const latestData = formDataRef.current;
    const latestMessages = messagesRef.current;
    const currentId = activeCaseIdRef.current;

    if (patchTimerRef.current) {
      clearTimeout(patchTimerRef.current);
      patchTimerRef.current = null;
    }

    if (!configured) {
      const saved = upsertCaseFromIntake(latestData, currentId, true, latestMessages);
      activeCaseIdRef.current = saved.id;
      setActiveCaseId(saved.id);
      setCaseStatus(saved.status);
      setViewMode("report");
      onCasePersisted?.(saved.id);
      return;
    }

    if (!user) {
      setSyncBanner({
        kind: "error",
        message: "Sign in is required to save your case and assessment to your account.",
        isUnauthorized: true,
        retryTarget: "report",
      });
      return;
    }

    setIsGeneratingReport(true);
    setSyncBanner({
      kind: "saving",
      message: "Saving your case, conversation, and assessment...",
    });

    try {
      const nextStatus: CyberXCase["status"] =
        caseStatusRef.current === "Resolved" ? "Resolved" : "Under Review";

      let savedCase = currentId
        ? await caseService.updateCase(
            currentId,
            buildUpdateCasePayload({
              data: latestData,
              status: nextStatus,
              reportGenerated: true,
            })
          )
        : await caseService.createCase(
            buildCreateCasePayload(latestData, { reportGenerated: true })
          );

      activeCaseIdRef.current = savedCase.id;
      setActiveCaseId(savedCase.id);
      caseStatusRef.current = savedCase.status;
      setCaseStatus(savedCase.status);

      let finalData = latestData;
      const pendingEvidence = latestData.evidenceFiles.filter((f) =>
        Boolean(getStagedPendingEvidenceFile(f.id))
      );
      if (pendingEvidence.length > 0) {
        const uploadedList = await Promise.all(
          latestData.evidenceFiles.map(async (f) => {
            const raw = getStagedPendingEvidenceFile(f.id);
            if (!raw) return f;
            const uploaded = await evidenceService.uploadEvidence(
              savedCase.id,
              raw,
              f.id
            );
            unstagePendingEvidenceFile(f.id);
            return uploaded;
          })
        );
        finalData = { ...latestData, evidenceFiles: uploadedList };
        formDataRef.current = finalData;
        setFormData(finalData);
        savedCase = await caseService.updateCase(
          savedCase.id,
          buildUpdateCasePayload({ data: finalData })
        );
      }

      const planIds = buildProtectionPlan(finalData, {
        storageMode: "account",
      }).recommendations.map((r) => r.id);
      const protectionCompletedCount = countCompletedProtectionActions(
        savedCase.id,
        planIds,
        loadProtectionProgress(),
        loadFollowUps()
      );

      const [syncedMessages, savedAssessment] = await Promise.all([
        caseService.replaceMessages(savedCase.id, latestMessages),
        caseService.upsertAssessment(
          savedCase.id,
          buildAssessmentUpsertPayload(finalData, assessmentReviewRef.current, {
            protectionCompletedCount,
            protectionTotalCount: planIds.length,
            storageMode: "account",
            caseTitle: savedCase.title,
          })
        ),
      ]);

      const nextReview = backendAssessmentToReviewData(savedAssessment);
      assessmentReviewRef.current = nextReview;
      setAssessmentReview(nextReview);

      upsertBackendCase(user.id, {
        ...savedCase,
        conversationTranscript: syncedMessages,
        assessmentReview: nextReview,
      });

      setViewMode("report");
      setSyncBanner({
        kind: "saved",
        message: "Case, conversation, and assessment saved to your account.",
      });
      onCasePersisted?.(savedCase.id);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : null;
      setSyncBanner({
        kind: "error",
        message:
          status === 401
            ? "Your session expired. Sign in again and retry saving."
            : err instanceof Error && err.message
            ? err.message
            : "Failed to save case and assessment.",
        isUnauthorized: status === 401,
        retryTarget: "report",
      });
    } finally {
      setIsGeneratingReport(false);
    }
  }, [configured, user, onCasePersisted]);

  const handleRetrySync = () => {
    if (!syncBanner) return;
    if (syncBanner.retryTarget === "report") {
      void handleGenerateReport();
      return;
    }
    if (syncBanner.retryTarget === "messages" && activeCaseIdRef.current) {
      void syncMessagesToBackend(activeCaseIdRef.current, messagesRef.current);
      return;
    }
    if (syncBanner.retryTarget === "case" && activeCaseIdRef.current) {
      void syncCasePatchToBackend(activeCaseIdRef.current, formDataRef.current);
    }
  };

  return (
    <div className="space-y-6">
      {/* Stitch Stage Bar */}
      <div className="pb-4 border-b border-[#DDD8CE] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-[#57554E]">
            Incident Discovery &amp; Intelligence
          </span>
        </div>

        <nav
          aria-label="Discovery stages"
          className="flex items-center gap-2 text-xs font-medium"
        >
          <button
            type="button"
            onClick={() => setViewMode("workspace")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border transition-colors cursor-pointer ${
              viewMode === "workspace"
                ? "bg-[#E6F3F0] border-[#005C55]/25 text-[#004741] font-semibold"
                : "bg-[#F4F1EA] border-[#DDD8CE] text-[#57554E] hover:text-[#23221F]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                viewMode === "workspace" ? "bg-[#005C55]" : "bg-[#74736A]"
              }`}
              aria-hidden="true"
            />
            <span>1. Discovery &amp; Intelligence</span>
          </button>
          <span className="text-[#74736A]" aria-hidden="true">
            →
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${
              viewMode === "report"
                ? "bg-[#E6F3F0] border-[#005C55]/25 text-[#004741] font-semibold"
                : "bg-white border-[#DDD8CE] text-[#74736A]"
            }`}
          >
            <span>2. Incident Report</span>
          </span>
        </nav>

        <div className="flex items-center gap-3">
          <span className="font-ui-mono text-[11px] text-[#74736A] hidden sm:inline">
            Private session
          </span>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-[#DDD8CE] text-xs font-medium text-[#23221F] hover:bg-[#F4F1EA] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#57554E]" />
            <span>New session</span>
          </button>
        </div>
      </div>

      {syncBanner && (
        <div
          role={syncBanner.kind === "error" ? "alert" : "status"}
          className={`rounded-lg border px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm ${
            syncBanner.kind === "error"
              ? "bg-[#FDF2F2] border-[#BA1A1A]/30 text-[#BA1A1A]"
              : syncBanner.kind === "saving"
              ? "bg-[#F4F1EA] border-[#DDD8CE] text-[#57554E]"
              : "bg-[#E6F3F0] border-[#005C55]/25 text-[#004741]"
          }`}
        >
          <div className="flex items-center gap-2">
            {syncBanner.kind === "saving" ? (
              <Loader2 className="h-4 w-4 animate-spin flex-shrink-0 text-[#005C55]" />
            ) : syncBanner.kind === "error" ? (
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-[#005C55]" />
            )}
            <span>{syncBanner.message}</span>
          </div>

          {syncBanner.kind === "error" && (
            <div className="flex items-center gap-2">
              {syncBanner.isUnauthorized && (
                <Link
                  href="/auth/login?next=/incident-analysis"
                  className="px-3 py-1 rounded-md bg-[#005C55] text-white text-xs font-semibold hover:bg-[#004741]"
                >
                  Sign In
                </Link>
              )}
              <button
                type="button"
                onClick={handleRetrySync}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-white border border-[#BA1A1A]/30 text-[#BA1A1A] text-xs font-semibold hover:bg-[#FDF2F2] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        <div
          className={
            viewMode === "workspace" ? "lg:col-span-5" : "lg:col-span-4 print:hidden"
          }
        >
          <DiscoveryConversation
            messages={messages}
            data={formData}
            activePromptPlaceholder={activePromptPlaceholder}
            activeQuestionId={activeQuestion?.id ?? null}
            onSendMessage={handleSendMessage}
            onSelectCategory={handleSelectCategory}
            onSelectOption={handleSelectOption}
            onSkipQuestion={handleSkipQuestion}
            onConfirmPendingFact={handleConfirmPendingFact}
            onDismissPendingFact={handleDismissPendingFact}
            onResolveCandidate={handleResolveCandidate}
            onConfirmAllCandidates={handleConfirmAllCandidates}
            onReset={handleReset}
          />
        </div>

        <div
          className={
            viewMode === "workspace"
              ? "lg:col-span-7"
              : "lg:col-span-8 print:col-span-12"
          }
        >
          {viewMode === "workspace" ? (
            <AdaptiveWorkspace
              data={formData}
              updateData={handleWorkspaceUpdate}
              onGenerateReport={() => void handleGenerateReport()}
              isGeneratingReport={isGeneratingReport}
              caseId={activeCaseId ?? undefined}
            />
          ) : (
            <IncidentReportView
              data={formData}
              updateData={handleWorkspaceUpdate}
              onBackToWorkspace={() => setViewMode("workspace")}
              caseId={activeCaseId ?? undefined}
              caseTitle={deriveCaseTitle(formData)}
              assessmentReview={assessmentReview}
              onReviewSaved={(nextReview) => {
                assessmentReviewRef.current = nextReview;
                setAssessmentReview(nextReview);
              }}
              complaintHref={
                activeCaseId
                  ? `/support-marketplace?caseId=${encodeURIComponent(
                      activeCaseId
                    )}&tab=complaint`
                  : undefined
              }
              protectionHref={
                activeCaseId
                  ? `/protection?caseId=${encodeURIComponent(activeCaseId)}`
                  : undefined
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}

type CaseDetailFetchState = {
  requestKey: string;
  status: "loading" | "ready" | "error" | "not_found";
  caseItem?: CyberXCase;
  error?: string;
  errorStatus?: number | null;
};

function IncidentAnalysisContent() {
  const searchParams = useSearchParams();
  const { user, loading: authLoading, configured } = useAuth();
  const cases = useSyncExternalStore(
    subscribeToCases,
    loadCases,
    getCasesServerSnapshot
  );
  const loaded = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  const urlCaseId = searchParams.get("caseId");
  const [createdFromNewId, setCreatedFromNewId] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Keep session stable when transitioning from unsaved intake -> newly generated report
  const isSameGeneratedSession = Boolean(urlCaseId && urlCaseId === createdFromNewId);

  const userId = user?.id ?? null;
  const requestKey =
    configured && !authLoading && userId && urlCaseId && !isSameGeneratedSession
      ? `${userId}::${urlCaseId}::${reloadNonce}`
      : "";

  const [detailState, setDetailState] = useState<CaseDetailFetchState | null>(null);

  useEffect(() => {
    if (!requestKey || !userId || !urlCaseId) return;
    let active = true;

    const loadDetail = async () => {
      setDetailState({ requestKey, status: "loading" });
      try {
        const detail = await caseService.getCaseDetail(urlCaseId);
        if (!active) return;
        upsertBackendCase(userId, detail);
        setDetailState({ requestKey, status: "ready", caseItem: detail });
      } catch (err) {
        if (!active) return;
        const errStatus = err instanceof ApiError ? err.status : null;
        if (errStatus === 404) {
          setDetailState({
            requestKey,
            status: "not_found",
            errorStatus: 404,
            error: "This case could not be found or is not accessible under your account.",
          });
          return;
        }
        setDetailState({
          requestKey,
          status: "error",
          errorStatus: errStatus,
          error:
            errStatus === 401
              ? "Your session expired. Sign in again to load this case."
              : err instanceof Error && err.message
              ? err.message
              : "Unable to load case details from the backend.",
        });
      }
    };

    void loadDetail();
    return () => {
      active = false;
    };
  }, [requestKey, userId, urlCaseId]);

  const currentDetail =
    requestKey && detailState?.requestKey === requestKey ? detailState : null;

  const loadedCase = useMemo(() => {
    if (!loaded || !urlCaseId || isSameGeneratedSession) return undefined;
    if (configured) {
      return currentDetail?.status === "ready" ? currentDetail.caseItem : undefined;
    }
    return cases.find((c) => c.id === urlCaseId);
  }, [loaded, urlCaseId, isSameGeneratedSession, configured, currentDetail, cases]);

  const sessionKey =
    loaded && loadedCase && !isSameGeneratedSession
      ? `case-${user?.id ?? "local"}-${loadedCase.id}`
      : `new-${user?.id ?? "local"}`;

  const handleCasePersisted = useCallback(
    (caseId: string) => {
      if (!urlCaseId) {
        setCreatedFromNewId(caseId);
      }
      if (typeof window !== "undefined") {
        window.history.replaceState(
          null,
          "",
          `/incident-analysis?caseId=${encodeURIComponent(caseId)}`
        );
      }
    },
    [urlCaseId]
  );

  const handleSessionReset = useCallback(() => {
    setCreatedFromNewId(null);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/incident-analysis");
    }
  }, []);

  if (configured && authLoading) {
    return (
      <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <div className="bg-white rounded-xl border border-[#DDD8CE] p-8 text-sm text-[#57554E] flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#005C55]" />
            <span>Verifying your session...</span>
          </div>
        </div>
      </main>
    );
  }

  if (configured && !user) {
    return (
      <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
          <div className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 space-y-4 max-w-xl">
            <h1 className="font-editorial text-2xl font-normal text-[#23221F]">
              Sign in required for Discovery &amp; Intelligence
            </h1>
            <p className="text-sm text-[#57554E] leading-relaxed">
              Please sign in to your Tracewise account to create cases, save messages, and persist incident assessments securely.
            </p>
            <Link
              href={`/auth/login?next=${encodeURIComponent(
                urlCaseId ? `/incident-analysis?caseId=${urlCaseId}` : "/incident-analysis"
              )}`}
              className="inline-flex items-center px-5 py-2.5 rounded-md bg-[#005C55] text-white text-sm font-semibold hover:bg-[#004741]"
            >
              Sign In
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (
    requestKey &&
    (!currentDetail || currentDetail.status === "loading")
  ) {
    return (
      <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <div className="bg-white rounded-xl border border-[#DDD8CE] p-8 text-sm text-[#57554E] flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#005C55]" />
            <span>Loading saved case details...</span>
          </div>
        </div>
      </main>
    );
  }

  if (currentDetail && (currentDetail.status === "error" || currentDetail.status === "not_found")) {
    return (
      <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
          <div className="bg-white rounded-xl border border-[#DDD8CE] shadow-sm p-8 space-y-4 max-w-xl">
            <h1 className="font-editorial text-2xl font-normal text-[#23221F]">
              {currentDetail.status === "not_found"
                ? "Case not available"
                : "Could not load case"}
            </h1>
            <p className="text-sm text-[#57554E]">{currentDetail.error}</p>
            <div className="flex flex-wrap items-center gap-3">
              {currentDetail.errorStatus === 401 ? (
                <Link
                  href={`/auth/login?next=${encodeURIComponent(
                    `/incident-analysis?caseId=${urlCaseId ?? ""}`
                  )}`}
                  className="px-4 py-2 rounded-md bg-[#005C55] text-white text-sm font-semibold hover:bg-[#004741]"
                >
                  Sign In
                </Link>
              ) : (
                currentDetail.status === "error" && (
                  <button
                    type="button"
                    onClick={() => setReloadNonce((n) => n + 1)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#005C55] text-white text-sm font-semibold hover:bg-[#004741] cursor-pointer"
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span>Retry</span>
                  </button>
                )
              )}
              <button
                type="button"
                onClick={handleSessionReset}
                className="px-4 py-2 rounded-md border border-[#DDD8CE] bg-white text-[#23221F] text-sm font-medium hover:bg-[#F4F1EA] cursor-pointer"
              >
                Start New Incident
              </button>
              <Link
                href="/cases"
                className="px-4 py-2 rounded-md border border-[#DDD8CE] bg-white text-[#23221F] text-sm font-medium hover:bg-[#F4F1EA]"
              >
                My Cases
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <DiscoverySession
          key={sessionKey}
          initialCase={isSameGeneratedSession ? undefined : loadedCase}
          onCasePersisted={handleCasePersisted}
          onSessionReset={handleSessionReset}
        />
      </div>
    </main>
  );
}

export default function IncidentAnalysisPage() {
  return (
    <Suspense
      fallback={
        <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
          <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
            <div className="bg-white rounded-xl border border-[#DDD8CE] p-8 text-sm text-[#57554E]">
              Loading Discovery &amp; Intelligence...
            </div>
          </div>
        </main>
      }
    >
      <IncidentAnalysisContent />
    </Suspense>
  );
}
