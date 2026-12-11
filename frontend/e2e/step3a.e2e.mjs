import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const FRONTEND_DIR = process.cwd();
const HOST = "127.0.0.1";
const PORT = 3106;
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
    throw new Error(`Port ${PORT} is already in use; aborting Step 3A E2E.`);
  }

  const nextBin = path.join(FRONTEND_DIR, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "dev", "-H", HOST, "-p", String(PORT)], {
    cwd: FRONTEND_DIR,
    env: {
      ...process.env,
      CYBERX_NEXT_DIST_DIR: `.next/e2e/step3a-${Date.now()}`,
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
    await waitForHttpReady(`${BASE_URL}/incident-analysis`, 90000);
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

async function sendChatMessage(page, text) {
  await page
    .getByLabel("Describe your cybercrime incident or answer the current question")
    .fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

async function main() {
  const server = await startIsolatedFrontendServer();
  const browser = await chromium.launch({ headless: true });

  const pageErrors = [];
  const consoleErrors = [];

  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto(`${BASE_URL}/incident-analysis`, { waitUntil: "networkidle" });

    const chat = page.getByLabel("Guided incident intake conversation");
    const workspace = page.getByLabel("Adaptive Incident Intelligence Workspace");

    // 1. Category Switch Sync:
    // Select Financial Fraud + enter narrative -> Payment Method options appear ->
    // Switch category in Workspace to Account Compromise -> old payment options must vanish & new prompt appear!
    await chat.getByRole("button", { name: "Financial Fraud" }).first().click();
    await sendChatMessage(page, "I noticed a strange notification on my device.");
    await chat.getByRole("button", { name: /UPI \/ Payment App/ }).waitFor({ state: "visible" });

    await workspace.locator("#workspace-category").selectOption("account_compromise");
    await chat.getByText(/Switched category to Account Compromise/i).waitFor({ state: "visible" });
    await chat.getByText(/Which account or service is affected\?/i).waitFor({ state: "visible" });

    // Stale Financial Fraud option buttons must no longer be visible
    assert.equal(
      await chat.getByRole("button", { name: /UPI \/ Payment App/ }).count(),
      0,
      "Old category option buttons must disappear on category switch"
    );

    // 2. Skip persistence + Multi-indicator propagation & synced deletion + Duplicate prevention:
    // Skip Q1 ("Which account or service is affected?") -> advances to Q2 ("Can you still access this account?")
    await chat.getByRole("button", { name: "Skip this question" }).click();
    await chat.getByRole("button", { name: /No, I am locked out/ }).waitFor({ state: "visible" });

    // Confirm multi-indicators & suspect identifiers from natural language
    await sendChatMessage(
      page,
      "My Instagram was hacked, password changed, spam messages were sent to friends, and @bad_actor_01 messaged contacts."
    );
    await chat.getByRole("button", { name: "Confirm Detected Details" }).click();
    await workspace.getByText("Confirmed Activity Indicators").waitFor({ state: "visible" });

    // Verify observedIndicators & suspectIdentifiers rendered inside AdaptiveWorkspace
    const wsText = await workspace.innerText();
    assert.match(wsText, /Password or recovery email\/phone changed/);
    assert.match(wsText, /Messages or posts sent without knowledge/);
    assert.match(wsText, /@bad_actor_01/);

    // Removing one activity indicator chip must remove stale entry cleanly while keeping the other
    await workspace
      .getByRole("button", { name: "Remove indicator Password or recovery email/phone changed" })
      .click();
    const wsAfterRemove = await workspace.innerText();
    assert.doesNotMatch(wsAfterRemove, /Password or recovery email\/phone changed/);
    assert.match(wsAfterRemove, /Messages or posts sent without knowledge/);

    // Workspace timeline edit when timeline prompt is active advances cleanly without duplicates
    await workspace.getByRole("button", { name: "Edit Timeline" }).click();
    await workspace.getByPlaceholder("Date (e.g. Yesterday)").fill("Yesterday");
    await workspace.getByRole("button", { name: "Save" }).click();

    // Save case & reload -> verify skippedQuestionIds ("affectedService") remains skipped after refresh!
    await workspace.getByRole("button", { name: "Generate Incident Report" }).click();
    await page.waitForFunction(() => window.location.search.includes("caseId="), null, {
      timeout: 10000,
    });
    const savedCaseId = new URL(page.url()).searchParams.get("caseId");
    assert.ok(savedCaseId);

    // Wait for reload & reopen workspace
    await page.reload({ waitUntil: "networkidle" });
    await workspace.waitFor({ state: "visible" });

    // Active question must NOT revert to skipped "affectedService" ("e.g. Gmail, Instagram, Net Banking")!
    const storedAfterReload = await page.evaluate((cid) => {
      const list = JSON.parse(window.localStorage.getItem("cyberx_cases_v1") || "[]");
      return list.find((c) => c.id === cid);
    }, savedCaseId);
    assert.equal(
      storedAfterReload.data.skippedQuestionIds.includes("affectedService"),
      true
    );

    const placeholderAfterReload = await page
      .getByLabel("Describe your cybercrime incident or answer the current question")
      .getAttribute("placeholder");
    assert.notEqual(
      placeholderAfterReload,
      "e.g. Gmail, Instagram, Net Banking",
      "Skipped question must NOT reappear as active prompt after reload"
    );

    assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join("; ")}`);
    assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join("; ")}`);
    console.log("PASS Step 3A Browser E2E: All sync & progression flows succeeded.");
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
  console.error("FAIL Step 3A Browser E2E:", err);
  process.exit(1);
});
