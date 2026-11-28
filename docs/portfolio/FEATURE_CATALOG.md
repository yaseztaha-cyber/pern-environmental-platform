# PERN — Feature Catalog

## Overview

This document provides an exhaustive catalogue of every feature in the PERN platform, organized by functional area. Each feature includes its purpose, implementation status, source paths, dependencies, data flow, evidence, limitations, and validation requirements.

---

## 1. User Experience, Navigation, Dashboards, and Maps

### 1.1 Main Dashboard
- **Purpose**: Central monitoring view showing sensor readings, EHI scores, alert counts, device status
- **Implementation**: `pern-frontend/src/pages/Dashboard.tsx` (crash-guarded health shape via `parseHealthShape`)
- **Dependencies**: `/api/health`, `/api/live/status`, `/api/sensors`, `/api/devices`
- **Data flow**: Backend health probe → parse → render cards/charts
- **Status**: Implemented, unit-tested (pages.test.tsx), crash-guarded (F-11 fixed)
- **Limitations**: Charts empty when no data; zero-state mimics clean reading (AQI 0 = "Good")
- **Validation**: Requires live backend + seeded data for full verification

### 1.2 Live Sensors Page
- **Purpose**: Real-time sensor readings with simulation toggle
- **Implementation**: `pern-frontend/src/pages/Sensors.tsx` via `useData()` context
- **Dependencies**: `/api/sensors`, MQTT client, data-provider context
- **Data flow**: MQTT push → data-provider → context → page render
- **Status**: Implemented, unit-tested (pages.test.tsx)
- **Limitations**: Zero-state mimics clean air; SIMULATION badge present but control on Dashboard
- **Validation**: Requires live MQTT + backend

### 1.3 Maps & Weather Hub
- **Purpose**: Interactive maps with sensor locations, weather data, plume visualization
- **Implementation**: `pern-frontend/src/pages/MapsWeatherHub.tsx`, `RealSensorMap.tsx`, `PlumeMap.tsx`, `Weather.tsx`
- **Dependencies**: Open-Meteo (weather), Leaflet (maps), wind-engine (plume)
- **Data flow**: Backend wind forecast → frontend map render; Open-Meteo → weather cards
- **Status**: Implemented, partially tested
- **Limitations**: Unknown city silently falls back to Cairo; Maps avg cards lack provenance badge (F-18)
- **Validation**: Requires live backend + Open-Meteo access

### 1.4 Analytics Page
- **Purpose**: EHI history, compliance trends, environmental analytics
- **Implementation**: `pern-frontend/src/pages/Analytics.tsx`
- **Dependencies**: `/api/ehi-history`, `/api/v3/compliance/trends`, `/api/v3/compliance/stats`
- **Data flow**: Backend aggregation → charts → export
- **Status**: Implemented, unit-tested (pages.test.tsx)
- **Limitations**: Export click produced no download (fixed in C6); compliance trends now use `by_country`
- **Validation**: Requires live backend + historical data

### 1.5 History Page
- **Purpose**: EHI history + trends visualization
- **Implementation**: `pern-frontend/src/pages/History.tsx`
- **Dependencies**: `/api/ehi-history`
- **Status**: Implemented
- **Limitations**: Requires historical data in DB
- **Validation**: Requires live backend + seeded readings

---

## 2. Authentication, Authorization, Organizations, and Tenant Isolation

### 2.1 Login / Register / Password Flows
- **Purpose**: User authentication with JWT + optional Logto OIDC
- **Implementation**: `pern-backend/routes/auth.js` (727 lines), `pern-frontend/src/pages/Login.tsx`, `Register.tsx`
- **Dependencies**: bcrypt, jsonwebtoken, jose (Logto), speakeasy (TOTP), nodemailer (SMTP)
- **Data flow**: Credentials → bcrypt verify → JWT issue → sessionStorage
- **Status**: Implemented, unit-tested (auth-demo 32 tests, auth-integration)
- **Limitations**: Register mints pre-verification token; no invalidation on reset; no refresh reuse detection
- **Validation**: Requires live backend + SMTP for email verification

