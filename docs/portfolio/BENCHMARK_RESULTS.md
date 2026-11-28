# PERN — Benchmark Results

## Overview

This document provides an evidence-driven explanation of the PERN benchmark results. All values are reconciled against the canonical run `benchmark/benchmark-results/run_20261022T121409/`.

---

## 1. Benchmark Protocol (Frozen v1.0.0)

### Basic Information
- **Protocol version**: 1.0.0
- **Frozen date**: 2026-10-19 (before any test-window scores were computed)
- **Random seed**: 20261019 (all bootstrap/stochastic steps)
- **Config fingerprint**: SHA-256 of config + PROTOCOL
- **Canonical run**: `benchmark/benchmark-results/run_20261022T121409/`

### Scope
The benchmark answers one question: **Does the served pern-ai stack demonstrate a forecast advantage on real public reference data, through the actual served inference path?**

### Capabilities Under Test
| ID | Capability | Claim Type |
|----|-----------|------------|
| C1 | PERN temperature-forecast method produces forecasts better than simple persistence/climatology baselines at h in {1,7,30} days | Forecast skill — headline |
| C1-GRID | Same, ground truth = NASA POWER T2M at 16 training-adjacent grid sites | Forecast skill — companion track |
| C1-STA | Same, ground truth = NOAA GHCN-Daily station observations | Forecast skill — headline track |
| C2 | Archived operational NWP (Open-Meteo Previous Runs, ECMWF IFS 0.25) beats same baselines; PERN's NWP+MOS/ensemble rungs add value over raw NWP | Competitor comparison |
| EXPL-SERVED | Shipped production artifact scored on 2026-02-01 to 2026-08-31 | As-shipped sanity check (exploratory only) |
| D1 | Platform unit/timestamp/provenance handling preserves real public observations | Data-integrity track |
| D3 | PM2.5 to AQI computation matches official EPA calculation; EHI internally consistent | Calculation validation |
| E | Live platform paths behave as documented | Integration check |

### Prediction Target
- **Variable**: Daily mean 2m air temperature, degrees C, one value per site-date
- **Engine**: pern-ai ForecastEngine served by POST /v1/forecast
- **Lead hierarchy**: h=1 → NWP+MOS blend, h=7 → LightGBM quantile ensemble, h=30 → anomaly rung
- **Training data**: NASA POWER daily T2M at 16 grid points (Nile Delta, Egypt), labeled with next day's T2M
- **Production dataset**: data/real_history_3y.csv = 2023-08-11 to 2026-08-07

### Fold/Window Design (Frozen)
| Fold | Train Window | Test Window |
|------|-------------|-------------|
| A | <= 2025-03-31 | 2025-04-01 to 2025-09-30 |
| B | <= 2025-09-30 | 2025-10-01 to 2026-03-31 |
| C | <= 2026-03-31 | 2026-04-01 to 2026-08-31 |

### Datasets (Frozen Sources)
| Dataset | Role | Source |
|---------|------|--------|
| POWER.grid | Train + truth (C1-GRID) | NASA POWER daily T2M/T2M_MAX/T2M_MIN at 16 grid points, 2022-01-01 to 2026-08-31 |
| GHCN.stations | Truth + origin obs (C1-STA) | NOAA GHCN-Daily .dly files, TAVG/TMAX/TMIN, QC flags |
| OM.prev-runs | NWP input (h=1,7) + competitor B4 | Open-Meteo Previous Runs API (archived operational forecasts) |
| EPA AQI reference vectors | D3 | EPA AQI 2024 PM2.5 24h breakpoints |

### Pairing/Eligibility Rules (Frozen)
- Paired case at lead h = (track, site s, origin t, target t+h)
- Truth T(s,t+h) must exist and be valid: finite and in [-25, 55] deg C
- Origin observation obs(s,t) must exist and be valid
- pern variant additionally requires archived-NWP(s,t+h)
- pern-no-nwp variant requires only obs (anomaly rung)
- Each baseline has its own availability requirement; comparisons on intersection
- Engine returning non-finite center/None → recorded as missing prediction (counted, never dropped)
- Duplicates on (s, date) removed on load; timestamp ordering asserted

