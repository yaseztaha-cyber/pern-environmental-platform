# Virtual-Sensor Estimator Benchmark — Supervised-Selection Report

Run: `vsbenchmark-2026-10-27-p1.0.0` · Protocol: **1.0.0** (`PROTOCOL.md`, frozen pre-scoring; §10 pre-registers the verdict class)
Generated: 2026-10-27T21:55:46.935Z

## 1. Verdict (pre-registered class)

**INSUFFICIENT REFERENCE DATA — NOT SAFE TO CLAIM VALIDATION**

Across all six reference-keyed targets (vco2, vpm25, vdo, vph, vnh3, vtb), policy-eligible paired evidence totals 0 samples (gates: none@0, none@0, none@0, none@0, none@0, none@0). Simulated rows and demo_readings are excluded (FABRICATED_TARGETS hard rejection); unknown-provenance legacy rows are INVALID_PROVENANCE for validation claims and counted informationally only. The reward/acceptance gates (reward-v1.0.0) were never reached — no supervised candidate exists to score. No subject may be labeled validated; metric columns are null at gate none (protocol §6).

## 2. Scope

**21 single-target estimators + 10 composite indices = 31 audited subjects**
(full audit: `virtual_sensor_inventory.json`). This is NOT reinforcement
learning — the reward-and-penalty framework (reward-v1.0.0) is
supervised candidate-selection machinery; it was FROZEN and exercised in unit
fixtures only. No supervised candidate retuning any estimator exists, so no
candidate-vs-baseline comparison occurs in this report.

## 3. Data reality (`dataset_manifest.json`)

| pool | provenance | rows |
|------|------------|------|
| sensor_readings | unknown | 20 |
| device_readings | unknown | 88 |
| device_readings | forecast | 2 |
| demo_readings | simulated | 20 |

Policy (§4): only verifiable ingestion provenance is eligible to pair.
`demo_readings` (F-05 isolated demo dataset) and `provenance='simulated'` rows
are excluded entirely — a **FABRICATED_TARGETS hard rejection**, never a
penalty. `provenance='unknown'` legacy rows are **informational only**
(**INVALID_PROVENANCE** for validation claims).

## 4. Paired evidence per reference-keyed target

Mask-and-recompute runs the REAL served code (`validation.ts` → `ESTIMATE_REAL_KEY`)
over the policy-eligible rows only; the target key is deleted before the
estimator runs (leakage mask).

| estimator | gate | n eligible | metrics emitted |
|-----------|------|------------|-----------------|
| vco2 (CO₂) | none | 0 | null (none) |
| vpm25 (PM2.5 (est.)) | none | 0 | null (none) |
| vdo (Dissolved Oxygen) | none | 0 | null (none) |
| vph (pH) | none | 0 | null (none) |
| vnh3 (NH₃ Fraction (of TAN)) | none | 0 | null (none) |
| vtb (Turbidity) | none | 0 | null (none) |

Per §6: gate `none` ⇒ metric columns NULL — never fabricated zeros.

## 5. Formula-audit checks (MATH verification only — independent re-implementations)

10 pass / 11 checks — Formula-level MATH verification only. The vdp constant-family difference is REPORTED per §8 (not a fail). No field data involved.

