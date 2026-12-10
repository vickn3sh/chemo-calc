# Dose Check

**For checking only – verify against the HPP/HSB protocol. Not for prescribing.**

A free static checker for three chemotherapy regimens used by the Gynae-Oncology unit, Obstetrics & Gynaecology, Hospital Pulau Pinang. It checks a dose. It does not prescribe.

It is for checking only until pharmacy or the department signs it off for routine use. The same sentence is on every screen.

It stores no patient data. The calculation runs in the browser. Nothing typed in is written to storage or sent anywhere.

Decisions file: this README, under Formulas and Rule not confirmed. It records Outline v0.3, 10 Dec 2026, and decisions D1–D28. The raw auditor table is `docs/audit_outputs_v3.md`. App version **0.2.0**.

The numbers in the worked examples are test inputs, not clinical recommendations.

## Run it

The site is static. No build step and no dependencies.

```bash
npm test          # node --test
npm start         # serves this folder at http://127.0.0.1:4173
```

Open that address. Refreshing the page clears everything that was typed. After the first load, the app shell works offline (the service worker caches only the app files).

Asset paths, the manifest `start_url` and `scope`, and the service worker registration are relative (`./`). On GitHub Pages they resolve under `/chemo-calc/`. There is no server and no secret. The site is published from the `main` branch by `.github/workflows/pages.yml`.

## Phase 1 regimens

| Code | Regimen | What is calculated | Source |
|---|---|---|---|
| F08 | Paclitaxel (3 hours) / carboplatin, epithelial ovarian carcinoma | Paclitaxel 175 mg/m² on Day 1. Carboplatin on Day 1. | F08 p.1. Outline §5.3, regimen R9. |
| F06 | Dose-dense weekly paclitaxel (1 hour) / 3-weekly carboplatin | Paclitaxel 80 mg/m² on Days 1, 8 and 15. Carboplatin on Day 1 only. | F06 pp.1–2. Outline §5.6, regimen R5. Included because HPP follows HSB protocols (D1). |
| F15 | Gemcitabine / carboplatin, refractory epithelial ovarian cancer, sheet A | Gemcitabine 1000 mg/m² on Day 1. Carboplatin on Day 1. Day 8 is not calculated. | F15 p.1. Outline §5.3, regimen R11. |

Other HPP forms are not in this version. Opening one does not produce a dose.

## Formulas

Every factor below is from Outline v0.3, decisions D1–D24 (10 Dec 2026), or the Phase 1 build instruction in the request that started this repository (10 Dec 2026). That instruction settles two items the outline still marked open: the order of the 20% reduction, and the order of the BSA cap against rounding.

### Body surface area

**BSA (m²) = √(height cm × actual weight kg / 3600)**

- Source: outline §4.1. Printed on F06, F08 and F15. Most forms label the height line in metres; the formula uses centimetres, so the field asks for centimetres (outline §3, field-label conflict Q7d).
- Cap: if the unrounded BSA is above 2.0 m², dosing uses 2.0 m² (D6). A result of exactly 2.0 m² is not a cap.
- Then round to 2 decimal places (D11).
- Order, from the Phase 1 build instruction: calculate, cap, then round. mg/m² doses use that rounded value, not the raw square root.
- The warning, when the cap is hit, states the uncapped BSA and the capped BSA.

Square-root comparison is exact (height × weight compared with 14,400). It does not use a binary float, so a value such as 2.003 m² is capped even though two decimal places would also print 2.00.

### Creatinine clearance

**CrCl (mL/min) = 0.85 × (140 − age) × actual weight kg / (0.81 × creatinine µmol/L)**

