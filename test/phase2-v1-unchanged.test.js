/**
 * Unchanged v1 rows that v2 says were rechecked.
 * P0 = 158 cm, 62 kg, age 55, creatinine 70. PC = 180 cm, 100 kg.
 * F02-06 is a v2 change (41.50 mg), so it is not reasserted as v1's 42 mg.
 * F17-09 is omitted.
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { REGIMENS, checkDose } from "../js/engine.js";

const P0 = { heightCm: "158", weightKg: "62", ageYears: "55", creatinineUmolL: "70" };
const PC = { heightCm: "180", weightKg: "100", ageYears: "55", creatinineUmolL: "70" };

function ok(id, extra = {}) {
  const result = checkDose(id, { auc: 5, ...P0, ...extra });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  return result;
}

function mg(result, id) {
  return result.drugs.find((item) => item.id === id).finalDoseText;
}

describe("unchanged v1 rows", () => {
  test("P2-F01-01 to P2-F01-08", () => {
    assert.equal(mg(ok("F01", { ecog: 0 }), "cisplatin"), "165");
    assert.equal(mg(ok("F01", { ecog: 1 }), "cisplatin"), "124");
    assert.equal(mg(ok("F01", { ecog: 2 }), "cisplatin"), "83");
    const cap = ok("F01", { ...PC, ecog: 0 });
    assert.equal(mg(cap, "cisplatin"), "200");
    assert.equal(cap.bsa.capApplied, true);
    assert.equal(mg(ok("F01", { ecog: 1, reduce: { cisplatin: true } }), "cisplatin"), "99");
    assert.equal(mg(ok("F01", { heightCm: "160", weightKg: "59", ecog: 1 }), "cisplatin"), "122");
    for (const ecog of [3, 4]) {
      const refused = checkDose("F01", { ...P0, ecog });
      assert.equal(refused.ok, false);
      assert.equal(refused.drugs, undefined);
    }
    assert.equal(REGIMENS.F01.ecogNote, "ECOG 3–4: Possibility of abandoning Chemotherapy. No dose.");
    const short = checkDose("F01", { ...P0, heightCm: "99", ecog: 0 });
    assert.equal(short.ok, false);
    assert.match(short.errors[0].message, /100–220/);
  });

  test("P2-F02-01 to P2-F02-05, P2-F02-07 and P2-F02-08", () => {
    const p0 = ok("F02");
    assert.equal(mg(p0, "doxorubicin"), "83");
    assert.equal(mg(p0, "cisplatin"), "124");
    const cap = ok("F02", PC);
    assert.equal(mg(cap, "doxorubicin"), "100");
    assert.equal(mg(cap, "cisplatin"), "150");
    assert.equal(cap.bsa.capApplied, true);
    const both = ok("F02", { reduce: { doxorubicin: true, cisplatin: true } });
    assert.equal(mg(both, "doxorubicin"), "66");
    assert.equal(mg(both, "cisplatin"), "99");
    const doxOnly = ok("F02", { reduce: { doxorubicin: true } });
    assert.equal(mg(doxOnly, "doxorubicin"), "66");
    assert.equal(mg(doxOnly, "cisplatin"), "124");
    const other = ok("F02", { heightCm: "160", weightKg: "59" });
    assert.equal(mg(other, "doxorubicin"), "81");
    assert.equal(mg(other, "cisplatin"), "122");
    const upper = ok("F02", { heightCm: "220", weightKg: "200" });
    assert.equal(upper.bsa.used, "2.00");
    assert.equal(mg(upper, "doxorubicin"), "100");
    assert.equal(mg(upper, "cisplatin"), "150");
    const light = checkDose("F02", { ...P0, weightKg: "24.9" });
    assert.equal(light.ok, false);
    assert.match(light.errors[0].message, /25–200/);
  });

  test("P2-F03-01 to P2-F03-07", () => {
    const p0 = ok("F03");
    assert.equal(mg(p0, "paclitaxel"), "223");
    assert.equal(mg(p0, "cisplatin"), "124");
    assert.equal(mg(p0, "cisplatin") === "165", false);
    const halves = ok("F03", { heightCm: "170", weightKg: "61" });
    assert.equal(mg(halves, "paclitaxel"), "230");
    assert.equal(mg(halves, "cisplatin"), "128");
    const other = ok("F03", { heightCm: "160", weightKg: "59" });
    assert.equal(mg(other, "paclitaxel"), "219");
    assert.equal(mg(other, "cisplatin"), "122");
    const cap = ok("F03", { ...PC, reduce: { paclitaxel: true } });
    assert.equal(mg(cap, "paclitaxel"), "216");
    assert.equal(mg(cap, "cisplatin"), "150");
    assert.equal(cap.bsa.capApplied, true);
    const both = ok("F03", { reduce: { paclitaxel: true, cisplatin: true } });
    assert.equal(mg(both, "paclitaxel"), "178");
    assert.equal(mg(both, "cisplatin"), "99");
    const metres = checkDose("F03", { ...P0, heightCm: "1.58" });
    assert.equal(metres.ok, false);
    assert.match(metres.errors[0].message, /metres/);
    const small = ok("F03", { heightCm: "100", weightKg: "25" });
    assert.equal(mg(small, "paclitaxel"), "112");
    assert.equal(mg(small, "cisplatin"), "62");
  });

  test("P2-F04-01 to P2-F04-07", () => {
    const p0 = ok("F04");
    assert.equal(mg(p0, "paclitaxel"), "223");
    assert.equal(mg(p0, "cisplatin"), "165");
    const cap = ok("F04", { heightCm: "220", weightKg: "200" });
    assert.equal(mg(cap, "paclitaxel"), "270");
    assert.equal(mg(cap, "cisplatin"), "200");
    assert.equal(cap.bsa.capApplied, true);
    const cis = ok("F04", { reduce: { cisplatin: true } });
    assert.equal(mg(cis, "paclitaxel"), "223");
    assert.equal(mg(cis, "cisplatin"), "132");
    const halves = ok("F04", { heightCm: "170", weightKg: "61" });
    assert.equal(mg(halves, "paclitaxel"), "230");
    assert.equal(mg(halves, "cisplatin"), "170");
    const small = ok("F04", { heightCm: "100", weightKg: "25" });
    assert.equal(mg(small, "paclitaxel"), "112");
    assert.equal(mg(small, "cisplatin"), "83");
    const heavy = checkDose("F04", { ...P0, weightKg: "201" });
    assert.equal(heavy.ok, false);
    assert.match(heavy.errors[0].message, /25–200/);
    const both = ok("F04", { reduce: { paclitaxel: true, cisplatin: true } });
    assert.equal(mg(both, "paclitaxel"), "178");
    assert.equal(mg(both, "cisplatin"), "132");
  });

  test("P2-F07-01 to P2-F07-11", () => {
    assert.equal(REGIMENS.F07.defaultAuc, 5);
    assert.equal(mg(ok("F07"), "carboplatin"), "520");
    const auc7 = ok("F07", { auc: 7 });
    assert.equal(mg(auc7, "carboplatin"), "700");
    assert.match(auc7.drugs.find((item) => item.id === "carboplatin").capWarning, /700/);
    assert.equal(auc7.aucRangeWarning, null);
    assert.equal(mg(ok("F07", { auc: 7, reduce: { carboplatin: true } }), "carboplatin"), "560");
    assert.equal(mg(ok("F07", { creatinineUmolL: "69" }), "carboplatin"), "526");
    assert.equal(
      mg(ok("F07", { weightKg: "50", creatinineUmolL: "55" }), "carboplatin"),
      "531",
    );
    const outside = ok("F07", { auc: 4 });
    assert.equal(mg(outside, "carboplatin"), "416");
    assert.match(outside.aucRangeWarning, /outside the range/);
    const old = ok("F07", { ageYears: "91" });
    assert.equal(mg(old, "carboplatin"), "353");
    assert.match(old.ageCheckWarning, /Check age/);
    const child = checkDose("F07", { ...P0, ageYears: "12", auc: 5 });
    assert.equal(child.ok, false);
    assert.match(child.errors[0].message, /16 to 139/);
    assert.equal(mg(ok("F07", { creatinineUmolL: "1000" }), "carboplatin"), "153");
    const lowCr = checkDose("F07", { ...P0, creatinineUmolL: "9", auc: 5 });
    assert.equal(lowCr.ok, false);
    assert.match(lowCr.errors[0].message, /mg\/dL/);
    const oldAge = checkDose("F07", { ...P0, ageYears: "140", auc: 5 });
    assert.equal(oldAge.ok, false);
    assert.match(oldAge.errors[0].message, /16 to 139/);
  });

  test("P2-F14-01 to P2-F14-07", () => {
    const p0 = ok("F14");
    assert.equal(mg(p0, "gemcitabine"), "1650");
    assert.equal(p0.drugs.filter((item) => item.id === "gemcitabine").length, 1);
    assert.equal(p0.drugs[0].days, "Days 1 and 8");
    const cap = ok("F14", PC);
    assert.equal(mg(cap, "gemcitabine"), "2000");
    assert.equal(cap.bsa.capApplied, true);
    assert.equal(mg(ok("F14", { reduce: { gemcitabine: true } }), "gemcitabine"), "1320");
    assert.equal(mg(ok("F14", { heightCm: "100", weightKg: "25" }), "gemcitabine"), "830");
    assert.equal(mg(ok("F14", { weightKg: "63" }), "gemcitabine"), "1660");
    assert.equal(REGIMENS.F14.components.some((item) => item.id === "anc"), false);
    const heavy = checkDose("F14", { ...P0, weightKg: "200.1" });
    assert.equal(heavy.ok, false);
    assert.match(heavy.errors[0].message, /25–200/);
  });

  test("P2-F16-01 to P2-F16-09", () => {
    assert.equal(REGIMENS.F16.defaultAuc, 5);
    const p0 = ok("F16");
    assert.equal(mg(p0, "paclitaxel"), "289");
    assert.equal(mg(p0, "carboplatin"), "520");
    const halves = ok("F16", { weightKg: "63" });
    assert.equal(mg(halves, "paclitaxel"), "291");
    assert.equal(mg(halves, "carboplatin"), "527");
    const cap = ok("F16", PC);
    assert.equal(mg(cap, "paclitaxel"), "350");
    assert.equal(mg(cap, "carboplatin"), "700");
    assert.equal(cap.bsa.capApplied, true);
    assert.match(cap.drugs.find((item) => item.id === "carboplatin").capWarning, /700/);
    const both = ok("F16", { ...PC, auc: 7, reduce: { paclitaxel: true, carboplatin: true } });
    assert.equal(mg(both, "paclitaxel"), "280");
    assert.equal(mg(both, "carboplatin"), "560");
    const carboOnly = ok("F16", { auc: 6, reduce: { carboplatin: true } });
    assert.equal(mg(carboOnly, "paclitaxel"), "289");
    assert.equal(mg(carboOnly, "carboplatin"), "499");
    const clearance = ok("F16", { weightKg: "50", creatinineUmolL: "55" });
    assert.equal(mg(clearance, "paclitaxel"), "259");
    assert.equal(mg(clearance, "carboplatin"), "531");
    const outside = ok("F16", { auc: 4 });
    assert.equal(mg(outside, "paclitaxel"), "289");
    assert.equal(mg(outside, "carboplatin"), "416");
    assert.match(outside.aucRangeWarning, /outside the range/);
    const teen = ok("F16", { ageYears: "17" });
    assert.equal(mg(teen, "paclitaxel"), "289");
    assert.equal(mg(teen, "carboplatin"), "697");
    assert.equal(teen.ageCheckWarning, "Check age: Cockcroft-Gault is validated in adults.");
    const lowCr = checkDose("F16", { ...P0, creatinineUmolL: "0.8", auc: 5 });
    assert.equal(lowCr.ok, false);
    assert.match(lowCr.errors[0].message, /mg\/dL/);
  });
});
