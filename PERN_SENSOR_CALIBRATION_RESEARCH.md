# PERN Sensor Calibration Research

## Status: IMPLEMENTED (Core Infrastructure)

### Calibration Experiment Manager

Implemented in `research-engine.js`:
- `fitLinearCalibration(pairedData)` — Fits y = mx + b using least squares
- `compareCalibrationModels(pairedData)` — Compares identity (no correction) vs linear

### Calibration Metrics

| Metric | Description |
|--------|-------------|
| MAE | Mean absolute error |
| RMSE | Root mean squared error |
| Bias | Mean error (systematic offset) |
| Max absolute error | Worst-case error |
| Calibration slope | Linear fit slope |
| Calibration intercept | Linear fit intercept |
| n_samples | Number of paired observations |

### Sensor-Specific Requirements

#### GP2Y1010AU (Dust Sensor)
- Separate raw voltage from estimated dust concentration
- Do NOT claim calibrated PM2.5 without reference comparisons
- Requires: reference PM2.5 instrument, controlled dust chamber

#### MQ-135 (Gas Sensor)
- Raw analog output is NOT gas-specific concentration
- Requires: sensor warm-up, baseline resistance, calibration gases
- Cross-sensitivity must be documented

#### pH Probe
- Requires: buffer solutions (pH 4, 7, 10)
- Temperature compensation needed
- Calibration points must be recorded

#### TDS Sensor
- Verify conversion from electrical conductivity
- Temperature compensation required
- Do NOT substitute air temperature for water temperature

#### Dissolved Oxygen
- Probe calibration required
- Temperature compensation needed
- Reference procedures must be documented

#### LM35 and DHT22
- Keep electrical characteristics separate
- LM35: analog voltage output
- DHT22: digital communication

### When References Are Unavailable
- Calibration infrastructure is implemented and ready
- Data collection templates can be generated
- Synthetic fixtures can be used for software validation
- Physical calibration is BLOCKED_REFERENCE_DATA_REQUIRED

### Blocked Items
- No reference instruments available in this environment
- No calibration gases available
- No controlled test chambers available
- Physical calibration experiments cannot be executed
EOF
Write-Host "Created PERN_SENSOR_CALIBRATION_RESEARCH.md"