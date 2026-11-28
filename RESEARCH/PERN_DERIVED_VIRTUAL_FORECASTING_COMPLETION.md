# PERN Derived Virtual Forecasting Completion

## Date
2026-11-13 04:05:53

## Status
PARTIALLY_IMPLEMENTED

## 1. Existing Implementation Audit

### Physical Sensor Forecasting
- Status: IMPLEMENTED
- Location: pern-backend/services/ai-forecast-client.js (proxy to pern-ai)
- Method: Calibrated multi-horizon temperature forecast (1/7/30-day)
- Endpoint: POST /api/ai-tools/forecast
- Evidence: Backend test ai-forecast.test.js passes (3 tests)

### Virtual Sensor Registry (Frontend)
- Status: IMPLEMENTED
- Location: pern-frontend/src/lib/virtual-sensors.ts, pern-frontend/src/lib/virtual-sensor-estimators/
- Variables: 10 virtual sensors (AQI, WQI, BOD, Heat Index, Thermal Comfort, Ammonia, pH, Turbidity, EHI, Environmental Risk)
- Formulas: EPA-standard AQI, WQI from TDS/pH/turbidity/DO, BOD from DO/water temp/pH, etc.

### Backend Derived Virtual Forecasting
- Status: NOT_IMPLEMENTED
- Gap: No backend orchestration for derived virtual sensor forecasting
- The frontend has formulas but there is no backend pipeline that:
  1. Retrieves historical physical sensor observations
  2. Generates forecasts for required inputs
  3. Aligns forecast timestamps
  4. Applies the virtual sensor formula to forecasted inputs
  5. Stores/returns the derived forecast with provenance

### ML Virtual Sensor Forecasting
- Status: SCIENTIFICALLY_INELIGIBLE (preserved)
- Reason: No independent reference targets or approved models

## 2. Dependency Map

| Virtual Sensor | Formula | Inputs | Input Source | Units | Eligibility | Forecast Method | Limitations |
|---|---|---|---|---|---|---|---|
| AQI | EPA multi-pollutant (worst pollutant) | PM2.5, PM10, NO2, O3, SO2, CO | Physical sensors | AQI index | Supported (formula-derived) | Derived input forecast | Requires calibrated PM sensors |
| WQI | Weighted composite | TDS, pH, turbidity, DO | Physical sensors | WQI index | Supported (formula-derived) | Derived input forecast | Requires calibrated water sensors |
| BOD | DO-based estimation | DO, water temp, pH | Physical sensors | mg/L | Supported (formula-derived) | Derived input forecast | Requires calibrated DO sensor |
| Heat Index | NWS formula | Temperature, humidity | Physical sensors | °C | Supported (formula-derived) | Derived input forecast | Requires calibrated temp/humidity |
| Thermal Comfort | PMV/PPD based | Temperature, humidity, air velocity | Physical sensors | Index | Supported (formula-derived) | Derived input forecast | Requires multiple calibrated inputs |
| EHI | Environmental Health Index | Multiple environmental params | Physical sensors | 0-100 | Supported (formula-derived) | Derived input forecast | Composite, needs all inputs |

## 3. Implementation Gap Analysis

### What EXISTS:
- Frontend virtual sensor formulas (tested)
- Backend temperature forecast proxy (pern-ai)
- Research engine with experiment/benchmark/model governance
- Scientific validation service

### What is MISSING:
- Backend derived virtual sensor forecast endpoint
- Backend orchestration: input forecast retrieval → timestamp alignment → formula application → provenance
- Historical evaluation for derived virtual forecasts
- Prediction Center integration for virtual sensor forecasts
- Uncertainty propagation through formulas

### What is BLOCKED:
- ML virtual sensor forecasting (scientifically ineligible)
- Backend derived forecasting (no backend implementation yet)

## 4. Scientific Integrity Preserved
- ML virtual sensor forecasting remains SCIENTIFICALLY_INELIGIBLE
- No fabricated data or predictions
- No arbitrary formula substitution
- All limitations documented

## 5. Recommendations
1. Implement backend derived virtual sensor forecast service
2. Add forecast endpoint for eligible virtual sensors
3. Integrate with Prediction Center
4. Build historical evaluation pipeline
5. Preserve scientific eligibility restrictions
