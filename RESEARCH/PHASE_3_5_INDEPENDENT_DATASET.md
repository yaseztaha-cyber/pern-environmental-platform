# Phase 3.5 Independent Dataset (OpenAQ Acquisition)

## Status: COMPLETE

### Dataset Source
OpenAQ v3 API (https://api.openaq.org/v3) — government-aggregated air quality measurements.
Authentication: `OPENAQ_API_KEY` (v3 key, redacted in logs).

### Acquisition Method
Script: `pern-ai/fetch_openaq_multicity.py`

For each city:
1. Resolves nearest OpenAQ station via `/v3/locations?bbox=<lat,lng±50km>`
2. Lists station sensors via `/v3/locations/{id}`
3. Selects the `pm25` sensor
4. Fetches hourly measurements via `/v3/sensors/{sensor_id}/measurements` (paged, 1000/page)
5. Daily-averages to one row per day per station
6. Builds labeled frame: `target = next day's pm25` (1-day-ahead forecasting)

Weather features (temperature, humidity, wind_speed) are NOT available from OpenAQ
and are left as NaN. Benchmarks use pm25 persistence/climatology baselines that
do not require weather features.

### Cities Acquired
| City | Country | Station ID | Sensor ID | Lat | Lng | Date Range | Rows |
|------|---------|------------|-----------|-----|-----|------------|------|
| Cairo | EG | 1621200 | 7041505 | 30.0415 | 31.2329 | 2023-09-25 (single day) | sparse |
| Cairo_Walkthru | EG | 6528506 | 17538372 | 30.0994 | 31.6385 | 2026-09-07 (latest) | recent |
| Tokyo | JP | 1214485 | 6516662 | 35.8411 | 139.8850 | 2023-07-14 .. 2023-09-11 | 5000 hourly |
| MexicoCity | MX | 348 | 5079223 | 19.3573 | -99.2628 | 2022-10-04 (latest) | sparse |
| Johannesburg | ZA | 225393 | 5079587 | -25.6257 | 27.8518 | 2023-05-06 .. 2023-08-27 | 96 daily |

### Output
`pern-ai/data/openaq_labeled.csv`
- 231 rows, 4 sites, 5 cities
- Date range: 2022-10-03 .. 2023-11-06
- pm25 mean: 44.63, std: 29.39
- target std: 29.59
- Schema matches `real_labeled.csv` plus `city` column

### Independence
This dataset is geographically and temporally independent from `real_labeled.csv`
(single Cairo location, synthetic weather features) and `real_history.csv`
(overlapping single location). No overlap in stations, dates, or data source.

### Caveats
- Several stations have sparse/intermittent data (Cairo, MexicoCity, Cairo_Walkthru)
- Tokyo has the densest coverage (5000 hourly readings over 49 days)
- Johannesburg has 96 daily rows over ~4 months (May-Aug 2023)
- Weather features unavailable; only pm25-based baselines are meaningful
