# PERN — Integration and Hardware Gaps

## Overview

This document identifies integration gaps, hardware validation gaps, and deployment blockers.

## Hardware Validation

### Firmware
- **Status**: Not compiled or tested
- **Files**: 5 .ino sketches (ESP32_WiFi, ESP32_AirWaterQuality, ArduinoUno_USB, ArduinoUno_Ethernet, ArduinoUno_ESP8266)
- **Blocker**: No arduino-cli or PlatformIO installed; no hardware available
- **MQ sensor scales**: 3 different scales (0-1, 0-100, 0-500) — ambiguous without per-device calibration
- **TDS**: No temperature compensation (DFRobot curve assumes 25°C)
- **Dust**: Raw ADC + V, not calibrated to ug/m3
- **Test procedure**: Install arduino-cli; compile all sketches; flash to device; verify MQTT publish format; compare readings with reference instrument

### Edge Agent
- **Status**: Implemented but not live-tested
- **Files**: `pern-edge/agent.js`
- **Issues**: No env vars in Docker Compose; no healthcheck; no tests
- **Test procedure**: Start edge agent; verify SQLite buffer; verify flush to backend

### Mobile App
- **Status**: Scaffold only, unwired
- **Files**: `pern-mobile/` (App.tsx, components/, screens/, lib/)
- **Issues**: No npm scripts; no build/test commands; API client exists but unwired
- **Test procedure**: Wire npm scripts; run expo build; test API client

## Deployment Gaps

### K8s
- **Status**: Manifests complete but un-deployed
- **Issues**: No images pushed; secrets are placeholders; no DB/MQTT/Redis/Logto workloads
- **Test procedure**: Build and push images; create real secrets; deploy to cluster

### Monitoring
- **Status**: Configured but incomplete
- **Issues**: Frontend has no /metrics endpoint; exporter jobs removed; no alerting rules
- **Test procedure**: Add exporter sidecars; configure alerting

### Docker Compose
- **Status**: Works (8 services)
- **Issues**: No .env_file; pern-edge no env/healthcheck; pern-ai no model volume mount
- **Test procedure**: Run `docker compose up -d --build`; verify all healthchecks

## External Provider Status

| Provider | Key Required | Live Tested | Status |
|----------|-------------|-------------|--------|
| WAQI | Yes | No | Unverified |
| OpenAQ | Yes | No | Unverified (air track depends on this) |
| NASA FIRMS | Yes | No | Unverified |
| CAMS/Sentinel-5P | Yes (CAMS) | No | Unverified |
| NASA POWER | No | No | Unverified |
| Open-Meteo (wind) | No | No | Unverified |
| Sensor.Community | No | No | Unverified |
