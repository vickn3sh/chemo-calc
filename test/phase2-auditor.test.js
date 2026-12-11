/**
 * Dose Auditor phase 2 cases v2 (11 Dec 2026).
 * Patients named in that file: P0 = 158 cm, 62 kg, age 55, creatinine 70 µmol/L
 * (BSA 1.65). PC = 180 cm, 100 kg (BSA capped at 2.00).
 *
 * Bleomycin is asserted as whole units (15/30, or 12/24 with 20%).
 * The auditor file also wrote 15.00/30.00 units. That conflicts with the
 * later instruction that units are not milligrams, so these tests follow
 * whole units.
 *
 * v2 does not restate the unchanged v1 input tables. Rows below are the ones
 * whose inputs and expected doses are written in v2, including rows whose
 * unrounded dose identifies a named patient in the same file.
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkDose, roundFinalMgDose } from "../js/engine.js";

const P0 = {
  heightCm: "158",
  weightKg: "62",
  ageYears: "55",
  creatinineUmolL: "70",
};

function at(id, extra = {}) {
  const result = checkDose(id, { ageYears: "60", creatinineUmolL: "80", ...extra });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  return result;
}

function doseOf(result, drugId) {
  return result.drugs.find((item) => item.id === drugId);
}

describe("auditor v2 filled rows", () => {
  test("P2-F13-01 P0", () => {
    const result = at("F13", P0);
    assert.equal(result.bsa.used, "1.65");
    assert.equal(doseOf(result, "etoposide").finalDoseText, "165");
    assert.equal(doseOf(result, "methotrexate").finalDoseText, "495");
    assert.equal(doseOf(result, "actinomycin").finalDoseText, "0.50");
    assert.equal(doseOf(result, "actinomycin").days, "Days 1 and 2");
    assert.equal(doseOf(result, "folinic").finalDoseText, "15.00");
  });

  test("P2-F13-04 20% actinomycin-D", () => {
    const result = at("F13", { ...P0, reduce: { actinomycin: true } });
    assert.equal(doseOf(result, "actinomycin").finalDoseText, "0.40");
  });

  test("P2-F17-01 P0", () => {
    const result = at("F17", P0);
    assert.equal(doseOf(result, "etoposide").finalDoseText, "165");
    assert.equal(doseOf(result, "methotrexate").finalDoseText, "330");
    assert.equal(doseOf(result, "actinomycin").finalDoseText, "0.50");
    assert.equal(doseOf(result, "folinic").finalDoseText, "15.00");
    assert.equal(doseOf(result, "cyclophosphamide").finalDoseText, "990");
    assert.equal(doseOf(result, "vincristine").finalDoseText, "1.65");
  });

  test("P2-F17-04 20% vincristine", () => {
    const result = at("F17", { ...P0, reduce: { vincristine: true } });
    assert.equal(doseOf(result, "vincristine").finalDoseText, "1.32");
  });

  test("P2-F17-05 150 cm, 60 kg", () => {
    const result = at("F17", { heightCm: "150", weightKg: "60" });
    assert.equal(result.bsa.used, "1.58");
    assert.equal(doseOf(result, "etoposide").finalDoseText, "158");
    assert.equal(doseOf(result, "methotrexate").finalDoseText, "316");
    assert.equal(doseOf(result, "cyclophosphamide").finalDoseText, "948");
    assert.equal(doseOf(result, "vincristine").finalDoseText, "1.58");
  });

  test("P2-F17-06 160 cm, 59 kg", () => {
    const result = at("F17", { heightCm: "160", weightKg: "59" });
    assert.equal(result.bsa.used, "1.62");
    assert.equal(doseOf(result, "vincristine").finalDoseText, "1.62");
    assert.equal(doseOf(result, "etoposide").finalDoseText, "162");
    assert.equal(doseOf(result, "methotrexate").finalDoseText, "324");
    assert.equal(doseOf(result, "cyclophosphamide").finalDoseText, "972");
  });

  test("P2-F17-07 100 cm, 25 kg", () => {
    const result = at("F17", { heightCm: "100", weightKg: "25" });
    assert.equal(result.bsa.used, "0.83");
    assert.equal(doseOf(result, "etoposide").finalDoseText, "83");
    assert.equal(doseOf(result, "methotrexate").finalDoseText, "166");
    assert.equal(doseOf(result, "cyclophosphamide").finalDoseText, "498");
    assert.equal(doseOf(result, "vincristine").finalDoseText, "0.83");
  });

  test("P2-F17-08 20% actinomycin-D", () => {
    const result = at("F17", { ...P0, reduce: { actinomycin: true } });
    assert.equal(doseOf(result, "actinomycin").finalDoseText, "0.40");
  });
});

describe("auditor v2 rows that change under the under-50 mg rule", () => {
  test("P2-F02-06 100 cm, 25 kg", () => {
    const result = at("F02", { heightCm: "100", weightKg: "25" });
    assert.equal(doseOf(result, "doxorubicin").finalDoseText, "41.50");
    assert.equal(doseOf(result, "cisplatin").finalDoseText, "62");
  });

  test("P2-F05-01 to P2-F05-06 mitomycin from the stated unrounded doses", () => {
    const p0 = at("F05", P0);
    assert.equal(doseOf(p0, "mitomycin").finalDoseText, "16.50");
    assert.equal(doseOf(p0, "fluorouracil").finalDoseText, "825");

    const cap = at("F05", { heightCm: "180", weightKg: "100" });
    assert.equal(cap.bsa.used, "2.00");
    assert.equal(doseOf(cap, "mitomycin").finalDoseText, "20.00");

    const reduced = at("F05", { ...P0, reduce: { mitomycin: true } });
    assert.equal(doseOf(reduced, "mitomycin").finalDoseText, "13.20");

    const bsa158 = at("F05", { heightCm: "150", weightKg: "60" });
    assert.equal(doseOf(bsa158, "mitomycin").finalDoseText, "15.80");

    const small = at("F05", { heightCm: "100", weightKg: "25" });
    assert.equal(doseOf(small, "mitomycin").finalDoseText, "8.30");

    const bsa162 = at("F05", { heightCm: "160", weightKg: "59" });
    assert.equal(doseOf(bsa162, "mitomycin").finalDoseText, "16.20");
  });

  test("P2-F09-01 to P2-F09-06 cisplatin in mg and bleomycin in whole units", () => {
    const p0 = at("F09", P0);
    assert.equal(doseOf(p0, "cisplatin").finalDoseText, "33.00");
    assert.equal(doseOf(p0, "bleomycin-15").finalDoseText, "15");
    assert.equal(doseOf(p0, "bleomycin-15").unit, "units");
    assert.equal(doseOf(p0, "bleomycin-30").finalDoseText, "30");
    assert.equal(doseOf(p0, "bleomycin-30").days, "Day 6 or Day 8");

    const cap = at("F09", { heightCm: "180", weightKg: "100" });
    assert.equal(doseOf(cap, "cisplatin").finalDoseText, "40.00");
    assert.equal(doseOf(cap, "bleomycin-15").finalDoseText, "15");
    assert.equal(doseOf(cap, "bleomycin-30").finalDoseText, "30");

    const cisplatinReduced = at("F09", { ...P0, reduce: { cisplatin: true } });
    assert.equal(doseOf(cisplatinReduced, "cisplatin").finalDoseText, "26.40");

    const bleomycinReduced = at("F09", { ...P0, reduce: { bleomycin: true } });
    assert.equal(doseOf(bleomycinReduced, "bleomycin-15").finalDoseText, "12");
    assert.equal(doseOf(bleomycinReduced, "bleomycin-30").finalDoseText, "24");
    assert.ok(
      doseOf(bleomycinReduced, "bleomycin-15").steps.some((step) => step.includes("whole units")),
    );

    const small = at("F09", { heightCm: "100", weightKg: "25" });
    assert.equal(doseOf(small, "cisplatin").finalDoseText, "16.60");

    const largest = at("F09", { heightCm: "220", weightKg: "200" });
    assert.equal(largest.bsa.used, "2.00");
    assert.equal(doseOf(largest, "cisplatin").finalDoseText, "40.00");
  });

  test("P2-F12-01 to P2-F12-05 flat doses with no body size", () => {
    const plain = checkDose("F12", {});
    assert.equal(plain.ok, true);
    assert.equal(plain.inputs.heightCm, null);
    assert.equal(plain.inputs.weightKg, null);
    assert.equal(plain.bsa, null);
    assert.equal(doseOf(plain, "methotrexate").finalDoseText, "50");
    assert.equal(doseOf(plain, "folinic").finalDoseText, "15.00");

    const mtx = checkDose("F12", { reduce: { methotrexate: true } });
    assert.equal(doseOf(mtx, "methotrexate").finalDoseText, "40.00");
    assert.equal(doseOf(mtx, "folinic").finalDoseText, "15.00");

    const fa = checkDose("F12", { reduce: { folinic: true } });
    assert.equal(doseOf(fa, "methotrexate").finalDoseText, "50");
    assert.equal(doseOf(fa, "folinic").finalDoseText, "12.00");

    const both = checkDose("F12", { reduce: { methotrexate: true, folinic: true } });
    assert.equal(doseOf(both, "methotrexate").finalDoseText, "40.00");
    assert.equal(doseOf(both, "folinic").finalDoseText, "12.00");
  });

  test("P2-F13-02, P2-F13-05 and P2-F13-06", () => {
    const p0 = at("F13", P0);
    assert.equal(doseOf(p0, "actinomycin").finalDoseText, "0.50");
    assert.equal(doseOf(p0, "folinic").finalDoseText, "15.00");

    const fa = at("F13", { ...P0, reduce: { folinic: true } });
    assert.equal(doseOf(fa, "folinic").finalDoseText, "12.00");

    const small = at("F13", { heightCm: "100", weightKg: "25" });
    assert.equal(doseOf(small, "etoposide").finalDoseText, "83");
    assert.equal(doseOf(small, "methotrexate").finalDoseText, "249");
    assert.equal(doseOf(small, "actinomycin").finalDoseText, "0.50");
    assert.equal(doseOf(small, "folinic").finalDoseText, "15.00");
  });

  test("P2-F17-02 cap patient and P2-F17-03 partial reduction", () => {
    const cap = at("F17", { heightCm: "180", weightKg: "100" });
    assert.equal(cap.bsa.used, "2.00");
    assert.equal(doseOf(cap, "actinomycin").finalDoseText, "0.50");
    assert.equal(doseOf(cap, "folinic").finalDoseText, "15.00");
    assert.equal(doseOf(cap, "vincristine").finalDoseText, "2.00");
    assert.equal(doseOf(cap, "vincristine").capWarning, null);

    const partial = at("F17", {
      ...P0,
      reduce: { etoposide: true, methotrexate: true, cyclophosphamide: true },
    });
    assert.equal(doseOf(partial, "etoposide").finalDoseText, "132");
    assert.equal(doseOf(partial, "methotrexate").finalDoseText, "264");
    assert.equal(doseOf(partial, "cyclophosphamide").finalDoseText, "792");
    assert.equal(doseOf(partial, "actinomycin").finalDoseText, "0.50");
    assert.equal(doseOf(partial, "folinic").finalDoseText, "15.00");
    assert.equal(doseOf(partial, "vincristine").finalDoseText, "1.65");
  });
});

describe("auditor v2 boundary rows", () => {
  test("P2-B-01 to P2-B-06 doxorubicin around 50 mg", () => {
    assert.equal(doseOf(at("F02", { heightCm: "126", weightKg: "28" }), "doxorubicin").finalDoseText, "49.50");
    assert.equal(doseOf(at("F02", { heightCm: "126", weightKg: "28" }), "cisplatin").finalDoseText, "74");

    assert.equal(doseOf(at("F02", { heightCm: "100", weightKg: "36" }), "doxorubicin").finalDoseText, "50");
    assert.equal(doseOf(at("F02", { heightCm: "100", weightKg: "36" }), "cisplatin").finalDoseText, "75");

    assert.equal(doseOf(at("F02", { heightCm: "102", weightKg: "36" }), "doxorubicin").finalDoseText, "51");
    assert.equal(doseOf(at("F02", { heightCm: "102", weightKg: "36" }), "cisplatin").finalDoseText, "76");

    const justUnder = at("F02", { heightCm: "123", weightKg: "45", reduce: { doxorubicin: true } });
    assert.equal(doseOf(justUnder, "doxorubicin").finalDoseText, "49.60");
    assert.equal(doseOf(justUnder, "cisplatin").finalDoseText, "93");

    assert.equal(
      doseOf(at("F02", { heightCm: "125", weightKg: "45", reduce: { doxorubicin: true } }), "doxorubicin").finalDoseText,
      "50",
    );
    assert.equal(
      doseOf(at("F02", { heightCm: "127", weightKg: "45", reduce: { doxorubicin: true } }), "doxorubicin").finalDoseText,
      "50",
    );
  });

  test("P2-B-07 to P2-B-12 cisplatin around 50 mg", () => {
    assert.equal(doseOf(at("F01", { heightCm: "126", weightKg: "28", ecog: 2 }), "cisplatin").finalDoseText, "49.50");
    assert.equal(doseOf(at("F01", { heightCm: "100", weightKg: "36", ecog: 2 }), "cisplatin").finalDoseText, "50");
    assert.equal(doseOf(at("F01", { heightCm: "102", weightKg: "36", ecog: 2 }), "cisplatin").finalDoseText, "51");
    assert.equal(
      doseOf(at("F01", { heightCm: "100", weightKg: "25", ecog: 1, reduce: { cisplatin: true } }), "cisplatin").finalDoseText,
      "49.80",
    );
    const f03 = at("F03", { heightCm: "100", weightKg: "25", reduce: { cisplatin: true } });
    assert.equal(doseOf(f03, "cisplatin").finalDoseText, "49.80");
    assert.equal(doseOf(f03, "paclitaxel").finalDoseText, "112");
    const f04 = at("F04", { heightCm: "100", weightKg: "25", reduce: { cisplatin: true } });
    assert.equal(doseOf(f04, "cisplatin").finalDoseText, "66");
    assert.equal(doseOf(f04, "paclitaxel").finalDoseText, "112");
  });

  test("P2-B-13 to P2-B-19 carboplatin around 50 mg", () => {
    const expectCarbo = (regimen, weight, creatinine, reduce, text) => {
      const result = checkDose(regimen, {
        heightCm: "158",
        weightKg: String(weight),
        ageYears: "18",
        creatinineUmolL: String(creatinine),
        auc: 1,
        reduce: reduce ? { carboplatin: true } : {},
      });
      assert.equal(result.ok, true);
      assert.equal(result.ageCheckWarning, null);
      assert.match(result.aucRangeWarning, /outside the range printed on/);
      assert.match(result.aucRangeWarning, /still calculated/);
      assert.equal(doseOf(result, "carboplatin").finalDoseText, text);
      return result;
    };
    expectCarbo("F07", 27, 139, false, "49.90");
    expectCarbo("F07", 25, 128, false, "50");
    expectCarbo("F07", 28, 143, false, "50");
    expectCarbo("F07", 26, 89, true, "49.92");
    expectCarbo("F07", 29, 99, true, "50");
    expectCarbo("F07", 27, 92, true, "50");
    const f16 = expectCarbo("F16", 26, 89, true, "49.92");
    assert.equal(f16.bsa.used, "1.07");
    assert.equal(doseOf(f16, "paclitaxel").finalDoseText, "187");
  });

  test("P2-B-20 flat methotrexate reduced, and P2-B-21 direct rounding", () => {
    const result = checkDose("F12", { reduce: { methotrexate: true } });
    assert.equal(doseOf(result, "methotrexate").finalDoseText, "40.00");
    assert.equal(roundFinalMgDose("49.994").text, "49.99");
    assert.equal(roundFinalMgDose("49.995").text, "50.00");
    assert.equal(roundFinalMgDose("49.995").places, 2);
    assert.equal(roundFinalMgDose("49.999").text, "50.00");
  });
});