### Methods (Frozen)
- pern-h{1,7,30}: ForecastEngine.interval(h, s.lat, s.lng, target_date, obs_temperature=obs(s,t), nwp_temperature=archNWP(s,t+h))
- pern-no-nwp-h{1,7,30}: Same with nwp_temperature=None (anomaly rung)
- B1 persistence: predict T(s,t+h) = obs(s,t)
- B2 trailing30: mean of valid obs in [t-29, t] (needs >=15 valid days)
- B3 climatology: per-site harmonic normal (3 harmonics, ClimateNormals) fit on track's obs <= fold cutoff
- B4 competitor: archived NWP raw forecast for (s,t+h) (h=1,7 only)

### Metrics & Acceptance Criteria (Frozen)
- Primary metric: MAE (deg C) on paired cases; pooled and station-macro-averaged
- Skill vs baseline b: Skill_MAE = 1 - MAE_pern / MAE_b (positive = better)
- Interval calibration: empirical coverage vs nominal; |emp - nom| <= 0.05 → calibrated-flag
- Statistical uncertainty: paired block bootstrap on per-case error differences (blocks = site x ISO-week, contiguous), B=2000, seed 20261019
- Headline status: >= 3000 paired cases per horizon (primary) AND >= 5 eligible stations (station) AND >= 12 contiguous months
- SUPPORTED: Skill_MAE > 0 vs BOTH B1 and B3 AND 95% bootstrap CI of Skill vs worse of two excludes 0
- NO DEMONSTRATED ADVANTAGE: either point-estimate <= 0 or CI includes 0
- Miscalibration flag: |cov - nominal| > 0.05
- C2 SUPPORTED: PERN-MOS/ensemble improves raw archived NWP MAE (CI excludes 0)

### Leakage Register (Must Be Checked)
1. Artifact fit/tuning dates <= fold cutoff (asserted in adapter)
2. NWP input: archived forecast issued from runs earlier than target date
3. Truth/obs fetched from frozen snapshot; retrieval timestamp recorded
4. Baselines may not see obs after origin (trailing window bounded at t)
5. Production-artifact exploratory track labeled dirty (selection overlap)

---

## 2. Primary Results: C1-GRID (NASA POWER T2M)

### Truth & Sample
- **Truth**: NASA POWER daily T2M at 16 grid sites
- **Paired cases**: 8,288 per horizon
- **Test months**: 17 contiguous (2025-04 through 2026-08)
- **Headline gate**: >= 3,000 cases — MET

### Headline Verdict

| Horizon | Verdict | pern MAE | vs B1 (persistence) | vs B3 (climatology) | vs raw NWP (B4) |
|---------|---------|----------|---------------------|---------------------|-----------------|
| 1d | SUPPORTED | 0.878 | +7.7% [+4.1, +10.9] | +48.5% [+46.5, +50.3] | -13.4% [-18.7, -8.6] |
| 7d | NO DEMONSTRATED ADVANTAGE | 1.731 | +9.4% [+5.6, +12.8] | -1.5% [-3.9, +0.9] | -55.2% [-62.2, -48.1] |
| 30d | NO DEMONSTRATED ADVANTAGE | 2.709 | +12.0% [+8.9, +14.9] | -58.8% [-62.4, -55.2] | insufficient (n=0) |

### Plain Statement

1. **The name-the-thing caveat (C2, part 2)**: The value-add of PERN's NWP+MOS/ensemble rungs over the raw archived NWP itself is NOT DEMONSTRATED pooled. Raw archived ECMWF (Open-Meteo Previous Runs) beats the served center at h=1 (B4 0.775 vs 0.878) and dramatically at h=7 (B4 1.116 vs 1.731). The blend is losing information the raw GCN-family forecast carries. Remediation: R-F3.

2. **C2, part 1 — SUPPORTED**: The archived-NWP ingest→serve chain works and real operational NWP skill is real on identical paired cases (B4 vs B1 +18.6% [+15.0, +22.1], vs B3 +54.6% at h=1; +41.6%/+34.6% at h=7).

