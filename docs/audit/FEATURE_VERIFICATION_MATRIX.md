# PERN — Feature Verification Matrix

## Overview

This matrix maps every significant feature to its actual evidence. A feature is not "verified" simply because code exists — it must have tests, integration evidence, live verification, and/or reference validation.

## Status Legend

| Status | Meaning |
|--------|---------|
| Implemented | Relevant production-path code exists and has been inspected |
| Unit-tested | Relevant isolated behavior has passing tests |
| Integration-tested | Interacting components have been tested together |
| Live-verified | The workflow has actually been exercised against the running service |
| Reference-validated | The calculation/result has been compared with an independent reference |
| Empirically evaluated | Performance assessed against real-world reference data using documented methodology |
| Experimental | Implemented but not sufficiently validated |
| Partial | Some required behavior exists but complete workflow is unfinished |
| Simulated/demo-only | Behavior relies on simulated/demo data |
| Placeholder/stub | Intended capability not meaningfully implemented |
| Broken/blocked | Current implementation fails or cannot complete expected workflow |
| Planned/missing | Capability is absent or explicitly deferred |
| Unknown/unverified | Insufficient evidence to determine actual status |

---

## Matrix

| Feature | Source Location | UI/API Present | Implementation | Tests | Integration | Live | Accuracy | Verdict |
|---------|----------------|----------------|----------------|-------|-------------|------|----------|---------|
| **Authentication (JWT)** | routes/auth.js, auth.js | Yes | Implemented | Unit (32) | Yes | Historically | N/A | Verified |
| **Authentication (Logto OIDC)** | auth.js (jose) | Yes | Implemented | Unit | Yes | Unverified | N/A | Implemented, unverified |
| **RBAC (5 roles)** | middleware/rbac.js | Yes | Implemented | Unit (44) | Yes | Historically | N/A | Verified |
| **Demo Mode** | auth.js (grantDemoIdentity) | Yes | Implemented | Unit (32) | Yes | Historically | N/A | Verified |
| **Tenant Isolation** | middleware/tenant.js, rbac.js | Yes | Implemented | Unit (44) | Yes | Historically | N/A | Verified |
| **User DTOs (safe)** | models/user.js (toSafeUser) | Yes | Implemented | Unit (9) | Yes | Historically | N/A | Verified |
| **Secret Hygiene** | utils/env-validator.js | Yes | Implemented | Unit (5) | Yes | N/A | N/A | Verified |
| **Provenance Tracking** | lib/provenance.js | Yes | Implemented | Unit (16) | Yes | Historically | N/A | Verified |
| **Unit Normalization** | lib/units.js | Yes | Implemented | Unit (19) | Yes | N/A | N/A | Verified |
| **Timestamp Gate** | lib/timestamps.js | Yes | Implemented | Unit (12) | Yes | N/A | N/A | Verified |
| **Input Validation** | lib/sensor-validation.js | Yes | Implemented | Unit (16) | Yes | N/A | N/A | Verified |
| **Idempotency** | models/sensor.js | Yes | Implemented | SQL verified | Yes | Historically | N/A | Verified |
| **Trust Scoring** | services/trust-engine.js | Yes | Implemented | Unit (12) | Yes | Unverified | N/A | Implemented, unverified |
| **AI Confidence** | services/ai-confidence-client.js, pern-ai | Yes | Implemented | Unit (9) | Yes | Unverified | Benchmarked | Implemented, bench-validated |
| **Forecast (1/7/30d)** | services/ai-forecast-client.js, pern-ai | Yes | Implemented | Unit (7) | Yes | Unverified | Benchmarked | Implemented, bench-validated |
| **EHI Computation** | services/analysis-engine.js, scientific-ehi.ts | Yes | Implemented | Parity (2+3) | Yes | Historically | N/A | Verified |
| **AQI Computation** | epa-standards.ts | Yes | Implemented | Parity (3) | Yes | N/A | Reference-validated | Verified (EPA 2024 TAD breakpoints; R2 fix 2026-10-22) |
| **Sensor Thresholds** | services/analysis-engine.js | Yes | Implemented | Unit (5) | Yes | N/A | N/A | Verified |
| **Compliance (20 countries)** | services/compliance-engine.js | Yes | Implemented | Unit | Yes | Unverified | N/A | Implemented, unverified |
| **Wind Forecast** | services/wind-engine.js | Yes | Implemented | Unit | Yes | Unverified | N/A | Implemented, unverified |
| **Plume Trajectory** | services/wind-engine.js | Yes | Implemented | Unit | Yes | Unverified | N/A | Implemented, unverified |
| **Virtual Sensors** | services/satellite-engine.js | Yes | Implemented | Unit | Yes | Unverified | N/A | Implemented, unverified |
| **Global Ingestion** | services/global-ingestion.js | Yes | Implemented | Unit (hermetic) | Yes | Unverified | N/A | Implemented, unverified |
| **Automation Engine** | services/automation-engine.js | Yes | Implemented | Unit | Yes | Historically | N/A | Verified |
| **Alert Engine** | services/alert-engine.js | Yes | Implemented | Unit | Yes | Historically | N/A | Verified |
| **Anomaly Detection** | services/anomaly-detector.js | Yes | Implemented | Unit | Yes | Historically | N/A | Verified |
| **AI Chatbot** | routes/chatbot.js, ai-service.js | Yes | Implemented | Unit | Yes | Historically | N/A | Verified (503 on outage) |
| **AI Analysis** | services/ai-analysis.js | Yes | Implemented | Unit (32) | Yes | Historically | N/A | Verified |
| **AI Rule Generator** | services/rule-generator.js | Yes | Implemented | Unit | Yes | Unverified | N/A | Implemented, unverified |
| **Root Cause Analysis** | services/root-cause.js | Yes | Implemented | Unit | Yes | Unverified | N/A | Implemented, unverified |
| **Reports (CSV/PDF/Excel)** | routes/reports.js, export.js | Yes | Implemented | Unit (4) | Yes | Historically | N/A | Verified (honest exports) |
| **Notifications** | routes/notifications.js | Yes | Implemented | Unit | Yes | Unverified | N/A | Implemented, unverified |
| **Webhooks** | routes/webhooks.js | Yes | Implemented | Unit | Yes | Unverified | N/A | Implemented, unverified |
| **Organizations** | routes/organizations.js | Yes | Implemented | Unit (3) | Yes | Historically | N/A | Verified |
| **Users (safe DTOs)** | routes/users.js, models/user.js | Yes | Implemented | Unit (9) | Yes | Historically | N/A | Verified |
| **Devices CRUD** | routes/devices.js | Yes | Implemented | Unit | Yes | Historically | N/A | Verified |
| **Firmware/OTA** | routes/firmware.js | Yes | Implemented | Unit | Yes | Unverified | N/A | Implemented, unverified |
| **Device Health** | routes/devices.js (heartbeat) | Yes | Implemented | Unit | Yes | Unverified | N/A | Implemented, unverified |
| **MQTT Ingestion** | server.js (MQTT handler) | Yes | Implemented | Unit | Yes | Historically | N/A | Verified |
| **HTTP Ingestion** | routes/sensors.js, readings.js | Yes | Implemented | Unit | Yes | Historically | N/A | Verified |
| **WebSocket Ingestion** | websocket/actuator-ws.js | Yes | Implemented | Unit | Unverified | Unverified | N/A | Implemented, unverified |
| **CoAP (Simulated)** | protocols/coap-adapter.js | Yes | Simulated | Unit | Yes | N/A | N/A | Simulated (by design) |
| **LoRaWAN (Simulated)** | protocols/lorawan-adapter.js | Yes | Simulated | Unit | Yes | N/A | N/A | Simulated (by design) |
| **Edge Agent** | pern-edge/agent.js | Yes | Implemented | None | No | Unverified | N/A | Implemented, untested |
| **Mobile App** | pern-mobile/ | Yes | Scaffold | None | No | No | N/A | Planned/missing |
| **Landing Page** | pern-landing/ | Yes | Implemented | None | No | Visual only | N/A | Implemented, untested |
| **Docker Compose** | docker-compose.yml | Yes | Implemented | None | No | Unverified | N/A | Implemented, unverified |
| **Kubernetes** | k8s/ | Yes | Manifests | Unit (9) | No | No | N/A | Implemented, unverified |
| **Prometheus** | monitoring/prometheus.yml | Yes | Configured | None | No | No | N/A | Configured, unverified |
| **OpenTelemetry** | lib/tracing.js | Yes | Implemented (gated) | None | No | No | N/A | Implemented, unverified |
| **Benchmark Suite** | benchmark/ | Yes | Implemented | Unit | Yes | Yes | Empirically evaluated | Verified |
| **Promotion Gate** | pern-ai/check_benchmark.py | Yes | Implemented | Unit | Yes | Yes | N/A | Verified |
| **Drift Detection** | pern-ai/app/ml/drift.py | Yes | Implemented | Unit | Yes | Unverified | N/A | Implemented, unverified |

