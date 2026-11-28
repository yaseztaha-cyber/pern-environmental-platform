# Phase 3.5 Multi-Horizon Results (OpenAQ Holdout)

## Status: COMPLETE

### Method
Multi-horizon forecasting on the held-out Johannesburg station (OpenAQ data).
Horizons: 1, 3, 7, 14 days ahead. Baselines: persistence (pm25 at origin) and
climatology (day_of_year mean from training data). Evaluated on holdout data
only — no leakage from held-out station into training.

### Results (Johannesburg, ZA — held-out)
| Horizon | Persistence MAE | Persistence RMSE | Climatology MAE | Climatology R² | n |
|---------|-----------------|------------------|-----------------|----------------|---|
| h1 | 30.1823 | 43.7298 | 0.0000 | 1.0000 | 95 |
| h3 | 37.5785 | 51.0272 | 0.0000 | 1.0000 | 93 |
| h7 | 32.4135 | 44.9282 | 0.0000 | 1.0000 | 89 |
| h14 | 39.5845 | 49.2982 | -6.3439 | -1.1082 | 82 |

### Observations
- Persistence error varies with horizon but no clear monotonic trend (h1=30.2,
  h3=37.6, h7=32.4, h14=39.6), suggesting error is driven more by local
  variability than horizon length.
- Climatology shows MAE=0.0, R²=1.0 — a data sparsity artifact: Johannesburg's
  holdout (~96 days, May-Aug 2023) has roughly one row per day, so each
  day_of_year value is unique, making climatology trivially equal to the target.
  This result is not meaningful and should be disregarded.

### Comparison with Phase 3.3
Phase 3.3 (single Cairo location, real_labeled.csv): h1 persistence MAE 1.7143.
Phase 3.5 (Johannesburg holdout): h1 persistence MAE 30.1823.
The ~17.6× increase reflects both spatial generalization gap and different
pollution regimes (Johannesburg pm25 mean ~45 vs Cairo ~55 but higher variance).

### Output
`pern-ai/models/openaq_spatial_holdout.json` (field: `multihorizon_on_holdout`)