3. **Fold-wise nuance**: Fold B/C serve nwp_mos and win at h=1 and h=7 (6 of 9 site-horizon cells SUPPORTED). Fold A is structurally anomaly-rung-only (its calibration window ends 2024-01, before IFS archive starts 2024-02-08).

4. **h=30**: Climatology wins outright (pern -58.8% vs B3). The +2.3 deg C warm-biased historical normal is the floor — no NWP skill exists at 30 days here.

### Interval Honesty

| Horizon | Coverage | Nominal | Status | Width |
|---------|----------|---------|--------|-------|
| h=1 | 0.921 | 0.954 | OK (within 0.05) | 4.30 |
| h=7 | 0.878 | 0.90 | MISCAL (>0.05) | 5.72 |
| h=30 | 0.734 | 0.90 | MISCAL (>0.05) | 6.95 |

Root cause: Conformal table calibrated on anomaly-center residuals but served center is MOS-blend where NWP is available. Fix: per-engine-method conditional recalibration (R-F1).

Fold B h=1 under-covers (0.837), fold C h=1 over-covers (0.995). This is the calibration mismatch.

---

## 3. C1-STA (Station Truth) — Exploratory

### Sample
- **Eligible stations**: 3 (need >= 5 for headline)
- **Paired cases**: 1,534 (need >= 3,000 for headline)
- **Status**: Exploratory/inconclusive per frozen protocol

### Negative at All Horizons

Mechanistic diagnosis: The engine binds requests to the nearest POWER grid cell. MOS was fit on grid-cell observations while station targets sit ~+3 deg C off (HECP/ISMAILIA). With-NWP transfers worse than without-NWP (h1 1.808 vs 1.170).

Remediation: R-F2 (station-aware MOS when binding to a distant grid cell).

### Station Track Details
- Egyptian/North-African stations included when eligible
- Station cohort selected on availability only (>= 40% coverage of test window, <= ~60 km of a grid site)
- If TAVG coverage insufficient, midpoint (TMAX+TMIN)/2 is a separately labeled proxy analysis — never pooled with TAVG results
- If no station qualifies, C1-STA reported INCONCLUSIVE/BLOCKED — no invented coverage

---

## 4. EXPL-SERVED (Dirty Label, Not Admissible)

The production artifact scores +43.8%/+66.6% vs B1/B3 at h=1 with honest h=1 coverage (0.970 vs 0.95) — but against its own ERA5-proxy history with selection overlap. Kept only as regime contrast.

This track is labeled "dirty" because:
- The production artifact's builders used the 2025-07 to 2026-08 internal eval window for one selection decision (P3 rejection)
- Overlap contamination is possible
- Never admissible as headline

---

## 5. C2 (Capability of Archived-NWP Chain)

### Two Pooled Comparisons
1. **B4 vs engine-baselines**: Archived NWP works (archival ingest→serve chain functional)
2. **pern vs B4**: Value-add of the blend rungs (NOT demonstrated — raw NWP beats blend)

### Results
- B4 vs B1 (persistence): +18.6% [+15.0, +22.1] at h=1
- B4 vs B3 (climatology): +54.6% at h=1
- B4 vs B1: +41.6% at h=7
- B4 vs B3: +34.6% at h=7
- pern vs B4: -13.4% at h=1 (pern worse)
- pern vs B4: -55.2% at h=7 (pern much worse)

### Interpretation
- Archived NWP has real operational skill on identical paired cases
- PERN's blend is losing information the raw GCN-family forecast carries
- Fold C h=1 shows +21.5% vs B4 when MOS is calibrated on enough data (R-F3: feed raw archived NWP into h=7 ensemble)

---

## 6. Integrity Tracks (Platform Honesty)

### D1 — Ingestion Integrity (24/24 PASS)
- Real GHCNh/POWER/archived-NWP rows through the served normalizer + units layer
- Units never silently converted
- Gaps dropped, not zero-filled
- Keys never renamed
- Provenance stamped
- ISO instants exact

