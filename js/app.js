/**
 * Screen layer only. All arithmetic is in engine.js.
 * Inputs stay in this page's memory. They are not written anywhere.
 */
import {
  CONSTANTS,
  FORMULAS,
  OPEN_ITEMS,
  REDUCTION_ORDER_NOTE,
  REGIMEN_ORDER,
  REGIMENS,
  SPEC,
  checkDose,
  reductionDrugs,
  regimenUsesCrCl,
} from "./engine.js";
import { BUILD } from "./build.js";
import { kalyxMark } from "./logo.js";
import {
  calculatedDrugs,
  capNoteText,
  formatAbout,
  formatWorkingStep,
  HOME_TAB_IDS,
  homeListOrder,
  homeSubtitle,
  homeTabMemberIds,
  normalizeFavoriteIds,
  resolveRegimenId,
  diagnosisText,
  displayTitle,
  doseTagLabels,
  printedFormTitle,
  resultFactText,
  scheduleLabel,
  siteTagsFor,
  sentenceCasePrinted,
  titleCasePrinted,
} from "./display.js";
import {
  aboutLede,
  ageFact,
  aucHintFor,
  carboplatinAbout,
  creatinineFact,
  doseMg,
  drugToggleLabel,
  gemcitabineAbout,
  heightFact,
  missingNamed,
  paclitaxelAbout,
  moreLinesBelow,
  reductionAppliedLine,
  strings,
  weightFact,
} from "./strings.js";

const app = document.querySelector("#app");
const header = document.querySelector("#header");
const dock = document.querySelector("#dock");

const session = {};
const panel = {};
const instructionsOpen = {};
for (const id of Object.keys(REGIMENS)) {
  session[id] = blankInputs(id);
  panel[id] = "calculator";
  instructionsOpen[id] = true;
}

const FAVORITES_KEY = "hpp-dose-check-favorites";
const FONT_KEY = "hpp-dose-check-font";
const THEME_KEY = "hpp-dose-check-theme";
const TAB_KEY = "hpp-dose-check-tab";
const FONT_SIZES = ["small", "normal", "large", "xlarge"];
const THEMES = ["light", "dark", "system"];

const starred = new Set();
let homeQuery = "";
let homeTab = "all";
let favoritesLaunchNote = false;
let openRegimen = null;
let lastRegimenId = null;

function readPref(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePref(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* Preferences stay in memory when storage is blocked. */
  }
}

function loadFavorites() {
  const raw = readPref(FAVORITES_KEY);
  if (!raw) return [];
  try {
    return normalizeFavoriteIds(JSON.parse(raw), (id) => Boolean(REGIMENS[id]));
  } catch {
    return [];
  }
}

function saveFavorites() {
  writePref(FAVORITES_KEY, JSON.stringify([...starred]));
}

function loadFont() {
  const stored = readPref(FONT_KEY);
  return FONT_SIZES.includes(stored) ? stored : "normal";
}

function applyFont(size) {
  const next = FONT_SIZES.includes(size) ? size : "normal";
  document.documentElement.dataset.font = next;
  return next;
}

function loadTheme() {
  const stored = readPref(THEME_KEY);
  return THEMES.includes(stored) ? stored : "light";
}

function applyTheme(theme) {
  const next = THEMES.includes(theme) ? theme : "light";
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = next;
  document.documentElement.dataset.mode = next === "dark" || (next === "system" && prefersDark) ? "dark" : "light";
  return next;
}

function storedOpeningTab() {
  const stored = readPref(TAB_KEY);
  return HOME_TAB_IDS.includes(stored) ? stored : "all";
}

function loadOpeningTab() {
  const tab = storedOpeningTab();
  if (tab === "favorites" && starred.size === 0) {
    favoritesLaunchNote = true;
    return "all";
  }
  return tab;
}

for (const id of loadFavorites()) starred.add(id);
const storedFavorites = readPref(FAVORITES_KEY);
if (storedFavorites != null && storedFavorites !== JSON.stringify([...starred])) saveFavorites();
applyFont(loadFont());
applyTheme(loadTheme());
homeTab = loadOpeningTab();
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (document.documentElement.dataset.theme === "system") applyTheme("system");
});

