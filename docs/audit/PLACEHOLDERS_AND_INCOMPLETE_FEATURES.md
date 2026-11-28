# PERN — Placeholders and Incomplete Features

## Overview

This document provides an honest, evidence-based inventory of every placeholder, stub, mock, simulated data source, incomplete feature, and unverified capability found in the PERN repository. It distinguishes between legitimate simulators, harmless examples, intentional fallbacks, and dangerous placeholders masquerading as real capabilities.

---

## 1. Firmware & Hardware (UNVERIFIED)

### F-HW-01: Firmware Not Compiled or Tested on Hardware
- **Files**: `arduino/ESP32_WiFi/ESP32_WiFi.ino`, `arduino/ESP32_AirWaterQuality/ESP32_AirWaterQuality.ino`, `arduino/ArduinoUno_USB/ArduinoUno_USB.ino`, `arduino/ArduinoUno_Ethernet/ArduinoUno_Ethernet.ino`, `arduino/ArduinoUno_ESP8266/ArduinoUno_ESP8266.ino`
- **Evidence**: No arduino-cli or PlatformIO installed; sketches not compiled; no hardware testing performed
- **Impact**: Firmware behavior unverified; sensor readings may not match code assumptions
- **Scope**: Hardware-wide
- **Severity**: P1 (scientific correctness)
- **Verification**: Compile with arduino-cli; flash to device; verify MQTT publish format
- **Acceptance**: Firmware compiles, flashes, and publishes valid JSON to MQTT
- **Status**: Unverified

### F-HW-02: MQ135 Sensor Scale Ambiguity
- **Files**: `arduino/ESP32_WiFi/ESP32_WiFi.ino` (mq index 0-100), `arduino/ESP32_AirWaterQuality/ESP32_AirWaterQuality.ino` (mq ppm estimates), firmware templates in `pern-frontend/src/lib/device-profiles.ts`
- **Evidence**: Firmware uses 3 different scales (0-1 ratio, 0-100 index, 0-500 index); thresholds removed from analysis-engine.js (B5)
- **Impact**: MQ sensor readings cannot be meaningfully thresholded without per-device calibration
- **Scope**: Cross-service (firmware + backend + frontend)
- **Severity**: P1 (data integrity)
- **Verification**: Per-device calibration data needed
- **Acceptance**: Per-device calibration curve stored and applied
- **Status**: Open (thresholds removed, but no calibration system)

### F-HW-03: TDS Temperature Compensation Absent
- **Files**: `arduino/ESP32_WiFi/ESP32_WiFi.ino`
- **Evidence**: Comment states "temperature compensation is absent"
- **Impact**: TDS readings inaccurate at non-25C temperatures
- **Scope**: Firmware
- **Severity**: P2 (accuracy)
- **Status**: Open

### F-HW-04: Dust Sensor Raw ADC (Not Calibrated)
- **Files**: `arduino/ESP32_AirWaterQuality/ESP32_AirWaterQuality.ino`
- **Evidence**: Comment states "dust = raw ADC + V, not ug/m3"
- **Impact**: Dust readings not in standard units; cannot be compared to air quality standards
- **Scope**: Firmware
- **Severity**: P2 (data integrity)
- **Status**: Open

---

## 2. External Data Providers (KEY-GATED, UNVERIFIED LIVE)

### F-EXT-01: WAQI API Not Live-Tested
- **Files**: `pern-backend/services/sources/waqi-source.js`
- **Evidence**: Adapter exists with fetchByGeo/fetchByCity/fetchByStation; simulated fallback on failure; no API key in .env.example beyond placeholder
- **Impact**: WAQI data unverified; synthetic fallback may be used in production
- **Scope**: Service-level
- **Severity**: P2 (data reliability)
- **Verification**: Set WAQI_API_KEY, run fetchByGeo, verify real response
- **Acceptance**: Real WAQI data retrieved and persisted with external_observation provenance
- **Status**: Unverified (key-gated)

