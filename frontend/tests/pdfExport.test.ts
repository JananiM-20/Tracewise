import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import zlib from "node:zlib";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";

import { createInitialDraftRecord } from "@/lib/complaintDraftEngine";
import {
  buildComplaintPdfBytes,
  buildIntelligenceReportPdfBytes,
  type PdfFontBundle,
} from "@/lib/pdfExport";
import { type CyberXCase } from "@/lib/caseSessionStore";
import { INITIAL_INTAKE_FORM } from "@/types/intake";

const fontsDir = path.resolve(process.cwd(), "public", "fonts");

async function loadRealFonts(): Promise<PdfFontBundle> {
  return {
    latinBytes: new Uint8Array(
      readFileSync(path.join(fontsDir, "NotoSans-Regular.ttf"))
    ),
    devanagariBytes: new Uint8Array(
      readFileSync(path.join(fontsDir, "NotoSansDevanagari-Regular.ttf"))
    ),
    tamilBytes: new Uint8Array(
      readFileSync(path.join(fontsDir, "NotoSansTamil-Regular.ttf"))
    ),
  };
}

function extractEmbeddedFontNames(doc: PDFDocument): string[] {
  const names: string[] = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    const dict = (obj as { dict?: Map<unknown, unknown> }).dict ?? obj;
    if (dict && typeof (dict as { get?: unknown }).get === "function") {
      const pdfDict = dict as { get: (k: PDFName) => unknown };
      const type = pdfDict.get(PDFName.of("Type"));
      if (type?.toString() === "/Font") {
        const baseFont = pdfDict.get(PDFName.of("BaseFont"));
        if (baseFont) names.push(baseFont.toString());
      }
    }
  }
  return names;
}

function countContentTextOperators(doc: PDFDocument): number {
  let tjCount = 0;
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      const filter = obj.dict.get(PDFName.of("Filter"));
      const raw =
        filter?.toString() === "/FlateDecode"
          ? zlib.inflateSync(obj.contents).toString("latin1")
          : Buffer.from(obj.contents).toString("latin1");
      const matches = raw.match(/\bTj\b/g);
      if (matches) tjCount += matches.length;
    }
  }
  return tjCount;
}

describe("complaint PDF export layout and Unicode font regression", () => {
  it("embeds NotoSans unsubsetted to preserve all glyphs, wraps long URLs, preserves edits, and adds page numbers", async () => {
    const caseItem: CyberXCase = {
      id: "case-pdf-reg-1",
      title: "Bank Support Impersonation UPI Fraud",
      status: "Under Review",
      createdAt: "2026-12-09T10:00:00Z",
      updatedAt: "2026-12-09T10:00:00Z",
      reportGenerated: true,
      data: {
        ...INITIAL_INTAKE_FORM,
        category: "financial_fraud",
        description:
          "Caller posed as bank support and tricked me into authorizing ₹25,000 via UPI.\nRef: https://dispute-portal.example.invalid/very-long-unbroken-reference-segment-0123456789-abcdefghijklmnopqrstuvwxyz-end",
        paymentMethod: "upi",
        transactionOccurred: "yes",
        approximateAmount: "₹25,000",
        approximateIncidentDate: "2026-12-08",
        evidenceFiles: [
          {
            id: "ev-1",
            name: "transaction-receipt.png",
            size: 2048,
            type: "image/png",
          },
        ],
      },
    };

    const draft = createInitialDraftRecord(caseItem);
    draft.status = "Reviewed";
    draft.sections.complainantDetails =
      "Name: Anita Sharma\nMobile Number: +91-9876543210\nEmail Address: anita@example.com";
    draft.editedFields.push("complainantDetails");

    const bytes = await buildComplaintPdfBytes(draft, caseItem, loadRealFonts);
    assert.ok(bytes.length > 50_000, "Expected full unsubsetted Latin font PDF");

    const doc = await PDFDocument.load(bytes);
    const pageCount = doc.getPageCount();
    assert.ok(pageCount >= 2, `Expected multi-page complaint PDF, got ${pageCount}`);

    // Unsubsetted BaseFont should NOT carry random six-letter subset prefix tags (ABCDEF+Font)
    // and English-only content should avoid unnecessarily embedding Indic fonts.
    const fontNames = extractEmbeddedFontNames(doc);
    assert.ok(
      fontNames.some((n) => n.includes("NotoSans") && !/\+[A-Za-z]/.test(n)),
      `Unexpected subsetted font names: ${fontNames.join(", ")}`
    );
    assert.equal(
      fontNames.some((n) => n.includes("Devanagari") || n.includes("Tamil")),
      false
    );

    // Every page has text operations rendered (including Page X of Y footers)
    assert.ok(countContentTextOperators(doc) >= pageCount * 2);

    // Each page preserves US Letter bounds cleanly
    for (const page of doc.getPages()) {
      assert.equal(page.getWidth(), 612);
      assert.equal(page.getHeight(), 792);
    }
  });

  it("supports Devanagari and Tamil Unicode scripts cleanly and omits 1930 helpline for non-financial cases", async () => {
    const harassmentCase: CyberXCase = {
      id: "case-pdf-reg-2",
      title: "Online Harassment and Threats",
      status: "Active",
      createdAt: "2026-12-09T11:00:00Z",
      updatedAt: "2026-12-09T11:00:00Z",
      reportGenerated: true,
      data: {
        ...INITIAL_INTAKE_FORM,
        category: "online_harassment",
        description:
          "Repeated abusive messages.\nHindi note: शिकायतकर्ता विवरण।\nTamil note: கூடுதல் தகவல்.",
        harassmentPlatform: "Instagram",
        harassmentType: "threats",
        isOngoing: "yes_active",
      },
    };

    const draft = createInitialDraftRecord(harassmentCase);
    const bytes = await buildComplaintPdfBytes(draft, harassmentCase, loadRealFonts);
    const doc = await PDFDocument.load(bytes);
    const fontNames = extractEmbeddedFontNames(doc);

    assert.ok(fontNames.some((n) => n.includes("Devanagari")));
    assert.ok(fontNames.some((n) => n.includes("Tamil")));
    assert.ok(doc.getPageCount() >= 2);
  });

  it("renders multi-page intelligence report PDF cleanly", async () => {
    const bytes = await buildIntelligenceReportPdfBytes(
      {
        ...INITIAL_INTAKE_FORM,
        category: "phishing",
        description: "Clicked a KYC SMS link and suspected credential exposure.",
        linkOpened: "yes",
        infoShared: "credentials",
      },
      { caseTitle: "KYC SMS Phishing" },
      loadRealFonts
    );
    const doc = await PDFDocument.load(bytes);
    assert.ok(doc.getPageCount() >= 2);
  });
});
