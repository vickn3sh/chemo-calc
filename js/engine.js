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
  appVersion: "0.2.0",
  phase: "Phase 1",
  outline: "Outline v0.3",
  outlineDate: "10 Dec 2026",
  versionStamp: "Outline v0.3, 10 Dec 2026",
});

/** Exact wording required on every screen. */
export const BANNER =
  "For checking only – verify against the HPP/HSB protocol. Not for prescribing.";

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
   * Hard input window. D26, 10 Dec 2026. Inclusive.
   * Outside this window, calculation is blocked. The formula itself is unchanged.
   */
  heightMinCm: 100,
  heightMaxCm: 220,
  weightMinKg: 25,
  weightMaxKg: 200,
  ageMinYears: 18,
  ageMaxYears: 139,
  creatinineMinUmolL: 20,
  creatinineMaxUmolL: 1000,
});

/**
 * Phase 1 regimens only (D17).
 * Dose figures are the printed mg/m² values from outline §5 and the source forms.
 */
export const REGIMENS = Object.freeze({
  F08: Object.freeze({
    id: "F08",
    code: "F08",
    title: "Paclitaxel (3 hours) / Carboplatin",
    indication: "Epithelial ovarian carcinoma",
    source: "F08 p.1",
    sourceDetail:
      "F08 p.1 — Epithelial ovarian carcinoma, Paclitaxel (3 hours) / Carboplatin regimen, Gynaecology Oncology Unit, Hospital Pulau Pinang.",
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
    reference: Object.freeze([
      "Paclitaxel dilution printed on F08 p.1: 500 ml N/S over 3 hours. Not used in the calculation (D5).",
      "Carboplatin dilution printed on F08 p.1: 250 ml N/S over 1 hour. Not used in the calculation (D5).",
    ]),
    notes: Object.freeze([]),
  }),
  F06: Object.freeze({
    id: "F06",
    code: "F06",
    title: "Dose-dense weekly paclitaxel (1 hour) / 3-weekly carboplatin",
    indication: "Dose-dense weekly paclitaxel with 3-weekly carboplatin",
    source: "F06 pp.1–2",
    sourceDetail:
      "F06 pp.1–2 — Dose dense weekly paclitaxel (1 hour) / 3-weekly carboplatin regimen. The form is headed Hospital Alor Star, Kedah, and is an approved source because HPP follows HSB protocols (D1).",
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
      "Paclitaxel dilution printed on F06 pp.1–2: 250 ml N/S over 1 hour, non-PVC infusion set, on Days 1, 8 and 15. Not used in the calculation (D5).",
      "Carboplatin dilution printed on F06 p.1: 250 ml N/S over 1 hour on Day 1. Not used in the calculation (D5).",
      "F06 p.2 lists paclitaxel on Day 8 and Day 15 and does not list carboplatin on those days.",
    ]),
    notes: Object.freeze([
      "F06 prints “Use GlobalRPH online calculator” and CrCl (ml/min) = 1.04 × (140 − age) × weight (kg) / creatinine (µmol/L). Both printed lines are superseded (D21, D22, 10 Dec 2026). This checker uses Calvert and the F08 clearance formula.",
    ]),
  }),
  F15: Object.freeze({
    id: "F15",
    code: "F15",
    title: "Gemcitabine / Carboplatin",
    indication: "Refractory epithelial ovarian cancer (For A)",
    source: "F15 p.1",
    sourceDetail:
      "F15 p.1 — Refractory epithelial ovarian cancer, Gemcitabine / Carboplatin regimen (For A), Gynaecology Oncology Unit, Hospital Pulau Pinang. Day 1 (‘A’) sheet only. The left margin of the uploaded scan is cut off.",
    printedAuc: "AUC 4 on Day 1",
    /** Printed on F15 p.1 as AUC 4 on Day 1. A single printed value, so low and high are both 4. */
    printedAucLow: 4,
    printedAucHigh: 4,
    /** D25, 10 Dec 2026. */
    defaultAuc: 4,
    paclitaxelMgPerM2: null,
    gemcitabineMgPerM2: 1000,
    paclitaxelDays: null,
    carboplatinDays: "Day 1",
    gemcitabineDays: "Day 1",
    reference: Object.freeze([
      "Gemcitabine dilution printed on F15 p.1: 500 ml N/S over 1 hour. Not used in the calculation (D5).",
      "Carboplatin dilution printed on F15 p.1: 250 ml N/S over 1 hour. Not used in the calculation (D5).",
      "Printed on the Day 1 header: gemcitabine 1000 mg/m² weekly for 2 weeks (D1, D8). The Day 8 sheet itself is not in the sources, so Day 8 is not calculated.",
    ]),
    notes: Object.freeze([
      "The F14 gemcitabine ANC/platelet table does not apply to F15 (D19). No blood-count adjustment is made.",
    ]),
  }),
});

