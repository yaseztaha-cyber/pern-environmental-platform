# PERN — Known Defects and Risks

## Overview

This document is a consolidated risk register for the PERN platform. Findings are grouped by category and include root cause, impact, severity, affected components, evidence, and recommended remediation.

---

## 1. Scientific Correctness Risks

### R-SCI-01: Forecast Over-Confidence (ERA5 Proxy)
- **Root cause**: NWP numbers use ERA5 reanalysis (near-truth) as input, overstating live skill
- **Impact**: Users may trust forecasts more than warranted; 98.3% at 24h is not achievable with real NWP
- **Severity**: P1
- **Affected**: pern-ai (forecast_artifact), benchmark, frontend (PernForecastCard)
- **Evidence**: PERN-v4.0-AI-Engine-Accuracy-Plan.md section 0; benchmark EXPL-SERVED track
- **Remediation**: Accumulate 3+ weeks of real NWP snapshots; run eval_nwp.py --live; promote only after live gate passes

### R-SCI-02: Virtual Sensors Not Empirically Validated
- **Root cause**: Satellite data from CAMS with simulated fallback; no comparison with ground truth
- **Impact**: Virtual sensor values may not reflect actual conditions; users may act on inaccurate data
- **Severity**: P1
- **Affected**: satellite-engine.js, GlobalSensorsV3.tsx, virtual-sensors.ts
- **Evidence**: No reference validation found in tests or docs
- **Remediation**: Deploy co-located physical sensors; compare virtual vs physical readings; compute RMSE/MAE

### R-SCI-03: Air Quality Track Uses Synthetic Labels
- **Root cause**: No real OPENAQ_API_KEY; make_real_air_dataset.py generates physically-plausible but synthetic PM2.5
- **Impact**: Air quality predictions not validated against real data
- **Severity**: P1
- **Affected**: pern-ai (air_artifact), make_real_air_dataset.py, fetch_openaq_labels.py
- **Evidence**: PERN-v4.0-AI-Engine-Evaluation.md (air track section)
- **Remediation**: Set OPENAQ_API_KEY; run fetch_openaq_labels.py; retrain air_artifact

### R-SCI-04: Agriculture Track Uses Synthetic Labels
- **Root cause**: NASA POWER real meteorology but synthetic labels for soil moisture, ET, crop stress
- **Impact**: Agriculture predictions not validated against real observations
- **Severity**: P1
- **Affected**: pern-ai (make_history_dataset.py, make_real_dataset.py)
- **Evidence**: PERN-v4.0-AI-Engine-Plan.md (agriculture track)
- **Remediation**: Obtain real soil moisture observations (SMAP, in-situ); label and retrain

### R-SCI-05: EHI Weights Are Engineering Choices
- **Root cause**: Weights 30/25/20/15/10 have no standard basis; documented but not validated
- **Impact**: EHI score may not reflect true environmental health
- **Severity**: P2
- **Affected**: analysis-engine.js, scientific-ehi.ts
- **Evidence**: DATA_PROVENANCE_AND_UNITS.md section 4
- **Remediation**: Literature review for optimal weights; sensitivity analysis; expert validation

### R-SCI-06: EPA AQI Breakpoint Discrepancy
- **Root cause**: Shipped table uses 2012 pre-May-2024 breakpoints; code cites 2024 AQI TAD
- **Impact**: AQI values slightly off for certain PM2.5 ranges (Good upper bound 12.0 vs 9.0)
- **Severity**: P2
- **Affected**: epa-standards.ts, parity-fixtures/ehi-aqi.json, ehi-aqi-parity tests
- **Evidence**: benchmark/EXECUTIVE_SUMMARY.md (D3 discrepancy)
- **Remediation**: Coordinated table+fixture bump to EPA 2024 breakpoints (R-F4)
- **Status (2026-10-22, R2)**: APPLIED — epa-standards.ts re-anchored to EPA 2024 TAD (PM2.5 Good 9.0 µg/m³), parity fixtures and tests updated, D3 vector check 22/22 pass; D1/D3 re-verified 2026-10-23. See VIRTUAL_SENSOR_REMEDIATION_REPORT.md.

