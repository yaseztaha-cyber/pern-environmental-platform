# DATA_QUALITY_AND_REFERENCE_REPORT.md

## Datasets Audited (pern-ai/data)

| File | Rows | Duplicates | Missing values | Notes |
|---|---|---|---|---|
| air_labeled.csv | 1904 | 0 | 0 | air features + target |
| nwp_era5.csv | 17488 | 0 | 0 | ERA5 proxy |
| real_history.csv | 11648 | 0 | 0 | historical |
| real_history_3y.csv | 17488 | 0 | 0 | 3y history |
| real_history_5y.csv | 29168 | 0 | 0 | 5y history |
| real_labeled.csv | 1888 | 0 | 0 | labeled target |

## Findings

- No missing values or duplicates in labeled datasets.
- Targets are present (supervised learning eligible for forecasting task).
- However, targets represent a labeled environmental variable; independent physical reference measurement provenance is not documented (likely derived/external). Treat as provisional.
- No calibrated reference instrument metadata in repo.

## Physical Sensor Calibration

BLOCKED_REFERENCE_DATA_REQUIRED: no calibrated reference measurements available.

## ML Training Eligibility

Forecasting: eligible (chronological split, existing pipeline).
Physical calibration: blocked.
Virtual sensor ML estimation: blocked (no independent target measurements).
