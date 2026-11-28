# Prediction Methods

Documents how PERN produces forecasts, outlooks, maintenance predictions, and
trend analysis — and which claims are calibrated versus project-specific.

---

## 1. Calibrated temperature forecast (pern-ai)

Source: `pern-ai/` (FastAPI `app/main.py` + `app/ml/` + `models/*.joblib`)

- Trained artifact: `artifact.joblib` / `forecast_artifact.joblib` (LightGBM),
  committed with `metrics.json` / `promotions.jsonl`.
- Train script (`train.py`) enforces temporal blocks + leave-sites-out +
  untouched holdout + promotion gate. Committed metrics:
  temporal RMSE 1.234 / MAE 0.781 / coverage 0.904 / n=1416; spatial coverage
  0.772 < nominal 90% (disclosed miscalibration); holdout RMSE 0.816 / coverage
  0.875.
- Commitment gate: `check_benchmark.py` (`flatten`/`check`) covered by
  `pern-ai/tests/test_benchmark_gate.py` (pass/regression/noise cases).
- Dockerfile fix: `COPY models ./models`, `apt-get install libgomp1`
  (LightGBM OpenMP runtime absent from `python:3.12-slim`), non-root user
  (UID 1001). Live-verified: `/health` 200, `/v1/benchmark` available:true,
  `joblib.load(forecast_artifact.joblib)` OK, `POST /v1/forecast` → 200
  `center 23.34 [19.47, 27.21], coverage 0.96`.

### Backend integration (`routes/ai-tools.js`)

`POST /ai-tools/forecast` proxies to pern-ai for horizons 1/7/30 with
`target_date` per horizon. Honesty discipline:

- 503 (`{available:false, detail}`) when the client fails **or** when pern-ai
  answers `method:'unavailable'`/`center:null` (no artifact). Previously that
  was a 200 carrying nulls — indistinguishable from a real forecast.
- Frontend renders a dedicated "Calibrated Temperature Forecast" card **only**
  when the engine actually served values (center finite, method ≠ 'unavailable'):
  center °C, ± half-interval, conditional-conformal coverage %, method string,
  model version. No fabricated fallback — absent location, unreachable pern-ai,
  or missing artifact ⇒ the card does not render.

### Frontend wiring (`Predictions.tsx`)

Loads the selected device's registered location
(`GET /devices/:id/metadata` → `location_lat/lng`) and latest temperature
observation (`GET /devices/:id/readings` → `sensors.tmp`/`temperature`,
canonical °C per the unit layer), then calls `apiClient.pernForecast`
(previously an existing but uncalled client method).

---

## 2. Experimental EHI outlook (Holt heuristic)

Source: `Predictions.tsx` + `ai-analysis.js`

The four EHI horizon cards are **relabeled** from "Forecast" (emerald) to
"Experimental outlook" (amber), with a disclosure line above the grid:
"local Holt linear-trend heuristic, project-specific; confidence/R² describe
the heuristic's own backtest fit, not calibrated uncertainty." Method footer
reads "Holt heuristic (EHI)".

No forecast horizons are presented as calibrated predictions. The heuristic is
explicitly project-specific.

The outlook cards run the `prediction-engine.ts` ensemble (Holt DES α .3 β .1 +
WMA(5) + Holt-Winters season 7, fixed weights 0.35/0.25/0.40; see §6). The
"linear-trend" wording covers the deterministic fallback in `ai-analysis.js`
(slope projection ± max(σ, |Δ|, 5%·mean)); both surfaces are heuristic.

---

## 3. Maintenance prediction

Source: `services/ai-analysis.js` (`predictMaintenanceImpl`) +
`pern-frontend/src/pages/AI.tsx` (`computeLocalMaintenance`)

Deterministic fallbacks no longer fabricate probabilities:

- Backend fallback dropped `probability: 0.4 + cv/100` entries; now
  `predictedFailures: []` + `fallbackBasis` note; volatile sensors surface as
  recalibration tasks.
- Frontend `computeLocalMaintenance` dropped hardcoded `probability: 0.7`
  entries; out-of-range sensors remain in `issues` + schedule.

---

## 4. Trend analysis

Source: `services/ai-analysis.js` (`analyzeTrendImpl`)

Fallback forecast declares:
- `basis: 'application'`
- `method`: 'linear slope ± max(σ, |Δ|, 5%·mean) heuristic — not a calibrated
  interval'
- `confidenceBasis`: '0.4 + 0.5·R² heuristic; not statistical'

No statistical confidence intervals are claimed for heuristic trends.

---

## 5. Honesty summary

| Claim | Status |
|-------|--------|
| Calibrated temperature forecast | Real trained artifact; 503 when unavailable; no null-200 masking |
| EHI horizons | Relabeled "Experimental outlook"; no calibrated uncertainty claimed |
| Maintenance failure probability | Removed fabricated probabilities; [] + basis note |
| Trend interval | Declared heuristic; not statistical |
| Spatial coverage | Disclosed 0.772 < nominal 90% miscalibration |
| Virtual-sensor derived predictions | `null` when the trend/history window is empty; Live mode filters `provenance: 'simulated'` MQTT payloads instead of displaying them; get-trends reports `compliance_rate: null` with zero readings |
| Holt-Winters ensemble (EHI outlooks) | Heuristic (not calibrated); R3 fixed the level-pinned-to-first-week defect and damped the trend extrapolation — measured in `docs/audit/PREDICTION_BASELINE_AND_REMEDIATION_R3.md` |

---

## 6. Ensemble HW fix (R3, 2026-10-23)

The served `holtWinters` (pern-frontend `prediction-engine.ts`) had two defects,
exposed by a rolling-origin baseline evaluation on 5 years of real daily
Open-Meteo/NASA-POWER archives (16 Nile Delta sites; harness:
`pern-ai/eval_portfolio.py`, results in `benchmark/evaluation-results/`):

1. **Level pinned to the first week's mean.** The smoothing read the
   per-day-initialized seasonal ratio slot (`seasonal[i]`, ratio = value / first
   weekly mean) instead of the weekday slot. Since ratio_j = y_j / firstWeekMean,
   `y_j / ratio_j = firstWeekMean` at every step — the level froze at the first
   seven samples' mean and never tracked the series. On a 22.7 °C-mean series
   the final level was 30.69 °C. The EHI-card ensemble inherited 0.4× that error
   (ensemble bias +3.4 °C equivalent).
2. **Undamped trend extrapolation** in the HW forecast term
   (`level + trend·h`), which over-runs at long horizons.

Fix (measured before shipping): per-weekday seasonal ratio init and read/write
(`seasonal[i % seasonLength]`) + damped trend φ = 0.9 in the HW term only; DES,
WMA and ensemble weights unchanged. Before → after (ensemble MAE, real
archives, final 365 d, n=5,360 per cell): temperature 24 h 3.572 → 1.161
(−67.5 %), 48 h 3.610 → 1.389, 7 d 3.709 → 1.754, 30 d 4.121 → 2.851.
Humidity/wind degrade slightly at 7–30 d (6.99→7.59 / 0.779→0.883): the
defective first-week anchor acted as an accidental long-horizon regularizer on
those near-stationary series; shipping the principled fix trades that accident
for correct behavior on trend-carrying series (EHI responds to temperature).
Regression test: `ai-validation.test.ts` "Holt-Winters tracks the current
level, not the first week (R3 fix)".

Remaining honesty caveat: the α/β/γ/φ constants and ensemble weights are
engineering choices; EHI outlooks remain labeled experimental with uncalibrated
confidence.
