/**
 * HPP Gynae-Oncology dose checker — Phase 1 calculation engine.
 *
 * Pure module: no DOM, no network, no browser storage.
 * Every clinical number below is taken from Outline v0.3 (10 Dec 2026),
 * decisions D1–D24, or the Phase 1 build instruction of 10 Dec 2026.
 * Nothing in this file is a guessed dose, cap, or range.
 *
 * Order used for every drug (Phase 1 build instruction, 10 Dec 2026,
 * which settles outline open items 1 and 2):
 *   1. Calculate the unrounded dose.
 *   2. Apply the stated cap (BSA 2.0 m², carboplatin 700 mg).
 *   3. If that drug's 20% reduction is on, multiply the capped dose by 0.8.
 *   4. Round the final dose to the nearest whole mg.
 *
 * BSA order (same instruction): calculate, cap at 2.0 m², then round
 * to 2 decimal places. The rounded BSA is what mg/m² doses use.
 *
 * Arithmetic is exact (rational numbers, BigInt) until a square root.
 * The square root is compared with integer cross-multiplication, so the
 * BSA cap and the 2-decimal rounding do not depend on binary floats.
 * D24, confirmed 10 Dec 2026: an exact 0.5 mg rounds half up.
 * D23, confirmed 10 Dec 2026: a ticked 20% box always applies after the cap and before rounding.
 * A BSA that is exactly halfway between two 2-decimal values is still marked
 * Rule not confirmed (D11).
 */

export const SPEC = Object.freeze({
  appName: "Dose Check",
  appVersion: "0.3.0",
  phase: "Phase 2",
  outline: "Phase 2 outline v1.1",
  outlineDate: "11 Dec 2026",
  versionStamp: "Phase 2 outline v1.1, 11 Dec 2026",
});

/** Exact wording required on every screen. */
export const BANNER =
  "Not for prescription. For counter-checking calculations. Verify against the current HPP protocol.";

/**
 * Named clinical constants. Tests lock these so a dose cannot change silently.
 * mg/m² figures live on REGIMENS, not here.
 */
export const CONSTANTS = Object.freeze({
  /** BSA divisor. Outline §4.1, printed on the forms. */
  bsaDivisor: 3600,
  /** BSA cap in m². D6. Applied before 2-decimal rounding. */
  bsaCapM2: "2.0",
  /** Carboplatin cap in mg. D7. Applied before 20% reduction and before rounding. */
  carboplatinCapMg: 700,
  /** Cockcroft-Gault factor, female form as printed on F08. D3, D22. */
  crclNumeratorFactor: "0.85",
  /** Cockcroft-Gault denominator factor as printed on F08. D3, D22. */
  crclDenominatorFactor: "0.81",
  /** Optional reduction. D23. Applied after caps. */
  reductionFactor: "0.8",
  /** AUC list. D20. Step of 1 is the Phase 1 build instruction. */
  aucMin: 1,
  aucMax: 7,
  /** Age at which this formula's (140 − age) term is zero. Not a clinical limit. */
  crclAgeTerm: 140,
  /**
   * D33. Creatinine above this value (µmol/L) shows a non-blocking flag.
   * The dose is still calculated. There is no creatinine cap at 121 (D8, D10, D38).
   */
  creatinineFlagAboveUmolL: 100,
  /**
   * Hard input window. D26, 10 Dec 2026. Inclusive.
   * Outside this window, calculation is blocked. The formula itself is unchanged.
   */
  heightMinCm: 100,
  heightMaxCm: 220,
  weightMinKg: 25,
  weightMaxKg: 200,
  /** D33, 11 Dec 2026. Revises D29's lower bound (12 → 16). */
  ageMinYears: 16,
  ageMaxYears: 139,
  creatinineMinUmolL: 10,
  creatinineMaxUmolL: 1000,
});

function drugMg(id, name, mgPerM2, days, extra = {}) {
  return Object.freeze({
    id,
    name,
    kind: "mgm2",
    mgPerM2,
    days,
    unit: "mg",
    reduceKey: extra.reduceKey || id,
    basis: extra.basis || null,
    extraNote: extra.extraNote || null,
    sameAsDay1: extra.sameAsDay1 || null,
  });
}

function drugFlat(id, name, amount, unit, days, reduceKey) {
  return Object.freeze({
    id,
    name,
    kind: "flat",
    amount,
    unit,
    days,
    reduceKey: reduceKey || id,
  });
}

function drugCalvert(days) {
  return Object.freeze({
    id: "carboplatin",
    name: "Carboplatin",
    kind: "calvert",
    days,
    unit: "mg",
    reduceKey: "carboplatin",
  });
}

function drugEcog(id, name) {
  return Object.freeze({
    id,
    name,
    kind: "ecog",
    days: null,
    unit: "mg",
    reduceKey: id,
  });
}

function phase2(id, title, indication, source, extra) {
  return Object.freeze({
    id,
    code: id,
    title,
    indication,
    source,
    sourceDetail: "",
    printedAuc: extra.printedAuc ?? null,
    printedAucLow: extra.printedAucLow ?? null,
    printedAucHigh: extra.printedAucHigh ?? null,
    defaultAuc: extra.defaultAuc ?? null,
    paclitaxelMgPerM2: null,
    gemcitabineMgPerM2: null,
    paclitaxelDays: null,
    carboplatinDays: null,
    gemcitabineDays: null,
    reference: extra.reference ?? Object.freeze([]),
    notes: extra.notes ?? Object.freeze([]),
    ecogDoses: extra.ecogDoses ?? null,
    ecogNote: extra.ecogNote ?? null,
    inputMode: extra.inputMode ?? null,
    components: extra.components,
  });
}

/**
 * Phase 1 regimens (D17) plus Phase 2.
 * Dose figures are the printed values from the phase 2 outline and decisions D1–D47.
 * F10 and F11 are not separate regimens: BEP is F09, methotrexate + folinic acid is F12.
 */