/** D23 confirmed 10 Dec 2026. Order is calculate, cap, ×0.8, then round. */
export const REDUCTION_ORDER_NOTE =
  "When the 20% box is ticked, the reduction always applies: calculate, then cap, then ×0.8, then round (D23, 10 Dec 2026).";

/** Day 8 and the cut-off margin, shown as one notice. */
export const F15_SOURCE_NOTE =
  "Rule not confirmed. The F15 Day 8 (‘B’) sheet was not uploaded (outline §5.3 and open item 3). No Day 8 gemcitabine dose is calculated.\nRule not confirmed. The uploaded F15 scan has the left margin cut off. Only text that is readable on the Day 1 (‘A’) sheet is used. Nothing in the missing margin is assumed.";

/**
 * Items the sources leave open. Shown in the app; never filled in with a guess.
 * `where` is "about", a regimen id, or "when-halfway".
 */
export const OPEN_ITEMS = Object.freeze([
  Object.freeze({
    id: "f15-sources",
    where: "F15",
    text: F15_SOURCE_NOTE,
  }),
  Object.freeze({
    id: "halfway",
    where: "when-halfway",
    text: "Rule not confirmed. D11 says BSA is rounded to 2 decimal places but does not say which way a halfway value goes. When the calculated BSA is exactly halfway, this checker rounds half up.",
  }),
  Object.freeze({
    id: "supportive-care",
    where: "about",
    text: "Rule not confirmed. Whether premedication and take-home medicines should be listed is open (outline Q19). They are not listed and they are not calculated.",
  }),
  Object.freeze({
    id: "lab-row",
    where: "about",
    text: "Rule not confirmed. The printed laboratory “Normal” row is not transcribed: several cells on the scans are small, and the F15 left margin is cut off. Outline §4.5 says that row is not a hold or stop threshold. It is not used.",
  }),
  Object.freeze({
    id: "crcl-rounding",
    where: "about",
    text: "Rounding of creatinine clearance is not stated (outline §4.3). Clearance is not rounded. The exact value is used in Calvert, and only the final milligram dose is rounded (D24).",
  }),
]);

const OPEN_BY_ID = new Map(OPEN_ITEMS.map((item) => [item.id, item.text]));

