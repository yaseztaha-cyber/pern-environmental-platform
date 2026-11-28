# PERN Virtual Sensor Remediation Report (R2)

**Date:** 2026-10-23 · **Branch:** `master` @ 99c4f7f (uncommitted, as before) ·
**Scope:** virtual-sensor pipeline, provenance honesty, AQI parity, trust
engine, and honest synthetic fallbacks — executed with five parallel
exploratory audit subagent streams followed by three disjoint
implementation agents, then independent verification (this pass).

Companion/precursor documents: `REMEDIATION_REPORT.md` (R1, P0/P1 pass),
`DATA_PROVENANCE_AND_UNITS.md`, `PREDICTION_METHODS.md`,
`docs/audit/VIRTUAL_SENSOR_VALIDATION_PLAN.md` (scientific-validation
non-claims preserved unchanged), `docs/audit/KNOWN_DEFECTS_AND_RISKS.md`.

---

## A. What changed (implemented, by cluster)

### A1. Trust engine honesty (`pern-backend/services/trust-engine.js`)

| Before | After |
|---|---|
| Future timestamps could yield freshness ≈ 1.0 | Future timestamp → `freshness: null` (evidence rejected, never credited as "fresh"); `timestamp_backfilled` rows → null |
| Undeclared calibration padded with 0.5 half-credit (`UNCALIBRATED_CREDIT`, `calibrationSource:'default_uncalibrated'`) | Undeclared → `{value:null, source:'unknown'}` — weight simply excluded; declared-uncalibrated still scores 0.0 |
| Only-baseTrust payload produced a numeric score from constants | Evidence gate: `< 2` realized fields ⇒ `overall: null, reason:'insufficient_evidence'` (B4 gate) |
| Spatial tolerance, any single contrasting neighbor → unknown-radius penalty | Haversine comparability: neighbors within `SPATIAL_RADIUS_KM = 50`, and `MIN_SPATIAL_EVIDENCE = 2` co-located parameter pairs, nullable spatial component |
| Scores could exceed 1.0 via disagreements | Clamped to `[0.1, 0.98]` |

### A2. Confidence/LLM fallback removal

- `ai-briefing.js`: removed the phantom `'physical'` scoring call that
  produced ≈ 0.84 confidence valuations independent of evidence; b35 notes
  `confidence:{overall:null, note:'no device reading evaluated'}`.
- `ai-copilot.js`: `?? 0.8` / `?? 0.3` fallback confidences now `?? null`;
  heartbeat confidence honest null.
- `public-api.js`: `confidence ?? 0.5` removed (`... ?? null`);
  `last_calibrated` is `null` unless a source actually declares the status.
- `routes/public.js`: hardcoded confidence 0.98/0.9 etc. removed from
  source-quality envelopes; b47 rows may now carry `confidence: null`.
- `models/data.js` `upsertSensorConfidence`: stores SQL `NULL` for undefined
  freshness/spatial components instead of `0.5`-defaults.
- Frontend `AI.tsx` renders `—` for null confidence (no "50%" display).
- Automation/alert engines skip `provenance: 'simulated'` readings
  (device-simulator telemetry can no longer trigger actions/alerts).

### A3. Served pipeline honesty (backend)

- `routes/global-v3.js`: `DELETE /api/v3/virtual-sensors/:id` is a real
  delete (satellite pin **and** durable `virtual_sensors` row via
  `satelliteEngine.dropVirtualSensor` + `db.deleteVirtualSensor`), 404 for
  unknown ids — replacing the prior `{deleted:true}` 200-stub. Create/list/
  get/delete are now organization-scoped (tenant comes from the JWT identity;
  payload `organization_id` fields are ignored; additive
  `virtual_sensors.organization_id` migration in `models/connection.js`).
- `services/satellite-engine.js`: rows carry truthful labels
  (`provenance:'external_observation'` vs `'simulated'`) plus the org field,
  with per-pin labeling on the synthetic generator path.
- `services/wind-engine.js`: no caching of simulated forecasts — absence of a
  real forecast yields `{available:false, reason:'wind_forecast_unavailable'}`;
  plume advection refuses a hardcoded `{wind_speed:3, wind_direction:180}`
  default and instead returns `no_real_wind_data`;
  `findUpstreamSources` stamps `provenance:'simulated'` on fallback-derived
  entries.
- `services/feature-etl.js`: simulated samples are no longer persisted into
  `feature_vectors` — they are skipped with a returned `skippedSimulated`
  count while labeling already-emitted vectors stays intact.
- `services/analysis-engine.js` `getTrends`: `compliance_rate:null` when the
  window has no readings (no fabricated 0/ratio).