export const REGIMENS = Object.freeze({
  F08: Object.freeze({
    id: "F08",
    code: "F08",
    title: "Paclitaxel / Carboplatin",
    indication: "Epithelial Ovarian Carcinoma / Uterine Papillary Serous Carcinoma",
    source: "F08 p.1",
    sourceDetail:
      "EPITHELIAL OVARIAN CARCINOMA\nPACLITAXEL (3 HOURS)\nCARBOPLATIN REGIME\n\nUTERINE PAPILLARY SEROUS CARCINOMA\nPACLITAXEL (3 HOURS)\nCARBOPLATIN REGIME",
    printedAuc: "AUC 5–7",
    /** Printed on F08 p.1 and in outline §5.3. Used only for the D27 warning. */
    printedAucLow: 5,
    printedAucHigh: 7,
    /** D25, 10 Dec 2026. The value printed as the usual choice on this form. */
    defaultAuc: 5,
    paclitaxelMgPerM2: 175,
    gemcitabineMgPerM2: null,
    paclitaxelDays: "Day 1",
    carboplatinDays: "Day 1",
    gemcitabineDays: null,
    reference: Object.freeze([]),
    notes: Object.freeze([]),
  }),
  F06: Object.freeze({
    id: "F06",
    code: "F06",
    title: "Dose-dense weekly Paclitaxel / 3-weekly Carboplatin",
    indication: "DOSE DENSE WEEKLY PACLITAXEL (1 HOUR)\n3-WEEKLY CARBOPLATIN REGIME",
    source: "F06 pp.1–2",
    sourceDetail: "",
    printedAuc: "AUC 4–6",
    /** Printed on F06 p.1. Used only for the D27 warning. */
    printedAucLow: 4,
    printedAucHigh: 6,
    /** D25, 10 Dec 2026. */
    defaultAuc: 4,
    paclitaxelMgPerM2: 80,
    gemcitabineMgPerM2: null,
    paclitaxelDays: "Days 1, 8 and 15",
    carboplatinDays: "Day 1",
    gemcitabineDays: null,
    reference: Object.freeze([
      "Paclitaxel dilution : 250 ml N/S over 1 hour, \nUse of non-PVC infusion set, on Days 1, 8 and 15.",
      "Carboplatin dilution: 250 ml N/S over 1 hour on Day 1.",
      "Paclitaxel on Day 8 and Day 15.",
    ]),
    notes: Object.freeze(["This checker uses Calvert and the Paclitaxel / Carboplatin clearance formula."]),
  }),
  F15: Object.freeze({
    id: "F15",
    code: "F15",
    title: "Gemcitabine / Carboplatin",
    indication: "Refractory Epithelial Ovarian Cancer\nGemcitabine\nCarboplatin Regimen (For A)",
    source: "F15 p.1",
    sourceDetail: "",
    printedAuc: "AUC 4",
    /** Printed on F15 p.1 as AUC 4 on Day 1. A single printed value, so low and high are both 4. */
    printedAucLow: 4,
    printedAucHigh: 4,
    /** D25, 10 Dec 2026. */
    defaultAuc: 4,
    paclitaxelMgPerM2: null,
    gemcitabineMgPerM2: 1000,
    paclitaxelDays: null,
    carboplatinDays: "Day 1",
    gemcitabineDays: "Days 1 and 8",
    reference: Object.freeze([
      "Gemcitabine dilution: 500 ml N/S over 1 hour.",
      "Carboplatin dilution: 250 ml N/S over 1 hour.",
    ]),
    notes: Object.freeze(["No blood-count based adjustment is made."]),
  }),
  F01: phase2("F01", "Cisplatin", "ADVANCED CERVICAL CARCINOMA\nCisplatinum single agent", "F01 p.1", {
    ecogDoses: Object.freeze({ 0: 100, 1: 75, 2: 50 }),
    ecogNote: "ECOG 3–4: Possibility of abandoning Chemotherapy. No dose.",
    components: Object.freeze([
      drugEcog("cisplatin", "Cisplatin"),
    ]),
  }),
  F02: phase2("F02", "Doxorubicin / Cisplatin", "CARCINOSARCOMA\nDOXORUBICIN IVB-CISPLATIN REGIME", "F02 p.1", {
    components: Object.freeze([
      drugMg("doxorubicin", "Doxorubicin", 50, "Day 1"),
      drugMg("cisplatin", "Cisplatin", 75, "Day 1"),
    ]),
  }),
  F03: phase2("F03", "Paclitaxel 24 h / Cisplatin 75 mg/m²", "CERVICAL CARCINOMA\nPACLITAXEL(24 hours)\nCISPLATIN(75mg/m2) REGIME", "F03 p.1", {
    components: Object.freeze([
      drugMg("paclitaxel", "Paclitaxel", 135, "Day 1"),
      drugMg("cisplatin", "Cisplatin", 75, "Day 2"),
    ]),
  }),
  F04: phase2("F04", "Paclitaxel 24 h / Cisplatin 100 mg/m²", "CERVICAL CARCINOMA\nPACLITAXEL(24 hours)\nCISPLATIN 100mg REGIME", "F04 p.1", {
    components: Object.freeze([
      drugMg("paclitaxel", "Paclitaxel", 135, "Day 1"),
      drugMg("cisplatin", "Cisplatin", 100, "Day 2"),
    ]),
    reference: Object.freeze([
      "IV PACLITAXEL ......mg (135mg/m²) in 500 ml N/S over 24 hours (TO USE NON PVC INFUSION SET)",
      "IV Cisplatin .............mg (100mg/m²) in 500ml N/S over 24 hr",
    ]),
  }),
  F05: phase2("F05", "Mitomycin C / 5-Fluorouracil", "CERVICAL CARCINOMA\nMITOMYCIN C\n5-FLUOROURACIL REGIME", "F05 p.1", {
    components: Object.freeze([
      drugMg("mitomycin", "Mitomycin C", 10, "Day 1"),
      drugMg("fluorouracil", "5-Fluorouracil", 500, "Days 1, 2 and 3"),
    ]),
  }),
  F07: phase2("F07", "Carboplatin", "Epithelial Ovarian Cancer\nCarboplatin regimen", "F07 p.1", {
    printedAuc: "AUC 5–7",
    printedAucLow: 5,
    printedAucHigh: 7,
    defaultAuc: 5,
    components: Object.freeze([drugCalvert(null)]),
  }),
  F09: phase2("F09", "BEP", "GERM CELL TUMOUR OF THE OVARY\nBLEOMYCIN\nETOPOSIDE\nCISPLATIN (BEP) REGIME", "F09 p.1", {
    components: Object.freeze([
      drugMg("cisplatin", "Cisplatin", 20, "Days 1, 2, 3, 4 and 5"),
      drugMg("etoposide", "Etoposide", 100, "Days 1, 2, 3, 4 and 5"),
      drugFlat("bleomycin-15", "Bleomycin", "15", "units", "Day 1 and Day 2", "bleomycin"),
      drugFlat("bleomycin-30", "Bleomycin", "30", "units", "Day 6 or Day 8", "bleomycin"),
    ]),
  }),
  F12: phase2("F12", "Methotrexate / Folinic acid", "GESTATIONAL TROPHOBLASTIC DISEASE\nMETHOTREXATE AND FOLINIC ACID REGIME", "F12 p.1", {
    inputMode: "reduction-only",
    components: Object.freeze([
      drugFlat("methotrexate", "Methotrexate", "50", "mg", "Days 1, 3, 5, 7 and 9"),
      drugFlat("folinic", "Folinic acid", "15", "mg", "Days 2, 4, 6, 8 and 10"),
    ]),
  }),
  F13: phase2("F13", "EMA", "GESTATIONAL TROPHOBLASTIC DISEASES\nETOPOSIDE\nMETHOTREXATE\nD-ACTINOMYCIN (EMA)", "F13 p.1", {
    components: Object.freeze([
      drugMg("etoposide", "Etoposide", 100, "Days 1 and 2"),
      drugMg("methotrexate", "Methotrexate", 300, "Day 1"),
      drugFlat("actinomycin", "Actinomycin-D", "0.5", "mg", "Days 1 and 2"),
      drugFlat("folinic", "Folinic acid", "15", "mg", "Day 2"),
    ]),
  }),
  F14: phase2("F14", "Gemcitabine", "Refractory Epithelial Ovarian Cancer\nGemcitabine Regimen", "F14 p.1", {
    components: Object.freeze([
      drugMg("gemcitabine", "Gemcitabine", 1000, "Days 1 and 8", {
        extraNote: "The ANC/platelet table is not used.",
        sameAsDay1: "Day 8 equals this Day 1 dose.",
      }),
    ]),
    notes: Object.freeze(["The ANC/platelet table is not used."]),
  }),
  F17: phase2("F17", "EMA-CO", "GESTATIONAL TROPHOBLASTIC DISEASES : EMA-CO REGIME (HIGH RISK)\nETOPOSIDE\nMETHOTREXATE\nD-ACTINOMYCIN (EMA)\nCYCLOPHOSPHAMIDE\nVINCRISTINE (CO)", "F17 p.1", {
    components: Object.freeze([
      drugMg("etoposide", "Etoposide", 100, "Days 1 and 2"),
      drugMg("methotrexate", "Methotrexate", 200, "Day 1"),
      drugFlat("actinomycin", "Actinomycin-D", "0.5", "mg", "Days 1 and 2"),
      drugFlat("folinic", "Folinic acid", "15", "mg", "Day 2 and Day 3"),
      drugMg("vincristine", "Vincristine", 1, "Day 8", { basis: "1.0 mg/m²" }),
      drugMg("cyclophosphamide", "Cyclophosphamide", 600, "Day 8"),
    ]),
    notes: Object.freeze(["Handwritten notes on the dactinomycin and vincristine rows do not change the dose."]),
  }),
});

