# Changelog

All notable changes to the PERN (Pollution & Environmental Risk Navigator) project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased] — 2026-10-23 (R3 prediction-portfolio pass)

Full-system prediction audit; baseline harness + one shipped fix. See
`docs/audit/PREDICTION_BASELINE_AND_REMEDIATION_R3.md` and
`docs/audit/PREDICTION_CAPABILITY_INVENTORY.md`.

### Added
- `pern-ai/eval_portfolio.py`: rolling-origin baseline harness (real daily
  Open-Meteo/NASA-POWER archives, 16 sites) ranking served heuristics
  (DES/WMA/Holt-Winters ensemble, linear-trend fallback) against
  persistence/weekly-analog/expanding-climatology, plus an anomaly-mirror
  evaluation; results in `benchmark/evaluation-results/`.
- Regression test: Holt-Winters must track the current level (first-week
  anchor defect lockout) in `pern-frontend/src/__tests__/ai-validation.test.ts`.
- Canonical prediction capability inventory (21 surfaces classified:
  benchmarked / fixture-locked / heuristic-measured / inconclusive).

### Fixed
- `holtWinters` (prediction-engine.ts): smoothing divided by a per-day ratio
  slot, pinning the level to the mean of the first seven samples forever
  (level 30.69 on a 22.73 °C-mean series; +8.55 °C HW bias; ensemble inherited
  +3.4 °C). Fixed with per-weekday seasonal ratios (`seasonal[i % season]`)
  and a damped trend (φ = 0.9) in the HW forecast term. Measured on real
  archives (n=5,360/cell): ensemble temperature MAE 24h 3.572 → 1.161 °C,
  7d 3.709 → 1.754 °C, 30d 4.121 → 2.851 °C; humidity/wind small documented
  trade where the accidental frozen anchor used to act as a regularizer.
- Support FAQ #3 (EHI has 5 sub-indices — Air Quality, Water Quality, Human
  Comfort, Ecosystem Stress, Atmospheric Load — not the stale 6-name list),
  #10 (replaced the unmeasured "85-92% accuracy" claim with the measured
  benchmark numbers), ModelExplainability copy (fixed ensemble weights, not
  "weights each on forecast error"), `dashboard.subIndices` i18n 6 → 5.
- Stale audit rows: `FEATURE_VERIFICATION_MATRIX.md` AQI row and
  `feature_inventory.json` now record the R2 application of EPA 2024
  breakpoints; `KNOWN_DEFECTS_AND_RISKS.md` R-SCI-06 (APPLIED), R-SCI-07
  (PARTIALLY APPLIED — re-benchmark pending, parallel stream) and R-DI-02
  (LARGELY ADDRESSED) received dated status notes.
- `timestamp-sanitize.test.js` memory-fallback cases are now hermetic (pool
  stubbed) so a running local Postgres cannot silently bypass the fallback and
  leak TS-TEST rows into the dev database.

### Documentation
- `PREDICTION_METHODS.md` §6 (ensemble + HW fix with measured deltas) and
  honest designation of the two heuristic EHI surfaces.
- `docs/audit/PREDICTION_CAPABILITY_INVENTORY.md` (new) and
  `docs/audit/PREDICTION_BASELINE_AND_REMEDIATION_R3.md` (new).

## [Unreleased] — 2026-10-22/23 (R1 + R2 remediation passes)

R1 pass: see `REMEDIATION_REPORT.md` (P0/P1 findings fixed, live-verified).
R2 pass — virtual sensors, provenance honesty, AQI parity, trust engine; see
`VIRTUAL_SENSOR_REMEDIATION_REPORT.md` (A–G):

### Fixed
- Trust engine no longer fabricates constants into confidence: future
  timestamps rejected as evidence, undeclared calibration excluded (instead of
  a 0.5 half-credit) and borderline defaults dropped; insufficient-evidence
  gate returns `overall: null` with `reason: 'insufficient_evidence'`; spatial
  comparability requires < 50 km and >= 2 co-located pairs; scores clamped
  [0.1, 0.98] (`services/trust-engine.js`).
