import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright-core";
import { BUILD } from "../js/build.js";
import { SPEC, checkDose } from "../js/engine.js";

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

function parsedMailto(href) {
  assert.match(href, /^mailto:vickn3sh\+DoseCheck@gmail.com\?/);
  assert.equal(href.includes("%2BDoseCheck"), false);
  const params = new URLSearchParams(href.slice(href.indexOf("?") + 1));
  return { subject: params.get("subject"), body: params.get("body") };
}

test("the problem report names the build and regimen and never the patient", { timeout: 60_000 }, async () => {
  assert.equal(readFileSync(new URL("../sw.js", import.meta.url), "utf8").includes(BUILD.cache), true);
  const server = await startServer();
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  await page.route("**/sw.js", (route) => route.abort());
  const forbidden = ["161", "62", "53", "174", "83", "47", "91", "AUC", "ECOG", "BSA", "CrCl", " mg"];
  try {
    await page.goto(`${origin}/#/settings`, { waitUntil: "domcontentloaded" });
    const fresh = parsedMailto(await page.locator("a.report-problem").getAttribute("href"));
    assert.equal(fresh.subject, "Kalyx problem report");
    assert.match(fresh.body, new RegExp(`Build: ${BUILD.version} \\(${BUILD.date}\\)`));
    assert.match(fresh.body, new RegExp(SPEC.versionStamp.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(fresh.body, new RegExp(`Cache: ${BUILD.cache}`));
    assert.match(fresh.body, /Regimen: none/);

    await page.goto(`${origin}/#/f17`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      const set = (id, value) => {
        const input = document.getElementById(id);
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      set("height", "161");
      set("weight", "62");
      set("age", "53");
      document.querySelector(".reduction input").click();
    });
    const ema = checkDose("F17", { heightCm: "161", weightKg: "62", ageYears: "53", reduce: { etoposide: true } });
    for (const drug of ema.drugs) {
      if (drug.finalDoseText) forbidden.push(drug.finalDoseText);
    }

    await page.goto(`${origin}/#/f08`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      const set = (id, value) => {
        const input = document.getElementById(id);
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      set("height", "174");
      set("weight", "83");
      set("age", "47");
      set("creatinine", "91");
      document.querySelectorAll(".auc button")[5].click();
      document.querySelector(".reduction input").click();
    });
    const pac = checkDose("F08", {
      heightCm: "174",
      weightKg: "83",
      ageYears: "47",
      creatinineUmolL: "91",
      auc: 6,
      reduce: { paclitaxel: true },
    });
    for (const drug of pac.drugs) {
      if (drug.finalDoseText) forbidden.push(drug.finalDoseText);
    }
    if (pac.bsa) forbidden.push(pac.bsa.used);
    if (pac.crcl) forbidden.push(pac.crcl.display);

    for (const hash of ["#/settings", "#/about"]) {
      await page.goto(`${origin}/${hash}`, { waitUntil: "domcontentloaded" });
      const report = parsedMailto(await page.locator("a.report-problem").getAttribute("href"));
      assert.equal(report.subject, "Kalyx problem report");
      assert.match(report.body, new RegExp(`Build: ${BUILD.version} \\(${BUILD.date}\\)`));
      assert.match(report.body, new RegExp(`Cache: ${BUILD.cache}`));
      assert.match(report.body, /Regimen: Paclitaxel \/ Carboplatin/);
      for (const secret of forbidden) {
        assert.equal(report.body.includes(String(secret)), false, `${hash} leaked ${secret}`);
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
