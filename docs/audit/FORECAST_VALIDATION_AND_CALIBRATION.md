# PERN — Forecast Validation and Calibration

## Overview

This document describes the forecast validation status, calibration methodology, and known issues. All claims are verified against canonical benchmark artifacts (run_20261022T121409).

## Benchmark Results (Canonical)

| Horizon | PERN MAE | vs Persistence | vs Climatology | vs Raw NWP |
|---------|----------|---------------|----------------|------------|
| 1 day | 0.878 °C | +7.7% [+4.1, +10.9] | +48.5% [+46.5, +50.3] | -13.4% [-18.7, -8.6] |
| 7 days | 1.731 °C | +9.4% [+5.6, +12.8] | -1.5% [-3.9, +0.9] | -55.2% [-62.2, -48.1] |
| 30 days | 2.709 °C | +12.0% [+8.9, +14.9] | -58.8% [-62.4, -55.2] | Unavailable |

## Interval Calibration

| Horizon | Coverage | Nominal | Status | Width |
|---------|----------|---------|--------|-------|
| h=1 | 0.921 | 0.954 | OK (within 0.05) | 4.30 |
| h=7 | 0.878 | 0.90 | MISCAL (>0.05) | 5.72 |
| h=30 | 0.734 | 0.90 | MISCAL (>0.05) | 6.95 |

## Known Issues

### R-FC-01: Raw NWP Beats PERN Blend
- Raw archived NWP outperforms PERN's blend at 1d (-13.4%) and 7d (-55.2%)
- The blend is losing information the raw forecast carries
- Fix: Feed raw archived NWP into h=7 ensemble (R-F3)

### R-FC-02: No Real NWP Forecast Skill
- All NWP numbers use ERA5 reanalysis (near-truth), not real forecast
- Real forecast skill with lead time unmeasured
- Fix: Accumulate 3+ weeks of real NWP snapshots

### R-FC-03: Station Track Exploratory
- 3 stations (need 5), 1,534 cases (need 3,000)
- With-NWP worse than without-NWP for station observations
- Fix: Station-aware MOS calibration (R-F2)

### R-FC-04: 7d/30d Interval Miscalibration
- Conformal table calibrated on anomaly-center residuals but served center is MOS-blend
- Fix: Per-method conformal recalibration (R-F1) — code ready, artifact not rebuilt

## Prospective NWP Snapshot Protocol

To measure real forecast skill:
1. Schedule daily Open-Meteo 16-day forecast snapshots per grid point
2. Record: issuance time, forecast lead time, valid time, forecast value, observation source, model/version
3. Store in `data/nwp_live/YYYY-MM-DD.csv`
4. Run `eval_nwp.py --live` after 3+ weeks
5. Compare live NWP vs ERA5 proxy; measure skill decay with lead time
6. Promote NWP+MOS only if live gate passes

## Conformal Calibration Methodology

- Method: Conditional conformal (month × seasonal-volatility × |anomaly| tercile)
- Calibration: 60/40 split on calibration slice
- Alpha tuning: Target top of coverage band on holdout
- Inflation: Holdout gap inflation, capped by width budget
- Finite-sample correction: ceil((n+1)*(1-alpha))/n

## Artifact Traceability

- Artifact: `models/forecast_artifact.joblib` (1,035,165 bytes)
- Version: stored in artifact metadata
- Training data: `data/real_history_3y.csv` (2023-08-11 to 2026-08-07)
- NWP input: `data/nwp_era5.csv` (ERA5 proxy)
- Build script: `build_forecast_artifact.py`
- Meta file: `models/forecast_artifact_meta.json`

## What the Benchmark Does NOT Prove

- Does not validate air quality forecasts (synthetic labels)
- Does not validate virtual sensors
- Does not validate the complete platform
- Does not establish production readiness
- ERA5 proxy overstates live forecast skill
