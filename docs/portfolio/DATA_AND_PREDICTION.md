# PERN — Data & Prediction

## Overview

This document describes the scientific data layer of PERN in depth, covering provenance, units, validation, virtual sensors, forecasting, trust scoring, and scientific assumptions.

---

## 1. Provenance Categories

Every persisted reading carries a `provenance` value and an optional `source` string. Provenance answers "WHAT is this value?"; source answers "WHERE did it come from?"

| Value | Meaning |
|-------|---------|
| measured | Direct device/transport reading (MQTT, HTTP, WebSocket) |
| external_observation | Value from an external provider (WAQI, OpenAQ, CAMS, NASA FIRMS, etc.) |
| simulated | Synthetic demo data (device-simulator.js or adapter _simulate). Never presented as measured |
| derived | Computed from other readings (EHI composite, WQI, AQI) |
| forecast | Model output (pern-ai calibrated forecast / Holt heuristic outlook) |
| unknown | Legacy rows that predate provenance tracking; never rewritten to a claimed origin |

### Resolution Precedence (resolveIngestProvenance)
1. Explicit valid declaration in the ingest payload wins
2. Known simulator device IDs (ESP32-Cairo-001, NodeMCU-Delta-02) → simulated, source device-simulator (stamped even if undeclared)
3. MQTT device defaults → measured
4. Everything else → unknown

### Anti-Fabrication Rules
- All 7 external-data adapters flag synthetic output (simulated: true)
- fetchFromSource refuses flagged/empty data: no persist, no republish, no trust scoring
- Per-source status (ok/unavailable/never_fetched) surfaced in getStats().sources and runGlobalScan().unavailable_sources
- The Cairo-biased _simulateSourceData generator was deleted; neutral simulation (no coordinates) used only when location is genuinely unknown
- Seed (POST /demo) writes 20 readings to isolated demo_readings table only; saveSensorReading provably not called
- Legacy NULL-provenance rows read back as unknown; external_readings provenance ALTER defaults to 'unknown'

### Persisted Columns
- provenance + source on sensor_readings, device_readings, ehi_history (default derived), external_readings (default unknown)
- New isolated demo_readings table (always simulated)

---

## 2. Unit System

### Canonical Units (CANONICAL_UNITS in pern-backend/lib/units.js)

| Parameter | Canonical Unit | Notes |
|-----------|---------------|-------|
| pm25, pm10 | ug/m3 | |
| co, no, o2, so2, o3, ch4, hcho, voc | ppb | gases |
| nh3 | ppm | exception |
| co2, tds | ppm | |
| temperature, wT, tmp, temp | deg C | |
| humidity, hum, sm | % | |
| wind_speed, wind | m/s | |
| pressure | hPa | |
| precipitation | mm | |
| dO | mg/L | dissolved oxygen |
| tb | NTU | turbidity |
| light | lux | |
| ph, mq | unitless | index |
| aqi, iaqi | index | AQI/IAQI scale 0-500 |

### Unit Resolution
- PARAM_ALIASES maps legacy keys to canonical keys for unit lookup only (e.g. wt→wT, do→dO, tmp/temp→temperature). Keys are never renamed
- ASSUMED_SOURCE_UNITS documents the unit attached to legacy bare numbers
- normalizeUnit() accepts ug/m3 spellings, ppm/ppb, m/s/kmh, deg C...; unrecognized spellings preserved verbatim
- convertValue() performs ppb↔ug/m3 conversion using molar mass at 25°C (24.45 L/mol)
- toCanonical(param, value, declaredUnit) returns {value, unit, unit_source: declared|assumed|unknown, source_unit}

### Frontend Mirror (pern-frontend/src/lib/units.ts)
- Exports ppbToMicrograms, microgramsToPpb, msToKmh, kmhToMs with same contract
- whoCompliance converts canonical ppb gases to guideline ug/m3 (and CO to mg/m3) before comparison
- constants.ts and device-profiles.ts mark mq as unitless (MQ135 relative index)

### Unit Contradictions Resolved (F-07)
- CO: ppb↔ug/m3 via molar mass; thresholds canonical 9,000/25,000 ppb (NAAQS 8-h/1-h)
- AQI: real EPA PM2.5 computation (40 CFR Part 58 App G), not 500 - subIndex*5
- Wind: Open-Meteo queried with wind_speed_unit=ms; canonical m/s throughout; plume advection rewritten (meteorological FROM→travel TO bearing, 1°≈111 km/lat cosine)
- pH/TDS: anchored to EPA secondary range (6.5-8.5, 500 ppm)