### R-SCI-07: 7d/30d Interval Miscalibration
- **Root cause**: Conformal table calibrated on anomaly-center residuals but served center is MOS-blend
- **Impact**: Intervals under-cover at 7d (0.878 vs 0.90) and 30d (0.734 vs 0.90)
- **Severity**: P1
- **Affected**: pern-ai (conformal.py, forecast.py), benchmark
- **Evidence**: benchmark/EXECUTIVE_SUMMARY.md (interval honesty section)
- **Remediation**: Per-engine-method conditional conformal recalibration (R-F1)
- **Status (2026-10-22, R2)**: PARTIALLY APPLIED — R-F1 per-method conformal (`_qhat`) shipped in pern-ai code; the canonical benchmark artifact (run_20261022T121409) predates the re-run, so published coverage numbers still describe the pre-fix artifact. Re-benchmark is a parallel-stream task; do not hand-edit frozen artifacts.

### R-SCI-08: Station-Aware MOS Not Implemented
- **Root cause**: Engine binds to nearest POWER grid cell; MOS fit on grid-cell obs; station targets ~+3C off
- **Impact**: With-NWP transfers worse than without-NWP for station observations
- **Severity**: P1
- **Affected**: pern-ai (forecast.py, mos.py), benchmark C1-STA track
- **Evidence**: benchmark/EXECUTIVE_SUMMARY.md (C1-STA section)
- **Remediation**: Station-aware MOS calibration (R-F2)

---

## 2. Forecasting & Uncertainty Risks

### R-FC-01: Raw NWP Beats PERN Blend
- **Root cause**: PERN's blend is losing information the raw GCN-family forecast carries
- **Impact**: PERN adds negative value vs raw NWP at h=1 (-13.4%) and h=7 (-55.2%)
- **Severity**: P1
- **Affected**: pern-ai (forecast.py, mos.py), benchmark C2 track
- **Evidence**: benchmark/EXECUTIVE_SUMMARY.md (C2 section)
- **Remediation**: Feed raw archived NWP into h=7 ensemble (R-F3)

### R-FC-02: No Real NWP Forecast Skill Measurement
- **Root cause**: All NWP numbers use ERA5 reanalysis (near-truth), not real forecast
- **Impact**: Real forecast skill with lead time unmeasured
- **Severity**: P1
- **Affected**: pern-ai, benchmark
- **Evidence**: PERN-v4.0-AI-Engine-Evaluation.md (Phase 2 caveat)
- **Remediation**: Accumulate 3+ weeks of real NWP snapshots; run eval_nwp.py --live

### R-FC-03: Holt Heuristic Presented as Forecast
- **Root cause**: EHI horizon cards originally labeled "Forecast" (emerald)
- **Impact**: Users may mistake heuristic outlook for calibrated forecast
- **Severity**: P1
- **Affected**: Predictions.tsx, prediction-engine.ts
- **Evidence**: Fixed in C2 (relabeled "Experimental outlook", amber)
- **Status**: Resolved (C2)

### R-FC-04: Maintenance Prediction Not ML-Based
- **Root cause**: Deterministic fallback only; no trained model
- **Impact**: Maintenance predictions are heuristic, not data-driven
- **Severity**: P2
- **Affected**: ai-analysis.js (predictMaintenanceImpl), AI.tsx
- **Evidence**: PREDICTION_METHODS.md section 3
- **Remediation**: Train ML model on maintenance history; validate against real failures

---

## 3. Data Integrity & Provenance Risks

### R-DI-01: Synthetic Fallback in Feature ETL
- **Root cause**: NWP daily-series fallbacks still synthesize on failure
- **Impact**: AI feature store may contain synthetic data
- **Severity**: P2
- **Affected**: feature-etl.js
- **Evidence**: REMEDIATION_PROGRESS.md (A5 remaining limitations)
- **Remediation**: Remove synthesis; use honest unavailability; flag synthetic rows

