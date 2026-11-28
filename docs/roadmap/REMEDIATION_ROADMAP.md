# PERN — Remediation Roadmap

## Overview

This roadmap turns the audit findings into a practical, evidence-based engineering plan. Priorities are based on user impact, scientific risk, security risk, correctness, and dependencies — not task difficulty or visual impressiveness.

## Priority Levels

- **P0**: Immediate critical failure, security risk, or integrity threat
- **P1**: Important correctness or scientific-validity blocker
- **P2**: Significant incomplete functionality or reliability issue
- **P3**: Enhancement, usability improvement, or technical debt

---

## Phase 1: Scientific Validity (P0/P1)

### Task 1.1: Accumulate Real NWP Forecast Snapshots
- **Finding**: R-FC-02, R-SCI-01
- **What**: Schedule daily Open-Meteo 16-day forecast snapshots per grid point into the nwp feature group
- **Why**: Current NWP numbers use ERA5 reanalysis (near-truth), overstating live skill. Real forecast skill must be measured
- **Affected**: pern-ai, pern-backend/services/sources/open-meteo-source.js, feature-etl.js
- **Prerequisites**: Open-Meteo API access (keyless), storage for snapshots
- **Implementation**: Use snapshot_nwp.py to accumulate data/nwp_live/YYYY-MM-DD.csv; run eval_nwp.py --live after 3+ weeks
- **Verification**: Compare live NWP vs ERA5 proxy; measure skill decay with lead time
- **Acceptance**: 3+ weeks of snapshots accumulated; live gate evaluated; promotion decision documented
- **Dependencies**: Time (3+ weeks), no external credentials needed

### Task 1.2: Set Real OpenAQ API Key and Fetch Air Labels
- **Finding**: R-SCI-03, F-EXT-02
- **What**: Provision OPENAQ_API_KEY; run fetch_openaq_labels.py; retrain air_artifact
- **Why**: Air quality predictions currently use synthetic labels; no real validation
- **Affected**: pern-ai (fetch_openaq_labels.py, make_real_air_dataset.py), pern-backend/services/sources/openaq-source.js
- **Prerequisites**: OpenAQ API key (free registration)
- **Implementation**: Set key; run fetcher; verify schema matches synthetic; retrain
- **Verification**: Real OpenAQ data retrieved; air benchmark run; RMSE < 0.5 × target std
- **Acceptance**: First real air benchmark run completed; air 1d RMSE < 0.5 × target std
- **Dependencies**: OpenAQ API key

### Task 1.3: Provision CAMS API Key
- **Finding**: F-EXT-04
- **What**: Set CAMS_API_KEY; verify cams-source.js fetchByLocation works
- **Why**: Virtual sensors and satellite data depend on CAMS; currently simulated
- **Affected**: pern-backend/services/sources/cams-source.js, satellite-engine.js
- **Prerequisites**: CAMS API key (free registration via Copernicus)
- **Implementation**: Set key; test fetchByLocation; verify data quality
- **Verification**: Real CAMS data retrieved for test coordinates
- **Acceptance**: Real satellite data persisted with external_observation provenance
- **Dependencies**: CAMS API key

### Task 1.4: Fix EPA AQI Breakpoints
- **Finding**: R-SCI-06, R-F4
- **What**: Bump PM2.5 AQI table from 2012 to 2024 breakpoints (EPA 89 FR 16202)
- **Why**: Current breakpoints (Good upper 12.0) don't match 2024 standard (Good upper 9.0)
- **Affected**: pern-frontend/src/lib/epa-standards.ts, parity-fixtures/ehi-aqi.json, ehi-aqi-parity tests (both runtimes)
- **Prerequisites**: None
- **Implementation**: Update breakpoint table; update parity fixture; update tests
- **Verification**: Parity tests pass with new breakpoints; AQI values match EPA calculator
- **Acceptance**: Coordinated table+fixture+test bump; all parity tests green
- **Dependencies**: None

