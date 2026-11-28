# PERN Derived Forecast Evaluation

## Date
2026-11-13 04:06:19

## Status
NOT_EVALUATED

## Reason
Backend derived virtual sensor forecasting is not yet implemented. No derived virtual forecasts have been generated or evaluated.

## What Would Be Required
1. Backend derived virtual sensor forecast service
2. Historical data for input variables
3. Input forecasts for all required physical sensors
4. Formula application to forecasted inputs
5. Comparison against actual virtual sensor outputs at future timestamps
6. Chronological evaluation windows

## Evaluation Metrics (Planned)
- MAE (Mean Absolute Error)
- RMSE (Root Mean Square Error)
- Bias
- Horizon-specific errors (1-day, 7-day, 30-day)
- Prediction interval coverage (when intervals available)

## Baseline Comparisons (Planned)
- Persistence baseline (last observed value)
- Climatology baseline (historical average for same time-of-day/season)

## Important Scientific Distinction
Comparing a derived forecast against the same formula applied to future observed inputs measures forecasting error relative to the derived indicator. It does NOT independently validate the indicator as a real-world environmental measurement.

## Current Status
- Physical sensor forecasting: EVALUATED (temperature, pern-ai benchmark)
- Derived virtual sensor forecasting: NOT_EVALUATED (not implemented)
- ML virtual sensor forecasting: SCIENTIFICALLY_INELIGIBLE
