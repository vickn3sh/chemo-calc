import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright-core";
import { REGIMEN_ORDER } from "../js/engine.js";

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

async function openRegimen(page, origin, id) {
  await page.goto(`${origin}/#/${id}`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => document.fonts.ready);
  await page.locator(".reduction .field-label").waitFor();
  await page.evaluate(() => {
    const set = (fieldId, value) => {
      const el = document.getElementById(fieldId);
      if (!el) return;
      el.focus();
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    set("height", "180");
    set("weight", "100");
    set("age", "40");
    set("creatinine", "70");
    document.querySelector(".ecog button")?.click();
  });
}

test("the 20% reduction heading stays above the result bar at phone sizes", { timeout: 120_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  await page.route("**/sw.js", (route) => route.abort());
  const hidden = [];
  try {
    for (const [width, height] of [
      [390, 844],
      [360, 640],
    ]) {
      await page.setViewportSize({ width, height });
      for (const id of REGIMEN_ORDER) {
        await openRegimen(page, `http://127.0.0.1:${port}`, id);
        const clearance = await page.evaluate(() => {
          const label = document.querySelector(".reduction .field-label").getBoundingClientRect();
          const barTop = document.querySelector(".resultbar").getBoundingClientRect().top;
          return barTop - label.bottom;
        });
        if (clearance < -1) hidden.push(`${id} ${width}x${height} heading ${Math.round(clearance)}px under the bar`);
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(hidden, []);
});

test("every drug line and cap note can be scrolled into the result bar", { timeout: 120_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  await page.route("**/sw.js", (route) => route.abort());
  const failures = [];
  try {
    for (const [width, height] of [
      [390, 844],
      [360, 640],
    ]) {
      await page.setViewportSize({ width, height });
      for (const id of REGIMEN_ORDER) {
        await openRegimen(page, `http://127.0.0.1:${port}`, id);
        const nextSwitch = await page.evaluate(() => {
          const problems = [];
          const switches = [...document.querySelectorAll(".reduction .switch")];
          for (let i = 0; i < switches.length; i += 1) {
            const box = switches[i].querySelector("input");
            if (!box.checked) box.click();
            const next = switches[i + 1];
            if (!next) continue;
            const rect = next.getBoundingClientRect();
            const barTop = document.querySelector(".resultbar").getBoundingClientRect().top;
            const headerBottom = document.querySelector(".sticky-top")?.getBoundingClientRect().bottom ?? 0;
            const name = (next.innerText || "").replace(/\s+/g, " ").slice(0, 48);
            if (rect.height <= 0 || rect.top < headerBottom - 1 || rect.bottom > barTop + 1) {
              problems.push(
                `next switch not clear: ${name} top ${Math.round(rect.top)} bottom ${Math.round(rect.bottom)} bar ${Math.round(barTop)} header ${Math.round(headerBottom)}`,
              );
            }
          }
          document.querySelector(".auc button:last-child")?.click();
          return problems;
        });
        for (const problem of nextSwitch) failures.push(`${id} ${width}x${height}: ${problem}`);
        const report = await page.evaluate((viewportHeight) => {
          const problems = [];
          const scroller = document.querySelector(".result-scroll");
          const maxHeight = parseFloat(getComputedStyle(scroller).maxHeight);
          if (Math.abs(maxHeight - viewportHeight * 0.34) > 2) {
            problems.push(`result list max-height is ${maxHeight}px, expected 34vh`);
          }
          const items = [...scroller.querySelectorAll(".result-line, .result-cap, .result-note")];
          if (!scroller.querySelector(".result-line")) problems.push("no drug line");
          if (document.getElementById("height") && !scroller.querySelector(".result-cap")) problems.push("no cap note");
          if (!scroller.querySelector(".result-note")) problems.push("no 20% reduction note");
          for (const el of items) {
            el.scrollIntoView({ block: "nearest" });
            const item = el.getBoundingClientRect();
            const port = scroller.getBoundingClientRect();
            const inside = item.height > 0 && item.top >= port.top - 1 && item.bottom <= port.bottom + 1;
            if (!inside) {
              problems.push(`${el.className} not fully in the result list: ${(el.innerText || "").replace(/\s+/g, " ").slice(0, 60)}`);
            }
          }
          const bar = () => document.querySelector(".resultbar").getBoundingClientRect();
          const header = () => document.querySelector(".sticky-top")?.getBoundingClientRect().bottom ?? 0;
          for (const el of document.querySelectorAll(".reduction .switch, .auc button")) {
            el.scrollIntoView({ block: "nearest" });
            let rect = el.getBoundingClientRect();
            if (rect.bottom > bar().top + 1) window.scrollBy(0, rect.bottom - bar().top + 2);
            rect = el.getBoundingClientRect();
            if (rect.top < header() - 1) window.scrollBy(0, rect.top - header() - 2);
            rect = el.getBoundingClientRect();
            const clear = rect.height > 0 && rect.top >= header() - 1 && rect.bottom <= bar().top + 1;
            if (!clear) {
              problems.push(`${el.innerText.replace(/\s+/g, " ").slice(0, 40)} stays behind the bar`);
            }
          }
          return problems;
        }, height);
        for (const problem of report) failures.push(`${id} ${width}x${height}: ${problem}`);
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(failures, []);
});