### 2.2 Two-Factor Authentication (TOTP)
- **Purpose**: speakeasy TOTP-based 2FA
- **Implementation**: `pern-backend/routes/auth.js` (2FA endpoints), `pern-frontend/src/pages/Settings.tsx`
- **Dependencies**: speakeasy, qrcode
- **Status**: Implemented, rate-limited (5/min)
- **Limitations**: 2FA setup/disable outside strict limiter; no secret expiry
- **Validation**: Requires live backend

### 2.3 Session Management
- **Purpose**: List active sessions, revoke individual or all
- **Implementation**: `pern-backend/routes/auth.js` (sessions), `pern-backend/models/user.js` (getSessionById)
- **Dependencies**: PostgreSQL sessions table
- **Status**: Implemented, ownership-verified (A2)
- **Limitations**: Logout leaves 30-day refresh valid; no reuse detection
- **Validation**: Requires live backend

### 2.4 RBAC (Role-Based Access Control)
- **Purpose**: 5 roles with per-route gating
- **Implementation**: `pern-backend/middleware/rbac.js`, `pern-frontend/src/lib/roles.ts`
- **Roles**: admin (full), supervisor (oversight), researcher (data-science), operator (fleet ops), viewer (read-only)
- **Status**: Implemented, unit-tested (authz-matrix 44 tests)
- **Limitations**: Roles coherent across stack; `operator` vs `supervisor` naming drift resolved
- **Validation**: Requires live backend with multiple user roles

### 2.5 Organization & Team Management
- **Purpose**: Multi-tenant organizations with member management
- **Implementation**: `pern-backend/routes/organizations.js`, `pern-frontend/src/pages/Settings.tsx`
- **Dependencies**: PostgreSQL (organizations, team_members), JWT org claim
- **Status**: Implemented, membership-gated (A2), branding PUT admin-gated
- **Limitations**: Tenant isolation by client header (remediated with JWT org claim + membership verify)
- **Validation**: Requires live backend with multiple orgs

### 2.6 Demo Mode
- **Purpose**: Explicit local-dev opt-in for demo access
- **Implementation**: `pern-backend/auth.js` (grantDemoIdentity), `pern-frontend/src/lib/auth-context.tsx`
- **Dependencies**: DEMO_MODE env var, loopback IP check
- **Status**: Implemented, unit-tested (auth-demo 32 tests)
- **Limitations**: Demo identity carries demo:true; UI shows "DEMO MODE" strip
- **Validation**: Requires DEMO_MODE=true in backend .env

---

## 3. Sensors, Devices, Hardware, Firmware, and Telemetry

### 3.1 Device CRUD
- **Purpose**: Create, read, update, delete devices with search
- **Implementation**: `pern-backend/routes/devices.js` (zod-validated), `pern-frontend/src/pages/Devices.tsx`
- **Dependencies**: PostgreSQL (devices table), RBAC (fleetWrite for mutations)
- **Status**: Implemented, RBAC-gated (A2), rate-limited (DELETE gained limiter)
- **Limitations**: No RBAC on create/update/delete pre-remediation (fixed); search is client-side
- **Validation**: Requires live backend + DB

### 3.2 Device Hub / Lifecycle / Health / Calibration
- **Purpose**: Device lifecycle management, health monitoring, calibration
- **Implementation**: `pern-backend/routes/devices.js`, `pern-frontend/src/pages/DeviceHub.tsx`, `DeviceLifecycle.tsx`, `DeviceHealthDashboard.tsx`, `SensorCalibration.tsx`
- **Dependencies**: MQTT heartbeat, PostgreSQL (device_health table)
- **Status**: Implemented, needs live device
- **Limitations**: DeviceHealthDashboard is 1323 lines (god file); needs live device for full verification
- **Validation**: Requires live device + backend

### 3.3 Device Connection Wizard
- **Purpose**: Actuator/config/OTA/keys management
- **Implementation**: `pern-frontend/src/pages/DeviceConnection.tsx` (1040 lines), `pern-backend/routes/actuators.js`, `firmware.js`
- **Dependencies**: Zod-validated routes, MQTT
- **Status**: Implemented, full chain with schemas
- **Limitations**: Needs live device for full verification
- **Validation**: Requires live device + backend

### 3.4 Firmware Management
- **Purpose**: Firmware CRUD, OTA delivery, update-check
- **Implementation**: `pern-backend/routes/firmware.js`, `pern-frontend/src/pages/Firmware.tsx`
- **Dependencies**: MQTT OTA, PostgreSQL (firmware table)
- **Status**: Implemented, but progress bar was `Math.random` theater (F-05 fixed)
- **Limitations**: OTA progress simulated; needs live device
- **Validation**: Requires live device + backend

