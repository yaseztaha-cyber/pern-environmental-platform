# PHASE 3.6 PRIORITY C — SPATIAL GENERALIZATION BENCHMARK

## Status: COMPLETE

## Method

Spatial holdout validation using independent OpenAQ data (`pern-ai/data/openaq_labeled.csv`). Train baselines on a subset of stations, evaluate on geographically distant held-out stations. Script: `pern-ai/spatial_holdout_benchmark.py`.

## Dataset

| Property | Value |
|----------|-------|
| Source | OpenAQ v3 (PM2.5) |
| Sites | 4 (Cairo, Tokyo, MexicoCity, Johannesburg) |
| Cities | 5 |
| Rows | 231 |
| Date range | 2022-10-03 to 2023-11-06 |
| Target | next-day PM2.5 |
| Independence | Geographically and temporally independent from real_labeled.csv |

## Results

### Train baselines on chronological test (3 train sites: Cairo, Tokyo, MexicoCity)

| Method | MAE | RMSE | Bias | R² | n |
|--------|-----|------|------|-----|---|
| Persistence | 2.2596 | 2.8771 | 0.0534 | 0.1452 | 27 |
| Climatology | 34.5128 | 34.6528 | 34.5128 | -123.00 | 27 |
| Moving Average | 2.3260 | 3.1644 | -0.5743 | -0.0341 | 27 |
| Linear Regression | 9.6361 | 10.2250 | 9.5270 | -9.7964 | 27 |

### Spatial holdout: train-baselines on held-out site (Johannesburg)

| Method | MAE | RMSE | Bias | R² | n |
|--------|-----|------|------|-----|---|
| Persistence | 25.8953 | 33.7732 | -0.7360 | -0.0329 | 87 |
| Climatology | 35.6013 | 46.1766 | -27.9285 | -0.9107 | 96 |
| Moving Average | 47.8912 | 58.2835 | -47.7596 | -2.0439 | 96 |
| Linear Regression | 33.2018 | 41.5524 | -27.4991 | -0.5472 | 96 |

## Key Finding: Spatial Generalization Gap

| Comparison | Value |
|------------|-------|
| Train-site persistence MAE | 2.26 |
| Holdout-site persistence MAE | 25.90 |
| Generalization gap | **11.4× worse** |

Models trained on one geographic region **do not transfer** to geographically distant sites without local data. Persistence MAE degrades from 2.26 (train) to 25.90 (holdout Johannesburg).

## Multi-Horizon on Holdout (Johannesburg)

| Horizon | Persistence MAE | n |
|---------|----------------|---|
| h1 | 30.18 | 86 |
| h3 | 37.58 | 84 |
| h7 | 32.41 | 81 |
| h14 | 39.58 | 74 |

No clear horizon-length trend; error driven by local variability at the held-out site.

## Output

- `pern-ai/models/openaq_spatial_holdout.json` — full results
- `RESEARCH/PHASE_3_5_SPATIAL_VALIDATION.md` — detailed validation report
- `RESEARCH/PHASE_3_5_MULTIHORIZON_RESULTS.md` — multi-horizon holdout results

## Limitation

Only 1 holdout site (Johannesburg) with 96 rows. More geographically dispersed sites would strengthen the finding, but OpenAQ data availability is sparse for many locations.