### Task 1.5: Per-Engine-Method Conformal Recalibration
- **Finding**: R-SCI-07, R-F1
- **What**: Recalibrate conformal intervals per engine method (anomaly vs MOS-blend vs ensemble)
- **Why**: Current intervals under-cover at 7d (0.878) and 30d (0.734) because calibrated on anomaly residuals
- **Affected**: pern-ai (conformal.py, forecast.py)
- **Prerequisites**: None
- **Implementation**: Separate conformal tables per method; apply method-specific qhat at serve time
- **Verification**: Coverage within 88-93% band at all horizons
- **Acceptance**: h=7 coverage >= 0.88, h=30 coverage >= 0.88
- **Dependencies**: None

### Task 1.6: Station-Aware MOS
- **Finding**: R-SCI-08, R-F2
- **What**: Implement station-aware MOS when binding to distant grid cell
- **Why**: Current engine binds to nearest POWER grid; MOS fit on grid-cell obs; station targets ~+3C off
- **Affected**: pern-ai (forecast.py, mos.py)
- **Prerequisites**: C1-STA station data
- **Implementation**: Add station offset correction to MOS; calibrate on station residuals
- **Verification**: With-NWP no worse than without-NWP for station observations
- **Acceptance**: C1-STA track improves from exploratory to headline-eligible
- **Dependencies**: GHCN station data

### Task 1.7: Feed Raw Archived NWP into h=7 Ensemble
- **Finding**: R-FC-01, R-F3
- **What**: Feed raw archived NWP into h=7 ensemble instead of relying on MOS blend alone
- **Why**: Raw NWP beats PERN blend by -55.2% at h=7; blend is losing information
- **Affected**: pern-ai (forecast.py, quantile_ensemble.py)
- **Prerequisites**: Task 1.1 (real NWP snapshots)
- **Implementation**: Add NWP as direct feature in ensemble; retrain; evaluate parsimony gate
- **Verification**: pern vs B4 improves; CI excludes 0
- **Acceptance**: pern MAE <= B4 MAE at h=7 (CI excludes 0)
- **Dependencies**: Task 1.1

---

## Phase 2: Data Integrity (P1/P2)

### Task 2.1: Remove Synthetic Fallback in Feature ETL
- **Finding**: R-DI-01
- **What**: Remove synthesis in NWP daily-series fallback; use honest unavailability
- **Why**: AI feature store may contain synthetic data
- **Affected**: feature-etl.js
- **Prerequisites**: None
- **Implementation**: Replace _simulate with null/unavailable; flag synthetic rows if any
- **Verification**: No synthetic data in feature_vectors table
- **Acceptance**: feature_vectors contains only real or explicitly-flagged data
- **Dependencies**: None

### Task 2.2: Add Provenance to Virtual Sensors
- **Finding**: R-DI-02
- **What**: Add provenance='external_observation' or 'simulated' to virtual sensor creation
- **Why**: Virtual sensor readings not distinguishable from real satellite data
- **Affected**: satellite-engine.js, virtual-sensors.ts
- **Prerequisites**: None
- **Implementation**: Set provenance on virtual sensor creation based on data source
- **Verification**: Virtual sensors carry correct provenance
- **Acceptance**: Every virtual sensor has provenance + source
- **Dependencies**: None

### Task 2.3: Test Legacy Schema Migration on Production-Like DB
- **Finding**: R-DB-01
- **What**: Test migration on production-like database; document rollback
- **Why**: Dev DB 11+ days behind; migration only tested on dev
- **Affected**: models/connection.js
- **Prerequisites**: Production-like PostgreSQL instance
- **Implementation**: Run migration in transaction; verify data preserved; document rollback
- **Verification**: All tables migrated; row counts unchanged; provenance backfilled to 'unknown'
- **Acceptance**: Migration tested and documented; rollback procedure exists
- **Dependencies**: Production-like DB

### Task 2.4: Implement Device-Side Message IDs
- **Finding**: R-DI-04
- **What**: Add message IDs to device firmware for exactly-once semantics
- **Why**: Server-stamped timestamps produce duplicates on retry
- **Affected**: Firmware sketches, ingest pipeline
- **Prerequisites**: Firmware compilation (Task 3.1)
- **Implementation**: Add msg_id to payload; dedup on msg_id + device_id
- **Verification**: Retry same msg_id → no duplicate
- **Acceptance**: Exactly-once semantics for device readings
- **Dependencies**: Task 3.1

