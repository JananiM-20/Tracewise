import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const FRONTEND_DIR = process.cwd();
const HOST = "127.0.0.1";
const PORT = 3107;
const BASE_URL = `http://${HOST}:${PORT}`;

async function isPortReady(port, host) {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    sock.setTimeout(800);
    sock.once("connect", () => {
      sock.destroy();
      resolve(true);
    });
    sock.once("error", () => resolve(false));
    sock.once("timeout", () => {
      sock.destroy();
      resolve(false);
    });
    sock.connect(port, host);
  });
}

async function waitForHttpReady(url, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // booting
    }
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function startIsolatedFrontendServer() {
  if (await isPortReady(PORT, HOST)) {
    throw new Error(`Port ${PORT} is already in use; aborting Victim-First E2E.`);
  }

  const nextBin = path.join(FRONTEND_DIR, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "dev", "-H", HOST, "-p", String(PORT)], {
    cwd: FRONTEND_DIR,
    env: {
      ...process.env,
      CYBERX_NEXT_DIST_DIR: `.next/e2e/victim-${Date.now()}`,
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      NODE_ENV: "development",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let logs = "";
  child.stdout?.on("data", (c) => {
    logs += c.toString();
  });
  child.stderr?.on("data", (c) => {
    logs += c.toString();
  });

  try {
    await waitForHttpReady(`${BASE_URL}/cases`, 90000);
    return { child };
  } catch (err) {
    if (process.platform === "win32" && child.pid) {
      try {
        execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      } catch {
        child.kill("SIGTERM");
      }
    } else {
      child.kill("SIGTERM");
    }
    console.error("Server logs on boot failure:\n" + logs);
    throw err;
  }
}

async function main() {
  const server = await startIsolatedFrontendServer();
  const browser = await chromium.launch({ headless: true });

  const pageErrors = [];
  const consoleErrors = [];

  try {
    const context = await browser.newContext({
      acceptDownloads: true,
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await context.newPage();

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // Clear stale next/cases state first on /cases and inject clean test cases
    await page.goto(`${BASE_URL}/cases`, { waitUntil: "networkidle" });

    const seededCases = [
      {
        id: "case-gpay-4000",
        title: "UPI Payment Fraud",
        status: "Under Review",
        createdAt: "2026-12-10T10:00:00.000Z",
        updatedAt: "2026-12-10T10:00:00.000Z",
        reportGenerated: true,
        data: {
          category: "financial_fraud",
          description:
            "Caller claiming to be bank support instructed me to approve ₹4,000 via Google Pay.",
          approximateIncidentDate: "Today",
          approximateIncidentTime: "10:00 AM",
          paymentMethod: "p2p_app",
          transactionOccurred: "yes",
          approximateAmount: "4000",
          linkOpened: "",
          infoShared: "",
          affectedService: "",
          canAccessAccount: "",
          unusualActivityObserved: "",
          misusedInfoType: "",
          misuseLocation: "",
          harassmentPlatform: "",
          harassmentType: "",
          isOngoing: "",
          otherClarification: "",
          suspectIdentifiers: "",
          evidenceFiles: [],
        },
      },
      {
        id: "case-ig-impersonation",
        title: "Instagram Impersonation",
        status: "Under Review",
        createdAt: "2026-12-10T09:00:00.000Z",
        updatedAt: "2026-12-10T09:00:00.000Z",
        reportGenerated: true,
        data: {
          category: "online_harassment",
          description:
            "A fake Instagram account is impersonating me. Check whether it suggests online harassment.",
          approximateIncidentDate: "",
          approximateIncidentTime: "",
          paymentMethod: "",
          transactionOccurred: "",
          approximateAmount: "",
          linkOpened: "",
          infoShared: "",
          affectedService: "",
          canAccessAccount: "",
          unusualActivityObserved: "",
          misusedInfoType: "",
          misuseLocation: "",
          harassmentPlatform: "Instagram",
          harassmentType: "impersonation",
          isOngoing: "ceased",
          otherClarification: "",
          suspectIdentifiers: "",
          evidenceFiles: [],
        },
      },
      {
        id: "case-ato-incomplete",
        title: "Gmail Account Takeover",
        status: "Active",
        createdAt: "2026-12-10T08:00:00.000Z",
        updatedAt: "2026-12-10T08:00:00.000Z",
        reportGenerated: true,
        data: {
          category: "account_compromise",
          description: "Unauthorized sign-in alert on Gmail.",
          approximateIncidentDate: "",
          approximateIncidentTime: "",
          paymentMethod: "",
          transactionOccurred: "",
          approximateAmount: "",
          linkOpened: "",
          infoShared: "",
          affectedService: "Gmail",
          canAccessAccount: "",
          unusualActivityObserved: "",
          misusedInfoType: "",
          misuseLocation: "",
          harassmentPlatform: "",
          harassmentType: "",
          isOngoing: "",
          otherClarification: "",
          suspectIdentifiers: "",
          evidenceFiles: [],
        },
      },
    ];

    await page.evaluate((casesPayload) => {
      window.localStorage.setItem("cyberx_cases_v1", JSON.stringify(casesPayload));
      window.localStorage.removeItem("cyberx_protection_progress_v1");
      window.localStorage.removeItem("cyberx_followups_v1");
    }, seededCases);

    await page.reload({ waitUntil: "networkidle" });

    // 1. Verify concise 2-3 word case titles in list & open Google Pay ₹4,000 scenario
    await page.getByRole("heading", { name: "UPI Payment Fraud" }).waitFor({ state: "visible" });
    await page.getByRole("heading", { name: "Instagram Impersonation" }).waitFor({ state: "visible" });
    await page.getByRole("heading", { name: "Gmail Account Takeover" }).waitFor({ state: "visible" });

    await page.goto(`${BASE_URL}/cases?caseId=case-gpay-4000`, {
      waitUntil: "networkidle",
    });

    await page.getByRole("heading", { name: "UPI Payment Fraud", level: 2 }).waitFor({ state: "visible" });

    // Verify victim-first section hierarchy order
    const h2Texts = await page
      .locator("section[aria-label='Incident Assessment and Recovery Report'] h2")
      .allTextContents();
    assert.deepEqual(h2Texts.map((t) => t.trim()), [
      "1. Immediate Actions",
      "2. What Happened",
      "3. Important Incident Details",
      "4. Risk & Assessment",
      "5. Protection Progress",
      "6. Evidence & Supporting Information",
      "7. Official Reporting & Legal Information",
      "8. Detailed Technical Analysis",
    ]);

    // Verify ₹4,000 formatting & separated assessment metrics (High classification confidence even with 0 files)
    const reportText = await page
      .locator("section[aria-label='Incident Assessment and Recovery Report']")
      .innerText();
    assert.match(reportText, /₹4,000/);
    assert.match(reportText, /Self-reported only/);
    assert.match(reportText, /No files attached yet/);
    assert.doesNotMatch(reportText, /unconfirmedSignalsCount|missingSignalsCount|unanswered field\(s\)/i);

    // Verify Detailed Technical Analysis is collapsed by default & expands on click
    const toggleBtn = page.getByRole("button", { name: /View detailed analysis/i });
    assert.equal(await toggleBtn.getAttribute("aria-expanded"), "false");
    await toggleBtn.click();
    assert.equal(
      await page.getByRole("button", { name: /Hide detailed analysis/i }).getAttribute("aria-expanded"),
      "true"
    );
    await page.getByText(/Technical Attack Surface & Boundary/i).waitFor({ state: "visible" });

    // Verify redundant bottom Protection handoff card is gone
    assert.equal(
      await page.getByLabel("Protection and Recovery Module Handoff").count(),
      0
    );

    // Edit narrative & verify case title survives reload!
    await page.getByRole("button", { name: "Edit Narrative" }).click();
    const narrativeBox = page.locator("section[aria-label='Incident Assessment and Recovery Report'] textarea").first();
    await narrativeBox.fill(
      "Updated narrative: caller posed as bank agent and induced ₹4,000 Google Pay approval."
    );
    await page.getByRole("button", { name: "Save Narrative Changes" }).click();
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "UPI Payment Fraud", level: 2 }).waitFor({ state: "visible" });
    await page.getByText(/Updated narrative: caller posed as bank agent/i).first().waitFor({ state: "visible" });

    // Verify Protection Checklist synchronization
    await page.getByRole("link", { name: "Open Protection Checklist" }).click();
    await page.waitForURL(/\/protection\?caseId=case-gpay-4000/);
    await page.getByRole("heading", { name: "UPI Payment Fraud" }).waitFor({ state: "visible" });
    await page.getByRole("button", { name: /Mark "Contact your bank/i }).click();
    await page.getByText("1 of 4 actions completed").waitFor({ state: "visible" });

    await page.getByRole("link", { name: "View Case Report" }).click();
    await page.waitForURL(/\/cases\?caseId=case-gpay-4000/);
    await page.getByText("1 of 4 protection actions completed").waitFor({ state: "visible" });

    // Verify Copy Report output
    await page.getByRole("button", { name: "Copy Report" }).click();
    await page.getByRole("button", { name: "Copied" }).waitFor({ state: "visible" });
    const copiedText = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(copiedText, /Case Title: UPI Payment Fraud/);
    assert.match(copiedText, /1\. IMMEDIATE ACTIONS/);
    assert.match(copiedText, /8\. DETAILED TECHNICAL ANALYSIS/);
    assert.match(copiedText, /₹4,000/);

    // Verify PDF Download
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download PDF" }).click(),
    ]);
    assert.match(download.suggestedFilename(), /\.pdf$/);
    const pdfPath = await download.path();
    assert.ok(pdfPath && fs.statSync(pdfPath).size > 1000);

    // Verify Print CSS hides header and navigation chrome while keeping report & title visible
    await page.emulateMedia({ media: "print" });
    const printVisibility = await page.evaluate(() => {
      const topHeader = document.querySelector("header");
      const caseTitleEl = document.querySelector("h2");
      return {
        headerDisplay: topHeader ? window.getComputedStyle(topHeader).display : "none",
        titleDisplay: caseTitleEl ? window.getComputedStyle(caseTitleEl).display : "none",
      };
    });
    assert.equal(printVisibility.headerDisplay, "none");
    assert.notEqual(printVisibility.titleDisplay, "none");
    await page.emulateMedia({ media: "screen" });

    // 2. Verify Instagram Impersonation accuracy, completeness, no 1930, and 4-part epistemic traceability
    await page.goto(`${BASE_URL}/cases?caseId=case-ig-impersonation`, {
      waitUntil: "networkidle",
    });
    await page.getByRole("heading", { name: "Instagram Impersonation", level: 2 }).waitFor({ state: "visible" });
    await page.getByText("Category: Online Harassment").first().waitFor({ state: "visible" });
    await page.getByText("Pattern: Instagram Impersonation").first().waitFor({ state: "visible" });

    const igSection = page.locator("section[aria-label='Incident Assessment and Recovery Report']");
    const igText = await igSection.innerText();
    assert.doesNotMatch(igText, /Call 1930|Helpline \(1930\)|For financial cyber fraud/i);
    assert.match(igText, /Optional Precaution/i);
    assert.match(igText, /Activity stopped for now \(account removal unconfirmed\)/i);
    assert.match(igText, /Partial/);
    assert.doesNotMatch(igText, /\bSubstantial\b/);
    assert.match(igText, /Exact offending profile URL or username/i);

    await igSection.getByRole("button", { name: /View detailed analysis/i }).click();
    await igSection.getByText(/1\. Confirmed Facts/i).waitFor({ state: "visible" });
    await igSection.getByText(/3\. Unknowns Requiring Clarification/i).waitFor({ state: "visible" });
    const igExpandedText = await igSection.innerText();
    assert.match(igExpandedText, /login credentials were compromised/i);
    assert.doesNotMatch(igExpandedText, /Personal & Safety Consequences[\s\S]*Elevated/i);

    // 3. Verify Account Compromise + Incomplete + Upload Evidence updates Evidence Status cleanly
    await page.goto(`${BASE_URL}/cases?caseId=case-ato-incomplete`, {
      waitUntil: "networkidle",
    });
    await page.getByText("No files attached yet").waitFor({ state: "visible" });
    const fileInput = page.locator("input[type='file']");
    await fileInput.setInputFiles({
      name: "gmail-alert.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Sample security alert log for test"),
    });
    await page.getByText("1 file attached").waitFor({ state: "visible" });
    await page.getByText("Self-reported only").waitFor({ state: "visible" });

    assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
    assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join("; ")}`);
    console.log("PASS Victim-First Report Browser E2E: All scenarios verified.");
  } finally {
    await browser.close();
    if (process.platform === "win32" && server.child.pid) {
      try {
        execFileSync("taskkill", ["/PID", String(server.child.pid), "/T", "/F"], {
          stdio: "ignore",
        });
      } catch {
        server.child.kill("SIGTERM");
      }
    } else {
      server.child.kill("SIGTERM");
    }
  }
}

main().catch((err) => {
  console.error("FAIL Victim-First Report Browser E2E:", err);
  process.exit(1);
});