### F-EXT-02: OpenAQ API Not Live-Tested
- **Files**: `pern-backend/services/sources/openaq-source.js`, `pern-backend/routes/openaq.js`
- **Evidence**: Adapter exists; route returns 503 on upstream failure (F-16 fix); fetch_openaq_labels.py exists for label generation
- **Impact**: OpenAQ data unverified; air track uses synthetic labels
- **Scope**: Service-level + AI track
- **Severity**: P1 (scientific validity — air track depends on this)
- **Verification**: Set OPENAQ_API_KEY, run fetchByLocation, verify real response
- **Acceptance**: Real OpenAQ data retrieved; air track retrained on real labels
- **Status**: Unverified (key-gated)

### F-EXT-03: NASA FIRMS Not Live-Tested
- **Files**: `pern-backend/services/sources/nasa-firms-source.js`
- **Evidence**: Adapter exists with CSV parsing; simulated fallback on failure
- **Impact**: Fire detection data unverified
- **Scope**: Service-level
- **Severity**: P2 (data reliability)
- **Status**: Unverified (key-gated)

### F-EXT-04: CAMS/Sentinel-5P Not Live-Tested
- **Files**: `pern-backend/services/sources/sentinel5p-source.js`, `pern-backend/services/sources/cams-source.js`, `pern-backend/services/satellite-engine.js`
- **Evidence**: Adapters exist; satellite-engine has _simulateData fallback; cams-source fetchLatest removed (B6), requires fetchByLocation
- **Impact**: Satellite-derived virtual sensors may use simulated data
- **Scope**: Service-level + virtual sensors
- **Severity**: P2 (data reliability)
- **Status**: Unverified (key-gated for CAMS; Open-Meteo AQ is keyless but unverified)

### F-EXT-05: NASA POWER Not Live-Tested
- **Files**: `pern-backend/services/sources/power-source.js`
- **Evidence**: Adapter exists; used in feature-etl; no API key needed (public)
- **Impact**: Feature ETL may use simulated data
- **Scope**: Service-level + AI feature store
- **Severity**: P2 (data reliability)
- **Status**: Unverified

### F-EXT-06: Open-Meteo Wind Not Live-Tested
- **Files**: `pern-backend/services/wind-engine.js`
- **Evidence**: fetchForecast uses Open-Meteo (keyless, 8s timeout); honest unavailability on failure (no simulation)
- **Impact**: Wind/plume features unavailable when Open-Meteo is down
- **Scope**: Service-level
- **Severity**: P3 (by design — honest unavailability)
- **Status**: Implemented (keyless, but live unverified)

---

## 3. Synthetic / Simulated Data

### F-SIM-01: Device Simulator (Labeled)
- **Files**: `pern-backend/device-simulator.js` (active), `pern-backend/simulator.js` (dead code)
- **Evidence**: device-simulator publishes to same MQTT topics as hardware; provenance stamped 'simulated' via resolveIngestProvenance; SIMULATION badge in UI
- **Impact**: Low — properly labeled and isolated
- **Scope**: Isolated (demo_readings not affected; simulator readings go to sensor_readings with provenance='simulated')
- **Severity**: P3 (legitimate, properly labeled)
- **Status**: Resolved (F-05 remediated)

### F-SIM-02: Adapter Synthetic Fallback (Flagged)
- **Files**: All 8 source adapters in `pern-backend/services/sources/`
- **Evidence**: All adapters flag synthetic output (simulated: true); fetchFromSource refuses flagged/empty data; no persist, no republish, no trust scoring
- **Impact**: Low — properly flagged and refused
- **Scope**: Service-level
- **Severity**: P3 (legitimate, properly handled)
- **Status**: Resolved (A5/A6 remediated)

### F-SIM-03: Satellite Engine Simulated Fallback
- **Files**: `pern-backend/services/satellite-engine.js` (_simulateData)
- **Evidence**: _simulateData generates realistic satellite data with urban factor; lastSource = 'sentinel_5p_simulated'
- **Impact**: Virtual sensors may use simulated data without clear indication
- **Scope**: Virtual sensors
- **Severity**: P2 (data integrity — virtual sensors not empirically validated)
- **Status**: Open (simulated fallback exists but provenance tracking unclear for virtual sensors)

### F-SIM-04: Landing Page Simulated Telemetry
- **Files**: `pern-landing/src/` (simulated counters)
- **Evidence**: "LIVE TELEMETRY UPDATED 4S AGO" + "04 NODES ONLINE" with backend unreachable; 94% accuracy presented as product fact
- **Impact**: Misleading marketing claims
- **Scope**: Landing page
- **Severity**: P2 (UX/misleading)
- **Status**: Open (F-18 partially addressed)

