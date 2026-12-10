/**
 * Screen layer only. All arithmetic is in engine.js.
 * Inputs stay in this page's memory. They are not written anywhere.
 */
import {
  CONSTANTS,
  FORMULAS,
  OPEN_ITEMS,
  REGIMENS,
  SPEC,
  REDUCTION_ORDER_NOTE,
  aucRangeWarning,
  checkDose,
} from "./engine.js";

const app = document.querySelector("#app");

const session = {
  F08: blankInputs("F08"),
  F06: blankInputs("F06"),
  F15: blankInputs("F15"),
};

function blankInputs(regimenId) {
  return {
    heightCm: "",
    weightKg: "",
    ageYears: "",
    creatinineUmolL: "",
    auc: REGIMENS[regimenId].defaultAuc,
    reduce: { paclitaxel: false, carboplatin: false, gemcitabine: false },
  };
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === "checked" || key === "disabled") node[key] = Boolean(value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function route() {
  const hash = location.hash.replace(/^#\/?/, "");
  if (hash === "" || hash === "home") return { name: "home" };
  if (hash === "about") return { name: "about" };
  const id = hash.toUpperCase();
  if (REGIMENS[id]) return { name: "regimen", id };
  return { name: "missing", id: hash };
}

function render(options = {}) {
  const current = route();
  app.replaceChildren();
  let heading = "Dose Check";
  let view = null;
  if (current.name === "home") view = renderHome();
  else if (current.name === "about") {
    heading = "About the formulas";
    view = renderAbout();
  } else if (current.name === "regimen") {
    heading = `${REGIMENS[current.id].code} — ${REGIMENS[current.id].title}`;
    view = renderRegimen(current.id);
  } else {
    heading = "Not in this version";
    view = renderMissing(current.id);
  }
  document.title = `${heading} — HPP Gynae-Oncology`;
  app.append(view);
  if (options.focus === "height") {
    app.querySelector("#height")?.focus();
  } else if (options.focus !== "keep") {
    const h1 = app.querySelector("h1");
    if (h1) {
      h1.setAttribute("tabindex", "-1");
      h1.focus();
    }
  }
}

function renderHome() {
  const root = el("div", {});
  root.append(
    el("p", { class: "kicker" }, "Gynae-Oncology · O&G · Hospital Pulau Pinang"),
    el("h1", {}, "Dose Check"),
    el(
      "p",
      { class: "lede" },
      "A checking calculator for three chemotherapy regimens. It does not prescribe.",
    ),
    el("p", { class: "stamp" }, `${SPEC.phase} · ${SPEC.versionStamp}`),
    el(
      "p",
      { class: "quiet" },
      "What you type stays on this open page only. Refreshing clears it. Nothing is saved or sent.",
    ),
  );
  const list = el("div", { class: "regimen-list" });
  for (const regimen of Object.values(REGIMENS)) {
    list.append(
      el(
        "a",
        { class: "regimen", href: `#/${regimen.id.toLowerCase()}` },
        el("span", { class: "code" }, regimen.code),
        el("span", { class: "regimen-title" }, regimen.title),
        el("span", { class: "regimen-sub" }, `${regimen.indication} · ${regimen.source}`),
      ),
    );
  }
  root.append(
    el("h2", { class: "panel" }, "Choose a regimen"),
    list,
    el(
      "p",
      { class: "quiet" },
      "Phase 1 has these three forms. Other HPP regimens are not in this version, and no dose is calculated for them.",
    ),
    el("p", { class: "quiet" }, el("a", { class: "text-link", href: "#/about" }, "Formulas, sources and open rules")),
  );
  return root;
}

function renderAbout() {
  const root = el("div", {});
  root.append(
    el("a", { class: "back", href: "#/" }, "All regimens"),
    el("p", { class: "kicker" }, SPEC.versionStamp),
    el("h1", {}, "Formulas and sources"),
    el(
      "p",
      { class: "lede" },
      `${SPEC.appName} ${SPEC.appVersion}, ${SPEC.phase}. Department of Obstetrics & Gynaecology, Hospital Pulau Pinang. Every figure below is from Outline v0.3 or a decision cited with it.`,
    ),
  );
  const formulas = el("div", { class: "card" });
  FORMULAS.forEach((formula, index) => {
    formulas.append(
      el(
        "div",
        { class: index === 0 ? "" : "formula" },
        el("h3", {}, formula.name),
        el("p", { class: "expression" }, formula.expression),
        el("p", { class: "hint" }, formula.source),
        el("p", {}, formula.rules),
      ),
    );
  });
  root.append(formulas);

  root.append(el("h2", { class: "panel" }, "Phase 1 regimens"));
  const regimens = el("div", { class: "stack" });
  for (const regimen of Object.values(REGIMENS)) {
    const block = el("div", {});
    block.append(el("h3", {}, `${regimen.code} · ${regimen.title}`), el("p", { class: "hint" }, regimen.sourceDetail));
    if (regimen.paclitaxelMgPerM2 != null) {
      block.append(el("p", {}, `Paclitaxel ${regimen.paclitaxelMgPerM2} mg/m², ${regimen.paclitaxelDays}.`));
    }
    if (regimen.gemcitabineMgPerM2 != null) {
      block.append(el("p", {}, `Gemcitabine ${regimen.gemcitabineMgPerM2} mg/m², ${regimen.gemcitabineDays}.`));
    }
    block.append(
      el(
        "p",
        {},
        `Carboplatin, ${regimen.carboplatinDays}. Printed AUC range, reference only: ${regimen.printedAuc}.`,
      ),
    );
    regimens.append(block);
  }
  root.append(regimens);

  root.append(el("h2", { class: "panel" }, "Not confirmed"));
  const gaps = el("div", { class: "block-list" });
  for (const item of OPEN_ITEMS) gaps.append(el("p", { class: "gap" }, item.text));
  root.append(gaps);

  root.append(el("h2", { class: "panel" }, "Decided for this build"));
  root.append(
    el(
      "p",
      { class: "quiet" },
      "Outline open item 2, BSA rounding against the cap, is settled for this build: cap the unrounded BSA at 2.0 m², then round to 2 decimal places.",
    ),
    el(
      "p",
      { class: "quiet" },
      "D23, confirmed 10 Dec 2026: when the 20% box is ticked, the reduction always applies, in the order calculate, then cap, then ×0.8, then round.",
    ),
    el(
      "p",
      { class: "quiet" },
      "D24, confirmed 10 Dec 2026: an exact 0.5 mg is rounded half up. For example, 304.50 mg rounded half up to 305 mg (D24, 10 Dec 2026).",
    ),
    el(
      "p",
      { class: "quiet" },
      "D25, 10 Dec 2026: the AUC selected on opening a regimen is the value printed on that form. F08 opens on 5. F06 and F15 open on 4. Any whole number from 1 to 7 can still be chosen.",
    ),
    el(
      "p",
      { class: "quiet" },
      "D26, 10 Dec 2026: height 100–220 cm, weight 25–200 kg, age 18–139 years, and creatinine 20–1000 µmol/L, inclusive. Outside that window, no dose is calculated. A height under 3 cm is reported as metres. A creatinine under 20 µmol/L is reported as mg/dL.",
    ),
    el(
      "p",
      { class: "quiet" },
      "D27, 10 Dec 2026: if the chosen AUC is outside the range printed on that form, a yellow warning is shown and the dose is still calculated. F08 prints AUC 5–7. F06 prints AUC 4–6. F15 prints AUC 4 on Day 1.",
    ),
    el(
      "p",
      { class: "quiet" },
      "D28, 10 Dec 2026: when age is over 90, a yellow Check age warning is shown and the dose is still calculated. Age 90 has no warning. Cockcroft-Gault was derived in adults aged about 18–92 and may overestimate clearance in the very elderly.",
    ),
  );

  root.append(el("h2", { class: "panel" }, "Not in this version"));
  root.append(
    el(
      "p",
      {},
      "No AKI flag, no cycle counter, no folinic-acid timing, and no F14 blood-count table. Phase 2 regimens are not calculated. Dilution volumes are reference text only.",
    ),
  );
  root.append(footer());
  return root;
}

function renderMissing(id) {
  return el(
    "div",
    {},
    el("a", { class: "back", href: "#/" }, "All regimens"),
    el("h1", {}, "Not in this version"),
    el(
      "p",
      { class: "lede" },
      id
        ? `${id.toUpperCase()} is not in Phase 1. No dose is calculated.`
        : "That page is not in this checker. No dose is calculated.",
    ),
  );
}

function drugToggles(regimen) {
  const rows = [];
  if (regimen.paclitaxelMgPerM2 != null) rows.push(["paclitaxel", "Paclitaxel"]);
  if (regimen.gemcitabineMgPerM2 != null) rows.push(["gemcitabine", "Gemcitabine"]);
  rows.push(["carboplatin", "Carboplatin"]);
  return rows;
}

function renderRegimen(id) {
  const regimen = REGIMENS[id];
  const state = session[id];
  const root = el("div", {});
  root.append(
    el("a", { class: "back no-print", href: "#/" }, "All regimens"),
    el("p", { class: "kicker" }, `${regimen.code} · ${regimen.source}`),
    el("h1", {}, regimen.title),
    el("p", { class: "subhead" }, regimen.indication),
    el("p", { class: "stamp" }, SPEC.versionStamp),
  );

  for (const note of regimen.notes) root.append(el("p", { class: "note", style: null }, note));
  const formGaps = OPEN_ITEMS.filter((item) => item.where === id);
  if (formGaps.length) {
    const gaps = el("div", { class: "block-list no-print" });
    for (const item of formGaps) gaps.append(el("p", { class: "gap" }, item.text));
    root.append(gaps);
  }

  const form = el("form", { class: "card no-print", autocomplete: "off", novalidate: "true" });
  const fields = el("div", { class: "stack" });
  const errors = el("div", { id: "errors" });
  fields.append(errors);
  fields.append(
    field({
      id: "height",
      label: "Height (cm)",
      hint: "Enter centimetres, not metres. 160 cm is entered as 160. The forms often label this line in metres.",
      value: state.heightCm,
      onInput: (event) => {
        state.heightCm = event.target.value;
        clearResults();
      },
    }),
    field({
      id: "weight",
      label: "Weight (kg)",
      hint: "Actual body weight. It is used for BSA and for creatinine clearance.",
      value: state.weightKg,
      onInput: (event) => {
        state.weightKg = event.target.value;
        clearResults();
      },
    }),
    field({
      id: "age",
      label: "Age (years)",
      hint: "Used only for creatinine clearance.",
      value: state.ageYears,
      onInput: (event) => {
        state.ageYears = event.target.value;
        clearResults();
      },
    }),
    field({
      id: "creatinine",
      label: "Serum creatinine (µmol/L)",
      hint: "The forms print mmol/dl. Enter the laboratory value in µmol/L.",
      value: state.creatinineUmolL,
      onInput: (event) => {
        state.creatinineUmolL = event.target.value;
        clearResults();
      },
    }),
  );

  const aucBlock = el("div", { class: "stack" });
  aucBlock.append(
    el("span", { class: "field" }, "Carboplatin AUC"),
    el(
      "span",
      { class: "hint" },
      `Printed on this form: ${regimen.printedAuc}. That range is reference only. ${regimen.defaultAuc} is selected unless you choose another whole number from 1 to 7.`,
    ),
  );
  const aucGroup = el("div", {
    class: "auc",
    role: "radiogroup",
    "aria-label": "Carboplatin AUC",
  });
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
  const aucNote = el("div", { id: "auc-range-note" });
  const openingWarning = aucRangeWarning(id, state.auc);
  if (openingWarning) aucNote.append(el("p", { class: "range-warn", role: "status" }, openingWarning));
  aucBlock.append(aucNote);
  fields.append(aucBlock);

  const reduction = el("div", { class: "stack" });
  reduction.append(
    el("span", { class: "field" }, "20% dose reduction"),
    el("span", { class: "hint" }, "Off unless you switch it on."),
    el("p", { class: "note" }, REDUCTION_ORDER_NOTE),
  );
  for (const [key, label] of drugToggles(regimen)) {
    const input = el("input", { type: "checkbox", checked: state.reduce[key] === true });
    input.addEventListener("change", () => {
      state.reduce[key] = input.checked === true;
      clearResults();
    });
    reduction.append(el("label", { class: "switch" }, input, `${label}, 20%`));
  }
  fields.append(reduction);

  fields.append(
    el(
      "p",
      { class: "hint" },
      "Accepted window (D26): height 100–220 cm, weight 25–200 kg, age 18–139 years, creatinine 20–1000 µmol/L. Outside that window, no dose is calculated.",
    ),
  );
  fields.append(
    el(
      "div",
      { class: "button-row" },
      el("button", { class: "primary", type: "submit" }, "Calculate doses"),
      el(
        "button",
        {
          class: "secondary",
          type: "button",
          onClick: () => {
            session[id] = blankInputs(id);
            render({ focus: "height" });
          },
        },
        "Clear",
      ),
    ),
  );
  form.append(fields);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    showResult(id);
  });
  root.append(form);

  const reference = el("section", { class: "panel" });
  reference.append(el("h2", {}, "Reference only"));
  reference.append(
    el(
      "p",
      { class: "hint" },
      "These lines are copied from the form. They are not used in the dose.",
    ),
  );
  const refList = el("ul", { class: "ref-list" });
  for (const line of regimen.reference) refList.append(el("li", {}, line));
  reference.append(refList);
  reference.append(
    el(
      "p",
      { class: "gap", style: null },
      OPEN_ITEMS.find((item) => item.id === "supportive-care").text,
    ),
  );
  root.append(reference);
  root.append(el("div", { id: "results" }));
  return root;
}

