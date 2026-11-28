# PERN — Enhancement Plan (Post-Documentation)

## Context

Documentation package is complete (12 files under `docs/`). The platform is a release-candidate for a controlled pilot. All P0/P1 audit findings are fixed. Remaining work falls into: scientific validity gaps, testing gaps, performance, deployment, security residuals, UX, and hardware verification.

## Goal

Prioritize enhancements that maximize real-world reliability, scientific credibility, and deployability without scope creep.

---

## Phase 1: Scientific Credibility (P0/P1)

### 1.1 Accumulate Real NWP Forecast Snapshots
- **Why**: All NWP numbers use ERA5 reanalysis (near-truth), overstating live skill. Real forecast skill unmeasured.
- **Action**: Schedule daily Open-Meteo 16-day forecast snapshots per grid point (`snapshot_nwp.py`). Run `eval_nwp.py --live` after 3+ weeks.
- **Acceptance**: Live gate evaluated; promotion decision documented.
- **Files**: `pern-ai/snapshot_nwp.py`, `pern-ai/eval_nwp.py`, `pern-backend/services/sources/open-meteo-source.js`

### 1.2 Real Air Labels + CAMS Key
- **Why**: Air quality track uses synthetic PM2.5 labels. No real validation.
- **Action**: Provision `OPENAQ_API_KEY` and `CAMS_API_KEY`. Run `fetch_openaq_labels.py`. Retrain `air_artifact.joblib`.
- **Acceptance**: First real air benchmark run; air 1d RMSE < 0.5 × target std.
- **Files**: `pern-ai/fetch_openaq_labels.py`, `pern-ai/make_real_air_dataset.py`, `pern-backend/services/sources/cams-source.js`

### 1.3 Fix EPA AQI Breakpoints
- **Why**: Shipped table uses 2012 pre-May-2024 breakpoints; code cites 2024 AQI TAD (Good upper 12.0→9.0).
- **Action**: Coordinated bump of `epa-standards.ts`, `parity-fixtures/ehi-aqi.json`, and both parity tests.
- **Acceptance**: All parity tests green with 2024 breakpoints.
- **Files**: `pern-frontend/src/lib/epa-standards.ts`, `parity-fixtures/ehi-aqi.json`

### 1.4 Per-Method Conformal Recalibration
- **Why**: Intervals under-cover at 7d (0.878) and 30d (0.734) because calibrated on anomaly residuals, not MOS-blend.
- **Action**: Separate conformal tables per engine method; apply method-specific qhat at serve time.
- **Acceptance**: Coverage within 88-93% at all horizons.
- **Files**: `pern-ai/app/ml/conformal.py`, `pern-ai/app/ml/forecast.py`

### 1.5 Station-Aware MOS
- **Why**: Engine binds to nearest POWER grid; station targets ~+3°C off (HECP/ISMAILIA). With-NWP worse than without-NWP.
- **Action**: Add station offset correction to MOS; calibrate on station residuals.
- **Acceptance**: C1-STA track improves from exploratory to headline-eligible (≥5 stations, ≥3,000 cases).
- **Files**: `pern-ai/app/ml/forecast.py`, `pern-ai/app/ml/mos.py`

---

## Phase 2: Security Hardening (P1/P2)

### 2.1 Delay Token Issuance Until Email Verified
- **Why**: Registration issues JWT before email verification; unverified users can access API.
- **Action**: Return 403 `EMAIL_NOT_VERIFIED` on login if not verified; issue token only after verification.
- **Acceptance**: Unverified user cannot access protected endpoints.
- **Files**: `pern-backend/routes/auth.js`

### 2.2 Revoke Sessions on Password Change
- **Why**: Old sessions remain valid after password reset.
- **Action**: Delete all sessions for user on password change.
- **Acceptance**: Old session token rejected after password change.
- **Files**: `pern-backend/routes/auth.js`

### 2.3 Refresh Token Reuse Detection
- **Why**: Stolen refresh tokens remain valid indefinitely.
- **Action**: Store refresh token family; on reuse, revoke entire family.
- **Acceptance**: Reused refresh token → all tokens in family revoked.
- **Files**: `pern-backend/routes/auth.js`, `pern-backend/models/user.js`

---

## Phase 3: UX Honesty (P2)

### 3.1 Remove Landing Page Simulated Telemetry
- **Why**: "LIVE TELEMETRY UPDATED 4S AGO" + "04 NODES ONLINE" with backend unreachable; 94% accuracy as product fact.
- **Action**: Remove simulated counters or connect to real backend health endpoint.
- **Acceptance**: No simulated data presented as real.
- **Files**: `pern-landing/src/`

### 3.2 Fix Zero-as-Good Verdict
- **Why**: Sensors zero-state mimics clean air (AQI 0 = "Good").
- **Action**: Show "No data" instead of "Good" when no readings.
- **Acceptance**: Zero readings → "No data" verdict.
- **Files**: `pern-frontend/src/pages/Sensors.tsx`, `pern-frontend/src/pages/Dashboard.tsx`

### 3.3 Add Provenance Badge to Maps
- **Why**: Maps avg cards lack provenance badge; users cannot distinguish real from simulated.
- **Action**: Add `ProvenanceBadge` to map popups.
- **Acceptance**: All map data has provenance badge.
- **Files**: `pern-frontend/src/pages/MapsWeatherHub.tsx`, `pern-frontend/src/pages/RealSensorMap.tsx`

