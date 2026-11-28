# Virtual Sensor and Forecast Eligibility Audit

## Classification

### Category A — Formula-derived virtual indicators

Implemented in `pern-frontend/src/lib/virtual-sensors.ts` and `pern-frontend/src/lib/virtual-sensor-estimators/`:

- AQI (from PM2.5/PM10)
- WQI (from TDS, pH, turbidity, DO)
- BOD (from DO, water temp, pH)
- Heat index, apparent temperature, WBGT
- Thermal comfort
- Ammonia estimate
- pH estimate
- Turbidity estimate
- EHI-related derived indicators

These are deterministic formulas. Their forecast eligibility depends on forecast availability for all required physical inputs.

### Category B — ML-estimated virtual sensors

- PERN temperature forecast artifact (`pern-ai`) is a physical-variable model, not an independent virtual sensor ML model.
- No independently validated ML virtual sensor model with separate reference targets is currently approved.

### Category C — Experimental / unsupported

- Any virtual sensor whose inputs are uncalibrated or whose formula is app-defined (e.g. MQ-135-based, analog CO2/VOC, GP2Y raw dust) must remain experimental for forecasting.
- Virtual sensors derived from uncalibrated pH/TDS/temperature inputs cannot be presented as validated measurements.

## Forecast eligibility

- Formula-derived virtual sensors: eligible only via Method A (derived forecast from predicted inputs), subject to input forecast availability and validity.
- ML virtual sensors: ineligible unless independent reference targets and governance approval exist.
- Unsupported: mark unavailable and explain why.

## Scientific limitations preserved

- DHT22/LM35 temperature may be uncalibrated.
- Humidity may be uncalibrated.
- HW-828 pH uncalibrated.
- TDS V1.0 calibration uncertain.
- MQ-135 not validated pollutant-specific concentration.
- Analog CO2/VOC not validated concentrations.
- GP2Y raw dust voltage not calibrated PM2.5.

## Status

- Physical sensor forecasting: IMPLEMENTED (temperature-focused, calibrated artifact).
- Derived virtual sensor forecasting: PARTIALLY_IMPLEMENTED (client formulas exist; backend derived-forecast orchestration not yet first-class).
- ML virtual sensor forecasting: SCIENTIFICALLY_INELIGIBLE (no independent targets).
