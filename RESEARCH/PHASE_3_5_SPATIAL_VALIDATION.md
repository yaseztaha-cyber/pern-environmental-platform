# Phase 3.5 Spatial Validation (OpenAQ Holdout)

## Status: COMPLETE

### Method
Script: `pern-ai/spatial_holdout_benchmark.py`

Spatial holdout: 4 total sites split into 3 training sites and 1 held-out site
(Johannesburg, South Africa). Baselines trained on training sites (chronological
80/20 split) and evaluated on the held-out site to measure spatial generalization.

### Training Baselines (chronological test on train sites)
| Baseline | MAE | RMSE | Bias | R² | n |
|----------|-----|------|------|-----|---|
| Persistence | 2.2596 | 2.8771 | 0.0534 | 0.1452 | 27 |
| Climatology | 34.5128 | 34.6528 | 34.5128 | -123.00 | 27 |
| Moving Average | 2.3260 | 3.1644 | -0.5743 | -0.0341 | 27 |
| Linear Regression | 9.6361 | 10.2250 | 9.5270 | -9.7964 | 27 |

### Spatial Holdout Results (Johannesburg, held-out)
| Baseline | MAE | RMSE | Bias | R² | n |
|----------|-----|------|------|-----|---|
| Persistence | 25.8953 | 33.7732 | -0.7360 | -0.0329 | 87 |
| Climatology | 35.6013 | 46.1766 | -27.9285 | -0.9107 | 96 |
| Moving Average | 47.8912 | 58.2835 | -47.7596 | -2.0439 | 96 |
| Linear Regression | 33.2018 | 41.5524 | -27.4991 | -0.5472 | 96 |

### Spatial Generalization Gap
- Persistence: train MAE 2.26 → holdout MAE 25.90 (11.4× worse)
- This demonstrates significant spatial distribution shift — models trained on
  Cairo/Tokyo/MexicoCity do not generalize to Johannesburg without local data.

### Output
`pern-ai/models/openaq_spatial_holdout.json`

### Caveats
- Johannesburg holdout data spans ~4 months (May-Aug 2023), single season
- Small sample size (96 rows) limits statistical power
- NaN pm25 values masked in metric computation