### F-SIM-05: NWP/Feature-ETL Synthetic Fallback
- **Files**: `pern-backend/services/feature-etl.js`
- **Evidence**: NWP daily-series fallbacks still synthesize on failure (flagged, out of persisted observation path)
- **Impact**: AI feature store may contain synthetic data
- **Scope**: AI feature pipeline
- **Severity**: P2 (data integrity for AI training)
- **Status**: Open (flagged but not fully resolved)

### F-SIM-06: Air Track Synthetic Labels
- **Files**: `pern-ai/make_real_air_dataset.py`, `pern-ai/fetch_openaq_labels.py`
- **Evidence**: Air track uses synthetic PM2.5 labels (traffic weekday effect, wind dilution, humidity, site emission factors); fetch_openaq_labels.py exists but needs OPENAQ_API_KEY
- **Impact**: Air quality predictions not validated against real data
- **Scope**: AI track
- **Severity**: P1 (scientific validity)
- **Status**: Code-complete, key-gated

### F-SIM-07: Agriculture Track Synthetic Data
- **Files**: `pern-ai/make_history_dataset.py`, `pern-ai/make_real_dataset.py`
- **Evidence**: Agriculture track uses NASA POWER (real meteorology) but labeled with next-day T2M (synthetic labels for soil moisture, ET, etc.)
- **Impact**: Agriculture predictions not validated against real soil moisture observations
- **Scope**: AI track
- **Severity**: P1 (scientific validity)
- **Status**: Partial (real meteorology, synthetic labels for derived variables)

---

## 4. Incomplete Features

### F-INC-01: Mobile App (Scaffold Only)
- **Files**: `pern-mobile/` (App.tsx, components/, screens/, lib/)
- **Evidence**: No npm scripts; no build/test commands; API client exists but unwired
- **Impact**: Mobile users cannot use the platform
- **Scope**: Platform-wide (mobile missing)
- **Severity**: P3 (out of scope for current release)
- **Status**: Open (F-23)

### F-INC-02: CoAP Protocol (Simulated)
- **Files**: `pern-backend/protocols/coap-adapter.js`
- **Evidence**: Simulated adapter; no real CoAP stack
- **Impact**: CoAP devices cannot connect
- **Scope**: Protocol-level
- **Severity**: P3 (by design — simulated)
- **Status**: By design (simulated)

### F-INC-03: LoRaWAN Protocol (Simulated)
- **Files**: `pern-backend/protocols/lorawan-adapter.js`
- **Evidence**: Simulated adapter; no real LoRaWAN stack
- **Impact**: LoRaWAN devices cannot connect
- **Scope**: Protocol-level
- **Severity**: P3 (by design — simulated)
- **Status**: By design (simulated)

### F-INC-04: Support Tickets (In-Memory)
- **Files**: `pern-backend/routes/support.js` (line 8: in-memory array)
- **Evidence**: Tickets stored in memory; lost on restart; no auth
- **Impact**: Support tickets not persistent
- **Scope**: Feature-level
- **Severity**: P2 (data persistence)
- **Status**: Open

### F-INC-05: Two Overlapping Rule Systems
- **Files**: `pern-backend/routes/alerts.js` (alert rules), `pern-backend/routes/alert-rules.js` (alert-rules), `pern-backend/routes/automation-control.js` + `automation-rules.js`
- **Evidence**: /api/alerts/rules and /api/alert-rules both exist; /api/automation split across two routers
- **Impact**: Confusing API; potential data inconsistency
- **Scope**: API-level
- **Severity**: P2 (maintainability)
- **Status**: Open (F-21)

### F-INC-06: No Pagination
- **Files**: All list endpoints
- **Evidence**: List caps present (50-5000 rows); no cursor-based pagination
- **Impact**: Large datasets cannot be efficiently browsed
- **Scope**: Platform-wide
- **Severity**: P3 (performance)
- **Status**: Open

### F-INC-07: No Refresh Token Reuse Detection
- **Files**: `pern-backend/routes/auth.js`, `pern-backend/models/user.js`
- **Evidence**: Logout leaves 30-day refresh valid; no reuse detection
- **Impact**: Stolen refresh tokens remain valid
- **Scope**: Security
- **Severity**: P2 (security)
- **Status**: Open