---

## Phase 3: Hardware & Firmware (P1/P2)

### Task 3.1: Compile and Test Firmware
- **Finding**: R-HW-01, F-HW-01
- **What**: Install arduino-cli; compile all 5 sketches; flash and test
- **Why**: Firmware behavior unverified
- **Affected**: All .ino sketches
- **Prerequisites**: arduino-cli or PlatformIO
- **Implementation**: Install toolchain; compile each sketch; flash to device; verify MQTT publish
- **Verification**: All sketches compile; device publishes valid JSON
- **Acceptance**: Firmware compiles, flashes, and publishes valid data
- **Dependencies**: Hardware (ESP32, Arduino Uno)

### Task 3.2: Implement Per-Device Calibration
- **Finding**: R-HW-02
- **What**: Store per-device calibration curves; apply to sensor readings
- **Why**: MQ sensor scales differ across firmware; cannot threshold without calibration
- **Affected**: Firmware, backend (device metadata), analysis-engine.js
- **Prerequisites**: Task 3.1
- **Implementation**: Calibration UI; store curve in device metadata; apply in ingest pipeline
- **Verification**: Calibrated readings match reference
- **Acceptance**: Per-device calibration applied; mq thresholds re-enabled
- **Dependencies**: Task 3.1, hardware

### Task 3.3: Add TDS Temperature Compensation
- **Finding**: R-HW-03
- **What**: Add temperature compensation to TDS calculation
- **Why**: TDS readings inaccurate at non-25C
- **Affected**: ESP32_WiFi.ino
- **Prerequisites**: Task 3.1
- **Implementation**: Add compensation formula using water temperature
- **Verification**: TDS accurate at multiple temperatures
- **Acceptance**: TDS within 5% of reference at 15-35C
- **Dependencies**: Task 3.1

---

## Phase 4: Security (P1/P2)

### Task 4.1: Delay Token Issuance Until Email Verified
- **Finding**: R-SEC-01
- **What**: Don't issue JWT until email_verified=true
- **Why**: Unverified users can access API
- **Affected**: routes/auth.js
- **Prerequisites**: None
- **Implementation**: Return 403 EMAIL_NOT_VERIFIED on login if not verified; issue token only after verification
- **Verification**: Unverified user cannot access protected endpoints
- **Acceptance**: Token issued only after email verification
- **Dependencies**: None

### Task 4.2: Revoke Sessions on Password Change
- **Finding**: R-SEC-02
- **What**: Invalidate all sessions on password reset
- **Why**: Old sessions remain valid after password change
- **Affected**: routes/auth.js
- **Prerequisites**: None
- **Implementation**: Delete all sessions for user on password change
- **Verification**: Old session token rejected after password change
- **Acceptance**: All sessions revoked on password change
- **Dependencies**: None

### Task 4.3: Implement Refresh Token Reuse Detection
- **Finding**: R-SEC-03
- **What**: Rotate refresh tokens; detect reuse; revoke family on reuse
- **Why**: Stolen refresh tokens remain valid indefinitely
- **Affected**: routes/auth.js, models/user.js
- **Prerequisites**: None
- **Implementation**: Store refresh token family; on reuse, revoke entire family
- **Verification**: Reused refresh token → all tokens in family revoked
- **Acceptance**: Reuse detection implemented and tested
- **Dependencies**: None

---

## Phase 5: Deployment (P1/P2)

### Task 5.1: Create Real K8s Secrets
- **Finding**: R-INF-01
- **What**: Create real Secret out-of-band with production values
- **Why**: K8s cannot deploy with placeholder secrets
- **Affected**: k8s/secret.yaml
- **Prerequisites**: Production credentials
- **Implementation**: kubectl create secret generic pern-secrets --from-literal=...
- **Verification**: Secret exists in cluster; pods can read env vars
- **Acceptance**: All required secrets populated
- **Dependencies**: Production credentials