/** Home and About order. GTD block: methotrexate + folinic acid, EMA, EMA-CO, BEP. */
export const REGIMEN_ORDER = Object.freeze([
  "F01", "F02", "F03", "F04", "F05", "F06", "F07", "F08",
  "F14", "F15",
  "F12", "F13", "F17", "F09",
]);

export function reductionDrugs(regimen) {
  if (regimen.components) {
    const rows = [];
    const seen = new Set();
    for (const component of regimen.components) {
      const key = component.reduceKey || component.id;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(Object.freeze([key, component.name]));
    }
    return rows;
  }
  const rows = [];
  if (regimen.paclitaxelMgPerM2 != null) rows.push(Object.freeze(["paclitaxel", "Paclitaxel"]));
  if (regimen.gemcitabineMgPerM2 != null) rows.push(Object.freeze(["gemcitabine", "Gemcitabine"]));
  rows.push(Object.freeze(["carboplatin", "Carboplatin"]));
  return rows;
}

function hasDrugId(regimen, id) {
  if (regimen.components) return regimen.components.some((item) => (item.reduceKey || item.id) === id);
  if (id === "paclitaxel") return regimen.paclitaxelMgPerM2 != null;
  if (id === "gemcitabine") return regimen.gemcitabineMgPerM2 != null;
  if (id === "carboplatin") return !regimen.components;
  return false;
}

export function regimenHasDrug(regimen, id) {
  return hasDrugId(regimen, id);
}

/** Carboplatin regimens are the only ones that use Cockcroft-Gault. */
export function regimenUsesCrCl(regimen) {
  if (!regimen) return false;
  if (regimen.components) return regimen.components.some((item) => item.kind === "calvert");
  return true;
}

/** D23 confirmed 10 Dec 2026. Order is calculate, cap, ×0.8, then round. */
export const REDUCTION_ORDER_NOTE =
  "When the 20% box is ticked, the reduction always applies.\nDose of drug is calculated, capped, and then reduced.";

/**
 * Items the sources leave open. Shown in the app; never filled in with a guess.
 * `where` is "about", a regimen id, or "when-halfway".
 */
export const OPEN_ITEMS = Object.freeze([
  Object.freeze({
    id: "halfway",
    where: "when-halfway",
    text: "Rule not confirmed. BSA is rounded to 2 decimal places, but it is not stated which way a halfway value goes. When the calculated BSA is exactly halfway, this checker rounds half up.",
  }),
  Object.freeze({
    id: "lab-row",
    where: "about",
    text: "Rule not confirmed. The printed laboratory “Normal” row is not transcribed: several cells on the scans are small, and the Gemcitabine / Carboplatin form’s left margin is cut off. Outline §4.5 says that row is not a hold or stop threshold. It is not used.",
  }),
]);

const OPEN_BY_ID = new Map(OPEN_ITEMS.map((item) => [item.id, item.text]));

/** Prose for the About screen. The numbers are the constants above; this list does not calculate. */
export const FORMULAS = Object.freeze([
  Object.freeze({
    name: "Body surface area",
    expression: "BSA (m²) = √(height in cm × actual weight in kg / 3600)",
    source:
      "Outline §4.1. The same formula is printed on Dose-dense weekly Paclitaxel / 3-weekly Carboplatin, Paclitaxel / Carboplatin, and Gemcitabine / Carboplatin.",
    rules:
      "If the unrounded BSA is above 2.0 m², use 2.0 m². Then round to 2 decimal places. Cap first, then round (Phase 1 build instruction, 10 Dec 2026). mg/m² doses use this rounded value.",
  }),
  Object.freeze({
    name: "Creatinine clearance",
    expression: "CrCl (mL/min) = 0.85 × (140 − age) × actual weight in kg / (0.81 × creatinine in µmol/L)",
    source:
      "Printed on Paclitaxel / Carboplatin (also Gemcitabine / Carboplatin). The printed unit mmol/dl is read as µmol/L.",
    rules:
      "No clearance cap. No creatinine floor. Actual body weight, not an adjusted weight. Round to one decimal place (11 Dec 2026).",
  }),
  Object.freeze({
    name: "Carboplatin (Calvert)",
    expression: "Dose (mg) = AUC × (25 + CrCl)",
    source:
      "Outline §4.4. Printed on Paclitaxel / Carboplatin and Gemcitabine / Carboplatin. Dose-dense weekly Paclitaxel / 3-weekly Carboplatin uses the same formula.",
    rules:
      "AUC is a whole number from 1 to 7. The value selected on opening a regimen is the one printed on that form: Paclitaxel / Carboplatin is 5, Dose-dense weekly Paclitaxel / 3-weekly Carboplatin is 4, Gemcitabine / Carboplatin is 4 (10 Dec 2026). If the chosen AUC is outside the printed range, a warning is shown and the dose is still calculated. If the unrounded dose is above 700 mg, use 700 mg.",
  }),
  Object.freeze({
    name: "mg/m² drugs",
    expression: "Dose (mg) = printed mg/m² × BSA used for dosing",
    source:
      "Outline §4.2. Paclitaxel / Carboplatin paclitaxel 175 mg/m². Dose-dense weekly Paclitaxel / 3-weekly Carboplatin paclitaxel 80 mg/m². Gemcitabine / Carboplatin gemcitabine 1000 mg/m².",
    rules:
      "No extra cap is stated for paclitaxel or gemcitabine. The Gemcitabine blood-count table is not applied to Gemcitabine / Carboplatin.",
  }),
  Object.freeze({
    name: "Optional 20% reduction",
    expression: "Reduced dose = capped dose × 0.8",
    source: "10 Dec 2026.",
    rules:
      "Off unless you turn it on, separately for each drug. When it is on, the reduction always applies: calculate, then cap, then ×0.8, then round (10 Dec 2026). The result shows the full dose and the reduced dose.",
  }),
  Object.freeze({
    name: "Whole milligrams",
    expression: "Final dose = nearest whole mg",
    source: "10 Dec 2026. Rounding is the last step.",
    rules:
      "A value ending in exactly 0.5 mg is rounded half up (10 Dec 2026). For example, 304.50 mg rounded half up to 305 mg (10 Dec 2026).",
  }),
]);

function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

/** Positive or negative rational, always stored in lowest terms with d > 0. */
class Rat {
  constructor(n, d = 1n) {
    if (typeof n !== "bigint" || typeof d !== "bigint") {
      throw new Error("Rat expects bigint numerator and denominator");
    }
    if (d === 0n) throw new Error("Zero denominator");
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n, d);
    this.n = n / g;
    this.d = d / g;
  }

  add(other) {
    return new Rat(this.n * other.d + other.n * this.d, this.d * other.d);
  }

  sub(other) {
    return new Rat(this.n * other.d - other.n * this.d, this.d * other.d);
  }

  mul(other) {
    return new Rat(this.n * other.n, this.d * other.d);
  }

  div(other) {
    if (other.n === 0n) throw new Error("Division by zero");
    return new Rat(this.n * other.d, this.d * other.n);
  }

  gt(other) {
    return this.n * other.d > other.n * this.d;
  }

  eq(other) {
    return this.n === other.n && this.d === other.d;
  }

  isZero() {
    return this.n === 0n;
  }

  isNeg() {
    return this.n < 0n;
  }
}

function intRat(value) {
  return new Rat(BigInt(value), 1n);
}

/**
 * Parse a decimal string to an exact rational.
 * Accepts an optional leading + or −. Rejects blanks, commas, exponents,
 * and any other non-numeric text. Zero and negative are reported separately
 * so the screen can say which fault it is (outline §8).
 */