### R-DI-02: Virtual Sensor Provenance Unclear
- **Root cause**: Satellite engine simulated fallback; provenance tracking for virtual sensors unclear
- **Impact**: Virtual sensor readings may not be distinguishable from real satellite data
- **Severity**: P2
- **Affected**: satellite-engine.js, virtual-sensors.ts
- **Evidence**: No provenance flag on virtual sensor creation
- **Remediation**: Add provenance='external_observation' or 'simulated' to virtual sensors
- **Status (2026-10-22, R2)**: LARGELY ADDRESSED — VS persisted rows carry provenance (`external_observation` vs `simulated`), trust engine blocks fabricated evidence (B4 gate + pern-ai 422), and the user-facing honesty contract is documented in DATA_PROVENANCE_AND_UNITS.md §3/§11; residual: legacy device rows are not retro-labeled by design (B7 forbids backfilling as external_observation). See VIRTUAL_SENSOR_REMEDIATION_REPORT.md.

### R-DI-03: Legacy DB Schema Mismatch
- **Root cause**: Dev DB is 11+ days behind code; missing provenance/source/timestamp_corrected columns
- **Impact**: Migration runs at boot; untested on production DB
- **Severity**: P2
- **Affected**: models/connection.js, all model files
- **Evidence**: REMEDIATION_PROGRESS.md (B3/B7 findings)
- **Remediation**: Test migration on production-like DB; document rollback procedure

### R-DI-04: No Dedup for Timestamp-Less Devices
- **Root cause**: Server-stamped timestamps produce distinct rows on retry
- **Impact**: Duplicate readings for devices without timestamps
- **Severity**: P2
- **Affected**: models/sensor.js (saveSensorReading)
- **Evidence**: REMEDIATION_PROGRESS.md (B3 findings)
- **Remediation**: Device-side message IDs for exactly-once semantics

---

## 4. Security & Tenant Isolation Risks

### R-SEC-01: Register Mints Pre-Verification Token
- **Root cause**: Registration issues JWT before email verification
- **Impact**: Unverified users can access API
- **Severity**: P2
- **Affected**: routes/auth.js
- **Evidence**: AUDIT_REPORT.md F-03
- **Remediation**: Delay token issuance until email_verified=true

### R-SEC-02: No Session Invalidation on Password Reset
- **Root cause**: Password reset does not revoke existing sessions
- **Impact**: Old sessions remain valid after password change
- **Severity**: P2
- **Affected**: routes/auth.js
- **Evidence**: AUDIT_REPORT.md F-03 (medium)
- **Remediation**: Revoke all sessions on password change

### R-SEC-03: No Refresh Token Reuse Detection
- **Root cause**: Refresh tokens not invalidated on reuse
- **Impact**: Stolen refresh tokens remain valid indefinitely
- **Severity**: P2
- **Affected**: routes/auth.js, models/user.js
- **Evidence**: AUDIT_REPORT.md F-03
- **Remediation**: Implement refresh token rotation with reuse detection

### R-SEC-04: Webhook SSRF Surface
- **Root cause**: Any http(s) URL accepted for webhooks
- **Impact**: Potential SSRF if admin compromised
- **Severity**: Low (mitigated by admin-gate, 10s timeout, HMAC)
- **Affected**: routes/webhooks.js, services/webhook-dispatcher.js
- **Evidence**: AUDIT_REPORT.md F-02 (medium)
- **Remediation**: URL allowlist, DNS rebinding protection

### R-SEC-05: Login Error Oracle
- **Root cause**: Different error codes for different failure modes
- **Impact**: User enumeration possible
- **Severity**: Low
- **Affected**: routes/auth.js
- **Evidence**: AUDIT_REPORT.md F-03 (low)
- **Remediation**: Uniform error messages for all auth failures

---

## 5. Hardware & Device Risks

### R-HW-01: Firmware Not Compiled or Tested
- **Root cause**: No arduino-cli/PlatformIO; sketches not compiled
- **Impact**: Firmware behavior unverified; sensor readings may not match code
- **Severity**: P1
- **Affected**: All 5 .ino sketches
- **Evidence**: No compilation artifacts; no hardware testing
- **Remediation**: Install arduino-cli; compile all sketches; flash and test

### R-HW-02: MQ Sensor Scale Ambiguity
- **Root cause**: 3 different scales across firmware (0-1, 0-100, 0-500)
- **Impact**: MQ readings cannot be thresholded without per-device calibration
- **Severity**: P1
- **Affected**: Firmware + backend + frontend
- **Evidence**: Thresholds removed in B5; no calibration system
- **Remediation**: Per-device calibration curve; store in device metadata

