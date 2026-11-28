# PERN Real-World Concept Validation Benchmark — PROTOCOL (FROZEN)

Frozen on 2026-10-19 **before any test-window scores were computed**. No score in
`benchmark-results/` existed at freeze time. Any later change to cohort, cutoffs,
metrics or thresholds must be documented as a protocol revision, and any result
already reported under this version must be labeled accordingly.

Benchmark protocol version: **1.0.0**
Random seeds: `20261019` (all bootstrap / any stochastic step)

---

## 1. Scope — capabilities the benchmark may or may not support

| ID | Capability | Claim type |
|----|------------|-----------|
| C1 | PERN temperature-forecast method produces forecasts better than simple persistence/climatology baselines at h∈{1,7,30} days | Forecast skill — headline |
| C1-GRID | Same, ground truth = NASA POWER T2M at the 16 training-adjacent grid sites (target-consistent, same product family as training, out-of-time) | Forecast skill — companion track |
| C1-STA | Same, ground truth = NOAA GHCN-Daily station observations near the 16-site Nile Delta grid (independent network, as-deployed input assumptions) | Forecast skill — headline track |
| C2 | An archived operational NWP forecast (Open-Meteo Previous Runs, ECMWF IFS 0.25°) beats the same baselines on identical paired cases, and PERN's NWP+MOS/ensemble rungs add value over the raw archived NWP | Competitor comparison |
| EXPL-SERVED | The shipped production artifact itself (`models/forecast_artifact.joblib`) scored on 2026-02-01→2026-08-31 (out-of-time for its fit/calibration; its builders used the 2025-07→2026-08 internal eval window for one selection decision (P3 rejection), so overlap contamination is possible — hence **exploratory only**) | As-shipped sanity check |
| D1 | Platform unit/timestamp/provenance handling preserves real public observations | Data-integrity track — not a skill claim |
| D3 | PM2.5→AQI computation matches the official EPA calculation on reference vectors; EHI is internally consistent and backend/frontend-parity | Calculation validation — not a skill claim |
| E | Live platform paths (ingestion, forecast proxy, honest unavailability) behave as documented | Integration check — not a skill claim |

A positive C1 result does **not** validate: physical sensor accuracy, air-quality
measurement calibration, health outcomes, other indices, or the whole platform.

## 2. Prediction target (what the engine actually predicts)

- Variable: daily mean 2 m air temperature, **°C**, one value per site-date.
- Engine: `pern-ai/app/ml/forecast.py::ForecastEngine` served by `POST /v1/forecast`
  (`app/main.py`). Lead hierarchy (per its docstring and the artifact):
  h=1 → NWP+MOS blend (fallback anomaly rung), h=7 → LightGBM quantile ensemble
  (when NWP+obs supplied; else MOS blend; else anomaly rung), h=30 → anomaly rung
  (climatological normal + ρ·anomaly; NWP is ≤16-day so absent by design).
- Training data (provenance from `pern-ai/make_history_dataset.py`): NASA POWER
  daily T2M at 16 grid points (lats 30.0/30.5/31.0/31.5, lngs 30.5/31.0/31.5/32.0 —
  Nile Delta, Egypt), each row labeled with the NEXT day's T2M.
  Production artifact dataset: `data/real_history_3y.csv` = 2023-08-11→2026-08-07.
- Benchmark uses the **same pipeline** (`build_forecast_artifact.py` functions +
  `eval_horizons.py` + `ForecastEngine`) to build benchmark-only artifacts, stored
  under `benchmark/artifacts/`, never overwriting production.

## 3. Fold / window design (frozen)

Chronological, rolling-origin refit. Nothing fit, tuned or normalized on any
later fold's test dates.

| Fold | Train window (inclusive) | Test window |
|------|--------------------------|-------------|
| A | ≤ 2025-03-31 | 2025-04-01 → 2025-09-30 |
| B | ≤ 2025-09-30 | 2025-10-01 → 2026-03-31 |
| C | ≤ 2026-03-31 | 2026-04-01 → 2026-08-31 |