export function parsePositiveDecimal(raw, label) {
  if (raw === null || raw === undefined) {
    return { ok: false, code: "missing", message: `${label} is missing.` };
  }
  const text = String(raw).trim();
  if (text === "") {
    return { ok: false, code: "missing", message: `${label} is missing.` };
  }
  if (text.includes(",") || text.includes("،")) {
    return {
      ok: false,
      code: "non-numeric",
      message: `${label} is not a number. Use a decimal point, not a comma.`,
    };
  }
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) {
    return { ok: false, code: "non-numeric", message: `${label} is not a number.` };
  }
  const negative = text.startsWith("-");
  const unsigned = text.replace(/^[+-]/, "");
  const [wholePart, fracPart = ""] = unsigned.split(".");
  const digits = `${wholePart}${fracPart}`.replace(/^0+(?=\d)/, "");
  const rat = new Rat(
    BigInt(negative ? `-${digits}` : digits),
    10n ** BigInt(fracPart.length),
  );
  if (rat.isZero()) {
    return { ok: false, code: "zero", message: `${label} is zero.` };
  }
  if (rat.isNeg()) {
    return { ok: false, code: "negative", message: `${label} is negative.` };
  }
  return { ok: true, rat, text };
}

function parseEcog(raw, doses) {
  if (raw === null || raw === undefined || String(raw).trim() === "") {
    return { ok: false, message: "ECOG is missing." };
  }
  const text = String(raw).trim();
  if (!Object.prototype.hasOwnProperty.call(doses, text)) {
    return { ok: false, message: "ECOG must be 0, 1 or 2." };
  }
  const value = Number(text);
  return { ok: true, value, mgPerM2: doses[text] };
}

function parseAuc(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === "") {
    return { ok: false, message: "AUC is missing." };
  }
  const parsed = parsePositiveDecimal(raw, "AUC");
  if (!parsed.ok || parsed.rat.d !== 1n) {
    return { ok: false, message: "AUC must be a whole number from 1 to 7." };
  }
  const value = Number(parsed.rat.n);
  if (!Number.isInteger(value) || value < CONSTANTS.aucMin || value > CONSTANTS.aucMax) {
    return { ok: false, message: "AUC must be a whole number from 1 to 7." };
  }
  return { ok: true, value };
}

function parts(rat) {
  return { num: rat.n.toString(), den: rat.d.toString() };
}

/**
 * Round a non-negative rational half up (away from zero) to `places`
 * decimal places. Exactly halfway sets halfway: true.
 * This is the only rounding implementation used for doses and displays.
 */
export function roundHalfUpDecimal(numerator, denominator, places) {
  const rat = new Rat(BigInt(numerator), BigInt(denominator));
  if (rat.isNeg()) {
    throw new Error("roundHalfUpDecimal is only defined for zero or positive values");
  }
  if (!Number.isInteger(places) || places < 0) {
    throw new Error("places must be a non-negative integer");
  }
  const scale = 10n ** BigInt(places);
  const scaled = rat.mul(new Rat(scale, 1n));
  const whole = scaled.n / scaled.d;
  const rem = scaled.n % scaled.d;
  const twice = rem * 2n;
  let rounded = whole;
  let halfway = false;
  if (twice > scaled.d) rounded = whole + 1n;
  else if (twice === scaled.d) {
    rounded = whole + 1n;
    halfway = true;
  }
  return { text: formatScaled(rounded, places), scaled: rounded.toString(), halfway };
}

function roundRat(rat, places) {
  return roundHalfUpDecimal(rat.n.toString(), rat.d.toString(), places);
}

function formatScaled(scaledInt, places) {
  let digits = scaledInt.toString();
  if (places === 0) return digits;
  if (digits.length <= places) digits = digits.padStart(places + 1, "0");
  const cut = digits.length - places;
  return `${digits.slice(0, cut)}.${digits.slice(cut)}`;
}

function formatExact(rat) {
  const neg = rat.isNeg();
  let n = neg ? -rat.n : rat.n;
  const d = rat.d;
  const whole = n / d;
  let rem = n % d;
  if (rem === 0n) return `${neg ? "-" : ""}${whole.toString()}`;
  let frac = "";
  for (let i = 0; i < 8 && rem !== 0n; i += 1) {
    rem *= 10n;
    frac += (rem / d).toString();
    rem %= d;
  }
  if (rem !== 0n) frac += "…";
  return `${neg ? "-" : ""}${whole.toString()}.${frac}`;
}

/**
 * floor(sqrt(num/den)) for non-negative integers, by binary search.
 * k is the greatest integer with k² × den ≤ num.
 */