### R-HW-03: TDS Temperature Compensation Absent
- **Root cause**: DFRobot TDS curve assumes 25C
- **Impact**: TDS readings inaccurate at non-25C
- **Severity**: P2
- **Affected**: ESP32_WiFi.ino
- **Evidence**: Comment in firmware
- **Remediation**: Add temperature compensation formula

---

## 6. External-Data Reliability Risks

### R-EXT-01: All External Providers Unverified Live
- **Root cause**: No API keys set; all adapters use simulated fallback
- **Impact**: Production may use synthetic data without clear indication
- **Severity**: P1
- **Affected**: All 8 source adapters
- **Evidence**: .env.example has empty keys; no live tests
- **Remediation**: Set API keys; run live integration tests; verify real data

### R-EXT-02: No Retry Logic
- **Root cause**: Adapters use single fetch with 8s timeout; no retries
- **Impact**: Transient failures cause data gaps
- **Severity**: P2
- **Affected**: All source adapters
- **Evidence**: No retry logic in adapter code
- **Remediation**: Exponential backoff retry (3 attempts)

### R-EXT-03: No Timezone Handling
- **Root cause**: Open-Meteo timestamps are naive (YYYY-MM-DDTHH:MM); appended :00Z
- **Impact**: Potential timestamp errors for non-UTC locations
- **Severity**: P2
- **Affected**: data-normalizer.js, wind-engine.js
- **Evidence**: CHANGELOG.md (fixed for Open-Meteo)
- **Remediation**: Proper timezone handling per source

---

## 7. Database & Persistence Risks

### R-DB-01: Legacy Schema Migration Untested on Production
- **Root cause**: Dev DB 11+ days behind; migration runs at boot; only tested on dev
- **Impact**: Production migration may fail or lose data
- **Severity**: P1
- **Affected**: models/connection.js
- **Evidence**: REMEDIATION_PROGRESS.md (B3/B7)
- **Remediation**: Test on production-like DB; document rollback

### R-DB-02: No Pagination
- **Root cause**: List endpoints use caps (50-5000), not cursors
- **Impact**: Large datasets cannot be efficiently browsed
- **Severity**: P3
- **Affected**: All list endpoints
- **Evidence**: No cursor-based pagination found
- **Remediation**: Implement cursor-based pagination

### R-DB-03: Support Tickets In-Memory
- **Root cause**: route/support.js uses in-memory array
- **Impact**: Tickets lost on restart
- **Severity**: P2
- **Affected**: routes/support.js
- **Evidence**: AUDIT_REPORT.md F-09 (PW)
- **Remediation**: Persist to PostgreSQL

---

## 8. User Experience & Misleading Feature Risks

### R-UX-01: Landing Page Simulated Telemetry
- **Root cause**: "LIVE TELEMETRY UPDATED 4S AGO" + "04 NODES ONLINE" with backend unreachable
- **Impact**: Misleading marketing claims
- **Severity**: P2
- **Affected**: pern-landing/
- **Evidence**: AUDIT_REPORT.md F-18 (P2)
- **Remediation**: Remove simulated counters or connect to real backend

### R-UX-02: Zero-as-Good Verdict
- **Root cause**: Sensors zero-state mimics clean air (AQI 0 = "Good")
- **Impact**: Users may think no data = clean air
- **Severity**: P2
- **Affected**: Sensors.tsx, Dashboard.tsx
- **Evidence**: AUDIT_REPORT.md F-18 (P2)
- **Remediation**: Honest zero-state (no data, not good)

### R-UX-03: Maps Without Provenance Badge
- **Root cause**: Maps avg cards lack provenance badge
- **Impact**: Users cannot distinguish real from simulated data on maps
- **Severity**: P2
- **Affected**: MapsWeatherHub.tsx, RealSensorMap.tsx
- **Evidence**: AUDIT_REPORT.md F-18 (P2)
- **Remediation**: Add ProvenanceBadge to map popups