### F-INC-08: No Org Membership Checks (Remediated)
- **Files**: `pern-backend/middleware/tenant.js`, `pern-backend/middleware/rbac.js`
- **Evidence**: JWT org claim + per-request membership verify implemented (A2)
- **Impact**: Resolved — cross-org access now blocked
- **Scope**: Security
- **Severity**: P0 (was, now fixed)
- **Status**: Fixed

---

## 5. Incomplete Algorithms

### F-ALG-01: Holt Heuristic (Mislabeled Horizons)
- **Files**: `pern-frontend/src/pages/Predictions.tsx`, `pern-frontend/src/lib/prediction-engine.ts`
- **Evidence**: Sample-steps labeled as 24h/48h/7d/30d; confidence uncalibrated; 30-day is linear interpolation
- **Impact**: Users may mistake heuristic outlook for calibrated forecast
- **Scope**: UI-level
- **Severity**: P1 (misleading) — FIXED (relabeled "Experimental outlook")
- **Status**: Fixed (C2)

### F-ALG-02: Maintenance Prediction (No ML)
- **Files**: `pern-backend/services/ai-analysis.js` (predictMaintenanceImpl), `pern-frontend/src/pages/AI.tsx`
- **Evidence**: Deterministic fallback (no ML model); volatile sensors surface as recalibration tasks
- **Impact**: Maintenance predictions are heuristic, not data-driven
- **Scope**: Feature-level
- **Severity**: P2 (accuracy)
- **Status**: Open (no ML model; deterministic only)

### F-ALG-03: Trend Analysis (Heuristic Interval)
- **Files**: `pern-backend/services/ai-analysis.js` (analyzeTrendImpl)
- **Evidence**: basis: 'application', method: 'linear slope ± max(σ, |Δ|, 5%·mean) heuristic — not a calibrated interval', confidenceBasis: '0.4 + 0.5·R² heuristic; not statistical'
- **Impact**: Trend intervals are not statistical confidence intervals
- **Scope**: Feature-level
- **Severity**: P2 (accuracy)
- **Status**: Open (declared as heuristic)

### F-ALG-04: Anomaly Detection (Z-Score Only)
- **Files**: `pern-backend/services/anomaly-detector.js`
- **Evidence**: Z-score based, synchronous, lightweight
- **Impact**: May miss complex anomalies; no ML-based detection
- **Scope**: Feature-level
- **Severity**: P3 (enhancement)
- **Status**: Open

### F-ALG-05: Virtual Sensors (Constants-Based)
- **Files**: `pern-frontend/src/lib/virtual-sensors.ts`, `pern-frontend/src/lib/virtual-sensor-estimators.ts`
- **Evidence**: Constants-based calculations, not empirical; raw sensor inputs may be uncalibrated
- **Impact**: Virtual sensor values not validated against real measurements
- **Scope**: Feature-level
- **Severity**: P1 (scientific validity)
- **Status**: Open

### F-ALG-06: EHI Weights (Engineering Choices)
- **Files**: `pern-backend/services/analysis-engine.js`, `pern-frontend/src/lib/scientific-ehi.ts`
- **Evidence**: Weights 30/25/20/15/10 are engineering choices; no standard defines them; documented in basis/source
- **Impact**: EHI score may not reflect true environmental health
- **Scope**: Feature-level
- **Severity**: P2 (scientific validity)
- **Status**: Open (documented, not validated)

### F-ALG-07: EHI Clamp (18-96)
- **Files**: `pern-backend/services/analysis-engine.js`, `pern-frontend/src/lib/scientific-ehi.ts`
- **Evidence**: Composite clamped 18-96 to avoid absolute 0/100 claims
- **Impact**: Extreme conditions may not be fully represented
- **Scope**: Feature-level
- **Severity**: P3 (by design)
- **Status**: By design (documented)

---

## 6. Unimplemented API Routes

### F-API-01: System Router Mounted 6x (Fixed)
- **Files**: `pern-backend/server.js` (system.js mounted once at root)
- **Evidence**: Remediated — system router mounted once (system-mount.test.js)
- **Status**: Fixed