- Cockcroft-Gault (D2), the female form printed on F08 (D3, D22). The same printing is on F15.
- The forms print the creatinine unit as mmol/dl. It is read as µmol/L (D3, D22). The screen asks for µmol/L.
- Actual body weight (D9). The BSA cap does not change the weight used here.
- No CrCl cap (D8). No creatinine floor (D10).
- CrCl is not rounded. Outline §4.3 does not state a rounding rule. The exact value is used in Calvert. The screen shows six decimal places so the working can be read; those six places are not what is multiplied.
- F06 prints `1.04 × (140 − age) × weight / creatinine` and “Use GlobalRPH”. Both lines are superseded (D21, D22). F06 uses the formula above.

In integers this is the same expression as `85 × (140 − age) × weight / (81 × creatinine)`, because 0.85 / 0.81 = 85 / 81 exactly. The screen still shows 0.85 and 0.81.

Age has to be from 18 to 139 years before a dose is calculated (D26). Inside that window the clearance stays positive. From age 91 upward, the result shows a yellow Check age warning (D28): Cockcroft-Gault was derived in adults aged about 18–92 and may overestimate clearance in the very elderly. Age 90 has no such warning. The dose is still calculated.

### Carboplatin

**Dose (mg) = AUC × (25 + CrCl)**

- Source: outline §4.4. Printed on F08 and F15. F06 uses Calvert too (D21).
- If that product is above 700 mg, the dose is 700 mg (D7). Exactly 700 mg is not a cap.
- AUC is a whole number from 1 to 7 (D20). The build instruction allows a step of 1.
- The value selected when a regimen opens is the one printed on that form (D25, 10 Dec 2026): **F08 opens on 5, F06 opens on 4, F15 opens on 4**. Any whole number from 1 to 7 can still be chosen.
- Printed ranges, from the forms: F08 AUC 5–7 (F08 p.1 and outline §5.3), F06 AUC 4–6, F15 AUC 4 on Day 1. If the chosen AUC is outside that printed range, the screen shows a yellow warning and still calculates the dose (D27, 10 Dec 2026).

### mg/m² drugs

**Dose (mg) = printed mg/m² × BSA used for dosing**

| Drug | mg/m² | Days | Source |
|---|---|---|---|
| F08 paclitaxel | 175 | Day 1 | F08 p.1. Outline §5.3. |
| F06 paclitaxel | 80 | Days 1, 8 and 15 | F06 pp.1–2. Outline §5.6. Day 8 and Day 15 do not include carboplatin. |
| F15 gemcitabine | 1000 | Day 1 only | F15 p.1. Outline §5.3. |

No further cap is stated for paclitaxel or gemcitabine. The F14 ANC/platelet table does **not** apply to F15 (D12 is F14 only; D19).

### Optional 20% reduction

**Reduced dose = capped dose × 0.8**

- D23. Off unless that drug’s switch is on. One switch per drug.
- Order, from the Phase 1 build instruction, which settles outline open item 1: calculate, apply any cap, multiply by 0.8, then round.
- The result shows the full dose (capped, rounded, reduction off) and the reduced dose.

Reducing before the cap is a different number. For the cap case below, ×0.8 before the cap would round to 688 mg. The checker shows 560 mg.

### Whole milligrams

The final dose is rounded to the nearest whole mg (D24), and rounding is the last step.

An exact 0.5 mg is rounded half up (D24, confirmed 10 Dec 2026). For example, 304.50 mg rounded half up to 305 mg (D24, 10 Dec 2026). A BSA that lands exactly halfway between two 2-decimal values is still marked Rule not confirmed (D11).

## Worked examples

Hand-checked. The same numbers are asserted in `test/engine.test.js`.

### A. No cap — 160 cm, 60 kg, age 60 years, creatinine 80 µmol/L, AUC 5

- BSA = √(160 × 60 / 3600) = √(8/3) = 1.632993… → **1.63 m²**. 9,600 is not above 14,400, so no cap.
- CrCl = 0.85 × 80 × 60 / (0.81 × 80) = 1,700/27 = **62.962963… mL/min**. Not capped.
- Carboplatin = 5 × (25 + 1,700/27) = 11,875/27 = 439.814815… → **440 mg**. Not capped.
- F08 paclitaxel = 175 × 1.63 = 285.25 → **285 mg**.
- F06 paclitaxel = 80 × 1.63 = 130.40 → **130 mg** on Days 1, 8 and 15.
- F15 gemcitabine = 1,000 × 1.63 = **1,630 mg** on Day 1. Day 8 is not calculated.
- The printed F06 formula would give 1.04 × 80 × 60 / 80 = 62.4, then 5 × (25 + 62.4) = 436.2 → 436 mg. This checker shows **440 mg**, not 436.

