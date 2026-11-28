# PERN — Project Overview

## Executive Summary

PERN (Pollution & Environmental Risk Navigator) is a full-stack IoT Environmental Intelligence Platform built with PostgreSQL, Express, React, and Node.js. It provides real-time sensor monitoring, AI-powered analysis, multi-protocol device connectivity, and enterprise-grade security — designed for environmental health intelligence in the Nile Delta region, with global expansion capabilities.

The platform integrates physical IoT sensors (ESP32, Arduino), satellite-derived virtual sensors (CAMS, Sentinel-5P), external environmental data sources (WAQI, OpenAQ, NASA FIRMS, NASA POWER, Open-Meteo, Sensor.Community), AI-powered analysis (OpenRouter LLM), a FastAPI prediction microservice (LightGBM + conformal prediction), multi-protocol device support (MQTT, HTTP, WebSocket, CoAP, LoRaWAN), and enterprise-grade security (RBAC, JWT, rate limiting, sanitization, provenance tracking).

As of the current state, the platform has undergone a comprehensive forensic audit (23 findings, all P0 and P1 resolved), extensive remediation (phases A through H), and a frozen scientific benchmark (protocol v1.0.0) evaluating temperature forecasting against persistence, climatology, and raw archived NWP baselines. The backend has 571 passing tests across 43 files, the frontend has 166 passing tests across 17 files, and the AI service has 70 passing tests. The platform is classified as a **release-candidate for a controlled pilot**.

---

## The Problem PERN Addresses

Environmental monitoring presents several practical challenges that PERN is designed to solve:

### 1. Diverse Data Origins and Formats

Environmental data comes from many sources — physical sensors, satellite instruments, government agencies, citizen science networks, and weather services — each with different formats, units, timestamps, and quality levels. PERN addresses this through a unified normalization layer (`pern-backend/services/data-normalizer.js`) that converts any external source payload into a standard schema with canonical units, preserving the original raw response for audit trails.

### 2. Device and Provider Integration

Connecting diverse IoT devices and external providers requires protocol adapters, authentication handling, and graceful degradation. PERN supports 5 protocols (MQTT, HTTP REST, WebSocket, CoAP, LoRaWAN) through dedicated adapters (`pern-backend/protocols/`), and integrates 7 external data sources through dedicated source adapters (`pern-backend/services/sources/`).

### 3. Units, Timestamps, and Data-Quality Issues

Sensor data often arrives with inconsistent units, implausible timestamps (firmware uptime `millis()`), and invalid values. PERN addresses this through:
- A canonical unit system (`pern-backend/lib/units.js`) with 20+ parameter types and validated conversions
- A timestamp gate (`pern-backend/lib/timestamps.js`) that rejects implausible values and flags corrections
- Input validation (`pern-backend/lib/sensor-validation.js`) that rejects (never coerces) invalid values
- Idempotency (`pern-backend/models/sensor.js`) that prevents duplicate readings

### 4. Derived Environmental Indicators

Raw sensor readings must be transformed into meaningful indicators (AQI, WQI, EHI, risk scores). PERN computes 10 virtual sensors (`pern-frontend/src/lib/virtual-sensors.ts`) from physical readings, with cross-runtime parity validation.

### 5. Prediction and Uncertainty

Environmental prediction requires not just point estimates but calibrated uncertainty intervals. PERN provides:
- A FastAPI prediction microservice (`pern-ai/`) with LightGBM quantile regression + conformal prediction
- Multi-horizon forecasting (1/7/30 days) with conditional conformal bins
- Adaptive confidence scoring based on input locality and feature distance
- Honest representation of when predictions are unavailable

### 6. Traceability and Interpretation

Every reading must be traceable to its source. PERN implements a provenance contract (`pern-backend/lib/provenance.js`) with 6 categories (measured, external_observation, simulated, derived, forecast, unknown), and a references database (`pern-backend/services/ai-references.js`) with 77 real citations.

### 7. Honest Handling of Unavailable or Simulated Information

PERN explicitly distinguishes real measurements from simulated data, and refuses to present unavailable information as real. This includes:
- Adapter synthetic output flagged with `simulated: true` and refused from persistence
- Wind forecast honest unavailability (no simulation fallback)
- Chatbot AI-outage labeled with explicit offline note
- Public API marks `status: 'unavailable'` with null confidence on empty data
- Seed data isolated to `demo_readings` table

---

## What PERN Does

PERN operates as a complete workflow from data acquisition to analysis, visualization, and reporting:

### Data Acquisition
1. **Physical Devices**: ESP32 and Arduino devices publish sensor data via MQTT
2. **External Sources**: Global ingestion engine fetches from 7 external APIs on scheduled intervals
3. **Satellite Data**: Virtual sensors derive air quality from CAMS/Sentinel-5P at any GPS coordinate
4. **Edge Agents**: Per-node buffering and forwarding for unreliable connectivity

