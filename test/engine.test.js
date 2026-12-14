/**
 * Hand-checked cases for the Phase 1 engine.
 *
 * Expected milligrams were calculated independently with exact fractions
 * and Python decimal ROUND_HALF_UP, then checked by hand for the worked
 * examples in the README. These tests do not re-implement the engine.
 *
 * Inputs are examples for testing only. They are not clinical recommendations.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import {
  BANNER,
  CONSTANTS,
  FORMULAS,
  OPEN_ITEMS,
  REGIMENS,
  SPEC,
  aucRangeWarning,
  checkDose,
  roundHalfUpDecimal,
} from "../js/engine.js";

const banner =
  "Not for prescription. For counter-checking calculations. Verify against the current HPP protocol.";

function dose(regimen, overrides = {}) {
  const input = {
    heightCm: "160",
    weightKg: "60",
    ageYears: "60",
    creatinineUmolL: "80",
    auc: 5,
    reduce: {},
    ...overrides,
  };
  return checkDose(regimen, input);
}

function drug(result, id) {
  const found = result.drugs.find((item) => item.id === id);
  assert.ok(found, `missing drug ${id}`);
  return found;
}

describe("constants and traceability", () => {
  test("banner, stamp and locked constants", () => {
    assert.equal(BANNER, banner);
    assert.equal(SPEC.versionStamp, "Phase 2 outline v1.1, 11 Dec 2026");
    assert.equal(CONSTANTS.bsaDivisor, 3600);
    assert.equal(CONSTANTS.bsaCapM2, "2.0");
    assert.equal(CONSTANTS.carboplatinCapMg, 700);
    assert.equal(CONSTANTS.crclNumeratorFactor, "0.85");
    assert.equal(CONSTANTS.crclDenominatorFactor, "0.81");
    assert.equal(CONSTANTS.reductionFactor, "0.8");
    assert.equal(CONSTANTS.aucMin, 1);
    assert.equal(CONSTANTS.aucMax, 7);
    assert.equal(CONSTANTS.heightMinCm, 100);
    assert.equal(CONSTANTS.heightMaxCm, 220);
    assert.equal(CONSTANTS.weightMinKg, 25);
    assert.equal(CONSTANTS.weightMaxKg, 200);
    assert.equal(CONSTANTS.ageMinYears, 16);
    assert.equal(CONSTANTS.ageMaxYears, 139);
    assert.equal(CONSTANTS.creatinineMinUmolL, 10);
    assert.equal(CONSTANTS.creatinineMaxUmolL, 1000);
  });

  test("printed Phase 1 doses are the form values and nothing else", () => {
    assert.equal(REGIMENS.F08.paclitaxelMgPerM2, 175);
    assert.equal(REGIMENS.F08.gemcitabineMgPerM2, null);
    assert.equal(REGIMENS.F08.printedAuc, "AUC 5–7");
    assert.equal(REGIMENS.F08.printedAucLow, 5);
    assert.equal(REGIMENS.F08.printedAucHigh, 7);
    assert.equal(REGIMENS.F08.defaultAuc, 5);
    assert.equal(REGIMENS.F06.paclitaxelMgPerM2, 80);
    assert.equal(REGIMENS.F06.printedAuc, "AUC 4–6");
    assert.equal(REGIMENS.F06.printedAucLow, 4);
    assert.equal(REGIMENS.F06.printedAucHigh, 6);
    assert.equal(REGIMENS.F06.defaultAuc, 4);
    assert.equal(REGIMENS.F06.paclitaxelDays, "Days 1, 8 and 15");
    assert.equal(REGIMENS.F06.carboplatinDays, "Day 1");
    assert.equal(REGIMENS.F15.gemcitabineMgPerM2, 1000);
    assert.equal(REGIMENS.F15.paclitaxelMgPerM2, null);
    assert.equal(REGIMENS.F15.printedAuc, "AUC 4");
    assert.equal(REGIMENS.F15.printedAucLow, 4);
    assert.equal(REGIMENS.F15.printedAucHigh, 4);
    assert.equal(REGIMENS.F15.defaultAuc, 4);
    assert.equal(REGIMENS.F15.gemcitabineDays, "Days 1 and 8");
    assert.equal(Object.keys(REGIMENS).includes("F08"), true);
    assert.equal(Object.keys(REGIMENS).includes("F10"), false);
    assert.equal(Object.keys(REGIMENS).includes("F11"), false);
  });

  test("the About formulas cite the same factors as the constants", () => {
    const joined = FORMULAS.map((item) => `${item.expression} ${item.source} ${item.rules}`).join(" ");
    assert.match(joined, /3600/);
    assert.match(joined, /2\.0 m²/);
    assert.match(joined, /0\.85/);
    assert.match(joined, /0\.81/);
    assert.match(joined, /700 mg/);
    assert.match(joined, /0\.8/);
    assert.match(joined, /175 mg\/m²/);
    assert.match(joined, /80 mg\/m²/);
    assert.match(joined, /1000 mg\/m²/);
    assert.equal(FORMULAS.length, 6);
  });

  test("the page carries the checking banner and does not store patient inputs", () => {
    const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    assert.ok(page.replace(/<br\s*\/?>/gi, "").includes(banner));
  });

  test("client code does not store patient inputs or call analytics", () => {
    const files = ["js/engine.js", "js/app.js", "sw.js", "index.html"];
    const forbidden = [
      "sessionStorage",
      "indexedDB",
      "document.cookie",
      "sendBeacon",
      "google-analytics",
      "gtag(",
    ];
    for (const file of files) {
      let text = "";
      try {
        text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
      } catch {
        continue;
      }
      for (const word of forbidden) {
        assert.equal(text.includes(word), false, `${file} contains ${word}`);
      }
    }
    const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
    assert.equal(app.includes("hpp-dose-check-favorites"), true);
    assert.equal(app.includes("hpp-dose-check-font"), true);
    assert.equal(/setItem\(\s*["']height/.test(app), false);
    assert.equal(/setItem\(\s*["']weight/.test(app), false);
    assert.equal(/setItem\(\s*["']creatinine/.test(app), false);
  });
});

describe("round half up", () => {
  test("ordinary and halfway ties", () => {
    assert.deepEqual(roundHalfUpDecimal(10, 1, 0), { text: "10", scaled: "10", halfway: false });
    assert.deepEqual(roundHalfUpDecimal(104, 10, 0), { text: "10", scaled: "10", halfway: false });
    assert.deepEqual(roundHalfUpDecimal(105, 10, 0), { text: "11", scaled: "11", halfway: true });
    assert.deepEqual(roundHalfUpDecimal(106, 10, 0), { text: "11", scaled: "11", halfway: false });
    assert.deepEqual(roundHalfUpDecimal(28525, 100, 0), { text: "285", scaled: "285", halfway: false });
    assert.deepEqual(roundHalfUpDecimal(29575, 100, 0), { text: "296", scaled: "296", halfway: false });
    assert.deepEqual(roundHalfUpDecimal(2975, 10, 0), { text: "298", scaled: "298", halfway: true });
    // 1.005 × 100 is not exact in binary floating point. The rational path is.
    assert.deepEqual(roundHalfUpDecimal(1005, 1000, 2), { text: "1.01", scaled: "101", halfway: true });
    // 2.675 is exactly halfway between 2.67 and 2.68, so the tie is flagged.
    assert.deepEqual(roundHalfUpDecimal(2675, 1000, 2), { text: "2.68", scaled: "268", halfway: true });
  });
});

describe("worked example A — 160 cm, 60 kg, age 60, creatinine 80, AUC 5", () => {
  // BSA = √(9600/3600) = √(8/3) = 1.632993… → 1.63 m². 9600 is not above 14400.
  // CrCl = 0.85×80×60 / (0.81×80) = 1700/27 = 62.962962… mL/min.
  // Carboplatin = 5×(25 + 1700/27) = 11875/27 = 439.814814… → 440 mg.
  // Paclitaxel 175×1.63 = 285.25 → 285. Gemcitabine 1630. Weekly paclitaxel 130.40 → 130.

  test("F08 paclitaxel 285 mg and carboplatin 440 mg, no caps", () => {
    const result = dose("F08");
    assert.equal(result.ok, true);
    assert.equal(result.bsa.rawDisplay, "1.632993");
    assert.equal(result.bsa.used, "1.63");
    assert.equal(result.bsa.capApplied, false);
    assert.equal(result.bsa.warning, null);
    assert.equal(result.crcl.display, "63.0");
    assert.deepEqual(result.crcl.exact, { num: "63", den: "1" });
    assert.equal(result.crcl.capApplied, false);
    const paclitaxel = drug(result, "paclitaxel");
    assert.equal(paclitaxel.finalDoseMg, 285);
    assert.equal(paclitaxel.fullDoseMg, 285);
    assert.equal(paclitaxel.fullUnrounded, "285.25");
    assert.equal(paclitaxel.reductionApplied, false);
    assert.equal(paclitaxel.days, "Day 1");
    const carboplatin = drug(result, "carboplatin");
    assert.equal(carboplatin.finalDoseMg, 440);
    assert.equal(carboplatin.capWarning, null);
    assert.deepEqual(carboplatin.exact.calvert, { num: "440", den: "1" });
    assert.equal(result.inputs.auc, 5);
    assert.equal(result.regimen.printedAuc, "AUC 5–7");
    assert.equal(result.versionStamp, "Phase 2 outline v1.1, 11 Dec 2026");
    assert.equal(result.banner, banner);
  });

  test("F15 gemcitabine Day 8 equals the Day 1 dose", () => {
    const result = dose("F15", { anc: 0.1, platelets: 1000 });
    assert.equal(result.ok, true);
    const gemcitabine = drug(result, "gemcitabine");
    assert.equal(gemcitabine.finalDoseMg, 1630);
    assert.equal(gemcitabine.basis, "1000 mg/m²");
    assert.equal(gemcitabine.days, "Days 1 and 8");
    assert.ok(gemcitabine.steps.some((step) => step.includes("not adjusted based on blood counts")));
    assert.ok(gemcitabine.steps.some((step) => step.includes("Day 8 equals this Day 1 dose")));
    assert.equal(result.drugs.filter((item) => item.id === "gemcitabine").length, 1);
    assert.equal(result.drugs.some((item) => item.id === "gemcitabine-day8"), false);
    assert.equal(result.ruleNotConfirmed.some((note) => note.includes("left margin")), false);
    assert.equal(drug(result, "carboplatin").finalDoseMg, 440);
    assert.equal(result.drugs.some((item) => item.id === "paclitaxel"), false);
  });

  test("F06 uses Calvert and the F08 clearance, not the printed 1.04 formula", () => {
    const result = dose("F06");
    // The superseded F06 formula gives 1.04 × 80 × 60 / 80 = 62.4,
    // then 5 × (25 + 62.4) = 436.2 → 436 mg. This checker must not do that.
    assert.equal(result.crcl.display, "63.0");
    assert.equal(result.crcl.exact.num, "63");
    assert.notEqual(result.crcl.display, "62.4");
    const paclitaxel = drug(result, "paclitaxel");
    assert.equal(paclitaxel.finalDoseMg, 130);
    assert.equal(paclitaxel.fullUnrounded, "130.40");
    assert.equal(paclitaxel.days, "Days 1, 8 and 15");
    assert.equal(drug(result, "carboplatin").finalDoseMg, 440);
    assert.equal(drug(result, "carboplatin").days, "Day 1");
    assert.equal(result.notes[0], "This checker uses Calvert and the Paclitaxel / Carboplatin clearance formula.");
    assert.equal(result.crcl.steps.some((step) => step.includes("1.04")), false);
    assert.ok(result.crcl.steps.some((step) => step === "Round to one decimal place"));
  });

  test("20% reduction is applied after the unrounded dose, then rounded", () => {
    const result = dose("F08", {
      reduce: { paclitaxel: true, carboplatin: true },
    });
    // 285.25 × 0.8 = 228.20 → 228. Not round(285.25) × 0.8.
    const paclitaxel = drug(result, "paclitaxel");
    assert.equal(paclitaxel.reductionApplied, true);
    assert.equal(paclitaxel.fullDoseMg, 285);
    assert.equal(paclitaxel.reducedUnrounded, "228.20");
    assert.equal(paclitaxel.finalDoseMg, 228);
    // 439.814814… × 0.8 = 351.851851… → 352.
    const carboplatin = drug(result, "carboplatin");
    assert.equal(carboplatin.fullDoseMg, 440);
    assert.equal(carboplatin.finalDoseMg, 352);
    assert.match(carboplatin.steps.join(" "), /20% dose reduction applied/);
  });

  test("a string 'true' does not turn the reduction on", () => {
    const result = dose("F08", { reduce: { paclitaxel: "true", carboplatin: 1 } });
    assert.equal(drug(result, "paclitaxel").reductionApplied, false);
    assert.equal(drug(result, "paclitaxel").finalDoseMg, 285);
    assert.equal(drug(result, "carboplatin").finalDoseMg, 440);
  });
});

describe("BSA cap then round", () => {
  test("exactly 2.0 m² is not a cap hit", () => {
    // 180 × 80 = 14400. √4 = 2 exactly.
    const result = dose("F08", { heightCm: "180", weightKg: "80" });
    assert.equal(result.bsa.rawDisplay, "2.000000");
    assert.equal(result.bsa.used, "2.00");
    assert.equal(result.bsa.capApplied, false);
    assert.equal(result.bsa.warning, null);
    assert.equal(drug(result, "paclitaxel").finalDoseMg, 350);
  });

  test("2.001 to 2.005 m² is capped even though 2 decimals would show 2.00", () => {
    // 170 × 85 = 14450. √(14450/3600) = 2.003469… which is between 2.001 and 2.005.
    // Rounding first would also print 2.00 and could hide the cap. Cap is applied first.
    const result = dose("F08", { heightCm: "170", weightKg: "85", ageYears: "50", creatinineUmolL: "70" });
    assert.equal(result.bsa.rawDisplay, "2.003469");
    assert.equal(result.bsa.used, "2.00");
    assert.equal(result.bsa.capApplied, true);
    assert.match(result.bsa.warning, /Uncapped BSA: 2\.003469 m²/);
    assert.match(result.bsa.warning, /Capped BSA used: 2\.00 m²/);
    assert.match(result.bsa.warning, /2\.0 m²/);
    assert.equal(drug(result, "paclitaxel").finalDoseMg, 350);
  });

  test("a value that rounds to 2.00 from below is not capped", () => {
    // 180 × 79.7 = 14346, which is not above 14400.
    // √ = 1.996246… → 2.00 m² with no cap warning.
    const result = dose("F08", { heightCm: "180", weightKg: "79.7" });
    assert.equal(result.bsa.rawDisplay, "1.996246");
    assert.equal(result.bsa.used, "2.00");
    assert.equal(result.bsa.capApplied, false);
    assert.equal(result.bsa.warning, null);
  });

  test("just over 2.0 shows uncapped and capped values that differ", () => {
    // 180 × 80.05 = 14409. √ = 2.000625… → cap, used 2.00.
    const result = dose("F08", { heightCm: "180", weightKg: "80.05" });
    assert.equal(result.bsa.rawDisplay, "2.000625");
    assert.equal(result.bsa.used, "2.00");
    assert.equal(result.bsa.capApplied, true);
    assert.match(result.bsa.warning, /Uncapped BSA: 2\.000625 m²/);
    assert.match(result.bsa.warning, /Capped BSA used: 2\.00 m²/);
  });

  test("large BSA is capped and the actual weight still enters clearance", () => {
    // 190 × 120 = 22800. √ = 2.516611… → 2.00 m².
    // CrCl uses 120 kg, not a weight derived from the BSA cap.
    const result = dose("F08", {
      heightCm: "190",
      weightKg: "120",
      ageYears: "50",
      creatinineUmolL: "60",
    });
    assert.equal(result.bsa.rawDisplay, "2.516611");
    assert.equal(result.bsa.used, "2.00");
    assert.match(result.bsa.warning, /Uncapped BSA: 2\.516611 m²/);
    assert.equal(drug(result, "paclitaxel").finalDoseMg, 350);
    // 0.85×(140−50)×120 / (0.81×60) = 9180 / 48.6 = 188.888… mL/min.
    assert.equal(result.crcl.display, "188.9");
    assert.match(drug(result, "carboplatin").capWarning, /Uncapped dose: 1069\.500000 mg/);
    assert.match(drug(result, "carboplatin").capWarning, /Capped dose: 700 mg/);
    assert.equal(drug(result, "carboplatin").finalDoseMg, 700);
  });
});

describe("Calvert cap, AUC list, and reduction order", () => {
  // Age 40, weight 70 kg, creatinine 50 µmol/L.
  // CrCl = 85×100×70 / (81×50) = 11900/81 = 146.913580… mL/min.
  // AUC 5 → 69625/81 = 859.567901… mg, which is above 700.
  // AUC 4 → 687.654321… mg, which is not above 700 and rounds to 688.

  test("above 700 mg is capped and the warning states both values", () => {
    const result = dose("F08", {
      heightCm: "170",
      weightKg: "70",
      ageYears: "40",
      creatinineUmolL: "50",
      auc: 5,
    });
    assert.equal(result.bsa.capApplied, false);
    assert.equal(result.crcl.display, "146.9");
    const carboplatin = drug(result, "carboplatin");
    assert.match(carboplatin.capWarning, /Uncapped dose: 859\.500000 mg/);
    assert.match(carboplatin.capWarning, /Capped dose: 700 mg/);
    assert.equal(carboplatin.finalDoseMg, 700);
    assert.equal(carboplatin.fullDoseMg, 700);
  });

  test("20% comes off the 700 mg cap, not off the uncapped dose", () => {
    const result = dose("F15", {
      heightCm: "170",
      weightKg: "70",
      ageYears: "40",
      creatinineUmolL: "50",
      auc: 5,
      reduce: { carboplatin: true, gemcitabine: false },
    });
    // Wrong order (×0.8 before the cap) would round 859.567901 × 0.8 = 687.654321 to 688.
    const carboplatin = drug(result, "carboplatin");
    assert.equal(carboplatin.fullDoseMg, 700);
    assert.equal(carboplatin.finalDoseMg, 560);
    assert.notEqual(carboplatin.finalDoseMg, 688);
  });

  test("AUC 4 on the same patient is under the cap and rounds to 688", () => {
    const result = dose("F08", {
      heightCm: "170",
      weightKg: "70",
      ageYears: "40",
      creatinineUmolL: "50",
      auc: 4,
    });
    const carboplatin = drug(result, "carboplatin");
    assert.equal(carboplatin.capWarning, null);
    assert.equal(carboplatin.finalDoseMg, 688);
    assert.match(carboplatin.steps[0], /687\.600000/);
  });

  test("AUC 1 through 7 are accepted and the default example matches", () => {
    const expected = { 1: 88, 2: 176, 3: 264, 4: 352, 5: 440, 6: 528, 7: 616 };
    for (const [auc, mg] of Object.entries(expected)) {
      const result = dose("F06", { auc });
      assert.equal(result.ok, true, `AUC ${auc}`);
      assert.equal(drug(result, "carboplatin").finalDoseMg, mg, `AUC ${auc}`);
      assert.equal(drug(result, "carboplatin").capWarning, null);
    }
  });

  test("no creatinine floor and no clearance cap: a low creatinine still caps only at 700 mg", () => {
    // CrCl = 0.85×90×60 / (0.81×20) = 283.333333… mL/min. Not floored, not capped.
    // 5×(25+283.333333) = 1541.666667 → 700 mg.
    const low = dose("F08", { ageYears: "50", creatinineUmolL: "20" });
    assert.equal(low.crcl.display, "283.3");
    assert.equal(low.crcl.capApplied, false);
    assert.match(drug(low, "carboplatin").capWarning, /Uncapped dose: 1541\.500000 mg/);
    assert.equal(drug(low, "carboplatin").finalDoseMg, 700);

    const under = dose("F08", { ageYears: "50", creatinineUmolL: "0.1" });
    assert.equal(under.ok, false);
    assert.equal(under.drugs, undefined);
    assert.match(under.errors[0].message, /mg\/dL/);
  });
});

describe("rounding of final milligrams", () => {
  test("285.25 rounds down and 295.75 rounds up", () => {
    const down = dose("F08");
    assert.equal(drug(down, "paclitaxel").fullUnrounded, "285.25");
    assert.equal(drug(down, "paclitaxel").finalDoseMg, 285);

    // 162 × 63.5 = 10287. √ = 1.690414… → 1.69 m². 175 × 1.69 = 295.75 → 296.
    const up = dose("F08", { heightCm: "162", weightKg: "63.5" });
    assert.equal(up.bsa.used, "1.69");
    assert.equal(drug(up, "paclitaxel").fullUnrounded, "295.75");
    assert.equal(drug(up, "paclitaxel").finalDoseMg, 296);
    assert.equal(drug(up, "paclitaxel").finalHalfway, false);
  });

  test("447.102 rounds down", () => {
    // Age 55, weight 65, creatinine 90. Calvert = 447.102195… → 447.
    const result = dose("F08", { weightKg: "65", ageYears: "55", creatinineUmolL: "90" });
    assert.equal(result.crcl.display, "64.4");
    assert.equal(drug(result, "carboplatin").finalDoseMg, 447);
  });

  test("T09 paclitaxel 304.50 rounds half up to 305 by exact arithmetic", () => {
    const result = dose("F08", {
      heightCm: "174",
      weightKg: "63",
      ageYears: "50",
      creatinineUmolL: "70",
    });
    assert.equal(result.ok, true);
    assert.equal(result.bsa.used, "1.74");
    const paclitaxel = drug(result, "paclitaxel");
    assert.equal(paclitaxel.fullUnrounded, "304.50");
    assert.equal(paclitaxel.finalDoseMg, 305);
    assert.equal(paclitaxel.ruleNotes[0], "304.50 mg rounded half up to 305 mg (10 Dec 2026).");
    assert.equal(drug(result, "carboplatin").finalDoseMg, 550);
  });

  test("T11 carboplatin 337.5 rounds half up to 338 by exact arithmetic", () => {
    const result = dose("F06", {
      heightCm: "150",
      weightKg: "45",
      ageYears: "50",
      creatinineUmolL: "100",
    });
    assert.equal(result.ok, true);
    assert.equal(result.bsa.used, "1.37");
    const carboplatin = drug(result, "carboplatin");
    assert.equal(carboplatin.fullUnrounded, "337.500000");
    assert.equal(carboplatin.finalDoseMg, 338);
    assert.equal(carboplatin.ruleNotes[0], "337.500000 mg rounded half up to 338 mg (10 Dec 2026).");
    assert.equal(drug(result, "paclitaxel").finalDoseMg, 110);
  });

  test("an exact 0.5 mg tie rounds half up and states D24", () => {
    // 170 × 61.2 = 10404. √(10404/3600) = √2.89 = 1.70 exactly.
    // 175 × 1.70 = 297.50 → 298.
    const result = dose("F08", { heightCm: "170", weightKg: "61.2" });
    assert.equal(result.bsa.used, "1.70");
    const paclitaxel = drug(result, "paclitaxel");
    assert.equal(paclitaxel.fullUnrounded, "297.50");
    assert.equal(paclitaxel.finalDoseMg, 298);
    assert.equal(paclitaxel.finalHalfway, true);
    assert.equal(paclitaxel.ruleNotes[0], "297.50 mg rounded half up to 298 mg (10 Dec 2026).");
    assert.equal(paclitaxel.ruleNotes[0].includes("Rule not confirmed"), false);
  });

  test("reduction of an exact halfway dose uses ×0.8 before rounding", () => {
    // 150 × 27 = 4050. √ = 1.060660… → 1.06 m².
    // 175 × 1.06 = 185.50 → full dose 186 (halfway).
    // 185.50 × 0.8 = 148.40 → 148.
    // Rounding first and then ×0.8 would be 186 × 0.8 = 148.8 → 149.
    const result = dose("F08", {
      heightCm: "150",
      weightKg: "27",
      reduce: { paclitaxel: true },
    });
    const paclitaxel = drug(result, "paclitaxel");
    assert.equal(result.bsa.used, "1.06");
    assert.equal(paclitaxel.fullDoseMg, 186);
    assert.equal(paclitaxel.fullHalfway, true);
    assert.equal(paclitaxel.reducedUnrounded, "148.40");
    assert.equal(paclitaxel.finalDoseMg, 148);
    assert.notEqual(paclitaxel.finalDoseMg, 149);
  });
});

describe("both caps together", () => {
  test("175 cm, 110 kg, age 50, creatinine 60, AUC 5", () => {
    // BSA √(19250/3600) = 2.312406… → 2.00 m².
    // CrCl = 85×90×110 / (81×60) = 173.148148… mL/min. Weight is not capped.
    // Calvert = 990.740741… → 700 mg.
    const result = dose("F08", {
      heightCm: "175",
      weightKg: "110",
      ageYears: "50",
      creatinineUmolL: "60",
    });
    assert.equal(result.bsa.rawDisplay, "2.312406");
    assert.equal(result.bsa.used, "2.00");
    assert.match(result.bsa.warning, /Uncapped BSA: 2\.312406 m²/);
    assert.equal(result.crcl.display, "173.1");
    assert.equal(drug(result, "paclitaxel").finalDoseMg, 350);
    assert.match(drug(result, "carboplatin").capWarning, /Uncapped dose: 990\.500000 mg/);
    assert.equal(drug(result, "carboplatin").finalDoseMg, 700);

    const weekly = dose("F06", {
      heightCm: "175",
      weightKg: "110",
      ageYears: "50",
      creatinineUmolL: "60",
    });
    assert.equal(drug(weekly, "paclitaxel").finalDoseMg, 160);

    const gem = dose("F15", {
      heightCm: "175",
      weightKg: "110",
      ageYears: "50",
      creatinineUmolL: "60",
      reduce: { gemcitabine: true, carboplatin: true },
    });
    assert.equal(drug(gem, "gemcitabine").fullDoseMg, 2000);
    assert.equal(drug(gem, "gemcitabine").finalDoseMg, 1600);
    assert.equal(drug(gem, "carboplatin").fullDoseMg, 700);
    assert.equal(drug(gem, "carboplatin").finalDoseMg, 560);
    assert.equal(drug(gem, "gemcitabine").days, "Days 1 and 8");
    assert.equal(gem.drugs.some((item) => item.id === "gemcitabine-day8"), false);
  });
});

describe("invalid inputs", () => {
  const badValues = [
    ["", "missing"],
    ["   ", "missing"],
    ["0", "zero"],
    ["0.0", "zero"],
    ["-1", "negative"],
    ["-0.1", "negative"],
    ["abc", "not a number"],
    ["60kg", "not a number"],
    ["60 kg", "not a number"],
    ["1,70", "not a number"],
    ["NaN", "not a number"],
    ["Infinity", "not a number"],
    ["1e2", "not a number"],
  ];

  for (const field of ["heightCm", "weightKg", "ageYears", "creatinineUmolL"]) {
    for (const [value, fragment] of badValues) {
      test(`${field} rejects ${JSON.stringify(value)}`, () => {
        const result = dose("F08", { [field]: value });
        assert.equal(result.ok, false);
        assert.equal(result.drugs, undefined);
        assert.ok(result.errors.some((error) => error.field === field));
        assert.match(result.errors.find((error) => error.field === field).message, new RegExp(fragment, "i"));
      });
    }
  }

  test("null and undefined are missing", () => {
    for (const value of [null, undefined]) {
      const result = dose("F08", { weightKg: value });
      assert.equal(result.ok, false);
      assert.match(result.errors[0].message, /missing/i);
    }
  });

  test("several faults are reported together", () => {
    const result = checkDose("F08", {
      heightCm: "",
      weightKg: "0",
      ageYears: "-3",
      creatinineUmolL: "no",
      auc: 5,
    });
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 4);
  });

  test("AUC outside 1 to 7 is refused", () => {
    for (const auc of [0, -1, 8, 5.5, "5.5", "six", "1e1"]) {
      const result = dose("F08", { auc });
      assert.equal(result.ok, false, `AUC ${auc}`);
      assert.match(result.errors[0].message, /1 to 7/);
      assert.equal(result.drugs, undefined);
    }
    const missing = dose("F08", { auc: "" });
    assert.equal(missing.ok, false);
    assert.match(missing.errors[0].message, /missing/i);
  });

  test("decimal inputs and an integer-valued AUC are accepted", () => {
    // 160.5 × 60.5 / 3600, √ = 1.642343… → 1.64 m². 175 × 1.64 = 287 exactly.
    const result = dose("F08", { heightCm: "160.5", weightKg: "60.5", auc: "5.0" });
    assert.equal(result.ok, true);
    assert.equal(result.bsa.rawDisplay, "1.642343");
    assert.equal(result.bsa.used, "1.64");
    assert.equal(drug(result, "paclitaxel").finalDoseMg, 287);
    assert.equal(result.inputs.auc, 5);
    assert.equal(dose("F08", { heightCm: "+160" }).ok, true);
  });

  test("age outside 16 to 139 years is refused and no dose is returned", () => {
    for (const ageYears of ["12", "15", "15.9", "11", "139.1", "140", "145"]) {
      const result = dose("F08", { ageYears });
      assert.equal(result.ok, false, ageYears);
      assert.equal(result.drugs, undefined);
      assert.equal(result.errors[0].message, "Age must be from 16 to 139 years.");
    }
    assert.equal(dose("F08", { ageYears: "18" }).ok, true);
    assert.equal(dose("F08", { ageYears: "90" }).ageCheckWarning, null);
    const ninetyOne = dose("F08", { ageYears: "91" });
    assert.equal(ninetyOne.ok, true);
    assert.match(ninetyOne.ageCheckWarning, /Check age/);
    assert.match(ninetyOne.ageCheckWarning, /18–92/);
    assert.match(ninetyOne.ageCheckWarning, /still calculated/);
    const oneThirtyNine = dose("F08", { ageYears: "139" });
    assert.equal(oneThirtyNine.ok, true);
    assert.match(oneThirtyNine.ageCheckWarning, /Check age/);
    assert.equal(drug(oneThirtyNine, "paclitaxel").finalDoseMg, drug(dose("F08"), "paclitaxel").finalDoseMg);
  });

  test("a height under 3 cm is refused as metres and states the window", () => {
    const result = dose("F08", { heightCm: "1.65" });
    assert.equal(result.ok, false);
    assert.equal(result.drugs, undefined);
    assert.equal(result.errors[0].message, "Height looks like metres; enter cm. Height must be 100–220 cm.");
    const zero = dose("F08", { heightCm: "0" });
    assert.match(zero.errors[0].message, /zero/);
  });

  test("an unknown regimen is not calculated", () => {
    const result = checkDose("F99", { heightCm: "160", weightKg: "60", ageYears: "60", creatinineUmolL: "80", auc: 5 });
    assert.equal(result.ok, false);
    assert.match(result.errors[0].message, /not in this checker/);
  });
});

describe("D25, D26 and D27", () => {
  test("each regimen opens on the AUC printed on its form, and 1 to 7 remain available", () => {
    assert.equal(REGIMENS.F08.defaultAuc, 5);
    assert.equal(REGIMENS.F06.defaultAuc, 4);
    assert.equal(REGIMENS.F15.defaultAuc, 4);
    assert.equal(aucRangeWarning("F08", 5), null);
    assert.equal(aucRangeWarning("F08", 7), null);
    assert.match(aucRangeWarning("F08", 4), /outside the range printed on the form \(AUC 5–7\)/);
    assert.match(aucRangeWarning("F08", 1), /still calculated/);
    assert.equal(aucRangeWarning("F06", 4), null);
    assert.equal(aucRangeWarning("F06", 6), null);
    assert.match(aucRangeWarning("F06", 3), /AUC 4–6/);
    assert.match(aucRangeWarning("F06", 7), /AUC 4–6/);
    assert.equal(aucRangeWarning("F15", 4), null);
    assert.match(aucRangeWarning("F15", 5), /AUC 4\)/);
  });

  test("an AUC outside the printed range still returns the dose", () => {
    const outside = dose("F08", { auc: 4 });
    assert.equal(outside.ok, true);
    assert.match(outside.aucRangeWarning, /outside the range printed on the form/);
    assert.equal(drug(outside, "carboplatin").finalDoseMg, 352);

    const f15 = dose("F15", { auc: 5 });
    assert.equal(f15.ok, true);
    assert.match(f15.aucRangeWarning, /printed on the form \(AUC 4\)/);
    assert.equal(drug(f15, "gemcitabine").finalDoseMg, 1630);
    assert.equal(drug(f15, "carboplatin").finalDoseMg, 440);

    const inside = dose("F15", { auc: 4 });
    assert.equal(inside.aucRangeWarning, null);
    assert.equal(drug(inside, "carboplatin").finalDoseMg, 352);
  });

  test("the inclusive input window is accepted and the neighbours are refused", () => {
    assert.equal(dose("F08", { heightCm: "100", weightKg: "25", ageYears: "16", creatinineUmolL: "10" }).ok, true);
    assert.equal(dose("F08", { ageYears: "18", creatinineUmolL: "20" }).ok, true);
    assert.equal(dose("F08", { heightCm: "220", weightKg: "200", ageYears: "139", creatinineUmolL: "1000" }).ok, true);

    assert.equal(dose("F08", { heightCm: "99.9" }).errors[0].message, "Height must be 100–220 cm.");
    assert.equal(dose("F08", { heightCm: "220.1" }).errors[0].message, "Height must be 100–220 cm.");
    const three = dose("F08", { heightCm: "3" });
    assert.equal(three.errors[0].message, "Height must be 100–220 cm.");
    assert.doesNotMatch(three.errors[0].message, /metres/);
    assert.equal(
      dose("F08", { heightCm: "2.99" }).errors[0].message,
      "Height looks like metres; enter cm. Height must be 100–220 cm.",
    );

    assert.equal(dose("F08", { weightKg: "24.9" }).errors[0].message, "Weight must be 25–200 kg.");
    assert.equal(dose("F08", { weightKg: "200.1" }).errors[0].message, "Weight must be 25–200 kg.");
    assert.equal(dose("F08", { creatinineUmolL: "10" }).ok, true);
    assert.equal(
      dose("F08", { creatinineUmolL: "9.9" }).errors[0].message,
      "Creatinine looks like mg/dL; enter µmol/L. Creatinine must be 10–1000 µmol/L.",
    );
    const highCreatinine = dose("F08", { creatinineUmolL: "1000.1" });
    assert.equal(highCreatinine.errors[0].message, "Creatinine must be 10–1000 µmol/L.");
    assert.doesNotMatch(highCreatinine.errors[0].message, /mg\/dL/);

    const both = dose("F08", { heightCm: "1.65", creatinineUmolL: "0.8" });
    assert.equal(both.ok, false);
    assert.equal(both.errors.length, 2);
  });
});

describe("open items stay open", () => {
  test("the open-item list names each unresolved rule and does not invent one", () => {
    const ids = OPEN_ITEMS.map((item) => item.id);
    assert.deepEqual(ids, ["halfway", "lab-row"]);
    for (const item of OPEN_ITEMS) {
      assert.match(item.text, /Rule not confirmed/);
    }
  });
});

describe("D29, D30 and D31", () => {
  test("age 16 to 17 is accepted with the adult-validation warning and a dose is returned", () => {
    for (const ageYears of ["16", "17", "17.9"]) {
      const result = dose("F08", { ageYears });
      assert.equal(result.ok, true, ageYears);
      assert.equal(result.ageCheckWarning, "Check age: Cockcroft-Gault is validated in adults.");
      assert.equal(typeof drug(result, "carboplatin").finalDoseMg, "number");
    }
    assert.equal(dose("F08", { ageYears: "18" }).ageCheckWarning, null);
    assert.equal(dose("F08", { ageYears: "15.9" }).ok, false);
  });

  test("creatinine 10 is accepted and 9.9 is refused with the new window", () => {
    assert.equal(dose("F08", { creatinineUmolL: "10" }).ok, true);
    const below = dose("F08", { creatinineUmolL: "9.9" });
    assert.equal(below.ok, false);
    assert.equal(
      below.errors[0].message,
      "Creatinine looks like mg/dL; enter µmol/L. Creatinine must be 10–1000 µmol/L.",
    );
  });

  test("CrCl rounds half up to one decimal and Calvert uses that value", () => {
    const result = dose("F08");
    assert.equal(result.crcl.display, "63.0");
    assert.deepEqual(result.crcl.exact, { num: "63", den: "1" });
    assert.equal(drug(result, "carboplatin").finalDoseMg, 440);
    assert.ok(result.crcl.steps.includes("Round to one decimal place"));
    assert.deepEqual(roundHalfUpDecimal(1005, 100, 1), { text: "10.1", scaled: "101", halfway: true });
  });
});
