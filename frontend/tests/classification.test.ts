import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  analyzeCategoryFromText,
  detectCategoryFromText,
} from "@/lib/discoveryEngine";

describe("Phase 4 Step 2A — Intent-aware incident classification", () => {
  it("correctly classifies the three core audit scenarios and all required phrasing", () => {
    // 1. Identity misuse — social photo / likeness impersonation
    const identityInputs = [
      "Someone created a fake Instagram account using my photo.",
      "Someone is impersonating me using my name and pictures.",
      "Someone created a fake profile pretending to be me.",
    ];
    for (const text of identityInputs) {
      const res = analyzeCategoryFromText(text);
      assert.equal(res.category, "identity_misuse", `Expected identity_misuse for "${text}"`);
      assert.equal(res.isAmbiguous, false);
      assert.equal(res.isInferred, true);
    }

    // 2. Financial fraud — bank impersonation + ₹ currency + UPI transfers
    const financialInputs = [
      "Someone impersonated my bank and took ₹10,000 via UPI.",
      "Unauthorized UPI transfer from GPay.",
      "Money was debited without my permission.",
      "₹15,000 was debited from my savings account without consent.",
    ];
    for (const text of financialInputs) {
      const res = analyzeCategoryFromText(text);
      assert.equal(res.category, "financial_fraud", `Expected financial_fraud for "${text}"`);
      assert.equal(res.isAmbiguous, false);
      assert.equal(res.isInferred, true);
    }

    // 3. Account compromise — recovery tampering, password reset, unauthorized access
    const accountInputs = [
      "Someone changed my Gmail recovery phone number and locked me out.",
      "My password was changed without my knowledge.",
      "Someone accessed my account without permission.",
    ];
    for (const text of accountInputs) {
      const res = analyzeCategoryFromText(text);
      assert.equal(res.category, "account_compromise", `Expected account_compromise for "${text}"`);
      assert.equal(res.isAmbiguous, false);
      assert.equal(res.isInferred, true);
    }
  });

  it("handles 15+ additional incident variations cleanly across all six categories", () => {
    const variations: { text: string; expected: string }[] = [
      // Financial fraud variations
      {
        text: "Received a call from someone claiming to be my bank's customer support and ₹10,000 got debited.",
        expected: "financial_fraud",
      },
      {
        text: "Fake customer care person posed as UPI support and transferred ₹ 15,000 from Paytm.",
        expected: "financial_fraud",
      },
      {
        text: "Rs. 8,500 withdrawn via unauthorized credit card transaction.",
        expected: "financial_fraud",
      },
      {
        text: "Scammed in an online refund scam over PhonePe.",
        expected: "financial_fraud",
      },
      // Phishing variations
      {
        text: "I clicked a suspicious KYC link in an SMS and entered my OTP.",
        expected: "phishing",
      },
      {
        text: "Got a phishing email asking to verify login credentials.",
        expected: "phishing",
      },
      {
        text: "Opened a fake website link sent on WhatsApp before noticing.",
        expected: "phishing",
      },
      // Account compromise variations
      {
        text: "Someone logged into my Instagram without my permission from another city.",
        expected: "account_compromise",
      },
      {
        text: "2FA was added to my email account by someone else and I cannot sign in.",
        expected: "account_compromise",
      },
      {
        text: "Unknown login alert and scam messages sent from my account.",
        expected: "account_compromise",
      },
      {
        text: "I suspect someone accessed my Gmail.",
        expected: "account_compromise",
      },
      // Identity misuse variations (KYC/SIM + social)
      {
        text: "Unauthorized loan taken in my name showing on CIBIL credit bureau report.",
        expected: "identity_misuse",
      },
      {
        text: "A SIM card was issued in my name using Aadhaar misuse.",
        expected: "identity_misuse",
      },
      {
        text: "Someone made a cloned Facebook profile using my photos and name.",
        expected: "identity_misuse",
      },
      // Online harassment & extortion variations
      {
        text: "Someone is blackmailing me for money with morphed photos.",
        expected: "online_harassment",
      },
      {
        text: "Receiving threatening and abusive messages daily on Telegram.",
        expected: "online_harassment",
      },
      {
        text: "Someone is stalking and doxxing my phone number online.",
        expected: "online_harassment",
      },
      // Other / malware variations
      {
        text: "Ransomware encrypted files on my laptop.",
        expected: "other",
      },
      {
        text: "I installed AnyDesk remote access app after getting malware alert.",
        expected: "other",
      },
    ];

    assert.equal(variations.length >= 15, true);
    for (const { text, expected } of variations) {
      assert.equal(
        detectCategoryFromText(text),
        expected,
        `Variation mismatch for: "${text}"`
      );
    }
  });

  it("surfaces multiple candidates for genuinely overlapping incidents without forcing a single guess", () => {
    const overlaps: { text: string; expectedCandidates: string[] }[] = [
      {
        text: "Someone created a fake Instagram account using my photo and is blackmailing me.",
        expectedCandidates: ["online_harassment", "identity_misuse"],
      },
      {
        text: "Someone hacked my Instagram account and is blackmailing my contacts.",
        expectedCandidates: ["online_harassment", "account_compromise"],
      },
      {
        text: "I clicked a phishing link, entered my OTP, and ₹20,000 was debited via UPI.",
        expectedCandidates: ["phishing", "financial_fraud"],
      },
      {
        text: "Someone accessed my bank account without permission and transferred ₹12,000.",
        expectedCandidates: ["financial_fraud", "account_compromise"],
      },
      {
        text: "Someone made me install AnyDesk remote access and took ₹25,000 via UPI.",
        expectedCandidates: ["financial_fraud", "other"],
      },
    ];

    for (const { text, expectedCandidates } of overlaps) {
      const res = analyzeCategoryFromText(text);
      assert.equal(res.category, null, `Should stay ambiguous for "${text}"`);
      assert.equal(res.isAmbiguous, true);
      assert.equal(res.isInferred, false);
      for (const expectedCat of expectedCandidates) {
        assert.equal(
          res.candidates.includes(expectedCat as never),
          true,
          `Expected candidate ${expectedCat} in [${res.candidates.join(", ")}] for "${text}"`
        );
      }
    }
  });

  it("refuses to classify from single generic keywords or insufficient details", () => {
    const weakOrGeneric = [
      "",
      "   ",
      "money",
      "bank",
      "scam",
      "fraud",
      "Instagram",
      "password",
      "help",
      "Something happened online",
      "₹5000",
      "UPI",
    ];

    for (const text of weakOrGeneric) {
      const res = analyzeCategoryFromText(text);
      assert.equal(
        res.category,
        null,
        `Should NOT auto-classify weak/generic input "${text}"`
      );
      assert.equal(res.isInferred, false);
    }
  });

  it("preserves explicit user-selected category and distinguishes inferred vs explicit origin", () => {
    const explicit = analyzeCategoryFromText(
      "Someone impersonated my bank and took ₹10,000 via UPI.",
      "phishing"
    );
    assert.equal(explicit.category, "phishing");
    assert.deepEqual(explicit.candidates, ["phishing"]);
    assert.equal(explicit.isAmbiguous, false);
    assert.equal(explicit.isInferred, false);

    const inferred = analyzeCategoryFromText(
      "Someone impersonated my bank and took ₹10,000 via UPI."
    );
    assert.equal(inferred.category, "financial_fraud");
    assert.equal(inferred.isInferred, true);
  });
});