### 3.4 Fix Dead Route Guard
- **Why**: `RequireAuth` is dead code in practice (demo auto-seeds).
- **Action**: Check auth state; redirect to /login if unauthenticated.
- **Acceptance**: Unauthenticated user redirected to login.
- **Files**: `pern-frontend/src/App.tsx`, `pern-frontend/src/components/RequireAuth.tsx`

---

## Phase 4: Testing Coverage (P2)

### 4.1 Ship-Path Route Tests for Remaining Routers
- **Why**: 24 routers lack dedicated route tests; regressions may go undetected.
- **Action**: Follow `router-ship-path.test.js` pattern for all 31 routers.
- **Acceptance**: All routers have at least 1 ship-path test.
- **Files**: `pern-backend/__tests__/`

### 4.2 Interaction Tests for Critical Flows
- **Why**: 30+ pages lack interaction coverage beyond smoke render.
- **Action**: Follow `pages-interaction.test.tsx` pattern for top 10 user flows.
- **Acceptance**: Critical flows tested with real interactions.
- **Files**: `pern-frontend/src/__tests__/`

---

## Phase 5: Deployment Readiness (P1/P2)

### 5.1 Create Real K8s Secrets
- **Why**: `secret.yaml` has `REPLACE_ME` values; cannot deploy.
- **Action**: Create real Secret out-of-band with production values.
- **Acceptance**: All required secrets populated in cluster.
- **Files**: `k8s/secret.yaml`

### 5.2 Add K8s Workloads for DB/MQTT/Redis/Logto
- **Why**: Only frontend, backend, pern-ai have Deployments; no StatefulSets for dependencies.
- **Action**: Add StatefulSets for PostgreSQL, Mosquitto, Redis; Deployment for Logto.
- **Acceptance**: Full stack deployable to K8s.
- **Files**: `k8s/`

### 5.3 Build and Push Container Images
- **Why**: Images reference GHCR but may not be pushed.
- **Action**: GitHub Actions workflow for build+push; tag with version.
- **Acceptance**: All images available in registry.
- **Files**: `.github/workflows/`, `Dockerfile.backend`, `Dockerfile.frontend`

### 5.4 Wire pern-edge Env/Healthcheck
- **Why**: Edge agent has no env vars or healthcheck in Compose.
- **Action**: Add environment variables and healthcheck on port 9090.
- **Acceptance**: Edge agent healthy in Compose.
- **Files**: `docker-compose.yml`

---

## Phase 6: Hardware Verification (P1/P2)

### 6.1 Compile and Test Firmware
- **Why**: No arduino-cli/PlatformIO; sketches not compiled; no hardware testing.
- **Action**: Install toolchain; compile all 5 sketches; flash and test.
- **Acceptance**: Firmware compiles, flashes, and publishes valid data.
- **Files**: `arduino/` (all .ino sketches)

### 6.2 Implement Per-Device Calibration
- **Why**: MQ sensor scales differ across firmware (0-1, 0-100, 0-500); cannot threshold.
- **Action**: Store per-device calibration curves; apply in ingest pipeline; re-enable mq thresholds.
- **Acceptance**: Per-device calibration applied; mq thresholds re-enabled.
- **Files**: Firmware, `pern-backend/services/analysis-engine.js`, device metadata

---

## Phase 7: Performance (P3)

### 7.1 Optimize Frontend Bundle
- **Why**: 13.3 MiB initial load too slow.
- **Action**: Dynamic imports for heavy components; tree-shake unused deps.
- **Acceptance**: Bundle size < 8 MiB; Lighthouse > 80.
- **Files**: `pern-frontend/vite.config.ts`, `pern-frontend/src/App.tsx`

### 7.2 Fix WS Fan-Out
- **Why**: Single stringify per broadcast; clients Set without backpressure.
- **Action**: Pre-stringify once; add backpressure handling.
- **Acceptance**: High client counts don't cause lag.
- **Files**: `pern-backend/websocket/actuator-ws.js`

---

## Phase 8: Cleanup (P3)

### 8.1 Remove Dead Code
- **Why**: Repository clutter (simulator.js, duplicate Dockerfiles, $viteOut, root node_modules).
- **Action**: Delete files; update .gitignore.
- **Acceptance**: Clean repository root.
- **Files**: Root directory

### 8.2 Persist Support Tickets
- **Why**: Tickets lost on restart.
- **Action**: Move to PostgreSQL.
- **Acceptance**: Tickets persist across restarts.
- **Files**: `pern-backend/routes/support.js`

### 8.3 Add Pagination
- **Why**: Large datasets cannot be efficiently browsed.
- **Action**: Cursor-based pagination on all list endpoints.
- **Acceptance**: All list endpoints support pagination.
- **Files**: All list route handlers

---

## Summary

| Phase | Tasks | Priority | Focus |
|-------|-------|----------|-------|
| 1 | 5 tasks | P0/P1 | Scientific credibility |
| 2 | 3 tasks | P1/P2 | Security hardening |
| 3 | 4 tasks | P2 | UX honesty |
| 4 | 2 tasks | P2 | Testing coverage |
| 5 | 4 tasks | P1/P2 | Deployment readiness |
| 6 | 2 tasks | P1/P2 | Hardware verification |
| 7 | 2 tasks | P3 | Performance |
| 8 | 3 tasks | P3 | Cleanup |

**Total: 25 tasks across 8 phases.**

A task is not scientifically complete merely because code has been merged or tests pass. Implementation completion and validation completion are distinct.

---

*Cross-references: `docs/audit/KNOWN_DEFECTS_AND_RISKS.md`, `docs/audit/PLACEHOLDERS_AND_INCOMPLETE_FEATURES.md`, `docs/audit/feature_inventory.json`*