/** Prose for the About screen. The numbers are the constants above; this list does not calculate. */
export const FORMULAS = Object.freeze([
  Object.freeze({
    name: "Body surface area",
    expression: "BSA (m²) = √(height in cm × actual weight in kg / 3600)",
    source: "Outline §4.1. The same formula is printed on F06, F08 and F15.",
    rules:
      "If the unrounded BSA is above 2.0 m², use 2.0 m² (D6). Then round to 2 decimal places (D11). Cap first, then round (Phase 1 build instruction, 10 Dec 2026). mg/m² doses use this rounded value.",
  }),
  Object.freeze({
    name: "Creatinine clearance",
    expression: "CrCl (mL/min) = 0.85 × (140 − age) × actual weight in kg / (0.81 × creatinine in µmol/L)",
    source: "D2, D3, D9, D22. Printed on F08 p.1 (also F15 p.1). The printed unit mmol/dl is read as µmol/L.",
    rules:
      "No clearance cap (D8). No creatinine floor (D10). Actual body weight, not an adjusted weight (D9). Clearance is not rounded (outline §4.3). F06’s printed 1.04 formula is not used (D22).",
  }),
  Object.freeze({
    name: "Carboplatin (Calvert)",
    expression: "Dose (mg) = AUC × (25 + CrCl)",
    source: "Outline §4.4. Printed on F08 p.1 and F15 p.1. F06 uses the same formula (D21), not GlobalRPH.",
    rules:
      "AUC is a whole number from 1 to 7 (D20). The value selected on opening a regimen is the one printed on that form: F08 is 5, F06 is 4, F15 is 4 (D25, 10 Dec 2026). If the chosen AUC is outside the printed range, a warning is shown and the dose is still calculated (D27). If the unrounded dose is above 700 mg, use 700 mg (D7).",
  }),
  Object.freeze({
    name: "mg/m² drugs",
    expression: "Dose (mg) = printed mg/m² × BSA used for dosing",
    source: "Outline §4.2. F08 paclitaxel 175 mg/m². F06 paclitaxel 80 mg/m². F15 gemcitabine 1000 mg/m².",
    rules:
      "No extra cap is stated for paclitaxel or gemcitabine. The F14 blood-count table is not applied to F15 gemcitabine (D19).",
  }),
  Object.freeze({
    name: "Optional 20% reduction",
    expression: "Reduced dose = capped dose × 0.8",
    source: "D23, confirmed 10 Dec 2026.",
    rules:
      "Off unless you turn it on, separately for each drug. When it is on, the reduction always applies: calculate, then cap, then ×0.8, then round (D23, 10 Dec 2026). The result shows the full dose and the reduced dose.",
  }),
  Object.freeze({
    name: "Whole milligrams",
    expression: "Final dose = nearest whole mg",
    source: "D24, confirmed 10 Dec 2026. Rounding is the last step.",
    rules:
      "A value ending in exactly 0.5 mg is rounded half up (D24, 10 Dec 2026). For example, 304.50 mg rounded half up to 305 mg (D24, 10 Dec 2026).",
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

function mgDrug({ id, name, mgPerM2, days, source, bsaUsed, reduce }) {
  const unrounded = intRat(mgPerM2).mul(bsaUsed);
  const fullRounded = roundRat(unrounded, 0);
  const reductionApplied = isReductionOn(reduce);
  const afterReduction = reductionApplied ? unrounded.mul(new Rat(4n, 5n)) : unrounded;
  const finalRounded = reductionApplied ? roundRat(afterReduction, 0) : fullRounded;
  const unroundedText = roundRat(unrounded, 2);
  const steps = [
    `${mgPerM2} mg/m² × ${formatRatFixed(bsaUsed, 2)} m² = ${unroundedText.text} mg`,
  ];
  if (id === "gemcitabine") {
    steps.push(
      "The F14 ANC/platelet table does not apply to F15 (D19). The dose is not adjusted for blood counts.",
    );
  } else {
    steps.push("No further cap is stated for this drug. The BSA cap, if it applied, is already in the BSA used above.");
  }
  const ruleNotes = [];
  if (reductionApplied) {
    const reducedText = roundRat(afterReduction, 2);
    steps.push(
      `20% dose reduction applied to the dose above: ${unroundedText.text} × 0.8 = ${reducedText.text} mg`,
    );
    steps.push(REDUCTION_ORDER_NOTE);
    steps.push(`Full dose without the reduction, rounded: ${fullRounded.text} mg`);
    ruleNotes.push(REDUCTION_ORDER_NOTE);
  } else {
    steps.push("20% dose reduction: off");
  }
  if (finalRounded.halfway) {
    const note = halfwayNote(`${roundRat(afterReduction, 2).text} mg`, finalRounded.text);
    steps.push(note);
    ruleNotes.push(note);
  } else {
    steps.push(`Rounded to the nearest whole mg: ${finalRounded.text} mg`);
  }
  if (fullRounded.halfway && reductionApplied) {
    ruleNotes.push(
      halfwayNote(`${unroundedText.text} mg`, fullRounded.text) +
        " This halfway value is the full dose, before the reduction.",
    );
  }
  return {
    id,
    name,
    calculated: true,
    basis: `${mgPerM2} mg/m²`,
    days,
    source,
    steps,
    fullDoseMg: Number(fullRounded.text),
    fullUnrounded: unroundedText.text,
    fullHalfway: fullRounded.halfway,
    reductionApplied,
    reducedUnrounded: reductionApplied ? roundRat(afterReduction, 2).text : null,
    finalDoseMg: Number(finalRounded.text),
    finalHalfway: finalRounded.halfway,
    capWarning: null,
    ruleNotes,
  };
}

function halfwayNote(before, after) {
  return `${before} rounded half up to ${after} mg (D24, 10 Dec 2026).`;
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
 * Non-blocking warning when age is over 90. D28. Age 90 has no warning.
 * The dose is still calculated. 90.0 is not over 90; anything above 90 is.
 */
export function ageCheckWarning(ageRat) {
  if (aboveInt(ageRat, 90)) {
    return "Check age. Cockcroft-Gault was derived in adults aged about 18–92 and may overestimate clearance in the very elderly. The dose is still calculated.";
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
    return `AUC ${auc} is outside the range printed on ${regimen.code} (${regimen.printedAuc}). Decision D27, 10 Dec 2026. The dose is still calculated.`;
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
      return "Age must be from 18 to 139 years.";
    }
  }
  if (kind === "creatinine") {
    if (belowInt(rat, CONSTANTS.creatinineMinUmolL)) {
      return "Creatinine looks like mg/dL; enter µmol/L. Creatinine must be 20–1000 µmol/L.";
    }
    if (aboveInt(rat, CONSTANTS.creatinineMaxUmolL)) {
      return "Creatinine must be 20–1000 µmol/L.";
    }
  }
  return null;
}

/**
 * Check one Phase 1 regimen.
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
          message: "This regimen is not in Phase 1. No dose is calculated.",
        },
      ],
    };
  }

  const source = input ?? {};
  const errors = [];
  const height = parsePositiveDecimal(source.heightCm, "Height");
  const weight = parsePositiveDecimal(source.weightKg, "Weight");
  const age = parsePositiveDecimal(source.ageYears, "Age");
  const creatinine = parsePositiveDecimal(source.creatinineUmolL, "Creatinine");
  const auc = parseAuc(source.auc);
  if (!height.ok) errors.push({ field: "heightCm", message: height.message });
  if (!weight.ok) errors.push({ field: "weightKg", message: weight.message });
  if (!age.ok) errors.push({ field: "ageYears", message: age.message });
  if (!creatinine.ok) errors.push({ field: "creatinineUmolL", message: creatinine.message });
  if (!auc.ok) errors.push({ field: "auc", message: auc.message });
  if (errors.length > 0) return { ok: false, errors };

  const heightLimit = inputLimitError(height.rat, "height");
  const weightLimit = inputLimitError(weight.rat, "weight");
  const ageLimit = inputLimitError(age.rat, "age");
  const creatinineLimit = inputLimitError(creatinine.rat, "creatinine");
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
      `BSA capped at 2.0 m² (decision D6, 10 Dec 2026). ` +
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
      `${formatExact(height.rat)} × ${formatExact(weight.rat)} = ${formatExact(product)}, which is not above 14400, so the cap of 2.0 m² is not applied.`,
    );
    if (bsaHalfway) {
      bsaSteps.push(
        `Rule not confirmed. The calculated BSA is exactly halfway between two 2-decimal values. D11 does not say which way a halfway value goes. Rounded half up to ${formatScaled(usedScaled, 2)} m².`,
      );
    } else {
      bsaSteps.push(
        `Rounded to 2 decimal places: ${formatScaled(usedScaled, 2)} m². This is the BSA used for dosing.`,
      );
    }
  }

  const crcl = creatinineClearance(age.rat, weight.rat, creatinine.rat);
  const crclDisplay = roundRat(crcl, 6);
  const crclSteps = [
    `CrCl = 0.85 × (140 − ${formatExact(age.rat)}) × ${formatExact(weight.rat)} / (0.81 × ${formatExact(creatinine.rat)}) = ${crclDisplay.text} mL/min`,
    "Actual body weight is used (D9). Clearance is not capped (D8). Creatinine has no floor (D10).",
    "Clearance is not rounded: the protocol does not state a rounding rule (outline §4.3). The exact value, not the 6-decimal display, is used in Calvert.",
  ];
  if (regimen.id === "F06") {
    crclSteps.push(regimen.notes[0]);
  }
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
  const fullRounded = roundRat(afterCap, 0);
  const finalRounded = carboReduction ? roundRat(afterReduction, 0) : fullRounded;
  const calvertDisplay = roundRat(calvert, 6);
  const carboSteps = [
    `Calvert: ${auc.value} × (25 + CrCl) = ${calvertDisplay.text} mg`,
  ];
  let carboWarning = null;
  if (carboCapApplied) {
    carboWarning =
      `Carboplatin capped at 700 mg (decision D7, 10 Dec 2026). ` +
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
    carboSteps.push(`Full dose without the reduction, rounded: ${fullRounded.text} mg`);
  } else {
    carboSteps.push("20% dose reduction: off");
  }
  if (finalRounded.halfway) {
    const note = halfwayNote(`${roundRat(afterReduction, 6).text} mg`, finalRounded.text);
    carboSteps.push(note);
    carboRuleNotes.push(note);
  } else {
    carboSteps.push(`Rounded to the nearest whole mg: ${finalRounded.text} mg`);
  }
  if (fullRounded.halfway && carboReduction) {
    carboRuleNotes.push(
      halfwayNote(`${roundRat(afterCap, 6).text} mg`, fullRounded.text) +
        " This halfway value is the full dose, before the reduction.",
    );
  }

  const drugs = [];
  if (regimen.paclitaxelMgPerM2 != null) {
    drugs.push(
      mgDrug({
        id: "paclitaxel",
        name: "Paclitaxel",
        mgPerM2: regimen.paclitaxelMgPerM2,
        days: regimen.paclitaxelDays,
        source: regimen.source,
        bsaUsed,
        reduce: reduce.paclitaxel,
      }),
    );
  }
  if (regimen.gemcitabineMgPerM2 != null) {
    drugs.push(
      mgDrug({
        id: "gemcitabine",
        name: "Gemcitabine",
        mgPerM2: regimen.gemcitabineMgPerM2,
        days: regimen.gemcitabineDays,
        source: regimen.source,
        bsaUsed,
        reduce: reduce.gemcitabine,
      }),
    );
  }
  drugs.push({
    id: "carboplatin",
    name: "Carboplatin",
    calculated: true,
    basis: `AUC ${auc.value} × (25 + CrCl)`,
    days: regimen.carboplatinDays,
    source: regimen.source,
    steps: carboSteps,
    fullDoseMg: Number(fullRounded.text),
    fullUnrounded: roundRat(afterCap, 6).text,
    fullHalfway: fullRounded.halfway,
    reductionApplied: carboReduction,
    reducedUnrounded: carboReduction ? roundRat(afterReduction, 6).text : null,
    finalDoseMg: Number(finalRounded.text),
    finalHalfway: finalRounded.halfway,
    capWarning: carboWarning,
    ruleNotes: carboRuleNotes,
    exact: {
      calvert: parts(calvert),
      afterCap: parts(afterCap),
    },
  });

  if (regimen.id === "F15") {
    drugs.push({
      id: "gemcitabine-day8",
      name: "Gemcitabine",
      calculated: false,
      basis: "1000 mg/m² is printed on the Day 1 header for D1 and D8",
      days: "Day 8",
      source: "F15 Day 8 / B sheet — not uploaded",
      steps: [F15_SOURCE_NOTE],
      fullDoseMg: null,
      fullUnrounded: null,
      fullHalfway: false,
      reductionApplied: false,
      reducedUnrounded: null,
      finalDoseMg: null,
      finalHalfway: false,
      capWarning: null,
      ruleNotes: [F15_SOURCE_NOTE],
    });
  }

  const ruleNotConfirmed = [];
  if (regimen.id === "F15") {
    ruleNotConfirmed.push(F15_SOURCE_NOTE);
  }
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
      display: crclDisplay.text,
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
    ageCheckWarning: ageCheckWarning(age.rat),
    banner: BANNER,
    versionStamp: SPEC.versionStamp,
  };
}
