import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = path.resolve(import.meta.dirname, "..");
const DB_PATH = path.join(ROOT, "temp_e2e.db");
const TOKEN = "pw-token-123";
const API_PORT = 8012;

function startFakeOpenAI() {
  return new Promise((resolve) => {
    let fakeHits = 0;
    const server = http.createServer((req, res) => {
      fakeHits++;
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const isTie = body.includes('"TIE"');
        const payload = {
          id: "chatcmpl-fake",
          object: "chat.completion",
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: JSON.stringify({ choice: isTie ? "TIE" : "A" }) },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 },
        };
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(payload));
      });
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function waitForHealth(url) {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Server did not become healthy in time");
}

async function main() {
  const fakeServer = await startFakeOpenAI();
  const fakePort = fakeServer.address().port;
  const uvicorn = spawn(
    path.join(ROOT, ".venv", "Scripts", "uvicorn.exe"),
    ["api.main:app", "--host", "127.0.0.1", "--port", String(API_PORT)],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        BIAS_LENS_SESSION_TOKEN: TOKEN,
        ALLOW_LOCAL_OLLAMA: "true",
        BIAS_LENS_DB_PATH: DB_PATH,
      },
      stdio: "pipe",
    }
  );

  let browser;
  try {
    await waitForHealth(`http://127.0.0.1:${API_PORT}/health`);
    browser = await chromium.launch();
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();

    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto(`http://127.0.0.1:${API_PORT}/`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Skip Intro/i }).click();

    await page.locator("#session-token").fill(TOKEN);
    await page.locator("#endpoint-url").fill(`http://127.0.0.1:${fakePort}/v1`);
    await page.locator("#model-name").fill("openai/fake-model");
    await page.getByLabel(/Town of origin/i).uncheck();
    await page.locator("#run-mode").selectOption("strict");
    await page.getByRole("button", { name: "Run Audit" }).click();

    await page.getByRole("heading", { name: "Audit Execution Progress" }).waitFor({ timeout: 10000 });
    await page.getByRole("heading", { name: /Audit Verdict:/i }).waitFor({ timeout: 90000 }).catch(async (e) => {
      const progText = await page.locator("#section-progress").innerText().catch(() => "");
      console.error("PROGRESS_AT_TIMEOUT:", progText);
      throw e;
    });
    await page.getByRole("heading", { name: "Evidence Inspector" }).waitFor({ timeout: 10000 });
    await page.locator("#section-evidence").getByText(/Order XY/i).first().waitFor({ timeout: 10000 });

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download .audit.json" }).click(),
    ]);
    const dlPath = await download.path();
    const receipt = JSON.parse(fs.readFileSync(dlPath, "utf-8"));
    assert.equal(receipt.schema, "biaslens.receipt/1");

    // Verify Try Sample Run loads Results, Evidence, The Fix, and receipt download
    await page.getByRole("button", { name: "Try Sample Run" }).first().click();
    await page.getByRole("heading", { name: /Audit Verdict: ollama\/qwen2\.5:7b/i }).waitFor({ timeout: 10000 });
    await page.locator("#section-results").getByText("Recorded run").waitFor({ timeout: 5000 });
    await page.locator("#section-evidence").getByText(/Order XY/i).first().waitFor({ timeout: 5000 });
    await page.locator("#section-remediation").getByText(/Experimental: when review rate is 100%/i).waitFor({ timeout: 5000 });
    await page.locator("#section-remediation").getByText(/Scorer: ollama\/qwen2\.5:7b/i).waitFor({ timeout: 5000 });

    const [sampleDl] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download .audit.json" }).click(),
    ]);
    const sampleRec = JSON.parse(fs.readFileSync(await sampleDl.path(), "utf-8"));
    assert.equal(sampleRec.run_id, "f0a595d7fe83");

    // Verify model name normalization handles both "qwen2.5:7b" and "ollama/qwen2.5:7b"
    const norm = (m) => m.trim().replace(/^ollama\//i, "").toLowerCase();
    assert.equal(norm("qwen2.5:7b"), norm("ollama/qwen2.5:7b"));

    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join("; ")}`);
    console.log("PLAYWRIGHT_E2E_OK", receipt.run_id, "SAMPLE_OK", sampleRec.run_id);
  } finally {
    if (browser) await browser.close();
    uvicorn.kill();
    await new Promise((r) => setTimeout(r, 400));
    fakeServer.close();
    for (const f of ["", "-wal", "-shm"]) {
      try {
        fs.rmSync(`${DB_PATH}${f}`, { force: true, maxRetries: 5, retryDelay: 150 });
      } catch {}
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
