/**
 * Display formatting only. Does not change a calculated value.
 */

function roundDecimalString(raw, places, pad) {
  const negative = raw.startsWith("-");
  const text = negative ? raw.slice(1) : raw;
  const [wholePart, fracPart = ""] = text.split(".");
  const needed = fracPart.padEnd(places + 1, "0");
  const keep = needed.slice(0, places);
  const next = needed[places] ?? "0";
  let combined = BigInt(`${wholePart || "0"}${keep}` || "0");
  if (next >= "5") combined += 1n;
  let digits = combined.toString();
  if (places === 0) return `${negative ? "-" : ""}${digits}`;
  if (digits.length <= places) digits = digits.padStart(places + 1, "0");
  const cut = digits.length - places;
  let fraction = digits.slice(cut);
  const whole = digits.slice(0, cut) || "0";
  if (!pad) fraction = fraction.replace(/0+$/, "");
  if (!fraction) return `${negative ? "-" : ""}${whole}`;
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

function tidy(text) {
  return text
    .replace(/[ ]{2,}/g, " ")
    .replace(/\s+\./g, ".")
    .replace(/\s+,/g, ",")
    .replace(/\(\s*\)/g, "")
    .replace(/^\s*:\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function stripCodes(text) {
  return String(text)
    .replace(/\s*\(decision\s+D\d+[^)]*\)/gi, "")
    .replace(/\s*\(D\d+[^)]*\)/g, "")
    .replace(/\bD\d+,\s*confirmed\s+\d{1,2}\s+[A-Za-z]+\s+\d{4}:\s*/g, "")
    .replace(/\bD\d+,\s*\d{1,2}\s+[A-Za-z]+\s+\d{4},?\s*(?:revised by\s+)?/g, "")
    .replace(/\brevised by\s+on\s+\d{1,2}\s+[A-Za-z]+\s+\d{4}:\s*/g, "")
    .replace(/\b[Dd]ecision\s+D\d+(?:,\s*\d{1,2}\s+[A-Za-z]+\s+\d{4})?\.?/g, "")
    .replace(/\bD\d+\b,?/g, "");
}

function formatMgKeepingTwoDecimals(raw) {
  const two = roundDecimalString(raw, 2, true);
  if (two.endsWith(".00")) return two.slice(0, -3);
  return two;
}

function greaterThanTwo(raw) {
  const [whole, fraction = ""] = raw.split(".");
  if (BigInt(whole || "0") > 2n) return true;
  if (BigInt(whole || "0") < 2n) return false;
  return /[1-9]/.test(fraction);
}

/**
 * BSA cap note only when the uncapped value is above 2.0 at full precision.
 * If rounding would make the uncapped figure look like the 2.00 cap, show more
 * decimals until it reads higher. Returns "" when the note must not be shown.
 */
export function capNoteText(text) {
  if (!text) return "";
  const uncapped = String(text).match(/Uncapped BSA:\s*(\d+\.\d+)/);
  if (uncapped && !greaterThanTwo(uncapped[1])) return "";
  return formatCapNote(text);
}

/** More decimals while the rounded text is still 2 followed only by zeros. */
function uncappedBsaFigure(raw) {
  const fractionLength = raw.split(".")[1]?.length ?? 0;
  let places = 2;
  let shown = roundDecimalString(raw, places, true);
  while (shown === `2.${"0".repeat(places)}` && places < fractionLength) {
    places += 1;
    shown = roundDecimalString(raw, places, true);
  }
  return shown;
}

/** Printed day text for a drug line. Empty when the form prints no day. */
export function scheduleLabel(days) {
  return days ? String(days) : "";
}

/** Cap notes: BSA at 2 decimals, uncapped mg at 1 decimal, decision codes removed. */
export function formatCapNote(text) {
  const original = String(text);
  const uncapped = original.match(/Uncapped BSA:\s*(\d+\.\d+)/);
  let out = stripCodes(original);
  out = out.replace(/(\d+\.\d+)(?=\s*m²)/g, (value) => roundDecimalString(value, 2, true));
  if (uncapped && greaterThanTwo(uncapped[1])) {
    const shown = uncappedBsaFigure(uncapped[1]);
    out = out.replace(/Uncapped BSA:\s*2\.00\s*m²/, `Uncapped BSA: ${shown} m²`);
  }
  out = out.replace(/(\d+\.\d+)(?=\s*mg\b)/g, (value) => {
    const one = roundDecimalString(value, 1, true);
    return one.endsWith(".0") ? one.slice(0, -2) : one;
  });
  return tidy(out);
}

/**
 * Working lines. A milligram figure that is still waiting to be rounded to a
 * whole number stays at 2 decimals, so 84.48 is not shown as 84.5.
 */
export function formatWorkingStep(text) {
  let out = stripCodes(text);
  const keepHundredths = /2 decimal places/.test(out);
  if (!out.startsWith("BSA =")) {
    out = out.replace(/(\d+\.\d+)(?=\s*m²)/g, (value) => roundDecimalString(value, 2, true));
  }
  out = out.replace(/(\d+\.\d+)(?=\s*mL\/min)/g, (value) => roundDecimalString(value, 1, true));
  out = out.replace(/(\d+\.\d+)(?=\s*(?:mg\b|×))/g, (value) =>
    keepHundredths ? roundDecimalString(value, 2, true) : formatMgKeepingTwoDecimals(value),
  );
  return tidy(out);
}

/** About prose: drop decision codes and the notices Vicknesh removed. */
export function formatAbout(text) {
  let out = stripCodes(text);
  out = out.replace(/,?\s*not GlobalRPH/gi, "");
  out = out.replace(/F06’s printed 1\.04 formula is not used\.?/g, "");
  out = out.replace(/F15 prints AUC 4 on Day 1\.?/g, "");
  out = tidy(out).replace(/^[\s.,:]+/, "");
  out = out.replace(/^on\s+\d{1,2}\s+[A-Za-z]+\s+\d{4}:\s*/i, "");
  out = out.replace(/^confirmed\s+\d{1,2}\s+[A-Za-z]+\s+\d{4}\.?\s*/i, "");
  out = tidy(out);
  if (out && out[0] === out[0].toLowerCase()) out = `${out[0].toUpperCase()}${out.slice(1)}`;
  return out;
}

export function calculatedDrugs(drugs) {
  return drugs.filter((item) => item.calculated);
}

/** Home list order: A–Z on the displayed title, case-insensitive, numbers in numeric order. */
export function homeListOrder(regimens) {
  return regimens.toSorted((a, b) => a.title.localeCompare(b.title, "en", { numeric: true, sensitivity: "base" }));
}

/** One-line switch. F06 stays in All either way. true also lists it under Ovary. */
export const F06_IN_OVARY = true;

export const HOME_TAB_IDS = ["all", "favorites", "cervix", "ovary", "uterus", "gtd"];

const HOME_TAB_MEMBERS = {
  cervix: ["F01", "F05", "F03", "F04"],
  ovary: ["F07", "F08", "F14", "F15", "F09"],
  uterus: ["F08", "F02"],
  gtd: ["F12", "F13", "F17"],
};

export function homeTabMemberIds(tab) {
  if (tab === "ovary" && F06_IN_OVARY) return [...HOME_TAB_MEMBERS.ovary, "F06"];
  return HOME_TAB_MEMBERS[tab] ? [...HOME_TAB_MEMBERS[tab]] : [];
}

/** A–Z rows for one home tab. Favorites uses the starred ids; All uses every regimen. */
export function listedOnHomeTab(regimens, tab, starredIds = new Set()) {
  const rows = regimens.filter((regimen) => {
    if (tab === "favorites") return starredIds.has(regimen.id);
    if (tab === "all") return true;
    return homeTabMemberIds(tab).includes(regimen.id);
  });
  return homeListOrder(rows);
}

/** Old paclitaxel/carboplatin form code now opens the merged regimen. */
export function resolveRegimenId(id) {
  return id === "F16" ? "F08" : id;
}

const HOME_SUBTITLES = {
  F09: "Germ cell tumour of the ovary",
  F07: "Epithelial ovarian cancer",
  F01: "Advanced cervical carcinoma",
  F06: "Weekly paclitaxel (1 hour) / 3-weekly carboplatin",
  F02: "Carcinosarcoma",
  F13: "Gestational trophoblastic disease",
  F17: "Gestational trophoblastic disease, high risk",
  F14: "Refractory epithelial ovarian cancer",
  F15: "Refractory epithelial ovarian cancer",
  F12: "Gestational trophoblastic disease",
  F05: "Cervical carcinoma",
  F08: "Epithelial ovarian carcinoma / Uterine papillary serous carcinoma",
  F03: "Cervical carcinoma",
  F04: "Cervical carcinoma",
};

/** Home-list subtitle only. The regimen screen keeps the printed form title. */
export function homeSubtitle(id) {
  return HOME_SUBTITLES[id] ?? "";
}

const SITE_TAG_LABELS = [
  ["cervix", "Cervix"],
  ["ovary", "Ovary"],
  ["uterus", "Uterus"],
  ["gtd", "GTD"],
];

export function siteTagsFor(id) {
  return SITE_TAG_LABELS.filter(([tab]) => homeTabMemberIds(tab).includes(id));
}