- `routes/ehi-history.js` (`POST /api/ehi-history`): accepted EHI payloads
  durably persist with `provenance:'derived'` (validated on the served probe
  below).

### A4. Frontend estimators + AQI parity

- `src/lib/epa-standards.ts`: PM2.5 table updated to the EPA 2024 final rule
  (89 FR 16202, effective 2024-05-06): Good 0.0–9.0, Moderate 9.1–35.4, USG
  35.5–55.4, Unhealthy 55.5–125.4, Very Unhealthy 125.5–225.4, Hazardous
  225.5–325.4 (capped 500). Verified by re-implementation spot checks:
  12→56, 25→81, 130→205, 150.4→226, 250.4→351, 500.4→500. Null-safe AQI math;
  `epaAQIMulti` returns `null` (not a number) when no pollutant has data.
- `Sensors/Weather/Dashboard` pages: null-safe display of AQI/EHI/etc. (`—`),
  O3 included, CO input unit ppb→ppm (0–12.4 ppm scale in Weather), plus
  AQI scale color parity.
- `scientific-ehi.ts` air sub-index re-anchored to the 9.0 µg/m³ Good boundary
  (continuity `100 − (pm/9.0)·20`, then band-method piecewise tails down to
  the 35.4/55.4/125.4/225.4 boundaries), keeping the composite on the AQI
  scale.
- `virtual-sensors.ts`: thermal comfort confidence surfaced via
  `calculateConfidence (85)`; AQI gate: `null` when a required pollutant
  vector is empty instead of a fabricated 0/number.
- `tier1.ts`: vhi corrected to proper Rothfusz regression with NWS
  adjustments (°C→°F→°C, HI = T when T_F < 80 °F); `vat` now follows the
  Bureau of Meteorology apparent-temperature formula (no RH-in-wind-term
  misuse).
- `tier2.ts`: air-related sub-index cutoffs aligned to the 2024 table's first
  bands (9.0/35.4/55.4/125.4 µg/m³).
- `tier3.ts`/`metadata.ts`: application-defined honesty labels kept for
  cosmetic indices.
- `prediction-engine.ts`: empty trend/history window → `null` (never a value).
- `data-provider.tsx` Live mode: MQTT payloads with
  `provenance:'simulated'` are dropped from the live display.

### A5. pern-ai

- `app/main.py` `/v1/confidence`: missing features now answer **HTTP 422**
  with `missing_features: [...]` instead of a fallback vector of silent 0.0s
  (which would have passed straight into the model). Covered by 25 pytest
  runtime checks + suite pass.

### A6. Tests added/updated (locks)

Backend (vitest): `trust-honesty.test.js` (new), `trust-engine-b4.test.js`,
`ai-confidence.test.js`, `honest-fallbacks.test.js`, `virtual-v3-route.test.js`
(new), `data-fabric.test.js`, `feature-etl.test.js`, `satellite-engine.test.js`,
`migration-b7.test.js`, `k8s-runtime-verifier.test.js`, `ehi-aqi-parity`
locks, `units|provenance` verifiers. Frontend (vitest): parity/unit/prediction/
data-provider/navigation locks under `src/__tests__/`. pern-ai: pytest
`/v1/confidence 422` + forecast/benchmark gates.

---

## B. Defect-by-finding disposition (this mission)

