import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkDose } from "../js/engine.js";
import { calculatedDrugs, capNoteText, formatCapNote, formatWorkingStep, scheduleLabel } from "../js/display.js";

const bsa =
  "BSA capped at 2.0 m² (decision D6, 10 Dec 2026). Uncapped BSA: 2.091650 m². Capped BSA used: 2.00 m².";
const carbo =
  "Carboplatin capped at 700 mg (decision D7, 10 Dec 2026). Uncapped dose: 1283.400000 mg. Capped dose: 700 mg.";

test("cap notes drop decision codes and use display precision", () => {
  assert.equal(
    formatCapNote(bsa),
    "BSA capped at 2.00 m². Uncapped BSA: 2.09 m². Capped BSA used: 2.00 m².",
  );
  assert.equal(
    formatCapNote(carbo),
    "Carboplatin capped at 700 mg. Uncapped dose: 1283.4 mg. Capped dose: 700 mg.",
  );
  assert.equal(formatCapNote(bsa).includes("D6"), false);
});

test("a pre-rounding milligram stays at 2 decimals", () => {
  const result = checkDose("F06", {
    heightCm: "140",
    weightKg: "45",
    ageYears: "55",
    creatinineUmolL: "70",
    auc: 4,
    reduce: { paclitaxel: true },
  });
  const paclitaxel = result.drugs.find((item) => item.id === "paclitaxel");
  const shown = paclitaxel.steps.map((step) => formatWorkingStep(step)).join("\n");
  assert.equal(shown.includes("84.48"), true);
  assert.equal(shown.includes("84 mg"), true);
  assert.equal(shown.includes("84.5"), false);
  assert.equal(formatWorkingStep("20% dose reduction applied to the dose above: 350.00 × 0.8 = 280.00 mg"), "20% dose reduction applied to the dose above: 350 × 0.8 = 280 mg");
});

test("CrCl is shown to 1 decimal and BSA to 2 decimals", () => {
  assert.equal(formatWorkingStep("CrCl = 0.85 × (140 − 55) × 62 / (0.81 × 70) = 79.003527 mL/min"), "CrCl = 0.85 × (140 − 55) × 62 / (0.81 × 70) = 79.0 mL/min");
  assert.equal(
    formatWorkingStep("Rounded to 2 decimal places: 1.649579 m². This is the BSA used for dosing."),
    "Rounded to 2 decimal places: 1.65 m². This is the BSA used for dosing.",
  );
});

test("a BSA cap note is shown only when uncapped BSA is above 2.0, and 2.00 becomes 3 decimals", () => {
  const hidden = "BSA capped at 2.0 m² (decision D6, 10 Dec 2026). Uncapped BSA: 2.000000 m². Capped BSA used: 2.00 m².";
  assert.equal(capNoteText(hidden), "");
  const tight = "BSA capped at 2.0 m² (decision D6, 10 Dec 2026). Uncapped BSA: 2.0035 m². Capped BSA used: 2.00 m².";
  const shown = capNoteText(tight);
  assert.equal(shown.includes("Uncapped BSA: 2.004 m²"), true);
  assert.equal(shown.includes("Capped BSA used: 2.00 m²"), true);
  assert.equal(shown.includes("Uncapped BSA: 2.00 m²"), false);
});

test("a 1 dp weight just over 2.0 does not print an uncapped BSA that looks like 2.00", () => {
  const cases = [
    { heightCm: "101", weightKg: "142.6" },
    { heightCm: "101.5", weightKg: "141.9" },
  ];
  for (const input of cases) {
    const result = checkDose("F02", { ...input, ageYears: "40" });
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.equal(result.bsa.capApplied, true);
    assert.equal(result.bsa.used, "2.00");
    const note = capNoteText(result.bsa.warning);
    const uncapped = note.match(/Uncapped BSA:\s*(\d+\.\d+)/);
    assert.ok(uncapped, note);
    assert.notEqual(uncapped[1], "2.00");
    assert.notEqual(uncapped[1], "2.000");
    assert.equal(note.includes("Capped BSA used: 2.00 m²"), true);
    const [whole, fraction] = uncapped[1].split(".");
    assert.equal(whole, "2");
    assert.equal(/[1-9]/.test(fraction), true);
  }
});

test("printed day text is kept, including Day 1 and Day 8", () => {
  assert.equal(scheduleLabel("Day 1"), "Day 1");
  assert.equal(scheduleLabel("Day 8"), "Day 8");
  assert.equal(scheduleLabel("Day 6 or Day 8"), "Day 6 or Day 8");
  assert.equal(scheduleLabel("Day 2"), "Day 2");
  assert.equal(scheduleLabel(null), "");
});

test("only calculated drug rows are shown, and cap notes are not repeated above the fields", () => {
  const shown = calculatedDrugs([
    { id: "gemcitabine", calculated: true },
    { id: "gemcitabine-day8", calculated: false },
    { id: "carboplatin", calculated: true },
  ]);
  assert.deepEqual(shown.map((item) => item.id), ["gemcitabine", "carboplatin"]);
  const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.equal(app.includes("sessionStorage"), false);
  assert.equal(app.includes("hpp-dose-check-favorites"), true);
  assert.equal(app.includes("strings.newPatient"), true);
  assert.equal(app.includes("strings.clear"), false);
  const start = app.indexOf("const warnings");
  const alerts = app.slice(start, app.indexOf("alerts.replaceChildren", start));
  assert.equal(alerts.includes("capWarning"), false);
  assert.equal(alerts.includes("bsa.warning"), false);
});
