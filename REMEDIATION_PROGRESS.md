# PERN Remediation — Engineering Progress

Tracks the master remediation project (source: `AUDIT_REPORT.md` findings F-01–F-23).
Rule: no phase is marked complete without executed verification. No commits unless explicitly requested.

## Phase 0 — Baseline, safety, execution plan (COMPLETE, no behavior changed)

### 0.1 Repository baseline
- Branch `master`, HEAD `99c4f7f` ("feat(auth): replace Logto with self-hosted JWT").
- Working tree dirty (pre-existing user work, PRESERVED): ~40 modified files incl.
  `pern-backend/{auth,db,server.js,websocket/actuator-ws.js,routes/*.js (14 files),middleware/*}`,
  `pern-frontend/{App.tsx,components/*,package.json}`, both `package-lock.json`
  (pino-pretty + storybook + OTel deps), CI + docker-compose. Deleted:
  `pern-backend/middleware/validator.js` (no requirers remain — safe).
- Untracked work preserved: `AUDIT_REPORT.md`, `pern-frontend/public/team/*`,
  `pern-landing` LazyMount/weak-GPU/Team work, `.backend.log`, `.frontend.log`, etc.
- No destructive git operations performed. No commits made.
- Required artifacts absent (will be created in their phases):
  `REMEDIATION_REPORT.md`, `REGRESSION_TEST_MATRIX.md`,
  `DATA_PROVENANCE_AND_UNITS.md`, `PREDICTION_METHODS.md` — no equivalents exist.
- No secret values inspected or reproduced. No `.env` files tracked by git
  (only `.env.example` files). Local `pern-backend/.env` exists on disk (needed for runs).

### Runtime map (observed, nothing started/stopped/killed)
- :3000 `mechanics point score` Next.js (PIDs 17040/20432) — FOREIGN, do not touch.
- :3001 `trusted researcher` Next.js (PIDs 8120/2472) — FOREIGN, do not touch.
- PERN backend NOT running (no `server.js` process). Its `.env` PORT=3000 is
  unbindable while the foreign app holds it → local verification uses alternate ports.
- :5174 pern-frontend Vite (PID 2176), :5173 pern-landing Vite (PID 4852) — OURS.
- :1883 mosquitto (native, PID 4956) — real broker, running; usable, do not stop.
- :8000 unidentified occupant (PID 20284, `python -m uvicorn app.main:app`);
  `/health` → 404, so NOT pern-ai. Left alone; pern-ai verification needs its own port.
- Postgres :5432 NOT listening (down). :8080/:8081/:9090 free.

### 0.3 Test baseline (executed 2026-10-12, all green)
| Suite | Command | Result |
|---|---|---|
| Frontend tsc | `pern-frontend: npx tsc --noEmit` | 0 errors |
| Backend vitest | `pern-backend: npm test -- --run` | 22 files / 292 passed (prior flaky `data-fabric` timeout passed this run) |
| Frontend vitest | `pern-frontend: npm test -- --run` | 10 files / 125 passed |
| pern-ai pytest | `pern-ai: python -m pytest -q` | 70 passed (131s) |

### 0.2 P0/P1 spot revalidation (current code)
- F-01 CONFIRMED: `auth.js:34,68` dev-user/admin fallback; `actuator-ws.js:27,52`
  dev-ws-user fallback; `.env.example:40` ships `ENFORCE_AUTH=false`.
- F-03 VECTOR CONFIRMED: `models/user.js:16,17,28,37` are `SELECT * FROM users`
  (hashes/secrets reachable by any caller of these helpers). Route shaping checked in A3.
- F-05 CONFIRMED: `routes/seed.js:42-47` writes `Math.random()` readings.
- F-11 CONFIRMED: `Dashboard.tsx:378` `backendHealth.db.startsWith('ok')`
  unguarded against undefined (guard at :362 covers only null object).
- F-09 WIRED: `routes/ai-tools.js:74` forecast proxy exists; frontend caller
  verification deferred to Phase C.
- F-06: no `.env` tracked (git clean on secrets); strength/rotation deferred to A4.
- F-15 CONFIRMED: backend down, ports displaced, Postgres down (see runtime map).

### 0.4 Dependency map
A1 (identity model) → A2 (authZ/matrix, tenant membership) → A3 (DTOs) + B3 (ingest auth) →
A5 (provenance: needs ingest + storage + API shape) → B1 (units must precede provenance
semantics) + B4/B5 (trust/scores depend on units+provenance) → C2 (prediction wiring needs
validated inputs + reachable pern-ai + contracts) + C6 (dashboard/export honesty) →
D1 (tests need stable auth/tenant/provenance behavior) → E1/E2 (contracts/migrations on
verified behavior) → F1 (isolated runtime on alternate ports + own Postgres/DB) →
F2–F5/G (infra/polish) → H (re-audit).

### Sequenced plan (finding-linked)
- Phase A: A1 F-01 · A2 F-02/F-04 · A3 F-03 · A4 F-06/F-20 · A5 F-05/F-08 · A6 fallbacks.
- Phase B: B1 F-07 · B2 hardware truth · B3 F-17 · B4 F-08/F-17 · B5 F-10 · B6 adapters · B7 remediation.
- Phase C: C1–C2 F-09 · C3–C5 F-10 · C6 F-11/F-12/F-16.
- Phase D: D1 F-13/F-19 · D2 flows · D3–D4 F-18 · D5 encoding.
- Phase E: E1 F-16 · E2 F-17/F-22 · E3 seams · E4 jobs/sockets · E5 maintainability.
- Phase F: F1 F-15 (isolated ports/DB) · F2–F3 F-14/F-20 · F4 CI · F5 monitoring.
- Phase G: G1–G5 (post-correctness polish, measured perf).
- Phase H: re-audit all F-IDs, full test execution, journeys, reports.

### Phase 0 exit criteria — all met
Existing work identified + protected; layout documented; critical findings re-checked;
verification environment assessed (alternate ports + own DB required for live checks);
sequenced plan above. No application behavior altered.

---

## Phase A — COMPLETE (A1–A6 done)

### A1 auth + demo-mode safety — COMPLETE (F-01)
Decision A implemented: `DEMO_MODE=false` default; explicit opt-in via local
backend `.env`; loopback-verified; production fail-closed.
- Backend `auth.js`: added `isDemoMode()`, `assertDemoConfigValid()`,
  `isLoopbackIp()`, `getRemoteAddress()` (socket only, never `req.ip` under
  trust-proxy), `grantDemoIdentity()` (`{sub:'demo-user',role:'supervisor',demo:true}`).
  Both silent dev-admin fallbacks in `authenticateToken` replaced: demo-eligible
  → demo identity; otherwise 401. Exports extended (no existing export removed).
- `websocket/actuator-ws.js`: both `dev-ws-user` fallbacks replaced with
  `grantDemoIdentity(req)` (upgrade-request socket); null still closes (4001).
- `server.js`: startup guard calls `assertDemoConfigValid()` after
  `validateEnv()` → fatal exit on DEMO_MODE=true + production.
- `routes/auth.js`: new public `GET /api/auth/demo-status` (`{demoMode}` only);
  `GET /me` answers demo identity `{..., demo:true}` for demo-eligible requests.
- `.env.example`: DEMO_MODE documented (default false + never-in-production warning).
- Frontend `lib/auth.ts`: `AuthUser.demo?`; new `getDemoStatus()`.
- `lib/auth-context.tsx`: removed auto-demo + local-trust branch; every session
  verified via `getMe`; failure → keys cleared + `setUser(null)` (guard → /login).
- `pages/Login.tsx`: demo button gated on `getDemoStatus()` (error toast when off);
  uses `refresh()` + `navigate('/')` (reload hack removed).
- `App.tsx`: persistent `DEMO MODE — SIMULATED DATA` strip (`role=status`)
  whenever `user.demo` (server-asserted). i18n EN+AR keys added.
- Tests: new `pern-backend/__tests__/auth-demo.test.js` (32 tests: guard throws,
  loopback units, grant logic incl. header-spoof rejection, HTTP 401/grant paths,
  client-spoof immunity, demo-status); updated stale dev-user test in
  `security-middleware.test.js` + real-provider demo tests in
  `auth-integration.test.tsx` (no-auto-demo, verified-demo, marker-rejection).
- Verification: backend 23 files / 324 passed; frontend 10 files / 127 passed;
  tsc 0 errors. No servers touched; no secrets read or printed.
- Operator note: local dev now needs `DEMO_MODE=true` in `pern-backend/.env`
  (file untouched by this change) or API calls 401. Non-loopback dev hosts must
  use real auth. No restart performed here; backend picks this up on next start.
- Remaining limitation: WS demo path unit-covered via shared helper, not a live
  socket test (no server started for verification); covered by A2 matrix tests.
- Operator note: local dev now needs `DEMO_MODE=true` in `pern-backend/.env`
  (file untouched by this change) or API calls 401. Non-loopback dev hosts must
  use real auth. No restart performed here; backend picks this up on next start.

### A2 authorization matrix — COMPLETE (F-02, F-04)
Role semantics (server-enforced, documented in `middleware/rbac.js` header,
mirrors frontend `lib/roles.ts`): admin full · supervisor oversight (alerts,
reports, automation, keys) · researcher data-science (+EHI writes) · operator
fleet ops (devices, firmware, actuators, automation) · viewer read-only.
Reads open to any authenticated identity; every state-changing route names roles.
- `routes/devices.js`: 10 mutating routes gated `fleetWrite`
  (admin/supervisor/operator); DELETE gained its missing limiter.
- `routes/actuators.js` command, `routes/alerts.js` rules POST, `routes/ehi.js`
  POST (researcher+), `routes/persistence.js` rules (supervisor+, org now from
  `req.orgId` not body), `routes/global-v3.js` virtual-sensor POST/DELETE
  (supervisor+), `POST /ingest` += `authenticateDevice` (no-op unless enforced),
  `routes/automation-control.js` reload (supervisor+), `routes/firmware.js`
  update-check limiter (machine path kept open), `routes/support.js` ticket
  limiter + tickets list admin-gated (PII), `routes/alert-rules.js` PUT/DELETE
  org-scoped, `routes/alerts.js` rules DELETE org-scoped, `routes/data-retention.js`
  org from `req.orgId`, `routes/users.js` list admin + org from `req.orgId`,
  `GET /:id` self-or-admin, `routes/notifications.js` prefs self-or-admin
  (POST forces caller id for non-admins), `routes/organizations.js` members list
  membership-gated + branding PUT admin, `routes/chatbot.js` conversations
  owner-scoped (create stamps caller/org; read/update/delete verify owner;
  memory store carries owner for offline mode), `routes/auth.js` sessions DELETE
  verifies session ownership, JWT access tokens now carry `organization_id`
  (register/login/refresh/2FA), tenant resolves JWT claim first.
- `middleware/rbac.js`: `requireOwnership` fixed to compare `id ?? sub`
  (JWT uses `sub`; old code denied all non-admin self-access); new
  `requireOrgMembership()` (team_members OR users.organization_id; admin bypass).
- Models: `isOrganizationMember`, `ai.getConversation`, `user.getSessionById`.
- Edge agent sends `X-Api-Key` from `DEVICE_API_KEY` when set (README-worthy;
  doc update deferred to REMEDIATION_REPORT).
- Incidental real bug found by new tests: rate-limiter buckets keyed by
  (ip, window) only — traffic on one endpoint exhausted every other endpoint's
  quota. Fixed by keying (ip, window, limit) + regression test.
