import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright-core";
import { doseTagLabels, resultFactText } from "../js/display.js";
import { REGIMEN_ORDER, REGIMENS, checkDose } from "../js/engine.js";
import { strings } from "../js/strings.js";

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

test("result tags and BSA or CrCl text come from engine outputs", () => {
  const capped = checkDose("F08", {
    heightCm: "175",
    weightKg: "110",
    ageYears: "50",
    creatinineUmolL: "60",
    auc: 5,
    reduce: { carboplatin: true },
  });
  const carbo = capped.drugs.find((item) => item.id === "carboplatin");
  assert.equal(carbo.capWarning != null, true);
  assert.deepEqual(doseTagLabels(carbo), [strings.cappedTag, strings.reducedTag]);
  assert.match(resultFactText(capped), /^BSA \d+\.\d{2} m²/);
  assert.match(resultFactText(capped), /CrCl \d+\.\d mL\/min$/);
  if (capped.bsa.capApplied) assert.match(resultFactText(capped), /capped at 2\.0/);
  else assert.equal(resultFactText(capped).includes("capped at 2.0"), false);
  const carboplatinOnly = checkDose("F07", {
    heightCm: "175",
    weightKg: "110",
    ageYears: "50",
    creatinineUmolL: "60",
    auc: 5,
  });
  assert.equal(carboplatinOnly.bsa, null);
  assert.match(resultFactText(carboplatinOnly), /^CrCl \d+\.\d mL\/min$/);
  assert.deepEqual(doseTagLabels(carboplatinOnly.drugs[0]), [strings.cappedTag]);

  const plain = checkDose("F07", {
    heightCm: "160",
    weightKg: "60",
    ageYears: "50",
    creatinineUmolL: "70",
    auc: 5,
  });
  assert.equal(plain.drugs.find((item) => item.id === "carboplatin").capWarning, null);
  assert.deepEqual(doseTagLabels(plain.drugs[0]), []);
  assert.equal(resultFactText(plain).includes("CrCl"), true);
  assert.equal(resultFactText(plain).includes("capped at 2.0"), false);

  const flat = checkDose("F12", { reduce: {} });
  assert.equal(flat.bsa, null);
  assert.equal(flat.crcl, null);
  assert.equal(resultFactText(flat), "");
  assert.equal(strings.cappedTag.includes("F"), false);
  assert.equal(strings.reducedTag, "20% reduced");
  assert.equal(strings.favoritesFallback, "No starred regimens yet, showing All.");
});

