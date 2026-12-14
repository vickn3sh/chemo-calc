import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BANNER } from "../js/engine.js";
import { strings } from "../js/strings.js";

test("the checking banner in the strings file matches the engine sentence", () => {
  assert.equal(strings.banner, BANNER);
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.equal(html.replace(/<br\s*\/?>/gi, "").includes(strings.banner), true);
  assert.equal(html.includes(strings.noscript), true);
  assert.equal(html.includes(strings.metaDescription), true);
});

test("the banner wording is unchanged and the verify sentence starts on the next line", () => {
  const sentence =
    "Not for prescription. For counter-checking calculations. Verify against the current HPP protocol.";
  assert.equal(strings.banner, sentence);
  assert.equal(BANNER, sentence);
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const inner = html.match(/id="banner"[^>]*>([\s\S]*?)<\/p>/)[1];
  assert.equal(inner.replace(/<br\s*\/?>/gi, "").replace(/\s+/g, " ").trim(), sentence);
  assert.match(inner, /calculations\.\s*<br>\s*Verify against the current HPP protocol\./);
  const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.match(app, /createElement\("br"\)/);
  assert.equal(strings.kicker, "Gynae-Oncology · Department of O&G · Hospital Pulau Pinang");
});

test("layout labels the redesign added are present once", () => {
  assert.equal(strings.searchPlaceholder, "Search chemotherapy regimens");
  assert.equal(strings.resultPrompt, "Please fill out required fields.");
  assert.equal(strings.checkFields, "Check highlighted fields – no dose shown.");
  assert.equal(
    strings.banner,
    "Not for prescription. For counter-checking calculations. Verify against the current HPP protocol.",
  );
  assert.equal("noDoseUntilValid" in strings, false);
  assert.equal(strings.resultLabel, "Result:");
  assert.equal(strings.subCalculator, "Calculator");
  assert.equal(strings.subWorking, "Working");
  assert.equal(strings.subNotes, "Notes");
  assert.equal(strings.instructions, "Instructions");
  assert.equal(strings.tabHome, "Home");
  assert.equal(strings.tabAbout, "About");
});

test("the screen does not store inputs and the new shell is cached", () => {
  const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const worker = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  assert.equal(app.includes("sessionStorage"), false);
  assert.equal(app.includes("hpp-dose-check-favorites"), true);
  assert.equal(app.includes("hpp-dose-check-font"), true);
  assert.equal(app.includes('from "./strings.js"'), true);
  assert.equal(worker.includes("hpp-dose-check-v29"), true);
  assert.equal(worker.includes("./js/logo.js"), true);
  assert.equal(worker.includes("./icons/apple-touch-icon.png"), true);
  assert.equal(worker.includes("./js/display.js"), true);
  assert.equal(worker.includes("./fonts/IBMPlexSans-Regular.woff2"), true);
  assert.equal(worker.includes("./fonts/IBMPlexMono-Regular.woff2"), true);
  assert.equal(worker.includes("./js/strings.js"), true);
});
