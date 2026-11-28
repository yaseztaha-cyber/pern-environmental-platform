# Prediction Baseline and Remediation — Mission R3 (2026-10-23)

Full-system prediction-portfolio audit: heuristic family vs reproducible
baselines, the one shipped defect fixed with measured evidence, disposition of
everything else. Companion docs: `PREDICTION_METHODS.md` (§6),
`PREDICTION_CAPABILITY_INVENTORY.md`. Canonical temperature-model numbers remain
frozen at `benchmark/benchmark-results/run_20261022T121409` (not re-run).

---

## 1. Harness

New file `pern-ai/eval_portfolio.py` (additive; nothing served imports it).
- Data: `pern-ai/data/real_history_5y.csv` — REAL daily Open-Meteo/NASA-POWER
  archives, 16 canonical Nile Delta grid sites, 2021-08-11 → 2026-08-07
  (~29k site-days; variables temperature °C, humidity %RH, wind m/s).
  Provenance: external_observation. NOT device data.
- Protocol: rolling origin over the final 365 days; at every origin t only
  data ≤ t is used. Climatology is expanding (day-of-year ±7 d). No leakage.
  n = 5,360 origin-horizon pairs per cell (16 sites × ~335 origins, stride 1).
- Centers mirrored math-faithfully from served source (verified line-by-line):
  - `des_holt` (prediction-engine.ts DES α .3 β .1; flat projection at any h)
  - `wma5` (weightedMovingAverage; flat)
  - `hw` (holtWinters season 7 γ .2, exactly as served — including its defect)
  - `ensemble` (served weights DES .35 / WMA .25 / HW .40)
  - `ols_trend` (ai-analysis.js trend fallback: latest + slope·h, last 40)
  - candidates: `des_damped0.9`, `hw_fixed` (weekday-slot fix),
    `hw_dfix`/`ensemble_dfix` (fix + damped trend φ=0.9)
  - baselines: `persistence`, `weekly_analog`, `climatology`
- Anomaly mode mirrors `services/anomaly-detector.js` exactly (rolling 50
  window, population std, min 10, z > 3.0) plus robust MAD variant (|z_m| > 3.5,
  frontend live-pipeline semantics) and an intersection hybrid. Injected events
  (spike +6σ, level shift +1.5σ, drift +0.2σ/step; 128 events, seed 20261022)
  are SYNTHETIC INSTRUMENTATION FOR EVALUATION ONLY — excluded from clean-data
  false-alarm stats, never persisted or served.

Artifacts (machine-readable): `benchmark/evaluation-results/
portfolio_heuristics.json`, `anomaly_eval.json`, `portfolio_summary.md`.

## 2. Heuristic family vs baselines (all real data, no leakage)

Selected rows (MAE; full table in `portfolio_summary.md`):

| Target | h | persistence | climatology | des_holt (served) | ols_trend (served) | Best measured |
|---|---|---|---|---|---|---|
| temperature | 1d | **0.938** | 1.398 | 1.167 | 0.940 | persistence 0.938 |
| temperature | 7d | 1.810 | **1.448** | 1.707 | 1.822 | climatology 1.448 |
| temperature | 30d | 3.129 | 2.970 | 2.981 | 2.944 | **des_damped0.9 2.745** |
| humidity | 7d | 8.270 | **6.848** | 7.325 | 8.591 | climatology 6.848 |
| humidity | 30d | 9.320 | 7.616 | 8.207 | 11.570 | fixed-ensemble 7.595 (served w/ defect) |
| wind | 1d | 0.755 | **0.712** | 0.755 | 0.757 | climatology 0.712 |
| wind | 30d | 0.962 | 0.762 | 0.783 | 1.053 | **ensemble 0.742** (served w/ defect) |

Reading: the served DES family is competitive at ≥7d on temperature relative to
persistence but is beaten by simple climatology at 7d — consistent with the
canonical forecast benchmark finding (ForecastWatch-style: persistence wins at
1d, climatology at 7-30d). No served path claims calibrated superiority, so
this ranks rather than shames; the actionable finding was the HW defect (§3).

## 3. Shipped fix: Holt-Winters level pinning (P2, user-facing)

**Defect (verified against source, mirrored numerically):** `holtWinters`
initialized `seasonal[i] = data[i] / firstSeasonAvg` for every index i, but the
smoothing loop divided by `seasonal[i]` — that per-day ratio equals
`y_i / firstWeekMean`, so every level update received a constant
`firstWeekMean` and the level froze at the mean of the first seven samples
forever. Demonstrated: level 30.69 on a site whose 5-year mean is 22.73 °C;
HW-term MAE 8.68 °C, bias +8.55 °C at every horizon; the EHI-card ensemble
(0.4 HW weight) inherits +3.4 °C bias whenever a device's EHI level shifts
between its first week and the forecast moment (season change, sensor fault
recovery, relocation).

**Fix shipped** (`prediction-engine.ts`, kept minimal):
1. Per-weekday seasonal ratios (column means over the provided history);
   smoothing reads/writes `seasonal[i % seasonLength]`.