- `ai-briefing` phantom 'physical' confidence and `ai-copilot` /
  `public-api` / `routes/public.js` `?? 0.5|0.8` fallback confidence removed
  (null surfaced honestly; UI renders '—'); `upsertSensorConfidence` stores
  SQL NULL for missing evidence.
- `pern-ai` `/v1/confidence` answers HTTP 422 with `missing_features` instead
  of silently feeding zero-filled feature vectors to the model.
- `DELETE /api/v3/virtual-sensors/:id` is a real delete (in-memory pin +
  durable row); second delete and unknown ids return 404. Virtual-sensor
  CRUD is organization-scoped for non-admins (additive
  `virtual_sensors.organization_id` migration); payload `organization_id` is
  ignored.
- Satellite rows labeled `provenance: 'external_observation' | 'simulated'`;
  wind engine refuses to advect without real forecast data
  (`wind_forecast_unavailable`, plume `no_real_wind_data` instead of hardcoded
  `{3,180}`); feature-etl no longer persists synthetic vectors; automation and
  alert engines skip `provenance: 'simulated'` readings.
- EPA 2024 PM2.5 AQI breakpoints (89 FR 16202, eff. 2024-05-06) implemented in
  `pern-frontend/src/lib/epa-standards.ts` (replacing the legacy 2012 table);
  verified spot values (12→56, 25→81, 130→205, 150.4→226, 250.4→351) locked in
  parity fixture; EHI air sub-index re-anchored to the 9.0 µg/m³ Good boundary;
  CO rendered on the ppm AQI scale.
- Frontend estimator math corrects: vhi applies proper Rothfusz regression with
  NWS adjustments (°C→°F→°C); vat follows Bureau of Meteorology apparent
  temperature; tier-2 air cutoffs aligned to 2024 bands; null-safe AQI/EHI/
  prediction plumbing (empty windows → null, never fabricated values);
  Live mode drops simulated MQTT payloads; composite air indices get '—' when
  null (Sensors/Weather/Dashboard/AI pages).

### Added
- Regression locks: `__tests__/trust-honesty.test.js` +
  `__tests__/virtual-v3-route.test.js` (backend), honesty relabels and parity
  locks (frontend), pern-ai 422 coverage; E2E served-pipeline probe
  (`benchmark/integrity/vs_pipeline_probe.js`, 23/23 PASS) and machine-readable
  inventory (`benchmark/integrity-results/virtual-sensor-inventory.json`).

### Docs
- `DATA_PROVENANCE_AND_UNITS.md` §3/§10/§11 updated (trust engine semantics,
  EPA 2024 table, virtual-sensor pipeline honesty + edge JWT posture finding);
  `PREDICTION_METHODS.md` honesty-table extended;
  `docs/audit/KNOWN_DEFECTS_AND_RISKS.md` disposition hints added.

### Test Coverage
- Backend: 45 files / 600 tests green (up from 43 / 571).
- Frontend: 17 files / 180 tests green, typecheck 0 errors, production build
  pass (up from 166).
- pern-ai: 53 pytest passed. Integrity: D1 24/24, D3 30/30 (2024 table).

## [3.1.0] - 2026-08-03

### Added — Reliability & Global Data

#### Phase 1 — Reliability Hardening
- Rewrote the notification dispatcher with channel health tracking, delivery guarantees, and in-memory dispatch logging.
- Removed the legacy mock device-health endpoint in favor of real per-channel telemetry.
- Added HTTP adapter command push (config + OTA) for non-MQTT transports.
- Reworked the AI analysis pipeline with a hardened `llm-client` (timeouts, JSON-mode recovery, cache).
- Introduced a uniform error handler and global 404 handler.
- Added auth/session UX: single-flight token refresh in `api-client.ts`, `pern-auth-expired` CustomEvent, and an `auth-context` listener that redirects on session expiry.
- Reduced oxlint warnings from 88 to 0.