### Task 5.2: Add K8s Workloads for DB/MQTT/Redis/Logto
- **Finding**: R-INF-02
- **What**: Add StatefulSets for PostgreSQL, Mosquitto, Redis; Deployment for Logto
- **Why**: Cannot fully deploy to K8s
- **Affected**: k8s/
- **Prerequisites**: Task 5.1
- **Implementation**: Create manifests; configure persistent volumes; test
- **Verification**: All services running in cluster
- **Acceptance**: Full stack deployable to K8s
- **Dependencies**: Task 5.1

### Task 5.3: Build and Push Container Images
- **Finding**: R-INF-03
- **What**: Build and push images to GHCR
- **Why**: K8s cannot pull images
- **Affected**: CI/CD, Dockerfiles
- **Prerequisites**: GHCR access
- **Implementation**: GitHub Actions workflow for build+push; tag with version
- **Verification**: Images pullable from cluster
- **Acceptance**: All images available in registry
- **Dependencies**: GHCR access

### Task 5.4: Wire pern-edge Env/Healthcheck
- **Finding**: R-INF-04
- **What**: Add environment variables and healthcheck to pern-edge in Compose
- **Why**: Edge agent may fail silently
- **Affected**: docker-compose.yml (pern-edge)
- **Prerequisites**: None
- **Implementation**: Add env vars (MQTT_BROKER, BACKEND_URL, etc.); add healthcheck on port 9090
- **Verification**: Edge agent starts with correct config; healthcheck passes
- **Acceptance**: Edge agent healthy in Compose
- **Dependencies**: None

---

## Phase 6: Testing & Maintainability (P2/P3)

### Task 6.1: Add Ship-Path Route Tests for Remaining Routers
- **Finding**: R-TEST-01
- **What**: Add supertest route tests for 24 untested routers
- **Why**: Regressions may go undetected
- **Affected**: pern-backend/__tests__/
- **Prerequisites**: None
- **Implementation**: Follow router-ship-path.test.js pattern; test authz + canonical envelopes
- **Verification**: All routers have at least 1 ship-path test
- **Acceptance**: 31 routers have dedicated tests
- **Dependencies**: None

### Task 6.2: Add Interaction Tests for Critical Flows
- **Finding**: R-TEST-02
- **What**: Add interaction tests for critical user flows (login, sensor ingest, alert creation)
- **Why**: UI regressions may go undetected
- **Affected**: pern-frontend/src/__tests__/
- **Prerequisites**: None
- **Implementation**: Follow pages-interaction.test.tsx pattern
- **Verification**: Critical flows tested
- **Acceptance**: Top 10 user flows have interaction tests
- **Dependencies**: None

### Task 6.3: Refactor God Files
- **Finding**: R-TEST-03, F-DEAD-04
- **What**: Split large files into smaller modules
- **Why**: Change blast radius; drift risk
- **Affected**: DeviceHealthDashboard.tsx (1323), Settings.tsx (1204), AI.tsx (1092), DeviceConnection.tsx (1040), auth.js (727)
- **Prerequisites**: Tests covering current behavior
- **Implementation**: Extract sub-components/services; maintain test coverage
- **Verification**: All tests pass after refactor; no behavior change
- **Acceptance**: No file > 500 lines
- **Dependencies**: Task 6.1, 6.2

### Task 6.4: Consolidate Locale Mirrors
- **Finding**: R-TEST-04
- **What**: Single source with translation keys
- **Why**: 537-line mirrors; maintenance burden
- **Affected**: pern-frontend/src/lib/i18n/
- **Prerequisites**: None
- **Implementation**: Extract common keys; generate both from single source
- **Verification**: Parity test still passes
- **Acceptance**: Single source of truth for i18n
- **Dependencies**: None

---

## Phase 7: UX & Performance (P2/P3)

### Task 7.1: Remove Landing Page Simulated Telemetry
- **Finding**: R-UX-01
- **What**: Remove or connect simulated counters
- **Why**: Misleading marketing claims
- **Affected**: pern-landing/
- **Prerequisites**: None
- **Implementation**: Remove simulated counters; or connect to real backend health
- **Verification**: No simulated data presented as real
- **Acceptance**: Landing page honest about data status
- **Dependencies**: None