2. Damped trend φ = 0.9 in the HW forecast term (measured best at 30d).
DES/WMA/weights unchanged; ensemble API and labels unchanged.

**Before → after (ensemble MAE, real archives, n=5,360/cell):**

| Target | h | served (bug) | fixed | dfix (shipped) | Δ |
|---|---|---|---|---|---|
| temperature | 1d | 3.572 | 1.161 | 1.161 | −67.5 % |
| temperature | 2d | 3.610 | 1.390 | 1.389 | −61.5 % |
| temperature | 7d | 3.709 | 1.780 | 1.754 | −52.7 % |
| temperature | 30d | 4.121 | 2.797 | 2.851 | −30.8 % |
| humidity | 1d | 6.287 | 6.195 | 6.195 | −1.5 % |
| humidity | 7d | 6.995 | 7.718 | 7.595 | +8.6 % |
| humidity | 30d | 7.595 | 10.708 | 8.797 | +15.8 % |
| wind | 1d | 0.728 | 0.764 | 0.764 | +5.0 % |
| wind | 30d | 0.742 | 1.056 | 0.855 | +15.2 % |

Trade-off disclosure: the defect's frozen level acted as an accidental
long-horizon anchor that helped near-stationary humidity/wind; shipping the
principled fix deliberately trades that accident away — temperature/EHI-like
series (the dominant EHI input) gain hugely, humidity/wind cost modestly.
EHI values are bounded 18-96, so equivalent index-point errors are muted in
proportion.

Tests: frontend 17 files / 181 tests pass (`ai-validation.test.ts` adds
"Holt-Winters tracks the current level, not the first week (R3 fix)"); build
(tsc + vite) clean.

## 3b. Full-suite verification (Phase J, 2026-10-23)

- pern-ai `python -m pytest -q` (root, includes root-level test_forecast /
  test_mos / test_conformal): **73 passed** (74 s).
- pern-backend `npx vitest run --config vitest.config.cjs`: **45 files /
  600 tests pass**.
- pern-frontend `npx vitest run`: **17 files / 181 tests pass** (one flaky
  single-test failure observed once under parallel load — immediately before
  an in-parallel build; two follow-up full runs and one JSON-report run all
  clean), `npm run build` clean (12-52 s depending on cache).
- Hermeticity fix found by the rerun: `timestamp-sanitize.test.js` memory-
  fallback assertions previously depended on a DOWN local Postgres; with
  Postgres running the inserts bypassed memory and two TS-TEST rows leaked
  into the dev database. Test now stubs `pool.query` in those two cases
  (backend count unchanged at 600); the 2 leaked dev-DB rows were deleted
  (verified `rowCount: 2`).

## 4. Anomaly detector disposition (unchanged, evidence documented)

| Detector | FAR /10k (clean real data) | precision | recall (128 injected) |
|---|---|---|---|
| served z > 3.0 (rolling 50 pop-std) | 0–50 by target | 0.67–1.0 | 0.44–0.53 |
| MAD |z_m| > 3.5 | 39–91 | 0.73–0.85 | 0.54–0.80 |
| hybrid (z AND z_m > 2) | identical to served | identical | identical |

On daily-weather proxies the robust variant buys recall with 5-91/10 k false
alarms; the intersection adds nothing. Decision: keep served z-rule; do not
re-ship. Honest caveat: these rates are measured on daily archives, not
minute-level telemetry (the served usage); telemetry-rate behavior remains
unmeasured — device data required.

## 5. Not changed, with reasons

- **Temperature model (pern-ai)**: canonical frozen benchmark untouched;
  R-F1 per-method conformal shipped in code but artifact predates re-benchmark
  (parallel stream publishes the next run_ QR).
- **ai-analysis trend/maintenance fallbacks**: trend center measured ≈
  persistence at 1d; maintenance has no failure labels (inconclusive).
- **wind-engine forecast/plume**: no retained forecast snapshots or plume
  ground truth (inconclusive); real-wind refusal gate already verified.
- **Virtual-sensor estimator math**: fixture-locked (R2); empirical device-data
  validation still pending data (R-SCI-02 stands).
- **PernForecastCard/pern-forecast.ts**: orphan UI (no page imports) duplicating
  Predictions.tsx's pern-ai flow; documented, not deleted (user artifact).

## 6. Provenance / leakage statement

- Harness uses only data ≤ origin t; climatology expands with history; site
  grid identical to the frozen benchmark's; no serving path consumes the
  synthetic injected events.
- The only synthetic labels in the repo (air PM2.5, agriculture) remain
  internal to pern-ai training data with disclosure unchanged (R-SCI-03/04).
- No test doubles user-facing predictions; Live mode filters simulated-origin
  MQTT payloads (R2).

## 7. Calibration statement

- Only the pern-ai temperature intervals claim calibrated coverage (92% @ 1d
  measured; 7d/30d miscalibration documented and not hidden).
- Ensemble confidence values on EHI outlooks are heuristic composition
  (R² + horizon), surfaced as such on the Predictions page and Support FAQ #10
  (now quoting measured benchmark numbers).