### F-API-02: Support Tickets (In-Memory, No Persistence)
- **Files**: `pern-backend/routes/support.js` (line 8: in-memory array)
- **Evidence**: Tickets lost on restart; no auth; no DB persistence
- **Impact**: Support system non-functional for production
- **Scope**: Feature-level
- **Severity**: P2 (data persistence)
- **Status**: Open

### F-API-03: Refresh Token Reuse Detection
- **Files**: `pern-backend/routes/auth.js`
- **Evidence**: No reuse detection; stolen refresh tokens remain valid
- **Impact**: Security risk
- **Scope**: Security
- **Severity**: P2 (security)
- **Status**: Open (not implemented)

---

## 7. Missing Firmware Behavior

### F-FW-01: Firmware Not Compiled
- **Files**: All 5 .ino sketches
- **Evidence**: No arduino-cli or PlatformIO; sketches not compiled
- **Impact**: Firmware behavior unverified
- **Scope**: Hardware
- **Severity**: P1 (verification)
- **Status**: Unverified

### F-FW-02: Serial Bridge Requires Manual serialport Install
- **Files**: `arduino/bridge.js`
- **Evidence**: Prerequisites: npm install serialport mqtt (not in package.json)
- **Impact**: Bridge may fail if dependencies not installed
- **Scope**: Tooling
- **Severity**: P3
- **Status**: Open

### F-FW-03: MQTT Test Script Uses Hardcoded Broker
- **Files**: `arduino/mqtt-test.js`
- **Evidence**: BROKER = 'mqtt://localhost:1883' hardcoded
- **Impact**: Cannot test against remote broker
- **Scope**: Testing
- **Severity**: P3
- **Status**: Open

---

## 8. Forecasting/Scientific Features Presented Over-Confidently

### F-SCI-01: 24h 98.3% (ERA5 Proxy)
- **Files**: `pern-ai/models/phase2_eval.json`, `pern-ai/models/benchmark.json`
- **Evidence**: 98.3% within +/-3F using ERA5 reanalysis (near-truth) as NWP input
- **Impact**: Overstates live forecast skill; live target needs 3+ weeks of snapshots
- **Scope**: AI track
- **Severity**: P1 (scientific validity)
- **Status**: Documented (proxy caveat in accuracy plan)

### F-SCI-02: 7d 97.3% (ERA5 Proxy)
- **Files**: `pern-ai/models/benchmark.json`
- **Evidence**: 97.3% using ERA5 proxy; honest no-NWP row is 71.1% (inside NWS 70-80 band)
- **Impact**: Dramatically overstates live skill; NWP+MOS promoted only after live gate
- **Scope**: AI track
- **Severity**: P1 (scientific validity)
- **Status**: Documented (proxy caveat)

### F-SCI-03: Virtual Sensors (Not Empirically Validated)
- **Files**: `pern-backend/services/satellite-engine.js`, `pern-frontend/src/lib/virtual-sensors.ts`
- **Evidence**: Satellite data from CAMS (keyless, hourly); simulated fallback; no comparison with ground truth
- **Impact**: Virtual sensor values may not reflect actual conditions
- **Scope**: Data integrity
- **Severity**: P1 (scientific validity)
- **Status**: Open

### F-SCI-04: Air Quality Track (Synthetic Labels)
- **Files**: `pern-ai/make_real_air_dataset.py`, `pern-ai/fetch_openaq_labels.py`
- **Evidence**: PM2.5 series physically-plausible but synthetic; no real OpenAQ labels
- **Impact**: Air quality predictions not validated
- **Scope**: AI track
- **Severity**: P1 (scientific validity)
- **Status**: Code-complete, key-gated

### F-SCI-05: Agriculture Track (Synthetic Labels)
- **Files**: `pern-ai/make_history_dataset.py`, `pern-ai/make_real_dataset.py`
- **Evidence**: NASA POWER real meteorology but synthetic labels for soil moisture, ET, etc.
- **Impact**: Agriculture predictions not validated against real observations
- **Scope**: AI track
- **Severity**: P1 (scientific validity)
- **Status**: Partial

### F-SCI-06: EPA AQI Breakpoint Discrepancy
- **Files**: `pern-frontend/src/lib/epa-standards.ts`, `parity-fixtures/ehi-aqi.json`
- **Evidence**: Shipped table uses 2012 pre-May-2024 breakpoints; code cites 2024 AQI TAD (89 FR 16202)
- **Impact**: AQI values may be slightly off for certain PM2.5 ranges
- **Scope**: Calculation-level
- **Severity**: P2 (accuracy)
- **Status**: Open (R-F4)

