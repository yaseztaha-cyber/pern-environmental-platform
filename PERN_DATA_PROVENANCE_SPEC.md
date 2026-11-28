# PERN Data Provenance Specification

## Purpose

This document defines how PERN tracks, displays, and preserves the provenance of all environmental data throughout the platform.

## Provenance Classification System

Every environmental observation in PERN must be classified as exactly one of:

| Code | Label | Definition | Example |
|------|-------|------------|---------|
| `MEASURED` | Measured | Directly observed by a physical instrument | ESP32 DHT22 temperature reading |
| `EXTERNAL` | External | Supplied by an external data provider | OpenAQ air quality reading |
| `DERIVED` | Derived | Calculated from other observations | Environmental Health Index (EHI) |
| `FORECAST` | Forecast | Predicted future value from a model | 7-day temperature forecast |
| `SIMULATED` | Simulated | Produced by a hypothetical scenario | Satellite simulated fallback |
| `UNVERIFIED` | Unverified | Not yet validated to required standard | Untested sensor reading |

## Observation Record Schema

### Required fields for every observation:

```json
{
  "id": "uuid",
  "parameter": "string (sensor key)",
  "value": "number",
  "unit": "string",
  "latitude": "number",
  "longitude": "number",
  "timestamp": "ISO 8601 UTC",
  "ingestion_timestamp": "ISO 8601 UTC",
  "source": "string (source identifier)",
  "device_id": "string (device/station ID)",
  "method": "string (measurement method)",
  "quality_flags": ["array of quality flags"],
  "calibration_status": "string (calibrated/uncalibrated/partial)",
  "processing_status": "string (raw/validated/derived)",
  "provenance": "MEASURED | EXTERNAL | DERIVED | FORECAST | SIMULATED | UNVERIFIED",
  "original_payload": "object (preserved source payload)"
}
```

## Provenance Tracking in PERN

### ESP32 Telemetry (MEASURED)
- **Source**: `esp32-http` (or `mqtt` for MQTT transport)
- **Provenance**: `measured`
- **Quality**: `pending_validation` (Python service offline) or `validated` (Python service available)
- **Quality flags**: `python_service_unavailable` when Python offline; `unknown_sensor:*` for unrecognized channels
- **Calibration**: `uncalibrated` for raw channels (ph_raw, tds_raw, etc.); `calibrated` only when `PH_CALIBRATION_ENABLED=true`

### Satellite Data (EXTERNAL or SIMULATED)
- **Source**: `sentinel_5p_cams` (real) or `sentinel_5p_simulated` (fallback)
- **Provenance**: `external_observation` (real) or `simulated` (fallback)
- **Quality**: Determined by Copernicus service
- **Calibration**: Not applicable (satellite-derived)

### Derived Virtual Sensors (DERIVED)
- **Source**: `derived-virtual-forecast` service
- **Provenance**: `derived`
- **Quality**: Depends on input data quality
- **Calibration**: N/A

### Forecasts (FORECAST)
- **Source**: `pern-ai/benchmark-suite` or `ai-forecast-service`
- **Provenance**: `forecast`
- **Quality**: Based on model evaluation metrics
- **Calibration**: N/A

### ESP32 Raw Channels (UNVERIFIED)
- **Source**: `esp32-http`
- **Provenance**: `measured` (but uncalibrated)
- **Quality**: `uncalibrated` — raw ADC counts, not validated concentrations
- **Calibration**: `uncalibrated` — no calibration applied

## Provenance Display Requirements

### Frontend Display Rules
1. **Every observation** must display its provenance classification
2. **Provenance badge** must be visible and color-coded:
   - MEASURED: green badge
   - EXTERNAL: blue badge
   - DERIVED: purple badge
   - FORECAST: orange badge
   - SIMULATED: gray badge
   - UNVERIFIED: red badge
3. **Raw channels** must display "uncalibrated" badge + per-channel note
4. **Calibrated sensors** must display "calibrated" badge when applicable
5. **Quality flags** must be expandable to show detailed flags
6. **Source identifier** must be shown (e.g., "ESP32 HW-828", "OpenAQ", "Copernicus Sentinel-5P")

### Backend API Response Format
```json
{
  "device_id": "pern-esp32-01",
  "sensors": { "tmp": 27.41, "hum": 54.2, "ph_raw": 2048, ... },
  "provenance": "measured",
  "quality_status": "pending_validation",
  "quality_flags": ["python_service_unavailable"],
  "source": "esp32-http",
  "received_at": "2026-11-17T01:14:17.869Z"
}
```