### 3.5 Device Setup Guide
- **Purpose**: ESP32/Uno setup guide with sketch generator
- **Implementation**: `pern-frontend/src/pages/DeviceSetupGuide.tsx`, `pern-frontend/src/lib/esp32-sketch-generator.ts`
- **Dependencies**: Device profiles, sketch templates
- **Status**: Implemented, templates updated (mq index, TDS x0.5, PIN_TDS 35, meta units)
- **Limitations**: Firmware sketches not compiled (no arduino-cli/PlatformIO)
- **Validation**: Requires hardware for full verification

### 3.6 Telemetry & Heartbeat
- **Purpose**: Device health telemetry (RSSI, heap, uptime, firmware version, IP, WiFi channel, CPU freq)
- **Implementation**: `pern-backend/routes/devices.js` (heartbeat), `pern-frontend/src/pages/DeviceHealthDashboard.tsx`
- **Dependencies**: MQTT heartbeat topic, PostgreSQL (device_health table)
- **Status**: Implemented, needs live device
- **Limitations**: Needs live device for full verification
- **Validation**: Requires live device + backend

---

## 4. Ingestion Protocols and External Providers

### 4.1 MQTT Ingestion
- **Purpose**: Primary IoT protocol for device data
- **Implementation**: `pern-backend/server.js` (MQTT client, message handler), `pern-frontend/src/lib/mqtt-client.ts`
- **Dependencies**: Mosquitto broker, mqtt library
- **Status**: Implemented, historically live-verified
- **Limitations**: Public broker (broker.emqx.io) for demo; private broker recommended for production
- **Validation**: Requires MQTT broker + devices

### 4.2 HTTP REST Ingestion
- **Purpose**: Simple device integrations via REST API
- **Implementation**: `pern-backend/routes/sensors.js`, `pern-backend/routes/readings.js`
- **Dependencies**: Express, Zod validation
- **Status**: Implemented, validated (zod schema, sanitizeSensors)
- **Limitations**: Device auth optional (ENFORCE_DEVICE_AUTH)
- **Validation**: Requires live backend

### 4.3 WebSocket Ingestion
- **Purpose**: Browser-based device connections
- **Implementation**: `pern-backend/websocket/actuator-ws.js`, `pern-frontend/src/lib/ws-client.ts`
- **Dependencies**: ws library, JWT auth
- **Status**: Implemented, JWT-verified on upgrade
- **Limitations**: WS single-stringify fan-out; clients Set without backpressure
- **Validation**: Requires live backend + WS clients

### 4.4 CoAP (Simulated)
- **Purpose**: Constrained/low-power device protocol
- **Implementation**: `pern-backend/protocols/coap-adapter.js`
- **Dependencies**: protocol-manager
- **Status**: Simulated (not real CoAP implementation)
- **Limitations**: No actual CoAP stack; simulated adapter only
- **Validation**: N/A (simulated by design)

### 4.5 LoRaWAN (Simulated)
- **Purpose**: Long-range IoT gateway protocol
- **Implementation**: `pern-backend/protocols/lorawan-adapter.js`
- **Dependencies**: protocol-manager
- **Status**: Simulated (not real LoRaWAN implementation)
- **Limitations**: No actual LoRaWAN stack; simulated adapter only
- **Validation**: N/A (simulated by design)

### 4.6 External Data Sources (7 adapters)
- **Purpose**: Aggregate environmental data from external providers
- **Implementation**: `pern-backend/services/sources/` (waqi, openaq, sensor-community, nasa-firms, sentinel5p, power, cams)
- **Dependencies**: node-fetch, API keys (for some)
- **Status**: Implemented, key-gated for some (WAQI, OpenAQ, FIRMS, CAMS)
- **Limitations**: Synthetic fallback on failure (flagged with simulated:true, refused from persistence); no retries, no timezone handling
- **Validation**: Requires API keys + network for live verification

### 4.7 Global Ingestion Engine
- **Purpose**: Background worker fetching from all sources on schedule
- **Implementation**: `pern-backend/services/global-ingestion.js`
- **Dependencies**: node-cron, all source adapters, trust-engine, data-normalizer
- **Status**: Implemented, cron-scheduled, MQTT republishing
- **Limitations**: Source registry in-memory + DB; scheduler coordinates not persisted
- **Validation**: Requires live backend + network

