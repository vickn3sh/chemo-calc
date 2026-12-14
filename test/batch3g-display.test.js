import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright-core";
import { moreLinesBelow } from "../js/strings.js";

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

test("the result bar names hidden drug lines and hides the cue at the end", { timeout: 120_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  await page.route("**/sw.js", (route) => route.abort());
  const problems = [];
  const readCue = () =>
    page.evaluate(() => {
      const scroller = document.querySelector(".result-scroll");
      const cue = document.querySelector(".result-more");
      const port = scroller.getBoundingClientRect();
      let hidden = 0;
      for (const line of scroller.querySelectorAll(".result-line, .result-facts, .result-cap, .result-note")) {
        const rect = line.getBoundingClientRect();
        if (rect.height > 0 && rect.bottom > port.bottom + 1) hidden += 1;
      }
      const style = getComputedStyle(cue);
      const maxHeight = parseFloat(getComputedStyle(scroller).maxHeight);
      return {
        hidden,
        text: cue.textContent,
        shown: !cue.classList.contains("is-hidden") && style.display !== "none" && style.opacity !== "0",
        fade: document.querySelector(".result-scroll-wrap").classList.contains("is-overflowing"),
        maxHeight,
        expected: window.innerHeight * 0.34,
        doseSize: [...scroller.querySelectorAll(".result-mg")].map((node) => parseFloat(getComputedStyle(node).fontSize)),
        rootSize: parseFloat(getComputedStyle(document.documentElement).fontSize),
      };
    });
  try {
    for (const theme of ["light", "dark"]) {
      for (const [width, height] of [
        [390, 844],
        [360, 640],
      ]) {
        await page.setViewportSize({ width, height });
        for (const font of ["large", "xlarge"]) {
          await page.goto(`${origin}/#/`, { waitUntil: "domcontentloaded" });
          await page.evaluate(
            ({ theme, font }) => {
              localStorage.setItem("hpp-dose-check-theme", theme);
              localStorage.setItem("hpp-dose-check-font", font);
            },
            { theme, font },
          );
          await page.reload({ waitUntil: "domcontentloaded" });
          await page.goto(`${origin}/#/f17`, { waitUntil: "domcontentloaded" });
          await page.locator("#height").waitFor();
          await page.evaluate(() => {
            const set = (id, value) => {
              const input = document.getElementById(id);
              input.value = value;
              input.dispatchEvent(new Event("input", { bubbles: true }));
            };
            set("height", "160");
            set("weight", "60");
            set("age", "50");
          });
          const cue = await readCue();
          const where = `${theme} ${font} ${width}x${height}`;
          if (Math.abs(cue.maxHeight - cue.expected) > 2) problems.push(`${where}: result list is not 34vh`);
          if (cue.doseSize.some((size) => Math.abs(size - cue.rootSize) > 0.5)) problems.push(`${where}: dose text was shrunk`);
          if (!cue.shown || !cue.fade) problems.push(`${where}: cue missing while ${cue.hidden} lines are below`);
          if (cue.text !== moreLinesBelow(cue.hidden)) problems.push(`${where}: cue says ${cue.text} for ${cue.hidden}`);
          const contrast = await page.evaluate(() => {
            const lin = (channel) => {
              const c = channel / 255;
              return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            };
            const rgb = (color) => color.match(/\d+/g).slice(0, 3).map(Number);
            const lum = (parts) => 0.2126 * lin(parts[0]) + 0.7152 * lin(parts[1]) + 0.0722 * lin(parts[2]);
            const cueNode = document.querySelector(".result-more");
            const bar = document.querySelector(".resultbar");
            const fg = lum(rgb(getComputedStyle(cueNode).color));
            const bg = lum(rgb(getComputedStyle(bar).backgroundColor));
            const hi = Math.max(fg, bg);
            const lo = Math.min(fg, bg);
            return (hi + 0.05) / (lo + 0.05);
          });
          if (contrast < 4.5) problems.push(`${where}: cue contrast ${contrast.toFixed(2)}`);
          await page.evaluate(() => {
            const scroller = document.querySelector(".result-scroll");
            scroller.scrollTop = scroller.scrollHeight;
            scroller.dispatchEvent(new Event("scroll"));
          });
          const end = await readCue();
          if (end.hidden !== 0 || end.shown || end.fade) problems.push(`${where}: cue still visible at the end`);
        }
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/#/`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      localStorage.setItem("hpp-dose-check-theme", "light");
      localStorage.setItem("hpp-dose-check-font", "normal");
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.goto(`${origin}/#/f07`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      const set = (id, value) => {
        const input = document.getElementById(id);
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      set("height", "160");
      set("weight", "60");
      set("age", "50");
      set("creatinine", "70");
    });
    const fit = await readCue();
    if (fit.hidden !== 0 || fit.shown || fit.fade) problems.push(`fitting regimen still shows a cue: ${fit.text}`);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(problems, []);
});