---

## 9. Incomplete Deployment Configurations

### F-DEP-01: K8s Secrets Are Placeholders
- **Files**: `k8s/secret.yaml`
- **Evidence**: All values are REPLACE_ME or empty strings
- **Impact**: Cannot deploy to K8s without manual secret creation
- **Scope**: Deployment
- **Severity**: P1 (deployment blocker)
- **Status**: Open (by design — template)

### F-DEP-02: No K8s Workloads for DB/MQTT/Redis/Logto
- **Files**: `k8s/` (only frontend, backend, pern-ai deployments)
- **Evidence**: No StatefulSets or Deployments for PostgreSQL, Mosquitto, Redis, Logto
- **Impact**: Cannot fully deploy to K8s
- **Scope**: Deployment
- **Severity**: P1 (deployment blocker)
- **Status**: Open

### F-DEP-03: No Container Images Pushed
- **Files**: `k8s/deployment.yaml` (image: ghcr.io/.../latest)
- **Evidence**: Images reference GHCR but may not be pushed
- **Impact**: K8s cannot pull images
- **Scope**: Deployment
- **Severity**: P1 (deployment blocker)
- **Status**: Open

### F-DEP-04: pern-edge No Env/Healthcheck in Compose
- **Files**: `docker-compose.yml` (pern-edge service)
- **Evidence**: No environment variables wired; no healthcheck; no restart policy beyond unless-stopped
- **Impact**: Edge agent may fail silently in production
- **Scope**: Deployment
- **Severity**: P2 (reliability)
- **Status**: Open (F-20)

### F-DEP-05: pern-ai No Model Volume Mount
- **Files**: `docker-compose.yml` (pern-ai service)
- **Evidence**: Model artifacts must be baked into image (Dockerfile COPY models)
- **Impact**: Model updates require image rebuild
- **Scope**: Deployment
- **Severity**: P2 (operational)
- **Status**: Open (by design — baked into image)

### F-DEP-06: Monitoring Exporters Removed
- **Files**: `monitoring/prometheus.yml`
- **Evidence**: Postgres/Redis exporter jobs removed (E4); frontend has no /metrics
- **Impact**: Incomplete monitoring coverage
- **Scope**: Observability
- **Severity**: P3 (monitoring gap)
- **Status**: Open

### F-DEP-07: Logto Compose Issues
- **Files**: `docker-compose.yml` (logto service)
- **Evidence**: ENDPOINT=http://localhost:3001 (may not work in cluster); DB_URL to postgres (needs bootstrap)
- **Impact**: Logto may not work in production
- **Scope**: Deployment
- **Severity**: P2 (auth dependency)
- **Status**: Open

---

## 10. Dead Code & Abandoned Modules

### F-DEAD-01: simulator.js (Dead Code)
- **Files**: `pern-backend/simulator.js`
- **Evidence**: Zero requirers; superseded by device-simulator.js
- **Impact**: Confusion; potential accidental use
- **Scope**: Codebase
- **Severity**: P3 (cleanup)
- **Status**: Open (F-23)

### F-DEAD-02: Duplicate Dockerfiles
- **Files**: Root `Dockerfile.backend`, `Dockerfile.frontend` vs potential duplicates
- **Evidence**: Multiple Dockerfile locations
- **Impact**: Confusion about which to use
- **Scope**: Build
- **Severity**: P3 (cleanup)
- **Status**: Open

### F-DEAD-03: Locale Mirrors (537 lines)
- **Files**: `pern-frontend/src/lib/i18n/` (EN/AR dictionaries)
- **Evidence**: 302 keys each, parity enforced; 537-line mirrors
- **Impact**: Maintenance burden; potential drift
- **Scope**: i18n
- **Severity**: P3 (maintainability)
- **Status**: Open (F-21)