---

## 3. Validation Rules

### Input Validation (pern-backend/lib/sensor-validation.js)
- Rejects (never coerces): null firmware error markers, booleans, NaN/Infinity, empty strings, non-object payloads
- Numeric strings converted: "12.5" → 12.5 for JSON bridges
- Key hygiene: ≤32 keys, ≤40 chars, [A-Za-z][A-Za-z0-9_]*
- Physical-plausibility bounds only where unambiguous:
  - Non-negative: pm*, co2, tds, dO, hum, mq/mq135, light, wind
  - ph: [0, 14]
  - hum/sm: [0, 100]
  - tmp/wT: [-90, 60]
  - pressure: [300, 1100]
  - co2: ≤1e5
  - pm: ≤1e4
- Unknown keys with finite values pass (no invented limits)
- Returns {accepted, rejected} per key; all-invalid readings are not stored/broadcast (400 + rejected map)

### Timestamp Gate (pern-backend/lib/timestamps.js)
- Single ingest choke point accepts only [2020-01-01, now+5min] epoch ms (or parseable date strings)
- Firmware uptime millis() and implausible values replaced with server receive time + flagged (timestamp_corrected)
- Absent timestamps are server-stamped (not "corrected")
- Persisted per-reading as sensor_readings.timestamp_corrected

### Idempotency (pern-backend/models/sensor.js)
- INSERT ... SELECT ... WHERE NOT EXISTS on (device_id, timestamp, sensors::jsonb)
- Skips identical retries (HTTP timeout resend, MQTT redelivery)
- Different payload at same timestamp still stored
- jsonb equality ignores key order
- Explicit ::text/::bigint/::jsonb/::boolean casts required

---

## 4. Virtual Sensors

### 4.1 Virtual Sensor CRUD
- **Source**: `pern-backend/services/satellite-engine.js`, `pern-backend/routes/global-v3.js`
- **Purpose**: Create/list/get/delete virtual sensors at GPS coordinates
- **Data source**: CAMS (Open-Meteo Air Quality API) for real satellite-derived air quality
- **Fallback**: Deterministic simulation when offline / ENABLE_REAL_DATA=false
- **Parameters**: no2, o3, so2, co, ch4, pm25, aerosol_index (ug/m3 or unitless)
- **RBAC**: supervisor+ for POST/DELETE
- **Status**: Implemented, not empirically validated against real measurements

### 4.2 Virtual Sensor Types (10 soft sensors)
Computed in `pern-frontend/src/lib/virtual-sensors.ts`:

1. **Air Quality Index (AQI)**: EPA PM2.5 AQI (40 CFR Part 58 App G, piecewise-linear)
2. **Water Quality Index (WQI)**: NSF WQI implementation (Brown et al. 1970)
3. **Environmental Health Index (EHI)**: Composite of 5 sub-indices (weights 30/25/20/15/10, clamped 18-96)
4. **Risk Score**: Environmental risk assessment
5. **Indoor Air Quality**: CO2-based indoor air assessment (ASHRAE 62.1)
6. **Corrosion Index**: Environmental corrosion prediction
7. **BOD Estimate**: Biological oxygen demand estimation
8. **Thermal Comfort**: ASHRAE 55-based comfort index
9. **Agricultural Suitability**: Soil and climate suitability
10. **Human Exposure**: Cumulative exposure assessment

### 4.3 EHI (Environmental Health Index)
- **Source**: `pern-backend/services/analysis-engine.js` + `pern-frontend/src/lib/scientific-ehi.ts`
- **Composite**: 5 sub-indices with weights 30/25/20/15/10 (engineering choices, no standard defines them)
- **Clamp**: 18-96 (avoids absolute 0/100 claims)
- **Basis**: Every sub-index carries basis (standard/application) + explicit source string
- **Coverage**: weightCovered, includedSensors, missingSensors for transparency
- **Categories**: Excellent ≥80, Good ≥60, Moderate ≥40, Poor ≥20, Critical <20
- **Cross-runtime parity**: Backend (ehi-category.js) and frontend (scientific-ehi.ts) share bands, locked to parity-fixtures/ehi-aqi.json
- **Limitations**: Weights are engineering choices; confidence is coverage-based, not statistical

