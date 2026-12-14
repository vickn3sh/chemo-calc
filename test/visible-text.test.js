import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright-core";
import { REGIMEN_ORDER } from "../js/engine.js";

const FORM_CODE = /\bF\d{2}\b/;
const DECISION_CODE = /(?<![A-Za-z0-9-])D\d{1,2}(?!\d|\.)/;

test("the visible-code scan does not treat day labels or drug names as codes", () => {
  for (const sample of ["Day 1", "Day 15", "Days 1, 8 and 15", "D-ACTINOMYCIN", "Actinomycin-D0.5 mg", "Folinic acid", "50 mg"]) {
    assert.equal(FORM_CODE.test(sample), false, sample);
    assert.equal(DECISION_CODE.test(sample), false, sample);
  }
  assert.equal(FORM_CODE.test("F08"), true);
  assert.equal(DECISION_CODE.test("D24"), true);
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

function hits(text) {
  const found = [];
  for (const pattern of [FORM_CODE, DECISION_CODE]) {
    const flags = new RegExp(pattern.source, "g");
    for (const match of text.matchAll(flags)) {
      const at = match.index ?? 0;
      found.push(text.slice(Math.max(0, at - 40), at + 40).replace(/\s+/g, " "));
    }
  }
  return found;
}

test("rendered regimens show no form codes or decision codes", { timeout: 120_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  await page.route("**/sw.js", (route) => route.abort());
  const failures = [];
  const read = () =>
    page.evaluate(() =>
      ["#banner", "#header", "#app", "#dock"].map((selector) => document.querySelector(selector)?.textContent ?? "").join("\n"),
    );
  const fill = (height, weight, age, creatinine, auc) =>
    page.evaluate(
      ({ height, weight, age, creatinine, auc }) => {
        const set = (id, value) => {
          const el = document.getElementById(id);
          if (!el) return;
          el.focus();
          el.value = value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        };
        set("height", height);
        set("weight", weight);
        set("age", age);
        set("creatinine", creatinine);
        document.querySelector(".ecog button")?.click();
        const aucButtons = [...document.querySelectorAll(".auc button")];
        aucButtons[auc - 1]?.click();
        for (const box of document.querySelectorAll(".reduction input[type=checkbox]")) {
          if (!box.checked) box.click();
        }
      },
      { height, weight, age, creatinine, auc },
    );
  try {
    await page.goto(`${origin}/#/`, { waitUntil: "domcontentloaded" });
    failures.push(...hits(await read()).map((hit) => `home: ${hit}`));
    await page.goto(`${origin}/#/about`, { waitUntil: "domcontentloaded" });
    failures.push(...hits(await read()).map((hit) => `about: ${hit}`));
    const aboutKicker = await page.locator("#app .kicker").innerText();
    if (aboutKicker !== "Department of O&G") failures.push(`about kicker: ${aboutKicker}`);
    await page.goto(`${origin}/#/settings`, { waitUntil: "domcontentloaded" });
    failures.push(...hits(await read()).map((hit) => `settings: ${hit}`));
    for (const id of REGIMEN_ORDER) {
      await page.goto(`${origin}/#/${id}`, { waitUntil: "domcontentloaded" });
      await page.locator(".reduction .field-label").waitFor();
      for (const row of [
        ["180", "100", "16", "121", 1],
        ["160", "60", "91", "80", 6],
        ["100", "25", "16", "40", 5],
      ]) {
        await fill(...row);
        failures.push(...hits(await read()).map((hit) => `${id}: ${hit}`));
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(failures, []);
});

test("a stale F16 link opens Paclitaxel / Carboplatin and favorites starts empty", { timeout: 60_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  await page.route("**/sw.js", (route) => route.abort());
  try {
    await page.goto(`${origin}/#/f16`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(/#\/f08$/i);
    assert.equal(await page.locator(".header-title").innerText(), "Paclitaxel / Carboplatin");
    await page.goto(`${origin}/#/F16`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(/#\/f08$/i);
    await page.goto(`${origin}/#/`, { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: "Favorites" }).click();
    assert.equal(await page.locator(".empty").innerText(), "No starred regimens.");
    await page.locator(".home-tabs [data-home-tab='all']").click();
    await page.locator(".row").filter({ has: page.locator(".row-title", { hasText: /^Cisplatin$/ }) }).locator(".star").click();
    await page.getByRole("tab", { name: "Favorites" }).click();
    assert.deepEqual(await page.locator(".row-title").allInnerTexts(), ["Cisplatin"]);
    await page.getByRole("tab", { name: "Ovary" }).click();
    assert.deepEqual(await page.locator(".row-title").allInnerTexts(), [
      "Paclitaxel / Carboplatin",
      "Gemcitabine / Carboplatin",
      "Dose-dense weekly Paclitaxel",
      "BEP",
      "Carboplatin",
      "Gemcitabine",
    ]);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
