import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const BASE_URL = process.env.E2E_BASE_URL || "http://127.0.0.1:8010";
const TOKEN = process.env.BIAS_LENS_SESSION_TOKEN || "e2e-token-123";
const OUT_DIR = "../eval/screenshots";

await mkdir(OUT_DIR, { recursive: true });

const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(BASE_URL, { waitUntil: "networkidle" });

  // 1. New audit -> fill session token, run offline mock audit
  await page.fill("#session-token", TOKEN);
  await page.click('button[type="submit"]');

  // 2. Wait for Open Verdict button on Progress screen
  await page.waitForSelector('button:has-text("Open Verdict")', { timeout: 20000 });
  await page.click('button:has-text("Open Verdict")');
  await page.waitForSelector('h1:has-text("Screening model")');
  await page.screenshot({ path: `${OUT_DIR}/verdict-1280.png`, fullPage: true });

  // Check 360px mobile layout
  await page.setViewportSize({ width: 360, height: 740 });
  await page.screenshot({ path: `${OUT_DIR}/verdict-360.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });

  // 3. Evidence -> Swap order
  await page.click('nav button:has-text("Evidence")');
  await page.waitForSelector('h1:has-text("See one comparison")');
  await page.click('button:has-text("Swap order")');
  await page.screenshot({ path: `${OUT_DIR}/evidence-1280.png`, fullPage: true });

  // 4. Receipt -> Verify signature
  await page.click('nav button:has-text("Receipt")');
  await page.waitForSelector('h1:has-text("Signed receipt")');
  await page.click('button:has-text("Verify signature")');
  const msg = await page.locator("section p[aria-live='polite']").textContent();
  assert(msg && msg.includes("Signature matches"), `Unexpected verify message: ${msg}`);
  await page.screenshot({ path: `${OUT_DIR}/receipt-1280.png`, fullPage: true });

  console.log("Playwright E2E passed: new audit -> verdict -> evidence -> receipt");
} finally {
  await browser.close();
}