function field({ id, label, hint, value, onInput }) {
  return el(
    "label",
    { class: "field", for: id },
    label,
    el("span", { class: "hint" }, hint),
    el("input", {
      id,
      type: "text",
      inputmode: "decimal",
      autocomplete: "off",
      autocapitalize: "off",
      spellcheck: "false",
      value,
      onInput,
    }),
  );
}

function refreshAucNote(id) {
  const note = document.querySelector("#auc-range-note");
  if (!note) return;
  const warning = aucRangeWarning(id, session[id].auc);
  note.replaceChildren();
  if (warning) note.append(el("p", { class: "range-warn", role: "status" }, warning));
}

function setAuc(id, auc) {
  session[id].auc = auc;
  const group = app.querySelector(".auc");
  if (!group) return;
  const buttons = [...group.querySelectorAll("button")];
  buttons.forEach((button, index) => {
    const value = index + 1;
    const selected = value === auc;
    button.setAttribute("aria-checked", selected ? "true" : "false");
    button.tabIndex = selected ? 0 : -1;
  });
  clearResults();
  refreshAucNote(id);
}

function onAucKey(id, auc, event) {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "ArrowDown" && event.key !== "ArrowUp") {
    return;
  }
  event.preventDefault();
  const direction = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
  let next = auc + direction;
  if (next > CONSTANTS.aucMax) next = CONSTANTS.aucMin;
  if (next < CONSTANTS.aucMin) next = CONSTANTS.aucMax;
  setAuc(id, next);
  const buttons = [...app.querySelectorAll(".auc button")];
  buttons[next - 1]?.focus();
}

