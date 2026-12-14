import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright-core";
import { BUILD } from "../js/build.js";
import { KALYX_LOTUS_PATH } from "../js/logo.js";
import { strings } from "../js/strings.js";

const root = fileURLToPath(new URL("..", import.meta.url));

test("Kalyx name, icons, and banner lines stay in their places", () => {
  const manifest = JSON.parse(readFileSync(new URL("../manifest.webmanifest", import.meta.url), "utf8"));
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const icon = readFileSync(new URL("../icon.svg", import.meta.url), "utf8");
  assert.equal(manifest.name, "Kalyx");
  assert.equal(manifest.short_name, "Kalyx");
  for (const size of ["192x192", "512x512"]) {
    const entry = manifest.icons.find((item) => item.sizes === size);
    assert.ok(entry, size);
    assert.match(entry.purpose, /maskable/);
  }
  assert.equal(html.match(/<title>([^<]*)<\/title>/)[1], "Kalyx");
  assert.match(html, /Not for prescription\. For counter-checking calculations\./);
  assert.match(html, /Verify against the current HPP protocol\./);
  assert.equal(strings.kicker, "Gynae-Oncology · Department of O&G · Hospital Pulau Pinang");
  assert.equal(strings.banner, "Not for prescription. For counter-checking calculations. Verify against the current HPP protocol.");
  assert.equal(strings.aboutTitle, "Kalyx");
  assert.equal(strings.aboutKicker, "Department of O&G");
  assert.equal(BUILD.version, "0.4.0");
  assert.equal(BUILD.date, "14 Dec 2026");
  assert.equal(BUILD.cache, "hpp-dose-check-v29");
  assert.equal(icon.includes(KALYX_LOTUS_PATH), true);
  assert.match(icon, /fill="#ffffff"/);
});

async function halfMismatch(browser, markup) {
  const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 });
  try {
    const sized = markup.replace("<svg ", '<svg width="512" height="512" ');
    await page.setContent(`<!doctype html><body style="margin:0">${sized}</body>`);
    return await page.evaluate(async () => {
      const svg = document.querySelector("svg");
      const xml = new XMLSerializer().serializeToString(svg);
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error("svg image failed"));
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
      });
      const size = 512;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      canvas.getContext("2d").drawImage(img, 0, 0, size, size);
      const data = canvas.getContext("2d").getImageData(0, 0, size, size).data;
      let diff = 0;
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size / 2; x += 1) {
          const i = (y * size + x) * 4;
          const j = (y * size + (size - 1 - x)) * 4;
          const distance = Math.abs(data[i] - data[j]) + Math.abs(data[i + 1] - data[j + 1]) + Math.abs(data[i + 2] - data[j + 2]);
          if (distance > 12) diff += 1;
        }
      }
      return diff / (size * (size / 2));
    });
  } finally {
    await page.close();
  }
}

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
      const body = await readFile(join(root, path));
      res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream", "cache-control": "no-store" });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

test("the nav mark is decorative and the About heading is Kalyx", { timeout: 60_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route("**/sw.js", (route) => route.abort());
  try {
    await page.goto(`${origin}/#/`, { waitUntil: "domcontentloaded" });
    assert.equal(await page.title(), "Kalyx");
    const banner = (await page.locator("#banner").innerText()).replace(/\s+/g, " ");
    assert.equal(banner, "Not for prescription. For counter-checking calculations. Verify against the current HPP protocol.");
    assert.equal(await page.locator(".kicker").innerText(), strings.kicker);
    const mark = page.locator(".nav-mark");
    assert.equal(await mark.getAttribute("aria-hidden"), "true");
    assert.equal(await mark.getAttribute("tabindex"), null);
    const tag = await mark.evaluate((node) => node.tagName);
    assert.equal(tag, "svg");
    const parentTag = await mark.evaluate((node) => node.parentElement.tagName);
    assert.equal(parentTag, "SPAN");
    const iconMismatch = await halfMismatch(browser, await page.evaluate(() => fetch("icon.svg").then((response) => response.text())));
    assert.ok(iconMismatch <= 0.01, `icon halves differ by ${(iconMismatch * 100).toFixed(2)}%`);
    const navMarkup = await mark.evaluate((node) => {
      const clone = node.cloneNode(true);
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      return clone.outerHTML;
    });
    const navMismatch = await halfMismatch(browser, navMarkup);
    assert.ok(navMismatch <= 0.01, `nav mark halves differ by ${(navMismatch * 100).toFixed(2)}%`);
    await page.goto(`${origin}/#/about`, { waitUntil: "domcontentloaded" });
    assert.equal(await page.locator(".header-title").count(), 0);
    assert.equal(await page.locator(".about-heading").innerText(), "Kalyx");
    const under = await page.locator(".about-heading + .kicker").innerText();
    assert.equal(under, "Department of O&G");
    assert.equal(await page.title(), "Kalyx");
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
