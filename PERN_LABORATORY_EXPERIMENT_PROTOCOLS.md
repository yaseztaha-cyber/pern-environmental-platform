# PERN Laboratory Experiment Protocols

## Status: DOCUMENTED (Not Executed)

### Calibration Protocols

#### Air Temperature (LM35/DHT22)
- Reference: NIST-traceable thermometer (±0.1°C)
- Conditions: 0°C, 10°C, 20°C, 30°C, 40°C, 50°C
- Minimum 3 repetitions per condition
- Record: raw value, reference value, ambient humidity, time

#### Relative Humidity (DHT22)
- Reference: NIST-traceable hygrometer (±2%RH)
- Conditions: 20%, 40%, 60%, 80% RH at 25°C
- Minimum 3 repetitions per condition
- Allow 30-minute stabilization

#### PM2.5 (GP2Y1010AU)
- Reference: Calibrated PM2.5 monitor (e.g., TSI DustTrak)
- Conditions: 0, 25, 50, 100, 250, 500 µg/m³
- Requires: controlled dust chamber
- Record: raw voltage, reference concentration, flow rate, temperature

#### pH
- Reference: Buffer solutions (pH 4.00, 7.00, 10.00)
- Procedure: 2-point or 3-point calibration
- Temperature compensation required
- Record: raw voltage, buffer pH, solution temperature

#### TDS
- Reference: Conductivity standard (e.g., 1413 µS/cm)
- Procedure: Immerse in standard, record reading
- Temperature compensation required (25°C reference)
- Record: raw reading, reference value, water temperature

#### Dissolved Oxygen
- Reference: Air-saturated water (100% DO) and zero-oxygen solution
- Procedure: 2-point calibration
- Temperature compensation required
- Record: raw reading, reference %saturation, water temperature

#### Soil Moisture
- Reference: Gravimetric method (oven-dry weight)
- Procedure: Collect soil samples, measure sensor, dry, weigh
- Conditions: Dry, 25%, 50%, 75%, 100% water capacity
- Record: sensor reading, gravimetric moisture, soil type

### Data Collection Templates
- CSV import with schema validation
- Required fields: sensor_id, timestamp, raw_value, reference_value, conditions
- Metadata: operator, location, equipment, procedure version

### Blocked Items
- No reference instruments available
- No controlled test chambers
- No calibration gases
- No oven for gravimetric analysis
EOF
Write-Host "Created PERN_LABORATORY_EXPERIMENT_PROTOCOLS.md"