| result | check | note |
|--------|-------|------|
| PASS | vhi Rothfusz anchor 30°C/70% vs independent °F implementation | Anchor math verification — NOT field validation. |
| PASS | vat BOM/Steadman (wind=0) at 25°C/60% | Independent recompute of the published form. |
| REPORTED | vdp vs Alduchov–Eskridge 1951 family (a=17.625, b=243.04) | Code keeps the older family (a=17.27, b=237.7). Difference at 25°C/50% = 0.058 °C — the documented known-defect in ESTIMATOR_AUDIT.vdp; REPORTED per §8, intentionally not a hard gate. |
| PASS | vah vapor-density recompute at 25°C/50% | Same-form recompute: ρw = 2.1674·e_Pa/(273.15+T) with e_Pa = 100·e_hPa (unit basis pinned to pascals). |
| PASS | vcb 125·(T−Td) same-form at 30°C/40% | Same-form recompute of the ICAO lapse approximation. |
| PASS | vnh3 Emerson exact pKa at 0°C pH 8 | Exact 0.09018 + 2729.92/T_K — locks OUT the old linearized pKa (9.25 − 0.0025·(T−25)). |
| PASS | vnh3 Emerson exact pKa at 10°C pH 7.5 | Exact 0.09018 + 2729.92/T_K — locks OUT the old linearized pKa (9.25 − 0.0025·(T−25)). |
| PASS | vnh3 Emerson exact pKa at 20°C pH 8.5 | Exact 0.09018 + 2729.92/T_K — locks OUT the old linearized pKa (9.25 − 0.0025·(T−25)). |
| PASS | vnh3 Emerson exact pKa at 25°C pH 9.2464 | Exact 0.09018 + 2729.92/T_K — locks OUT the old linearized pKa (9.25 − 0.0025·(T−25)). |
| PASS | vppfd factor 0.0185 at 100 klux (≈2000 µmol/m²/s full-sun anchor) | 1850 µmol/m²/s expected at daylight 100 klux — within ~8 % of the ~2000 µmol full-sun anchor; LED/grow spectra documented as invalidating. |
| PASS | vsolar factor 0.0079 at 100 klux | Constant-luminous-efficacy conversion (119 lm/W daylight anchor); spectrum/geometry drift documented. |

The `vdp` row is a DOCUMENTED constant-family difference (code a=17.27/b=237.7
vs A&E 1996 a=17.625/b=243.04) — recorded as a known defect in
`ESTIMATOR_AUDIT.vdp` and deliberately not swapped; it is REPORTED here, not
failed.

## 6. Statuses and decisions (21 estimators)

Category mix (A–E): A_deterministic_formula: 10 · D_unsupported_proxy: 11
Status mix: INSUFFICIENT_DATA: 19 · UNSUPPORTED_INPUTS: 2

| id | name | category | n eligible | gate | status | decision |
|----|------|----------|------------|------|--------|----------|
| vdp | Dew Point | A_deterministic_formula | 0 | none | INSUFFICIENT_DATA | KEEP_EXISTING |
| vhi | Heat Index | A_deterministic_formula | 0 | none | INSUFFICIENT_DATA | KEEP_EXISTING |
| vvpd | Vapor Pressure Deficit | A_deterministic_formula | 0 | none | INSUFFICIENT_DATA | KEEP_EXISTING |
| vwbgt | WBGT (shade, est.) | A_deterministic_formula | 0 | none | INSUFFICIENT_DATA | KEEP_EXISTING |
| vah | Absolute Humidity | A_deterministic_formula | 0 | none | INSUFFICIENT_DATA | KEEP_EXISTING |
| vat | Apparent Temp | A_deterministic_formula | 0 | none | INSUFFICIENT_DATA | KEEP_EXISTING |
| vfp | Frost Point | A_deterministic_formula | 0 | none | INSUFFICIENT_DATA | KEEP_EXISTING |
| vcb | Cloud Base | A_deterministic_formula | 0 | none | INSUFFICIENT_DATA | KEEP_EXISTING |
| vno2 | NO₂ | D_unsupported_proxy | 0 | none | INSUFFICIENT_DATA | EXPERIMENTAL_ONLY |
| vepd | Pollution Density (proxy) | D_unsupported_proxy | 0 | none | INSUFFICIENT_DATA | EXPERIMENTAL_ONLY |
| vco2 | CO₂ | D_unsupported_proxy | 0 | none | INSUFFICIENT_DATA | EXPERIMENTAL_ONLY |
| vaqi | AQI (est.) | D_unsupported_proxy | 0 | none | INSUFFICIENT_DATA | EXPERIMENTAL_ONLY |
| vpm25 | PM2.5 (est.) | D_unsupported_proxy | 0 | none | INSUFFICIENT_DATA | EXPERIMENTAL_ONLY |
| vuv | UV Index (est.) | D_unsupported_proxy | 0 | none | INSUFFICIENT_DATA | EXPERIMENTAL_ONLY |
| vsolar | Solar Radiation | D_unsupported_proxy | 0 | none | INSUFFICIENT_DATA | EXPERIMENTAL_ONLY |
| vet | Evapotranspiration | D_unsupported_proxy | 0 | none | INSUFFICIENT_DATA | EXPERIMENTAL_ONLY |
| vppfd | PPFD | D_unsupported_proxy | 0 | none | INSUFFICIENT_DATA | EXPERIMENTAL_ONLY |
| vdo | Dissolved Oxygen | A_deterministic_formula | 0 | none | INSUFFICIENT_DATA | KEEP_EXISTING |
| vph | pH | D_unsupported_proxy | 0 | none | UNSUPPORTED_INPUTS | UNSUPPORTED_INPUTS |
| vnh3 | NH₃ Fraction (of TAN) | A_deterministic_formula | 0 | none | INSUFFICIENT_DATA | KEEP_EXISTING |
| vtb | Turbidity | D_unsupported_proxy | 0 | none | UNSUPPORTED_INPUTS | UNSUPPORTED_INPUTS |