### Data Processing
1. **Validation**: Input validation rejects invalid values, timestamps are gated, units are normalized
2. **Provenance**: Every reading is stamped with its origin (measured, external, simulated, derived, forecast, unknown)
3. **Trust Scoring**: Spatial cross-validation computes confidence scores per source
4. **Storage**: PostgreSQL with 25+ tables, idempotent inserts, retention policies

### Analysis & Prediction
1. **Threshold Assessment**: Sensor values compared against regulatory standards (20 countries)
2. **EHI Computation**: Environmental Health Index from 5 sub-indices
3. **Anomaly Detection**: Z-score based with curated citations
4. **AI Analysis**: LLM-powered maintenance prediction, trend analysis, root cause
5. **Forecasting**: LightGBM + conformal prediction (1/7/30 days)
6. **Wind/Plume**: Pollution trajectory prediction and downwind impact

### Visualization & Reporting
1. **Dashboard**: Real-time sensor readings, EHI scores, alert counts, device status
2. **Maps**: Interactive maps with sensor locations, plume visualization
3. **Charts**: Time-series, compliance trends, analytics
4. **Reports**: CSV, PDF, Excel export with provenance columns
5. **AI Chat**: Natural language Q&A about environmental data

---

## Major Capabilities

### 1. Real-Time Environmental Monitoring
Live dashboard with sensor readings, EHI scores, alert counts, and device status. MQTT streaming from ESP32, NodeMCU, and other IoT devices. 44 page views covering every aspect of environmental monitoring.

### 2. Virtual Sensors (Soft Sensors)
10 computed sensors derived from physical readings: AQI, WQI, EHI, Risk Score, Indoor Air Quality, Corrosion Index, BOD Estimate, Thermal Comfort, Agricultural Suitability, Human Exposure. Each with explicit basis (standard/application) and source citations.

### 3. AI-Powered Intelligence
Chatbot with SSE streaming and deterministic fallback. Time-series forecasting with confidence intervals. Rule generator (natural language to automation rules). Root cause analysis. Knowledge base. Maintenance prediction. Trend analysis.

### 4. Multi-Protocol Device Support
MQTT (active), HTTP REST (active), WebSocket (active), CoAP (simulated), LoRaWAN (simulated). Protocol adapters with unified ingestion path.

### 5. Automation Engine
Server-side rule evaluation with PostgreSQL persistence. Configurable thresholds per sensor type. Real ntfy notifications. Automation logs and execution history. Escalation checker.

### 6. Data Export & Reporting
CSV export (readings, alerts). PDF report generation (daily summary, water/air quality, risk assessment). Excel-compatible spreadsheet export. Research export endpoints.

### 7. Organization & Team Management
Multi-organization support with data isolation. Team member invitations and role management. Organization-scoped settings and notification channels. Branding customization.

### 8. Global Data Fabric
7 external data sources (WAQI, OpenAQ, Sensor.Community, NASA FIRMS, Sentinel-5P/CAMS, NASA POWER, Open-Meteo). Unified normalization. Trust scoring. Cron scheduling. MQTT bridge. Data retention policies.

### 9. AI Trust & Prediction Engine
LightGBM quantile regression + conformal prediction. Virtual sensors via spatial interpolation. Probabilistic forecasts (1-7 days). Physics-informed priors (FAO-56). MLOps (MLflow, weekly retrain, PSI drift). Graceful degradation.

### 10. Geo-Aware Compliance Engine
20 country regulatory frameworks. Auto-detection from GPS coordinates. Threshold comparison. PDF compliance reports. Color-coded status.

### 11. Wind & Pollution Trajectory AI
Open-Meteo integration. Wind forecasting. Plume trajectory with Gaussian dispersion. Upstream source detection. Downwind impact prediction. Honest unavailability (no simulation fallback).

### 12. Public API & Data Marketplace
Tiered access (Free/Starter/Enterprise). SHA-256 API keys. Provenance in every response. Interactive console. 10 public endpoints.

---

## Engineering Strengths

### 1. Integrated Environmental-Data Workflows
PERN connects physical sensors, satellite data, external APIs, AI analysis, and reporting into a unified pipeline. Every reading flows through validation, provenance stamping, storage, trust scoring, and real-time broadcasting.

### 2. Provenance-Aware Data Handling
Every reading carries a provenance value (measured, external_observation, simulated, derived, forecast, unknown) and source string. Simulated data is explicitly flagged and refused from persistence. Legacy rows read back as "unknown" — never rewritten to a claimed origin.

### 3. Explicit Unit and Timestamp Handling
Canonical unit system with validated conversions (ppb to ug/m3 via molar mass). Timestamp gate rejects implausible values (firmware millis()). Input validation rejects (never coerces) invalid values. Idempotency prevents duplicate readings.