- Within each fold, training uses `build_forecast_artifact.py`'s own 60/40
  calibration/eval split of the ≤cutoff window; the internal eval slice is
  report-only and never used for fitting or tuning (verified from source).
- `TEST_END = 2026-08-31` for every source. Embargo: POWER daily values for
  2026-08-31 are ≥ 49 days old at retrieval (2026-10-19); GHCN archive-ready
  QC lags ~45–60 days per NOAA documentation — both satisfied. No test dates
  newer than 2026-08-31 exist in any dataset.

## 4. Datasets (frozen sources)

| Dataset | Role | Source | Notes |
|---------|------|--------|-------|
| POWER.grid | Train + truth (C1-GRID) | `https://power.larc.nasa.gov/api/temporal/daily/point` T2M/T2M_MAX/T2M_MIN at the 16 grid points, 2022-01-01→2026-08-31 | Analysis product; target-consistent; out-of-time only |
| GHCN.stations | Truth + origin obs (C1-STA, B1-B3) | NOAA GHCN-Daily `.dly` files via `https://www.ncei.noaa.gov/access/services/data/v1?dataset=daily-summaries` (CSV, per station, TAVG/TMAX/TMIN, QC flags) | Independent station observations. Station cohort selected on availability only (≥40% coverage of test window, ≤ ~60 km of a grid site), recorded in the manifest **before scoring**; Egyptian/North-African stations included when eligible. If TAVG coverage is insufficient, midpoint (TMAX+TMIN)/2 is a separately labeled proxy analysis — never pooled with TAVG results. If no station qualifies, C1-STA is reported INCONCLUSIVE/BLOCKED — no invented coverage |
| OM.prev-runs | NWP input (h=1,7) + competitor B4 | `https://customer-archive-api.open-meteo.com/v1/forecast` / previous-runs API (archived operational forecasts at fixed lead times) | Competitor = provider forecast; also leveraged as PERN's serve-time NWP input (pern h=1/h=7 rungs consume it — disclosed). h=30 uses NO NWP (16-day limit), honest by design |
| EPA AQI reference vectors | D3 | EPA AQI 2024 PM2.5 24 h breakpoints (published table) | Reference-vector validation only |

Raw downloads land in `benchmark/bench-data/cache/` (gitignored); only a
`data_manifest.json` (URL, retrieval UTC, SHA-256, row counts, parameters,
license note) is committed.

## 5. Pairing / eligibility rules (frozen before scoring)

A paired case at lead h = (track, site s, origin t, target t+h) — measured from
dates, never array positions:

- T(s,t+h) — truth — must exist and be valid: finite and in [-25, 55] °C.
- obs(s,t) — origin observation — must exist and be valid, same filters. Every
  method requires it (paired case excluded for all methods otherwise).
  Same-day-observation assumption: matches the trained labeling (obs at origin
  day j) and the served contract (`obs_temperature` = "today's observation");
  pub-lag caveat for h=1 disclosed in the report.