function clearResults() {
  const slot = document.querySelector("#results");
  const errors = document.querySelector("#errors");
  if (slot) slot.replaceChildren();
  if (errors) errors.replaceChildren();
  for (const input of app.querySelectorAll("input[aria-invalid]")) {
    input.removeAttribute("aria-invalid");
  }
}

function showResult(id) {
  const state = session[id];
  const result = checkDose(id, {
    heightCm: state.heightCm,
    weightKg: state.weightKg,
    ageYears: state.ageYears,
    creatinineUmolL: state.creatinineUmolL,
    auc: state.auc,
    reduce: { ...state.reduce },
  });
  const errors = document.querySelector("#errors");
  const slot = document.querySelector("#results");
  errors.replaceChildren();
  slot.replaceChildren();
  for (const input of app.querySelectorAll("input[aria-invalid]")) input.removeAttribute("aria-invalid");

  if (!result.ok) {
    const list = el("ul", { class: "errors", role: "alert" });
    const fieldIds = {
      heightCm: "height",
      weightKg: "weight",
      ageYears: "age",
      creatinineUmolL: "creatinine",
    };
    for (const error of result.errors) {
      list.append(el("li", {}, error.message));
      const field = fieldIds[error.field];
      if (field) document.getElementById(field)?.setAttribute("aria-invalid", "true");
    }
    errors.append(list);
    list.tabIndex = -1;
    list.focus({ preventScroll: true });
    errors.scrollIntoView({ block: "start" });
    return;
  }

  slot.append(renderResult(result));
  slot.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderResult(result) {
  const root = el("div", {});
  root.append(el("h2", { class: "panel" }, "Result for checking"));

  const facts = el("dl", { class: "facts" });
  const rows = [
    ["Height", `${result.inputs.heightCm} cm`],
    ["Weight", `${result.inputs.weightKg} kg, actual`],
    ["Age", `${result.inputs.ageYears} years`],
    ["Creatinine", `${result.inputs.creatinineUmolL} µmol/L`],
    ["AUC used", `${result.inputs.auc}`],
    ["Printed AUC", `${result.regimen.printedAuc}, reference only`],
  ];
  for (const [term, detail] of rows) {
    facts.append(el("dt", {}, term), el("dd", {}, detail));
  }
  root.append(facts);
  if (result.aucRangeWarning) {
    root.append(el("p", { class: "range-warn", role: "status" }, result.aucRangeWarning));
  }
  if (result.ageCheckWarning) {
    root.append(el("p", { class: "range-warn", role: "status" }, result.ageCheckWarning));
  }

  root.append(sectionFromSteps("Body surface area", result.bsa.steps, result.bsa.used, "m² used"));
  const clearance = sectionFromSteps("Creatinine clearance", result.crcl.steps, result.crcl.display, "mL/min");
  if (result.crcl.zeroNote) clearance.append(el("p", { class: "warn", role: "alert" }, result.crcl.zeroNote));
  root.append(clearance);

  root.append(el("h2", { class: "panel" }, "Doses"));
  const table = el("table", { class: "doses" });
  table.append(
    el(
      "thead",
      {},
      el(
        "tr",
        {},
        el("th", {}, "Drug"),
        el("th", {}, "Basis"),
        el("th", { class: "num" }, "Final"),
      ),
    ),
  );
  for (const item of result.drugs) table.append(drugRows(item));
  root.append(table);

  if (result.ruleNotConfirmed.length) {
    const gaps = el("div", { class: "block-list panel" });
    gaps.append(el("h2", {}, "Rule not confirmed"));
    for (const note of result.ruleNotConfirmed) gaps.append(el("p", { class: "gap" }, note));
    root.append(gaps);
  }

  root.append(
    el(
      "div",
      { class: "button-row no-print" },
      el("button", { class: "secondary", type: "button", onClick: () => window.print() }, "Print this check"),
    ),
  );
  root.append(footer(result));
  return root;
}

function sectionFromSteps(title, steps, figure, unit) {
  const section = el("section", { class: "panel" });
  section.append(
    el("h2", {}, title),
    el("p", { class: "expression" }, el("strong", {}, figure), ` ${unit}`),
  );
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
      list = null;
      wrap.append(el("p", { class: isWarning ? "warn" : "gap", role: isWarning ? "alert" : "note" }, step));
      continue;
    }
    if (!list) {
      list = el("ul", { class: "steps" });
      wrap.append(list);
    }
    list.append(el("li", {}, step));
  }
  return wrap;
}

