import "regenerator-runtime/runtime";
import { PDFDocument, PDFFont, PDFPage, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {
  AssessmentReviewData,
  ComplaintDraftRecord,
  CyberXCase,
} from "@/lib/caseSessionStore";
import {
  countUnresolvedPlaceholders,
  getComplaintSectionsMeta,
  isFinancialComplaint,
} from "@/lib/complaintDraftEngine";
import {
  formatIntelligenceAssessmentText,
  IntelligenceReviewState,
} from "@/lib/incidentIntelligenceEngine";
import { AttachedEvidenceFile, IntakeFormData } from "@/types/intake";

export type ScriptKind = "latin" | "devanagari" | "tamil" | "other";

export interface ScriptRun {
  script: ScriptKind;
  text: string;
}

export interface PdfFontBundle {
  latinBytes: Uint8Array;
  devanagariBytes: Uint8Array;
  tamilBytes: Uint8Array;
}

let cachedFontBundlePromise: Promise<PdfFontBundle> | null = null;

async function fetchLocalFontBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load font ${url} (${res.status})`);
  }
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

async function defaultBrowserFontLoader(): Promise<PdfFontBundle> {
  if (!cachedFontBundlePromise) {
    cachedFontBundlePromise = Promise.all([
      fetchLocalFontBytes("/fonts/NotoSans-Regular.ttf"),
      fetchLocalFontBytes("/fonts/NotoSansDevanagari-Regular.ttf"),
      fetchLocalFontBytes("/fonts/NotoSansTamil-Regular.ttf"),
    ]).then(([latinBytes, devanagariBytes, tamilBytes]) => ({
      latinBytes,
      devanagariBytes,
      tamilBytes,
    }));
  }
  return cachedFontBundlePromise;
}

function classifyCodePoint(cp: number): ScriptKind {
  if (
    (cp >= 0x0900 && cp <= 0x097f) ||
    (cp >= 0xa8e0 && cp <= 0xa8ff) ||
    (cp >= 0x1cd0 && cp <= 0x1cff)
  ) {
    return "devanagari";
  }
  if ((cp >= 0x0b80 && cp <= 0x0bff) || (cp >= 0x11fc0 && cp <= 0x11fff)) {
    return "tamil";
  }
  // Basic Latin, Latin-1 Supplement, Latin Extended, General Punctuation, Currency (includes ₹ U+20B9)
  if (
    cp <= 0x024f ||
    (cp >= 0x2000 && cp <= 0x20cf) ||
    (cp >= 0x2100 && cp <= 0x214f)
  ) {
    return "latin";
  }
  return "other";
}

function normalizePdfText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .replace(/\u00a0/g, " ");
}

export function splitByScriptRuns(text: string): ScriptRun[] {
  if (!text) return [];
  const runs: ScriptRun[] = [];
  let currentScript: ScriptKind | null = null;
  let buffer = "";

  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 32;
    const script = classifyCodePoint(cp);

    if (currentScript === null || script === currentScript) {
      currentScript = script;
      buffer += ch;
    } else {
      runs.push({ script: currentScript, text: buffer });
      currentScript = script;
      buffer = ch;
    }
  }

  if (buffer && currentScript) {
    runs.push({ script: currentScript, text: buffer });
  }
  return runs;
}

interface EmbeddedFonts {
  latin: PDFFont;
  devanagari: PDFFont | null;
  tamil: PDFFont | null;
}

function measureRunWidth(
  run: ScriptRun,
  size: number,
  fonts: EmbeddedFonts
): number {
  if (run.script === "devanagari" && fonts.devanagari) {
    try {
      return fonts.devanagari.widthOfTextAtSize(run.text, size);
    } catch {
      return run.text.length * size * 0.55;
    }
  }
  if (run.script === "tamil" && fonts.tamil) {
    try {
      return fonts.tamil.widthOfTextAtSize(run.text, size);
    } catch {
      return run.text.length * size * 0.55;
    }
  }
  if (run.script === "latin") {
    try {
      return fonts.latin.widthOfTextAtSize(run.text, size);
    } catch {
      return run.text.length * size * 0.55;
    }
  }
  return run.text.length * size * 0.6;
}

function measureTextWidth(
  text: string,
  size: number,
  fonts: EmbeddedFonts
): number {
  let total = 0;
  for (const run of splitByScriptRuns(text)) {
    total += measureRunWidth(run, size, fonts);
  }
  return total;
}

function wrapUnicodeText(
  text: string,
  size: number,
  maxWidth: number,
  fonts: EmbeddedFonts
): string[] {
  const normalized = normalizePdfText(text);
  const paragraphs = normalized.split("\n");
  const result: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trimEnd();
    if (!trimmed) {
      result.push("");
      continue;
    }

    const words = trimmed.split(/(\s+)/);
    let currentLine = "";

    for (const token of words) {
      if (!token) continue;
      const candidate = currentLine + token;
      if (
        currentLine.trim().length > 0 &&
        measureTextWidth(candidate.trimEnd(), size, fonts) > maxWidth
      ) {
        result.push(currentLine.trimEnd());
        currentLine = token.trimStart();
      } else {
        currentLine = candidate;
      }

      while (
        currentLine.length > 0 &&
        measureTextWidth(currentLine, size, fonts) > maxWidth
      ) {
        const chars = Array.from(currentLine);
        if (chars.length <= 1) break;
        let fitCount = chars.length - 1;
        while (
          fitCount > 1 &&
          measureTextWidth(chars.slice(0, fitCount).join(""), size, fonts) >
            maxWidth
        ) {
          fitCount--;
        }
        result.push(chars.slice(0, fitCount).join("").trimEnd());
        currentLine = chars.slice(fitCount).join("").trimStart();
      }
    }

    if (currentLine.trim().length > 0) {
      result.push(currentLine.trimEnd());
    }
  }

  return result;
}

async function drawCanvasFallbackRun(
  doc: PDFDocument,
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  size: number
): Promise<number> {
  if (typeof document === "undefined") {
    return text.length * size * 0.55;
  }
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return text.length * size * 0.55;

  const scale = 2;
  ctx.font = `${size * scale}px sans-serif`;
  const metrics = ctx.measureText(text);
  const widthPx = Math.max(4, Math.ceil(metrics.width) + 4);
  const heightPx = Math.ceil(size * scale * 1.45);
  canvas.width = widthPx;
  canvas.height = heightPx;

  ctx.font = `${size * scale}px sans-serif`;
  ctx.fillStyle = "#0F172A";
  ctx.textBaseline = "top";
  ctx.fillText(text, 0, Math.round(size * scale * 0.15));

  const dataUrl = canvas.toDataURL("image/png");
  const base64 = dataUrl.split(",")[1];
  const pngBytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const pngImage = await doc.embedPng(pngBytes);
  const ptWidth = widthPx / scale;
  const ptHeight = heightPx / scale;
  page.drawImage(pngImage, {
    x,
    y: y - size * 0.25,
    width: ptWidth,
    height: ptHeight,
  });
  return ptWidth;
}

async function drawUnicodeLine(
  doc: PDFDocument,
  page: PDFPage,
  text: string,
  xStart: number,
  y: number,
  size: number,
  color: ReturnType<typeof rgb>,
  fonts: EmbeddedFonts
): Promise<void> {
  let x = xStart;
  for (const run of splitByScriptRuns(text)) {
    if (run.script === "devanagari" && fonts.devanagari) {
      try {
        page.drawText(run.text, { x, y, size, font: fonts.devanagari, color });
        x += fonts.devanagari.widthOfTextAtSize(run.text, size);
      } catch {
        x += await drawCanvasFallbackRun(doc, page, run.text, x, y, size);
      }
    } else if (run.script === "tamil" && fonts.tamil) {
      try {
        page.drawText(run.text, { x, y, size, font: fonts.tamil, color });
        x += fonts.tamil.widthOfTextAtSize(run.text, size);
      } catch {
        x += await drawCanvasFallbackRun(doc, page, run.text, x, y, size);
      }
    } else if (run.script === "latin") {
      try {
        page.drawText(run.text, { x, y, size, font: fonts.latin, color });
        x += fonts.latin.widthOfTextAtSize(run.text, size);
      } catch {
        x += await drawCanvasFallbackRun(doc, page, run.text, x, y, size);
      }
    } else {
      x += await drawCanvasFallbackRun(doc, page, run.text, x, y, size);
    }
  }
}

interface PdfRenderLine {
  text: string;
  size: number;
  spaceAfter: number;
  color: ReturnType<typeof rgb>;
  keepWithNext?: boolean;
  dividerAfter?: boolean;
  indent?: number;
}

function getLineHeight(item: PdfRenderLine): number {
  if (!item.text) {
    return item.spaceAfter;
  }
  return item.size * 1.38 + item.spaceAfter;
}

async function renderUnicodePdfFromBlocks(
  buildLines: (maxWidth: number, fonts: EmbeddedFonts) => PdfRenderLine[],
  fontLoader: () => Promise<PdfFontBundle>,
  options?: {
    detectScriptsFrom?: string[];
    footerLeftLabel?: string;
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  const fontBundle = await fontLoader();
  const sampleText = (options?.detectScriptsFrom ?? []).join("\n");
  const scriptPresence = new Set<ScriptKind>();
  if (sampleText) {
    for (const run of splitByScriptRuns(sampleText)) {
      scriptPresence.add(run.script);
    }
  } else {
    scriptPresence.add("devanagari");
    scriptPresence.add("tamil");
  }

  // Variable Noto Sans TTF fonts must be embedded with subset: false;
  // fontkit's TTF subsetter drops glyph outlines on variable gvar/glyf tables.
  const fonts: EmbeddedFonts = {
    latin: await doc.embedFont(fontBundle.latinBytes, { subset: false }),
    devanagari: scriptPresence.has("devanagari")
      ? await doc.embedFont(fontBundle.devanagariBytes, { subset: false })
      : null,
    tamil: scriptPresence.has("tamil")
      ? await doc.embedFont(fontBundle.tamilBytes, { subset: false })
      : null,
  };

  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = 54;
  const maxWidth = pageWidth - marginX * 2;
  const startY = 740;
  const bottomY = 66;

  const renderLines = buildLines(maxWidth, fonts);

  const pages: PDFPage[] = [];
  let page = doc.addPage([pageWidth, pageHeight]);
  pages.push(page);
  let y = startY;

  const dividerColor = rgb(203 / 255, 213 / 255, 225 / 255);
  const footerTextColor = rgb(100 / 255, 116 / 255, 139 / 255);

  for (let i = 0; i < renderLines.length; i++) {
    const item = renderLines[i];
    const lineHeight = getLineHeight(item);

    // Avoid blank spacer blocks sitting at the very top of a page.
    if (!item.text && y === startY) {
      continue;
    }

    let neededHeight = lineHeight;
    if (item.keepWithNext) {
      let idx = i;
      while (renderLines[idx]?.keepWithNext && idx + 1 < renderLines.length) {
        idx += 1;
        neededHeight += getLineHeight(renderLines[idx]);
      }
    }

    if (y - neededHeight < bottomY && y < startY) {
      page = doc.addPage([pageWidth, pageHeight]);
      pages.push(page);
      y = startY;
      if (!item.text) {
        continue;
      }
    }

    const drawX = marginX + (item.indent ?? 0);
    if (item.text) {
      await drawUnicodeLine(
        doc,
        page,
        item.text,
        drawX,
        y,
        item.size,
        item.color,
        fonts
      );
    }

    if (item.dividerAfter) {
      const ruleY = y - item.size * 0.48;
      page.drawLine({
        start: { x: marginX, y: ruleY },
        end: { x: pageWidth - marginX, y: ruleY },
        thickness: 0.75,
        color: dividerColor,
      });
    }

    y -= lineHeight;
  }

  const totalPages = pages.length;
  const footerLeft =
    options?.footerLeftLabel ??
    "CyberX — Prepared Formal Complaint Draft (For Independent Submission)";

  for (let idx = 0; idx < totalPages; idx++) {
    const targetPage = pages[idx];
    targetPage.drawLine({
      start: { x: marginX, y: 48 },
      end: { x: pageWidth - marginX, y: 48 },
      thickness: 0.6,
      color: dividerColor,
    });
    await drawUnicodeLine(
      doc,
      targetPage,
      footerLeft,
      marginX,
      35,
      8,
      footerTextColor,
      fonts
    );
    const pageNumberText = `Page ${idx + 1} of ${totalPages}`;
    const pageNumWidth = fonts.latin.widthOfTextAtSize(pageNumberText, 8);
    await drawUnicodeLine(
      doc,
      targetPage,
      pageNumberText,
      pageWidth - marginX - pageNumWidth,
      35,
      8,
      footerTextColor,
      fonts
    );
  }

  return doc.save();
}

function triggerBrowserPdfDownload(bytes: Uint8Array, filename: string): void {
  const blobBytes = Uint8Array.from(bytes);
  const blob = new Blob([blobBytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Builds a formal first-person cybercrime complaint letter PDF directly from
 * the reviewed ComplaintDraftSections (supports Latin, ₹, Devanagari, Tamil, etc.).
 */
export async function buildComplaintPdfBytes(
  draft: ComplaintDraftRecord,
  caseItem: CyberXCase,
  fontLoader: () => Promise<PdfFontBundle> = defaultBrowserFontLoader
): Promise<Uint8Array> {
  const sectionTexts = [
    caseItem.title,
    ...Object.values(draft.sections),
  ].filter(Boolean);

  return renderUnicodePdfFromBlocks(
    (maxWidth, fonts) => {
      const activeMeta = getComplaintSectionsMeta(caseItem.data, draft);
      const activeKeys = new Set(activeMeta.map((m) => m.key));
      const unresolvedCount = countUnresolvedPlaceholders(
        draft.sections,
        activeMeta
      );
      const financial = isFinancialComplaint(caseItem.data);

      const navy = rgb(11 / 255, 31 / 255, 58 / 255);
      const slate = rgb(51 / 255, 65 / 255, 85 / 255);
      const teal = rgb(15 / 255, 118 / 255, 110 / 255);
      const muted = rgb(71 / 255, 85 / 255, 105 / 255);

      const renderLines: PdfRenderLine[] = [];

      const titleText = "FORMAL CYBERCRIME COMPLAINT LETTER (PREPARED FOR REVIEW)";
      for (const wrapped of wrapUnicodeText(titleText, 13, maxWidth, fonts)) {
        renderLines.push({
          text: wrapped,
          size: 13,
          spaceAfter: 3,
          color: navy,
        });
      }

      const metaLine = `Draft Status: ${draft.status}  |  Case Ref: ${caseItem.title}`;
      const metaWrapped = wrapUnicodeText(metaLine, 8.8, maxWidth, fonts);
      metaWrapped.forEach((wrapped, idx) => {
        renderLines.push({
          text: wrapped,
          size: 8.8,
          spaceAfter: idx === metaWrapped.length - 1 ? 8 : 2,
          color: muted,
          dividerAfter: idx === metaWrapped.length - 1,
        });
      });

      if (unresolvedCount > 0) {
        const warn = `Notice: Working draft contains ${unresolvedCount} [To confirm: ...] / [Missing: ...] marker(s). Complete unconfirmed placeholders before submitting.`;
        for (const wrapped of wrapUnicodeText(warn, 8.8, maxWidth, fonts)) {
          renderLines.push({ text: wrapped, size: 8.8, spaceAfter: 2, color: teal });
        }
        renderLines.push({ text: "", size: 8, spaceAfter: 6, color: slate });
      } else {
        renderLines.push({ text: "", size: 8, spaceAfter: 4, color: slate });
      }

      const SUBHEADINGS = new Set([
        "Factual Narrative Supplied by Me:",
        "Confirmed Incident Facts:",
        "Suspicions & Matters Pending Official Verification:",
        "Chronological Sequence:",
        "Actions Already Taken:",
      ]);

      const pushParagraphBlock = (
        heading: string | null,
        body: string | undefined,
        boldColor = navy,
        keepBlockTogether = false
      ) => {
        const text = (body ?? "").trim();
        if (!text) return;

        if (heading) {
          renderLines.push({
            text: heading,
            size: 10.2,
            spaceAfter: 3,
            color: boldColor,
            keepWithNext: true,
          });
        }

        const wrappedLines = wrapUnicodeText(text, 9.8, maxWidth, fonts);
        let afterYoursFaithfully = false;
        wrappedLines.forEach((wrapped, idx) => {
          if (wrapped.startsWith("Yours faithfully")) {
            afterYoursFaithfully = true;
          }
          const isSubheading = SUBHEADINGS.has(wrapped.trim());
          const shouldKeep =
            ((keepBlockTogether || afterYoursFaithfully || isSubheading) &&
              idx < wrappedLines.length - 1);
          renderLines.push({
            text: wrapped,
            size: isSubheading ? 10 : 9.8,
            spaceAfter: wrapped === "" ? 4 : isSubheading ? 2.8 : 2.4,
            color: isSubheading ? navy : slate,
            keepWithNext: shouldKeep,
          });
        });
        renderLines.push({ text: "", size: 8, spaceAfter: 7, color: slate });
      };

      pushParagraphBlock(null, draft.sections.recipientAuthority);
      pushParagraphBlock(
        "From (Complainant Particulars):",
        draft.sections.complainantDetails
      );
      pushParagraphBlock(null, draft.sections.subject, navy);
      pushParagraphBlock(null, draft.sections.incidentSummary);
      const chronologyHasOwnHeading = /^Chronological Sequence:/i.test(
        (draft.sections.chronologicalTimeline ?? "").trim()
      );
      pushParagraphBlock(
        chronologyHasOwnHeading
          ? null
          : "Chronological Sequence & Actions Taken:",
        draft.sections.chronologicalTimeline
      );
      pushParagraphBlock(
        "Platform, Account & Channel Identifiers:",
        draft.sections.platformAccountDetails
      );

      if (activeKeys.has("financialImpact")) {
        pushParagraphBlock(
          "Financial Details & Transaction Impact:",
          draft.sections.financialImpact
        );
      }
      if (activeKeys.has("informationExposed")) {
        pushParagraphBlock(
          "Information / Credentials Potentially Exposed:",
          draft.sections.informationExposed
        );
      }

      pushParagraphBlock(
        "Supporting Evidence & Annexures:",
        draft.sections.evidenceAvailable
      );
      pushParagraphBlock(
        "Statutory Context for Authority Verification:",
        draft.sections.legalProvisions
      );
      pushParagraphBlock(
        "Requested Assistance / Prayer:",
        draft.sections.requestedAssistance
      );
      pushParagraphBlock(null, draft.sections.formalClosing);

      const footerLines = [
        financial
          ? "Official Submission Portal: https://cybercrime.gov.in/ | Urgent Financial Helpline: 1930 (India)"
          : "Official Submission Portal: https://cybercrime.gov.in/",
        "Notice: Prepared locally in CyberX from user-provided facts for independent submission. CyberX does not verify external records, provide legal advice, determine guilt, or file complaints on your behalf.",
      ];
      for (const fl of footerLines) {
        for (const wrapped of wrapUnicodeText(fl, 8.2, maxWidth, fonts)) {
          renderLines.push({ text: wrapped, size: 8.2, spaceAfter: 2, color: muted });
        }
      }

      return renderLines;
    },
    fontLoader,
    {
      detectScriptsFrom: sectionTexts,
      footerLeftLabel:
        "CyberX — Prepared Formal Complaint Draft (For Independent Submission)",
    }
  );
}

export async function downloadComplaintPdf(
  draft: ComplaintDraftRecord,
  caseItem: CyberXCase
): Promise<void> {
  const bytes = await buildComplaintPdfBytes(draft, caseItem);
  triggerBrowserPdfDownload(
    bytes,
    `cyberx-complaint-draft-${caseItem.id}.pdf`
  );
}

/**
 * Builds a separate Unicode PDF for the Incident Assessment & Recovery Report.
 */
export async function buildIntelligenceReportPdfBytes(
  data: IntakeFormData,
  options?: {
    caseTitle?: string;
    caseId?: string;
    protectionCompletedCount?: number;
    protectionTotalCount?: number;
    storageMode?: "account" | "local";
    evidenceFilesOverride?: AttachedEvidenceFile[];
    reviewState?: AssessmentReviewData;
  },
  fontLoader: () => Promise<PdfFontBundle> = defaultBrowserFontLoader
): Promise<Uint8Array> {
  const reviewState: IntelligenceReviewState | undefined = options?.reviewState
    ? {
        caseId: options.caseId ?? "session",
        executiveSummaryNote: options.reviewState.executiveSummaryNote,
        complainantContextNote: options.reviewState.complainantContextNote,
        reviewedByUser: Boolean(options.reviewState.reviewed),
        lastUpdatedAt: options.reviewState.updatedAt,
      }
    : undefined;

  const fullText = formatIntelligenceAssessmentText(data, {
    protectionCompletedCount: options?.protectionCompletedCount ?? 0,
    protectionTotalCount: options?.protectionTotalCount,
    storageMode: options?.storageMode,
    evidenceFilesOverride: options?.evidenceFilesOverride,
    caseTitle: options?.caseTitle,
    reviewState,
  });

  return renderUnicodePdfFromBlocks(
    (maxWidth, fonts) => {
      const navy = rgb(11 / 255, 31 / 255, 58 / 255);
      const slate = rgb(51 / 255, 65 / 255, 85 / 255);
      const muted = rgb(71 / 255, 85 / 255, 105 / 255);

      const lines: PdfRenderLine[] = [];
      const rawLines = fullText.split(/\r?\n/);
      for (const raw of rawLines) {
        const trimmed = raw.trimEnd();
        if (!trimmed) {
          lines.push({ text: "", size: 8, spaceAfter: 4, color: slate });
          continue;
        }
        if (/^(=|-){5,}$/.test(trimmed)) continue;

        const isTopTitle = trimmed.startsWith("CYBERX —");
        const isMetaLine =
          trimmed.startsWith("Case Title:") ||
          trimmed.startsWith("Category:") ||
          trimmed.startsWith("Incident Pattern:") ||
          trimmed.startsWith("Generated:");
        const isSectionHeading = /^\d+\.\s+[A-Z]/.test(trimmed);

        if (isTopTitle) {
          for (const w of wrapUnicodeText(trimmed, 12.5, maxWidth, fonts)) {
            lines.push({ text: w, size: 12.5, spaceAfter: 3, color: navy });
          }
        } else if (isMetaLine) {
          const isGenerated = trimmed.startsWith("Generated:");
          const wrappedMeta = wrapUnicodeText(trimmed, 9, maxWidth, fonts);
          wrappedMeta.forEach((w, idx) => {
            lines.push({
              text: w,
              size: 9,
              spaceAfter: isGenerated && idx === wrappedMeta.length - 1 ? 6 : 2,
              color: muted,
              dividerAfter: isGenerated && idx === wrappedMeta.length - 1,
            });
          });
        } else if (isSectionHeading) {
          const wrappedHeading = wrapUnicodeText(trimmed, 10.2, maxWidth, fonts);
          wrappedHeading.forEach((w, idx) => {
            lines.push({
              text: w,
              size: 10.2,
              spaceAfter: 2.5,
              color: navy,
              keepWithNext: idx === wrappedHeading.length - 1,
            });
          });
        } else {
          for (const w of wrapUnicodeText(trimmed, 9.4, maxWidth, fonts)) {
            lines.push({ text: w, size: 9.4, spaceAfter: 2, color: slate });
          }
        }
      }

      return lines;
    },
    fontLoader,
    {
      detectScriptsFrom: [options?.caseTitle ?? "", fullText],
      footerLeftLabel: "CyberX — Incident Assessment & Recovery Report",
    }
  );
}

export async function downloadIntelligenceReportPdf(
  data: IntakeFormData,
  options?: {
    caseTitle?: string;
    caseId?: string;
    protectionCompletedCount?: number;
    protectionTotalCount?: number;
    storageMode?: "account" | "local";
    evidenceFilesOverride?: AttachedEvidenceFile[];
    reviewState?: AssessmentReviewData;
  }
): Promise<void> {
  const bytes = await buildIntelligenceReportPdfBytes(data, options);
  const suffix = options?.caseId ? options.caseId : "session";
  triggerBrowserPdfDownload(
    bytes,
    `cyberx-intelligence-assessment-${suffix}.pdf`
  );
}
