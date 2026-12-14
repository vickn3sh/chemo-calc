/**
 * Every sentence the screen itself writes.
 * Warning text, refusals, formulas, regimen names, and dose steps stay in
 * engine.js. The test suite locks those sentences, and this screen only
 * displays what the engine returns.
 *
 * New layout labels are marked "new". Everything else is the previous
 * wording, moved here so it can be edited in one place.
 */

export const strings = Object.freeze({
  banner:
    "Not for prescription. For counter-checking calculations. Verify against the current HPP protocol.",
  metaDescription:
    "Not for prescription. For counter-checking calculations. Verify against the current HPP protocol. No patient data is stored.",
  noscript: "JavaScript is required to calculate. This page still does not store or send patient data.",
  docTitleSuffix: "HPP Gynae-Oncology",
  appHeading: "Kalyx",
  kicker: "Gynae-Oncology · Department of O&G · Hospital Pulau Pinang",
  lede: "A checking calculator for the HPP gynae-oncology chemotherapy regimens. It does not prescribe.",
  privacy: "Refreshing clears this page. Nothing is saved or sent.",
  aboutLink: "Formulas, sources, and rules",
  chooseRegimen: "Choose a regimen",

  /* new: home search, tabs, stars, empty lists */
  searchLabel: "Search chemotherapy regimens",
  searchPlaceholder: "Search chemotherapy regimens",
  searchPlaceholderShort: "Search regimens",
  tabAll: "All",
  tabFavorites: "Favorites",
  tabCervix: "Cervix",
  tabOvary: "Ovary",
  tabUterus: "Uterus",
  tabGtd: "GTD",
  aboutKicker: "Department of O&G",
  settingsTitle: "Settings",
  settingsLink: "Settings",
  textSize: "Text size",
  textSizeHint: "This changes text size only. It does not change a dose.",
  themeLabel: "Theme",
  themeLight: "Light",
  themeDark: "Dark",
  themeSystem: "Follow phone",
  openingTab: "Opening tab",
  favoritesFallback: "No starred regimens yet, showing All.",
  cappedTag: "Capped at 700 mg",
  reducedTag: "20% reduced",
  textSmall: "Small",
  textNormal: "Normal",
  textLarge: "Large",
  textExtra: "Extra large",
  tabHome: "Home",
  tabAbout: "About",
  star: "Star this regimen",
  unstar: "Unstar this regimen",
  noSearch: "No regimens match that search.",
  noFavorites: "No starred regimens.",

  drugPaclitaxel: "Paclitaxel",
  drugGemcitabine: "Gemcitabine",
  drugCarboplatin: "Carboplatin",

  allRegimens: "All regimens",
  aboutTitle: "Kalyx",
  notInVersion: "Not in this version",
  missingGeneric: "That page is not in this checker. No dose is calculated.",

  /* new: calculator chrome */
  instructions: "Instructions",
  subCalculator: "Calculator",
  subWorking: "Working",
  subNotes: "Notes",
  resultLabel: "Result:",
  resultPrompt: "Please fill out required fields.",
  checkFields: "Check highlighted fields – no dose shown.",
  newPatient: "New patient",
  updateBanner: "Updated – tap to reload",
  workingEmpty: "The working appears here after the fields are valid.",
  versionLine: "v1.1, 11 Dec 2026",
  printedFormLabel: "As printed on the form",
  aucHintF08: "Choose AUC as ordered by gynae-oncologist.",
  aucHintF06: "AUC 4 is selected unless you choose another whole number from 1 to 7.",
  aucHintF15: "AUC 4 is selected unless you choose another whole number from 1 to 7.",

  labelHeight: "Height",
  labelWeight: "Weight",
  labelAge: "Age",
  labelCreatinine: "Serum creatinine",
  labelAuc: "Carboplatin AUC",
  unitCm: "cm",
  unitKg: "kg",
  unitYears: "years",
  unitUmol: "µmol/L",
  /* new: accepted-window figures shown inside the empty fields */
  placeholderHeight: "100–220",
  placeholderWeight: "25–200",
  placeholderAge: "16–139",
  placeholderCreatinine: "10–1000",

  reductionTitle: "20% dose reduction",
  reductionOff: "Off unless you switch it on.",
  clear: "Clear",

  referenceTitle: "Reference only",
  referenceHint: "These lines are copied from the form. They are not used in the dose.",
  resultTitle: "Result for Checking",
  factHeight: "Height",
  factWeight: "Weight",
  factAge: "Age",
  factCreatinine: "Creatinine",
  factAuc: "AUC used",
  factPrintedAuc: "Printed AUC",
  bsaTitle: "Body Surface Area",
  bsaUnit: "m² used",
  crclTitle: "Creatinine Clearance",
  crclUnit: "mL/min",
  dosesTitle: "Doses",
  colDrug: "Drug",
  colBasis: "Basis",
  colFinal: "Final",
  noDose: "",
  print: "Print this check",

  phaseRegimens: "Regimens",
  notConfirmed: "Not confirmed",
  decidedTitle: "Decided for This Build",
  notInVersionTitle: "Not in This Version",
  notInVersionBody:
    "No AKI flag, no cycle counter, and no folinic-acid timing. The Gemcitabine blood-count table is not used. Dilution volumes are reference text only.",
  decided: Object.freeze([
    "Outline open item 2, BSA rounding against the cap, is settled for this build: cap the unrounded BSA at 2.0 m², then round to 2 decimal places.",
    "10 Dec 2026: When the 20% box is ticked, the reduction always applies. Dose of drug is calculated, capped, and then reduced.",
    "10 Dec 2026: an exact 0.5 mg is rounded half up. For example, 304.50 mg rounded half up to 305 mg (10 Dec 2026).",
    "10 Dec 2026: the AUC selected on opening a regimen is the value printed on that form. Paclitaxel / Carboplatin opens on 5. Dose-dense weekly Paclitaxel / 3-weekly Carboplatin and Gemcitabine / Carboplatin open on 4. Any whole number from 1 to 7 can still be chosen.",
    "10 Dec 2026, revised 11 Dec 2026: height 100–220 cm, weight 25–200 kg, age 16–139 years, and creatinine 10–1000 µmol/L, inclusive. Outside that window, no dose is calculated. A height under 3 cm is reported as metres. A creatinine under 10 µmol/L is reported as mg/dL.",
    "10 Dec 2026: if the chosen AUC is outside the range printed on that form, a yellow warning is shown and the dose is still calculated. Paclitaxel / Carboplatin prints AUC 5–7. Dose-dense weekly Paclitaxel / 3-weekly Carboplatin prints AUC 4–6. Gemcitabine / Carboplatin prints AUC 4 on Day 1.",
    "10 Dec 2026: when age is over 90, a yellow Check age warning is shown and the dose is still calculated. Age 90 has no warning. Cockcroft-Gault was derived in adults aged about 18–92 and may overestimate clearance in the very elderly.",
    "11 Dec 2026: the age window is 16–139 years and creatinine is 10–1000 µmol/L. Height and weight limits are unchanged.",
    "11 Dec 2026: Cockcroft-Gault clearance is rounded half up to one decimal place, and that rounded value is used in Calvert.",
    "11 Dec 2026: age 16–17 shows a yellow warning when creatinine clearance is used: Check age: Cockcroft-Gault is validated in adults. The dose is still calculated.",
    "11 Dec 2026: minimum age is 16 years. Creatinine above 100 µmol/L shows: may require AUC reduction if not improving after hydration. The dose is still calculated. There is no creatinine cap at 121 µmol/L.",
    "11 Dec 2026: carboplatin 700 mg is the only dose cap. Vincristine has no cap.",
    "Final milligram rounding: if the unrounded final dose, after any cap and any 20% reduction, is under 50 mg, round half up to 2 decimal places. 49.995 mg stays at 2 decimal places and rounds half up to 50.00 mg. 50 mg or more uses whole milligrams. An exact 0.5 mg at or above 50 mg rounds half up.",
  ]),
});