---

## Verdict Summary

| Verdict | Count | Features |
|---------|-------|----------|
| Verified | 24 | Auth JWT, RBAC, Demo Mode, Tenant Isolation, User DTOs, Secret Hygiene, Provenance, Unit Normalization, Timestamp Gate, Input Validation, Idempotency, EHI, Sensor Thresholds, Automation, Alerts, Anomaly Detection, AI Chatbot, AI Analysis, Reports, Organizations, Users, Devices CRUD, MQTT Ingestion, HTTP Ingestion, Benchmark, Promotion Gate |
| Implemented, unverified | 14 | Logto OIDC, Trust Scoring, AI Confidence, Forecast, Compliance, Wind, Plume, Virtual Sensors, Global Ingestion, AI Rule Generator, Root Cause, Notifications, Webhooks, Firmware/OTA, Device Health, WebSocket Ingestion, Edge Agent, Docker, K8s, Prometheus, OpenTelemetry, Drift Detection |
| Implemented, bench-validated | 2 | AI Confidence, Forecast |
| Simulated (by design) | 2 | CoAP, LoRaWAN |
| Implemented, untested | 2 | Edge Agent, Landing Page |
| Planned/missing | 1 | Mobile App |
| Implemented, unverified (accuracy) | 5 | Virtual Sensors, EHI weights, AQI breakpoints, Air track, Agriculture track |

---

*See `docs/audit/PLACEHOLDERS_AND_INCOMPLETE_FEATURES.md` for detailed gap analysis.*
*See `docs/roadmap/REMEDIATION_ROADMAP.md` for prioritized fixes.*