### 4. Modular Services and APIs
31 route modules, 32 services, 11 models, 17 middleware, 7 protocol adapters. Each with clear responsibilities and boundaries. Versioned API surfaces (/api, /api/v3, /public/v1).

### 5. Automated Testing
571 backend tests (43 files), 166 frontend tests (17 files), 70 AI tests, 8 E2E tests. Ship-path route tests, interaction tests, hermetic fetch stubs. Typecheck (0 errors) and build (passing).

### 6. Independent Reference-Parity Checks
Cross-runtime parity tests (backend + frontend) locked to `parity-fixtures/ehi-aqi.json`. EPA AQI breakpoints verified. EHI category bands shared across runtimes.

### 7. Benchmark-Driven Prediction Evaluation
Frozen protocol v1.0.0 (seed 20261019). Temporal-block CV, leave-locations-out, block-bootstrap CIs. Published tolerance-accuracy tables. Honest reporting of negative results (7d/30d no demonstrated advantage).

### 8. Simulated/Demo-Data Isolation
Seed data writes to isolated `demo_readings` table (never `sensor_readings`). Adapter synthetic output flagged and refused from persistence. Demo mode requires explicit opt-in, loopback-only, never production.

### 9. Separation Between Measurements, Derived Values, and Forecasts
Provenance categories distinguish measured, derived, and forecast values. EHI is "derived" (not measured). Forecasts are "forecast" (not measurements). Virtual sensors labeled appropriately.

### 10. Honest Representation of Unavailable or Unverified Information
Wind forecast returns honest unavailability (no simulation). Public API marks status 'unavailable' with null confidence. Chatbot labels AI-outage fallback. Trust engine excludes unknown factors (never fabricates). Forecast card only renders when engine served values.

---

## Intended Users and Use Cases

### Current Capabilities
- **Environmental researchers**: Real-time monitoring, data export, compliance reports, public API
- **IoT developers**: Multi-protocol device integration, device management, firmware OTA
- **Organizations**: Multi-tenant data isolation, team management, branding
- **Regulators**: Compliance checking against 20 country frameworks
- **AI/ML practitioners**: Benchmark protocol, model artifacts, evaluation harness

### Future Opportunities (Not Yet Implemented)
- **Farmers**: Agriculture track (soil moisture, ET, crop stress) — code-complete but synthetic data
- **Public health officials**: Air quality alerting — needs real OpenAQ labels
- **Mobile users**: Mobile app scaffold exists but is unwired
- **Enterprise customers**: Tiered public API — infrastructure exists, needs production deployment

---

## Current Maturity

### Established (Code + Tests + Live Verification)
- Backend API (571 tests, historically live-verified)
- Frontend dashboard (166 tests, tsc clean, build passes)
- AI confidence model (70 tests, committed artifacts)
- Trust engine (freshness, calibration, spatial consistency)
- Unit normalization and validation
- Provenance tracking
- Security (RBAC, JWT, rate limiting, sanitization)

### Experimental (Implemented but Not Fully Validated)
- Multi-horizon forecasting (1/7/30 days) — ERA5 proxy, not real forecast
- Virtual sensors — satellite data with simulated fallback
- Wind/plume tracking — live Open-Meteo, honest unavailability
- Air quality track — synthetic labels, needs real OpenAQ data
- Agriculture track — synthetic data, needs real soil moisture observations

### Unverified (No Live Evidence)
- Mobile app (scaffold only, no scripts)
- CoAP/LoRaWAN (simulated)
- Hardware firmware (not compiled, not tested on device)
- K8s deployment (no images pushed, secrets are placeholders)
- External providers with API keys (WAQI, OpenAQ, FIRMS, CAMS — key-gated)

---

## Roadmap Preview

### Immediate (P0/P1)
- Close remaining test coverage gaps (F-19)
- Address env drift and committed clutter (F-20)
- Refactor god files and math duplication (F-21)
- Performance improvements (F-22)

### Short-Term (P1/P2)
- Accumulate real NWP forecast snapshots (3+ weeks) for live gate
- Set real OpenAQ API key and fetch real air labels
- Provision CAMS API key for composition source
- Bump EPA AQI table to 2024 breakpoints (R-F4)
- Per-engine-method conditional conformal recalibration (R-F1)

### Medium-Term (P2/P3)
- Virtual sensor GNN/Neural-Process (Phase C of accuracy plan)
- N-HiTS forecasting (Phase C of accuracy plan)
- Mobile app wiring and testing
- K8s production deployment (images, secrets, workloads)
- Exporter sidecars for monitoring

### Long-Term (P3)
- ONNX export for Node-native inference
- GPU acceleration for GNN/N-HiTS
- Multi-region deployment
- Enterprise tier implementation

---

*See `docs/audit/` for detailed gap analysis and `docs/roadmap/` for the full remediation roadmap.*
