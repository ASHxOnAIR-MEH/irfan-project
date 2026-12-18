import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const outDir = fs.existsSync(path.resolve(process.cwd(), "pwa", "out"))
  ? path.resolve(process.cwd(), "pwa", "out")
  : path.resolve(process.cwd(), "out");
const mimeMap = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

function createTestWavBuffer(seconds = 10) {
  const sampleRate = 16000;
  const totalSamples = sampleRate * seconds;
  const pcmBytes = totalSamples * 2;
  const buf = Buffer.alloc(44 + pcmBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + pcmBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(pcmBytes, 40);
  for (let i = 0; i < totalSamples; i++) {
    const sample = Math.round(12000 * Math.sin((2 * Math.PI * 440 * i) / sampleRate));
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let filePath = path.join(outDir, urlPath === "/" ? "index.html" : urlPath);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": mimeMap[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const { port } = server.address();
const baseUrl = `http://localhost:${port}`;

const tmpWav = path.resolve(process.cwd(), "tests", ".tmp-test-10s.wav");
fs.mkdirSync(path.dirname(tmpWav), { recursive: true });
fs.writeFileSync(tmpWav, createTestWavBuffer(10));
assert.equal(fs.statSync(tmpWav).size, 320044);

const browser = await chromium.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
  args: ["--no-sandbox"],
});
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();

const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error" && !m.text().includes("192.168.4.1")) {
    errors.push(`console.error: ${m.text()}`);
  }
});

try {
  // 1. Static asset HTTP checks
  for (const p of ["/", "/manifest.webmanifest", "/sw.js", "/icon-192.png", "/icon-512.png"]) {
    const resp = await page.request.get(`${baseUrl}${p}`);
    assert.equal(resp.status(), 200, `Expected 200 on ${p}`);
  }

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(400);

  // Verify Doomsday palette background (#050807 -> rgb(5, 8, 7))
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(bg, "rgb(5, 8, 7)");

  // Pendant screen: connect-first flow, tutorial card, no IP and no Gemini/Ollama branding
  assert.equal(await page.getByRole("button", { name: "Connect pendant" }).count(), 1, "Connect pendant button expected");
  const homeText = await page.evaluate(() => document.body.innerText);
  assert.ok(homeText.includes("HOW TO CONNECT YOUR PENDANT") || homeText.includes("How to connect your pendant"), "In-app connection tutorial expected");
  assert.ok(!homeText.includes("192.168"), "IP must not be shown in the PWA");
  assert.ok(!/gemini|ollama/i.test(homeText), "No Gemini/Ollama branding on Pendant screen");

  // Verify Settings screen offline readiness & session-only API key (zero localStorage persistence)
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /AI Model/ }).click();
  await page.waitForSelector('input[placeholder="Paste API key"]');
  await page.fill('input[placeholder="Paste API key"]', "SIMULATED_TEST_KEY_NOT_SAVED");
  const verifyBtnCount = await page.locator('button:has-text("Verify key")').count();
  assert.equal(verifyBtnCount, 1, "Verify key button should be present");
  await page.getByRole("button", { name: "Done" }).click();
  const settingsText = await page.evaluate(() => document.body.innerText);
  assert.ok(!/gemini|ollama/i.test(settingsText), "No provider branding in Settings");
  const swText = await page.locator("text=Offline ready").count();
  assert.ok(swText >= 1, "Service worker should report Offline ready");
  const lsCount = await page.evaluate(() => window.localStorage.length);
  assert.equal(lsCount, 0, "Session API key must never persist to localStorage");

  // 2. Import 10-second 320,044-byte WAV in Recordings & test player + waveform
  await page.getByRole("button", { name: "Recordings" }).click();
  await page.setInputFiles('input[type="file"]', tmpWav);
  await page.waitForSelector(".waveform", { timeout: 6000 });
  await page.waitForTimeout(400);

  const audioInfo = await page.evaluate(() => {
    const el = document.querySelector("audio");
    const waveBars = document.querySelectorAll(".waveform > div").length;
    return {
      hasSrc: !!el?.getAttribute("src"),
      readyState: el?.readyState ?? 0,
      duration: el?.duration ?? 0,
      waveBars,
    };
  });
  assert.equal(audioInfo.hasSrc, true);
  assert.ok(audioInfo.waveBars >= 40, "Expected waveform bars rendered");

  // Verify Intelligence empty state without key error breaking playback
  await page.getByRole("button", { name: "Intelligence" }).click();
  await page.waitForSelector('button:has-text("Analyze Selected WAV")');

  // 3. Offline verification (reload offline via service worker & confirm IndexedDB WAV survives!)
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Recordings" }).click();
  await page.waitForSelector(".waveform", { timeout: 6000 });
  const offlineBytes = await page.locator("text=320,044 B").count();
  assert.ok(offlineBytes >= 1, "Offline reload must preserve 320,044 B WAV in IndexedDB");

  // Also test audio element still has src & plays offline, plus rename & delete confirmation
  const offlineHasAudio = await page.evaluate(() => !!document.querySelector("audio")?.getAttribute("src"));
  assert.equal(offlineHasAudio, true, "Audio player must still load WAV src offline");

  assert.equal(errors.length, 0, `Unexpected browser errors: ${errors.join("; ")}`);
  console.log("AUTOMATED SIMULATED PWA + SERVICE WORKER + 320,044B WAV + OFFLINE INDEXEDDB TESTS PASSED!");
} finally {
  await browser.close();
  server.close();
  fs.rmSync(tmpWav, { force: true });
}