function drugRows(item) {
  const body = el("tbody", {});
  const finalCell = item.calculated
    ? el("td", { class: "num" }, `${item.finalDoseMg} mg`)
    : el("td", { class: "unconfirmed" }, "No dose");
  body.append(
    el(
      "tr",
      {},
      el("th", { scope: "row" }, item.name),
      el("td", {}, el("div", {}, item.basis), el("div", { class: "sub" }, item.days)),
      finalCell,
    ),
  );
  const working = el("td", { colspan: "3" });
  working.append(stepsBlock(item.steps));
  if (item.reductionApplied && item.calculated) {
    working.append(
      el(
        "p",
        {},
        `Full dose ${item.fullDoseMg} mg. 20% dose reduction applied. Final dose for checking: ${item.finalDoseMg} mg.`,
      ),
    );
  }
  body.append(el("tr", { class: "working" }, working));
  return body;
}

function footer(result) {
  const block = el("footer", { class: "footer" });
  if (result) block.append(el("p", {}, result.regimen.sourceDetail));
  block.append(
    el("p", {}, `${SPEC.appName} ${SPEC.appVersion} · ${SPEC.phase} · ${SPEC.versionStamp}`),
    el(
      "p",
      { class: "repeat" },
      "For checking only – verify against the HPP/HSB protocol. Not for prescribing.",
    ),
  );
  return block;
}

window.addEventListener("hashchange", () => render());
render();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