### F-DEAD-04: God Files
- **Files**: `pern-frontend/src/pages/DeviceHealthDashboard.tsx` (1323 lines), `pern-frontend/src/pages/Settings.tsx` (1204 lines), `pern-frontend/src/pages/AI.tsx` (1092 lines), `pern-frontend/src/pages/DeviceConnection.tsx` (1040 lines), `pern-backend/routes/auth.js` (727 lines), `pern-backend/models/connection.js` (578 lines)
- **Evidence**: Large files without module docs
- **Impact**: Change blast radius; drift risk
- **Scope**: Maintainability
- **Severity**: P3 (F-21)
- **Status**: Open (PARTIAL)

### F-DEAD-05: $viteOut Directory
- **Files**: `pern-frontend/$viteOut/`
- **Evidence**: Unlisted directory; contents unknown
- **Impact**: Unknown
- **Scope**: Repository hygiene
- **Severity**: INFO (F-23)
- **Status**: Open

### F-DEAD-06: Root node_modules
- **Files**: Root `node_modules/`
- **Evidence**: Provenance unknown; not in any package.json
- **Impact**: Repository clutter
- **Scope**: Repository hygiene
- **Severity**: INFO (F-23)
- **Status**: Open

---

## 11. Testing Gaps

### F-TEST-01: ~30 Routers Lack Dedicated Route Tests
- **Files**: Various route files
- **Evidence**: Ship-path tests exist for sensors/readings/webhooks/notifications/data-retention/alerts/organizations; remaining routers have partial or no dedicated tests
- **Impact**: Regressions may go undetected
- **Scope**: Testing
- **Severity**: P2 (F-19)
- **Status**: PARTIAL

### F-TEST-02: ~30 Pages Lack Interaction Coverage
- **Files**: `pern-frontend/src/pages/*.tsx`
- **Evidence**: pages.test.tsx is mock-heavy/static-text for most pages
- **Impact**: UI regressions may go undetected
- **Scope**: Testing
- **Severity**: P2 (F-19)
- **Status**: PARTIAL

### F-TEST-03: Live Provider Behavior Untested
- **Files**: All source adapters
- **Evidence**: Real HTTP failures against WAQI/OpenAQ/etc. cannot be exercised without keys/network
- **Impact**: Adapter degradation paths unverified live
- **Scope**: Testing
- **Severity**: P2 (F-19)
- **Status**: Covered at unit level via fetch stubs

### F-TEST-04: WS Live Socket Test Missing
- **Files**: `pern-backend/websocket/actuator-ws.js`
- **Evidence**: WS demo path unit-covered via shared helper, not live socket
- **Impact**: WebSocket behavior unverified live
- **Scope**: Testing
- **Severity**: P2 (F-19)
- **Status**: PARTIAL

### F-TEST-05: E2E Spec (Previously False-Positive)
- **Files**: `pern-frontend/e2e/auth.spec.ts`
- **Evidence**: Rewritten with real-credential + failure-path specs; 8 passed / 1 skipped / 0 failed
- **Impact**: Resolved — E2E now tests real behavior
- **Scope**: Testing
- **Severity**: P1 (was, now fixed)
- **Status**: Fixed (F-13)

---

## 12. Environment & Configuration Gaps

### F-ENV-01: Env Drift (6+ Undocumented Keys)
- **Files**: `pern-backend/.env.example` vs actual usage
- **Evidence**: 6+ keys used in code but not documented in .env.example
- **Impact**: Misconfiguration risk
- **Scope**: Configuration
- **Severity**: P2 (F-20)
- **Status**: PARTIAL

### F-ENV-02: VITE Build-Time Trap
- **Files**: `Dockerfile.frontend`, `pern-frontend/vite.config.ts`
- **Evidence**: VITE_* vars baked at build time; runtime env inert; documented in .dockerignore
- **Impact**: Misconfiguration in Docker deployments
- **Scope**: Deployment
- **Severity**: P2 (F-20)
- **Status**: PARTIAL (documented, build args wired)

### F-ENV-03: Committed Clutter
- **Files**: Root `dist/`, logs, zip, stray node_modules, $viteOut
- **Evidence**: Committed build artifacts and logs
- **Impact**: Repository bloat; potential secret leakage
- **Scope**: Repository hygiene
- **Severity**: P2 (F-20)
- **Status**: PARTIAL (gitignored, preserved)

---

## 13. Security Gaps (Residual)

### F-SEC-01: Register Mints Pre-Verification Token
- **Files**: `pern-backend/routes/auth.js`
- **Evidence**: Registration issues JWT before email verification
- **Impact**: Unverified users can access API
- **Scope**: Security
- **Severity**: P2 (medium)
- **Status**: Open (noted in audit)