### D3 — Reference Vectors (22/22 PASS)
- Independent EPA piecewise re-implementation matches parity fixture
- Backend 84/84 + frontend 12/12 vitest parity locks pass
- **One documented discrepancy**: Shipped PM2.5 AQI table = 2012 pre-May-2024 breakpoints though code cites EPA 2024 AQI TAD (89 FR 16202 moved Good upper bound 12.0→9.0, Unhealthy upper →125.4)
- Inside-consistent everywhere — fix = coordinated table+fixture bump (R-F4)

### E — Live Platform (9/9 PASS)
- :3000/:5174 up
- sensors/keys/ehi-history return 401 at auth gate
- Fabricated login returns 401
- Docs return 200
- Chatbot returns unavailable-honestly

---

## 7. Remediation Items (from Benchmark)

| ID | Description | Priority |
|----|-------------|----------|
| R-F1 | Per-engine-method conditional conformal recalibration (h≥7 coverage) | P1 |
| R-F2 | Station-aware MOS when binding to a distant grid cell | P1 |
| R-F3 | Feed raw archived NWP into the h=7 ensemble | P1 |
| R-F4 | PM2.5 AQI table + parity fixture bump to EPA 2024 breakpoints | P2 |
| R-F5 | config.yaml Open-Meteo host name fix (customer-archive-api → previous-runs-api) | P2 |
| R-F6 | Fold-A anomaly-rung-only documentation (done in report; keep enforced) | P3 |

---

## 8. What the Evaluation Proves

### Proven
1. The ingest→serve chain works and real operational NWP skill is real
2. PERN beats persistence and climatology at 1-day horizon (SUPPORTED)
3. PERN's calibrated intervals are honest at 1-day (coverage 0.921 vs 0.954 nominal)
4. The platform handles data integrity correctly (D1 24/24)
5. EPA AQI computation matches independent reference (D3 22/22)
6. Live platform paths behave as documented (E 9/9)

### Not Proven
1. PERN's blend adds value over raw NWP (it doesn't — raw NWP is better)
2. PERN has advantage at 7-day or 30-day horizons (no demonstrated advantage)
3. PERN's calibrated intervals are honest at 7-day and 30-day (MISCAL)
4. PERN works for station observations (exploratory, 3 stations < 5 required)
5. PERN's virtual sensors are empirically accurate (no real validation)
6. PERN's air quality predictions are valid (synthetic labels)
7. PERN's agriculture track works (synthetic data)

### What Should Be Evaluated Next
1. Accumulate 3+ weeks of real NWP forecast snapshots for live gate
2. Set real OpenAQ API key and fetch real air labels
3. Provision CAMS API key for composition source
4. Fix PM2.5 AQI breakpoints (R-F4)
5. Implement per-engine-method conditional conformal recalibration (R-F1)
6. Station-aware MOS for C1-STA track (R-F2)
7. Feed raw archived NWP into h=7 ensemble (R-F3)

---

## 9. Reproduction

```powershell
# From repo root
$env:PYTHONPATH = "<abs path to>\benchmark"
cd pern-ai
.\.venv\Scripts\python.exe -m benchmark_src.run              # ~5 min, deterministic
```

Artifacts land in `benchmark/benchmark-results/run_<UTC>/` (metrics.json, predictions.csv, station_manifest.json, config_fingerprint.json, data_manifest.json).

Post-hoc generation:
```powershell
.\.venv\Scripts\python.exe ..\benchmark\bench-data\make_figures.py
.\.venv\Scripts\python.exe ..\benchmark\bench-data\make_data_manifest.py
.\.venv\Scripts\python.exe ..\benchmark\bench-data\make_report.py
```

Integrity tracks:
```powershell
node benchmark\integrity\d1_ingestion_integrity.js
node benchmark\integrity\d3_indices_integrity.js
node benchmark\integrity\e_live_platform.js
```

---

*All values reconciled against canonical run `benchmark/benchmark-results/run_20261022T121409/`.*