| ID | Finding | Disposition |
|---|---|---|
| VS-01 | DELETE `/api/v3/virtual-sensors/:id` was a fake stub (200 `{deleted:true}`, nothing removed) | Fixed (A3); watchdog probe asserts real 404 on second delete |
| VS-02 | Cross-org tenant leakage risk on virtual sensors (no org scoping; MIT id from create) | Fixed (A3); probe: viewer with different org cannot see foreign pin; API tests cover scoped list + create/delete |
| VS-03 | Satellite rows not labeled (probe couldn't distinguish real vs synthetic) | Fixed (A3): labels on every served row; tests assert both paths |
| VS-04 | Wind engine cached simulated forecasts; plume ran on `{3,180}` without real data | Fixed (A3): refusal with explicit reasons + honest-unavailability tests |
| VS-05 | feature-etl persisted synthetic vectors into labeled-but-degradable feature stock | Fixed (A3): skip + counter; tests |
| VS-06 | Trust engine fabricated constants into scores (0.5 cal, future timestamps, spatial 0.9/0.7 fixed credits, clamps missing) | Fixed (A1) + locked |
| VS-07 | ai-briefing 'physical' phantom confidence (~0.84 = historical birds) | Fixed (A2); regression test added |
| VS-08 | ai-copilot/public `?? 0.5|0.8` permissiveness | Fixed (A2) + probe assert null-symmetric display |
| VS-09 | `upsertSensorConfidence` wrote 0.5 defaults for missing evidence | Fixed (A2): NULL passthrough + read-path nulls |
| VS-10 | pern-ai `/v1/confidence` masked missing features as 0.0 inputs | Fixed (A5) 422 + tests |
| VS-11 | Frontend PM2.5 AQI table = pre-2024 (2012) breakpoints | Fixed (A4) EPA 2024 table + verified spot values + relay/parity fixtures + d3 30-check pass |
| VS-12 | CO unit: ppb (fleet) fed into ppm AQI table | Fixed (A4) + display conversions locked by tests |
| VS-13 | EHI air sub-index anchored to stale 35.4 Good band despite 2024 Good 9.0 | Fixed (A4): re-anchor 9.0; parity fixture updated & locked |
| VS-14 | vhi Rothfusz °F coefficients vs °C input (bad heat index math) | Fixed (A4) unit toggling + tests |
| VS-15 | `vat` misused RH inside wind term (BOM ATMIS formula wrong) | Fixed (A4): BOM 15.x ±0.33e_a (no RH term) + tests |
| VS-16 | prediction-engine fabricated trend values on empty windows | Fixed (A4): returns null; tests |
| VS-17 | Live-mode simulated MQTT mixed into real feeds | Fixed (A4): frontend filter; backend automation/alert skip; tests |
| VS-18 | getTrends compliance_rate fabricated when window empty | Fixed (A3): null + tests |
| VS-19 | device-simulator app / simulated-data tests silently turning real tables into simulation data on alerts | Fixed (A2): automation/alert prohibition on `simulated` provenance |

---

## C. Verification (actual counts, this pass)

| Suite | Command (run from repo subfolder) | Result |
|---|---|---|
| Backend vitest | `pern-backend: npx.cmd vitest run --config vitest.config.cjs` | **45 files / 600 tests passed** |
| Frontend vitest | `pern-frontend: npx.cmd vitest run` | **17 files / 180 tests passed** |
| Frontend typecheck | via `npm run build` (tsc --noEmit ⊂ build) | **0 errors** |
| Frontend build | `pern-frontend: npm run build` (vite build) | **Pass (45.7 s)** |
| pern-ai pytest | `pern-ai: .\.venv\Scripts\python.exe -m pytest tests -q` | **53 passed** |
| Integrity D3 | `node benchmark/integrity/d3_indices_integrity.js` | **30/30 checks ALL PASS** (2024 table) |
| Integrity D1 | `node benchmark/integrity/d1_ingestion_integrity.js` | **24/24 checks ALL PASS** |
| E2E served probe | see §D | **23/23 checks PASS** |

Run backend & frontend suites **sequentially** on this machine (parallel runs
are load-flaked), same discipline as R1.

---

## D. Served-pipeline probe (Phase I, live stack)

New tooling: `benchmark/integrity/vs_pipeline_probe.js` writing
`benchmark/integrity-results/vs_pipeline.json`. A backend instance was started
**in isolation** on :3001 with production-intent env
(`ENFORCE_AUTH=true`, `ENFORCE_DEVICE_AUTH=true`, `DEVICE_API_KEYS` set,
`PORT=3001`) on top of one's real Docker Postgres; the probe hits:

- 401 gates: unauthenticated `GET/POST /api/ehi-history`,
  `GET/POST /api/v3/virtual-sensors`, `GET /api/readings` → all 401.
- RBAC: viewer cannot `POST /api/v3/virtual-sensors` (403) nor write EHI (403);
  researcher **can** write EHI (200) — role semantics enforced server-side.
- EHI durability: written EHI `55.55 / Moderate` served by
  `GET /api/ehi-history` (exact value) and durable with `provenance:'derived'`.
- Virtual-sensor lifecycle (supervisor): create (201, id) → org-scoped list
  contains it → real delete (200 success) → second delete **404** → unknown-id
  delete **404**; viewer in a *different* org cannot list the foreign pin.
- Device-key ingest (`POST /api/v3/ingest`): wrong key 401; correct key 200
  `{accepted:1}`; durable `sensor_readings` row keeps declared
  `provenance:'forecast'` and exact values; injected undeclared key did **not**
  reach the service layer.
- Output: `benchmark/integrity-results/vs_pipeline.json` (all 23 checks).

**Post-probe cleanup:** 13 probe rows (8 users, 1 keep-pin, 2 EHI rows,
2 readings) were removed from the dev DB; probe users/pins/readings leave no
residue.

### Operational findings surfaced by the probe (not defects; documented)

1. **JWT-gate posture for keyless edge agents**: `authenticateToken` runs
   globally before device-key middleware (`PUBLIC_API_PATHS = ['/api/health']`),
   so under `ENFORCE_AUTH=true` a JWT-less edge agent cannot flush served
   readings even with a valid device key. Operators need a service JWT for
   edge flushes or must relax the gate for ingest paths. Disclosed in
   `DATA_PROVENANCE_AND_UNITS.md §11`; behavior intentionally left unchanged.
2. **Register limiter is 3/hour/IP (Redis-backed)**: probe reruns within the
   window reuse seeded users via login (probe logs a note when register is
   skipped 429/409).
3. Docker Desktop was not running when the E2E phase started; it was started
   manually, then `docker compose up -d postgres redis` (dev dependency for
   the live DB). Consider auto-start if you rely on this stack.

---

## E. Environment findings

- EPA 2024 PM2.5 breakpoints verified against the final rule text (89 FR 16202,
  effective 2024-05-06) and the official AQI calculator formula; see §A4 for
  the spot vectors, and `benchmark/integrity-results/d3_indices.json` +
  `d3_indices_post-rf4_20261023.json` for the machine check history note.
- Verification-email delivery (Mailtrap) not exercised here — keyless dev
  credentials returned SMTP 550 during probe email attempts; verifying
  SendGrid/Mailtrap remains the parallel stream's item (matches R-OST entries).
- Keyed external providers (WAQI, OpenAQ, FIRMS, CAMS, OpenRouter) remain
  **unverified in this pass** — same ownership as R1; honest-unavailability
  paths now exist everywhere they used to fabricate data.
- Playwright e2e suite was **not** re-executed in this pass (needs browser
  session + env matrix); the frontend is covered here by vitest (180),
  tsc/build, and the served backend probe. R1 recorded 8 passed / 1 skipped.

---

## F. Residual gaps (honest)

1. **No empirical field validation** for AQI/EHI/vhi/vat etc. — unchanged
   policy per `docs/audit/VIRTUAL_SENSOR_VALIDATION_PLAN.md`: math + reference
   parity + cross-runtime locks are software verification only; no scientific
   validity, no physical calibration claims.
2. **AQI exists client-side** only (canonical table in
   `pern-frontend/src/lib/epa-standards.ts`), declared in
   `benchmark/integrity-results/virtual-sensor-inventory.json`; server-side
   consumers reference the EHI `air` sub-index informed by the same 2024
   anchors. A backend-side canonical AQI table is a candidate follow-up.
3. **B4 gate behavioral change**: many low-evidence sources now legitimately
   display `—` (null confidence) instead of a number. Screenshots in R1
   showing numeric confidences now show null in those rows by design.
4. **Forecasting benchmark artifacts remain frozen** from
   `run_20261022T121409`; the D3 integrity result file is regenerated by the
   script's design and now carries a `regeneration_note` distinguishing the
   pre-R-F4 recorded generation (kept in the canonical run) from the current
   post-R-F4 state; a snapshot copy
   (`d3_indices_post-rf4_20261023.json`) preserves the post-fix evidence.
5. **Probe-created Docker Postgres/Redis containers** are running now (started
   for E2E); not auto-restarting after a host reboot.
6. **pern-edge/real CAMS/device API keys**, production DB migrations on a
   production-like snapshot, and WS/HTTP adapter transports were not re-exercised
   in this pass (unchanged from R1 posture; exposed via the honest
   unavailability paths instead).

---

## G. Artifacts

- Report: this file.
- Inventory (machine-readable, Phase B output):
  `benchmark/integrity-results/virtual-sensor-inventory.json`.
- E2E probe tooling + results:
  `benchmark/integrity/vs_pipeline_probe.js`,
  `benchmark/integrity-results/vs_pipeline.json`.
- Integrity checks: `benchmark/integrity/d3_indices_integrity.js` (2024 table +
  regeneration note), `benchmark/integrity/d1_ingestion_integrity.js`,
  `benchmark/integrity-results/*` outputs.
- Docs updated: `DATA_PROVENANCE_AND_UNITS.md` (§3 trust engine, §10 AQI,
  new §11 virtual-sensor pipeline), `PREDICTION_METHODS.md` (§5 honesty table
  row for virtual-sensor derived predictions),
  `docs/audit/KNOWN_DEFECTS_AND_RISKS.md` (dated applied-status hints for the
  R2 cluster), `CHANGELOG.md` (Unreleased entry).
- Frozen (untouched): `benchmark/benchmark-results/run_20261022T121409/**`,
  `benchmark/PROTOCOL.md`, `benchmark/EXECUTIVE_SUMMARY.md`,
  `benchmark/report.md` (canonical run record; historical D3 narrative intact),
  `AUDIT_REPORT.md`, `REMEDIATION_REPORT.md`.
- **Nothing committed** — release/commit decisions rest with the user, as in
  R1. No fabricated success is claimed anywhere in this remediation.
