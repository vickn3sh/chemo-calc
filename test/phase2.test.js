/**
 * Phase 2 worked examples. Expected doses follow the phase 2 outline,
 * decisions D1–D47, and the clinician milligram rule of 11 Dec 2026:
 * unrounded final dose under 50 mg → half up to 2 decimal places;
 * 50 mg or more → whole milligrams (D24).
 *
 * The shared patient is 160 cm, 60 kg, age 60, creatinine 80 µmol/L.
 * BSA = √(9600/3600) = 1.63 m². These inputs are for testing only.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import {
  REGIMEN_ORDER,
  REGIMENS,
  checkDose,
  roundFinalMgDose,
} from "../js/engine.js";

const base = {
  heightCm: "160",
  weightKg: "60",
  ageYears: "60",
  creatinineUmolL: "80",
  auc: 5,
};

function run(id, overrides = {}) {
  return checkDose(id, { ...base, ...overrides });
}

function drug(result, id) {
  const found = result.drugs.find((item) => item.id === id);
  assert.ok(found, `missing ${id}`);
  return found;
}

describe("final milligram rounding", () => {
  test("boundaries use the unrounded final dose, not the rounded one", () => {
    const under = roundFinalMgDose("49.994");
    assert.equal(under.text, "49.99");
    assert.equal(under.places, 2);
    assert.match(under.rule, /2 decimal places: 49\.99 mg/);

    const halfway = roundFinalMgDose("49.995");
    assert.equal(halfway.text, "50.00");
    assert.equal(halfway.places, 2);
    assert.equal(halfway.halfway, true);
    assert.equal(
      halfway.rule,
      "49.995 mg is under 50 mg, so it stays at 2 decimal places and rounds half up to 50.00 mg.",
    );

    const exact = roundFinalMgDose("50");
    assert.equal(exact.text, "50");
    assert.equal(exact.places, 0);
    assert.match(exact.rule, /nearest whole mg: 50 mg/);

    assert.equal(roundFinalMgDose("0.5").text, "0.50");
    assert.equal(roundFinalMgDose("1.65").text, "1.65");
  });

  test("a 20% reduction that crosses under 50 mg changes the rounding rule", () => {
    // 144 × 25 = 3600, so BSA is exactly 1.00 m². Doxorubicin 50 × 1.00 = 50 mg.
    // 50 × 0.8 = 40 mg, which is under 50 mg, so 2 decimal places.
    const result = run("F02", {
      heightCm: "144",
      weightKg: "25",
      reduce: { doxorubicin: true },
    });
    assert.equal(result.ok, true);
    const doxorubicin = drug(result, "doxorubicin");
    assert.equal(doxorubicin.fullDoseText, "50");
    assert.equal(doxorubicin.finalDoseText, "40.00");
    assert.equal(doxorubicin.reductionApplied, true);
    assert.ok(doxorubicin.steps.some((step) => step.includes("2 decimal places: 40.00 mg")));
  });
});

describe("phase 2 regimens", () => {
  test("the list is the 14 regimens, without the duplicate forms", () => {
    assert.equal(Object.keys(REGIMENS).length, 14);
    assert.equal(REGIMENS.F10, undefined);
    assert.equal(REGIMENS.F11, undefined);
    assert.equal(REGIMENS.F16, undefined);
    assert.deepEqual(REGIMEN_ORDER.filter((id) => ["F12", "F13", "F17", "F09"].includes(id)), [
      "F12",
      "F13",
      "F17",
      "F09",
    ]);
  });

  test("grey subtitles are the printed titles, with the two approved corrections", () => {
    assert.equal(REGIMENS.F01.indication.includes("CERVIVAL"), false);
    assert.match(REGIMENS.F01.indication, /ADVANCED CERVICAL CARCINOMA/);
    assert.equal(REGIMENS.F01.indication.endsWith("."), false);
    assert.equal(REGIMENS.F07.indication.endsWith("."), false);
    assert.match(REGIMENS.F07.indication, /Carboplatin regimen$/);
    assert.match(REGIMENS.F06.indication, /DOSE DENSE WEEKLY PACLITAXEL \(1 HOUR\)/);
    assert.equal(
      REGIMENS.F08.indication,
      "Epithelial Ovarian Carcinoma / Uterine Papillary Serous Carcinoma",
    );
    assert.equal(
      REGIMENS.F08.sourceDetail,
      "EPITHELIAL OVARIAN CARCINOMA\nPACLITAXEL (3 HOURS)\nCARBOPLATIN REGIME\n\nUTERINE PAPILLARY SEROUS CARCINOMA\nPACLITAXEL (3 HOURS)\nCARBOPLATIN REGIME",
    );
    assert.match(REGIMENS.F15.indication, /Carboplatin Regimen \(For A\)/);
    assert.match(REGIMENS.F09.indication, /CISPLATIN \(BEP\) REGIME/);
    assert.match(REGIMENS.F12.indication, /METHOTREXATE AND FOLINIC ACID REGIME/);
    assert.match(REGIMENS.F17.indication, /EMA-CO REGIME \(HIGH RISK\)/);
  });

  test("F01 ECOG 0, 1 and 2 select 100, 75 and 50 mg/m²", () => {
    const eco0 = drug(run("F01", { ecog: 0 }), "cisplatin");
    assert.equal(eco0.finalDoseText, "163");
    assert.equal(eco0.basis, "100 mg/m²");
    const eco1 = drug(run("F01", { ecog: "1" }), "cisplatin");
    assert.equal(eco1.finalDoseText, "122");
    assert.equal(eco1.basis, "75 mg/m²");
    const eco2 = drug(run("F01", { ecog: 2 }), "cisplatin");
    assert.equal(eco2.finalDoseText, "82");
    assert.equal(eco2.basis, "50 mg/m²");
    assert.equal(run("F01").ok, false);
    assert.match(run("F01", { ecog: 3 }).errors[0].message, /0, 1 or 2/);
    assert.equal(REGIMENS.F01.ecogNote, "ECOG 3–4: Possibility of abandoning Chemotherapy. No dose.");
  });

  test("F02 doxorubicin 82 mg and cisplatin 122 mg", () => {
    const result = run("F02");
    assert.equal(drug(result, "doxorubicin").finalDoseText, "82");
    assert.equal(drug(result, "cisplatin").finalDoseText, "122");
    assert.equal(result.crcl, null);
  });

  test("F03 paclitaxel 220 mg and cisplatin 122 mg on day 2", () => {
    const result = run("F03");
    assert.equal(drug(result, "paclitaxel").finalDoseText, "220");
    assert.equal(drug(result, "cisplatin").finalDoseText, "122");
    assert.equal(drug(result, "cisplatin").days, "Day 2");
  });

  test("F04 paclitaxel 220 mg and cisplatin 163 mg", () => {
    const result = run("F04");
    assert.equal(drug(result, "paclitaxel").finalDoseText, "220");
    assert.equal(drug(result, "cisplatin").finalDoseText, "163");
    assert.equal(drug(result, "cisplatin").basis, "100 mg/m²");
  });

  test("F05 mitomycin 16.30 mg and fluorouracil 815 mg", () => {
    const result = run("F05");
    assert.equal(drug(result, "mitomycin").finalDoseText, "16.30");
    assert.equal(drug(result, "fluorouracil").finalDoseText, "815");
    assert.equal(drug(result, "fluorouracil").days, "Days 1, 2 and 3");
  });

  test("F07 carboplatin defaults to AUC 5 and caps at 700 mg", () => {
    const usual = run("F07", { auc: 5 });
    assert.equal(drug(usual, "carboplatin").finalDoseText, "440");
    assert.equal(REGIMENS.F07.defaultAuc, 5);
    const capped = run("F07", {
      heightCm: "175",
      weightKg: "110",
      ageYears: "50",
      creatinineUmolL: "60",
      auc: 5,
    });
    assert.equal(drug(capped, "carboplatin").finalDoseText, "700");
    assert.match(drug(capped, "carboplatin").capWarning, /700 mg/);
    const reduced = run("F07", {
      heightCm: "175",
      weightKg: "110",
      ageYears: "50",
      creatinineUmolL: "60",
      auc: 5,
      reduce: { carboplatin: true },
    });
    assert.equal(drug(reduced, "carboplatin").finalDoseText, "560");
  });

  test("F09 BEP doses, bleomycin day label, and 20% on bleomycin", () => {
    const result = run("F09");
    assert.equal(drug(result, "cisplatin").finalDoseText, "32.60");
    assert.equal(drug(result, "etoposide").finalDoseText, "163");
    assert.equal(drug(result, "bleomycin-15").finalDoseText, "15");
    assert.equal(drug(result, "bleomycin-15").unit, "units");
    assert.equal(drug(result, "bleomycin-30").days, "Day 6 or Day 8");
    assert.equal(drug(result, "bleomycin-30").finalDoseText, "30");
    const reduced = run("F09", { reduce: { bleomycin: true, cisplatin: true, etoposide: true } });
    assert.equal(drug(reduced, "bleomycin-15").finalDoseText, "12");
    assert.equal(drug(reduced, "bleomycin-30").finalDoseText, "24");
    assert.equal(drug(reduced, "bleomycin-15").reductionApplied, true);
    assert.equal(drug(reduced, "cisplatin").reductionApplied, true);
  });

  test("F12 methotrexate 50 mg and folinic acid 15.00 mg, including 20%", () => {
    const result = run("F12");
    assert.equal(drug(result, "methotrexate").finalDoseText, "50");
    assert.equal(drug(result, "methotrexate").days, "Days 1, 3, 5, 7 and 9");
    assert.equal(drug(result, "folinic").finalDoseText, "15.00");
    assert.equal(result.bsa, null);
    const reduced = run("F12", { reduce: { methotrexate: true, folinic: true } });
    assert.equal(drug(reduced, "methotrexate").finalDoseText, "40.00");
    assert.equal(drug(reduced, "folinic").finalDoseText, "12.00");
  });

  test("F13 EMA keeps methotrexate 300 mg/m² and actinomycin 0.50 mg", () => {
    const result = run("F13");
    assert.equal(drug(result, "etoposide").finalDoseText, "163");
    assert.equal(drug(result, "methotrexate").finalDoseText, "489");
    assert.equal(drug(result, "methotrexate").basis, "300 mg/m²");
    const actinomycin = drug(result, "actinomycin");
    assert.equal(actinomycin.finalDoseText, "0.50");
    assert.ok(actinomycin.steps.some((step) => step.includes("2 decimal places: 0.50 mg")));
    assert.equal(drug(result, "folinic").finalDoseText, "15.00");
    const reduced = run("F13", { reduce: { actinomycin: true } });
    assert.equal(drug(reduced, "actinomycin").finalDoseText, "0.40");
  });

  test("F14 gemcitabine Day 8 equals Day 1", () => {
    const result = run("F14");
    const gemcitabine = drug(result, "gemcitabine");
    assert.equal(gemcitabine.finalDoseText, "1630");
    assert.equal(gemcitabine.days, "Days 1 and 8");
    assert.equal(result.drugs.filter((item) => item.name === "Gemcitabine").length, 1);
    assert.ok(gemcitabine.steps.some((step) => step.includes("Day 8 equals this Day 1 dose")));
    assert.ok(gemcitabine.steps.some((step) => step.includes("ANC/platelet table is not used")));
  });

  test("the carboplatin halfway note is the same on every carboplatin regimen", () => {
    const expected = "531.500000 mg rounded half up to 532 mg. This halfway value is the full dose, before the reduction.";
    const input = {
      heightCm: "100",
      weightKg: "25",
      ageYears: "16",
      creatinineUmolL: "40",
      auc: 5,
      reduce: { carboplatin: true },
    };
    for (const id of ["F06", "F07", "F08", "F15"]) {
      const carboplatin = drug(run(id, input), "carboplatin");
      assert.equal(carboplatin.finalDoseText, "425", id);
      assert.equal(carboplatin.steps.includes(expected), true, id);
      assert.equal(carboplatin.ruleNotes.includes(expected), true, id);
    }
  });

  test("Paclitaxel / Carboplatin is the merged F08 entry at 285 mg and 440 mg", () => {
    const result = run("F08");
    assert.equal(drug(result, "paclitaxel").finalDoseText, "285");
    assert.equal(drug(result, "carboplatin").finalDoseText, "440");
    assert.equal(drug(result, "paclitaxel").days, "Day 1");
    assert.equal(drug(result, "carboplatin").days, "Day 1");
    assert.equal(REGIMENS.F08.defaultAuc, 5);
    assert.equal(REGIMENS.F08.paclitaxelMgPerM2, 175);
  });

  test("F17 EMA-CO uses methotrexate 200 mg/m² and shows vincristine to 2 decimals", () => {
    const result = run("F17");
    assert.equal(drug(result, "etoposide").finalDoseText, "163");
    assert.equal(drug(result, "methotrexate").finalDoseText, "326");
    assert.equal(drug(result, "methotrexate").basis, "200 mg/m²");
    assert.equal(drug(result, "actinomycin").finalDoseText, "0.50");
    assert.equal(drug(result, "folinic").days, "Day 2 and Day 3");
    assert.equal(drug(result, "vincristine").finalDoseText, "1.63");
    assert.equal(drug(result, "vincristine").capWarning, null);
    assert.equal(drug(result, "cyclophosphamide").finalDoseText, "978");
    const atOneSixFive = run("F17", { heightCm: "165", weightKg: "59.4" });
    const vincristine = drug(atOneSixFive, "vincristine");
    assert.equal(atOneSixFive.bsa.used, "1.65");
    assert.equal(vincristine.finalDoseText, "1.65");
    assert.ok(vincristine.steps.some((step) => step.includes("2 decimal places: 1.65 mg")));
    const cappedBsa = run("F17", { heightCm: "190", weightKg: "120" });
    assert.equal(cappedBsa.bsa.used, "2.00");
    assert.equal(drug(cappedBsa, "vincristine").finalDoseText, "2.00");
    assert.equal(drug(cappedBsa, "vincristine").capWarning, null);
    assert.equal(drug(cappedBsa, "cyclophosphamide").finalDoseText, "1200");
    assert.equal(drug(cappedBsa, "cyclophosphamide").capWarning, null);
  });

  test("20% reduction can be switched on for every F17 drug", () => {
    const result = run("F17", {
      reduce: {
        etoposide: true,
        methotrexate: true,
        actinomycin: true,
        folinic: true,
        vincristine: true,
        cyclophosphamide: true,
      },
    });
    assert.equal(drug(result, "etoposide").finalDoseText, "130");
    assert.equal(drug(result, "methotrexate").finalDoseText, "261");
    assert.equal(drug(result, "actinomycin").finalDoseText, "0.40");
    assert.equal(drug(result, "folinic").finalDoseText, "12.00");
    assert.equal(drug(result, "vincristine").finalDoseText, "1.30");
    assert.equal(drug(result, "cyclophosphamide").finalDoseText, "782");
    for (const item of result.drugs) assert.equal(item.reductionApplied, true);
  });
});

describe("D33 flags", () => {
  test("age 16 is the lower boundary and the 16–17 flag is only when clearance is used", () => {
    assert.equal(run("F08", { ageYears: "15.9" }).ok, false);
    const sixteen = run("F08", { ageYears: "16" });
    assert.equal(sixteen.ok, true);
    assert.equal(sixteen.ageCheckWarning, "Check age: Cockcroft-Gault is validated in adults.");
    const seventeen = run("F07", { ageYears: "17", auc: 5 });
    assert.equal(seventeen.ageCheckWarning, "Check age: Cockcroft-Gault is validated in adults.");
    const flat = run("F01", { ageYears: "16", ecog: 0 });
    assert.equal(flat.ok, true);
    assert.equal(flat.ageCheckWarning, null);
    assert.equal(run("F01", { ageYears: "18", ecog: 1 }).ageCheckWarning, null);
  });

  test("creatinine above 100 µmol/L is flagged and still calculated, including at 121", () => {
    const at100 = run("F07", { creatinineUmolL: "100", auc: 5 });
    assert.equal(at100.ok, true);
    assert.equal(at100.creatinineFlag, null);
    assert.equal(typeof drug(at100, "carboplatin").finalDoseMg, "number");
    const above = run("F07", { creatinineUmolL: "100.1", auc: 5 });
    assert.equal(above.creatinineFlag, "may require AUC reduction if not improving after hydration");
    assert.equal(typeof drug(above, "carboplatin").finalDoseMg, "number");
    const high = run("F08", { creatinineUmolL: "121", auc: 5 });
    assert.equal(high.ok, true);
    assert.equal(high.creatinineFlag, "may require AUC reduction if not improving after hydration");
    assert.equal(high.crcl.capApplied, false);
    assert.equal(typeof drug(high, "carboplatin").finalDoseMg, "number");
    const notAuc = run("F02", { creatinineUmolL: "121" });
    assert.equal(notAuc.creatinineFlag, null);
    assert.equal(notAuc.inputs.creatinineUmolL, null);
    assert.equal(drug(notAuc, "doxorubicin").finalDoseText, "82");
    const elderly = run("F01", { ageYears: "91", ecog: 0 });
    assert.equal(elderly.ok, true);
    assert.equal(elderly.ageCheckWarning, null);
    const flatOnly = checkDose("F12", {});
    assert.equal(flatOnly.creatinineFlag, null);
    assert.equal(flatOnly.inputs.creatinineUmolL, null);
  });
});

describe("age scope and creatinine field", () => {
  test("age 15 is refused on a BSA regimen and on Phase 1; age 16 is accepted", () => {
    const youngBsa = checkDose("F01", { heightCm: "160", weightKg: "60", ageYears: "15", ecog: 0 });
    assert.equal(youngBsa.ok, false);
    assert.match(youngBsa.errors[0].message, /16 to 139/);
    const youngPhase1 = checkDose("F08", {
      heightCm: "160",
      weightKg: "60",
      ageYears: "15",
      creatinineUmolL: "80",
      auc: 5,
    });
    assert.equal(youngPhase1.ok, false);
    assert.match(youngPhase1.errors[0].message, /16 to 139/);

    const age16Bsa = checkDose("F01", { heightCm: "160", weightKg: "60", ageYears: "16", ecog: 0 });
    assert.equal(age16Bsa.ok, true);
    assert.equal(age16Bsa.ageCheckWarning, null);
    assert.equal(age16Bsa.inputs.creatinineUmolL, null);
    const age16Phase1 = checkDose("F08", {
      heightCm: "160",
      weightKg: "60",
      ageYears: "16",
      creatinineUmolL: "80",
      auc: 5,
    });
    assert.equal(age16Phase1.ok, true);
    assert.equal(age16Phase1.ageCheckWarning, "Check age: Cockcroft-Gault is validated in adults.");
  });

  test("BSA-only regimens calculate without creatinine, and the screen does not ask for it", () => {
    const result = checkDose("F02", { heightCm: "160", weightKg: "60", ageYears: "60" });
    assert.equal(result.ok, true);
    assert.equal(result.inputs.creatinineUmolL, null);
    assert.equal(result.creatinineFlag, null);
    const missing = checkDose("F08", { heightCm: "160", weightKg: "60", ageYears: "60", auc: 5 });
    assert.equal(missing.ok, false);
    assert.equal(missing.errors[0].field, "creatinineUmolL");
    const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
    assert.equal(app.includes("regimenUsesCrCl(regimen)"), true);
    assert.equal(app.includes('days === "Day 1"'), false);
    assert.equal(app.includes('days === "Day 8"'), false);
  });
});

describe("printed day text", () => {
  test("Day 1 and Day 8 stay on the drug, and F13 folinic acid is Day 2", () => {
    const f03 = run("F03");
    assert.equal(drug(f03, "paclitaxel").days, "Day 1");
    assert.equal(drug(f03, "cisplatin").days, "Day 2");
    assert.equal(drug(run("F04"), "paclitaxel").days, "Day 1");
    assert.equal(drug(run("F05"), "mitomycin").days, "Day 1");
    const f17 = run("F17");
    assert.equal(drug(f17, "methotrexate").days, "Day 1");
    assert.equal(drug(f17, "vincristine").days, "Day 8");
    assert.equal(drug(f17, "cyclophosphamide").days, "Day 8");
    assert.equal(drug(run("F13"), "folinic").days, "Day 2");
    const merged = run("F08");
    assert.equal(drug(merged, "paclitaxel").days, "Day 1");
    assert.equal(drug(merged, "carboplatin").days, "Day 1");
    assert.equal(drug(run("F09"), "bleomycin-30").days, "Day 6 or Day 8");
    assert.equal(REGIMENS.F01.components[0].days, null);
    assert.equal(REGIMENS.F07.components[0].days, null);
  });
});

describe("later days", () => {
  test("F06 Day 8 and Day 15 use the Day 1 paclitaxel dose", () => {
    const result = run("F06", { auc: 4 });
    const paclitaxel = drug(result, "paclitaxel");
    assert.equal(result.drugs.filter((item) => item.id === "paclitaxel").length, 1);
    assert.equal(paclitaxel.days, "Days 1, 8 and 15");
    assert.equal(paclitaxel.finalDoseText, "130");
    assert.ok(paclitaxel.steps.some((step) => step.includes("Day 8 and Day 15 equal this Day 1 dose")));
  });
});