#### Phase 2 — Global Data Fabric
- Added 7 global data-fabric tables plus `global_api_keys` and indexes/unique constraints in `db.js`.
- Added real HTTP source adapters (with simulated fallbacks when API keys are absent):
  - WAQI (`services/sources/waqi-source.js`)
  - OpenAQ (`services/sources/openaq-source.js`)
  - Sensor.Community (`services/sources/sensor-community-source.js`)
  - NASA FIRMS (`services/sources/nasa-firms-source.js`)
- Added the data normalizer (`services/data-normalizer.js`) with a standard schema and DB-row mapping.
- Rewrote `services/global-ingestion.js`: source adapters, DB persistence, MQTT publishing (`pern/global/{type}/data`), and cron scheduling.
- Added the trust engine (`services/trust-engine.js`) that computes and persists `sensor_confidence_scores`.
- Added the wind engine (`services/wind-engine.js`) using the real Open-Meteo forecast API; persists `wind_trajectories` and saves `plume_events`.
- Added the public API gateway (`services/public-api.js`, SHA-256 keys, quota tiers, provenance) with `routes/public.js` (`/public/v1`) and `routes/api-keys.js` (`/api/keys`).
- Server boot now starts ingestion and compliance-framework seeding unless `ENABLE_INGESTION === 'false'`.

#### Phase 3 — Reliability & Global Data Extensions
- **3a Notification Center UI**: three-tab page (channels / preferences / history) with channel status cards, a test-send composer, preference toggles, and a dispatch-log table. Backend gains `GET /api/notifications/status`, `GET /api/notifications/log`, and preference CRUD.
- **3b Real Sentinel-5P**: `services/satellite-engine.js` and `services/sources/sentinel5p-source.js` now fetch real CAMS reanalysis data from the Open-Meteo Air Quality API (keyless, hourly `no2`, `o3`, `so2`, `co`, `ch4`, `pm2_5`), with simulated fallback when offline. Coverage metadata now reports CAMS resolution (`0.25 deg x 0.25 deg`).
- **3c Data Retention**: added `db.runRetention()` (whitelisted tables, safe DELETE window) and extended `services/data-retention.js` to run the v3.1 global retention policy hourly: raw external readings 90 days, confidence scores 30 days, wind trajectories 7 days, plume events 90 days. Compliance PDFs are retained indefinitely.
- **3d PWA**: offline-ready service worker (`public/sw.js`) with precache + runtime cache, install/activate lifecycle, manifest, theme color, and iOS web-app meta tags.
- **3e i18n EN/AR**: full English and Arabic dictionaries (302 keys each, parity enforced), RTL/LTR document direction sync, browser-locale detection, and persistent locale selection.
- **3f Research export**: CSV export endpoints (`/api/export/readings/csv`, `/api/export/alerts/csv`) plus client-side CSV and jsPDF report export in the Reports page.

### Changed
- `node-cron@^3.0.3` added to the backend for ingestion scheduling.
- Sentinel-5P simulation units now `ug/m3` (previously `ppb`); `fetched_at`/`model` recorded from source metadata.

### Fixed
- Open-Meteo hourly timestamps are naive `YYYY-MM-DDTHH:MM`; all parsing now appends `:00Z` to avoid invalid timestamps.
- Timing-sensitive ban test in `security-middleware.test.js` stabilized.

### Test Coverage
- Backend: 10 test files / 222 tests green (up from 153 → 172 → 207 → 219 → 222).
- Frontend: typecheck clean, oxlint 0 warnings/errors, 4 test files / 38 tests passing, production build succeeds.

## [3.0.0] - 2026-07
- Baseline PERN v3.0 release: IoT ingestion, device management, AI engine, automation, alerts, compliance, virtual sensors, global data fabric foundations.

## [2.x] - 2026
- Legacy PERN v2 releases (monitoring, analytics, device lifecycle, protocols).

---

PERN — Pollution & Environmental Risk Navigator. Authored by **Yassen Taha Hussainy Elnasher**. All rights reserved (`UNLICENSED`).
