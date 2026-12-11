import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const FRONTEND_DIR = process.cwd();
const HOST = "127.0.0.1";
const PORT = 3105;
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
      // Server still booting
    }
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function startIsolatedFrontendServer() {
  if (await isPortReady(PORT, HOST)) {
    throw new Error(`Port ${PORT} is already in use; aborting isolated E2E boot.`);
  }

  const nextBin = path.join(FRONTEND_DIR, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "dev", "-H", HOST, "-p", String(PORT)], {
    cwd: FRONTEND_DIR,
    env: {
      ...process.env,
      // Explicitly blank Supabase public env for this child process ONLY so
      // browser E2E uses localStorage mode without hitting live Supabase or
      // modifying .env.local or the user's default Chrome profile.
      CYBERX_NEXT_DIST_DIR: `.next/e2e/step2b-${Date.now()}`,
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      NODE_ENV: "development",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let logs = "";
  child.stdout?.on("data", (chunk) => {
    logs += chunk.toString();
  });
  child.stderr?.on("data", (chunk) => {
    logs += chunk.toString();
  });

  try {
    await waitForHttpReady(`${BASE_URL}/incident-analysis`, 60000);
    return { child, getLogs: () => logs };
  } catch (err) {
    child.kill("SIGTERM");
    throw new Error(`Failed starting Next.js test server: ${err.message}\n${logs}`);
  }
}

async function sendChatMessage(page, text) {
  const box = page.getByLabel("Describe your cybercrime incident or answer the current question");
  await box.fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

async function main() {
  const server = await startIsolatedFrontendServer();
  // Playwright launches an isolated Chromium context (no default Chrome profile touched).
  const browser = await chromium.launch({ headless: true });

  const pageErrors = [];
  const consoleErrors = [];

  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto(`${BASE_URL}/incident-analysis`, { waitUntil: "networkidle" });

    const chat = page.getByLabel("Guided incident intake conversation");
    const workspace = page.getByLabel("Adaptive Incident Intelligence Workspace");

    // ------------------------------------------------------------------
    // TEST 1: Multi-slot candidate extraction + zero pre-confirm leakage
    //         + Confirm Detected Details + duplicate-question prevention
    // ------------------------------------------------------------------
    const finNarrative =
      "Unauthorized UPI transfer of ₹15,000 from GPay yesterday around 4 PM.";
    await sendChatMessage(page, finNarrative);

    await chat
      .getByText("Detected Candidate Details — Review Before Saving")
      .waitFor({ state: "visible", timeout: 10000 });

    const chatTextBefore = await chat.innerText();
    assert.match(chatTextBefore, /Payment method:\s*UPI \/ Payment App/);
    assert.match(chatTextBefore, /Transaction occurrence:\s*Yes, money left the account/);
    assert.match(chatTextBefore, /Approximate amount:\s*₹15,000/);
    assert.match(chatTextBefore, /Incident date:\s*yesterday/i);
    assert.match(chatTextBefore, /Incident time:\s*around 4 PM/i);

    // CRITICAL: Before explicit confirmation, NO candidate facts may leak into confirmed workspace!
    const workspaceBeforeConfirm = await workspace.innerText();
    assert.match(workspaceBeforeConfirm, /Approximate date\/time not specified yet\./);
    assert.doesNotMatch(workspaceBeforeConfirm, /UPI \/ Payment App/);
    assert.doesNotMatch(workspaceBeforeConfirm, /Reported Details & Impact/);

    // Click batch confirmation for confirmed candidates
    await chat.getByRole("button", { name: "Confirm Detected Details" }).click();

    // Wait for workspace to reflect confirmed facts and chat to advance without duplicate prompts
    await workspace.getByText("Reported Details & Impact").waitFor({ state: "visible" });
    const workspaceAfterConfirm = await workspace.innerText();
    assert.match(workspaceAfterConfirm, /UPI \/ Payment App/);
    assert.match(workspaceAfterConfirm, /₹15,000/);
    assert.match(workspaceAfterConfirm, /yesterday around 4 PM/i);

    await chat
      .getByText(/we've covered the key follow-up questions/i)
      .waitFor({ state: "visible", timeout: 5000 });
    const chatAfterConfirm = await chat.innerText();
    const askPaymentCount = (chatAfterConfirm.match(/What payment method was used or targeted\?/g) || []).length;
    assert.equal(
      askPaymentCount,
      1,
      "Payment method prompt must not be asked again after candidate confirmation"
    );

    // ------------------------------------------------------------------
    // TEST 2: Explicit category selection + Compound uncertainty + Reject + Mark Unknown buttons
    // ------------------------------------------------------------------
    await chat.getByRole("button", { name: "Reset" }).click();
    await chat.getByRole("button", { name: "Financial Fraud" }).first().click();
    await sendChatMessage(
      page,
      "I noticed an unusual alert regarding an account issue."
    );

    await sendChatMessage(
      page,
      "I don't remember the exact amount, but it was through UPI."
    );

    const card2 = chat
      .locator("div.rounded-xl")
      .filter({ hasText: "Detected Candidate Details — Review Before Saving" })
      .last();
    await card2.waitFor({ state: "visible" });

    // Scope directly to the individual candidate rows inside the latest card
    const payRow = card2
      .locator("div.rounded-lg")
      .filter({ hasText: "Payment method:" })
      .first();
    const amtRow = card2
      .locator("div.rounded-lg")
      .filter({ hasText: "Approximate amount:" })
      .first();

    assert.match(await payRow.innerText(), /Candidate Fact/);
    assert.match(await amtRow.innerText(), /Uncertain/);

    // Reject payment method
    await payRow.getByRole("button", { name: "Reject" }).click();
    await payRow.getByText("Rejected — not added to case.").waitFor({ state: "visible" });

    // Mark approximate amount Unknown
    await amtRow.getByRole("button", { name: "Mark Unknown" }).click();
    await amtRow.getByText("Marked as unknown / unconfirmed.").waitFor({ state: "visible" });

    const workspaceAfterUnknownReject = await workspace.innerText();
    assert.doesNotMatch(workspaceAfterUnknownReject, /UPI \/ Payment App/);
    assert.doesNotMatch(workspaceAfterUnknownReject, /Reported Details & Impact/);

    // ------------------------------------------------------------------
    // TEST 3: Save Unconfirmed (suspected) + Multi-Indicator Account Compromise
    //         + Confirm individual buttons + Page Refresh Persistence & Round-Trip
    // ------------------------------------------------------------------
    await chat.getByRole("button", { name: "Reset" }).click();
    await sendChatMessage(page, "I suspect someone accessed my account, but I'm not certain.");
    const accCompBtn = chat.getByRole("button", { name: "Account Compromise" }).first();
    if (await accCompBtn.isVisible().catch(() => false)) {
      await accCompBtn.click();
    }

    const suspCard = chat
      .locator("div.rounded-xl")
      .filter({ hasText: "Detected Candidate Details — Review Before Saving" })
      .last();
    await suspCard.waitFor({ state: "visible" });
    const suspRow = suspCard
      .locator("div.rounded-lg")
      .filter({ hasText: "Unusual account activity:" })
      .last();
    await suspRow.waitFor({ state: "visible" });
    assert.match(await suspRow.innerText(), /Suspected/);

    await suspRow.getByRole("button", { name: "Save Unconfirmed" }).click();
    await suspRow
      .getByText("Saved as unconfirmed / pending verification.")
      .waitFor({ state: "visible" });

    // Confirmed details on the right must STILL be empty (suspected fact never promoted)
    const workspaceAfterSuspected = await workspace.innerText();
    assert.doesNotMatch(workspaceAfterSuspected, /Reported Details & Impact/);

    // Now follow up with multi-indicator confirmed compromise details
    await sendChatMessage(
      page,
      "My Instagram was hacked, password changed, and spam messages were sent to friends."
    );

    const multiCard = chat
      .locator("div.rounded-xl")
      .filter({ hasText: "Detected Candidate Details — Review Before Saving" })
      .last();
    await multiCard.waitFor({ state: "visible" });

    const serviceRow = multiCard
      .locator("div.rounded-lg")
      .filter({ hasText: "Affected account or service: Instagram" })
      .last();
    const pwRow = multiCard
      .locator("div.rounded-lg")
      .filter({ hasText: "Unusual account activity: Password or recovery email/phone changed" })
      .last();
    const msgRow = multiCard
      .locator("div.rounded-lg")
      .filter({ hasText: "Additional suspicious activity: Messages or posts sent without knowledge" })
      .last();

    await serviceRow.getByRole("button", { name: "Confirm" }).click();
    await serviceRow.getByText("Confirmed and added to case.").waitFor({ state: "visible" });

    await pwRow.getByRole("button", { name: "Confirm" }).click();
    await pwRow.getByText("Confirmed and added to case.").waitFor({ state: "visible" });

    await msgRow.getByRole("button", { name: "Confirm" }).click();
    await msgRow.getByText("Confirmed and added to case.").waitFor({ state: "visible" });

    // Duplicate question check: must NOT re-ask "Which account or service is affected?" after confirmation
    const chatBeforeReport = await chat.innerText();
    const askServiceCount = (
      chatBeforeReport.match(/Which account or service is affected\?/g) || []
    ).length;
    assert.equal(
      askServiceCount,
      1,
      "Affected service question must not reappear after candidate confirmation"
    );

    // Save case & generate report (populates ?caseId=... in URL and persists localStorage case)
    await workspace.getByRole("button", { name: "Generate Incident Report" }).click();
    await page.waitForFunction(() => window.location.search.includes("caseId="), null, {
      timeout: 10000,
    });
    const savedUrl = page.url();
    const savedCaseId = new URL(savedUrl).searchParams.get("caseId");
    assert.ok(savedCaseId, "Expected caseId query param after saving report");

    // Extract stored localStorage session to verify candidate metadata & observedIndicators persisted
    const storedBeforeReload = await page.evaluate((cid) => {
      const raw = window.localStorage.getItem("cyberx_cases_v1");
      const list = raw ? JSON.parse(raw) : [];
      return list.find((c) => c.id === cid) || null;
    }, savedCaseId);

    assert.ok(storedBeforeReload, "Expected saved case inside localStorage");
    assert.equal(storedBeforeReload.data.affectedService, "Instagram");
    assert.equal(storedBeforeReload.data.unusualActivityObserved, "password_changed");
    assert.deepEqual(storedBeforeReload.data.observedIndicators, [
      "password_changed",
      "messages_sent",
    ]);

    // Full browser refresh at ?caseId=...
    await page.reload({ waitUntil: "networkidle" });
    await page.getByLabel("Guided incident intake conversation").waitFor({ state: "visible" });

    const reloadedChatText = await page
      .getByLabel("Guided incident intake conversation")
      .innerText();
    const reloadedWorkspaceText = await page
      .getByLabel("Adaptive Incident Intelligence Workspace")
      .innerText();

    assert.match(reloadedChatText, /Detected Candidate Details — Review Before Saving/);
    assert.match(reloadedChatText, /Saved as unconfirmed \/ pending verification\./);
    assert.match(reloadedChatText, /Confirmed and added to case\./);
    assert.match(reloadedWorkspaceText, /Instagram/);
    assert.match(reloadedWorkspaceText, /Password or recovery email\/phone changed/);

    // Verify zero console errors & zero uncaught page errors
    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join("; ")}`);
    assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join("; ")}`);

    console.log("PASS Step 2B Browser E2E: All 3 Playwright browser test flows succeeded.");
    console.log("Verified saved caseId:", savedCaseId);
    console.log("Verified observedIndicators:", storedBeforeReload.data.observedIndicators);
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
  console.error("FAIL Step 2B Browser E2E:", err);
  process.exit(1);
});