---

## 5. Environmental Readings, Storage, History, and Data Exports

### 5.1 Sensor Readings Storage
- **Purpose**: Persist sensor readings with provenance
- **Implementation**: `pern-backend/models/sensor.js` (saveSensorReading with idempotency), `pern-backend/models/data.js`
- **Dependencies**: PostgreSQL, provenance.js, timestamps.js, sensor-validation.js
- **Status**: Implemented, idempotent, validated
- **Limitations**: Legacy DB schema may lack provenance columns (migration at boot)
- **Validation**: Requires live DB

### 5.2 Device Readings Storage
- **Purpose**: Device-specific readings with metadata
- **Implementation**: `pern-backend/models/data.js` (saveDeviceReading)
- **Dependencies**: PostgreSQL (device_readings table)
- **Status**: Implemented
- **Limitations**: Needs live DB for verification
- **Validation**: Requires live DB

### 5.3 EHI History
- **Purpose**: Store EHI composite scores over time
- **Implementation**: `pern-backend/models/data.js` (saveEHIHistory with provenance=derived default)
- **Dependencies**: PostgreSQL (ehi_history table)
- **Status**: Implemented
- **Limitations**: Needs live DB for verification
- **Validation**: Requires live DB

### 5.4 External Readings Storage
- **Purpose**: Store normalized external source readings
- **Implementation**: `pern-backend/models/data.js` (saveExternalReading)
- **Dependencies**: PostgreSQL (external_readings table), provenance default 'unknown'
- **Status**: Implemented
- **Limitations**: Legacy provenance default was 'external_observation' (fixed to 'unknown' in B7)
- **Validation**: Requires live DB

### 5.5 Data Export (CSV/PDF/Excel)
- **Purpose**: Export sensor readings, alerts, reports
- **Implementation**: `pern-backend/routes/export.js`, `pern-frontend/src/pages/Reports.tsx`
- **Dependencies**: file-saver, jsPDF, xlsx
- **Status**: Implemented, honest (404 EXPORT_EMPTY on empty, not headers-only 200)
- **Limitations**: Export of empty data returns 404 (fixed); Reports "Downloaded!" only after real download
- **Validation**: Requires live backend

### 5.6 Data Retention
- **Purpose**: Automated cleanup of old data
- **Implementation**: `pern-backend/services/data-retention.js`, `pern-backend/models/retention.js`
- **Dependencies**: node-cron, PostgreSQL
- **Status**: Implemented (hourly, whitelisted tables)
- **Limitations**: Raw external 90 days, confidence 30 days, wind 7 days, plume 90 days
- **Validation**: Requires live backend

---

## 6. Virtual Sensors and Derived Environmental Indicators

### 6.1 Virtual Sensor CRUD
- **Purpose**: Create/list/get/delete virtual sensors at GPS coordinates
- **Implementation**: `pern-backend/routes/global-v3.js`, `pern-backend/services/satellite-engine.js`
- **Dependencies**: PostgreSQL (virtual_sensors table), CAMS API
- **Status**: Implemented, RBAC-gated (supervisor+ for POST/DELETE)
- **Limitations**: Satellite data has simulated fallback; virtual sensors not empirically validated
- **Validation**: Requires live backend + CAMS API

### 6.2 Virtual Global Sensor Mode (Frontend)
- **Purpose**: Map-based virtual sensor creation and visualization
- **Implementation**: `pern-frontend/src/pages/GlobalSensorsV3.tsx`, `pern-frontend/src/components/GlobalSensorMap.tsx`
- **Dependencies**: Backend virtual-sensors API, Leaflet
- **Status**: Implemented, hermetic tests (global-sensor-map.test.tsx)
- **Limitations**: Raw fetch without auth headers (known issue)
- **Validation**: Requires live backend

### 6.3 Soft Sensor Algorithms (10)
- **Purpose**: Compute derived environmental indicators from physical readings
- **Implementation**: `pern-frontend/src/lib/virtual-sensors.ts`, `pern-frontend/src/lib/virtual-sensor-estimators.ts`
- **Dependencies**: EPA standards, scientific-ehi
- **Status**: Implemented, constants-based (not measured)
- **Limitations**: Constants-based, not empirical; raw sensor inputs may be uncalibrated
- **Validation**: Requires reference data + calibration