Reward framework: no candidate reached acceptance gates —
`REPLACE_WITH_VALIDATED_MODEL` is structurally unreachable in this run.
The composite layer (10 indexes) is summarized in
`benchmark_results.json → decisions.composites` with the same honesty rules.

## 7. Honest charts (counts only — no model-comparison chart exists, per §9)

Estimator category distribution:

<svg xmlns="http://www.w3.org/2000/svg" width="640" height="122" role="img" aria-label="Estimator categories (subjects)"><rect width="100%" height="100%" fill="#0f172a"/><text x="16" y="24" font-size="14" fill="#e2e8f0">Estimator categories (subjects)</text><text x="292" y="58" text-anchor="end" font-size="12" fill="#cbd5e1">A_deterministic_formula — 10</text><rect x="300" y="40" width="273" height="26" rx="4" fill="#38bdf8"></rect><text x="292" y="92" text-anchor="end" font-size="12" fill="#cbd5e1">D_unsupported_proxy — 11</text><rect x="300" y="74" width="300" height="26" rx="4" fill="#38bdf8"></rect></svg>


Validation-status distribution (per gates, policy-eligible evidence):

<svg xmlns="http://www.w3.org/2000/svg" width="640" height="122" role="img" aria-label="Validation statuses (subjects)"><rect width="100%" height="100%" fill="#0f172a"/><text x="16" y="24" font-size="14" fill="#e2e8f0">Validation statuses (subjects)</text><text x="292" y="58" text-anchor="end" font-size="12" fill="#cbd5e1">INSUFFICIENT_DATA — 19</text><rect x="300" y="40" width="300" height="26" rx="4" fill="#a78bfa"></rect><text x="292" y="92" text-anchor="end" font-size="12" fill="#cbd5e1">UNSUPPORTED_INPUTS — 2</text><rect x="300" y="74" width="32" height="26" rx="4" fill="#a78bfa"></rect></svg>


Selection-decision distribution:

<svg xmlns="http://www.w3.org/2000/svg" width="640" height="156" role="img" aria-label="Selection decisions (subjects)"><rect width="100%" height="100%" fill="#0f172a"/><text x="16" y="24" font-size="14" fill="#e2e8f0">Selection decisions (subjects)</text><text x="292" y="58" text-anchor="end" font-size="12" fill="#cbd5e1">KEEP_EXISTING — 10</text><rect x="300" y="40" width="300" height="26" rx="4" fill="#34d399"></rect><text x="292" y="92" text-anchor="end" font-size="12" fill="#cbd5e1">EXPERIMENTAL_ONLY — 9</text><rect x="300" y="74" width="270" height="26" rx="4" fill="#34d399"></rect><text x="292" y="126" text-anchor="end" font-size="12" fill="#cbd5e1">UNSUPPORTED_INPUTS — 2</text><rect x="300" y="108" width="60" height="26" rx="4" fill="#34d399"></rect></svg>


## 8. Required upgrade path

Real, co-located reference measurements with verifiable provenance — written
under a NEW protocol version — are required before any estimator can be
scored, selected, or labeled above `UNVALIDATED`. Publication anchors
(`metadata.ts` rSquared values) remain project-defined illustrative
anchors: never local validation, never a measured score.

— end of report —