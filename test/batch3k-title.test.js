import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright-core";
import { displayTitle, homeListOrder, homeSubtitle, printedFormTitle } from "../js/display.js";
import { FORMULAS, REGIMEN_ORDER, REGIMENS } from "../js/engine.js";

const DISPLAY = "Dose-dense weekly Paclitaxel";
const ENGINE = "Dose-dense weekly Paclitaxel / 3-weekly Carboplatin";
const SUBTITLE = "Weekly paclitaxel (1 hour) / 3-weekly carboplatin";
const PRINTED = "Dose Dense Weekly Paclitaxel (1 Hour)\n3-Weekly Carboplatin Regime";

test("Dose-dense keeps its engine title and uses a shorter display title", () => {
  assert.equal(REGIMENS.F06.title, ENGINE);
  assert.equal(displayTitle(REGIMENS.F06), DISPLAY);
  assert.equal(displayTitle(REGIMENS.F08), REGIMENS.F08.title);
  assert.equal(homeSubtitle("F06"), SUBTITLE);
  assert.equal(printedFormTitle(REGIMENS.F06), PRINTED);
  const ordered = homeListOrder(REGIMEN_ORDER.map((id) => REGIMENS[id]));
  assert.equal(ordered[2].id, "F06");
  assert.equal(displayTitle(ordered[2]), DISPLAY);
  const sources = FORMULAS.map((formula) => `${formula.source}\n${formula.rules}`).join("\n");
  assert.equal(sources.includes(ENGINE), true);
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
      const body = await readFile(join(root, path));
      res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream" });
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

test("the Dose-dense display title is shortened and the printed note is not", { timeout: 60_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route("**/sw.js", (route) => route.abort());
  try {
    await page.goto(`${origin}/#/`, { waitUntil: "domcontentloaded" });
    const titles = await page.locator(".row-title").allInnerTexts();
    assert.equal(titles[2], DISPLAY);
    const row = page.locator(".row").nth(2);
    assert.equal(await row.locator(".row-desc").innerText(), SUBTITLE);
    await row.locator(".star").click();
    await page.getByRole("tab", { name: "Favorites" }).click();
    assert.deepEqual(await page.locator(".row-title").allInnerTexts(), [DISPLAY]);
    await page.locator(".home-tabs [data-home-tab='all']").click();
    for (const query of ["carboplatin", "3-weekly"]) {
      await page.locator(".search input").fill(query);
      const found = await page.locator(".row-title").allInnerTexts();
      assert.equal(found.includes(DISPLAY), true, query);
    }
    await page.locator(".search input").fill("");
    await page.goto(`${origin}/#/f06`, { waitUntil: "domcontentloaded" });
    assert.equal(await page.locator(".header-title").innerText(), DISPLAY);
    assert.equal((await page.locator(".printed-form-title").innerText()).replace(/\s+/g, " "), PRINTED.replace(/\n/g, " "));
    await page.goto(`${origin}/#/about`, { waitUntil: "domcontentloaded" });
    const headings = await page.locator("h3").allInnerTexts();
    assert.equal(headings.includes(DISPLAY), true);
    assert.equal(headings.includes(ENGINE), false);
    const about = await page.locator("#app").innerText();
    assert.equal(about.includes(ENGINE), true);
    const href = await page.locator(".report-problem").getAttribute("href");
    const body = decodeURIComponent(href.split("body=")[1]);
    assert.match(body, new RegExp(`Regimen: ${DISPLAY}`));
    assert.equal(body.includes("3-weekly Carboplatin"), false);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