### 6.4 EHI (Environmental Health Index)
- **Purpose**: Composite environmental health score (0-100, clamped 18-96)
- **Implementation**: `pern-backend/services/analysis-engine.js`, `pern-frontend/src/lib/scientific-ehi.ts`
- **Dependencies**: 5 sub-indices (weights 30/25/20/15/10), basis/source/coverage metadata
- **Status**: Implemented, cross-runtime parity tested
- **Limitations**: Weights are engineering choices (no standard defines them); confidence is coverage-based, not statistical
- **Validation**: Requires reference data + empirical validation

### 6.5 AQI (Air Quality Index)
- **Purpose**: EPA PM2.5 AQI computation
- **Implementation**: `pern-frontend/src/lib/epa-standards.ts`, `pern-frontend/src/lib/scientific-ehi.ts` (pm25ToAqi delegates)
- **Dependencies**: EPA 40 CFR Part 58 App G breakpoints
- **Status**: Implemented, parity-tested (ehi-aqi-parity)
- **Limitations**: 2012 pre-May-2024 breakpoints (should bump to 2024 AQI TAD); documented discrepancy R-F4
- **Validation**: Reference vectors in parity-fixtures/ehi-aqi.json

### 6.6 WQI (Water Quality Index)
- **Purpose**: NSF Water Quality Index
- **Implementation**: `pern-frontend/src/lib/epa-standards.ts` (nsfWQI), `pern-frontend/src/lib/virtual-sensors.ts` (calculateWQI fallback)
- **Dependencies**: EPA secondary standards (pH, TDS, DO)
- **Status**: Implemented, fallback pH-deviation penalty
- **Limitations**: Fallback is pH-deviation penalty (|pH-7.5|*18), not full NSF WQI
- **Validation**: Requires reference data

---

## 7. Air-Quality Calculations and Environmental Thresholds

### 7.1 Sensor Thresholds
- **Purpose**: Warn/critical thresholds per sensor type
- **Implementation**: `pern-backend/services/analysis-engine.js` (SENSOR_THRESHOLDS), `pern-frontend/src/lib/ai-analysis.ts`
- **Dependencies**: EPA, WHO, NIOSH, OSHA, ASHRAE standards
- **Status**: Implemented, basis/ref citations on every threshold
- **Limitations**: mq thresholds removed (meaningless across firmware scales); CO crit re-anchored to NAAQS 1-h
- **Validation**: Unit tests (thresholds-b5 5 tests)

### 7.2 Compliance Frameworks (20 countries)
- **Purpose**: Regulatory air quality standards per country
- **Implementation**: `pern-backend/services/compliance-engine.js` (FRAMEWORKS), `pern-backend/models/compliance.js`
- **Dependencies**: PostgreSQL (compliance_frameworks table), bbox geocoding
- **Status**: Implemented, seeded at boot
- **Limitations**: Thresholds without citations or enforced averaging periods; defaults to US for out-of-coverage coordinates
- **Validation**: Requires live DB

### 7.3 Assessment Engine
- **Purpose**: Assess sensor values against thresholds, produce status/level/deviation
- **Implementation**: `pern-backend/services/analysis-engine.js` (assessSensorStatus)
- **Dependencies**: SENSOR_THRESHOLDS
- **Status**: Implemented, basis/ref surfaced in results
- **Limitations**: mq returns "no assessment" (no thresholds); health-label math has uncertainty intervals
- **Validation**: Unit tests

---

## 8. Forecasting, Models, Prediction Intervals, and Analytical Services

### 8.1 Calibrated Temperature Forecast (pern-ai)
- **Purpose**: Multi-horizon (1/7/30d) temperature forecast with prediction intervals
- **Implementation**: `pern-ai/app/ml/forecast.py` (ForecastEngine), `pern-backend/routes/ai-tools.js` (proxy)
- **Dependencies**: forecast_artifact.joblib, Open-Meteo NWP, NASA POWER history
- **Status**: Implemented, 503 when unavailable (no null-200 masking)
- **Limitations**: ERA5 proxy (near-truth) for NWP; real forecast skill unmeasured; 7d coverage MISCAL
- **Validation**: Benchmark (run_20261022T121409), 7 tests (test_forecast.py)