### Task 7.2: Fix Zero-as-Good Verdict
- **Finding**: R-UX-02
- **What**: Honest zero-state (no data, not good)
- **Why**: Users may think no data = clean air
- **Affected**: Sensors.tsx, Dashboard.tsx
- **Prerequisites**: None
- **Implementation**: Show "No data" instead of "Good" when no readings
- **Verification**: Zero readings → "No data" verdict
- **Acceptance**: No misleading zero-state
- **Dependencies**: None

### Task 7.3: Add Provenance Badge to Maps
- **Finding**: R-UX-03
- **What**: Add ProvenanceBadge to map popups
- **Why**: Users cannot distinguish real from simulated data on maps
- **Affected**: MapsWeatherHub.tsx, RealSensorMap.tsx
- **Prerequisites**: None
- **Implementation**: Add ProvenanceBadge component to map markers
- **Verification**: Map popups show provenance
- **Acceptance**: All map data has provenance badge
- **Dependencies**: None

### Task 7.4: Fix Dead Route Guard
- **Finding**: R-UX-04
- **What**: Make RequireAuth actually redirect unauthenticated users
- **Why**: Route protection ineffective
- **Affected**: App.tsx, RequireAuth.tsx
- **Prerequisites**: None
- **Implementation**: Check auth state; redirect to /login if unauthenticated
- **Verification**: Unauthenticated user redirected to login
- **Acceptance**: Route guard functional
- **Dependencies**: None

### Task 7.5: Optimize Frontend Bundle
- **Finding**: R-PERF-01
- **What**: Reduce bundle size (code splitting, lazy loading, tree shaking)
- **Why**: 13.3 MiB initial load too slow
- **Affected**: vite.config.ts, App.tsx
- **Prerequisites**: None
- **Implementation**: Dynamic imports for heavy components; tree-shake unused deps
- **Verification**: Bundle size < 8 MiB
- **Acceptance**: Lighthouse performance score > 80
- **Dependencies**: None

---

## Phase 8: Cleanup (P3)

### Task 8.1: Remove Dead Code
- **Finding**: F-DEAD-01 to F-DEAD-06
- **What**: Remove simulator.js, duplicate Dockerfiles, $viteOut, root node_modules
- **Why**: Repository clutter
- **Affected**: Root directory
- **Prerequisites**: Verify no references
- **Implementation**: Delete files; update .gitignore
- **Verification**: No broken references
- **Acceptance**: Clean repository root
- **Dependencies**: None

### Task 8.2: Persist Support Tickets
- **Finding**: R-DB-03
- **What**: Move support tickets to PostgreSQL
- **Why**: Tickets lost on restart
- **Affected**: routes/support.js
- **Prerequisites**: None
- **Implementation**: Create support_tickets table; migrate route to use DB
- **Verification**: Tickets persist across restarts
- **Acceptance**: Support tickets in PostgreSQL
- **Dependencies**: None

### Task 8.3: Add Pagination
- **Finding**: R-DB-02
- **What**: Implement cursor-based pagination on list endpoints
- **Why**: Large datasets cannot be efficiently browsed
- **Affected**: All list endpoints
- **Prerequisites**: None
- **Implementation**: Add cursor param; return next_cursor in response
- **Verification**: Pagination works; no duplicates
- **Acceptance**: All list endpoints support pagination
- **Dependencies**: None

---

## Summary

| Phase | Tasks | Priority | Focus |
|-------|-------|----------|-------|
| 1 | 7 tasks | P0/P1 | Scientific validity |
| 2 | 4 tasks | P1/P2 | Data integrity |
| 3 | 3 tasks | P1/P2 | Hardware/firmware |
| 4 | 3 tasks | P1/P2 | Security |
| 5 | 4 tasks | P1/P2 | Deployment |
| 6 | 4 tasks | P2/P3 | Testing/maintainability |
| 7 | 5 tasks | P2/P3 | UX/performance |
| 8 | 3 tasks | P3 | Cleanup |

**Total: 33 tasks across 8 phases.**

A task is not scientifically complete merely because code has been merged or tests pass. Implementation completion and validation completion are distinct.

---

*See `docs/audit/` for detailed gap analysis.*
*See `docs/portfolio/` for capability documentation.*