### R-UX-04: Dead Route Guard
- **Root cause**: RequireAuth is dead code in practice (demo auto-seeds)
- **Impact**: Route protection ineffective
- **Severity**: P2
- **Affected**: App.tsx, RequireAuth.tsx
- **Evidence**: AUDIT_REPORT.md F-18 (P2)
- **Remediation**: Fix guard to actually redirect unauthenticated users

---

## 9. Infrastructure & Deployment Risks

### R-INF-01: K8s Secrets Are Placeholders
- **Root cause**: secret.yaml has REPLACE_ME values
- **Impact**: Cannot deploy to K8s without manual secret creation
- **Severity**: P1
- **Affected**: k8s/secret.yaml
- **Evidence**: k8s/secret.yaml (REPLACE_ME)
- **Remediation**: Create real secrets out-of-band (documented in secret.yaml comments)

### R-INF-02: No K8s Workloads for DB/MQTT/Redis/Logto
- **Root cause**: Only frontend, backend, pern-ai have Deployments
- **Impact**: Cannot fully deploy to K8s
- **Severity**: P1
- **Affected**: k8s/
- **Evidence**: k8s/deployment.yaml, k8s/ai-deployment.yaml
- **Remediation**: Add StatefulSets for PostgreSQL, Mosquitto, Redis; Deployment for Logto

### R-INF-03: No Container Images Pushed
- **Root cause**: Images reference GHCR but may not be pushed
- **Impact**: K8s cannot pull images
- **Severity**: P1
- **Affected**: k8s/deployment.yaml, k8s/ai-deployment.yaml
- **Evidence**: Image references to ghcr.io/yaseztaha-cyber/
- **Remediation**: Build and push images; document in CI/CD

### R-INF-04: pern-edge No Env/Healthcheck in Compose
- **Root cause**: Edge agent service has no environment variables or healthcheck
- **Impact**: Edge agent may fail silently
- **Severity**: P2
- **Affected**: docker-compose.yml (pern-edge)
- **Evidence**: docker-compose.yml lines 59-66
- **Remediation**: Wire env vars; add healthcheck

### R-INF-05: Monitoring Exporters Removed
- **Root cause**: Postgres/Redis exporter jobs removed; frontend has no /metrics
- **Impact**: Incomplete monitoring coverage
- **Severity**: P3
- **Affected**: monitoring/prometheus.yml
- **Evidence**: prometheus.yml comments
- **Remediation**: Add exporter sidecars; remove frontend scrape or add metrics endpoint

---

## 10. Testing & Maintainability Risks

### R-TEST-01: ~30 Routers Lack Dedicated Route Tests
- **Root cause**: Ship-path tests only for 7 routers; rest have partial or none
- **Impact**: Regressions may go undetected
- **Severity**: P2
- **Affected**: pern-backend/routes/ (24 untested routers)
- **Evidence**: REGRESSION_TEST_MATRIX.md (coverage gaps)
- **Remediation**: Add ship-path route tests for remaining routers

### R-TEST-02: ~30 Pages Lack Interaction Coverage
- **Root cause**: pages.test.tsx is mock-heavy/static-text for most pages
- **Impact**: UI regressions may go undetected
- **Severity**: P2
- **Affected**: pern-frontend/src/pages/ (30+ pages)
- **Evidence**: REGRESSION_TEST_MATRIX.md (coverage gaps)
- **Remediation**: Add interaction tests for critical user flows

### R-TEST-03: God Files
- **Root cause**: Large files without module docs (1323-line DeviceHealthDashboard, etc.)
- **Impact**: Change blast radius; drift risk
- **Severity**: P3
- **Affected**: Multiple files
- **Evidence**: AUDIT_REPORT.md F-21
- **Remediation**: Staged splits behind tests

### R-TEST-04: Locale Mirrors (537 lines)
- **Root cause**: EN/AR dictionaries are 537-line mirrors
- **Impact**: Maintenance burden; potential drift
- **Severity**: P3
- **Affected**: pern-frontend/src/lib/i18n/
- **Evidence**: AUDIT_REPORT.md F-21
- **Remediation**: Single source with translation keys

---

*See `docs/roadmap/REMEDIATION_ROADMAP.md` for prioritized fixes.*
*See `docs/audit/PLACEHOLDERS_AND_INCOMPLETE_FEATURES.md` for detailed findings.*