### 4.4 AQI (Air Quality Index)
- **Source**: `pern-frontend/src/lib/epa-standards.ts` (epaAQI), `pern-frontend/src/lib/scientific-ehi.ts` (pm25ToAqi delegates)
- **Method**: EPA PM2.5 AQI (40 CFR Part 58 App G, piecewise-linear interpolation)
- **Breakpoints**: 0-9 (Good), 9.1-35.4 (Moderate), 35.5-55.4 (USG), 55.5-125.4 (Unhealthy), 125.5-225.4 (Very Unhealthy), 225.5-325.4 (Hazardous), >325.4 (caps at 500)
- **Limitation**: Uses 2012 pre-May-2024 breakpoints (EPA 2024 final rule moved Good upper bound 12.0→9.0, Unhealthy upper →125.4). Documented discrepancy R-F4

### 4.5 WQI (Water Quality Index)
- **Source**: `pern-frontend/src/lib/epa-standards.ts` (nsfWQI), `pern-frontend/src/lib/virtual-sensors.ts` (calculateWQI fallback)
- **Method**: NSF WQI (Brown et al. 1970)
- **Fallback**: pH-deviation penalty (|pH-7.5|*18, EPA secondary midpoint 7.5)
- **Limitation**: Fallback is simplified; full NSF WQI requires more parameters

---

## 5. Forecasting & Prediction

### 5.1 Calibrated Temperature Forecast (pern-ai)
- **Source**: `pern-ai/app/ml/forecast.py` (ForecastEngine), `pern-backend/routes/ai-tools.js` (proxy)
- **Model**: LightGBM quantile ensemble + conditional conformal calibration
- **Horizons**: 1d, 7d, 30d
- **Lead hierarchy**:
  - h=1: NWP+MOS blend (fallback: anomaly center)
  - h≤7: NWP+MOS blend (fallback: anomaly center)
  - h=30: anomaly center (climatological normal + ρ·anomaly; no NWP by design)
- **Inputs**: obs_temperature, nwp_temperature (archived NWP), target_date, site coordinates
- **Outputs**: center, lower, upper, coverage, confidence_score, method, model_version
- **Intervals**: Conditional conformal bins (month × seasonal-volatility × |anomaly| tercile)
- **Status**: Implemented, 503 when unavailable (no null-200 masking)
- **Limitations**:
  - ERA5 proxy for NWP (near-truth, not real forecast) — real skill unmeasured
  - 7d coverage MISCAL (0.878 vs 0.90 nominal) — conformal calibrated on anomaly residuals, served center is MOS-blend
  - 30d = pure normals (no NWP, by design — 16-day limit)
  - h=7 ensemble edge +0.003 = noise (parsimony gate adopted it anyway)
- **Validation**: Benchmark (run_20261022T121409), test_forecast.py (7 tests)

### 5.2 Confidence Model (pern-ai)
- **Source**: `pern-ai/app/ml/` (LightGBM + CQR), `pern-backend/services/ai-confidence-client.js`
- **Model**: Persistence-residual + split-conformal (PersistenceResidual in app/ml/models.py)
- **Method**: Point forecast IS persistence; conformal layer calibrates residual distribution |target - temperature|
- **Adaptive**: Locality (distance to nearest training site) + feature distance (max per-feature z-score)
- **Outputs**: score (0-100), interval (lower/upper), coverage, method, uncertainty (loc_factor, feat_factor)
- **Status**: Implemented, adaptive, graceful degradation
- **Limitations**:
  - Spatial under-coverage (77.2% for unseen sites) — disclosed
  - Holdout RMSE 0.816, coverage 0.875
  - Air track uses synthetic labels (needs real OpenAQ data)
- **Validation**: 70 pytest, backtest metrics, adaptive-width tests

### 5.3 Prediction Methods Comparison

| Method | Type | Status | Evidence |
|--------|------|--------|----------|
| Calibrated temperature forecast (pern-ai) | Real trained artifact | Implemented + tested | 70 pytest, benchmark, live-verified |
| EHI outlook (Holt heuristic) | Project-specific heuristic | Implemented + relabeled | Honest empty-state gate; no calibrated uncertainty |
| Maintenance prediction | Deterministic fallback | Implemented | No fabricated probabilities; [] + basis note |
| Trend analysis | Heuristic with declared basis | Implemented | basis: 'application', method/confidenceBasis declared |
| Anomaly detection | Z-score based | Implemented | Synchronous, lightweight, curated citations |

---

## 6. Trust Scoring

### 6.1 Trust Hierarchy
See `docs/portfolio/FEATURE_CATALOG.md` section 5.4 for the full table.

### 6.2 Trust Score Formula
```
score = (base_trust * 0.3) +
        (freshness_factor * 0.2) +
        (spatial_consistency * 0.25) +
        (historical_accuracy * 0.15) +
        (calibration_status * 0.1)
```

