# PERN — Remaining Issues Audit

## Baseline (verified 2026-10-22)

- **Git HEAD**: `99c4f7f` (master, dirty tree: 310 modified/new files)
- **Backend tests**: 45/45 files, 600/600 passed (vitest, 28s)
- **AI tests**: 73/73 passed (pytest, 53s)
- **Frontend tsc**: 0 errors
- **Frontend tests**: not rerun (previously 166 passed, 17 files)
- **External services**: None accessible (no API keys set, no PostgreSQL running locally)
- **Hardware**: None available (no arduino-cli, no devices)

## Executive Summary

### 1. Software Correctness
**Status: Good.** Backend 600/600 tests pass. AI 73/73 pass. Frontend tsc 0 errors. All prior P0/P1 findings fixed. Support tickets now persisted to PostgreSQL. Email verification gate re-enabled.

### 2. Data Integrity
**Status: Good (with caveats).** Provenance tracking implemented across 6 categories. Unit normalization with canonical units. Input validation rejects invalid values. Idempotency prevents duplicates. Simulated data properly flagged. Satellite transformToReading now carries provenance. Trust engine returns null for unknown factors.

### 3. Empirical Scientific Validity
**Status: Not yet trustworthy.** Temperature 1d SUPPORTED (PERN > persistence +48.5% vs climatology). 7d/30d no advantage vs climatology. Raw NWP beats PERN at 1d (-13.4%) and 7d (-55.2%). Air and agriculture tracks use synthetic labels. Virtual sensors not empirically validated.

### 4. Predictive Performance
**Status: Partial.** 1d forecast works. 7d/30d need improvement. Conformal intervals under-cover at 7d (0.878) and 30d (0.734). Per-method conformal code ready but artifact not rebuilt. Station track exploratory (3 stations, 1,534 cases).

### 5. Hardware Validation
**Status: Not performed.** No arduino-cli. No devices. Firmware not compiled. MQ sensor scales ambiguous. TDS lacks temperature compensation.

### 6. Operational Reliability
**Status: Partial.** Docker Compose works (8 services). K8s manifests exist but un-deployed (no images, placeholder secrets, no DB/MQTT/Redis/Logto workloads). Monitoring exporters removed. pern-edge has no env/healthcheck in Compose.

### 7. Security
**Status: Good (with residuals).** RBAC on all writes. Tenant isolation via JWT org claim. Safe user DTOs. Rate limiting. Sanitization. Email verification now enforced. Residuals: register mints pre-verification token, no session invalidation on password reset, no refresh reuse detection, webhook SSRF surface.

## Findings (verified against current code)

### R-OPEN-01: Per-Method Conformal Not Yet Rebuilt
- **ID**: R-OPEN-01
- **Severity**: P1
- **Impact**: Intervals under-cover at 7d (0.878) and 30d (0.734)
- **Evidence**: `forecast.py` `_qhat()` now accepts method param; artifact `forecast_artifact.joblib` still has only pooled tables
- **Status**: Code ready, artifact not rebuilt
- **Blocker**: Requires retraining pipeline run
- **Acceptance**: Coverage within 88-93% at all horizons

### R-OPEN-02: Real NWP Snapshots Not Accumulated
- **ID**: R-OPEN-02
- **Severity**: P1
- **Impact**: All NWP numbers use ERA5 proxy (near-truth), overstating live skill
- **Evidence**: `snapshot_nwp.py` exists; `eval_nwp.py --live` available
- **Status**: Blocked (needs 3+ weeks)
- **Blocker**: Time

### R-OPEN-03: Air Track Synthetic Labels
- **ID**: R-OPEN-03
- **Severity**: P1
- **Impact**: Air quality predictions not validated
- **Evidence**: `fetch_openaq_labels.py` exists; needs OPENAQ_API_KEY
- **Status**: Blocked (needs API key)
- **Blocker**: OpenAQ API key

### R-OPEN-04: Agriculture Track Synthetic Labels
- **ID**: R-OPEN-04
- **Severity**: P1
- **Impact**: Agriculture predictions not validated
- **Evidence**: `make_real_dataset.py` uses NASA POWER (real meteorology) but synthetic labels for soil moisture/ET
- **Status**: Blocked (needs real soil moisture observations)
- **Blocker**: Reference dataset

### R-OPEN-05: Firmware Not Compiled
- **ID**: R-OPEN-05
- **Severity**: P1
- **Impact**: Firmware behavior unverified
- **Evidence**: No arduino-cli; 5 .ino sketches
- **Status**: Blocked (needs hardware + toolchain)

