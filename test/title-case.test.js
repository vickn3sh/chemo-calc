import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright-core";
import { sentenceCasePrinted, titleCasePrinted } from "../js/display.js";
import { REGIMEN_ORDER, REGIMENS } from "../js/engine.js";
import { strings } from "../js/strings.js";

const PAC_CARBO_TITLE = [
  "Epithelial Ovarian Carcinoma",
  "Paclitaxel (3 Hours)",
  "Carboplatin Regime",
  "",
  "Uterine Papillary Serous Carcinoma",
  "Paclitaxel (3 Hours)",
  "Carboplatin Regime",
].join("\n");

const PRINTED = {
  F01: "Advanced Cervical Carcinoma\nCisplatinum single agent",
  F02: "Carcinosarcoma\nDoxorubicin IVB-Cisplatin Regime",
  F03: "Cervical Carcinoma\nPaclitaxel(24 hours)\nCisplatin(75mg/m2) Regime",
  F04: "Cervical Carcinoma\nPaclitaxel(24 hours)\nCisplatin 100mg Regime",
  F05: "Cervical Carcinoma\nMitomycin C\n5-Fluorouracil Regime",
  F06: "Dose Dense Weekly Paclitaxel (1 Hour)\n3-Weekly Carboplatin Regime",
  F07: "Epithelial Ovarian Cancer\nCarboplatin regimen",
  F08: "Epithelial Ovarian Carcinoma / Uterine Papillary Serous Carcinoma",
  F09: "Germ Cell Tumour of the Ovary\nBleomycin\nEtoposide\nCisplatin (BEP) Regime",
  F12: "Gestational Trophoblastic Disease\nMethotrexate and Folinic Acid Regime",
  F13: "Gestational Trophoblastic Diseases\nEtoposide\nMethotrexate\nD-Actinomycin (EMA)",
  F14: "Refractory Epithelial Ovarian Cancer\nGemcitabine Regimen",
  F15: "Refractory Epithelial Ovarian Cancer\nGemcitabine\nCarboplatin Regimen (For A)",
  F17: "Gestational Trophoblastic Diseases : EMA-CO Regime (High Risk)\nEtoposide\nMethotrexate\nD-Actinomycin (EMA)\nCyclophosphamide\nVincristine (CO)",
};

test("printed titles use Title Case and keep the printed line structure", () => {
  assert.equal(titleCasePrinted(REGIMENS.F08.sourceDetail), PAC_CARBO_TITLE);
  assert.equal(
    sentenceCasePrinted(REGIMENS.F04.reference[0]),
    "IV paclitaxel ......mg (135mg/m²) in 500 ml N/S over 24 hours (to use non PVC infusion set)",
  );
  for (const id of REGIMEN_ORDER) {
    for (const line of REGIMENS[id].reference) {
      const shown = sentenceCasePrinted(line);
      assert.equal(shown.includes("Use Non"), false, shown);
      assert.equal(shown.includes("Infusion Set"), false, shown);
    }
  }
  assert.equal(strings.resultTitle, "Result for Checking");
  assert.equal(strings.decidedTitle, "Decided for This Build");
  assert.equal(strings.notInVersionTitle, "Not in This Version");
  for (const id of REGIMEN_ORDER) {
    assert.equal(titleCasePrinted(REGIMENS[id].indication), PRINTED[id], id);
  }
});

const root = fileURLToPath(new URL("..", import.meta.url));
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

function startServer() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
      const path = rel === "" || rel.endsWith("/") ? `${rel}index.html` : rel;
      if (path.split("/").includes("..")) {
        res.writeHead(403);
        res.end();
        return;
      }
      const body = await readFile(join(root, path));
      res.writeHead(200, {
        "content-type": types[extname(path)] || "application/octet-stream",
        "cache-control": "no-store",
      });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

test("no visible word of 4 or more letters is fully uppercase, except allowed acronyms", { timeout: 180_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route("**/sw.js", (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem("hpp-dose-check-font", "normal"));
  const problems = [];
  const uppercaseTokens = () =>
    page.evaluate(() => {
      const allowed = new Set(["ECOG", "EMA-CO", "HPP", "AUC", "IV", "GTD", "MTX", "BEP", "MMC", "5-FU", "CO", "IVB", "PVC", "ANC", "BSA"]);
      const found = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const el = node.parentElement;
        if (!el) continue;
        let hidden = false;
        for (let current = el; current && current.nodeType === 1; current = current.parentElement) {
          const style = getComputedStyle(current);
          if (style.display === "none" || style.visibility === "hidden") {
            hidden = true;
            break;
          }
        }
        if (hidden) continue;
        let text = node.textContent ?? "";
        if (getComputedStyle(el).textTransform === "uppercase") text = text.toUpperCase();
        for (const token of text.match(/[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*/g) ?? []) {
          const letters = token.replace(/[^A-Za-z]/g, "");
          if (letters.length < 4) continue;
          if (letters !== letters.toUpperCase()) continue;
          if (allowed.has(token)) continue;
          found.push(token);
        }
      }
      return found;
    });
  try {
    for (const route of ["#/", "#/about", "#/settings"]) {
      await page.goto(`${origin}/${route}`, { waitUntil: "domcontentloaded" });
      await page.locator("#app").waitFor();
      const found = await uppercaseTokens();
      if (found.length) problems.push(`${route}: ${found.join(", ")}`);
    }
    for (const id of REGIMEN_ORDER) {
      await page.goto(`${origin}/#/${id.toLowerCase()}`, { waitUntil: "domcontentloaded" });
      await page.locator("#panel-calculator").waitFor();
      await page.evaluate(() => {
        const set = (field, value) => {
          const input = document.getElementById(field);
          if (!input) return;
          input.value = value;
          input.dispatchEvent(new Event("input", { bubbles: true }));
        };
        set("height", "160");
        set("weight", "60");
        set("age", "50");
        set("creatinine", "70");
        document.querySelector(".ecog button")?.click();
        document.querySelector(".instructions-toggle")?.click();
      });
      for (const tab of ["calculator", "working", "notes"]) {
        await page.locator(`#app [data-panel="${tab}"]`).click();
        const found = await uppercaseTokens();
        if (found.length) problems.push(`${id} ${tab}: ${found.join(", ")}`);
      }
      if (id === "F08") {
        const printed = await page.locator(".printed-form-title").textContent();
        assert.equal(printed, PAC_CARBO_TITLE);
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(problems, []);
});
