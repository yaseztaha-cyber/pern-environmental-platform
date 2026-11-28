# PERN_SENSOR_MASTER_REGISTRY.md

Source-backed sensor registry. Generated from code inspection (no fabricated specs).

## Physical Sensors (from device-profiles.ts and firmware)

| ID | Hardware | Quantity | Unit | Range | Validation Status |
|---|---|---|---|---|---|
| tmp | DHT22 / LM35 | Temperature | °C | -20–60 | Uncalibrated (raw ADC for LM35) |
| hum | DHT22 / analog | Relative humidity | % | 0–100 | Uncalibrated |
| ph | HW-828 + probe | pH | (unitless) | 0–14 | Uncalibrated |
| tds | TDS V1.0 | TDS | ppm | 0–2000 | Uncalibrated, temp compensation unknown |
| mq / mq135 | MQ-135 | Gas index (uncalibrated) | index | 0–5 | NOT a validated PM/gas measurement |
| co2 | (analog) | CO2 | ppm | 400–5000 | Uncalibrated |
| voc | (analog) | VOC | ppb | 0–2000 | Uncalibrated |
| dO | (probe) | Dissolved O2 | mg/L | 0–14 | Uncalibrated |
| wT | (probe) | Water temp | °C | 0–50 | Uncalibrated |
| nh3 | (sensor) | NH3 | ppm | 0–100 | Uncalibrated |
| sm | (probe) | Soil moisture | % | 0–100 | Uncalibrated |
| pm25 | GP2Y1010AU (raw voltage) | PM2.5 (raw) | µg/m³ | 0–500 | NOT calibrated; raw dust voltage |
| dust_volt | GP2Y1010AU | dust voltage | V | 0–5 | Raw |

## Virtual Sensors (from virtual-sensors.ts)

| ID | Name | Inputs | Method | Status |
|---|---|---|---|---|
| aqi | Air Quality Index | pm25,pm10,no2,o3,so2,co,mq | EPA breakpoints + MQ penalty | Implemented (EPA standard) |
| wqi | Water Quality Index | ph,tds,tb,dO,wT | Additive penalty | Implemented (app-defined) |
| risk | Environmental Risk Score | pm25,ph,mq,co2 | Weighted sum | Implemented (app-defined) |
| thermal | Thermal Comfort Index | tmp,hum | Rothfuchs heat index | Implemented (formula) |
| indoor | Indoor Air Score | co2,voc,tmp,hum | Penalty model | Implemented (app-defined) |
| corrosion | Corrosion Index | ph,tds | (see code) | Implemented |
| bod | BOD Estimate | (see code) | (see code) | Implemented |
| agricultural | Agricultural Suitability | (see code) | (see code) | Implemented |
| eutrophication | Eutrophication Risk | (see code) | (see code) | Implemented |
| exposure | Human Exposure Index | (see code) | (see code) | Implemented |

(Additional virtual families listed in mission brief — VDP, VHI, VVPD, etc. — NOT found in current code; treat as not implemented.)

## Composite Indices

AQI (EPA standard), WQI (app-defined), EHI, Risk Score, Thermal Comfort, Indoor Air, Corrosion, BOD, Agricultural Suitability, Eutrophication, Human Exposure. See virtual-sensors.ts.

## Prediction Targets

Time-series forecasting via pern-ai (Python). See pern-ai/ml/forecast.py.

## Reference Data Status

- No calibrated reference instruments documented in repo.
- No independent reference datasets committed.
- Tasks requiring reference labels → BLOCKED_REFERENCE_DATA_REQUIRED.

## Training Eligibility

- Deterministic formulas (thermal heat index, EPA AQI): validate, don't replace with ML.
- ML estimators (virtual sensors from other sensors): blocked until reference data available.
- Physical calibration: blocked until reference measurements available.
- RL (adaptive sampling): simulation environment can be built from historical traces; needs data.

## Current Champion

Existing deterministic formulas + frontend virtual sensors. No ML champion validated.

## Status

PHASE 1 complete (registry). PHASE 2+ require reference data and baseline measurement.