With both 20% switches on for F08: paclitaxel 285.25 × 0.8 = 228.20 → **228 mg** (full dose 285 mg). Carboplatin 439.814815… × 0.8 = 351.851852… → **352 mg** (full dose 440 mg).

### B. Caps — 175 cm, 110 kg, age 50, creatinine 60 µmol/L, AUC 5

- BSA = √(19,250 / 3600) = 2.312406… → capped, **2.00 m² used**. Warning states 2.312406 m² and 2.00 m².
- CrCl uses 110 kg, not a weight taken from the capped BSA: **173.148148… mL/min**.
- Calvert = 990.740741… mg → capped at **700 mg**. Warning states 990.740741 mg and 700 mg.
- F08 paclitaxel = 175 × 2.00 = **350 mg**.
- F06 paclitaxel = 80 × 2.00 = **160 mg**.
- F15 gemcitabine = 1,000 × 2.00 = **2,000 mg**.
- Carboplatin with 20% on: 700 × 0.8 = **560 mg**. Full dose 700 mg.

### C. Cap order — age 40, weight 70 kg, creatinine 50 µmol/L, height 170 cm

- CrCl = 11,900/81 = **146.913580… mL/min**. BSA is 1.82 m², so the BSA cap is not involved.
- AUC 5 → 69,625/81 = 859.567901… mg → **700 mg**.
- AUC 5 and carboplatin 20% on → **560 mg**, not 688 mg.
- AUC 4 → 687.654321… mg, which is not above 700, → **688 mg**.

### D. BSA around 2.0 m²

| Height | Weight | Unrounded BSA | Cap? | BSA used |
|---|---|---|---|---|
| 180 cm | 80 kg | 2.000000 (exactly 2) | No | 2.00 |
| 170 cm | 85 kg | 2.003469 | Yes | 2.00 |
| 180 cm | 79.7 kg | 1.996246 | No | 2.00 |
| 180 cm | 80.05 kg | 2.000625 | Yes | 2.00 |
| 190 cm | 120 kg | 2.516611 | Yes | 2.00 |

170 cm and 85 kg is the outline’s awkward band (between 2.001 and 2.005). Two-decimal rounding would print 2.00 either way. The cap is still applied, and the warning shows 2.003469 m² against 2.00 m². 180 cm and 79.7 kg rounds up to 2.00 from below and is **not** capped.

### E. Rounding

| Unrounded | Final | Why |
|---|---|---|
| 285.25 mg | 285 mg | nearer to 285 |
| 295.75 mg (BSA 1.69 from 162 cm, 63.5 kg) | 296 mg | nearer to 296 |
| 297.50 mg (BSA 1.70 exactly, from 170 cm and 61.2 kg) | 298 mg | 297.50 mg rounded half up to 298 mg (D24, 10 Dec 2026) |
| 447.102195… mg (age 55, 65 kg, creatinine 90, AUC 5) | 447 mg | nearer to 447 |
| 185.50 mg with 20% on (BSA 1.06 from 150 cm, 27 kg) | 148 mg | 185.50 × 0.8 = 148.40. Rounding first would have made 186 × 0.8 = 148.8 → 149. Full dose shown is 186 mg, and that full dose is the halfway tie. |

### F. Clearance is not floored or capped

Age 50, weight 60 kg, creatinine 20 µmol/L, AUC 5: CrCl = **283.333333… mL/min** (no floor inside the formula, no clearance cap). Calvert = 1,541.666667… mg → **700 mg**. Creatinine 20 µmol/L is the lowest value D26 accepts. A creatinine under 20 is refused before the formula runs, with the message that it looks like mg/dL.

