# PHASE 3 DATA PROVENANCE

## Data Provenance Framework

### Observation Lifecycle
Physical sensor → Firmware → MQTT/HTTP ingestion → Raw measurement storage → Quality assessment → Calibration correction → Derived measurements → Virtual sensor estimation → Prediction → Decision → Alerts

### Provenance Tracking
- Observation ID (unique)
- Organization ID (tenant)
- Device ID
- Sensor ID
- Timestamp
- Raw value + unit
- Converted value + unit
- Calibration version
- Firmware version
- Device configuration
- Provenance classification
- Quality status
- Source type
- Processing version
- Related input observations

### Provenance Classifications
- MEASURED: Physical sensor reading
- CALIBRATED: Corrected physical reading
- EXTERNAL: Third-party data (OpenAQ, etc.)
- DERIVED: Calculated from other measurements
- ESTIMATED: ML-based virtual sensor
- FORECAST: Predicted value
- SIMULATED: Synthetic/test data

### Virtual Sensor Provenance
- DETERMINISTIC: Standard formula (AQI, heat index)
- APPLICATION_DEFINED: Composite score (EHI, WQI)
- ML_ESTIMATED: Requires independent reference labels

### Data Quality Issues Tracked
- Missing observations
- Duplicate timestamps
- Future timestamps
- Out-of-order timestamps
- Stale sensors
- Impossible values
- Invalid units
- Sudden jumps
- Flatline readings
- Stuck sensors
- Sensor drift
- Noise changes
- Disconnections

### Current Implementation Status
- Provenance classification: IMPLEMENTED (constants defined)
- Raw measurement preservation: IMPLEMENTED (database stores raw values)
- Quality assessment: IMPLEMENTED (stateless function)
- Calibration tracking: IMPLEMENTED (version field)
- Provenance persistence: PARTIAL (not all fields stored)
- Lineage tracking: NOT IMPLEMENTED
EOF
Write-Host "Created PHASE_3_DATA_PROVENANCE.md"