### 8.2 Confidence Model (pern-ai)
- **Purpose**: Calibrated confidence score + prediction interval for sensor readings
- **Implementation**: `pern-ai/app/ml/` (LightGBM + CQR), `pern-backend/services/ai-confidence-client.js`
- **Dependencies**: artifact.joblib, training_sites, reference_stats
- **Status**: Implemented, adaptive (locality + feature distance)
- **Limitations**: Spatial under-coverage (77% for unseen sites); disclosed miscalibration
- **Validation**: 70 pytest, backtest metrics

### 8.3 Holt Heuristic (EHI Outlook)
- **Purpose**: Experimental EHI trend outlook (not calibrated forecast)
- **Implementation**: `pern-frontend/src/pages/Predictions.tsx` (prediction-engine.ts)
- **Dependencies**: EHI history (>=6 readings)
- **Status**: Implemented, relabeled "Experimental outlook" (amber, not "Forecast")
- **Limitations**: Mislabeled horizons (sample-steps as hours); confidence uncalibrated; 30-day is linear interpolation
- **Validation**: Honest empty-state gate only

### 8.4 Maintenance Prediction
- **Purpose**: Predict device maintenance needs
- **Implementation**: `pern-backend/services/ai-analysis.js` (predictMaintenanceImpl), `pern-frontend/src/pages/AI.tsx`
- **Dependencies**: Sensor readings, threshold assessment
- **Status**: Implemented, no fabricated probabilities (fallback returns [] + basis note)
- **Limitations**: Deterministic (not ML-based); volatile sensors surface as recalibration tasks
- **Validation**: ai-upgrade.test.js (32 tests)

### 8.5 Trend Analysis
- **Purpose**: Trend detection and forecasting
- **Implementation**: `pern-backend/services/ai-analysis.js` (analyzeTrendImpl)
- **Dependencies**: Sensor time-series
- **Status**: Implemented, declares basis/method/confidenceBasis
- **Limitations**: Heuristic interval (not statistical); confidence is 0.4 + 0.5*R^2 heuristic
- **Validation**: ai-upgrade.test.js

### 8.6 Anomaly Detection
- **Purpose**: Z-score based anomaly detection with curated citations
- **Implementation**: `pern-backend/services/anomaly-detector.js`
- **Dependencies**: SENSOR_THRESHOLDS, referencesForSensor
- **Status**: Implemented, synchronous (lightweight)
- **Limitations**: Z-score only; no ML-based anomaly detection
- **Validation**: Unit tests

### 8.7 Root Cause Analysis
- **Purpose**: AI-driven anomaly investigation
- **Implementation**: `pern-backend/services/root-cause.js`, `pern-frontend/src/pages/AI.tsx`
- **Dependencies**: LLM (OpenRouter), sensor data
- **Status**: Implemented, deterministic fallback when LLM unavailable
- **Limitations**: Requires LLM for full analysis; fallback is basic
- **Validation**: Requires live backend + LLM key

### 8.8 AI Chatbot
- **Purpose**: Natural language Q&A about sensor data (SSE streaming)
- **Implementation**: `pern-backend/routes/chatbot.js`, `pern-frontend/src/pages/Chatbot.tsx`
- **Dependencies**: OpenRouter LLM, conversation-memory, ai-service
- **Status**: Implemented, 503 on AI outage (F-16), deterministic fallback
- **Limitations**: Chatbot returns 503 (not 200) on AI outage; conversation store outage is 500
- **Validation**: honest-fallbacks.test.js

### 8.9 AI Rule Generator
- **Purpose**: Natural language to automation rule conversion
- **Implementation**: `pern-backend/services/rule-generator.js`, `pern-frontend/src/pages/RuleGenerator.tsx`
- **Dependencies**: LLM (OpenRouter)
- **Status**: Implemented, degrades without key
- **Limitations**: Requires LLM for full functionality
- **Validation**: Requires live backend + LLM key

---

## 9. Alerts, Rules, Reports, Notifications, Automation, and Controls

### 9.1 Alerts System
- **Purpose**: Alert history, stats, rules, acknowledgment, export
- **Implementation**: `pern-backend/routes/alerts.js`, `pern-frontend/src/pages/Alerts.tsx`
- **Dependencies**: PostgreSQL (alerts table), alert-engine, WebSocket
- **Status**: Implemented, filters wired + URL-synced; Rules tab fixed (C6)
- **Limitations**: Alert rules and alert-rules are two overlapping systems
- **Validation**: Requires live backend