- freshness_factor = exp(-hours_since_last_reading / 24)
- spatial_consistency = 1 - normalized_deviation_from_trusted_neighbors
- historical_accuracy = AI score/100 or null (excluded, never fabricated)
- calibration_status = 1.0 if verified, 0.5 if uncalibrated (default), 0.0 if known faulty

### 6.3 Key Improvements (B4)
- Freshness was hardcoded (hoursSinceLast = 0 → always 1.0). Now computed from reading's own timestamp with per-source decay
- Calibration was hardcoded at 1.0 → everything persisted as 'verified'. Now: 1.0 only on explicit 'verified'; uncalibrated = 0.0; default = 0.5 (UNCALIBRATED_CREDIT)
- Spatial consistency with no neighbors was 1.0 → now null (unknown, excluded)
- Scoring renormalizes weights over measured factors only
- Unknown source_type → overall: null, no DB write, reason logged

### 6.4 AI Integration
- computeConfidenceWithAI() blends AI score (0-100) into historical_accuracy factor
- When AI unavailable: historical_accuracy = null (excluded, never fabricated)
- method: 'ai' vs 'heuristic' recorded in factors
- aiOverride option for testing

---

## 7. Scientific Assumptions & References

### 7.1 Key Assumptions
1. **Daily-mean temperature**: PERN scores daily-mean temperature, while providers score instantaneous/daily-high forecasts (flatters PERN somewhat)
2. **Persistence dominance**: At 1-day horizon, persistence is the best point forecast; no learned model beats it on daily aggregates
3. **ERA5 proxy**: NWP numbers use ERA5 reanalysis (near-truth), not real forecast — overstates live skill
4. **Single season eval**: ~120-day season, not multi-year statistics
5. **Nile Delta grid**: 16 grid points (lats 30.0/30.5/31.0/31.5, lngs 30.5/31.0/31.5/32.0) — not global
6. **Temperature only**: Forecast model is temperature-only; air quality track uses synthetic labels

### 7.2 Reference Standards
See `pern-backend/services/ai-references.js` for 77 real citations including:
- WHO Global Air Quality Guidelines 2021
- US EPA NAAQS (2024)
- EPA AQI Technical Assistance Document (40 CFR Part 58 App G)
- ASHRAE 62.1-2022, 55-2023
- ISO 7730, 11079, 7243
- NIOSH/OSHA occupational standards
- FAO-56 (crop evapotranspiration)
- Research papers (Dockery 1993, Pope 2002, Burnett 2018, etc.)

### 7.3 Validation Status
| Claim | Status | Evidence |
|-------|--------|----------|
| Calibrated temperature forecast | Real trained artifact | 70 pytest, benchmark, live-verified |
| EHI horizons | Relabeled "Experimental outlook" | No calibrated uncertainty claimed |
| Maintenance failure probability | Removed fabricated probabilities | [] + basis note |
| Trend interval | Declared heuristic | Not statistical |
| Spatial coverage | Disclosed 0.772 < nominal 90% | miscalibration documented |
| Virtual sensors | Constants-based | Not empirically validated |
| Air quality track | Synthetic labels | Needs real OpenAQ data |
| Agriculture track | Synthetic data | Needs real soil moisture observations |

---

## 8. Storage & Export Behavior

### 8.1 Data Retention
- Raw external readings: 90 days
- Aggregated (hourly/daily/weekly): 2 years
- Confidence scores: 30 days (recomputed, not stored permanently)
- Compliance reports: stored as generated PDFs indefinitely
- Wind trajectories: 7 days (forecast data becomes obsolete)
- Plume events: 90 days

### 8.2 Export Formats
- **CSV**: Sensor readings, alerts (with provenance + source columns, formula-injection neutralized)
- **PDF**: Daily summary, water/air quality, risk assessment, compliance reports (pdfkit)
- **Excel**: Spreadsheet-compatible export (xlsx)
- **Honest exports**: 404 EXPORT_EMPTY on empty data (not headers-only 200)

### 8.3 Cache Behavior
- API cache: Redis + in-memory, TTL-based (30s sensors, 60s EHI history, 30s device locations)
- Cache invalidation: On ingest, device/rule mutations
- AI cache: 60s for confidence, 15min for benchmark
- Wind cache: 1 hour (forecast updates hourly)
- Compliance frameworks: In-memory, invalidated on DB update

---

*See `docs/audit/` for detailed gap analysis and `docs/roadmap/` for the full remediation roadmap.*
