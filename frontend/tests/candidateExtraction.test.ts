import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  analyzeCategoryFromText,
  applyCandidateDecision,
  extractCandidateFactsFromText,
  extractStructuredDetails,
  extractUnconfirmedDetails,
  getNextUnansweredQuestion,
} from "@/lib/discoveryEngine";
import {
  backendMessageToDiscoveryMessage,
  discoveryMessageToBackendInput,
} from "@/services/caseService";
import {
  INITIAL_INTAKE_FORM,
  type DiscoveryMessage,
  type IntakeFormData,
} from "@/types/intake";

describe("Phase 4 Step 2B — Deterministic Candidate Fact Extraction", () => {
  it("extracts multi-slot candidates from all six benchmark examples without mutating IntakeFormData", () => {
    // Example 1: Identity misuse — fake Instagram photo
    const ex1 = "Someone created a fake Instagram account using my photo.";
    const base1: IntakeFormData = { ...INITIAL_INTAKE_FORM, description: ex1 };
    const cands1 = extractCandidateFactsFromText(ex1, {
      category: analyzeCategoryFromText(ex1).category || "",
      existingData: base1,
    });
    assert.equal(base1.misusedInfoType, undefined);
    assert.equal(base1.misuseLocation, undefined);
    assert.equal(
      cands1.some((c) => c.targetField === "misuseLocation" && c.value === "social_media"),
      true
    );
    assert.equal(
      cands1.some((c) => c.targetField === "misusedInfoType" && c.value === "photo_profile"),
      true
    );

    // Example 2: Financial fraud — UPI, debit, amount, date, time (5 slots from 1 message)
    const ex2 =
      "Unauthorized UPI transfer of ₹15,000 from GPay yesterday around 4 PM.";
    const cands2 = extractCandidateFactsFromText(ex2, {
      category: "financial_fraud",
    });
    assert.equal(
      cands2.some((c) => c.targetField === "paymentMethod" && c.value === "p2p_app"),
      true
    );
    assert.equal(
      cands2.some((c) => c.targetField === "transactionOccurred" && c.value === "yes"),
      true
    );
    assert.equal(
      cands2.some((c) => c.targetField === "approximateAmount" && c.value === "₹15,000"),
      true
    );
    assert.equal(
      cands2.some(
        (c) =>
          c.targetField === "approximateIncidentDate" &&
          c.value.toLowerCase() === "yesterday"
      ),
      true
    );
    assert.equal(
      cands2.some(
        (c) =>
          c.targetField === "approximateIncidentTime" &&
          /4\s*pm/i.test(c.value)
      ),
      true
    );
    assert.equal(
      cands2.every((c) => c.status === "pending" && c.epistemic === "confirmed"),
      true
    );

    // Example 3: Mixed compound uncertainty + confirmed UPI clause
    const ex3 = "I don't remember the exact amount, but it was through UPI.";
    const cands3 = extractCandidateFactsFromText(ex3, {
      category: "financial_fraud",
    });
    const amtCand = cands3.find((c) => c.targetField === "approximateAmount");
    const payCand = cands3.find((c) => c.targetField === "paymentMethod");
    assert.equal(amtCand?.epistemic, "uncertain");
    assert.equal(amtCand?.value, "unsure");
    assert.equal(payCand?.epistemic, "confirmed");
    assert.equal(payCand?.value, "p2p_app");

    // Example 4: Gmail recovery phone changed + lockout
    const ex4 =
      "My Gmail recovery phone was changed and I cannot access my account.";
    const cands4 = extractCandidateFactsFromText(ex4, {
      category: "account_compromise",
    });
    assert.equal(
      cands4.some((c) => c.targetField === "affectedService" && c.value === "Gmail"),
      true
    );
    assert.equal(
      cands4.some(
        (c) => c.targetField === "canAccessAccount" && c.value === "completely_locked"
      ),
      true
    );
    assert.equal(
      cands4.some(
        (c) =>
          c.targetField === "unusualActivityObserved" && c.value === "password_changed"
      ),
      true
    );

    // Example 5: Multiple unusual account indicators in one narrative
    const ex5 =
      "My Instagram was hacked, password changed, and spam messages were sent to friends.";
    const cands5 = extractCandidateFactsFromText(ex5, {
      category: "account_compromise",
    });
    assert.equal(
      cands5.some((c) => c.targetField === "affectedService" && c.value === "Instagram"),
      true
    );
    assert.equal(
      cands5.some(
        (c) =>
          c.targetField === "unusualActivityObserved" && c.value === "password_changed"
      ),
      true
    );
    assert.equal(
      cands5.some(
        (c) => c.targetField === "observedIndicators" && c.value === "messages_sent"
      ),
      true
    );

    // Example 6: Suspected + uncertain ("I suspect..., but I'm not certain.") never becomes confirmed
    const ex6 = "I suspect someone accessed my account, but I'm not certain.";
    const cands6 = extractCandidateFactsFromText(ex6, {
      category: "account_compromise",
    });
    assert.equal(cands6.length >= 1, true);
    assert.equal(
      cands6.every((c) => c.epistemic !== "confirmed"),
      true,
      "Suspected/uncertain narrative must NEVER yield confirmed-epistemic candidates"
    );
  });

  it("extracts suspected external identifiers while excluding passwords/OTPs/PINs", () => {
    const withSuspectIds =
      "Fake account @fake_rahul99 sent http://phish-kyc.example and asked UPI to scammer@okicici.";
    const cands = extractCandidateFactsFromText(withSuspectIds, {
      category: "online_harassment",
    });
    const idCand = cands.find((c) => c.targetField === "suspectIdentifiers");
    assert.ok(idCand);
    assert.match(idCand.value, /@fake_rahul99/);
    assert.match(idCand.value, /http:\/\/phish-kyc\.example/);
    assert.match(idCand.value, /scammer@okicici/);

    const withSecretPattern =
      "My password: MySecretPass123 was mentioned alongside pin=4321 and @handle_demo.";
    const secretCands = extractCandidateFactsFromText(withSecretPattern, {
      category: "account_compromise",
    });
    const secretId = secretCands.find((c) => c.targetField === "suspectIdentifiers");
    assert.equal(secretId, undefined);
  });

  it("supports confirm, mark unknown, reject, multi-indicators, and prevents duplicate questions", () => {
    let data: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "financial_fraud",
      description:
        "Unauthorized UPI transfer of ₹15,000 from GPay yesterday around 4 PM.",
    };
    const candidates = extractCandidateFactsFromText(data.description, {
      category: data.category,
      existingData: data,
    });

    for (const cand of candidates) {
      const res = applyCandidateDecision(data, cand, "confirm");
      data = res.nextData;
      assert.equal(res.nextCandidate.status, "confirmed");
    }

    // Because all financial_fraud questions were confirmed via candidates, no duplicate follow-ups remain!
    assert.equal(getNextUnansweredQuestion(data, new Set()), null);

    // Reject & Mark Unknown behavior on mixed uncertainty sentence
    let mixedData: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "financial_fraud",
      description: "I don't remember the exact amount, but it was through UPI.",
    };
    const mixedCands = extractCandidateFactsFromText(mixedData.description, {
      category: "financial_fraud",
      existingData: mixedData,
    });
    const amt = mixedCands.find((c) => c.targetField === "approximateAmount")!;
    const pay = mixedCands.find((c) => c.targetField === "paymentMethod")!;

    // Reject payment method -> stays unset
    const rejRes = applyCandidateDecision(mixedData, pay, "reject");
    mixedData = rejRes.nextData;
    assert.equal(mixedData.paymentMethod, undefined);
    assert.equal(rejRes.nextCandidate.status, "rejected");

    // Mark amount unknown -> stores canonical "unsure" in field, excluded from confirmed facts
    const unkRes = applyCandidateDecision(mixedData, amt, "unknown");
    mixedData = unkRes.nextData;
    assert.equal(mixedData.approximateAmount, "unsure");
    assert.equal(unkRes.nextCandidate.status, "unknown");
    assert.equal(
      extractStructuredDetails(mixedData).some(
        (r) => r.field === "approximateAmount"
      ),
      false
    );
    assert.equal(
      extractUnconfirmedDetails(mixedData).some(
        (r) => r.field === "approximateAmount"
      ),
      true
    );

    // Multiple indicators confirmed into observedIndicators + scalar field
    let compData: IntakeFormData = {
      ...INITIAL_INTAKE_FORM,
      category: "account_compromise",
      description:
        "My Instagram was hacked, password changed, and spam messages were sent to friends.",
    };
    const compCands = extractCandidateFactsFromText(compData.description, {
      category: "account_compromise",
      existingData: compData,
    });
    for (const c of compCands) {
      compData = applyCandidateDecision(compData, c, "confirm").nextData;
    }
    assert.equal(compData.affectedService, "Instagram");
    assert.equal(compData.unusualActivityObserved, "password_changed");
    assert.deepEqual(compData.observedIndicators, [
      "password_changed",
      "messages_sent",
    ]);

    // Already-confirmed fields are not re-extracted redundantly
    const secondPass = extractCandidateFactsFromText(
      "My Instagram password changed again",
      { category: "account_compromise", existingData: compData }
    );
    assert.equal(
      secondPass.some(
        (c) =>
          c.targetField === "affectedService" ||
          c.targetField === "unusualActivityObserved"
      ),
      false
    );
  });

  it("serializes and restores pendingCandidates cleanly through backend ui_metadata", () => {
    const cands = extractCandidateFactsFromText(
      "Unauthorized UPI transfer of ₹15,000 from GPay yesterday around 4 PM.",
      { category: "financial_fraud" }
    );
    const msg: DiscoveryMessage = {
      id: "msg-cand-test",
      role: "assistant",
      content: "Review candidates",
      timestamp: "Now",
      pendingCandidates: cands,
    };
    const backendInput = discoveryMessageToBackendInput(msg, 1);
    const restored = backendMessageToDiscoveryMessage({
      id: "db-1",
      case_id: "case-1",
      user_id: "user-1",
      client_msg_id: msg.id,
      sequence_no: 1,
      role: "assistant",
      content: msg.content,
      question_id: null,
      ui_metadata: backendInput.ui_metadata ?? {},
      created_at: "2026-12-10T09:00:00Z",
    });

    assert.equal(restored.pendingCandidates?.length, cands.length);
    assert.equal(restored.pendingCandidates?.[0].targetField, cands[0].targetField);
  });
});
