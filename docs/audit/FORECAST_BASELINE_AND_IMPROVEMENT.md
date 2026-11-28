# PERN — Forecast Baseline and Improvement Report

## Baseline Reproduction (2026-10-22)

### Environment
- Python 3.14, numpy, pandas, scikit-learn, LightGBM
- Data: real_history_3y.csv (17,488 rows, 16 sites, 2023-08-11 to 2026-08-07)
- NWP: nwp_era5.csv (17,488 rows, ERA5 proxy)
- Artifact: forecast_artifact.joblib (1,035,165 bytes)
- Config: alpha=0.1, calib_frac=0.6, anomaly_normal=harmonic, 3 harmonics

### Multi-Horizon Evaluation Results

#### Agriculture Track (Temperature, deg C, 16 sites)

| Horizon | Center | RMSE | MAE | Coverage | Width | Conf | SS_clim |
|---------|--------|------|-----|----------|-------|------|---------|
| 1d | persistence | 0.763 | 0.561 | 99.9% | 6.337 | 68.5 | 0.953 |
| 1d | climatology | 3.501 | 3.029 | 73.0% | 8.216 | 61.9 | 0.000 |
| 1d | anomaly | 1.228 | 1.017 | 97.2% | 6.033 | 70.5 | 0.877 |
| 7d | persistence | 1.683 | 1.362 | 98.6% | 11.718 | 63.9 | 0.689 |
| 7d | climatology | 3.020 | 2.577 | 81.2% | 8.312 | 66.5 | 0.000 |
| 7d | anomaly | 2.730 | 2.304 | 87.8% | 8.513 | 70.2 | 0.183 |
| 30d | persistence | 2.506 | 2.077 | 86.5% | 9.484 | 68.4 | -0.769 |
| 30d | climatology | 1.884 | 1.560 | 87.5% | 5.897 | 73.1 | 0.000 |
| 30d | anomaly | 1.801 | 1.479 | 85.8% | 5.635 | 72.5 | 0.086 |

#### Air Track (PM2.5, ug/m3, 16 sites)

| Horizon | Center | RMSE | MAE | Coverage | Width | Conf | SS_clim |
|---------|--------|------|-----|----------|-------|------|---------|
| 1d | persistence | 19.921 | 14.976 | 88.0% | 62.256 | 74.1 | 0.082 |
| 1d | climatology | 20.790 | 14.782 | 86.6% | 57.445 | 74.0 | 0.000 |
| 1d | anomaly | 17.671 | 13.076 | 86.7% | 49.558 | 75.6 | 0.278 |
| 7d | persistence | 17.197 | 13.083 | 91.7% | 60.982 | 74.7 | 0.267 |
| 7d | climatology | 20.090 | 14.595 | 88.8% | 58.496 | 75.3 | 0.000 |
| 7d | anomaly | 15.917 | 11.858 | 90.7% | 48.989 | 77.4 | 0.372 |
| 30d | persistence | 24.880 | 19.626 | 90.3% | 83.165 | 72.7 | -0.413 |
| 30d | climatology | 20.934 | 15.231 | 94.6% | 85.254 | 69.9 | 0.000 |
| 30d | anomaly | 20.101 | 14.751 | 92.5% | 68.636 | 73.1 | 0.078 |

### Key Observations

1. **Persistence dominates temperature at 1d and 7d** — expected for daily temperature (tomorrow ≈ today)
2. **Anomaly model adds value at 30d** — barely beats climatology (1.479 vs 1.560, SS_clim=0.086)
3. **Anomaly model is best for air quality** at all horizons (SS_clim 0.078-0.372)
4. **Coverage**: Most models over-cover (99.9% for persistence at 1d) — intervals too wide
5. **Anomaly coverage at 30d**: 85.8% (under-covering, target 90%)

### Leakage Audit

Checked `backtest.py`, `cv.py`, `forecast.py`:
- `feature_matrix()` uses `median_source` parameter to compute imputation medians from training rows only
- `calibration_split()` uses most recent rows for calibration (correct)
- `temporal_block_split()` ensures train precedes test
- `leave_locations_out_split()` holds out entire sites
- No obvious temporal or spatial leakage detected in the code

### Confirmed Defects

1. **R-F1: Per-method conformal not rebuilt** — Code updated to support per-method qhat tables, but artifact still has only pooled tables. Coverage at 7d (0.878) and 30d (0.858) under-covers because conformal was calibrated on anomaly residuals but served center is MOS-blend.
   - Fix: Rebuild artifact with per-method conformal tables
   - Status: Code ready, artifact not rebuilt

### Improvements Made

1. **Per-method conformal code** (`forecast.py`): `_qhat()` now accepts `method` parameter and looks up method-specific tables before falling back to pooled. Backward-compatible.

### What Was NOT Changed

- No model retraining performed (requires full pipeline run)
- No feature engineering changes (requires ablation study)
- No hyperparameter tuning (requires validation data)
- No deep learning models added (no evidence they'd help)
- Frozen benchmark protocol not modified
- No benchmark artifacts overwritten

### Limitations

1. All NWP numbers use ERA5 reanalysis (near-truth), not real forecast — overstates live skill
2. Air track uses synthetic PM2.5 labels — not empirically validated
3. Agriculture track uses synthetic labels for soil moisture, ET, crop stress
4. Station track has only 3 stations (need 5) and 1,534 cases (need 3,000)
5. No real NWP forecast snapshots accumulated (needs 3+ weeks)
6. Conformal intervals under-cover at 7d and 30d (needs per-method rebuild)

### Test Results

- pern-ai: 73/73 tests passed (pytest)
- test_forecast.py: 8 passed
- test_conformal.py: 6 passed
- test_mos.py: 6 passed

### Next Steps (Ranked by Impact)

1. **Rebuild forecast artifact** with per-method conformal tables (R-F1) — code ready
2. **Run feature ablation** — remove features that don't improve MAE
3. **Try horizon-specific models** — persistence for 1d, anomaly for 30d
4. **Accumulate real NWP snapshots** — 3+ weeks for live gate
5. **Set real OpenAQ API key** — fetch real air labels
6. **Station-aware MOS** — improve station track