### F-SEC-02: No Invalidations on Password Reset
- **Files**: `pern-backend/routes/auth.js`
- **Evidence**: Password reset does not invalidate existing sessions
- **Impact**: Old sessions remain valid after password change
- **Scope**: Security
- **Severity**: P2 (medium)
- **Status**: Open

### F-SEC-03: Login 403 vs 401 Oracle
- **Files**: `pern-backend/routes/auth.js`
- **Evidence**: Different error codes for different failure modes
- **Impact**: User enumeration possible
- **Scope**: Security
- **Severity**: Low
- **Status**: Open

### F-SEC-04: Webhook SSRF Surface
- **Files**: `pern-backend/routes/webhooks.js`, `pern-backend/services/webhook-dispatcher.js`
- **Evidence**: Any http(s) URL accepted (admin-gated, 10s timeout, HMAC)
- **Impact**: Potential SSRF if admin compromised
- **Scope**: Security
- **Severity**: Low (mitigated)
- **Status**: Open (mitigated)

### F-SEC-05: Stored XSS via JSONB Render
- **Files**: Various frontend components
- **Evidence**: Sanitizer skips query params; no dangerouslySetInnerHTML found
- **Impact**: Low risk (no XSS sinks found)
- **Scope**: Security
- **Severity**: Low (suspected only)
- **Status**: Open (suspected, not confirmed)

---

## 14. Performance Gaps

### F-PERF-01: 13.3 MiB Frontend Dist
- **Files**: `pern-frontend/dist/`
- **Evidence**: Duplicate 3MB index.html + landing.html; large chunks (charts 577KB, vendor 454KB, etc.)
- **Impact**: Slow initial load
- **Scope**: Performance
- **Severity**: P3 (F-22)
- **Status**: PARTIAL (landing dedup 13.31→10.40 MB)

### F-PERF-02: WS Fan-Out O(clients)
- **Files**: `pern-backend/websocket/actuator-ws.js`
- **Evidence**: Single stringify per broadcast; clients Set without backpressure
- **Impact**: High client counts may cause lag
- **Scope**: Performance
- **Severity**: P3 (F-22)
- **Status**: Open

### F-PERF-03: Triple Logging
- **Files**: `pern-backend/server.js`, `pern-backend/middleware/`
- **Evidence**: pino + requestLogger + auditLogger→DB
- **Impact**: Log volume on DB outage; performance overhead
- **Scope**: Performance
- **Severity**: P3 (F-22)
- **Status**: Open

### F-PERF-04: Fixed Reconnect (Non-Jittered)
- **Files**: `pern-frontend/src/lib/mqtt-client.ts`
- **Evidence**: Fixed 3s reconnect (non-jittered)
- **Impact**: Thundering herd on broker recovery
- **Scope**: Performance
- **Severity**: P3 (F-22)
- **Status**: Open (backend has jittered reconnect)

---

## Summary

| Category | Total Findings | Fixed | Partial | Open |
|----------|---------------|-------|---------|------|
| Hardware/Firmware | 4 | 0 | 0 | 4 |
| External Providers | 6 | 0 | 0 | 6 |
| Synthetic/Simulated | 7 | 2 | 1 | 4 |
| Incomplete Features | 8 | 1 | 0 | 7 |
| Incomplete Algorithms | 7 | 1 | 0 | 6 |
| Unimplemented API | 3 | 1 | 0 | 2 |
| Missing Firmware | 3 | 0 | 0 | 3 |
| Over-Confident Science | 6 | 0 | 2 | 4 |
| Incomplete Deployment | 7 | 0 | 1 | 6 |
| Dead Code | 6 | 0 | 0 | 6 |
| Testing Gaps | 5 | 1 | 2 | 2 |
| Environment/Config | 3 | 0 | 2 | 1 |
| Security (Residual) | 5 | 0 | 0 | 5 |
| Performance | 4 | 0 | 1 | 3 |
| **Total** | **71** | **6** | **7** | **58** |

---

*See `docs/audit/FEATURE_VERIFICATION_MATRIX.md` for feature-to-evidence mapping.*
*See `docs/roadmap/REMEDIATION_ROADMAP.md` for prioritized fixes.*
