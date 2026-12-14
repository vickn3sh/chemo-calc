import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright-core";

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
const BANNER = "Not for prescription. For counter-checking calculations. Verify against the current HPP protocol.";
const FONT_SIZES = ["small", "normal", "large", "xlarge"];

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

async function bannerState(page) {
  return page.evaluate(() => {
    const banner = document.querySelector("#banner");
    const range = document.createRange();
    range.selectNodeContents(banner);
    const tops = [...range.getClientRects()].map((rect) => Math.round(rect.top));
    return {
      lines: new Set(tops).size,
      text: banner.textContent.replace(/\s+/g, " ").trim(),
    };
  });
}

test("the safety banner is exactly two lines on small phones", { timeout: 60_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  await page.route("**/sw.js", (route) => route.abort());
  try {
    for (const [width, height] of [
      [360, 640],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${port}/#/`, { waitUntil: "domcontentloaded" });
      const state = await bannerState(page);
      assert.equal(state.text, BANNER, `${width}x${height}`);
      assert.equal(state.lines, 2, `${width}x${height} lines ${state.lines}`);
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("favorites persist, ignore stale ids, and survive new patient", { timeout: 60_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  await page.route("**/sw.js", (route) => route.abort());
  try {
    await page.goto(`${origin}/#/`, { waitUntil: "domcontentloaded" });
    await page.locator(".row").filter({ has: page.locator(".row-title", { hasText: /^Cisplatin$/ }) }).locator(".star").click();
    const stored = await page.evaluate(() => localStorage.getItem("hpp-dose-check-favorites"));
    assert.deepEqual(JSON.parse(stored), ["F01"]);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: "Favorites" }).click();
    assert.deepEqual(await page.locator(".row-title").allInnerTexts(), ["Cisplatin"]);

    await page.evaluate(() => {
      localStorage.setItem("hpp-dose-check-favorites", JSON.stringify(["f16", "nope", "F08", "F01", "F16"]));
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: "Favorites" }).click();
    assert.deepEqual(await page.locator(".row-title").allInnerTexts(), ["Paclitaxel / Carboplatin", "Cisplatin"]);

    await page.goto(`${origin}/#/f08`, { waitUntil: "domcontentloaded" });
    await page.locator("#height").fill("160");
    await page.locator("#weight").fill("60");
    await page.locator("#age").fill("40");
    await page.locator("#creatinine").fill("70");
    await page.locator(".new-patient").click();
    assert.equal(await page.locator("#height").inputValue(), "");
    const afterClear = await page.evaluate(() => localStorage.getItem("hpp-dose-check-favorites"));
    assert.deepEqual(JSON.parse(afterClear), ["F08", "F01"]);
    const keys = await page.evaluate(() => Object.keys(localStorage));
    assert.deepEqual(keys.filter((key) => !["hpp-dose-check-favorites", "hpp-dose-check-font"].includes(key)), []);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("text size persists and keeps the banner, result bar, and controls usable", { timeout: 180_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  await page.route("**/sw.js", (route) => route.abort());
  const problems = [];
  try {
    for (const [width, height] of [
      [360, 640],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      for (const size of FONT_SIZES) {
        await page.goto(`${origin}/#/settings`, { waitUntil: "domcontentloaded" });
        const label = { small: "Small", normal: "Normal", large: "Large", xlarge: "Extra large" }[size];
        await page.getByRole("radio", { name: label, exact: true }).click();
        const stored = await page.evaluate(() => localStorage.getItem("hpp-dose-check-font"));
        if (stored !== size) problems.push(`${size} stored ${stored}`);
        await page.reload({ waitUntil: "domcontentloaded" });
        const applied = await page.evaluate(() => document.documentElement.dataset.font);
        if (applied !== size) problems.push(`${size} applied ${applied} at ${width}`);
        const banner = await bannerState(page);
        if (banner.lines !== 2 || banner.text !== BANNER) {
          problems.push(`banner ${width}x${height} ${size}: ${banner.lines} lines`);
        }
        await page.goto(`${origin}/#/f17`, { waitUntil: "domcontentloaded" });
        await page.evaluate(() => {
          const set = (id, value) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.focus();
            el.value = value;
            el.dispatchEvent(new Event("input", { bubbles: true }));
          };
          set("height", "180");
          set("weight", "100");
          set("age", "40");
          document.querySelector(".reduction input")?.click();
        });
        const layout = await page.evaluate((viewportHeight) => {
          const issues = [];
          const scroller = document.querySelector(".result-scroll");
          const maxHeight = parseFloat(getComputedStyle(scroller).maxHeight);
          if (Math.abs(maxHeight - viewportHeight * 0.34) > 2) {
            issues.push(`result list max-height ${maxHeight}px`);
          }
          const bar = () => document.querySelector(".resultbar").getBoundingClientRect();
          const header = () => document.querySelector(".sticky-top")?.getBoundingClientRect().bottom ?? 0;
          for (const el of document.querySelectorAll(".result-line, .result-cap, .result-note, input, .reduction .switch, .auc button, .settings-link, .new-patient")) {
            el.scrollIntoView({ block: "nearest" });
            let rect = el.getBoundingClientRect();
            if (el.classList.contains("settings-link") || el.classList.contains("new-patient")) {
              if (rect.height <= 0 || rect.top < -1 || rect.bottom > window.innerHeight + 1) {
                issues.push(`control covered: ${(el.innerText || el.className).toString().replace(/\s+/g, " ").slice(0, 40)}`);
              }
              continue;
            }
            const scrollerNow = el.closest(".result-scroll");
            if (scrollerNow) {
              const port = scrollerNow.getBoundingClientRect();
              if (rect.height <= 0 || rect.top < port.top - 1 || rect.bottom > port.bottom + 1) {
                issues.push(`result item covered: ${(el.innerText || el.id || el.className).toString().replace(/\s+/g, " ").slice(0, 40)}`);
              }
              continue;
            }
            if (rect.bottom > bar().top + 1) window.scrollBy(0, rect.bottom - bar().top + 4);
            rect = el.getBoundingClientRect();
            if (rect.top < header() - 1) window.scrollBy(0, rect.top - header() - 4);
            rect = el.getBoundingClientRect();
            if (rect.height <= 0 || rect.top < header() - 1 || rect.bottom > bar().top + 1) {
              issues.push(`control covered: ${(el.innerText || el.id || el.className).toString().replace(/\s+/g, " ").slice(0, 40)}`);
            }
          }
          return issues;
        }, height);
        for (const issue of layout) problems.push(`${width}x${height} ${size}: ${issue}`);
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(problems, []);
});