### 9.2 Alert Rule Builder
- **Purpose**: Visual alert rule creation
- **Implementation**: `pern-frontend/src/pages/AlertRuleBuilder.tsx`
- **Dependencies**: `/api/alert-rules`, `/api/thresholds`
- **Status**: Implemented, loading cleared in finally (C6)
- **Limitations**: Needs live backend for full verification
- **Validation**: Requires live backend

### 9.3 Automation Engine
- **Purpose**: Server-side rule evaluation with PostgreSQL persistence
- **Implementation**: `pern-backend/services/automation-engine.js`, `pern-frontend/src/pages/Automation.tsx`
- **Dependencies**: PostgreSQL (automation_rules), MQTT, ntfy
- **Status**: Implemented, honest empty states
- **Limitations**: Two overlapping rule systems (/api/automation vs /api/automation-rules)
- **Validation**: Requires live backend

### 9.4 Notifications Center
- **Purpose**: Channel status, dispatch log, preference management
- **Implementation**: `pern-backend/routes/notifications.js`, `pern-frontend/src/pages/NotificationsCenter.tsx`
- **Dependencies**: notification-dispatcher, PostgreSQL
- **Status**: Implemented (3 tabs: channels, preferences, history)
- **Limitations**: ntfy never probed live; SMTP/Twilio untested
- **Validation**: Requires live backend + notification channels

### 9.5 Reports
- **Purpose**: Generate and download reports (CSV, PDF, Excel)
- **Implementation**: `pern-backend/routes/reports.js`, `pern-frontend/src/pages/Reports.tsx`
- **Dependencies**: pdfkit, file-saver, xlsx
- **Status**: Implemented, 6-type hardcoded catalog (legitimate), honest exports (404 on empty)
- **Limitations**: No PDF despite header claim (fixed); wind forecast now honest (simulated not shown)
- **Validation**: Requires live backend

### 9.6 Webhooks
- **Purpose**: Webhook CRUD + dispatch with HMAC
- **Implementation**: `pern-backend/routes/webhooks.js`, `pern-backend/services/webhook-dispatcher.js`
- **Dependencies**: PostgreSQL, fetch
- **Status**: Implemented, SSRF mitigated (admin-gate, 10s timeout, HMAC)
- **Limitations**: Any http(s) URL accepted (admin-gated)
- **Validation**: Requires live backend

---

## 10. Mobile, Edge, Landing, and Demonstration Experiences

### 10.1 Mobile App
- **Purpose**: React Native/Expo mobile client
- **Implementation**: `pern-mobile/` (App.tsx, components/, screens/, lib/)
- **Dependencies**: Expo, React Native, @tanstack/react-query, expo-secure-store
- **Status**: Scaffold only, unwired (no npm scripts)
- **Limitations**: No build/test commands; API client exists but unwired; no live verification
- **Validation**: N/A (not functional)

### 10.2 Edge Agent
- **Purpose**: MQTT to SQLite buffer, flush to backend
- **Implementation**: `pern-edge/agent.js`
- **Dependencies**: better-sqlite3, mqtt, node-fetch
- **Status**: Implemented, standalone agent
- **Limitations**: No env wired in Docker Compose; no healthcheck; flushes to /api/v3/ingest (exists)
- **Validation**: Requires live backend + MQTT broker

### 10.3 Landing Page
- **Purpose**: Marketing site with 3D planet, team photos, features
- **Implementation**: `pern-landing/` (React, Three.js, gsap, framer-motion)
- **Dependencies**: @react-three/fiber, @react-three/drei, three, gsap, lenis
- **Status**: Implemented, simulated telemetry counters
- **Limitations**: "LIVE TELEMETRY UPDATED 4S AGO" + "04 NODES ONLINE" with backend unreachable; 94% accuracy presented as product fact
- **Validation**: Visual inspection only

### 10.4 Device Simulator
- **Purpose**: Publish fake sensor data to MQTT for testing
- **Implementation**: `pern-backend/device-simulator.js`, `pern-backend/simulator.js` (dead code, superseded)
- **Dependencies**: mqtt
- **Status**: Implemented, labeled simulation
- **Limitations**: simulator.js is dead code (zero requirers); device-simulator.js is active
- **Validation**: Requires MQTT broker