## Unit Handling

### Never silently change units
- All unit conversions must be explicit
- Converted values must be validated
- Original value + unit must be preserved alongside converted value + unit

### Unit conversion rules
1. Store value in original unit
2. If conversion needed, store both original and converted
3. Validate conversion result is within expected range
4. Flag any conversion as `unit_converted` in quality_flags

## Timestamp Handling

### UTC for internal storage
- All timestamps stored in UTC (ISO 8601)
- Frontend renders in user's selected timezone
- ESP32 timestamps: epoch ms (NTP-synced) or server-stamped if unsynced

### Timestamp validation
- Accept only timestamps within [2020-01-01, now+5min]
- Flag corrections as `timestamp_corrected`
- Never store 1970-epoch timestamps (firmware uptime values)

## Quality Flags

### Standard quality flags
| Flag | Meaning |
|------|---------|
| `python_service_unavailable` | Python validation service offline |
| `unknown_sensor:*` | Sensor key not in registry |
| `timestamp_corrected` | Timestamp replaced with server time |
| `unit_converted` | Unit conversion applied |
| `calibration_missing` | Calibration parameters not available |
| `stale_data` | Data older than freshness threshold |
| `duplicate` | Duplicate sequence detected |
| `out_of_range` | Value outside expected range |

### Quality status values
| Status | Meaning |
|--------|---------|
| `validated` | Passed all validation checks |
| `pending_validation` | Awaiting validation |
| `suspect` | Failed some checks, may still be useful |
| `rejected` | Failed all checks, not stored |

## Provenance in Reports

### Report requirements
- Every report must include provenance for all underlying data
- Distinguish measured values from estimates
- Include data quality summary
- Include source identifiers for all data sources
- Include generation timestamp and method

### Report structure
```json
{
  "type": "daily",
  "generatedAt": "ISO 8601",
  "device": "device_id",
  "summary": { "totalReadings": N, "totalAlerts": N },
  "readings": [{ "device_id", "sensors", "provenance", "received_at", ... }],
  "alerts": [{ "id", "severity", "provenance", ... }],
  "provenance": {
    "sources": ["esp32-http", "openaq"],
    "quality_summary": { "validated": N, "pending": N, "suspect": N },
    "limitations": ["Python service offline during ingestion"]
  }
}
```

## Database Schema

### Provenance columns
| Table | Column | Type | Description |
|-------|--------|------|-------------|
| `device_readings` | `provenance` | VARCHAR | Source classification |
| `device_readings` | `source` | VARCHAR | Transport source (http, mqtt) |
| `device_readings` | `received_at` | TIMESTAMPTZ | Ingestion timestamp (UTC) |
| `sensor_readings` | `provenance` | VARCHAR | Source classification |
| `sensor_readings` | `quality_status` | VARCHAR | Validation result |
| `sensor_readings` | `quality_flags` | JSONB | Array of quality flags |

## ESP32 Specific Provenance

### Raw channels (UNVERIFIED)
- `ph_raw`: Raw ADC counts (0-4095), no calibration
- `ph_adc_voltage_v`: ADC voltage (0-3.3V), measured at pin
- `ph_board_output_voltage_v`: ADC voltage / divider ratio (unverified ratio)
- `tds_raw`: Raw ADC counts, no ppm conversion
- `tds_voltage_v`: ADC voltage, measured at pin
- `mq135_raw`: Raw ADC counts, not gas-specific concentration
- `mq135_voltage_v`: ADC voltage, measured at pin
- `dust_raw`: Raw ADC counts, PM2.5 unavailable (LED timing unverified)
- `dust_voltage_v`: ADC voltage, not calibrated PM2.5

### Calibrated channels (MEASURED)
- `tmp`: DHT22 temperature (°C), valid only when `dht22_ok=1`
- `hum`: DHT22 humidity (%RH), valid only when `dht22_ok=1`
- `ph`: Calibrated pH, only when `ph_calibrated=1`

### Quality flags for ESP32
- `dht22_ok`: 1 if DHT22 read succeeded, 0 if failed
- `ph_calibrated`: 1 if pH calibration enabled and valid, 0 if raw only

---

*Generated on: 2026-11-21*
*Mission: PERN Phase 2: Complete the Environmental Intelligence Platform*
*Status: Provenance specification complete*