function floorSqrtRatio(num, den) {
  if (num < 0n || den <= 0n) throw new Error("invalid square root");
  if (num === 0n) return 0n;
  let lo = 0n;
  let hi = 1n;
  while (hi * hi * den <= num) {
    const next = hi << 1n;
    if (next <= hi) break;
    hi = next;
  }
  while (lo + 1n < hi) {
    const mid = (lo + hi) >> 1n;
    if (mid * mid * den <= num) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * Round √(height × weight / 3600) half-up to `places` decimal places.
 * Comparison with the halfway boundary is exact (no binary float).
 */
function roundBsaSqrt(height, weight, places) {
  const scale = 10n ** BigInt(places);
  const num = height.n * weight.n * scale * scale;
  const den = height.d * weight.d * 3600n;
  const m = floorSqrtRatio(num, den);
  const left = height.n * weight.n * 4n * scale * scale;
  const right = (2n * m + 1n) ** 2n * height.d * weight.d * 3600n;
  if (left > right) return { scaled: m + 1n, halfway: false };
  if (left === right) return { scaled: m + 1n, halfway: true };
  return { scaled: m, halfway: false };
}

function bsaExceedsCap(height, weight) {
  // √(h×w/3600) > 2  ⇔  h×w > 14400. Exact.
  const left = height.n * weight.n;
  const right = 14400n * height.d * weight.d;
  return left > right;
}

function isReductionOn(value) {
  return value === true;
}

/**
 * Final milligram rounding, clinician rule 11 Dec 2026.
 * Uses the unrounded final dose after any carboplatin cap and any 20% reduction.
 * Under 50 mg: half up to 2 decimal places (0.01 mg).
 * 50 mg or more: half up to a whole mg (D24).
 * Exactly 50 mg is the whole-mg side. 49.995 mg is still under 50 mg, so it
 * stays at 2 decimal places and half-up rounds to 50.00 mg.
 */
function roundFinalMgRat(rat) {
  const under50 = intRat(50).gt(rat);
  if (under50) {
    const rounded = roundRat(rat, 2);
    const shown = formatExact(rat);
    const rule = rounded.halfway
      ? `${shown} mg is under 50 mg, so it stays at 2 decimal places and rounds half up to ${rounded.text} mg.`
      : `Unrounded final dose is under 50 mg, so rounded half up to 2 decimal places: ${rounded.text} mg.`;
    return { text: rounded.text, halfway: rounded.halfway, places: 2, rule };
  }
  const rounded = roundRat(rat, 0);
  const rule = rounded.halfway
    ? null
    : `Rounded to the nearest whole mg: ${rounded.text} mg`;
  return { text: rounded.text, halfway: rounded.halfway, places: 0, rule };
}

/** Decimal-string entry for tests and callers that do not already hold a rational. */
export function roundFinalMgDose(decimalText) {
  const parsed = parsePositiveDecimal(decimalText, "Dose");
  if (!parsed.ok) {
    throw new Error(parsed.message);
  }
  return roundFinalMgRat(parsed.rat);
}

function appendMgRounding(steps, ruleNotes, rat, result, beforePlaces) {
  if (result.places === 2) {
    steps.push(result.rule);
    ruleNotes.push(result.rule);
    return;
  }
  if (result.halfway) {
    const note = halfwayNote(`${roundRat(rat, beforePlaces).text} mg`, result.text);
    steps.push(note);
    ruleNotes.push(note);
    return;
  }
  steps.push(result.rule);
}

function mgDrug({ id, name, mgPerM2, days, source, bsaUsed, reduce, basisLabel, extraNote }) {
  const unrounded = intRat(mgPerM2).mul(bsaUsed);
  const fullResult = roundFinalMgRat(unrounded);
  const reductionApplied = isReductionOn(reduce);
  const afterReduction = reductionApplied ? unrounded.mul(new Rat(4n, 5n)) : unrounded;
  const finalResult = reductionApplied ? roundFinalMgRat(afterReduction) : fullResult;
  const unroundedText = roundRat(unrounded, 2);
  const label = basisLabel || `${mgPerM2} mg/m²`;
  const steps = [
    `${label} × ${formatRatFixed(bsaUsed, 2)} m² = ${unroundedText.text} mg`,
  ];
  if (id === "gemcitabine" && !extraNote) {
    steps.push(
      "The dose is not adjusted based on blood counts.",
    );
  } else {
    steps.push("No further cap is stated for this drug. The BSA cap, if it applied, is already in the BSA used above.");
    if (extraNote) steps.push(extraNote);
  }
  const ruleNotes = [];
  if (reductionApplied) {
    const reducedText = roundRat(afterReduction, 2);
    steps.push(
      `20% dose reduction applied to the dose above: ${unroundedText.text} × 0.8 = ${reducedText.text} mg`,
    );
    steps.push(REDUCTION_ORDER_NOTE);
    steps.push(`Full dose without the reduction, rounded: ${fullResult.text} mg`);
    ruleNotes.push(REDUCTION_ORDER_NOTE);
  } else {
    steps.push("20% dose reduction: off");
  }
  appendMgRounding(steps, ruleNotes, afterReduction, finalResult, 2);
  if (fullResult.halfway && reductionApplied && fullResult.places === 0) {
    ruleNotes.push(
      halfwayNote(`${unroundedText.text} mg`, fullResult.text) +
        " This halfway value is the full dose, before the reduction.",
    );
  }
  return {
    id,
    name,
    calculated: true,
    basis: label,
    days,
    source,
    steps,
    unit: "mg",
    fullDoseMg: Number(fullResult.text),
    fullDoseText: fullResult.text,
    fullUnrounded: unroundedText.text,
    fullHalfway: fullResult.halfway,
    reductionApplied,
    reducedUnrounded: reductionApplied ? roundRat(afterReduction, 2).text : null,
    finalDoseMg: Number(finalResult.text),
    finalDoseText: finalResult.text,
    finalHalfway: finalResult.halfway,
    capWarning: null,
    ruleNotes,
  };
}

function halfwayNote(before, after) {
  return `${before} rounded half up to ${after} mg (10 Dec 2026).`;
}

/** Exact half-milligram full dose, before a 20% reduction, on every carboplatin path. */
function pushFullDoseHalfway(steps, ruleNotes, fullResult, beforeMg) {
  if (!fullResult.halfway || fullResult.places !== 0) return;
  const note = `${beforeMg} rounded half up to ${fullResult.text} mg. This halfway value is the full dose, before the reduction.`;
  steps.push(note);
  ruleNotes.push(note);
}

function formatRatFixed(rat, places) {
  return roundRat(rat, places).text;
}

/** Six decimal places, without trailing zeros when the value is a whole number. */
function displayMg(rat) {
  const six = roundRat(rat, 6).text;
  return six.endsWith(".000000") ? six.slice(0, -7) : six;
}

function creatinineClearance(age, weight, creatinine) {
  // 0.85 × (140 − age) × weight / (0.81 × creatinine)
  // = 85 × (140 − age) × weight / (81 × creatinine)
  return intRat(85)
    .mul(intRat(140).sub(age))
    .mul(weight)
    .div(intRat(81).mul(creatinine));
}

/**
 * Non-blocking age warnings. The dose is still calculated.
 * D33, 11 Dec 2026: age 16–17, and only when creatinine clearance is used.
 * D28: age over 90. Age 90 has no warning.
 */
export function ageCheckWarning(ageRat, usesCrCl = true) {
  if (!usesCrCl) return null;
  if (aboveInt(ageRat, 90)) {
    return "Check age. Cockcroft-Gault was derived in adults aged about 18–92 and may overestimate clearance in the very elderly. The dose is still calculated.";
  }
  if (!belowInt(ageRat, CONSTANTS.ageMinYears) && belowInt(ageRat, 18)) {
    return "Check age: Cockcroft-Gault is validated in adults.";
  }
  return null;
}

/** D33. Exact flag text. The dose is still calculated. No cap at 121 µmol/L. */
export function creatinineAbove100Flag(creatinineRat) {
  if (creatinineRat.gt(intRat(CONSTANTS.creatinineFlagAboveUmolL))) {
    return "may require AUC reduction if not improving after hydration";
  }
  return null;
}

/**
 * Non-blocking warning when the chosen AUC is outside the range printed on that form.
 * D27, 10 Dec 2026. Returns null when the choice is inside the printed range.
 * F08's printed range is AUC 5–7 (F08 p.1 and outline §5.3). F06 is AUC 4–6.
 * F15 prints AUC 4 on Day 1, so only 4 is inside.
 */
export function aucRangeWarning(regimenId, auc) {
  const regimen = REGIMENS[regimenId];
  if (!regimen || !Number.isInteger(auc)) return null;
  if (auc < regimen.printedAucLow || auc > regimen.printedAucHigh) {
    return `AUC ${auc} is outside the range printed on the form (${regimen.printedAuc}). The dose is still calculated.`;
  }
  return null;
}

function belowInt(rat, value) {
  return intRat(value).gt(rat);
}

function aboveInt(rat, value) {
  return rat.gt(intRat(value));
}

/**
 * D26, 10 Dec 2026. Blocks calculation. Does not change a dose that is inside the window.
 * Zero and negative values are already refused by parsePositiveDecimal.
 */
function inputLimitError(rat, kind) {
  if (kind === "height") {
    if (belowInt(rat, 3)) return "Height looks like metres; enter cm. Height must be 100–220 cm.";
    if (belowInt(rat, CONSTANTS.heightMinCm) || aboveInt(rat, CONSTANTS.heightMaxCm)) {
      return "Height must be 100–220 cm.";
    }
  }
  if (kind === "weight") {
    if (belowInt(rat, CONSTANTS.weightMinKg) || aboveInt(rat, CONSTANTS.weightMaxKg)) {
      return "Weight must be 25–200 kg.";
    }
  }
  if (kind === "age") {
    if (belowInt(rat, CONSTANTS.ageMinYears) || aboveInt(rat, CONSTANTS.ageMaxYears)) {
      return `Age must be from ${CONSTANTS.ageMinYears} to ${CONSTANTS.ageMaxYears} years.`;
    }
  }
  if (kind === "creatinine") {
    if (belowInt(rat, CONSTANTS.creatinineMinUmolL)) {
      return "Creatinine looks like mg/dL; enter µmol/L. Creatinine must be 10–1000 µmol/L.";
    }
    if (aboveInt(rat, CONSTANTS.creatinineMaxUmolL)) {
      return "Creatinine must be 10–1000 µmol/L.";
    }
  }
  return null;
}

function assembleBsa(height, weight) {
  const rawDisplay = roundBsaSqrt(height, weight, 6);
  const capApplied = bsaExceedsCap(height, weight);
  let usedScaled;
  let bsaHalfway = false;
  if (capApplied) usedScaled = 200n;
  else {
    const rounded = roundBsaSqrt(height, weight, 2);
    usedScaled = rounded.scaled;
    bsaHalfway = rounded.halfway;
  }
  const bsaUsed = new Rat(usedScaled, 100n);
  const product = height.mul(weight);
  const steps = [
    `BSA = √(${formatExact(height)} × ${formatExact(weight)} / 3600) = ${formatScaled(rawDisplay.scaled, 6)} m²`,
  ];
  let warning = null;
  if (capApplied) {
    warning =
      `BSA capped at 2.0 m² (10 Dec 2026). ` +
      `Uncapped BSA: ${formatScaled(rawDisplay.scaled, 6)} m². ` +
      `Capped BSA used: ${formatScaled(usedScaled, 2)} m².`;
    steps.push(
      `${formatExact(height)} × ${formatExact(weight)} = ${formatExact(product)}, which is above 14400, so the calculated BSA is above 2.0 m².`,
    );
    steps.push(warning);
    steps.push(
      "The cap is applied to the unrounded BSA, then the capped value is rounded to 2 decimal places (Phase 1 build instruction, 10 Dec 2026).",
    );
  } else {
    steps.push(`${formatExact(height)} × ${formatExact(weight)} = ${formatExact(product)}.`);
    if (bsaHalfway) {
      steps.push(
        `Rule not confirmed. The calculated BSA is exactly halfway between two 2-decimal values. It is not stated which way a halfway value goes. Rounded half up to ${formatScaled(usedScaled, 2)} m².`,
      );
    } else {
      steps.push(`Rounded to 2 decimal places: ${formatScaled(usedScaled, 2)} m². This is the BSA used for dosing.`);
    }
  }
  return {
    rawDisplay: formatScaled(rawDisplay.scaled, 6),
    used: formatScaled(usedScaled, 2),
    capApplied,
    halfway: bsaHalfway,
    warning,
    steps,
    bsaUsed,
  };
}

function assembleCrcl(age, weight, creatinine) {
  const crclRaw = creatinineClearance(age, weight, creatinine);
  const crclRounded = roundRat(crclRaw, 1);
  const crcl = new Rat(BigInt(crclRounded.scaled), 10n);
  const steps = [
    `CrCl = 0.85 × (140 − ${formatExact(age)}) × ${formatExact(weight)} / (0.81 × ${formatExact(creatinine)}) = ${crclRounded.text} mL/min`,
    "Cockcroft Gault formula used.",
    "Round to one decimal place",
  ];
  const zeroNote = crcl.isZero()
    ? "Creatinine clearance calculated as 0 mL/min. The protocol does not reject this result. Verify the age and the creatinine before checking the carboplatin dose."
    : null;
  return {
    display: crclRounded.text,
    exact: parts(crcl),
    capApplied: false,
    zero: crcl.isZero(),
    zeroNote,
    steps,
    crcl,
  };
}

function makeCarboplatinDrug({ aucValue, crcl, reduce, days, source }) {
  const calvert = intRat(aucValue).mul(intRat(25).add(crcl));
  const carboCap = intRat(CONSTANTS.carboplatinCapMg);
  const carboCapApplied = calvert.gt(carboCap);
  const afterCap = carboCapApplied ? carboCap : calvert;
  const carboReduction = isReductionOn(reduce);
  const afterReduction = carboReduction ? afterCap.mul(new Rat(4n, 5n)) : afterCap;
  const fullResult = roundFinalMgRat(afterCap);
  const finalResult = carboReduction ? roundFinalMgRat(afterReduction) : fullResult;
  const calvertDisplay = roundRat(calvert, 6);
  const steps = [`Calvert: ${aucValue} × (25 + CrCl) = ${calvertDisplay.text} mg`];
  let capWarning = null;
  if (carboCapApplied) {
    capWarning =
      `Carboplatin capped at 700 mg (10 Dec 2026). ` +
      `Uncapped dose: ${calvertDisplay.text} mg. Capped dose: 700 mg.`;
    steps.push(capWarning);
  } else {
    steps.push("This is not above 700 mg, so the carboplatin cap is not applied.");
  }
  const ruleNotes = [];
  if (carboReduction) {
    steps.push(
      `20% dose reduction applied to the capped dose: ${displayMg(afterCap)} × 0.8 = ${displayMg(afterReduction)} mg`,
    );
    steps.push(REDUCTION_ORDER_NOTE);
    ruleNotes.push(REDUCTION_ORDER_NOTE);
    steps.push(`Full dose without the reduction, rounded: ${fullResult.text} mg`);
  } else {
    steps.push("20% dose reduction: off");
  }
  appendMgRounding(steps, ruleNotes, afterReduction, finalResult, 6);
  if (carboReduction) {
    pushFullDoseHalfway(steps, ruleNotes, fullResult, `${roundRat(afterCap, 6).text} mg`);
  }
  return {
    id: "carboplatin",
    name: "Carboplatin",
    calculated: true,
    basis: `AUC ${aucValue} × (25 + CrCl)`,
    days,
    source,
    steps,
    unit: "mg",
    fullDoseMg: Number(fullResult.text),
    fullDoseText: fullResult.text,
    fullUnrounded: roundRat(afterCap, 6).text,
    fullHalfway: fullResult.halfway,
    reductionApplied: carboReduction,
    reducedUnrounded: carboReduction ? roundRat(afterReduction, 6).text : null,
    finalDoseMg: Number(finalResult.text),
    finalDoseText: finalResult.text,
    finalHalfway: finalResult.halfway,
    capWarning,
    ruleNotes,
    exact: { calvert: parts(calvert), afterCap: parts(afterCap) },
  };
}

function buildFlatDrug({ id, name, amount, unit, days, source, reduce }) {
  const parsed = parsePositiveDecimal(amount, name);
  const unrounded = parsed.rat;
  const reductionApplied = isReductionOn(reduce);
  const after = reductionApplied ? unrounded.mul(new Rat(4n, 5n)) : unrounded;
  const steps = [`Flat dose ${formatExact(unrounded)} ${unit}, not scaled by BSA.`];
  const ruleNotes = [];
  if (reductionApplied) {
    steps.push(`20% dose reduction applied: ${formatExact(unrounded)} × 0.8 = ${formatExact(after)} ${unit}`);
    steps.push(REDUCTION_ORDER_NOTE);
    steps.push(`Full dose without the reduction: ${formatExact(unrounded)} ${unit}`);
    ruleNotes.push(REDUCTION_ORDER_NOTE);
  } else {
    steps.push("20% dose reduction: off");
  }
  let finalText;
  let fullText;
  if (unit === "mg") {
    const fullResult = roundFinalMgRat(unrounded);
    const finalResult = reductionApplied ? roundFinalMgRat(after) : fullResult;
    appendMgRounding(steps, ruleNotes, after, finalResult, 2);
    finalText = finalResult.text;
    fullText = fullResult.text;
  } else {
    finalText = formatExact(after);
    fullText = formatExact(unrounded);
    steps.push("Displayed as whole units. The under-50 mg rounding rule applies to milligram doses only.");
  }
  return {
    id,
    name,
    calculated: true,
    basis: unit === "mg" ? `${formatExact(unrounded)} mg` : `${formatExact(unrounded)} ${unit}`,
    days,
    source,
    steps,
    unit,
    fullDoseMg: Number(fullText),
    fullDoseText: fullText,
    fullUnrounded: formatExact(unrounded),
    fullHalfway: false,
    reductionApplied,
    reducedUnrounded: reductionApplied ? formatExact(after) : null,
    finalDoseMg: Number(finalText),
    finalDoseText: finalText,
    finalHalfway: false,
    capWarning: null,
    ruleNotes,
  };
}

function checkComponents(regimen, parsed) {
  const { height, weight, age, creatinine, auc, ecog, reduce } = parsed;
  const needsBsa = regimen.components.some((item) => item.kind === "mgm2" || item.kind === "ecog");
  const needsCrcl = regimen.components.some((item) => item.kind === "calvert");
  const bsa = needsBsa ? assembleBsa(height.rat, weight.rat) : null;
  const crcl = needsCrcl ? assembleCrcl(age.rat, weight.rat, creatinine.rat) : null;
  const drugs = [];
  for (const component of regimen.components) {
    const reduceFlag = reduce[component.reduceKey || component.id];
    let drug;
    if (component.kind === "mgm2" || component.kind === "ecog") {
      const mgPerM2 = component.kind === "ecog" ? ecog.mgPerM2 : component.mgPerM2;
      drug = mgDrug({
        id: component.id,
        name: component.name,
        mgPerM2,
        days: component.days,
        source: regimen.source,
        bsaUsed: bsa.bsaUsed,
        reduce: reduceFlag,
        basisLabel: component.basis || `${mgPerM2} mg/m²`,
        extraNote: component.extraNote,
      });
    } else if (component.kind === "flat") {
      drug = buildFlatDrug({
        id: component.id,
        name: component.name,
        amount: component.amount,
        unit: component.unit,
        days: component.days,
        source: regimen.source,
        reduce: reduceFlag,
      });
    } else if (component.kind === "calvert") {
      drug = makeCarboplatinDrug({
        aucValue: auc.value,
        crcl: crcl.crcl,
        reduce: reduceFlag,
        days: component.days,
        source: regimen.source,
      });
    }
    if (component.sameAsDay1) drug.steps.push(component.sameAsDay1);
    drugs.push(drug);
  }
  const ruleNotConfirmed = [];
  if (bsa?.halfway) ruleNotConfirmed.push(OPEN_BY_ID.get("halfway"));
  for (const drug of drugs) {
    for (const note of drug.ruleNotes) {
      if (note.startsWith("Rule not confirmed")) ruleNotConfirmed.push(note);
    }
  }
  const reduceOut = {};
  for (const [key] of reductionDrugs(regimen)) reduceOut[key] = isReductionOn(reduce[key]);
  return {
    ok: true,
    regimen: {
      id: regimen.id,
      code: regimen.code,
      title: regimen.title,
      indication: regimen.indication,
      source: regimen.source,
      sourceDetail: regimen.sourceDetail,
      printedAuc: regimen.printedAuc,
      versionStamp: SPEC.versionStamp,
    },
    inputs: {
      heightCm: height ? formatExact(height.rat) : null,
      weightKg: weight ? formatExact(weight.rat) : null,
      ageYears: age ? formatExact(age.rat) : null,
      creatinineUmolL: creatinine?.rat ? formatExact(creatinine.rat) : null,
      auc: auc.value,
      ecog: ecog.value,
      reduce: reduceOut,
    },
    bsa: bsa
      ? {
          rawDisplay: bsa.rawDisplay,
          used: bsa.used,
          capApplied: bsa.capApplied,
          halfway: bsa.halfway,
          warning: bsa.warning,
          steps: bsa.steps,
        }
      : null,
    crcl: crcl
      ? {
          display: crcl.display,
          exact: crcl.exact,
          capApplied: crcl.capApplied,
          zero: crcl.zero,
          zeroNote: crcl.zeroNote,
          steps: crcl.steps,
        }
      : null,
    drugs,
    reference: regimen.reference,
    notes: regimen.notes,
    ruleNotConfirmed,
    aucRangeWarning: needsCrcl ? aucRangeWarning(regimen.id, auc.value) : null,
    ageCheckWarning: age ? ageCheckWarning(age.rat, needsCrcl) : null,
    creatinineFlag: needsCrcl && creatinine?.rat ? creatinineAbove100Flag(creatinine.rat) : null,
    banner: BANNER,
    versionStamp: SPEC.versionStamp,
  };
}

/**
 * Check one regimen.
 *
 * @param {string} regimenId  "F08" | "F06" | "F15"
 * @param {object} input
 * @param {string|number} input.heightCm
 * @param {string|number} input.weightKg   actual body weight (D9)
 * @param {string|number} input.ageYears
 * @param {string|number} input.creatinineUmolL
 * @param {string|number} input.auc
 * @param {object} [input.reduce]  per-drug flags; only boolean true turns a reduction on
 * @returns {object} ok:false with errors, or ok:true with doses. Never a guessed dose.
 */
export function checkDose(regimenId, input) {
  const regimen = REGIMENS[regimenId];
  if (!regimen) {
    return {
      ok: false,
      errors: [
        {
          field: "regimen",
          message: "This regimen is not in this checker. No dose is calculated.",
        },
      ],
    };
  }

  const source = input ?? {};
  if (regimen.inputMode === "reduction-only") {
    return checkComponents(regimen, {
      height: null,
      weight: null,
      age: null,
      creatinine: null,
      auc: { ok: true, value: null },
      ecog: { ok: true, value: null, mgPerM2: null },
      reduce: source.reduce ?? {},
    });
  }
  const errors = [];
  const needsAuc = regimenUsesCrCl(regimen);
  const height = parsePositiveDecimal(source.heightCm, "Height");
  const weight = parsePositiveDecimal(source.weightKg, "Weight");
  const age = parsePositiveDecimal(source.ageYears, "Age");
  const creatinine = needsAuc
    ? parsePositiveDecimal(source.creatinineUmolL, "Creatinine")
    : { ok: true, rat: null };
  const auc = needsAuc ? parseAuc(source.auc) : { ok: true, value: null };
  const ecog = regimen.ecogDoses ? parseEcog(source.ecog, regimen.ecogDoses) : { ok: true, value: null, mgPerM2: null };
  if (!height.ok) errors.push({ field: "heightCm", message: height.message });
  if (!weight.ok) errors.push({ field: "weightKg", message: weight.message });
  if (!age.ok) errors.push({ field: "ageYears", message: age.message });
  if (needsAuc && !creatinine.ok) errors.push({ field: "creatinineUmolL", message: creatinine.message });
  if (!auc.ok) errors.push({ field: "auc", message: auc.message });
  if (!ecog.ok) errors.push({ field: "ecog", message: ecog.message });
  if (errors.length > 0) return { ok: false, errors };

  const heightLimit = inputLimitError(height.rat, "height");
  const weightLimit = inputLimitError(weight.rat, "weight");
  const ageLimit = inputLimitError(age.rat, "age");
  const creatinineLimit = needsAuc ? inputLimitError(creatinine.rat, "creatinine") : null;
  if (heightLimit) errors.push({ field: "heightCm", message: heightLimit });
  if (weightLimit) errors.push({ field: "weightKg", message: weightLimit });
  if (ageLimit) errors.push({ field: "ageYears", message: ageLimit });
  if (creatinineLimit) errors.push({ field: "creatinineUmolL", message: creatinineLimit });
  if (errors.length > 0) return { ok: false, errors };

  if (age.rat.gt(intRat(CONSTANTS.crclAgeTerm))) {
    return {
      ok: false,
      errors: [
        {
          field: "ageYears",
          message:
            "Age is over 140, so creatinine clearance would be negative. No dose is calculated. The protocol states no maximum age; a negative clearance is not turned into a carboplatin dose.",
        },
      ],
    };
  }

  const reduce = source.reduce ?? {};
  if (regimen.components) {
    return checkComponents(regimen, { height, weight, age, creatinine, auc, ecog, reduce });
  }
  const rawDisplay = roundBsaSqrt(height.rat, weight.rat, 6);
  const capApplied = bsaExceedsCap(height.rat, weight.rat);
  let usedScaled;
  let bsaHalfway = false;
  if (capApplied) {
    usedScaled = 200n;
  } else {
    const rounded = roundBsaSqrt(height.rat, weight.rat, 2);
    usedScaled = rounded.scaled;
    bsaHalfway = rounded.halfway;
  }
  const bsaUsed = new Rat(usedScaled, 100n);
  const product = height.rat.mul(weight.rat);
  const bsaSteps = [
    `BSA = √(${formatExact(height.rat)} × ${formatExact(weight.rat)} / 3600) = ${formatScaled(rawDisplay.scaled, 6)} m²`,
  ];
  let bsaWarning = null;
  if (capApplied) {
    bsaWarning =
      `BSA capped at 2.0 m² (10 Dec 2026). ` +
      `Uncapped BSA: ${formatScaled(rawDisplay.scaled, 6)} m². ` +
      `Capped BSA used: ${formatScaled(usedScaled, 2)} m².`;
    bsaSteps.push(
      `${formatExact(height.rat)} × ${formatExact(weight.rat)} = ${formatExact(product)}, which is above 14400, so the calculated BSA is above 2.0 m².`,
    );
    bsaSteps.push(bsaWarning);
    bsaSteps.push(
      "The cap is applied to the unrounded BSA, then the capped value is rounded to 2 decimal places (Phase 1 build instruction, 10 Dec 2026).",
    );
  } else {
    bsaSteps.push(
      `${formatExact(height.rat)} × ${formatExact(weight.rat)} = ${formatExact(product)}.`,
    );
    if (bsaHalfway) {
      bsaSteps.push(
        `Rule not confirmed. The calculated BSA is exactly halfway between two 2-decimal values. It is not stated which way a halfway value goes. Rounded half up to ${formatScaled(usedScaled, 2)} m².`,
      );
    } else {
      bsaSteps.push(
        `Rounded to 2 decimal places: ${formatScaled(usedScaled, 2)} m². This is the BSA used for dosing.`,
      );
    }
  }

  const crclRaw = creatinineClearance(age.rat, weight.rat, creatinine.rat);
  const crclRounded = roundRat(crclRaw, 1);
  const crcl = new Rat(BigInt(crclRounded.scaled), 10n);
  const crclSteps = [
    `CrCl = 0.85 × (140 − ${formatExact(age.rat)}) × ${formatExact(weight.rat)} / (0.81 × ${formatExact(creatinine.rat)}) = ${crclRounded.text} mL/min`,
    "Cockcroft Gault formula used.",
    "Round to one decimal place",
  ];
  const crclZeroNote = crcl.isZero()
    ? "Creatinine clearance calculated as 0 mL/min. The protocol does not reject this result. Verify the age and the creatinine before checking the carboplatin dose."
    : null;

  const aucRat = intRat(auc.value);
  const calvert = aucRat.mul(intRat(25).add(crcl));
  const carboCap = intRat(CONSTANTS.carboplatinCapMg);
  const carboCapApplied = calvert.gt(carboCap);
  const afterCap = carboCapApplied ? carboCap : calvert;
  const carboReduction = isReductionOn(reduce.carboplatin);
  const afterReduction = carboReduction ? afterCap.mul(new Rat(4n, 5n)) : afterCap;
  const fullResult = roundFinalMgRat(afterCap);
  const finalResult = carboReduction ? roundFinalMgRat(afterReduction) : fullResult;
  const calvertDisplay = roundRat(calvert, 6);
  const carboSteps = [
    `Calvert: ${auc.value} × (25 + CrCl) = ${calvertDisplay.text} mg`,
  ];
  let carboWarning = null;
  if (carboCapApplied) {
    carboWarning =
      `Carboplatin capped at 700 mg (10 Dec 2026). ` +
      `Uncapped dose: ${calvertDisplay.text} mg. Capped dose: 700 mg.`;
    carboSteps.push(carboWarning);
  } else {
    carboSteps.push("This is not above 700 mg, so the carboplatin cap is not applied.");
  }
  const carboRuleNotes = [];
  if (carboReduction) {
    carboSteps.push(
      `20% dose reduction applied to the capped dose: ${displayMg(afterCap)} × 0.8 = ${displayMg(afterReduction)} mg`,
    );
    carboSteps.push(REDUCTION_ORDER_NOTE);
    carboRuleNotes.push(REDUCTION_ORDER_NOTE);
    carboSteps.push(`Full dose without the reduction, rounded: ${fullResult.text} mg`);
  } else {
    carboSteps.push("20% dose reduction: off");
  }
  appendMgRounding(carboSteps, carboRuleNotes, afterReduction, finalResult, 6);
  if (carboReduction) {
    pushFullDoseHalfway(carboSteps, carboRuleNotes, fullResult, `${roundRat(afterCap, 6).text} mg`);
  }

  const drugs = [];
  if (regimen.paclitaxelMgPerM2 != null) {
    const paclitaxel = mgDrug({
      id: "paclitaxel",
      name: "Paclitaxel",
      mgPerM2: regimen.paclitaxelMgPerM2,
      days: regimen.paclitaxelDays,
      source: regimen.source,
      bsaUsed,
      reduce: reduce.paclitaxel,
    });
    if (regimen.id === "F06") {
      paclitaxel.steps.push("Day 8 and Day 15 equal this Day 1 dose.");
    }
    drugs.push(paclitaxel);
  }
  if (regimen.gemcitabineMgPerM2 != null) {
    const gemcitabine = mgDrug({
      id: "gemcitabine",
      name: "Gemcitabine",
      mgPerM2: regimen.gemcitabineMgPerM2,
      days: regimen.gemcitabineDays,
      source: regimen.source,
      bsaUsed,
      reduce: reduce.gemcitabine,
    });
    if (regimen.id === "F15") {
      gemcitabine.steps.push("Day 8 equals this Day 1 dose.");
    }
    drugs.push(gemcitabine);
  }
  drugs.push({
    id: "carboplatin",
    name: "Carboplatin",
    calculated: true,
    basis: `AUC ${auc.value} × (25 + CrCl)`,
    days: regimen.carboplatinDays,
    source: regimen.source,
    steps: carboSteps,
    unit: "mg",
    fullDoseMg: Number(fullResult.text),
    fullDoseText: fullResult.text,
    fullUnrounded: roundRat(afterCap, 6).text,
    fullHalfway: fullResult.halfway,
    reductionApplied: carboReduction,
    reducedUnrounded: carboReduction ? roundRat(afterReduction, 6).text : null,
    finalDoseMg: Number(finalResult.text),
    finalDoseText: finalResult.text,
    finalHalfway: finalResult.halfway,
    capWarning: carboWarning,
    ruleNotes: carboRuleNotes,
    exact: {
      calvert: parts(calvert),
      afterCap: parts(afterCap),
    },
  });

  const ruleNotConfirmed = [];
  if (bsaHalfway) {
    ruleNotConfirmed.push(OPEN_BY_ID.get("halfway"));
  }
  for (const drug of drugs) {
    for (const note of drug.ruleNotes) {
      if (note.startsWith("Rule not confirmed")) ruleNotConfirmed.push(note);
    }
  }
  if (bsaUsed.isZero()) {
    const zeroNote =
      "BSA used for dosing is 0.00 m² after rounding, so any mg/m² dose is 0 mg. The protocol states no minimum height or weight. Verify the units (centimetres and kilograms).";
    bsaSteps.push(zeroNote);
    ruleNotConfirmed.push(zeroNote);
  }

  const seen = new Set();
  const uniqueRules = [];
  for (const note of ruleNotConfirmed) {
    if (!seen.has(note)) {
      seen.add(note);
      uniqueRules.push(note);
    }
  }

  return {
    ok: true,
    regimen: {
      id: regimen.id,
      code: regimen.code,
      title: regimen.title,
      indication: regimen.indication,
      source: regimen.source,
      sourceDetail: regimen.sourceDetail,
      printedAuc: regimen.printedAuc,
      versionStamp: SPEC.versionStamp,
    },
    inputs: {
      heightCm: formatExact(height.rat),
      weightKg: formatExact(weight.rat),
      ageYears: formatExact(age.rat),
      creatinineUmolL: formatExact(creatinine.rat),
      auc: auc.value,
      reduce: {
        paclitaxel: isReductionOn(reduce.paclitaxel),
        carboplatin: isReductionOn(reduce.carboplatin),
        gemcitabine: isReductionOn(reduce.gemcitabine),
      },
    },
    bsa: {
      rawDisplay: formatScaled(rawDisplay.scaled, 6),
      used: formatScaled(usedScaled, 2),
      capApplied,
      halfway: bsaHalfway,
      warning: bsaWarning,
      steps: bsaSteps,
    },
    crcl: {
      display: crclRounded.text,
      exact: parts(crcl),
      capApplied: false,
      zero: crcl.isZero(),
      zeroNote: crclZeroNote,
      steps: crclSteps,
    },
    drugs,
    reference: regimen.reference,
    notes: regimen.notes,
    ruleNotConfirmed: uniqueRules,
    aucRangeWarning: aucRangeWarning(regimen.id, auc.value),
    ageCheckWarning: ageCheckWarning(age.rat, true),
    creatinineFlag: creatinineAbove100Flag(creatinine.rat),
    banner: BANNER,
    versionStamp: SPEC.versionStamp,
  };
}