### 10.5 Seed Demo
- **Purpose**: Seed demo data for testing
- **Implementation**: `pern-backend/routes/seed.js`
- **Dependencies**: PostgreSQL (demo_readings table)
- **Status**: Implemented, isolated to demo_readings (never sensor_readings)
- **Limitations**: Role-gated but bypassed in dev (demo mode); writes Math.random() to demo_readings only
- **Validation**: Requires live backend

---

## 11. Observability, Monitoring, Deployment, and Infrastructure

### 11.1 Prometheus Monitoring
- **Purpose**: Metrics scraping
- **Implementation**: `monitoring/prometheus.yml`
- **Dependencies**: Backend /metrics endpoint
- **Status**: Configured, but frontend target has no /metrics (scrape errors); exporter jobs removed
- **Limitations**: No postgres/redis exporter sidecars; no alerting rules
- **Validation**: Requires live backend + Prometheus

### 11.2 Docker Compose
- **Purpose**: 8-service orchestration
- **Implementation**: `docker-compose.yml`
- **Dependencies**: Docker, all service images
- **Status**: Implemented, healthchecks on most services
- **Limitations**: No .env_file; no env vars for JWT/DB/OpenRouter; pern-edge no env/healthcheck
- **Validation**: Requires Docker

### 11.3 Kubernetes
- **Purpose**: Production deployment manifests
- **Implementation**: `k8s/` (9 manifests)
- **Dependencies**: kubectl, container registry, ingress controller, cert-manager
- **Status**: Manifests complete but un-deployed
- **Limitations**: No images pushed; secrets are placeholders; no DB/MQTT/Redis/Logto workloads; no probes on some services
- **Validation**: Requires K8s cluster

### 11.4 CI/CD
- **Purpose**: Automated testing and deployment
- **Implementation**: `.github/workflows/` (ci.yml, etc.)
- **Dependencies**: GitHub Actions
- **Status**: Configured, test/typecheck/build gates
- **Limitations**: Deploy job is stub; ZAP job scans dead port
- **Validation**: Requires GitHub Actions

### 11.5 OpenTelemetry
- **Purpose**: Distributed tracing
- **Implementation**: `pern-backend/lib/tracing.js`, @opentelemetry/* dependencies
- **Dependencies**: OTEL_ENABLED env var, collector
- **Status**: Implemented but gated (OTEL_ENABLED=true)
- **Limitations**: Not enabled by default; no collector configured
- **Validation**: Requires OTEL collector

---

## 12. Benchmark and Integrity Tooling

### 12.1 Benchmark Suite
- **Purpose**: Scientific concept validation for forecasting
- **Implementation**: `benchmark/` (PROTOCOL.md, BENCHMARK.md, benchmark_src/, integrity/)
- **Dependencies**: Python, NumPy, pandas, scikit-learn, NASA POWER, GHCN, Open-Meteo
- **Status**: Frozen protocol v1.0.0, run_20261022T121409 complete
- **Limitations**: 1d SUPPORTED; 7d/30d no demonstrated advantage; station track exploratory
- **Validation**: Reproducible (deterministic, 0-diff rerun verified)

### 12.2 Integrity Checks
- **Purpose**: Platform honesty verification
- **Implementation**: `benchmark/integrity/` (d1_ingestion_integrity.js, d3_indices_integrity.js, e_live_platform.js)
- **Dependencies**: Node.js, running services
- **Status**: D1 24/24 PASS, D3 22/22 PASS, E 9/9 PASS
- **Limitations**: E requires live services (stack must be up)
- **Validation**: Requires running stack for E

### 12.3 Promotion Gate
- **Purpose**: Model promotion decision (candidate vs incumbent)
- **Implementation**: `pern-ai/check_benchmark.py`, `pern-ai/retrain.py`
- **Dependencies**: Benchmark results, artifact files
- **Status**: Implemented, verified (identical -> promoted; level-mode -> rejected)
- **Limitations**: Coverage within +/-0.02 and RMSE <= 1.02x
- **Validation**: pern-ai/tests/test_benchmark_gate.py

---

*End of Feature Catalog. See `docs/audit/` for detailed gap analysis.*
