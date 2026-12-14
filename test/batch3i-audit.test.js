import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright-core";
import { BUILD } from "../js/build.js";
import { moreLinesBelow } from "../js/strings.js";

const root = fileURLToPath(new URL("..", import.meta.url));

function assetPath(spec) {
  const clean = spec.split("#")[0].split("?")[0].trim();
  if (!clean || /^(?:https?:|\/\/|data:|mailto:|#)/.test(clean)) return null;
  const rel = clean.replace(/^\.\//, "").replace(/^\//, "");
  return rel ? `./${rel}` : "./";
}

function walkAssets() {
  const found = new Set();
  const queue = ["index.html"];
  const seen = new Set();
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const text = readFileSync(join(root, file), "utf8");
    const specs = [];
    if (file.endsWith(".html")) {
      for (const match of text.matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/g)) specs.push(match[1]);
    } else if (file.endsWith(".css")) {
      for (const match of text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) specs.push(match[1]);
    } else if (file.endsWith(".js")) {
      for (const match of text.matchAll(/from\s+["'](\.[^"']+)["']/g)) specs.push(match[1]);
      for (const match of text.matchAll(/import\s+["'](\.[^"']+)["']/g)) specs.push(match[1]);
    } else if (file.endsWith(".webmanifest")) {
      const manifest = JSON.parse(text);
      for (const icon of manifest.icons || []) specs.push(icon.src);
    }
    for (const spec of specs) {
      const resolved = spec.startsWith(".")
        ? normalize(join(dirname(file), spec)).replaceAll("\\", "/")
        : spec.replace(/^\//, "");
      const asset = assetPath(resolved);
      if (!asset || asset === "./") continue;
      found.add(asset);
      const next = asset.slice(2);
      if (/\.(?:html|css|js|webmanifest)$/.test(next)) queue.push(next);
    }
  }
  return found;
}

test("the precache lists every local asset the page and its modules use", () => {
  const worker = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  const listed = new Set([...worker.matchAll(/"(\.\/[^"]*)"/g)].map((match) => match[1]));
  const needed = walkAssets();
  const missing = [...needed].filter((asset) => !listed.has(asset));
  assert.deepEqual(missing, []);
  assert.equal(listed.has("./js/logo.js"), true);
  assert.equal(listed.has("./icon.svg"), true);
  assert.equal(listed.has("./icons/icon-192.png"), true);
  assert.equal(listed.has("./icons/icon-512.png"), true);
  assert.equal(listed.has("./icons/apple-touch-icon.png"), true);
  assert.equal(BUILD.cache, "hpp-dose-check-v29");
  assert.match(worker, /hpp-dose-check-v29/);
});

function startServer() {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".woff2": "font/woff2",
    ".webmanifest": "application/manifest+json",
  };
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

test("a fresh install still renders offline on the second load", { timeout: 60_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  try {
    await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(async (cacheName) => {
      const ready = await navigator.serviceWorker.ready;
      if (!ready.active) return false;
      const names = await caches.keys();
      if (!names.includes(cacheName)) return false;
      const keys = await (await caches.open(cacheName)).keys();
      return keys.some((request) => request.url.endsWith("/js/logo.js"));
    }, BUILD.cache);
    await page.context().setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".row-title").first().waitFor();
    const titles = await page.locator(".row-title").allInnerTexts();
    assert.equal(titles.length, 14);
    await page.goto(`${origin}/#/f08`, { waitUntil: "domcontentloaded" });
    await page.locator("#height").waitFor();
    assert.equal(await page.locator(".header-title").innerText(), "Paclitaxel / Carboplatin");
  } finally {
    await page.context().setOffline(false);
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("hidden cap and reduction lines are named, and the small fixes hold", { timeout: 60_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route("**/sw.js", (route) => route.abort());
  try {
    await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => localStorage.setItem("hpp-dose-check-font", "xlarge"));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.goto(`${origin}/#/f08`, { waitUntil: "domcontentloaded" });
    await page.locator("#height").waitFor();
    await page.evaluate(() => {
      const set = (id, value) => {
        const input = document.getElementById(id);
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      set("height", "180");
      set("weight", "100");
      set("age", "55");
      set("creatinine", "70");
    });
    await page.locator(".auc button", { hasText: /^7$/ }).click();
    for (const box of await page.locator(".reduction input").all()) await box.check();
    const cue = await page.evaluate(() => {
      const scroller = document.querySelector(".result-scroll");
      const port = scroller.getBoundingClientRect();
      const hiddenOf = (selector) =>
        [...scroller.querySelectorAll(selector)].filter((node) => {
          const rect = node.getBoundingClientRect();
          return rect.height > 0 && rect.bottom > port.bottom + 1;
        }).length;
      const cueNode = document.querySelector(".result-more");
      return {
        drugs: hiddenOf(".result-line"),
        facts: hiddenOf(".result-facts"),
        caps: hiddenOf(".result-cap"),
        notes: hiddenOf(".result-note"),
        text: cueNode.textContent,
        shown: !cueNode.classList.contains("is-hidden"),
      };
    });
    assert.ok(cue.caps > 0, "a cap note sits below the fold");
    assert.ok(cue.notes > 0, "the reduction line sits below the fold");
    assert.equal(cue.shown, true);
    assert.equal(cue.text, moreLinesBelow(cue.drugs + cue.facts + cue.caps + cue.notes));
    assert.match(cue.text, /more lines below/);
    await page.evaluate(() => {
      document.documentElement.dataset.font = "small";
    });
    const tagSize = await page.locator(".dose-tag").first().evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
    assert.ok(tagSize >= 11, `tag text is ${tagSize}px`);

    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto(`${origin}/#/`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => localStorage.setItem("hpp-dose-check-font", "xlarge"));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".search input").waitFor();
    await page.waitForFunction(
      () => document.querySelector(".search input")?.placeholder === "Search regimens",
    );
    const tight = await page.evaluate(() => {
      const input = document.querySelector(".search input");
      const probe = document.createElement("span");
      probe.textContent = input.placeholder;
      const style = getComputedStyle(input);
      probe.style.cssText = `position:absolute;left:-9999px;white-space:nowrap;font:${style.font}`;
      document.body.append(probe);
      const needed = probe.getBoundingClientRect().width;
      probe.remove();
      return needed <= input.clientWidth + 1;
    });
    assert.equal(tight, true);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => localStorage.setItem("hpp-dose-check-font", "normal"));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".search input").waitFor();
    await page.waitForFunction(
      () => document.querySelector(".search input")?.placeholder === "Search chemotherapy regimens",
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