- `pern` variant additionally requires archived-NWP(s,t+h) (engine's NWP rungs).
- `pern-no-nwp` variant requires only obs (it is the anomaly rung — identical
  method to h=30 at every lead).
- Each baseline B2-B4 has its own availability requirement; comparisons are made
  only on the intersection of available cases per compared pair (paired).
- Engine returning non-finite center/None → recorded as missing prediction
  (counted, never silently dropped).
- Duplicates on (s, date) removed on load; timestamp ordering asserted.

## 6. Methods (frozen)

- `pern-h{1,7,30}`: `ForecastEngine.interval(h, s.lat, s.lng, target_date,
  obs_temperature=obs(s,t), nwp_temperature=archNWP(s,t+h))` — the real served
  implementation and real serve-time inputs; served at eval point coords
  (grid site or station).
- `pern-no-nwp-h{1,7,30}`: same with `nwp_temperature=None` (anomaly rung).
- `B1 persistence`: predict T(s,t+h) = obs(s,t).
- `B2 trailing30`: mean of valid obs in [t−29, t] (needs ≥15 valid days).
- `B3 climatology`: per-site harmonic normal (3 harmonics, ClimateNormals) fit
  on that track's obs ≤ fold cutoff (station-adapted in the station track).
- `B4 competitor`: archived NWP raw forecast for (s,t+h) (h=1,7 only).

No method may use any data with date > t (origin) except: the truth comparison
itself and the archived NWP valid at t+h (issued at origin, by construction of
the archive; verified from API fields).

## 7. Metrics & acceptance criteria (frozen)

Primary metric: **MAE (°C)** on paired cases; reported pooled and
station-macro-averaged. Secondary: RMSE, bias, MedAE, n, %missing.

- Skill vs baseline b: `Skill_MAE = 1 − MAE_pern / MAE_b` (paired cases of that
  comparison). Positive = better than baseline.
- Interval calibration (engine only): empirical coverage vs nominal (engine's
  reported coverage) per lead; |emp − nom| ≤ 0.05 → *calibrated-flag*; mean and
  median interval width reported. Coverage is not a skill claim.
- Statistical uncertainty: paired block bootstrap on per-case error differences
  (blocks = site × ISO-week, contiguous), B=2000, seed 20261019; 95% CI on
  ΔMAE and Skill; site-level cluster respected (resample blocks).
- Acceptance thresholds (project-defined engineering thresholds, not external
  scientific standards):
  - Headline status requires ≥ 3000 paired cases per horizon (primary track)
    AND ≥ 5 eligible stations (station track) AND ≥ 12 contiguous months of
    test coverage. Violations ⇒ the affected result is labeled
    **exploratory/inconclusive**, never headline.
  - `SUPPORTED BY THIS BENCHMARK` (per horizon, per track) iff
    Skill_MAE > 0 vs **both** B1 and B3 AND the 95% bootstrap CI of Skill vs
    the worse of the two excludes 0.
  - `NO DEMONSTRATED ADVANTAGE` if either point-estimate is ≤ 0 or CI includes 0.
  - Miscalibration flag if |cov − nominal| > 0.05 (reported, not hidden).
  - C2 `SUPPORTED` iff PERN-MOS/ensemble improves the **raw archived NWP** MAE (CI
    excludes 0), or at minimum does not regress it while beating B1/B3.
  - No cross-horizon pooling; each horizon judged independently.
  - No litmus change after seeing scores (cohort, windows, metrics, thresholds
    all frozen in this document).

## 8. Leakage register (must be checked in the run, logged in results)

1. Artifact fit/tuning dates ≤ fold cutoff (asserted in the adapter).
2. NWP input: archived forecast issued from runs earlier than the target date;
   the benchmark records the lead the API reports and refuses rows whose
   effective lead ≠ h (tolerance ±0 — daily archives are exact-day).
3. Truth/obs fetched from a frozen snapshot; retrieval timestamp recorded;
   cached reuse must be labeled as cached in the manifest.
4. Baselines may not see obs after origin (trailing window bounded at t).
5. The production-artifact exploratory track is labeled dirty (selection
   overlap with its internal eval window), never headline.

## 9. Reported artifacts

`benchmark-results/<run-id>/`: `report.md`, `metrics.json`, `predictions.csv`,
`station_summary.csv`, `data_manifest.json`, fold artifacts (`artifacts/*.json`
fingerprint), config fingerprint (sha256 of config+PROTOCOL), plots
(horizon error bars, pern-vs-baselines, station distribution, coverage
calibration, sample forecast-vs-obs series).

## 10. Individual-capability verdicts use

`SUPPORTED BY THIS BENCHMARK | NO DEMONSTRATED ADVANTAGE | INCONCLUSIVE |
BLOCKED | NOT EVALUATED` — per C1-GRID/C1-STA/C2/EXPL-SERVED/D1/D3/E separately.
No blanket platform certification from any single pass/fail.