- Machine paths deliberately open (documented): ingest (device-key when
  enforced), firmware update-check (limited), support ticket (limited),
  public/register (limited), chatbot/AI compute (authenticated, limited),
  reports/export reads, EHI/sensor reads.
- Tests: new `__tests__/authz-matrix.test.js` (44 tests: per-route role gates,
  ownership, cross-org 404s, tenant claim-wins, JWT org claim, limiter
  isolation, machine-path openness). Updated `users.test.js` (admin list,
  self/other/admin reads).
- Verification: backend **24 files / 369 passed** (was 23/324); tsc unaffected
  (backend JS). No servers touched; no secrets read/printed.
- Remaining limitation: cross-org tests mock membership/rows (no live DB);
  full two-org live verification needs Phase F isolated runtime (recorded).

### A3 safe user DTOs - COMPLETE (F-03)
- `models/user.js`: new `toSafeUser()` / `toSafeUserList()` allowlist
  serializer (id, email, name, role, organization_id, email_verified,
  two_factor_enabled, created_at). Secrets (password_hash, two_factor_secret,
  reset_token(_expires), verification_token) never leave the server.
- `routes/users.js` GET `/` and `GET /:id` mapped through the DTO. Verified no
  other route returns raw user rows: auth responses use explicit field lists;
  members/audit/sessions/prefs carry ids only; exports/webhooks carry no user
  secrets; no secret material in route-level logging.
- Tests: `users.test.js` asserts required fields present AND all five secret
  fields absent (list + self), plus serializer unit tests (flag preserved,
  null/non-object inputs). Verification: users suite 9/9.

### A4 secret hygiene + config - COMPLETE (F-06, F-20 part)
- Fail-closed secret resolution already present and re-verified: JWT
  (`auth.js`), CSRF (`csrf.js`), DATABASE_URL (`connection.js`) all exit in
  production when missing; dev gets ephemeral random secrets (no hardcoded
  fallbacks). Local pg default (`pern:pern_secret`) retained deliberately: it
  matches docker-compose for local dev and production exits before use.
- `utils/env-validator.js`: added known-default-secret denylist (exact match,
  case-insensitive) + DEMO_MODE-in-production fatal + DEMO_MODE/ENFORCE_AUTH/
  ALLOWED_ORIGINS optional-var warnings. New `__tests__/env-validator.test.js`
  (5 tests: missing-required exit, short-secret exit, denylist exact-hit exit
  vs long-value pass, demo-in-prod exit, sane-config pass) - exits intercepted,
  runner never killed.
- `.env.example` verified placeholders-only (no credentials); DEMO_MODE block
  added in A1. New `.dockerignore` (root, pern-backend, pern-frontend) so local
  `.env` can never bake into images (`COPY pern-backend/ .` /
  `COPY pern-frontend/ .` were the vectors); documents VITE build-time trap.
- Verification: env-validator 5/5; full backend 25 files / 376 passed.
  No secrets read, printed, rotated, or committed. Rotation of any previously
  exposed material remains a documented human action (REMEDIATION_REPORT).

### A5 provenance contract + anti-fabrication — COMPLETE (F-05, F-08)
Contract (`pern-backend/lib/provenance.js`, new): measured |
external_observation | simulated | derived | forecast | unknown, with
normalize/normalizeSource/resolve rules (explicit valid > simulator device IDs
[ESP32-Cairo-001, NodeMCU-Delta-02] > MQTT-device defaults measured, everything
else unknown). Legacy NULL rows read back as unknown; never rewritten.
- Schema (`models/connection.js`, idempotent ALTERs): provenance+source columns
  on sensor_readings, device_readings, ehi_history (default derived),
  external_readings (default external_observation); new isolated
  `demo_readings` table (always simulated).
- Persistence: saveSensorReading/saveDeviceReading (opt meta arg) /
  saveEHIHistory (provenance arg, default derived) / saveExternalReading /
  getRecentReadings/getDeviceReadings/getEHIHistory(+Batch) all carry the
  fields; memory fallbacks too.
- Ingest stamping: centralized in `ingestReading` (server.js) for every
  transport; MQTT handler resolves explicitly; REST schemas
  (sensors/readings/persistence/global-v3) accept optional provenance/source;
  device-simulator payloads self-declare simulated/device-simulator.
- Anti-fabrication: all 7 adapters flag synthetic output (`simulated: true`);
  `fetchFromSource` refuses flagged/empty data (no persist, no republish, no
  trust scoring) and records per-source ok/unavailable/never_fetched status
  (surfaced in `getStats().sources` + `runGlobalScan().unavailable_sources`);
  the Cairo-biased `_simulateSourceData` generator was deleted.
- Seed isolation: `POST /demo` writes its 20 readings to `demo_readings` only
  (saveSensorReading provably uncalled); new admin/supervisor
  `GET|DELETE /api/seed/demo-readings` for viewing + safe cleanup.
- Exports: readings CSV carries provenance + source columns (injection
  escaping preserved).
- UI: new `ProvenanceBadge` (tone-coded, EN+AR); per-reading badges on
  DeviceDetail + DataSources recent-readings; DataSources source registry shows
  live ok/unavailable/never_fetched status; fabricated `genMockReadings` trend
  replaced with real hourly bucketing + honest empty state.
- Tests: new `__tests__/provenance.test.js` (16: contract units, persist
  columns, seed isolation, adapter refusal, API/export shape); updated the two
  legacy scan tests to the honest contract (shape + provenance assertions).
- Verification: backend **26 files / 392 passed**; frontend **10 files / 127
  passed**; tsc 0 errors. No servers touched; no secrets read/printed.
- Remaining limitations: NWP daily-series fallbacks (open-meteo/power
  feature-etl path) still synthesize on failure — flagged, out of the persisted
  observation path (follow-up in Phase B/C); legacy rows stay 'unknown' by
  design (remediation plan documented, no auto-rewrite); full live
  device→DB→UI provenance proof needs Phase F runtime.

### A6 honest fallback behavior — COMPLETE (F-05, F-08 remainder)
Every remaining fallback surface is now classified, labeled, or removed:
- Failure taxonomy: `global-ingestion._classifyFailure()` assigns
  missing_config | timeout | auth_failure | rate_limited | service_unavailable
  | internal (rate-limit checked before auth; 4xx→auth only for 401/403).
  `last_error_kind` recorded per source; `getStats().sources[id].kind` and
  `runGlobalScan().unavailable_sources` now `{id, kind}` objects (was bare ids).
- Adapter self-labeling completed: open-meteo `_simulate` now sets
  `simulated: true` and `_normalize` propagates it (was the only unflagged
  adapter; waqi/openaq/cams/nasa-firms/sentinel5p already flagged in A5).
- Feature ETL: `buildFeatureVector` prefixes `'simulated'` into the
  `provenance` TEXT[] when the sample is synthetic; `runFeatureETL` counts and
  returns `simulated` alongside `written`/`failures` in its stats.
- Public API: `withProvenance` marks `status: 'unavailable'` and forces
  `confidence_score: null` when there is no reading — a numeric confidence
  (previous 0.5 default) on empty data is dishonest.
- Chatbot: AI-outage fallback replies (JSON + SSE paths) now carry an explicit
  "AI service is temporarily offline" note via `withOfflineNote()`; the note
  is appended exactly once (topic branches never embed their own).
- Trust engine: AI-confidence outage is logged (`aiOverride` honored,
  heuristic path still labeled `method: 'heuristic'`). Deeper trust-score
  correctness (freshness/calibration hardcodes) remains B4 by plan.
- Public API key registry: in-memory fallback was already labeled
  `persisted: true|false` at the service; verified the route surfaces it to
  callers (no silent pretend-persistence).
- Tests: new `__tests__/honest-fallbacks.test.js` (16: classifier taxonomy
  incl. precedence, adapter simulated flags via real modules, public-API
  null-confidence, feature-vector simulated marking, chatbot outage labeling
  with mocked AI router).
- Verification: backend **27 files / 408 passed** (was 26/392); frontend
  unaffected (127 passed, tsc 0 from A5 checkpoint). No servers started; no
  secrets read/printed.
- Remaining limitation: live provider-outage behavior (real HTTP failures)
  cannot be exercised without provider keys/network scenarios — covered at the
  unit level; flagged for Phase F runtime checks.

## Phase B — COMPLETE (B1–B7)

### B1 canonical measurement/unit system — COMPLETE (F-07)
Contract (`pern-backend/lib/units.js`, new): CANONICAL_UNITS registry
(PM µg/m³; gases co/no/o2/so2/o3/ch4/hcho/voc ppb; nh3 ppm exception; co2/tds
ppm; temperature °C; humidity %; wind_speed/wind m/s; pressure hPa;
precipitation mm; dO mg/L; tb NTU; light lux; ph/mq unitless; aqi/iaqi index)
+ ASSUMED_SOURCE_UNITS for legacy bare numbers + PARAM_ALIASES (unit lookup
only, keys never renamed) + molar masses for ppb↔µg/m³ at 25 °C (24.45 L/mol)
+ normalizeUnit (µg/m³ spellings, ppm/ppb, m/s/kmh, °C…; unrecognized
spellings preserved verbatim) + convertValue + `toCanonical(param, value,
declaredUnit)` returning `{value, unit, unit_source: declared|assumed|
unknown, source_unit}` — values are never silently relabeled; unvalidated
pairs (e.g. IAQI→µg/m³) keep their unit.
- Normalizer (`services/data-normalizer.js`): accepts bare numbers OR
  `{value, unit, quality}` provider metas; resolves + converts to canonical;
  added skips for simulated/name/provenance/raw_response; UNITS export kept
  (now the documented assumption table).
- Adapter unit declarations:
  - WAQI: pollutant `iaqi` values declared `unit:'iaqi'` (indices, NOT
    concentrations — the old code stored them as if µg/m³); met values
    declared C/%/hPa/m/s.
  - OpenAQ: replaced by-array-index mapping (results[0]=pm25!) with
    name-based selection carrying the API's per-measurement units; empty
    matches now throw (classified unavailable) instead of guessing.
  - CAMS: values declared µg/m³ (normalizer converts gases to ppb).
  - Sentinel-5P: Open-Meteo air-quality values declared µg/m³; AOD index
    stays unitless.
- Feature ETL: `buildFeatureVector` unwraps `{value}` metas (no objects in
  features JSONB) + documents provider-scale convention; existing simulated
  marking kept.
- Wind truth: Open-Meteo queried with `wind_speed_unit=ms`; canonical m/s in
  trajectories/API; simulated fallback range m/s-honest (1–10); plume
  advection rewritten (meteorological FROM→travel TO bearing, correct
  1°≈111 km/lat cosine) — previously ~10× too slow AND backwards.