test("theme defaults to light, opening tab persists, and the result bar stays readable", { timeout: 300_000 }, async () => {
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  await page.route("**/sw.js", (route) => route.abort());
  const problems = [];
  const contrastOf = () =>
    page.evaluate(() => {
      const lin = (channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      const lum = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
      const parse = (color) => {
        const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
      };
      const bgOf = (el) => {
        let node = el;
        while (node && node !== document.documentElement) {
          const color = parse(getComputedStyle(node).backgroundColor);
          const alpha = getComputedStyle(node).backgroundColor;
          if (color && !alpha.endsWith(", 0)")) return color;
          node = node.parentElement;
        }
        return parse(getComputedStyle(document.body).backgroundColor);
      };
      const ratio = (el) => {
        const fg = parse(getComputedStyle(el).color);
        const bg = bgOf(el);
        if (!fg || !bg) return 0;
        const hi = Math.max(lum(fg), lum(bg));
        const lo = Math.min(lum(fg), lum(bg));
        return (hi + 0.05) / (lo + 0.05);
      };
      const pick = (selector) => document.querySelector(selector);
      const checks = [
        [".banner", ".banner"],
        [".header-title", ".header"],
        [".kicker", ".kicker"],
        [".row-title", ".row"],
        [".row-desc", ".row"],
        [".site-tag", ".site-tag"],
        [".home-tabs button[aria-selected='true']", ".home-tabs button[aria-selected='true']"],
        [".nav-btn", ".tabbar"],
        [".subhead", ".subhead"],
        [".md-label", ".md-field"],
        ["#height", ".md-control"],
        [".result-mg", ".resultbar"],
        [".result-facts", ".resultbar"],
        [".dose-tag-cap", ".dose-tag-cap"],
        [".dose-tag-reduce", ".dose-tag-reduce"],
        [".new-patient", ".resultbar"],
        [".text-link", ".text-link"],
      ];
      const found = [];
      for (const [fgSel, bgSel] of checks) {
        const fg = pick(fgSel);
        const bg = pick(bgSel);
        if (!fg || !bg) continue;
        found.push([fgSel, Math.round(ratio(fg) * 100) / 100]);
      }
      return { theme: document.documentElement.dataset.theme, mode: document.documentElement.dataset.mode, found };
    });
  try {
    await page.goto(`${origin}/#/`, { waitUntil: "domcontentloaded" });
    const initial = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      mode: document.documentElement.dataset.mode,
    }));
    if (initial.theme !== "light" || initial.mode !== "light") problems.push(`default theme is ${initial.theme}/${initial.mode}`);

    await page.evaluate(() => localStorage.setItem("hpp-dose-check-tab", "ovary"));
    await page.reload({ waitUntil: "domcontentloaded" });
    const ovary = await page.locator(".home-tabs button[aria-selected='true']").innerText();
    if (ovary !== "Ovary") problems.push(`opening tab showed ${ovary}`);

    await page.evaluate(() => {
      localStorage.setItem("hpp-dose-check-tab", "favorites");
      localStorage.setItem("hpp-dose-check-favorites", "[]");
    });
    await page.reload({ waitUntil: "domcontentloaded" });
    const fallbackTab = await page.locator(".home-tabs button[aria-selected='true']").innerText();
    const hint = await page.locator("#app").innerText();
    if (fallbackTab !== "All") problems.push(`empty favorites opened ${fallbackTab}`);
    if (!hint.includes(strings.favoritesFallback)) problems.push("missing favorites fallback hint");

    await page.goto(`${origin}/#/settings`, { waitUntil: "domcontentloaded" });
    await page.getByRole("radio", { name: "Dark", exact: true }).click();
    await page.goto(`${origin}/#/`, { waitUntil: "domcontentloaded" });
    const homeDark = await contrastOf();
    await page.goto(`${origin}/#/f07`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      const set = (id, value) => {
        const input = document.getElementById(id);
        if (!input) return;
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      set("height", "175");
      set("weight", "110");
      set("age", "50");
      set("creatinine", "60");
    });
    await page.locator(".reduction input").click();
    const tags = await page.locator(".dose-tag").allInnerTexts();
    if (!tags.includes(strings.cappedTag) || !tags.includes(strings.reducedTag)) {
      problems.push(`cap tags: ${tags.join(", ")}`);
    }
    const dark = await contrastOf();
    if (dark.mode !== "dark" || homeDark.mode !== "dark") problems.push("dark theme did not apply");
    for (const [selector, ratio] of [...homeDark.found, ...dark.found]) {
      if (ratio < 4.5) problems.push(`dark contrast ${selector} is ${ratio}`);
    }

    await page.emulateMedia({ colorScheme: "dark" });
    await page.evaluate(() => localStorage.setItem("hpp-dose-check-theme", "system"));
    await page.reload({ waitUntil: "domcontentloaded" });
    const system = await page.evaluate(() => document.documentElement.dataset.mode);
    if (system !== "dark") problems.push(`follow phone stayed ${system}`);

    for (const theme of ["light", "dark"]) {
      for (const [width, height] of [
        [390, 844],
        [360, 640],
      ]) {
        await page.setViewportSize({ width, height });
        for (const font of ["small", "normal", "large", "xlarge"]) {
          await page.goto(`${origin}/#/`, { waitUntil: "domcontentloaded" });
          await page.evaluate(
            ({ theme, font }) => {
              localStorage.setItem("hpp-dose-check-theme", theme);
              localStorage.setItem("hpp-dose-check-font", font);
            },
            { theme, font },
          );
          await page.reload({ waitUntil: "domcontentloaded" });
          for (const id of REGIMEN_ORDER) {
            await page.goto(`${origin}/#/${id.toLowerCase()}`, { waitUntil: "domcontentloaded" });
            await page.locator("#panel-calculator").waitFor();
            const report = await page.evaluate(() => {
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
              for (const box of document.querySelectorAll(".reduction input")) {
                if (!box.checked) box.click();
              }
              const problems = [];
              const scroller = document.querySelector(".result-scroll");
              const maxHeight = parseFloat(getComputedStyle(scroller).maxHeight);
              const expected = window.innerHeight * 0.34;
              if (Math.abs(maxHeight - expected) > 2) problems.push(`max-height ${maxHeight} not 34vh`);
              const lines = [...scroller.querySelectorAll(".result-line, .result-facts, .result-cap, .result-note, .dose-tag")];
              for (const el of lines) {
                el.scrollIntoView({ block: "nearest" });
                const item = el.getBoundingClientRect();
                const port = scroller.getBoundingClientRect();
                const inside = item.height > 0 && item.top >= port.top - 1 && item.bottom <= port.bottom + 1;
                if (!inside) problems.push(`not reachable: ${(el.innerText || "").replace(/\s+/g, " ").slice(0, 70)}`);
              }
              for (const dose of scroller.querySelectorAll(".result-mg")) {
                if (dose.scrollWidth > dose.clientWidth + 1) problems.push(`dose truncated: ${dose.textContent}`);
                const size = parseFloat(getComputedStyle(dose).fontSize);
                const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
                if (Math.abs(size - root) > 0.5) problems.push(`dose font ${size} vs root ${root}`);
              }
              if (document.getElementById("height") && !scroller.querySelector(".result-facts")) problems.push("missing BSA line");
              if (!document.getElementById("height") && scroller.querySelector(".result-facts")) problems.push("flat regimen shows BSA");
              return problems;
            });
            for (const item of report) problems.push(`${theme} ${font} ${width}x${height} ${id}: ${item}`);
          }
        }
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(problems, []);
});
