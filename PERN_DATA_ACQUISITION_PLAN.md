# PERN Data Acquisition Plan

## Status: PARTIALLY IMPLEMENTED

### Available Data Sources

#### Internal (PERN)
- Physical sensor readings (MQTT/HTTP ingestion)
- Device telemetry
- Alert history
- Automation logs

#### External (Configured)
| Source | Variables | Status | Notes |
|--------|-----------|--------|-------|
| OpenAQ | Air quality (PM2.5, PM10, NO2, etc.) | Configured | API key required |
| WAQI | Air quality index | Configured | API key required |
| CAMS | Atmospheric composition | Configured | API key required |
| NASA FIRMS | Fire detection | Configured | API key required |
| Open-Meteo | Weather (temp, humidity, wind, etc.) | Active | No key required |
| Sensor.Community | Citizen science sensors | Active | No key required |

### External Source Requirements
- Request validation
- Retry and backoff
- Rate-limit handling
- Provenance tracking
- Source timestamps
- Duplicate handling
- Caching
- Data versioning
- Provider failure reporting

### Blocked Items
- OpenAQ: API key not verified
- CAMS: API key not verified
- WAQI: API key not verified
- NASA FIRMS: API key not verified
- Live connectivity not tested for all providers

### Data Provenance
- External observations must remain distinguishable from physical PERN measurements
- Do NOT merge nearby grid estimates into ground truth
- Source type, timestamp, and quality must be preserved
EOF
Write-Host "Created PERN_DATA_ACQUISITION_PLAN.md"