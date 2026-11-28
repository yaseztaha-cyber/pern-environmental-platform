# PERN Scientific Foundation

## Status: IMPLEMENTED (Core)

### Sensor Registry (Source-Backed)

#### Physical Sensors (from firmware and codebase)
| Sensor | Measurement | Unit | Provenance | Calibration Status |
|--------|-------------|------|------------|-------------------|
| LM35/DHT22 | Temperature | °C | Physical measurement | Manufacturer spec |
| DHT22 | Relative Humidity | %RH | Physical measurement | Manufacturer spec |
| TDS sensor | Total Dissolved Solids | ppm | Physical measurement | Requires calibration |
| pH probe | pH | pH | Physical measurement | Requires buffer calibration |
| MQ-135 | Air quality (analog) | ADC counts | Physical measurement | Not gas-specific |
| GP2Y1010AU | Dust (voltage) | V | Physical measurement | Requires reference comparison |
| CO2 sensor | CO2 | ppm | Physical measurement | Manufacturer spec |
| VOC sensor | VOC | ppb | Physical measurement | Manufacturer spec |
| Dissolved O2 | DO | mg/L | Physical measurement | Requires probe calibration |
| Water temp | Water temperature | °C | Physical measurement | Manufacturer spec |
| NH3 | Ammonia | ppm | Physical measurement | Requires calibration |
| Soil moisture | Soil moisture | % | Physical measurement | Requires calibration |

#### Virtual Sensors (from codebase)
| Virtual Sensor | Type | Formula/Method | Provenance |
|---------------|------|----------------|------------|
| AQI | Deterministic (EPA 2024) | EPA PM2.5 breakpoints | Standard formula |
| WQI | Application-defined | pH-based composite | Application score |
| EHI | Application-defined | Environmental Health Index | Application score |
| Thermal Comfort | Deterministic | Heat index formula | Standard formula |
| Indoor Air Score | Application-defined | Composite index | Application score |
| Corrosion Index | Application-defined | Metal corrosion estimate | Application score |
| BOD Estimate | Application-defined | BOD estimation | Application score |
| Agricultural Suitability | Application-defined | Crop suitability score | Application score |
| Eutrophication Risk | Application-defined | Water body risk | Application score |
| Human Exposure Index | Application-defined | Exposure assessment | Application score |

### Data Quality Engine

Implemented in `research-engine.js`:
- Missing value detection (ratio > 10% flagged)
- Duplicate timestamp detection
- Future timestamp detection
- Out-of-order timestamp detection
- Flatline detection (≤2 unique values in 5+ readings)
- Sudden jump detection (3x median threshold)
- Stale data detection (>30 minutes)

### Sensor Health States
- HEALTHY: All quality checks pass
- DEGRADED: Missing values, stale data, or sudden jumps
- SUSPECT: Future timestamps or flatline readings
- CALIBRATION_REQUIRED: Calibration age > 90 days
- INSUFFICIENT_DATA: Data availability < 50%
- DISCONNECTED: No observations

### Cross-Sensor Intelligence
- Pearson correlation between sensor pairs
- Cross-sensor inconsistency detection (temp-humidity, flatline across sensors)
- Strength classification (strong/moderate/weak)

### Evidence Classification
All virtual sensors are classified as either:
- DETERMINISTIC (standard formulas: AQI, thermal comfort)
- APPLICATION_DEFINED (composite scores: EHI, WQI, etc.)
- ML_ESTIMATED (requires independent reference labels)
EOF
Write-Host "Created PERN_SCIENTIFIC_FOUNDATION.md"