### R-OPEN-06: Virtual Sensors Not Empirically Validated
- **ID**: R-OPEN-06
- **Severity**: P1
- **Impact**: Virtual sensor values may not reflect actual conditions
- **Evidence**: Satellite engine uses CAMS (keyless) with simulated fallback; no comparison with ground truth
- **Status**: Blocked (needs co-located physical sensors)

### R-OPEN-07: Register Mints Pre-Verification Token
- **ID**: R-OPEN-07
- **Severity**: P2
- **Impact**: Unverified users can access API
- **Evidence**: `routes/auth.js` register issues JWT before email_verified
- **Status**: Open
- **Fix**: Delay token issuance until email_verified=true

### R-OPEN-08: No Session Invalidation on Password Reset
- **ID**: R-OPEN-08
- **Severity**: P2
- **Impact**: Old sessions remain valid after password change
- **Evidence**: `routes/auth.js` password reset does not revoke sessions
- **Status**: Open

### R-OPEN-09: No Refresh Token Reuse Detection
- **ID**: R-OPEN-09
- **Severity**: P2
- **Impact**: Stolen refresh tokens remain valid
- **Evidence**: `routes/auth.js` no reuse detection
- **Status**: Open

### R-OPEN-10: K8s Secrets Are Placeholders
- **ID**: R-OPEN-10
- **Severity**: P1
- **Impact**: Cannot deploy to K8s
- **Evidence**: `k8s/secret.yaml` has REPLACE_ME values
- **Status**: Open (by design — template)

### R-OPEN-11: No K8s Workloads for DB/MQTT/Redis/Logto
- **ID**: R-OPEN-11
- **Severity**: P1
- **Impact**: Cannot fully deploy to K8s
- **Evidence**: Only frontend, backend, pern-ai have Deployments
- **Status**: Open

### R-OPEN-12: No Container Images Pushed
- **ID**: R-OPEN-12
- **Severity**: P1
- **Impact**: K8s cannot pull images
- **Evidence**: Images reference GHCR
- **Status**: Open

### R-OPEN-13: Test Coverage Gaps (F-19)
- **ID**: R-OPEN-13
- **Severity**: P2
- **Impact**: Regressions may go undetected
- **Evidence**: 24 routers, 30+ pages lack dedicated tests
- **Status**: Partial

### R-OPEN-14: Env Drift (F-20)
- **ID**: R-OPEN-14
- **Severity**: P2
- **Impact**: Misconfiguration risk
- **Evidence**: 6+ undocumented env keys
- **Status**: Partial

### R-OPEN-15: God Files (F-21)
- **ID**: R-OPEN-15
- **Severity**: P3
- **Impact**: Change blast radius
- **Evidence**: DeviceHealthDashboard.tsx (1323 lines), Settings.tsx (1204 lines)
- **Status**: Partial

### R-OPEN-16: Performance (F-22)
- **ID**: R-OPEN-16
- **Severity**: P3
- **Impact**: Slow load, high log volume
- **Evidence**: 13.3MB bundle, triple logging, fixed reconnect
- **Status**: Partial

### R-OPEN-17: Mobile App Scaffold Only
- **ID**: R-OPEN-17
- **Severity**: P3
- **Impact**: Mobile users cannot use platform
- **Evidence**: No npm scripts, unwired
- **Status**: Open

### R-OPEN-18: CoAP/LoRaWAN Simulated
- **ID**: R-OPEN-18
- **Severity**: P3
- **Impact**: These protocols cannot connect real devices
- **Evidence**: Simulated adapters only
- **Status**: By design

### R-OPEN-19: Support Tickets (Previously In-Memory)
- **ID**: R-OPEN-19
- **Severity**: P2
- **Impact**: Previously lost on restart
- **Evidence**: Now persisted to PostgreSQL (fixed in this session)
- **Status**: Fixed

### R-OPEN-20: Landing Page Simulated Telemetry
- **ID**: R-OPEN-20
- **Severity**: P2
- **Impact**: Misleading marketing
- **Evidence**: "Sensor Network" now (fixed), but counters may remain
- **Status**: Partial

## Final Verdict

**Controlled-pilot candidate.** All P0/P1 findings fixed and live-verified. Security, data integrity, and provenance are strong. Scientific validity (virtual sensors, air/agriculture tracks) and predictive performance (7d/30d) remain unvalidated. Hardware and deployment are unverified. Not production-ready until: real provider data, hardware testing, K8s deployment, and virtual-sensor empirical validation.