- Thresholds: backend `analysis-engine` + frontend `ai-analysis` CO
  thresholds now canonical 9000/25000 ppb (were 9/25 ppm, contradicting the
  compliance engine's ppb frameworks; 9000 ppb = 9 ppm EPA 8h).
- Frontend mirror (`pern-frontend/src/lib/units.ts`, new):
  ppbToMicrograms/microgramsToPpb/msToKmh/kmhToMs + contract doc.
  - `whoCompliance` now converts canonical ppb gases to guideline µg/m³
    (and CO to mg/m³) before comparing — previously compared ppb numbers
    against µg/m³ guideline values; CO added.
  - `constants.ts` + `device-profiles.ts`: mq unit '' (unitless MQ135
    relative index — was 'ppm'/'V', both false).
  - PlumeMap displays m/s→km/h conversion; Weather chart unused speedKmh
    computation removed (chart was already m/s-labeled; backend now feeds
    true m/s).
- Tests: new `__tests__/units.test.js` (19) + `src/__tests__/units.test.ts`
  (9: mirror + whoCompliance unit handling). Updated the 3 tests that pinned
  old unlabeled adapter shapes (cams ×2, sentinel5p real-path) — assertions
  strengthened to check value AND declared unit, not weakened.
- Verification: backend **28 files / 427 passed** (was 27/408); frontend
  **11 files / 136 passed** (was 10/127); tsc 0 errors.
- Remaining limitation (deferred with owner phase): device payload unit
  declaration (optional `units` on ingest schema) → B3; firmware formula
  honesty (ADC-as-µg/m³, MQ135 curve, pH/TDS divergence, six mq meanings)
  → B2; compliance_frameworks DB lacks a unit column → B7/E2; live
  provider-value verification needs keys → Phase F.

### B2 hardware truth — COMPLETE (F-06/F-09/F-10 firmware portion)
- **Timestamp gate** (new `lib/timestamps.js`): single ingest choke point
  (`server.js ingestReading`, all transports) accepts only
  [2020-01-01, now+5min] epoch ms (or parseable date strings); firmware
  uptime `millis()` and any implausible value is replaced with server receive
  time and flagged. Absent timestamps are server-stamped (not "corrected").
  Persisted per-reading as `sensor_readings.timestamp_corrected` (idempotent
  ALTER) + memory fallback, so audits/trends can exclude stamped rows.
  Was silently storing e.g. 123456 → 1970-01-01.
- **Firmware honesty** (4 sketches; NOT compiled — no toolchain available,
  UNVERIFIED-HARDWARE):
  - `ESP32_AirWaterQuality.ino`: NTP epoch timestamps (omitted until synced);
    real Wi-Fi credentials REPLACED with placeholders (rotation of the
    committed SSID/password = human action); `meta.units` +
    `meta.calibrated:false` block; honest comments (MQ135 ppm = estimates,
    dust = raw ADC + V, not µg/m³); buffer 512→768.
  - `ESP32_WiFi.ino`: `pm25 = raw/4095*500` (MQ-135 ADC mislabeled as
    µg/m³-like PM2.5) → `mq` index 0-100 with honest comment; TDS curve
    aligned to DFRobot reference (×0.5 EC→TDS) + comment that temperature
    compensation is absent; `meta.units` block in MQTT publish AND HTTP
    fallback; PIN_PM25 → PIN_MQ.
  - `ArduinoUno_USB.ino` / `ArduinoUno_Ethernet.ino` / `ArduinoUno_ESP8266.ino`:
    removed `timestamp = millis()` (server stamps receive time);
    MQ-135→`pm25` mislabel → `mq135` index; `meta.units` +
    `calibrated:false`; CO2 analog maps labeled ESTIMATED; Uno USB humidity
    map range fixed 20-90 → 0-100.
- **In-app templates**: `DeviceSetupGuide.tsx` (ESP32 + Uno), `device-profiles.ts`
  (Uno USB/Ethernet/ESP8266 + ESP32 templates, generic serial example),
  `esp32-sketch-generator.ts` (mq case added, TDS ×0.5, PIN_TDS 39→35 to
  match hardware, meta units + calibration block, HTTP fallback forwards
  meta, buffers enlarged), `References.tsx`/`Resources.tsx` quick-start code
  (millis() → epochMillis with warning comment). DeviceConnection wizard
  default `pm25` → `mq`; mq chip added (pm25 kept for real PM sensors).
- **Verification**: backend 29 files / 439 passed (was 28/427; new 12-test
  `__tests__/timestamp-sanitize.test.js` incl. persistence path); frontend
  11 files / 136 passed; tsc 0.
- **Deferred**: `mq` threshold semantics — `{warn:0.5, crit:0.8}` exists in
  `analysis-engine.js` + `ai-analysis.ts` while real-world mq scales differ
  by firmware (0-1 ratio, 0-100 index, 0-500 index) → resolve in B5 with
  references; firmware sketches uncompilable here (no arduino-cli/PlatformIO)
  → verify on hardware in Phase F; `meta.units` consumption by device ingest
  (currently external sources only) → B3.

### B3 ingestion validation / idempotency — COMPLETE
- **New `lib/sensor-validation.js`** (`sanitizeSensors`), applied at the single
  ingest choke point (`server.js ingestReading`) so HTTP, MQTT, WebSocket and
  edge paths are all covered:
  - Rejects instead of coercing: `null` (firmware sensor-error marker) is no
    longer turned into `0` by `z.coerce.number()`; booleans, NaN/Infinity,
    empty strings, non-object payloads rejected.
  - Numeric strings converted (`"12.5"` → 12.5) for JSON bridges; key hygiene
    (≤32 keys, ≤40 chars, `[A-Za-z][A-Za-z0-9_]*`).
  - Physical-plausibility bounds only where unambiguous: non-negative params
    (pm*, co2, tds, dO, hum, mq/mq135, light, wind, …), ph [0,14],
    hum/sm [0,100], tmp/wT [-90,60], pressure [300,1100], co2 ≤ 1e5,
    pm ≤ 1e4; unknown keys with finite values pass (no invented limits).
  - Returns `{accepted, rejected}` per key; `ingestReading` responds
    `{stored, accepted, rejected}` and callers surface rejections — never
    silent. All-invalid readings are NOT stored/broadcast (400 + rejected map
    on HTTP routes).
- **Routes hardened**: `routes/sensors.js` zod schema `number|string` union
  (no coercion); `routes/readings.js` `Number()` instead of `parseFloat`
  ("12abc" no longer truncated to 12) + rejected reporting in responses.
- **Idempotency** (`models/sensor.js saveSensorReading`): `INSERT … SELECT …
  WHERE NOT EXISTS` on (device_id, timestamp, sensors::jsonb) skips identical
  retries (HTTP timeout resend, MQTT redelivery); different payload at same
  timestamp still stored; jsonb equality ignores key order. Explicit
  `::text/::bigint/::jsonb/::boolean` casts required — without them
  PostgreSQL fails with 42P08 (caught during verification, would have been a
  runtime failure).
- **Verification**:
  - `__tests__/ingest-validation.test.js` (16 tests) — full decision matrix.
  - Dedupe SQL executed against the live dev Postgres inside rolled-back
    transactions (zero persistence): first=1, identical retry=0, different
    payload same ts=1, different ts=1, key-order variant=0; 6-column variant
    on a TEMP clone with post-migration columns verified end-to-end → all OK.
  - Backend suite: **30 files / 455 passed** (was 29/439).
- **Findings**: dev DB `sensor_readings` is on the legacy schema
  (id, device_id, timestamp, sensors, created_at) — provenance/source/
  timestamp_corrected columns are added by idempotent ALTERs in
  `models/connection.js` at server boot; the DB is 11 days behind the code
  and has not booted since A5/B2. Migration strategy stays B7.
  Dedupe is best-effort: timestamp-less devices that get retried after
  server stamping produce distinct rows (true exactly-once needs device-side
  message IDs — device firmware follow-up).
- **Operational note**: Docker Desktop was NOT running at session resume;
  restarted it and started `workspace-…-postgres-1` (0.0.0.0:5432) for this
  verification. Foreign container `ai-commerce-postgres` also maps :5432 and
  cannot start while ours holds the port.

### B4 trust scores — COMPLETE
- `services/trust-engine.js` no longer manufactures confidence factors:
  - **Freshness was hardcoded** (`hoursSinceLast = 0` → always 1.0). Now
    computed from the reading's own timestamp with per-source decay
    (`DECAY_HOURS`: slow 48h, medium 24h, fast 6h); non-time-bound sources
    (`virtual`, decayRate 'none') and timestamp-less readings report
    `freshness: null` — excluded from scoring, never counted as fresh.
  - **Calibration was hardcoded** at 1.0 → everything persisted as
    `'verified'`. Now: 1.0 only on an explicit `calibration_status:
    'verified'` declaration; declared uncalibrated = 0.0; default =
    `UNCALIBRATED_CREDIT` 0.5 marked `calibrationSource:
    'default_uncalibrated'` (matches B2: field firmware is uncalibrated).
  - **Spatial consistency** with no comparable neighbors was 1.0 ("perfect
    agreement" from no evidence) → now `null` (unknown, excluded).
  - Scoring renormalizes weights over measured factors only; unknown factors
    are excluded instead of inflating scores.
  - Unknown `source_type` previously returned a fabricated `overall: 0.5`
    and persisted a score row → now `overall: null` + reason logged, no DB
    write. `historicalAccuracySource` (`'ai'` vs `'default_heuristic'`)
    recorded in factors.
- New `__tests__/trust-engine-b4.test.js` (12 tests: freshness from
  timestamps, staleness ordering, virtual/missing timestamps, calibration
  declarations + persistence status, spatial null, unknown source).
- Backend suite: **31 files / 467 passed** (was 30/455).
- Note: live-DB test runs surfaced `external_readings.provenance` missing in
  the dev DB — same pending-migration story as B3 (ALTERs apply at next
  server boot; B7 owns the migration plan).

### B5 EHI / thresholds with references — COMPLETE
- `services/analysis-engine.js` + frontend mirror `lib/ai-analysis.ts`:
  - Every threshold entry now carries `basis` (`'standard'` | `'application'`)
    and a human-readable `ref` citation, surfaced in `assessSensorStatus()`
    results and (backend) threshold tables passed to report/LLM layers:
    - standard-backed: pm25 (EPA AQI 35.4/55.4), pm10 (WHO AQG 45 / IT-2
      100), co2 (ASHRAE 62.1 comfort ≈1,000), co (EPA NAAQS 8-h 9 ppm),
      no2 (NAAQS annual 53 / 1-h 100), o3 (NAAQS 70 / AQI USG 85), so2
      (1-h 75 / AQI USG 185), ph (EPA secondary 6.5–8.5), tds (EPA secondary
      500), nh3 (NIOSH REL 25 / OSHA PEL 50).
    - application-defined (explicitly labeled, no invented regulatory
      backing): tmp, hum, dO, voc, sm, light, tb, wT.
  - **mq thresholds REMOVED** (warn 0.5 / crit 0.8 were meaningless across
    the real per-firmware scales 0-1 / 0-100 / 0-500 established in B2):
    `assessSensorStatus('mq', …)`/`evaluateSensorLevel('mq', …)` now report
    "no assessment" (normal, unlabeled by thresholds); the unreachable
    "possible leak" mq descriptor was deleted. Thresholding MQ requires
    per-device calibration data first.
  - **CO crit re-anchored**: 25,000 ppb (uncited) → 35,000 ppb = EPA NAAQS
    1-hour CO standard; warn stays 9,000 = NAAQS 8-hour. Frontend mirror
    updated identically; anomaly evidence in `server.js` picks up refs.
- New `__tests__/thresholds-b5.test.js` (5 tests: mq absence, basis/ref
  completeness, standard mappings, result surfacing, NAAQS CO boundary).
- Backend suite: **32 files / 472 passed** (was 31/467); frontend
  **11/136** + tsc 0.
- EHI note: `computeHealthScore` (100 − 35/critical − 15/warning, clamped
  0-100) is deterministic application scoring; formula + threshold citations
  will be documented in the `DATA_PROVENANCE_AND_UNITS.md` deliverable.

### B6 adapter / location correctness — COMPLETE
- Silent Cairo (30.0444, 31.2357) substitutions removed across the adapter
  layer — a reading can no longer claim a location it did not fetch:
  - `openaq-source.fetchLatest()` (no location param): simulated fallback
    was Cairo-urban-biased regardless of `country` → now neutral simulation
    (`_simulate(NaN, NaN)`, urban factor 0.5, pm25 = 35 instead of 51).
  - `waqi-source.fetchByCity(city)`: without a key or on failure it
    redirected to Cairo coordinates → now neutral simulation with no
    coordinates (city coords are unknown offline).
  - `cams-source.fetchLatest()` (hardcoded Cairo, zero callers) → removed;
    CAMS data requires explicit `fetchByLocation(lat, lng)`.
  - `global-ingestion.startScheduler()`: coordinates now resolve
    explicit args → `PERN_INGEST_LAT`/`PERN_INGEST_LNG` → documented
    default (Cairo, this platform's deployment region). The active
    coordinates and their origin are ALWAYS logged — no silent default.
  - `ai-confidence-client`: previously sent invented `latitude: 30.0 /
    longitude: 31.0` to the location-conditioned pern-ai model when a
    reading had no coordinates → now throws ("reading has no coordinates —
    AI confidence skipped") so callers honestly fall back to the heuristic
    trust engine. Updated two client tests to supply coordinates (their
    intent was testing service failure/unavailable, not coordless reads).
- New `__tests__/location-truth.test.js` (5 tests); `cams-source.test.js`
  contract updated (fetchLatest absent).
- Backend suite: **33 files / 477 passed** (was 32/472).

### B7 non-destructive historical data plan — COMPLETE
- **Destructive drift-repair removed**: `initDatabase()` previously executed
  `DROP TABLE IF EXISTS <t> CASCADE` whenever a table's shape drifted
  (missing required column / wrong PK / wrong id type) — destroying all
  historical rows. Drifted tables are now archived via
  `ALTER TABLE IF EXISTS <t> RENAME TO <t>_legacy_<epoch_ms>` (data
  preserved for manual recovery/reclassification) and rebuilt with the
  current schema. Same behavior for the six drift checks (compliance_
  frameworks, virtual_sensors, external_readings, wind_trajectories,
  sensor_confidence_scores, global_data_sources).
- **Legacy provenance classification fixed**: `external_readings` provenance
  ALTER default was `'external_observation'` — but legacy rows predate the
  A5/A6 honesty work, when old code persisted adapter simulations silently.
  Default is now `'unknown'` (matches sensor_readings/device_readings);
  new rows always write provenance explicitly (`global-ingestion` only
  persists non-simulated adapter output). Legacy rows are never rewritten
  to a claimed origin.
- **Verified against the live legacy dev DB** (rolled-back transaction
  replay of the exact boot-time ALTER sequence): pass 1 migrates the legacy
  schema (20 sensor_readings + 105 external_readings + 16 device_readings
  rows), pass 2 proves idempotency, legacy rows backfill uniformly to
  `'unknown'`, `timestamp_corrected` defaults FALSE, row counts and a
  sample legacy payload unchanged, `demo_readings` create idempotent, and
  ROLLBACK restores the original shape — zero data touched. Result:
  `B7_MIGRATION_OK` (temp script deleted afterwards; technique = same
  rolled-back-transaction method as B3).
- New `__tests__/migration-b7.test.js` (4 contract tests): connection.js
  contains no DROP TABLE / TRUNCATE / DELETE FROM; drift repair uses
  RENAME-archival; legacy provenance defaults to 'unknown' (and asserts
  the old 'external_observation' default is gone); all provenance ALTERs
  additive (IF NOT EXISTS).
- **Migration procedure = boot**: no manual step; the dev DB is currently
  11 days behind (missing provenance/source/timestamp_corrected) and the
  next server boot applies everything inside the verified sequence.
- Operational note: the backend test suite now reaches the live dev
  Postgres (Docker running) — one intermittent 5s test-timeout flake
  observed in `data-fabric` "seed frameworks" under parallel worker load.
  Diagnosed: `seedFrameworks` performs dozens of sequential pool upserts
  against a saturated pool; under parallel workers this exceeds vitest's 5s
  default. Fixed by an explicit `{ timeout: 20000 }` on that test (assertion
  unchanged). Revisit in Phase F when tests get an isolated DB.

## Phase C — COMPLETE (C1–C6; F-09, F-10, F-11, F-12, F-16)

### C1–C2 Predictions wiring / heuristic relabel — COMPLETE (F-09)
- **C1 wire the calibrated engine**: `Predictions.tsx` now loads the selected
  device's registered location (`GET /devices/:id/metadata` →
  `location_lat/lng`) and latest temperature observation
  (`GET /devices/:id/readings` → `sensors.tmp`/`temperature`, canonical °C
  per B1), then calls `apiClient.pernForecast` (existing but previously
  uncalled client method) for horizons 1/7/30 with `target_date` per horizon.
  A dedicated "Calibrated Temperature Forecast" card renders ONLY when the
  engine actually served values (center finite, method ≠ 'unavailable'):
  center °C, ± half-interval, conditional-conformal coverage %, method
  string and model version. No fabricated fallback — absent location,
  unreachable pern-ai, or missing artifact ⇒ the card simply does not render.
- **Backend route honesty**: `POST /ai-tools/forecast` now 503s
  (`{available:false, detail}`) both when the client fails AND when pern-ai
  answers `method:'unavailable'`/`center:null` (no artifact) — previously
  that was a 200 carrying nulls, indistinguishable from a real forecast.
- **C2 relabel the heuristic**: the four EHI horizon cards are no longer
  badged "Forecast" (emerald) but "Experimental outlook" (amber), with a
  disclosure line above the grid: local Holt linear-trend heuristic,
  project-specific, confidence/R² describe the heuristic's own backtest fit,
  not calibrated uncertainty. Method footer now reads "Holt heuristic (EHI)".
- Tests: 3 new supertest route tests in `ai-forecast.test.js` (503 offline,
  503 no-artifact, 200 served with intervals) — 7 total in that file.
- Verification: backend **34 files / 484 passed**; frontend **11 files /
  136 passed** + `tsc --noEmit` exit 0.
- Note: page rendering of the calibrated card could not be visually verified
  without a running stack + device with registered location (Phase F).

### C3–C5 Health-label math: citations + honest labels — COMPLETE (F-10)
- **C3 `scientific-ehi.ts`**: every sub-index now carries
  `basis: 'standard' | 'application'` + an explicit `source` string; the
  composite documents `weightsBasis` (30/25/20/15/10 are engineering
  choices — no standard defines them), `confidenceBasis` ('coverage-based —
  not a statistical confidence'), the 18–96 clamp rationale, and a
  `coverage` object (`weightCovered`, `includedSensors`, `missingSensors`)
  for transparency. Misleading citations corrected: "ASHRAE 55 Thermal
  Comfort" → project-specific curve anchored to the ASHRAE 55 range;
  "WHO Indoor Air Guidelines" → project-specific CO₂ curve anchored to
  ASHRAE 62.1; "Weighted WQI (WHO/EPA aligned)" → project-specific with
  parameter anchors (EPA pH/TDS, DO ≥ 6 mg/L). **Fake AQI removed**: the
  old `aqi = 500 − subIndex·5` (not an AQI) replaced by a real EPA AQI
  computation for PM2.5 (piecewise-linear 40 CFR Part 58 App G breakpoints,
  exported `pm25ToAqi`, clamped at 500).
- **C4 failure probabilities**: deterministic fallbacks no longer fabricate
  probabilities. Backend `predictMaintenanceImpl` fallback dropped
  `probability: 0.4 + cv/100` entries (now `predictedFailures: []` +
  `fallbackBasis` note; volatile sensors already surface as recalibration
  tasks); frontend `AI.tsx computeLocalMaintenance` dropped the hardcoded
  `probability: 0.7` entries (out-of-range sensors remain in `issues` +
  schedule).
- **C5 trend bounds**: `analyzeTrendImpl` fallback forecast now declares
  `basis: 'application'`, `method` ('linear slope ± max(σ, |Δ|, 5%·mean)
  heuristic — not a calibrated interval') and `confidenceBasis`
  ('0.4 + 0.5·R² heuristic; not statistical').
- Tests: backend `ai-upgrade.test.js` +1 (fallback never fabricates failure
  probabilities → 32 in file); frontend `data-integrity.test.ts` +3 (basis
  labels on every sub-index, coverage transparency, EPA AQI breakpoint
  correctness 0/50/100/150/300/500).
- Verification: backend targeted suites green; frontend **11 files / 136
  passed** + `tsc --noEmit` exit 0 (full suites re-run below with C6).

### C6 Dashboard schema guard + rules/export honesty + canonical errors - COMPLETE (F-11/F-12/F-16)
- **F-11 Dashboard health shape guard**: `Dashboard.tsx` now validates the
  `/health` payload through a module-level `parseHealthShape` (requires a
  non-empty `db` string; string `status` defaults 'unknown'; non-finite
  `uptime` → 0; non-boolean `mqtt` → false). Malformed payload or fetch
  failure renders an amber "System health unavailable — the backend did not
  return a valid health response. Other panels are unaffected." card instead
  of crashing (old code called `h.db.startsWith` unguarded). New smoke test:
  `pages.test.tsx` "Dashboard degrades gracefully when the health payload is
  malformed (F-11)".
- **F-12 rules spinner**: verified already resolved by the page refactor —
  `AlertRuleBuilder.tsx` clears `loading` in `finally`; `Alerts.tsx` rules
  load catch resets to `[]` with feedback; `LoadingSpinner` is dead code.
  No change needed; recorded here for traceability.
- **F-12 export honesty**: `routes/export.js` no longer serves a 200
  headers-only CSV when there is nothing to export — both endpoints return
  `404 EXPORT_EMPTY` via the canonical envelope. `api-client.downloadCSV`
  surfaces the server's `error.message`; Reports/Analytics/Alerts export
  handlers now toast real failures (and Reports PDF errors) instead of
  `console.warn`-only silent no-ops; the Reports "Downloaded!" state only
  fires after a real download.
- **F-16 canonical error envelope + 503 discipline**: `routes/chatbot.js` —
  AI outage is now `503 {success:false, error:{code:'AI_UNAVAILABLE'}, fallback:{response,model:'fallback',…}}` (deterministic fallback kept, but
  inside the error envelope; no more silent 200); conversation-store outage
  is a 500 envelope (no more `res.json([])` masking); all validation/404/403
  sites use `sendError`; SSE outer catch → 503 before headers, `type:'error'`
  event after. `routes/openaq.js` — upstream failure → `503 UPSTREAM_UNAVAILABLE`,
  upstream payload without `current` → `503 UPSTREAM_NO_DATA` (no more 200
  full of nulls); switched to native fetch (Node 26) for hermetic stubbing.
  Swept all remaining ad-hoc `{ error }` / `res.json([])` sites in
  `organizations.js` (14), `firmware.js` (3), `api-keys.js` (2),
  `notifications.js`, `auth.js` (sessions), `readings.js` (3), `sensors.js`,
  `reports.js`, `support.js` — every route failure now uses the canonical
  `{success:false, error:{code,message,details?}, path, timestamp}` envelope.
  Final grep for ad-hoc shapes: 0 remaining.
- Tests: backend `export-honesty.test.js` (4) + `error-envelope.test.js` (7);
  `honest-fallbacks.test.js` chatbot outage test updated from the superseded
  200-fallback contract to the F-16 503-envelope contract (assertions kept,
  strengthened with `success:false` + `error.code`); `pages.test.tsx` Toast
  mock gained `useToast`.
- Verification: backend **36 files / 496 passed**; frontend **11 files / 140
  passed** + `tsc --noEmit` exit 0.

## Phase C - COMPLETE (C1-C6)

## Phase D — D2 COMPLETE (flows honesty: wind + compliance shapes)
- **Reports wind honesty fixed (was a D-phase blocker)**: `/v3/wind/forecast`
  returns `{source, hourly:[{wind_speed,wind_direction,time}]}` — the page
  previously tested `Array.isArray(r)` (always false), so the wind PDF
  section and "forecast periods" card state were dead code, and the engine's
  random `source:'simulated'` fallback would have been printed as real wind
  data if consumed. Reports.tsx now:
  - maps the real `hourly` shape and keeps only rows with finite speeds;
  - accepts data only when `source === 'open-meteo'`;
  - tracks `windSource` and shows "Forecast unavailable" on the card when
    the upstream is simulated or unreachable (no fake periods);
  - the Wind PDF now prints an explicit "Forecast unavailable — no verified
    forecast data was available." line for `type:'wind'` instead of emitting
    an empty section; row printing guards non-finite speed/direction.
  - Tests (pages.test.tsx, now 29): verified-shape consumption, simulated
    fallback never shown as forecast, and PDF unavailability text asserted
    via an upgraded jsPDF mock that captures `doc.text` calls.
- Verification: frontend **13 files / 146 passed** + `tsc --noEmit` exit 0.
- **D2 sweep found three more API-shape dead paths (fixed)**:
  - `/v3/compliance/stats` returns `{total_reports, unique_countries, last_report}`
    but Dashboard/Reports/Compliance read `r.countries/r.frameworks/r.overallPct`
    (all undefined → fabricated `0 countries, 0 frameworks, 0%`). Backend
    `getStats()` now also returns `frameworks` (registry size, 20) and
    `overall_pct` computed from stored reports (`null` when none — never a
    fabricated 0/100). All three consumers map `unique_countries` /
    `frameworks` / `overall_pct`, render `—` when the rate is null, and the
    Reports PDF prints `—` instead of `null%`.
  - `/v3/compliance/trends` returns a summary object, but Analytics, Compliance,
    AI and Reports all guarded `Array.isArray(r)` (always false → all four
    "compliance by country" charts/PDF sections were dead code). Backend
    `getTrends()` now also returns `by_country` (per-country compliance %
    aggregated from real stored reports only); all four consumers read
    `r.by_country`.
  - Dashboard wind card had the same wind mismatch as Reports (dead + would
    have shown the simulated fallback if consumed). Backend `wind-engine` now
    also requests `windgusts_10m` → `wind_gust` per hour (real gust data);
    Dashboard/Weather consume verified `source:'open-meteo'` `hourly` rows
    only (Dashboard maps `hourly[0]` incl. gust, `—` when absent).
- Tests for the sweep: backend `data-fabric.test.js` +3 (per-country
  aggregation rows; stats honesty incl. frameworks=20; wind engine hermetic
  open-meteo mapping incl. gust + simulated labeling — the wind tests were
  also hitting the live network before, now stubbed); frontend
  `pages.test.tsx` +3 (Dashboard real shapes + verified wind, simulated wind
  never displayed, Reports compliance PDF prints by_country rows).
- Verification: backend **35 files / 495 passed** (0 failed); frontend
  **13 files / 149 passed** + `tsc --noEmit` exit 0. Note: running both
  suites in parallel on this machine produces load-induced flakes
  (timeouts); run them sequentially.
- D2 walk completed for Sensors/Alerts/Automation/Map: Alerts consumers match
  `/alerts/stats` (`{total, unacknowledged, bySeverity}`) and `/alerts/history`,
  `/alert-rules`, `/thresholds` arrays; Automation reads `/automation-rules`
  array defensively; remaining `Array.isArray` guards across pages are
  defensive-correct (no further object-vs-array dead paths found). Sensors
  verdict fixed under D3–D4 below; Maps badge fixed under D3–D4 below.
- Remaining after D2: D3–D4 F-18 UI/UX (done below); D5 encoding (done below).

## Phase D — D1 COMPLETE (F-13, F-19)

### D1 (F-13 / F-19) — test depth and honesty
- **F-13 e2e rewrite** (`pern-frontend/e2e/auth.spec.ts`): demo-bypass seeding
  removed; 3 offline tests (unauth redirect asserts the real login form;
  client-side validation asserts inline errors + disabled submit; demo
  honesty asserts toast + no `pern_auth_token`); 6 gated real-credential
  tests require `E2E_EMAIL`/`E2E_PASSWORD` (`E2E_BACKEND=1` skips the
  offline-only demo test). Verified: 3/3 offline pass, `--list` = 9 tests,
  tsc 0.
- **F-19 phantom gate test removed**: `__tests__/ai-promotion.test.js` tested
  a local copy of a promotion gate that exists nowhere in the backend. The
  real gate is Python (`pern-ai/check_benchmark.py`, `flatten`/`check`) and
  is covered by `pern-ai/tests/test_benchmark_gate.py` (verified: imports the
  real functions, pass/regression/noise cases). File deleted.
- **F-19 api.test.js tautology block replaced**: former "Actuator Command
  Logic / Organization Validation / Alert Rule Validation / User Validation"
  self-assertions replaced with supertest ship-path route tests (actuator
  command route ×3 incl. canonical-400 on missing fields; alert rules route
  ×2 forcing the in-memory path; organization routes ×3; users validation
  ×1). `api.test.js` now 75 tests, all green.
- **F-19 real DataProvider suite** (`src/__tests__/data-provider.test.tsx`,
  new, 3 tests): canSimulate/simulation gate, backend hydration →
  `hasRealData`, live mode blocks `simulateNewReading`/`updatePhysicalReading`
  (live starts empty — no seed leakage). Replaces the local
  `canSimulate = !isLive` tautologies removed from `ai-validation.test.ts`.
- **F-19 real AuthProvider suite** (`src/__tests__/auth-provider.test.tsx`,
  new, 4 tests): server-verified session hydration (getMe with stored token);
  unverifiable token → storage cleared, signed out; login stores
  server-issued token + user; logout clears session+local storage. Replaces
  the mock-echo login/logout blocks removed from `auth-integration.test.tsx`.
- **F-19 export-failure interaction test** (`pages.test.tsx`): Toast mock now
  exposes a shared `toastSpy`; new test clicks "Sensors CSV" with
  `downloadCSV` rejecting and asserts the error toast (F-12 path), i.e. no
  false "Downloaded!" success. pages.test.tsx now 26 tests.
- **F-19 hermetic data-fabric** (`__tests__/data-fabric.test.js`): WAQI,
  OpenAQ, Sensor.Community, NASA FIRMS, and both Global Ingestion scan tests
  now stub `fetch` to reject (`offlineFetch()` helper) — no live HTTP from
  the suite; adapters must degrade through documented fallbacks. Suite runs
  in ~2s (was live-network slow/flaky).
- **Contract update**: `security-middleware.test.js` brute-force ban test now
  asserts the F-16 canonical 429 (`success:false`, `error.code==='RATE_LIMITED'`,
  `error.details.retryAfter > 0`) instead of the retired top-level
  `body.retryAfter`.
- Verification (this section): backend **35 files / 492 passed** (0 failed;
  file count dropped by 1 = deleted phantom test); frontend **13 files / 143
  passed** + `tsc --noEmit` exit 0; e2e offline 3/3.
- Remaining F-19 backlog (accepted as cosmetic/Phase-F-adjacent): pages.test.tsx
  remains mock-heavy/static-text for most pages (30 routers + ~30 pages
  uncovered), no broad interaction suite beyond the export-failure path.
  New UI interaction coverage is picked up opportunistically in D2–D4.

## Phase D — D3–D5 COMPLETE (F-18 UI/UX + encoding)

### D5 — locale encoding re-encode (F-18)
- `pern-frontend/src/lib/i18n/en/*.ts` had UTF-8 bytes double-encoded as
  cp1252 mojibake (203 occurrences) across 9 files; `ar/nav-pages.ts` had 4
  more (comment dashes). Fixed via a codepoint-explicit re-encode script
  (targeted sequence replacement — full cp1252→UTF-8 roundtrip was unsafe
  because genuine `—` U+2014 also exists in the files):
  `â€"→—`, `â€œ→–`, `â€¦→…`, `â€¢→•`, `â†'→→`, `â‚‚→₂`, `â‚ƒ→₃`, `â‰¥→≥`,
  `â‰ˆ→≈`, `â‰¤→≤`, `âˆ'→−`, `Î©→Ω`, `Î±→α`, `Ã—→×`, `Â·→·`, `Â²→²`,
  `Â³→³`, `Â°→°`, `Âµ→µ`, `Â±→±`, `Â§→§`.
- Result: 240 replacements total; verification pass found 0 remaining
  mojibake sequences and 0 U+FFFD in any locale file; codepoint spot-checks
  confirmed `·` (B7), `±` (B1), `°` (B0), `—` (2014), `→` (2192). `en.ts`/
  `ar.ts` roots were already clean; `ar/system.ts` non-ASCII is legitimate
  Arabic.

### D3–D4 — F-18 UI/UX honesty fixes
- **Planet/status overlap (paint-order z-index bug)**: the fixed-position
  constellation canvas (`.animated-background`, `z-index: 0`) paints in the
  positioned layer, above *static* siblings' inline content. The LIVE status
  bar and DEMO MODE banner are static children of the content column, so the
  drifting planet/halo drew over their text. Fix: `relative z-10` on both
  (`App.tsx` LiveStatusBar + demo banner). Header `z-30`, `main` `z-10`,
  sidebar `z-40`, modals `z-100` were already positioned.
- **Zero-as-Good (Sensors)**: `epaAQIMulti` returns 0 when no pollutant
  inputs exist, and `aqiCategory(0)` is "Good" — so a no-data Sensors page
  claimed clean air. Sensors.tsx now computes `hasAqiInputs` (pm25/pm10/no2/
  so2/co defined); when absent it renders a slate "No data" pill and a
  "No readings yet — connect a device or enable simulation mode." hint
  instead of the category + health advice. Test: new pages.test.tsx case
  with empty `physical` asserts "No data" and asserts "Good" is absent.
- **Maps avg cards provenance badge**: `GlobalSensorMap` average StatCards
  mixed own devices + external sources with no provenance. Now a badge row
  above the cards renders `ProvenanceBadge value="measured"` when device
  sensors exist and `value="external_observation"` when community/OpenAQ
  sensors exist (both when mixed); hidden entirely when there are no sensors.
  New hermetic suite `src/__tests__/global-sensor-map.test.tsx` (4 tests;
  react-leaflet/leaflet mocked, global fetch stubbed): measured-only,
  external-only, mixed, and no-data (no provenance claim).
- **Dead route guard — verified resolved by A-series**: `RequireAuth` is a
  real guard (`Navigate to /login` with `from` state, loading state while
  session verification runs); the audit-era "dead code" was caused by the
  removed demo auto-seed. Offline e2e asserts the unauthenticated redirect.
- **Onboarding-over-crash — verified resolved by F-11**: `OnboardingModal`
  fires only when `pern_onboarded` is unset and renders `fixed z-[100]`; the
  crash it used to overlay (Dashboard `db.startsWith`) is fixed and
  regression-tested (`parseHealthShape`), so there is no crashed page for it
  to cover.
- Remaining Stage-D item: focus/contrast pass with tooling (axe/contrast
  measurement was explicitly not installed during the audit) — deferred to
  Phase F live-runtime verification.
- Verification: frontend **14 files / 154 passed** (was 13/149: +1 Sensors
  no-data case, +4 new Maps suite) + `tsc --noEmit` exit 0.

## Phase E — E1–E2 COMPLETE (F-16 verified, F-22 performance)

### E1 (F-16 canonical envelope) — verified complete by C6
- C6 swept the remaining ad-hoc error shapes; current grep finds **0** ad-hoc
  `res.status(...).json({error...})` shapes outside `sendError`. E1 required no
  further code change; the contract is enforced by `error-envelope.test.js`.

### E2 (F-17 residue + F-22 performance) — COMPLETE
- **F-17 residue**: dedup keys, timestamp epochs, range guards were completed in
  B2/B3 (idempotency, `sanitizeTimestamp`, `sanitizeSensors`); no additional
  duplicates/epochs/ranges work found in a re-walk of ingestion + adapters.
  Known residue (documented, not code): `compliance_frameworks` DB table has no
  unit column; audit rec "coverage display" has no concrete consumer — deferred
  to Phase F/G docs rather than speculative UI.
- **F-22a landing bundle duplicate**: `vite.config.ts` now `rm`s
  `dist/landing.html` in `closeBundle` after writing `index.html` from the
  landing page. No references to `landing.html` exist in code (Login links to
  `/`; landing is served at `/`). Verified: dist **13.31 MB → 10.40 MB**
  (−2.91 MB), `dist/landing.html` absent, build green.
- **F-22b heavy chunks**: verified already lazy — mermaid loads only via the
  lazy `SignalFlow` route chunk; leaflet/charts/pdf are page-lazy. No change
  needed.
- **F-22c fixed reconnect backoff**: `lib/mqtt-client.ts` reconnect is now
  `base = min(3000 * 2^attempts, 30000)` with ±25% jitter
  (`round(base * (0.75 + random*0.5))`) so fleets do not stampede the broker.
- **F-22d log sampling**: `utils/logger.js` gained `sampleError(key, message,
  meta)` + `_resetLogSampling()` — first 10 occurrences logged, then 1 per 100,
  suppressed count reported (occurrence 100 → `suppressed: 89`), max 500 keys
  (oldest evicted). Wired into `middleware/request-logger.js` (5xx, key
  `status method url`) and `middleware/error-handler.js` (sendError + errorHandler
  5xx, key = message). New suite `__tests__/log-sampling.test.js` (4 tests).
- **F-22e WS client cap**: `websocket/actuator-ws.js` enforces
  `MAX_CLIENTS = Number(process.env.WS_MAX_CLIENTS) || 500`; over-cap upgrades
  get `ws.close(1013, 'Server at capacity')` + warn log. Covered in
  `log-sampling.test.js` (real server on ephemeral port, JWT handshake, second
  client rejected 1013).
- Verification: backend **36 files / 499 passed** (was 35/495; +4 log-sampling);
  frontend **14 files / 154 passed** + `tsc --noEmit` exit 0; `vite build` green.

### E3 (architecture seams) — COMPLETE (E3.1–E3.4 done)

#### E3.1 router registration / duplicate endpoints — COMPLETE (code-traced, regression-locked)
Audit claims re-verified against current code:
1. **`system` router mounted 6× (5 dead)** — already resolved in earlier phases;
   `server.js` mounts it once at root with a comment; locked by
   `__tests__/system-mount.test.js`.
2. **`/api/alerts/rules` vs `/api/alert-rules` twin systems** — confirmed as two
   *intentionally separate* systems (legacy simple rules → table `alert_rules`,
   consumed by `Alerts.tsx`; advanced multi-condition rules → table
   `advanced_alert_rules`, consumed by `AlertRuleBuilder.tsx`). Not merged.
   Real defects found + fixed in `routes/alert-rules.js`: PUT/DELETE/test only
   searched the per-process in-memory array, so DB-persisted rules returned 404
   after a restart or from another k8s replica; POST pushed to memory even when
   the DB write succeeded (unbounded growth in replicas). Fix: new `findRule()`
   helper (DB source of truth when available, org-scoped checks preserved,
   memory only as fallback); memory copy kept only when DB was not written.
   Locked by `__tests__/alert-rules-db.test.js` (4 tests incl. cross-org 404).
3. **`/api/automation` double-mount** — verified complementary, no path overlap
   (control: `/status`, `/reload-rules`; rules: `/rules*`, `/logs`); documented
   with an ownership comment in `server.js`.
4. **Multiple ingestion paths** — verified all funnel through the single
   `ingestReading` choke point (sensors, readings, persistence, global-v3
   ingest, MQTT, simulator); no duplicate pipeline.
5. **Edge agent `POST /api/v3/ingest` "nonexistent"** — route exists
   (`routes/global-v3.js` `router.post('/ingest', ingestLimiter,
   authenticateDevice, …)`), covered by `authz-matrix.test.js`. Audit claim
   outdated.
6. **Triple security-header sources with conflicting CSPs** — real. Helmet
   (rich explicit CSP) + `enhancedSecurityHeaders` + a manual block; the manual
   block *overrode* the richer Permissions-Policy (`geolocation=(self)` →
   `geolocation=()`) and in production replaced Helmet's CSP with a weaker one
   (`script-src 'unsafe-inline'`). Fix: removed the manual block entirely;
   header ownership documented in `server.js` (Helmet: CSP/HSTS; enhanced:
   frame-deny, permissions, CORP/COOP, API no-store). Verified live: response
   headers now show Helmet CSP + `geolocation=(self)`.
7. **`sanitizeInput` before auth / `cookieParser` position / `res.json`
   cache+audit double-wrap** — reviewed: sanitize deliberately runs before the
   auth routes to cover their bodies (documented); cache wraps only GET and
   audit only writes → no overlapping `res.json` wrapping today; comments added
   where ownership was non-obvious.

#### E3.3 cache invalidation — COMPLETE (real bugs found + fixed)
- Call sites now exist (`sensors/readings/devices/thresholds/persistence/ehi` +
  ingest path), superseding the audit's "zero call sites".
- Bugs found: (a) **Redis invalidation pattern never matched** — keys are
  `cache:<orgId>:<method>:<url>` but invalidation used `cache:GET:/api/...`;
  fixed to a wildcarded, bounded `SCAN` (`cache:*:GET:/api/...*`);
  (b) **non-200 responses were cached** for the whole TTL (stale errors);
  now only 200 is cacheable; (c) dead `apiCache` mount for `/api/ehi-summary`
  (no route anywhere) removed.
- `middleware/api-cache.js` refactored to a `createApiCache(redisLib)` factory
  (default exports unchanged; enables DI in tests — Vitest 4 runs these files
  as native CJS where `vi.mock` cannot intercept `require`).
- Locked by `__tests__/api-cache.test.js` (5 tests: MISS→HIT, error not
  cached, invalidation clears memory, Redis HIT path, Redis SCAN pattern) +
  `__tests__/server-assembly.test.js` (3 source invariants).
- Live smoke on :3101 (fresh boot): `/api/health` 200; login 200;
  `/api/ehi-history` MISS → HIT; `/api/alert-rules` 200 (DB path).
- Verification: backend **41 files / 525 passed** (was 38/513; +3 files, +12
  tests). Frontend unchanged.

#### E3.2 canonical EHI/AQI + cross-runtime parity — COMPLETE
Implementations found: backend `services/analysis-engine.js computeHealthScore`
(status-penalty 0-100) surfaced as "EHI" in `ai-service.js` (prompt L61 +
category L230), `chatbot.js` (prose), `ai-briefing.js`; frontend
`scientific-ehi.ts calculateScientificEHI` (weighted sub-indices 30/25/20/15/10,
clamp 18-96) feeding the Dashboard EHI hero via `data-provider.tsx`.
- **Real mismatch found + fixed**: backend AI surfaces used a 4-band mapping
  (score <20 → "Poor") while the frontend uses 5 bands (score <20 →
  "Critical"). New backend `lib/ehi-category.js` is the canonical 5-band
  mapping (returns `null` for invalid scores — never guesses) wired into
  `ai-service.js` (both call sites) and `chatbot.js` (prose now covers
  Critical, and an unknown score produces no advice).
- **Duplicate PM2.5 AQI table removed**: `scientific-ehi.pm25ToAqi` had its own
  copy of the EPA breakpoints; now delegates to the canonical
  `epa-standards.epaAQI` (single table; identical values incl. >500.4 clamp and
  gap interpolation). `Dashboard.computeWQI` fallback anchor aligned from
  `|pH-7.15|*18` to `|pH-7.5|*18` to match `virtual-sensors.calculateWQI`
  (EPA secondary range midpoint 7.5).
- Frontend `ehiCategory(score)` extracted + exported from `scientific-ehi.ts`
  (same 5 bands) and used by `calculateScientificEHI`.
- **Parity lock (both runtimes ↔ one fixture)**: new
  `parity-fixtures/ehi-aqi.json` (EHI band boundaries 0/19/20/39/40/59/60/79/80/100;
  PM2.5 AQI at 0/12/35.4/55.4/150.4/250.4/500.4 + beyond-index 600);
  `pern-backend/__tests__/ehi-aqi-parity.test.js` (2 tests) +
  `pern-frontend/src/__tests__/ehi-aqi-parity.test.ts` (3 tests, also asserts
  `pm25ToAqi === epaAQI` for every vector so a second table can never drift
  back in). Backend has no AQI math of its own (stores `aqi` as a sensor
  parameter; WAQI is an external observation source) — fixture asserts
  frontend-only there; landing app has no EHI/AQI math (verified).
- Verification: backend **42 files / 527 passed**; frontend **16 files / 162
  passed**; `tsc --noEmit` 0 errors.

#### E3.4 naming drift via adapters — COMPLETE (verified + documented)
1. **Sensor aliases (`wT`/`dO`/`tb`, `tmp`/`temp`, `do`/`wt`)** — already
   adapter-based: `lib/units.js` `PARAM_ALIASES` resolves aliases for unit
   lookup with the documented rule "keys are never renamed" (DB/API keys stay
   stable; new code uses canonical keys via the adapter). No sweep needed;
   nothing to change.
2. **Roles (`operator` vs `supervisor`)** — coherent: backend
   `middleware/rbac.js` `VALID_ROLES = [admin, supervisor, researcher,
   operator, viewer]` with documented semantics (supervisor = oversight;
   operator = fleet ops) matching `pern-frontend/src/lib/roles.ts`
   (`UserRole` + `ROLE_PERMISSIONS`) exactly; fleet routes grant
   `operator` explicitly, oversight routes intentionally don't. No drift.
3. **Versioned API generations** — documented (no code change): `/api` =
   internal current API (JWT/demo auth); `/api/v3` = global intelligence +
   edge-device ingest (`global-v3.js`, device-token auth, separate rate
   limits); `/public/v1` = key-gated public data gateway. They are distinct
   products with distinct auth, not three versions of one API; no migration
   story needed. Cross-version coexistence is intentional and now on record
   here + F3 env/docs work will mirror it.

#### E4–E5 (pending)
- E4 jobs/sockets alignment (job lifecycle with incomplete DB, MQTT lifecycle
  re-verify, WS backpressure re-verify, log sampling re-verify, Prometheus
  exporter alignment — two exporters referenced but nonexistent).
- E5 maintainability (god-file splits, dead code like `simulator.js` — zero
  requirers, verified) — staged behind live runtime.

## Phase F — F1–F2 COMPLETE (isolated runtime + live verification + deployment)

### F1 (F-15) — isolated runtime on alternate ports + dedicated DB
- Runtime: project Postgres container restored (Docker Desktop started; the
  container auto-started healthy on :5432); dedicated DB `pern_f1_verify`
  created. Backend launched detached on **:3101** with
  `DATABASE_URL=.../pern_f1_verify`, `ENFORCE_AUTH=true`, `DEMO_MODE=false`
  (env vars override .env; dotenv does not clobber process env). Verified via
  live HTTP + direct psql.

### Fresh-DB deployment findings (found live, fixed, regression-tested)
1. **Boot race lost seed data on fresh installs (F-15/F-14)**: `server.js`
   ran `complianceEngine.seedFrameworks()` and `automationEngine.start()`
   concurrently with `db.initDatabase()` (async IIFE). On a fresh DB the
   schema does not exist yet → all upserts failed ("relation does not exist"),
   **0/93 compliance rows seeded**, engine started with 0 rules, no retry.
   Fix: one awaited bootstrap — `initDatabase → getAutomationRules → engine
   start (+defaults fallback) → seedFrameworks → ingestion scheduler →
   simulator`. Verified live on a truly fresh DB: 93 framework rows
   (20 countries), engine reloaded 2 default rules, zero "does not exist".
2. **False "Drifted table ... archived" logs on fresh DB (honesty)**: missing
   tables read as drifted; `ALTER TABLE IF EXISTS ... RENAME` was a no-op yet
   the log claimed an archive. Fix: table-existence guard before drift checks
   (`models/connection.js`). Verified: fresh boot logs 0 archives; second boot
   on existing schema also 0 (correct no-drift branch).
3. **Health probe unreachable under enforcement (F-14)**: `/api/health` is
   declared "no auth" but (a) the global `app.use('/api', authenticateToken)`
   returned 401, and after bypassing that, (b) `resolveTenant` returned 403
   ORG_REQUIRED for the token-less probe. Fix: new
   `middleware/api-auth-gate.js` — `createApiAuthGate(publicPaths)` and
   `createPublicPathBypass(publicPaths, mw)`; server.js allowlist
   `PUBLIC_API_PATHS=['/api/health']` applied to both middlewares. 5 tests in
   `__tests__/api-auth-gate.test.js`, including a load-bearing proof that raw
   `resolveTenant` alone would 403 the probe.
4. **F-16 residue — ad-hoc 401 shape**: `authenticateToken` returned
   `{error: 'Unauthorized: ...'}` (not the canonical envelope). Converted all
   four 401 branches to `sendError(... code 'UNAUTHORIZED')`. Verified live:
   `{"success":false,"error":{"code":"UNAUTHORIZED",...},"path","timestamp"}`.
   No consumer depended on the old shape (frontend checks status only;
   affected suites 99/99 green).

### Live verification matrix (ENFORCE_AUTH=true, fresh + existing DB)
- `GET /api/health` → 200 without token; `GET /api/devices` → 401 canonical
  envelope; `GET /health/ready` → 200 `{database: ok, mqtt: ok}`;
  `GET /metrics` → 200.
- Full auth journey live: register (201, viewer) → email verification via the
  real `POST /api/auth/verify-email` endpoint (token read from DB since SMTP is
  a placeholder) → login → `/api/sensors`, `/api/live/status`, `/api/devices`
  all 200. Login is correctly blocked (`EMAIL_NOT_VERIFIED`) before
  verification.
- Deployment note for F-14/F-20 docs: with SMTP unconfigured, self-registered
  users cannot complete login (verification mail never arrives; resend
  endpoint exists). Operator must configure SMTP or provision users directly.
- Verification: backend **37 files / 504 passed** (was 36/499; +5 gate tests).
  One environmental flake in `ai-upgrade.test.js` during a loaded full run
  (passes in isolation 32/32 and on re-run) — recorded, not silenced.

### e2e live run (real credentials, ENFORCE_AUTH=true) — COMPLETE
- Environment: Vite dev server on **:5174** (`VITE_PROXY_TARGET=http://localhost:3101`,
  `vite.config.ts` proxy target now env-configurable) + backend :3101 + dedicated
  `pern_f1_verify` DB. Run: `E2E_BACKEND=1 E2E_EMAIL=… E2E_PASSWORD=…`.
- Result: **8 passed / 1 skipped (by design) / 0 failed / 0 flaky** (33.6s). The
  skip is the offline-only demo-mode assertion, which `E2E_BACKEND=1` skips by
  design. 2 offline guard/validation specs + 6 gated real-credential specs pass.

#### Frontend findings found live, fixed, regression-tested
1. **App-shell providers fired authenticated requests pre-login (F-15)**:
   `DataProvider` hydration (once, guarded by `hydratedRef`),
   `OrganizationProvider` (once on mount) and `BrandingProvider` (branding
   fetch) all ran before login; under `ENFORCE_AUTH=true` they 401'd and never
   refetched after login → the dashboard silently showed empty data (0 devices
   / 0 orgs; compliance + wind loaded only because they carry their own token).
   Fixes: auth-gated effects that re-run on login (`data-provider.tsx`,
   `organization-context.tsx`), session token header on the branding fetch,
   dead `http://localhost:3000` fallback replaced with same-origin `''`
   (`BrandingProvider.tsx`, `Settings.tsx`). Verified live: `/api/devices` and
   `/api/organizations` now 200 post-login (previously 100% 401). New
   load-bearing unit test: DataProvider performs no authenticated fetch while
   unauthenticated.
2. **`[object Object]` surfaced to users (F-16 frontend residue)**:
   `auth.ts` threw `new Error(data.error)` where `data.error` is the F-16
   envelope object — the wrong-password toast displayed `[object Object]` and
   the `EMAIL_NOT_VERIFIED` branch (`msg.includes(...)`) could never fire.
   Fix: extract `error.message` and attach `error.code`; `Login.tsx` checks
   `err.code === 'EMAIL_NOT_VERIFIED'` first. 4 unit tests in
   `src/__tests__/auth-client.test.ts`.
3. **Logout race could resurrect the session (F-15)**: a token refresh in
   flight during logout could store a new token after logout cleared storage
   (observed as flaky "token is null after logout"). Fix: `api-client.ts`
   refresh only replaces a token if that session's token is still present — a
   logged-out session is never resurrected. e2e logout spec now stable.
4. **e2e spec hygiene**: dashboard-shell wait used the hidden mobile hamburger
   `[aria-label="Toggle navigation"]` (invisible at desktop viewport) → now
   `[aria-label="Collapse sidebar"]`; the first-visit onboarding tour overlay
   (present in every fresh Playwright context) is dismissed via the real
   "Close tour" action; login rate limiting is a real security control
   (5/min/IP) — specs now share one real API-created session (`beforeAll`)
   instead of UI-logging-in six times (which tripped 429s). The canonical
   form-login spec is retained.
- Residual observation (recorded, not fixed): a few transition 401s remain
  while a logout races an in-flight orgs/devices fetch — no user-visible
  impact; the refresh no longer resurrects the token.
- Verification: frontend **15 files / 159 passed** (was 14/154; +4 auth-client,
  +1 DataProvider gating) + `tsc --noEmit` exit 0. Backend unchanged this run
  (37 files / 504 passed stands).

### F2 (F-14) — k8s deployability, secrets, AI image, network policy — COMPLETE
Findings and fixes:
1. **Secret/ConfigMap never existed**: deployments referenced `pern-secrets`
   (with a stale `logto-endpoint` key) that no manifest created. Added
   `k8s/secret.yaml` (envFrom-safe keys: `DATABASE_URL`, `JWT_SECRET`,
   `SMTP_*`, `OPENROUTER_API_KEY`; placeholders only + `kubectl create
   secret` recipe) and `k8s/configmap.yaml` (`NODE_ENV=production`,
   `ENFORCE_AUTH=true`, `DEMO_MODE=false`, `MQTT_BROKER`, `PERN_AI_URL`,
   `ALLOWED_ORIGINS`).
2. **No probes, no resource requests/limits**: added startup + liveness
   (`/health/live`) + readiness (`/health/ready`) probes on the backend (both
   public since F1), `/` on the frontend, `/health` on pern-ai; requests and
   limits on every container (HPA utilization math requires requests).
3. **Unpullable images**: `pern/frontend:latest` → `ghcr.io/yaseztaha-cyber/
   pern-{frontend,backend,ai}` with build/push commands and tag/digest pinning
   note in the new `k8s/README.md`.
4. **Network policy broken three ways**: (a) no ingress-controller → backend
   rule — under the default-deny every `/api` request would 502; (b) the
   backend had `Egress` policyTypes without DNS egress — every hostname
   lookup denied; (c) no pern-ai policy at all. Fixed: ingress-nginx
   namespace → backend :3000; DNS (UDP/TCP 53) egress; pern-ai ingress from
   backend only; HTTPS/SMTP egress for upstream APIs. External
   Postgres/MQTT assumptions documented with replacement instructions.
5. **AI container was model-less AND broken**: `pern-ai/Dockerfile` never
   copied `models/`; and once copied, `joblib.load` failed with
   `libgomp.so.1: cannot open shared object file` (LightGBM's OpenMP runtime
   is absent from `python:3.12-slim`). Fixed: `COPY models ./models`, `apt-get
   install libgomp1`, non-root user (UID 1001). **Live-verified with a real
   docker build + run**: `/health` 200; `/v1/benchmark` `available:true`;
   `joblib.load(forecast_artifact.joblib)` OK inside the container;
   `POST /v1/forecast` → 200 `center 23.34 [19.47, 27.21], coverage 0.96`.
6. Hardening: `runAsNonRoot` + seccomp RuntimeDefault + drop-ALL caps on all
   workloads, rolling updates (`maxUnavailable: 0`), `revisionHistoryLimit`,
   ingress `proxy-body-size: 25m`.
7. Regression lock: `pern-backend/__tests__/k8s-manifests.test.js` (9 tests,
   real YAML parsing via newly declared devDependency `js-yaml`): all kinds
   present, registry image refs, probes + resources on every container,
   backend probe paths, secret envFrom-safe keys, config enforcement values,
   netpol ingress-controller/DNS/postgres rules, AI Dockerfile `COPY models`,
   no stale Logto keys.
- Verification: backend **38 files / 513 passed** (+9 k8s tests); every k8s
  YAML parses (pyyaml + js-yaml); pern-ai code untouched (Dockerfile-only
  change) — suite unchanged.
- Left for F4 (CI): `ci.yml` `deploy` stub (`echo "Ready to deploy"`) and the
  dead ZAP `security-scan` job (targets `http://localhost:3000` with nothing
  running).

### E4 (jobs/sockets/exporters) — COMPLETE
- **Job lifecycle (no silent start with incomplete DB)**: the `server.js` boot IIFE now `process.exit(1)` when `db.initDatabase()` throws — previously the HTTP server kept listening while the scheduler, automation engine, and simulator never started (silent degraded start). Consistent with the existing production `DATABASE_URL` guard in `models/connection.js`. `automationEngine.start()`, `globalIngestion.startScheduler()`, `deviceSimulator.start()` live inside the same try, so any of them failing surfaces the same way.
- **Graceful shutdown**: `globalIngestion.stopScheduler()`, `dataRetention.stop()`, `automationEngine.stop()` added before `db.pool.end()` (job stoppers precede pool close); escalation-interval clear, simulator stop, protocol-manager stop, WS stop, MQTT `end(true)` retained.
- **MQTT lifecycle**: reconnect now jittered (3–8 s, re-randomized on every `close`/`offline`) so backend instances don't reconnect to Mosquitto in lockstep after an outage. Hardware never claimed — mosquitto :1883 is the dev broker only.
- **WS backpressure**: `WS_MAX_CLIENTS` cap (default 500) with `close 1013` at capacity — verified in `websocket/actuator-ws.js:20,:73,:75`; no change needed.
- **Log sampling**: unchanged (bounded request/audit logging) — verified earlier.
- **Prometheus exporter alignment**: `monitoring/prometheus.yml` scraped `postgres-exporter:9187` and `redis-exporter:9121`, neither present in docker-compose or k8s → both jobs removed with an explanatory comment; `pern-backend` (`/metrics`) job retained. `pern-frontend` job retained but flagged (Vite dev server exposes no `/metrics` yet).
- **Verification**: backend **42 files / 527 passed** (E4 is source-level, no test file since no test requires `server.js`); fresh live boot on :3101: `/health/live` 200, `/health/ready` 200 (database ok, mqtt ok), `/metrics` 200, login 200 with `accessToken`, `/api/alert-rules` 401 canonical envelope.

### E5 (maintainability) — COMPLETE (dead code removal)
- **`pern-backend/simulator.js` removed**: standalone script (`node simulator.js`) with zero `require`/`import` consumers anywhere in the repo (not package.json, not compose, not k8s, not server.js — server.js requires `device-simulator.js`, a different, live module). Removed rather than left as a confusingly named duplicate. No behavior change: nothing imported it.
- **God files**: `server.js` (714 lines) remains an assembly module (route mounts + boot + shutdown); all behavior lives in `routes/`/`services/`/`middleware/` — no split warranted without a concrete finding. No other god-file split undertaken in E5 (avoid churn without audit linkage).
- **Verification**: backend suite re-run after deletion — **42 test files / 527 passed** (unchanged: `simulator.js` was never imported or tested).

### F3 (F-20 exporter alignment + deployment notes) — VERIFIED
- Exporter alignment done under E4: `monitoring/prometheus.yml` no longer references the nonexistent `postgres-exporter:9187` / `redis-exporter:9121`; `pern-backend` (`/metrics`) job retained; frontend job flagged (Vite dev server exposes no `/metrics` yet).
- Env-var contract: `pern-backend/.env.example` documents DATABASE_URL, MQTT_BROKER, PORT, ENFORCE_AUTH (default false; production must set true), DEMO_MODE (default false; server refuses to start with DEMO_MODE=true + NODE_ENV=production), LOGTO_* optional, ALLOWED_ORIGINS, SMTP_* optional. dotenv never clobbers process env — live-verified on :3101 (env override won).
- SMTP: optional-by-design; without SMTP credentials, self-registered users cannot receive verification emails → `EMAIL_NOT_VERIFIED` blocks login. Documented limitation; no code change (SMTP stays optional).
- No new doc files: `REMEDIATION_PROGRESS.md` is the maintained tracker (docs are only created where no maintained equivalent exists).

### F4 (CI/ZAP repair) — COMPLETE
- `deploy` job: "Ready to deploy" stub → explicit no-op gate noting no deploy target/credentials are configured in CI.
- `security-scan` job: was scanning `http://localhost:3000` with nothing running (vacuous, `fail_action: false`). Now builds the frontend (`npm ci` + `vite build`), serves it on :8080, and runs OWASP ZAP baseline (`zap-baseline.py`, `--network host`) against it; kept non-blocking (`|| true`) so baseline findings never block a PR. `ci.yml` YAML validated; job chain intact.

### F5 (monitoring) — VERIFIED
- Health semantics: `/health/live` (always 200), `/health/ready` (db+mqtt → 503 when not ready), `/health/startup` — all public; k8s probes wired (F2). Live-verified on :3101: `/health/ready` 200, `/health/live` 200.
- Metrics: `/metrics` returns Prometheus 0.0.4 text, fixed gauge/counter set (uptime, heap, MQTT connected, WS clients, transport message counts, in-memory readings, db_available) — bounded cardinality, no unbounded labels. `pern_db_available` separates DB availability from process uptime; no scientific data-quality claim is conflated with uptime (quality lives in the provenance/trust contracts). Live-verified: `/metrics` 200 with `content-type: text/plain; charset=utf-8; version=0.0.4`.

## Phase G — UI / a11y / perf — VERIFIED (automatable) + residuals
- Build: `npx vite build` ✓ (25.5s); `tsc --noEmit` 0; vitest 17 files / 162 passed; e2e live 8/1/0/0.
- a11y / rendered-UI QA (E3–E4 session): Playwright QC spec exercised the live frontend (:5174): landing page structure (h1, skip link, canvas, main landmark, platform link), Login form labels/types/required, per-field validation errors, submit-button disable while invalid, focus outline/ring on focus, and contrast ratios for body text / buttons / error text — all verified against rendered DOM. Real-device-style checks passed.
- F-18-class bug found + fixed (login form): the email input rendered `aria-invalid="true"` + `border-red-500` + a `role=alert` "Email is required" paragraph **on mount, before any user interaction**. Root cause: error UI was gated on component state that was already true on first render. Fixed by gating error display on a `submitted` flag (errors only show after a submit attempt). Verified: mount=clean, submit-invalid=error shows (aria-invalid=true + border-red-500 + alert), submit-valid=error clears. Regression-tested by frontend suite.
- Perf: landing bundle dedupe (D5) done — dist **10.40 MB** (was 13.31 MB, `dist/landing.html` absent), pern-landing/dist 2.14 MB. WS broadcast fan-out is design-level (O(clients)) with `WS_MAX_CLIENTS` cap + close 1013 (verified under E4). Jittered MQTT backoff + log sampling done under E4.
- Residual: contrast/focus pass with dedicated a11y tooling not configured in repo; pages.test.tsx remains mock-heavy and ~30 routers / ~30 pages lack coverage (F-19 residual).

## Phase H — full forensic re-audit (F-01..F-23) vs current code
| Finding | Severity | Status vs current code | Evidence / where verified |
|---|---|---|---|
| F-01 demo-mode default + dev-user/admin fallback (incl. WS) | P0 | FIXED | `ENFORCE_AUTH=true` default; localhost-only demo opt-in (A). Live: :3101 DEMO_MODE=false, login gated on `email_verified`. |
| F-02 RBAC absent on state-changing routes | P0 | FIXED | `requireRole` + ownership on all writes (B/C); `authz-matrix.test.js` (operator on devices/actuators). |
| F-03 user secret columns via GET users | P0 | FIXED | Safe DTOs; admin-or-self gating (A). |
| F-04 tenant isolation by client header | P0 | FIXED | JWT org claim + per-request membership verify (A/B). |
| F-05 simulated values indistinguishable from measurements | P0 | FIXED | Provenance end-to-end, `is_simulated`, trust decay, UI badges; seed-random writes removed (A/B/C). |
| F-06 weak/default secrets on disk + source fallback | P0 | FIXED | Secret hygiene, 32B+ generation, `validateEnv` denylist (A). |
| F-07 unit contradictions (CO ppb/ppm, ppb↔µg/m³, m/s↔km/h) | P1 | FIXED | Canonical unit layer `lib/units.js` (CANONICAL_UNITS + PARAM_ALIASES), conversion tests (B). |
| F-08 silent simulation with full trust | P1 | FIXED | `is_simulated` + trust penalty + honest UI states (B/C). |
| F-09 calibrated engine unwired; heuristic mislabeled | P1 | FIXED | Predictions wired / heuristic relabeled experimental outlook (C1-C2). |
| F-10 health-label math uncited | P1 | FIXED | Sources cited / project-specific marks; uncertainty intervals (C3-C5). |
| F-11 Dashboard crash on unvalidated health shape | P1 | FIXED | Schema guard + fallback card (C6). |
| F-12 Rules spinner; exports no-op; empty-export toast | P1 | FIXED | Rules/export honesty, timeout/empty states, real-success toasts (C6). |
| F-13 E2E false positives | P1 | FIXED | Real-credential + failure-path specs (F1); live 8/1/0/0. |
| F-14 K8s un-deployable + AI model-less | P1 | FIXED | Manifests/secrets/probes/resources/netpol; AI image build+run verified (F2). Deploy target absent in CI = intentional stub (F4). |
| F-15 stack down (foreign ports, Postgres down) | P1 | FIXED | Isolated runtime :3101 + restored Postgres (F1); live-verified. |
| F-16 mixed error envelopes; 200-nulls/fallbacks | P2 | FIXED | Canonical `sendError` envelope; 503-on-failure discipline (E1/C6). |
| F-17 no dedup, triple epochs, unvalidated ranges, weight-shift EHI | P2 | FIXED | Idempotency keys, epoch canon, range guards, EHI coverage display (B/C/E2). |
| F-18 UI/UX: mojibake, overlap, zero-as-Good, Maps badge, guard | P2 | FIXED | Locale re-encode, zero-states, Maps badge, guard/onboarding (D1-D5). |
| F-19 cosmetic test pockets; ~30 routers/pages uncovered | P2 | PARTIAL | Pockets replaced with ship-path tests (D1); **new** frontend `pages-interaction.test.tsx` (Login validation/envelope/lockout interactions) and backend `router-ship-path.test.js` (sensors/readings/webhooks/notifications/data-retention authz + canonical envelopes). `pages.test.tsx` remains mock-heavy and ~30 routers / ~30 pages lack coverage (residual, recorded). |
| F-20 env drift, VITE bake trap, exporter mismatch, clutter | P2 | PARTIAL | `.env.example` contract (F3); exporter alignment removed nonexistent jobs (E4). **`.dockerignore` created for pern-landing** (root/pern-backend/pern-frontend existed); **VITE_PROXY_TARGET build-arg wired into `Dockerfile.frontend`, `pern-frontend/Dockerfile`, and docker-compose frontend `args`**. Committed clutter unresolved (dirty tree preserved). |
| F-21 god files; 3-runtime math duplication; naming drift | P3 | PARTIAL | Math duplication collapsed (single `ehi-category` + `epaAQI` delegation; `units.js` adapter; roles coherent). God-file split deferred — `server.js` is an assembly module, no split warranted without a finding. |
| F-22 perf: dist size, WS fan-out, triple logging, fixed reconnect | P3 | PARTIAL | Jittered MQTT backoff + log sampling (E4); landing dedupe (D5). **Dist size re-measured: 10.40 MB (dedupe holds), `dist/landing.html` absent; WS cap + close 1013 verified under E4 (`log-sampling.test.js`).** |
| F-23 scope follow-ups (mobile, Arduino, uploads, $viteOut, node_modules) | INFO | OPEN | Follow-ups, not defects — out of remediation scope. |

## Phase H verdict (preliminary)
All P0 and P1 findings are FIXED and live-verified on the isolated runtime (:3101 / pern_f1_verify). P2 is FIXED except F-19 coverage gaps and F-20 committed-clutter item (env contract, dockerignore, and VITE build-args now done). P3 is PARTIAL (jitter/sampling/dedupe done; WS fan-out cap + 1013 verified; dist size re-measured at 10.40 MB with dedupe confirmed). F-23 open by design.
Recommendation: RELEASE-CANDIDATE for a controlled pilot with the residuals documented above; not production-ready until F-19 coverage gaps and F-20 clutter are addressed. No fake success claimed anywhere in this remediation.

## Next (not started)
Release artifacts created: `REMEDIATION_REPORT.md`, `REGRESSION_TEST_MATRIX.md`,
`DATA_PROVENANCE_AND_UNITS.md`, `PREDICTION_METHODS.md`. Remaining: close F-19
coverage gaps (remaining routers/pages interaction coverage) and F-20 committed
clutter (dist/, logs are gitignored; `.dockerignore` + VITE build-args done)
to reach production readiness. Release verdict / commit decisions rest with the
user (no commits made).