export function moreLinesBelow(count) {
  const n = Number(count);
  if (n === 1) return "▼ 1 more line below";
  return `▼ ${n} more lines below`;
}

export function docTitle(heading) {
  return `${heading} — ${strings.docTitleSuffix}`;
}

export function stampLine() {
  return strings.versionLine;
}

export function aboutLede(appName, appVersion, phase) {
  return `${appName} ${appVersion}, ${phase}. Department of O&G. Every figure below is from Phase 2 outline v1.1, Outline v0.3, or a decision cited with it.`;
}

export function footerMeta() {
  return strings.versionLine;
}

export function regimenSummary(_code, drugs) {
  return drugs;
}

export function aucHintFor(regimenId) {
  if (regimenId === "F06") return strings.aucHintF06;
  if (regimenId === "F15") return strings.aucHintF15;
  return strings.aucHintF08;
}

export function missingNamed(id) {
  return `${String(id).toUpperCase()} is not in this checker. No dose is calculated.`;
}

export function drugToggleLabel(name) {
  return `Reduce ${name} by 20%`;
}

export function heightFact(value) {
  return `${value} cm`;
}

export function weightFact(value) {
  return `${value} kg, actual`;
}

export function ageFact(value) {
  return `${value} years`;
}

export function creatinineFact(value) {
  return `${value} µmol/L`;
}

export function printedAucFact(printed) {
  return `${printed}, reference only`;
}

export function paclitaxelAbout(mg, days) {
  return days ? `Paclitaxel ${mg} mg/m², ${days}.` : `Paclitaxel ${mg} mg/m².`;
}

export function gemcitabineAbout(mg, days) {
  return days ? `Gemcitabine ${mg} mg/m², ${days}.` : `Gemcitabine ${mg} mg/m².`;
}

export function carboplatinAbout() {
  return "Carboplatin.";
}

export function reductionAppliedLine(full, finalAmount, unit = "mg") {
  return `Full dose ${full} ${unit}. 20% dose reduction applied. Final dose for checking: ${finalAmount} ${unit}.`;
}

export function doseMg(mg) {
  return `${mg} mg`;
}
