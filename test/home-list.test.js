import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { F06_IN_OVARY, HOME_TAB_IDS, homeListOrder, homeSubtitle, homeTabMemberIds, listedOnHomeTab, normalizeFavoriteIds, resolveRegimenId, siteTagsFor } from "../js/display.js";
import { REGIMEN_ORDER, REGIMENS } from "../js/engine.js";
import { aboutLede, strings } from "../js/strings.js";

const HOME_ORDER = [
  "F08",
  "F15",
  "F06",
  "F09",
  "F07",
  "F01",
  "F02",
  "F13",
  "F17",
  "F14",
  "F12",
  "F05",
  "F03",
  "F04",
];

test("the home list pins three regimens, then A-Z", () => {
  const ordered = homeListOrder(REGIMEN_ORDER.map((id) => REGIMENS[id]));
  assert.deepEqual(
    ordered.map((regimen) => regimen.id),
    HOME_ORDER,
  );
  const titles = ordered.map((regimen) => regimen.title);
  const cisplatin75 = titles.findIndex((title) => title.includes("Cisplatin 75"));
  const cisplatin100 = titles.findIndex((title) => title.includes("Cisplatin 100"));
  assert.ok(cisplatin75 >= 0 && cisplatin75 < cisplatin100);
  assert.equal(new Set(ordered.map((regimen) => regimen.id)).size, 14);
});

test("home tabs list the clinician groups in A-Z order", () => {
  assert.deepEqual(HOME_TAB_IDS, ["all", "favorites", "cervix", "ovary", "uterus", "gtd"]);
  assert.equal(F06_IN_OVARY, true);
  assert.equal(homeTabMemberIds("ovary").includes("F06"), true);
  const regimens = REGIMEN_ORDER.map((id) => REGIMENS[id]);
  const ids = (tab, starred = new Set()) => listedOnHomeTab(regimens, tab, starred).map((regimen) => regimen.id);
  assert.deepEqual(ids("all"), HOME_ORDER);
  assert.deepEqual(ids("cervix"), ["F01", "F05", "F03", "F04"]);
  assert.deepEqual(ids("ovary"), ["F08", "F15", "F06", "F09", "F07", "F14"]);
  assert.deepEqual(ids("uterus"), ["F08", "F02"]);
  assert.deepEqual(ids("gtd"), ["F13", "F17", "F12"]);
  assert.equal(ids("ovary").length, 6);
  assert.equal(ids("all").includes("F06"), true);
});

test("favorites uses the existing star set and is empty until a regimen is starred", () => {
  const regimens = REGIMEN_ORDER.map((id) => REGIMENS[id]);
  assert.deepEqual(listedOnHomeTab(regimens, "favorites", new Set()), []);
  assert.deepEqual(
    listedOnHomeTab(regimens, "favorites", new Set(["F08", "F01"])).map((regimen) => regimen.id),
    ["F08", "F01"],
  );
  assert.equal(strings.noFavorites, "No starred regimens.");
  assert.equal(strings.star, "Star this regimen");
});

test("favorite ids drop unknown values and map f16 onto F08 once", () => {
  const known = (id) => ["F08", "F01", "F15", "F06"].includes(id);
  assert.deepEqual(normalizeFavoriteIds(["f16", "nope", "F08", "F01", "F16", 12], known), ["F08", "F01"]);
  assert.deepEqual(normalizeFavoriteIds("F08", known), []);
  assert.deepEqual(normalizeFavoriteIds(null, known), []);
});

test("an F16 id resolves to the merged Paclitaxel / Carboplatin regimen", () => {
  assert.equal(resolveRegimenId("F16"), "F08");
  assert.equal(resolveRegimenId("F08"), "F08");
  assert.equal(resolveRegimenId("F06"), "F06");
});

test("home-list subtitles match the approved sentence-case lines", () => {
  const approved = {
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
  assert.deepEqual(Object.keys(approved).sort(), REGIMEN_ORDER.slice().sort());
  for (const id of REGIMEN_ORDER) assert.equal(homeSubtitle(id), approved[id], id);
  assert.deepEqual(siteTagsFor("F08"), [
    ["ovary", "Ovary"],
    ["uterus", "Uterus"],
  ]);
});

test("home tab labels have no counts", () => {
  assert.deepEqual(
    [strings.tabAll, strings.tabFavorites, strings.tabCervix, strings.tabOvary, strings.tabUterus, strings.tabGtd],
    ["All", "Favorites", "Cervix", "Ovary", "Uterus", "GTD"],
  );
  const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.equal(app.includes("tabCount"), false);
  assert.match(app, /tabLabel\[id\],/);
});

test("the About line is Department of O&G", () => {
  assert.equal(strings.aboutKicker, "Department of O&G");
  const lede = aboutLede("Dose Check", "0.3.0", "Phase 2");
  assert.equal(lede.includes("Department of O&G"), true);
  assert.equal(lede.includes("Obstetrics"), false);
});

test("no visible title contains an F-code prefix", () => {
  const app = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const prefix = /(?:^|\s)F\d{2}\s*·/;
  assert.equal(prefix.test(app), false);
  assert.equal(app.includes("${regimen.code} · ${regimen.title}"), false);
  for (const regimen of Object.values(REGIMENS)) {
    assert.equal(prefix.test(regimen.title), false, regimen.id);
    assert.equal(/^F\d{2}\b/.test(regimen.title), false, regimen.id);
  }
});