function blankInputs(regimenId) {
  const regimen = REGIMENS[regimenId];
  const reduce = {};
  for (const [key] of reductionDrugs(regimen)) reduce[key] = false;
  return {
    heightCm: "",
    weightKg: "",
    ageYears: "",
    creatinineUmolL: "",
    auc: regimen.defaultAuc,
    ecog: "",
    reduce,
  };
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === "checked" || key === "disabled" || key === "hidden") node[key] = Boolean(value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function svg(path, filled) {
  const ns = "http://www.w3.org/2000/svg";
  const node = document.createElementNS(ns, "svg");
  node.setAttribute("viewBox", "0 0 24 24");
  node.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS(ns, "path");
  shape.setAttribute("d", path);
  shape.setAttribute("fill", filled ? "currentColor" : "none");
  shape.setAttribute("stroke", "currentColor");
  shape.setAttribute("stroke-width", filled ? "0" : "1.8");
  shape.setAttribute("stroke-linejoin", "round");
  shape.setAttribute("stroke-linecap", "round");
  node.append(shape);
  return node;
}

const icon = {
  back: () => svg("M14.5 5.5 L8 12 l6.5 6.5", false),
  search: () => svg("M11 6 a5 5 0 1 1 0 10 a5 5 0 0 1 0-10 M15.5 15.5 L20 20", false),
  star: (on) => svg("M12 3.4 l2.3 4.8 5.3.7-3.9 3.6.9 5.3 L12 15.4 7.4 17.8 l.9-5.3 L4.4 8.9 l5.3-.7 z", on),
  home: () => svg("M4 11 L12 4 l8 7 V20 h-5 v-6 H9 v6 H4 z", true),
  about: () => svg("M12 4 a8 8 0 1 1 0 16 a8 8 0 0 1 0-16 M12 11 v5 M12 8 h.01", false),
};

function route() {
  const hash = location.hash.replace(/^#\/?/, "");
  if (hash === "" || hash === "home") return { name: "home" };
  if (hash === "about") return { name: "about" };
  if (hash === "settings") return { name: "settings" };
  const raw = hash.split(/[/?#]/)[0].toUpperCase();
  const id = resolveRegimenId(raw);
  if (raw === "F16") location.replace("#/f08");
  if (REGIMENS[id]) return { name: "regimen", id };
  return { name: "missing", id: hash };
}

function render() {
  const current = route();
  const staying = current.name === "regimen" && current.id === openRegimen;
  if (openRegimen && !staying) {
    session[openRegimen] = blankInputs(openRegimen);
    openRegimen = null;
  }
  app.replaceChildren();
  header.replaceChildren();
  dock.replaceChildren();
  let heading = strings.appHeading;
  if (current.name === "home") {
    renderHome();
  } else if (current.name === "about") {
    heading = strings.aboutTitle;
    renderAbout();
  } else if (current.name === "settings") {
    heading = strings.settingsTitle;
    renderSettings();
  } else if (current.name === "regimen") {
    heading = displayTitle(REGIMENS[current.id]);
    renderRegimen(current.id);
  } else {
    heading = strings.notInVersion;
    renderMissing(current.id);
  }
  if (current.name === "regimen") {
    openRegimen = current.id;
    lastRegimenId = current.id;
  }
  document.title = "Kalyx";
}

function reportProblemLink() {
  const title = lastRegimenId && REGIMENS[lastRegimenId] ? displayTitle(REGIMENS[lastRegimenId]) : null;
  const body = [
    `Build: ${BUILD.version} (${BUILD.date})`,
    `Version: ${SPEC.versionStamp}`,
    `Cache: ${BUILD.cache}`,
    `Regimen: ${title ?? "none"}`,
  ].join("\n");
  const href = `mailto:vickn3sh+DoseCheck@gmail.com?subject=${encodeURIComponent("Kalyx problem report")}&body=${encodeURIComponent(body)}`;
  return el("p", { class: "panel-block" }, el("a", { class: "text-link report-problem", href }, "Report a problem"));
}

function drugNames(regimen) {
  return reductionDrugs(regimen).map(([, name]) => name).join(", ");
}

function regimenVisible(regimen) {
  if (homeTab === "favorites" && !starred.has(regimen.id)) return false;
  if (homeTab !== "all" && homeTab !== "favorites" && !homeTabMemberIds(homeTab).includes(regimen.id)) return false;
  const query = homeQuery.trim().toLowerCase();
  if (!query) return true;
  const haystack = [regimen.code, regimen.title, displayTitle(regimen), regimen.indication, regimen.source, drugNames(regimen)]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query);
}

function settingsControl() {
  return el(
    "a",
    { class: "settings-link no-print", href: "#/settings" },
    strings.settingsLink,
  );
}

function renderHome() {
  header.append(searchField(), settingsControl());
  header.className = "header";
  const tabs = el("div", { class: "home-tabs", role: "tablist" });
  const tabLabel = {
    all: strings.tabAll,
    favorites: strings.tabFavorites,
    cervix: strings.tabCervix,
    ovary: strings.tabOvary,
    uterus: strings.tabUterus,
    gtd: strings.tabGtd,
  };
  for (const id of HOME_TAB_IDS) {
    tabs.append(
      el(
        "button",
        {
          type: "button",
          role: "tab",
          "data-home-tab": id,
          "aria-selected": homeTab === id ? "true" : "false",
          onClick: () => selectHomeTab(id),
        },
        tabLabel[id],
      ),
    );
  }
  const homeBits = [
    el("h1", { class: "visually-hidden" }, strings.appHeading),
    tabs,
    el("p", { class: "kicker" }, strings.kicker),
  ];
  if (favoritesLaunchNote) homeBits.push(el("p", { class: "home-note" }, strings.favoritesFallback));
  homeBits.push(el("div", { class: "list", id: "regimen-list" }));
  homeBits.push(
    el("p", { class: "home-note" }, strings.privacy),
    el("p", { class: "home-note" }, el("a", { class: "text-link", href: "#/about" }, strings.aboutLink)),
  );
  app.append(...homeBits);
  paintRegimenList();
  dock.append(tabBar("home"));
}

function searchField() {
  const input = el("input", {
    type: "search",
    autocomplete: "off",
    spellcheck: "false",
    placeholder: strings.searchPlaceholder,
    "aria-label": strings.searchLabel,
    value: homeQuery,
  });
  input.addEventListener("input", () => {
    homeQuery = input.value;
    paintRegimenList();
  });
  requestAnimationFrame(() => fitSearchPlaceholder(input));
  document.fonts?.ready.then(() => fitSearchPlaceholder(input));
  return el("label", { class: "search" }, icon.search(), input);
}

function fitSearchPlaceholder(input) {
  if (!input || input.clientWidth <= 0) return;
  const probe = document.createElement("span");
  probe.textContent = strings.searchPlaceholder;
  const style = getComputedStyle(input);
  probe.style.cssText = `position:absolute;left:-9999px;white-space:nowrap;visibility:hidden;font:${style.font};letter-spacing:${style.letterSpacing}`;
  document.body.append(probe);
  const needed = probe.getBoundingClientRect().width;
  probe.remove();
  input.placeholder = needed > input.clientWidth + 1 ? strings.searchPlaceholderShort : strings.searchPlaceholder;
}

function selectHomeTab(id) {
  favoritesLaunchNote = false;
  homeTab = id;
  for (const button of app.querySelectorAll("[data-home-tab]")) {
    button.setAttribute("aria-selected", button.getAttribute("data-home-tab") === id ? "true" : "false");
  }
  paintRegimenList();
}

function paintRegimenList() {
  const list = document.querySelector("#regimen-list");
  if (!list) return;
  const rows = homeListOrder(REGIMEN_ORDER.map((id) => REGIMENS[id])).filter(regimenVisible);
  list.replaceChildren();
  if (!rows.length) {
    const onFavorites = homeTab === "favorites" && homeQuery.trim() === "";
    list.append(el("p", { class: "empty" }, onFavorites ? strings.noFavorites : strings.noSearch));
    return;
  }
  for (const regimen of rows) {
    const on = starred.has(regimen.id);
    const star = el(
      "button",
      {
        type: "button",
        class: "star",
        "aria-pressed": on ? "true" : "false",
        "aria-label": on ? strings.unstar : strings.star,
        onClick: () => toggleStar(regimen.id),
      },
      icon.star(on),
    );
    list.append(
      el(
        "div",
        { class: "row" },
        el(
          "a",
          { class: "row-link", href: `#/${regimen.id.toLowerCase()}` },
          el("span", { class: "row-title" }, displayTitle(regimen)),
          el("span", { class: "row-desc" }, homeSubtitle(regimen.id)),
          el(
            "span",
            { class: "site-tags" },
            ...siteTagsFor(regimen.id).map(([tab, label]) => el("span", { class: `site-tag site-tag-${tab}` }, label)),
          ),
        ),
        star,
      ),
    );
  }
}

function toggleStar(id) {
  if (starred.has(id)) starred.delete(id);
  else starred.add(id);
  saveFavorites();
  paintRegimenList();
}

function tabBar(current) {
  const bar = el("nav", { class: "tabbar", "aria-label": strings.tabHome });
  bar.append(
    el(
      "a",
      { class: "nav-btn", href: "#/", "aria-current": current === "home" ? "page" : null },
      icon.home(),
      strings.tabHome,
    ),
    kalyxMark(),
    el(
      "a",
      { class: "nav-btn", href: "#/about", "aria-current": current === "about" ? "page" : null },
      icon.about(),
      strings.tabAbout,
    ),
  );
  return bar;
}

function choiceGroup(labelId, options, current, onPick) {
  const group = el("div", { class: "text-size", role: "radiogroup", "aria-labelledby": labelId });
  for (const [value, label] of options) {
    const selected = current === value;
    group.append(
      el(
        "button",
        {
          type: "button",
          role: "radio",
          "aria-checked": selected ? "true" : "false",
          onClick: () => onPick(value),
        },
        label,
      ),
    );
  }
  return group;
}

function renderSettings() {
  header.className = "header";
  header.append(
    el("a", { class: "back no-print", href: "#/", "aria-label": strings.allRegimens }, icon.back()),
    el("div", { class: "header-text" }, el("h1", { class: "header-title" }, strings.settingsTitle)),
  );
  const font = choiceGroup(
    "text-size-label",
    [
      ["small", strings.textSmall],
      ["normal", strings.textNormal],
      ["large", strings.textLarge],
      ["xlarge", strings.textExtra],
    ],
    loadFont(),
    (value) => {
      applyFont(value);
      writePref(FONT_KEY, value);
      render();
    },
  );
  const theme = choiceGroup(
    "theme-label",
    [
      ["light", strings.themeLight],
      ["dark", strings.themeDark],
      ["system", strings.themeSystem],
    ],
    loadTheme(),
    (value) => {
      applyTheme(value);
      writePref(THEME_KEY, value);
      render();
    },
  );
  const opening = choiceGroup(
    "opening-tab-label",
    HOME_TAB_IDS.map((id) => [id, { all: strings.tabAll, favorites: strings.tabFavorites, cervix: strings.tabCervix, ovary: strings.tabOvary, uterus: strings.tabUterus, gtd: strings.tabGtd }[id]]),
    storedOpeningTab(),
    (value) => {
      writePref(TAB_KEY, value);
      render();
    },
  );
  app.append(
    reportProblemLink(),
    el(
      "div",
      { class: "stack settings-panel" },
      el("span", { class: "field-label", id: "text-size-label" }, strings.textSize),
      el("p", { class: "hint" }, strings.textSizeHint),
      font,
    ),
    el(
      "div",
      { class: "stack settings-panel" },
      el("span", { class: "field-label", id: "theme-label" }, strings.themeLabel),
      theme,
    ),
    el(
      "div",
      { class: "stack settings-panel" },
      el("span", { class: "field-label", id: "opening-tab-label" }, strings.openingTab),
      opening,
    ),
  );
  dock.append(tabBar("about"));
}

function renderAbout() {
  header.className = "header header-end";
  header.append(settingsControl());
  const root = el("div", {});
  root.append(
    el("h1", { class: "about-heading" }, strings.aboutTitle),
    el("p", { class: "kicker" }, strings.aboutKicker),
    el("p", { class: "panel-block" }, el("a", { class: "text-link", href: "#/settings" }, strings.settingsTitle)),
    el("p", { class: "stamp" }, SPEC.versionStamp),
    el("p", { class: "lede" }, aboutLede("Kalyx", BUILD.version, SPEC.phase)),
    el("p", { class: "stamp" }, `${BUILD.version} · ${BUILD.date}`),
    reportProblemLink(),
  );
  const formulas = el("div", {});
  FORMULAS.forEach((formula, index) => {
    formulas.append(
      el(
        "div",
        { class: index === 0 ? "formula" : "formula" },
        el("h3", {}, formula.name),
        el("p", { class: "expression" }, formula.expression),
        formatAbout(formula.source) ? el("p", { class: "hint panel-block" }, formatAbout(formula.source)) : null,
        formatAbout(formula.rules) ? el("p", { class: "panel-block" }, formatAbout(formula.rules)) : null,
      ),
    );
  });
  root.append(formulas);

  root.append(el("h2", {}, strings.phaseRegimens));
  for (const id of REGIMEN_ORDER) {
    const regimen = REGIMENS[id];
    const block = el("div", { class: "panel-block" });
    block.append(el("h3", {}, displayTitle(regimen)), el("p", { class: "hint" }, titleCasePrinted(regimen.indication)));
    for (const line of aboutDrugLines(regimen)) block.append(el("p", {}, line));
    root.append(block);
  }

  root.append(el("h2", {}, strings.decidedTitle));
  const decided = el("div", { class: "stack" });
  for (const line of strings.decided) {
    const shown = formatAbout(line);
    if (shown) decided.append(el("p", { class: "quiet" }, shown));
  }
  root.append(decided);

  root.append(el("h2", {}, strings.notInVersionTitle));
  root.append(el("p", { class: "panel-block" }, strings.notInVersionBody));
  app.append(root);
  dock.append(tabBar("about"));
}

function renderMissing(id) {
  header.className = "header";
  header.append(
    el(
      "a",
      { class: "back", href: "#/", "aria-label": strings.allRegimens },
      icon.back(),
    ),
    el("h1", { class: "header-title" }, strings.notInVersion),
  );
  app.append(
    el(
      "p",
      { class: "lede" },
      id ? missingNamed(id) : strings.missingGeneric,
    ),
  );
  dock.append(tabBar("home"));
}

function renderRegimen(id) {
  const regimen = REGIMENS[id];
  header.className = "header";
  header.append(
    el("a", { class: "back no-print", href: "#/", "aria-label": strings.allRegimens }, icon.back()),
    el(
      "div",
      { class: "header-text" },
      el("h1", { class: "header-title" }, displayTitle(regimen)),
    ),
    settingsControl(),
  );

  const subtabs = el("div", { class: "subtabs no-print", role: "tablist" });
  for (const [key, label] of [
    ["calculator", strings.subCalculator],
    ["working", strings.subWorking],
    ["notes", strings.subNotes],
  ]) {
    subtabs.append(
      el(
        "button",
        {
          type: "button",
          role: "tab",
          "data-panel": key,
          "aria-selected": panel[id] === key ? "true" : "false",
          onClick: () => selectPanel(id, key),
        },
        label,
      ),
    );
  }

  const calculator = el("div", {
    id: "panel-calculator",
    class: panel[id] === "calculator" ? "" : "is-hidden",
  });
  const diagnosis = diagnosisText(regimen);
  if (diagnosis) calculator.append(el("p", { class: "subhead" }, diagnosis));
  for (const note of regimen.notes) calculator.append(el("p", { class: "note panel-block" }, note));
  const formGaps = OPEN_ITEMS.filter((item) => item.where === id);
  if (formGaps.length) {
    const gaps = el("div", { class: "stack" });
    for (const item of formGaps) gaps.append(el("p", { class: "gap" }, item.text));
    calculator.append(gaps);
  }
  const instructions = instructionsBox(id, regimen);
  if (instructions) calculator.append(instructions);
  calculator.append(el("div", { class: "alerts", id: "alerts" }));
  calculator.append(fieldsBlock(id, regimen));
  const onForm = referenceBlock(regimen);
  if (onForm) calculator.append(onForm);
  calculator.append(printedFormNote(regimen));

  const working = el("div", {
    id: "panel-working",
    class: panel[id] === "working" ? "" : "is-hidden",
  });
  const notes = el("div", {
    id: "panel-notes",
    class: panel[id] === "notes" ? "" : "is-hidden",
  });
  const refs = referenceBlock(regimen);
  if (refs) notes.append(refs);
  const notesFooter = footer();
  if (notesFooter) notes.append(notesFooter);

  app.append(subtabs, calculator, working, notes);
  dock.append(resultBar(id));
  paintOutcome(id);
}

function printedFormNote(regimen) {
  return el(
    "div",
    { class: "printed-form-note" },
    el("p", { class: "printed-form-label" }, strings.printedFormLabel),
    el("p", { class: "hint ref-line printed-form-title" }, printedFormTitle(regimen)),
  );
}

function aboutDrugLines(regimen) {
  if (regimen.components) {
    return regimen.components.map((component) => {
      if (component.kind === "ecog") {
        return "Cisplatin by ECOG: 0 is 100 mg/m², 1 is 75 mg/m², 2 is 50 mg/m².";
      }
      if (component.kind === "calvert") return carboplatinAbout();
      if (component.kind === "flat") {
        const days = component.days ? `, ${component.days}` : "";
        return `${component.name} ${component.amount} ${component.unit}${days}.`;
      }
      const basis = component.basis || `${component.mgPerM2} mg/m²`;
      const days = component.days ? `, ${component.days}` : "";
      return `${component.name} ${basis}${days}.`;
    });
  }
  const lines = [];
  if (regimen.paclitaxelMgPerM2 != null) {
    lines.push(paclitaxelAbout(regimen.paclitaxelMgPerM2, scheduleLabel(regimen.paclitaxelDays)));
  }
  if (regimen.gemcitabineMgPerM2 != null) {
    lines.push(gemcitabineAbout(regimen.gemcitabineMgPerM2, scheduleLabel(regimen.gemcitabineDays)));
  }
  lines.push(carboplatinAbout());
  return lines;
}

function instructionsBox(id, regimen) {
  if (regimen.defaultAuc == null) return null;
  const open = instructionsOpen[id];
  const body = el(
    "div",
    { class: open ? "instructions-body" : "instructions-body is-hidden", id: "instructions-body" },
    el("p", {}, aucHintFor(id)),
  );
  const toggle = el(
    "button",
    {
      type: "button",
      class: "instructions-toggle",
      "aria-expanded": open ? "true" : "false",
      "aria-controls": "instructions-body",
      onClick: () => {
        instructionsOpen[id] = !instructionsOpen[id];
        body.classList.toggle("is-hidden", !instructionsOpen[id]);
        toggle.setAttribute("aria-expanded", instructionsOpen[id] ? "true" : "false");
      },
    },
    strings.instructions,
  );
  return el("div", { class: "instructions" }, toggle, body);
}

function fieldsBlock(id, regimen) {
  const state = session[id];
  const form = el("form", { class: "stack", autocomplete: "off", novalidate: "true" });
  form.addEventListener("submit", (event) => event.preventDefault());
  if (regimen.inputMode !== "reduction-only") {
    form.append(
      textField(id, "height", strings.labelHeight, strings.unitCm, strings.placeholderHeight, state.heightCm, (value) => {
        state.heightCm = value;
      }),
      textField(id, "weight", strings.labelWeight, strings.unitKg, strings.placeholderWeight, state.weightKg, (value) => {
        state.weightKg = value;
      }),
      textField(id, "age", strings.labelAge, strings.unitYears, strings.placeholderAge, state.ageYears, (value) => {
        state.ageYears = value;
      }),
    );
    if (regimenUsesCrCl(regimen)) {
      form.append(
        textField(
          id,
          "creatinine",
          strings.labelCreatinine,
          strings.unitUmol,
          strings.placeholderCreatinine,
          state.creatinineUmolL,
          (value) => {
            state.creatinineUmolL = value;
          },
        ),
      );
    }
  }

  if (regimen.ecogDoses) {
    const ecogBlock = el("div", {});
    ecogBlock.append(el("span", { class: "field-label", id: "ecog-label" }, "ECOG"));
    const ecogGroup = el("div", { class: "ecog", role: "radiogroup", "aria-labelledby": "ecog-label" });
    for (const value of [0, 1, 2]) {
      const selected = String(state.ecog) === String(value);
      ecogGroup.append(
        el(
          "button",
          {
            type: "button",
            role: "radio",
            "aria-checked": selected ? "true" : "false",
            tabindex: selected ? "0" : "-1",
            onClick: () => setEcog(id, value),
          },
          String(value),
        ),
      );
    }
    ecogBlock.append(ecogGroup);
    ecogBlock.append(el("p", { class: "note" }, regimen.ecogNote));
    form.append(ecogBlock);
  }

  const reduction = el("div", { class: "reduction" });
  reduction.append(
    el("span", { class: "field-label" }, strings.reductionTitle),
    el("span", { class: "hint" }, strings.reductionOff),
    el("p", { class: "note" }, REDUCTION_ORDER_NOTE),
  );
  for (const [key, label] of drugToggles(regimen)) {
    const input = el("input", { type: "checkbox", checked: state.reduce[key] === true });
    input.addEventListener("change", () => {
      state.reduce[key] = input.checked === true;
      paintOutcome(id);
      keepFieldVisible(input);
      revealNextSwitch(input);
    });
    reduction.append(el("label", { class: "switch" }, input, drugToggleLabel(label)));
  }
  form.append(reduction);

  if (regimen.defaultAuc != null) {
    const aucBlock = el("div", { class: "auc-block" });
    aucBlock.append(
      el("span", { class: "field-label", id: "auc-label" }, strings.labelAuc),
      el("span", { class: "hint" }, aucHintFor(id)),
    );
    const aucGroup = el("div", { class: "auc", role: "radiogroup", "aria-labelledby": "auc-label" });
    for (let auc = CONSTANTS.aucMin; auc <= CONSTANTS.aucMax; auc += 1) {
      const selected = state.auc === auc;
      aucGroup.append(
        el(
          "button",
          {
            type: "button",
            role: "radio",
            "aria-checked": selected ? "true" : "false",
            tabindex: selected ? "0" : "-1",
            onClick: () => setAuc(id, auc),
            onKeydown: (event) => onAucKey(id, auc, event),
          },
          String(auc),
        ),
      );
    }
    aucBlock.append(aucGroup);
    form.append(aucBlock);
  }
  return form;
}

function textField(regimenId, fieldId, label, unit, placeholder, value, assign) {
  const order = ["height", "weight", "age", "creatinine"];
  const isLast = fieldId === "creatinine";
  const input = el("input", {
    id: fieldId,
    type: "text",
    inputmode: "decimal",
    enterkeyhint: isLast ? "done" : "next",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
    placeholder,
    value,
  });
  input.addEventListener("input", () => {
    assign(input.value);
    paintOutcome(regimenId);
    keepFieldVisible(input);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const nextId = order[order.indexOf(fieldId) + 1];
    if (nextId) document.getElementById(nextId)?.focus();
    else input.blur();
  });
  input.addEventListener("focus", () => {
    keepFieldVisible(input);
  });
  return el(
    "label",
    { class: "md-field", for: fieldId },
    el("span", { class: "md-label" }, label),
    el("span", { class: "md-control" }, input, el("span", { class: "md-unit" }, unit)),
  );
}

function drugToggles(regimen) {
  return reductionDrugs(regimen);
}

function selectPanel(id, key) {
  panel[id] = key;
  for (const name of ["calculator", "working", "notes"]) {
    document.querySelector(`#panel-${name}`)?.classList.toggle("is-hidden", name !== key);
    const tab = app.querySelector(`[data-panel="${name}"]`);
    if (tab) tab.setAttribute("aria-selected", name === key ? "true" : "false");
  }
}

function setAuc(id, auc) {
  session[id].auc = auc;
  const buttons = [...app.querySelectorAll(".auc button")];
  buttons.forEach((button, index) => {
    const selected = index + 1 === auc;
    button.setAttribute("aria-checked", selected ? "true" : "false");
    button.tabIndex = selected ? 0 : -1;
  });
  paintOutcome(id);
  if (buttons[auc - 1]) keepFieldVisible(buttons[auc - 1]);
}

function onAucKey(id, auc, event) {
  if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(event.key)) return;
  event.preventDefault();
  const direction = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
  let next = auc + direction;
  if (next > CONSTANTS.aucMax) next = CONSTANTS.aucMin;
  if (next < CONSTANTS.aucMin) next = CONSTANTS.aucMax;
  setAuc(id, next);
  app.querySelectorAll(".auc button")[next - 1]?.focus();
}

function setEcog(id, value) {
  session[id].ecog = value;
  const buttons = [...app.querySelectorAll(".ecog button")];
  buttons.forEach((button, index) => {
    const selected = index === value;
    button.setAttribute("aria-checked", selected ? "true" : "false");
    button.tabIndex = selected ? 0 : -1;
  });
  paintOutcome(id);
  if (buttons[value]) keepFieldVisible(buttons[value]);
}

function fieldsReady(id, state) {
  const regimen = REGIMENS[id];
  if (regimen.inputMode === "reduction-only") return true;
  const required = [state.heightCm, state.weightKg, state.ageYears];
  if (regimenUsesCrCl(regimen)) required.push(state.creatinineUmolL);
  const base = required.every((value) => String(value).trim() !== "");
  if (!base) return false;
  if (regimen.ecogDoses && !["0", "1", "2"].includes(String(state.ecog))) return false;
  return true;
}

function newPatient(id) {
  session[id] = blankInputs(id);
  render();
  document.getElementById("height")?.focus();
}

function resultBar(id) {
  const scroller = el(
    "div",
    { class: "result-scroll", role: "status", "aria-live": "polite" },
    el("div", { class: "result-label" }, strings.resultLabel),
    el("div", { class: "result-body", id: "result-body" }, strings.resultPrompt),
  );
  scroller.addEventListener("scroll", () => updateResultCue());
  const wrap = el(
    "div",
    { class: "result-scroll-wrap" },
    scroller,
    el("div", { class: "result-fade", "aria-hidden": "true" }),
  );
  return el(
    "div",
    { class: "resultbar" },
    wrap,
    el("p", { class: "result-more is-hidden" }),
    el(
      "button",
      { type: "button", class: "new-patient", onClick: () => newPatient(id) },
      strings.newPatient,
    ),
  );
}

function updateResultCue() {
  const scroller = document.querySelector(".result-scroll");
  const cue = document.querySelector(".result-more");
  const wrap = document.querySelector(".result-scroll-wrap");
  if (!scroller || !cue || !wrap) return;
  const port = scroller.getBoundingClientRect();
  let hidden = 0;
  for (const line of scroller.querySelectorAll(".result-line, .result-facts, .result-cap, .result-note")) {
    const rect = line.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom > port.bottom + 1) hidden += 1;
  }
  if (hidden > 0) {
    cue.textContent = moreLinesBelow(hidden);
    cue.classList.remove("is-hidden");
    wrap.classList.add("is-overflowing");
  } else {
    cue.classList.add("is-hidden");
    wrap.classList.remove("is-overflowing");
  }
}

function paintOutcome(id) {
  const state = session[id];
  const alerts = document.querySelector("#alerts");
  const working = document.querySelector("#panel-working");
  const body = document.querySelector("#result-body");
  if (!alerts || !working || !body) return;

  for (const input of app.querySelectorAll("input[aria-invalid]")) input.removeAttribute("aria-invalid");

  if (!fieldsReady(id, state)) {
    alerts.replaceChildren();
    working.replaceChildren(el("p", { class: "empty" }, strings.workingEmpty));
    body.replaceChildren(strings.resultPrompt);
    syncDockPadding();
    updateResultCue();
    return;
  }

  const result = checkDose(id, {
    heightCm: state.heightCm,
    weightKg: state.weightKg,
    ageYears: state.ageYears,
    creatinineUmolL: state.creatinineUmolL,
    auc: state.auc,
    ecog: state.ecog,
    reduce: { ...state.reduce },
  });

  if (!result.ok) {
    const list = el("ul", { class: "errors", role: "alert" });
    const fieldIds = { heightCm: "height", weightKg: "weight", ageYears: "age", creatinineUmolL: "creatinine", ecog: "ecog-label" };
    for (const error of result.errors) {
      list.append(el("li", {}, error.message));
      const field = fieldIds[error.field];
      if (field) document.getElementById(field)?.setAttribute("aria-invalid", "true");
    }
    alerts.replaceChildren(list);
    working.replaceChildren(el("p", { class: "empty" }, strings.workingEmpty));
    body.replaceChildren(strings.checkFields);
    syncDockPadding();
    updateResultCue();
    reveal(list);
    return;
  }

  const warnings = el("div", {});
  if (result.aucRangeWarning) {
    warnings.append(el("p", { class: "range-warn", role: "status" }, formatWorkingStep(result.aucRangeWarning)));
  }
  if (result.ageCheckWarning) {
    warnings.append(el("p", { class: "range-warn", role: "status" }, formatWorkingStep(result.ageCheckWarning)));
  }
  if (result.creatinineFlag) {
    warnings.append(el("p", { class: "range-warn", role: "status" }, result.creatinineFlag));
  }
  alerts.replaceChildren(...warnings.childNodes);
  working.replaceChildren(renderResult(result));
  body.replaceChildren(...resultDoseNodes(result));
  if (result.drugs.some((item) => item.reductionApplied && item.calculated)) {
    body.append(el("div", { class: "result-note" }, strings.reductionTitle));
  }
  syncDockPadding();
  updateResultCue();
  requestAnimationFrame(() => updateResultCue());
}

function resultDoseNodes(result) {
  const calculated = result.drugs.filter((item) => item.calculated);
  const nodes = [];
  const facts = resultFactText(result);
  if (facts) nodes.push(el("p", { class: "result-facts" }, facts));
  calculated.forEach((item, index) => {
    const meta = el("span", { class: "result-meta" }, el("span", { class: "result-name" }, item.name));
    const schedule = scheduleLabel(item.days);
    if (schedule) meta.append(el("span", { class: "result-days" }, schedule));
    const tags = doseTagLabels(item);
    if (tags.length) {
      meta.append(
        el(
          "span",
          { class: "result-tags" },
          ...tags.map((label) =>
            el("span", { class: `dose-tag ${label === strings.cappedTag ? "dose-tag-cap" : "dose-tag-reduce"}` }, label),
          ),
        ),
      );
    }
    nodes.push(el("div", { class: "result-line" }, meta, el("span", { class: "result-mg" }, shownDose(item))));
    const next = calculated[index + 1];
    const beforeCarboplatin = !next || next.id === "carboplatin";
    const bsaNote = result.bsa ? capNoteText(result.bsa.warning) : "";
    if (item.id !== "carboplatin" && beforeCarboplatin && bsaNote) {
      nodes.push(el("p", { class: "result-cap", role: "status" }, bsaNote));
    }
    const carboNote = capNoteText(item.capWarning);
    if (carboNote) nodes.push(el("p", { class: "result-cap", role: "status" }, carboNote));
  });
  return nodes;
}

function reveal(node) {
  keepFieldVisible(node);
}

function keepFieldVisible(node) {
  syncDockPadding();
  node.scrollIntoView({ block: "nearest" });
  revealReductionLine();
}

// Keep the "20% dose reduction" heading above the result bar when the field
// in use still fits. Do not shorten the result list to do it.
function revealReductionLine() {
  const label = document.querySelector(".reduction .field-label");
  const bar = document.querySelector(".resultbar");
  if (!label || !bar) return;
  const barTop = bar.getBoundingClientRect().top;
  const overlap = label.getBoundingClientRect().bottom - barTop;
  if (overlap <= 1) return;
  const extra = overlap + 8;
  const headerBottom = document.querySelector(".sticky-top")?.getBoundingClientRect().bottom ?? 0;
  const active = document.activeElement;
  if (active instanceof Element && active !== document.body && active !== document.documentElement) {
    const rect = active.getBoundingClientRect();
    if (rect.top - extra < headerBottom - 1 || rect.bottom - extra > barTop + 1) return;
  }
  window.scrollBy(0, extra);
}

// After a switch is toggled, the row below it can sit under the result bar.
// Move the page just enough to clear that next switch.
function revealNextSwitch(input) {
  const next = input.closest(".switch")?.nextElementSibling;
  if (!next?.classList.contains("switch")) return;
  const bar = document.querySelector(".resultbar");
  if (!bar) return;
  const barTop = bar.getBoundingClientRect().top;
  const rect = next.getBoundingClientRect();
  const overlap = rect.bottom - barTop;
  if (overlap <= 1) return;
  const extra = overlap + 8;
  const headerBottom = document.querySelector(".sticky-top")?.getBoundingClientRect().bottom ?? 0;
  if (rect.top - extra < headerBottom - 1) return;
  window.scrollBy(0, extra);
}

let dockObserver = null;

function syncDockPadding() {
  const column = document.querySelector(".column");
  const dockEl = document.querySelector("#dock");
  if (!column || !dockEl) return;
  const gap = Math.ceil(dockEl.getBoundingClientRect().height) + 12;
  column.style.paddingBottom = `${gap}px`;
  applyDockScrollMargin(gap);
  if (typeof ResizeObserver === "undefined") return;
  if (dockObserver) dockObserver.disconnect();
  dockObserver = new ResizeObserver(() => {
    const next = Math.ceil(dockEl.getBoundingClientRect().height) + 12;
    column.style.paddingBottom = `${next}px`;
    applyDockScrollMargin(next);
  });
  dockObserver.observe(dockEl);
}

function applyDockScrollMargin(gap) {
  const margin = `${gap}px`;
  for (const node of document.querySelectorAll(
    ".md-control input, .auc, .auc button, .ecog, .ecog button, .reduction .switch, .reduction .field-label, .printed-form-note",
  )) {
    node.style.scrollMarginTop = "8rem";
    node.style.scrollMarginBottom = margin;
  }
}

function shownDose(item) {
  const amount = item.finalDoseText != null ? item.finalDoseText : item.finalDoseMg;
  if (item.unit === "units") return `${amount} units`;
  return doseMg(amount);
}

function referenceBlock(regimen) {
  if (!regimen.reference.length) return null;
  const reference = el("section", { class: "stack" });
  for (const line of regimen.reference) reference.append(el("p", { class: "hint ref-line" }, sentenceCasePrinted(line)));
  return reference;
}

function renderResult(result) {
  const root = el("div", {});
  root.append(el("h2", {}, strings.resultTitle));
  const facts = el("dl", { class: "facts" });
  const rows = [];
  if (result.inputs.heightCm != null) rows.push([strings.factHeight, heightFact(result.inputs.heightCm)]);
  if (result.inputs.weightKg != null) rows.push([strings.factWeight, weightFact(result.inputs.weightKg)]);
  if (result.inputs.ageYears != null) rows.push([strings.factAge, ageFact(result.inputs.ageYears)]);
  if (result.inputs.creatinineUmolL != null) {
    rows.push([strings.factCreatinine, creatinineFact(result.inputs.creatinineUmolL)]);
  }
  if (result.inputs.auc != null) rows.push([strings.factAuc, String(result.inputs.auc)]);
  if (result.inputs.ecog != null) rows.push(["ECOG", String(result.inputs.ecog)]);
  if (rows.length) {
    for (const [term, detail] of rows) facts.append(el("dt", {}, term), el("dd", {}, detail));
    root.append(facts);
  }
  if (result.aucRangeWarning) root.append(el("p", { class: "range-warn panel-block" }, result.aucRangeWarning));
  if (result.ageCheckWarning) root.append(el("p", { class: "range-warn panel-block" }, result.ageCheckWarning));
  if (result.creatinineFlag) root.append(el("p", { class: "range-warn panel-block" }, result.creatinineFlag));
  if (result.bsa) root.append(sectionFromSteps(strings.bsaTitle, result.bsa.steps, result.bsa.used, strings.bsaUnit));
  if (result.crcl) {
    const clearance = sectionFromSteps(strings.crclTitle, result.crcl.steps, result.crcl.display, strings.crclUnit);
    if (result.crcl.zeroNote) clearance.append(el("p", { class: "warn panel-block", role: "alert" }, result.crcl.zeroNote));
    root.append(clearance);
  }
  root.append(el("h2", {}, strings.dosesTitle));
  const table = el("table", { class: "doses" });
  table.append(
    el(
      "thead",
      {},
      el("tr", {}, el("th", {}, strings.colDrug), el("th", {}, strings.colBasis), el("th", { class: "num" }, strings.colFinal)),
    ),
  );
  for (const item of calculatedDrugs(result.drugs)) table.append(drugRows(item));
  root.append(table);
  if (result.ruleNotConfirmed.length) {
    const gaps = el("div", {});
    for (const note of result.ruleNotConfirmed) gaps.append(el("p", { class: "gap panel-block" }, note));
    root.append(gaps);
  }
  root.append(
    el(
      "div",
      { class: "stack no-print" },
      el("button", { class: "text-button", type: "button", onClick: () => window.print() }, strings.print),
    ),
  );
  const resultFooter = footer(result);
  if (resultFooter) root.append(resultFooter);
  return root;
}

function sectionFromSteps(title, steps, figure, unit) {
  const section = el("section", {});
  section.append(el("h2", {}, title), el("p", { class: "expression" }, el("strong", {}, figure), ` ${unit}`));
  section.append(stepsBlock(steps));
  return section;
}

function stepsBlock(steps) {
  const wrap = el("div", { class: "working-body" });
  let list = null;
  for (const step of steps) {
    const isWarning = /capped at/i.test(step);
    const isGap = step.startsWith("Rule not confirmed") || step.includes("0.00 m²");
    if (isWarning || isGap) {
      const shown = isWarning ? capNoteText(step) : formatWorkingStep(step);
      if (!shown) continue;
      list = null;
      wrap.append(
        el(
          "p",
          { class: isWarning ? "warn panel-block" : "gap panel-block", role: isWarning ? "alert" : "note" },
          shown,
        ),
      );
      continue;
    }
    if (!list) {
      list = el("ul", { class: "steps" });
      wrap.append(list);
    }
    list.append(el("li", {}, formatWorkingStep(step)));
  }
  return wrap;
}

function drugRows(item) {
  const body = el("tbody", {});
  const finalCell = item.calculated
    ? el("td", { class: "num" }, shownDose(item))
    : el("td", { class: "unconfirmed" });
  const schedule = scheduleLabel(item.days);
  const basisCell = el("td", {}, el("div", {}, item.basis));
  if (schedule) basisCell.append(el("div", { class: "sub" }, schedule));
  body.append(
    el(
      "tr",
      {},
      el("th", { scope: "row" }, item.name),
      basisCell,
      finalCell,
    ),
  );
  const working = el("td", { colspan: "3" });
  working.append(stepsBlock(item.steps));
  if (item.reductionApplied && item.calculated) {
    const fullText = item.fullDoseText != null ? item.fullDoseText : item.fullDoseMg;
    const finalText = item.finalDoseText != null ? item.finalDoseText : item.finalDoseMg;
    working.append(el("p", { class: "panel-block" }, reductionAppliedLine(fullText, finalText, item.unit || "mg")));
  }
  body.append(el("tr", { class: "working" }, working));
  return body;
}

function footer(result) {
  const block = el("footer", { class: "footer" });
  if (result?.regimen.sourceDetail) block.append(el("p", {}, titleCasePrinted(result.regimen.sourceDetail)));
  return block.childElementCount ? block : null;
}

const banner = document.querySelector("#banner");
if (banner) {
  const second = "Verify against the current HPP protocol.";
  const at = strings.banner.indexOf(second);
  banner.replaceChildren();
  if (at < 0) banner.textContent = strings.banner;
  else banner.append(strings.banner.slice(0, at), document.createElement("br"), strings.banner.slice(at));
}

window.addEventListener("hashchange", () => render());
window.addEventListener("resize", () => fitSearchPlaceholder(document.querySelector(".search input")));
render();

function showUpdateBanner(registration) {
  if (document.getElementById("update-banner")) return;
  const button = el("button", { id: "update-banner", class: "update-banner", type: "button" }, strings.updateBanner);
  button.addEventListener("click", () => {
    window.dispatchEvent(new Event("dose-check-update"));
    registration.waiting?.postMessage("skip-waiting");
  });
  document.querySelector(".banner")?.insertAdjacentElement("afterend", button);
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then((registration) => {
        if (registration.waiting && navigator.serviceWorker.controller) showUpdateBanner(registration);
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) showUpdateBanner(registration);
          });
        });
      })
      .catch(() => {});
    let reloadOnControllerChange = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!reloadOnControllerChange) return;
      reloadOnControllerChange = false;
      window.location.reload();
    });
    window.addEventListener("dose-check-update", () => {
      reloadOnControllerChange = true;
    });
  });
}
