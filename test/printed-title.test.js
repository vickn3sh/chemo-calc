import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright-core";
import { diagnosisText, printedFormTitle } from "../js/display.js";
import { REGIMEN_ORDER, REGIMENS, SPEC } from "../js/engine.js";
import { strings } from "../js/strings.js";

const DIAGNOSIS = {
  F01: "Advanced Cervical Carcinoma",
  F02: "Carcinosarcoma",
  F03: "Cervical Carcinoma",
  F04: "Cervical Carcinoma",
  F05: "Cervical Carcinoma",
  F06: "",
  F07: "Epithelial Ovarian Cancer",
  F08: "Epithelial Ovarian Carcinoma / Uterine Papillary Serous Carcinoma",
  F09: "Germ Cell Tumour of the Ovary",
  F12: "Gestational Trophoblastic Disease",
  F13: "Gestational Trophoblastic Diseases",
  F14: "Refractory Epithelial Ovarian Cancer",
  F15: "Refractory Epithelial Ovarian Cancer",
  F17: "Gestational Trophoblastic Diseases (High Risk)",
};

test("the diagnosis is an exact part of the printed title, or absent when the title starts with a drug", () => {
  assert.equal(strings.printedFormLabel, "As printed on the form");
  for (const id of REGIMEN_ORDER) {
    const regimen = REGIMENS[id];
    const full = printedFormTitle(regimen);
    const diagnosis = diagnosisText(regimen);
    assert.equal(diagnosis, DIAGNOSIS[id], id);
    if (id === "F17") {
      assert.equal(diagnosis, "Gestational Trophoblastic Diseases (High Risk)");
      assert.equal(full.includes(diagnosis), false);
      assert.equal(full.startsWith("Gestational Trophoblastic Diseases : EMA-CO Regime (High Risk)"), true);
      for (const word of diagnosis.match(/[A-Za-z]+/g)) assert.equal(full.includes(word), true, word);
      continue;
    }
    if (!diagnosis) {
      assert.equal(full.split("\n").find((line) => line.trim())?.toLowerCase().includes("paclitaxel"), true, id);
      continue;
    }
    for (const part of diagnosis.split(" / ")) assert.equal(full.includes(part), true, `${id}: ${part}`);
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

test("the diagnosis stays at the top and the full printed title is a note after the inputs", { timeout: 180_000 }, async () => {
  assert.equal(REGIMEN_ORDER.length, 14);
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  await page.route("**/sw.js", (route) => route.abort());
  const problems = [];
  const sizes = ["small", "normal", "large", "xlarge"];
  try {
    for (const [width, height] of [
      [390, 844],
      [360, 640],
    ]) {
      await page.setViewportSize({ width, height });
      for (const size of sizes) {
        await page.goto(`${origin}/#/`, { waitUntil: "domcontentloaded" });
        await page.evaluate((value) => localStorage.setItem("hpp-dose-check-font", value), size);
        await page.reload({ waitUntil: "domcontentloaded" });
        for (const id of REGIMEN_ORDER) {
          await page.goto(`${origin}/#/${id.toLowerCase()}`, { waitUntil: "domcontentloaded" });
          await page.locator("#panel-calculator").waitFor();
          const order = await page.evaluate(({ diagnosis, versionLine }) => {
            const panel = document.querySelector("#panel-calculator");
            const subhead = panel.querySelector(".subhead");
            const form = panel.querySelector("form.stack");
            const note = panel.querySelector(".printed-form-note");
            const printed = panel.querySelector(".printed-form-title");
            const controls = [...panel.querySelectorAll("input, .auc button, .ecog button, .reduction .switch")];
            const last = controls.at(-1);
            const afterLast = Boolean(note && last && last.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING);
            const first = panel.firstElementChild;
            const gap = first ? first.getBoundingClientRect().top - panel.getBoundingClientRect().top : 99;
            const topOk = diagnosis
              ? first === subhead && subhead.textContent === diagnosis
              : !subhead && Boolean(first?.textContent?.trim()) && gap < 4;
            const screenText = ["#panel-calculator", "#panel-working", "#panel-notes"]
              .map((selector) => document.querySelector(selector)?.textContent ?? "")
              .join("\n");
            note.scrollIntoView({ block: "end" });
            const barTop = () => document.querySelector(".resultbar").getBoundingClientRect().top;
            const headerBottom = () => document.querySelector(".sticky-top").getBoundingClientRect().bottom;
            let rect = note.getBoundingClientRect();
            if (rect.bottom > barTop() + 1) window.scrollBy(0, rect.bottom - barTop() + 8);
            rect = note.getBoundingClientRect();
            if (rect.top < headerBottom() - 1) window.scrollBy(0, rect.top - headerBottom() - 8);
            rect = note.getBoundingClientRect();
            const clear = rect.height > 0 && rect.top >= headerBottom() - 1 && rect.bottom <= barTop() + 1;
            return {
              topOk,
              formPresent: Boolean(form),
              versionOnScreen: screenText.includes(versionLine),
              label: note?.querySelector(".printed-form-label")?.textContent ?? "",
              printed: printed?.textContent ?? "",
              afterLast,
              clear,
              font: document.documentElement.dataset.font,
            };
          }, { diagnosis: DIAGNOSIS[id], versionLine: strings.versionLine });
          const where = `${id} ${width}x${height} ${size}`;
          if (order.font !== size) problems.push(`${where}: font is ${order.font}`);
          if (!order.topOk) problems.push(`${where}: top is not the diagnosis alone`);
          if (!order.formPresent) problems.push(`${where}: inputs missing`);
          if (order.versionOnScreen) problems.push(`${where}: version line is still on the regimen screen`);
          if (order.label !== strings.printedFormLabel) problems.push(`${where}: note label changed`);
          if (order.printed !== printedFormTitle(REGIMENS[id])) problems.push(`${where}: printed title text changed`);
          if (!order.afterLast) problems.push(`${where}: note is not after the last input`);
          if (!order.clear) problems.push(`${where}: note is not fully above the result bar`);
        }
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/#/about`, { waitUntil: "domcontentloaded" });
    const about = await page.locator("#app").textContent();
    if (!about.includes(SPEC.versionStamp)) problems.push("About does not show the app version");
    const versionCount = about.split(strings.versionLine).length - 1;
    if (versionCount !== 1) problems.push(`About shows the version ${versionCount} times`);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(problems, []);
});