### G. AUC 1–7 on example A

| AUC | Carboplatin |
|---|---|
| 1 | 88 mg |
| 2 | 176 mg |
| 3 | 264 mg |
| 4 | 352 mg |
| 5 | 440 mg |
| 6 | 528 mg |
| 7 | 616 mg |

## Rule not confirmed

These are shown in the app. They are not filled in with a guess.

| Item | What the checker does |
|---|---|
| F15 Day 8 / B sheet was not uploaded (outline §5.3, open item 3). | No Day 8 dose. The row says Rule not confirmed. |
| F15 scan, left margin cut off. | Only readable Day 1 (‘A’) text is used. Nothing in the missing margin is assumed. |
| Halfway rounding of BSA to 2 decimal places (D11). | Still marked Rule not confirmed. Final milligrams are separate: an exact 0.5 mg rounds half up (D24, confirmed). |
| Whether to list premedication and take-home medicines (outline Q19). | Not listed. Not calculated. |
| Printed laboratory “Normal” row. | Not transcribed. Cells are small and the F15 margin is cut off. Outline §4.5 says the row is not a hold or stop threshold. |
| Minimum and maximum for height, weight, age, creatinine. | Decided by D26, 10 Dec 2026. Height 100–220 cm, weight 25–200 kg, age 18–139 years, creatinine 20–1000 µmol/L, inclusive. Outside that window, no dose is calculated. The refusal states the window. Height under 3 cm also says it looks like metres. Creatinine under 20 µmol/L also says it looks like mg/dL. |
| Rounding of CrCl (outline §4.3). | Not a guessed round. The exact clearance is used, and only the final milligram dose is rounded. |

Settled for this build, and no longer shown as open:

- 20% reduction is after the cap, then the dose is rounded (build instruction, 10 Dec 2026; outline open item 1).
- BSA is capped, then rounded to 2 decimal places (same instruction; outline open item 2).
- Default AUC is the printed value for that form (D25): F08 = 5, F06 = 4, F15 = 4.
- Input window (D26): height 100–220 cm, weight 25–200 kg, age 18–139 years, creatinine 20–1000 µmol/L.
- From age 91 upward, a yellow Check age warning is shown and the dose is still calculated (D28). Age 90 has no warning.
- D23, confirmed 10 Dec 2026: when the 20% box is ticked, the reduction always applies, in the order calculate, then cap, then ×0.8, then round.
- D24, confirmed 10 Dec 2026: an exact 0.5 mg is rounded half up.
- AUC outside the printed range warns and still calculates (D27). F08’s printed range in this repo is AUC 5–7.

## Not in the engine

| Decision or request | Where it stands |
|---|---|
| D4, D13 | F03 cisplatin 75 mg/m², and F04 dropped. Not Phase 1. |
| D5 | Dilution and infusion volumes are reference text only. |
| D8 | No AKI flag. No trigger value was given. |
| D12, D19 | F14 blood-count table is F14 only. Not used for F15. |
| D14 | No folinic-acid timing logic. |
| D15 | Flat doses (bleomycin, methotrexate 50 mg, folinic acid, actinomycin-D) are not in Phase 1. |
| D16 | No cycle length and no cycle count. |
| D18 | EMA-CO sheet is not in Phase 1. |

## Privacy

Calculations run in the browser. The page has no name, IC, or patient-id field. Inputs are kept in memory so the screen can show them, including on a printout. They are not written to `localStorage`, `sessionStorage`, cookies, or IndexedDB, and they are not sent anywhere. The service worker caches the app shell only. Clear, or refresh, wipes the numbers.

## Tests

`npm test` runs `test/engine.test.js` against `js/engine.js`. The UI does not do arithmetic. The tests cover the worked examples above, including both caps, the 20% switch, halfway rounding, invalid input, F15 Day 8, and the superseded F06 formula.
