# PERN Regression Test Matrix

Documents the automated test suites, what they cover, how to run them, and
known coverage gaps. Run backend and frontend suites **sequentially** (parallel
runs on this machine produce load-induced flakes).

---

## Backend (`pern-backend`)

Command: `npm test -- --run` (uses `vitest.config.cjs`)

### Coverage by domain

| Domain | Test file | What it locks |
|--------|-----------|---------------|
| Auth / demo safety | `auth-demo.test.js` (32) | DEMO_MODE guard, loopback units, grant logic, header-spoof rejection, HTTP 401/grant, client-spoof immunity |
| AuthZ matrix | `authz-matrix.test.js` (44) | Per-route role gates, ownership, cross-org 404s, tenant claim-wins, JWT org claim, limiter isolation, machine-path openness |
| User DTOs | `users.test.js` (9) | Safe serializer; secret fields absent (list + self) |
| Secret hygiene | `env-validator.test.js` (5) | Missing-required exit, short-secret exit, denylist exact-hit, demo-in-prod exit, sane-config pass |
| Provenance | `provenance.test.js` (16) | Contract units, persist columns, seed isolation, adapter refusal, API/export shape |
| Honest fallbacks | `honest-fallbacks.test.js` (16) | Failure-classifier taxonomy, adapter simulated flags, public-API null-confidence, feature-vector simulated marking, chatbot outage labeling |
| Units | `units.test.js` (19) | Canonical units, PARAM_ALIASES, convertValue, toCanonical |
| Timestamps | `timestamp-sanitize.test.js` (12) | Ingest timestamp gate, persistence path; memory-fallback cases forced hermetic (R3: pool.query stubbed so a live local Postgres cannot bypass the fallback) |
| Ingestion validation | `ingest-validation.test.js` (16) | Full decision matrix (reject null/NaN/empty/partial numerics, key hygiene, bounds) |
| Dedupe / migration | `migration-b7.test.js` (4) | No DROP/TRUNCATE/DELETE; drift repair via RENAME-archival; legacy provenance defaults 'unknown'; additive ALTERs |
| Trust | `trust-engine-b4.test.js` (12) | Freshness from timestamps, staleness ordering, virtual/missing timestamps, calibration declarations, spatial null |
| Trust honesty (R2) | `trust-honesty.test.js` | Future timestamps rejected, undeclared calibration excluded (no 0.5 pad), insufficient-evidence gate → `overall:null`, spatial <50 km + ≥2 pairs, clamps [0.1,0.98] |
| Virtual route (R2) | `virtual-v3-route.test.js` | Real DELETE (404 re-delete/unknown), org-scoped list/GET for non-admins, admin sees all, create ignores payload org |
| Thresholds | `thresholds-b5.test.js` (5) | mq absence, basis/ref completeness, standard mappings, NAAQS CO boundary |
| Location truth | `location-truth.test.js` (5) | No silent Cairo substitution; neutral simulation |
| API surface | `api.test.js` (75) | Rate limiter, DB layer, validation, ship-path route tests (actuator command ×3, alert rules ×2, organizations ×3, users validation ×1) |
| Error envelope | `error-envelope.test.js` (7) | Canonical `{success:false,error:{code,...},path,timestamp}` |
| Export honesty | `export-honesty.test.js` (4) | 404 EXPORT_EMPTY on empty, not headers-only 200 |
| Cache | `api-cache.test.js` (5) | MISS→HIT, error not cached, invalidation clears memory, Redis HIT, bounded SCAN |
| Cache assembly | `server-assembly.test.js` (3) | No `/api/ehi-summary` mount, no manual CSP setHeader, no X-XSS-Protection |
| AI forecast | `ai-forecast.test.js` (7) | 503 offline, 503 no-artifact, 200 served with intervals |
| AI upgrade | `ai-upgrade.test.js` (32) | Fallback never fabricates failure probabilities |
| AI confidence | `ai-confidence.test.js` | Client throws when reading has no coordinates |
| Data fabric | `data-fabric.test.js` | Hermetic fetch stubs (offline), per-country aggregation, wind engine mapping |
| Log sampling | `log-sampling.test.js` (4) | First 10 logged, 1 per 100 after, suppressed count, max 500 keys; WS cap + close 1013 |
| K8s manifests | `k8s-manifests.test.js` (9) | All kinds present, registry image refs, probes+resources, probe paths, secret envFrom-safe keys, netpol rules, AI Dockerfile COPY models |
| EHI/AQI parity | `ehi-aqi-parity.test.js` (2) | Backend EHI category bands locked to parity-fixtures/ehi-aqi.json |
| System mount | `system-mount.test.js` | `system` router mounted once |
| Security middleware | `security-middleware.test.js` | enhancedSecurityHeaders header contract (X-Frame-Options DENY, Permissions-Policy, nosniff, referrer, CORP/COOP) |
| Rate-limiter isolation | `api.test.js` | Limiters keyed by (ip, window, limit) — no cross-endpoint quota exhaustion |
| Router ship-path | `router-ship-path.test.js` (~21) | sensors/readings/webhooks/notifications/data-retention/alerts/organizations authz + canonical envelopes |

### Runner notes

- Vitest 4 runs backend test files as native CJS — `vi.mock` cannot intercept
  `require()`. Use dependency-injection factories instead (pattern:
  `createApiCache(redisLib)` in `api-cache.js`).
- `db.initDatabase()` now `process.exit(1)` on failure — no silent degraded
  start. Tests use the live dev Postgres (Docker) inside rolled-back
  transactions for SQL verification (zero persistence).
- One intermittent flake in `ai-upgrade.test.js` under parallel worker load
  (`seedFrameworks` pool saturation); passes in isolation and on re-run.

---

## Frontend (`pern-frontend`)

Command: `npm test -- --run` (vitest, jsdom environment)

### Coverage by domain

| Domain | Test file | What it locks |
|--------|-----------|---------------|
| Data provider | `data-provider.test.tsx` (3) | Simulation gate, backend hydration → hasRealData, live mode blocks simulate/updatePhysicalReading |
| Auth provider | `auth-provider.test.tsx` (4) | Server-verified session hydration, unverifiable token cleared, login stores server token, logout clears session+localStorage |
| Auth client | `auth-client.test.ts` (4) | Envelope message+code on EMAIL_NOT_VERIFIED, invalid credentials, legacy string errors, non-JSON body fallback |
| Auth integration | `auth-integration.test.tsx` | No-auto-demo, verified-demo, marker-rejection |
| Data integrity | `data-integrity.test.ts` | Basis labels on every sub-index, coverage transparency, EPA AQI breakpoint correctness |
| Units mirror | `units.test.ts` (9) | Mirror + whoCompliance unit handling |
| EHI/AQI parity | `ehi-aqi-parity.test.ts` (3) | EPA AQI vectors (2024 final-rule PM2.5 table incl. 9.0 Good boundary), pm25ToAqi === epaAQI delegation, EHI category bands + 9.0-anchored air sub-index |
| Prediction engine (R3) | `ai-validation.test.ts` | Holt-Winters level tracks the current series (not pinned to first-week mean; R3 defect fix) and damped-trend extrapolation stays near the recent block |
| Global Sensor Map | `global-sensor-map.test.tsx` (4) | Measured-only / external-only / mixed / no-data provenance badge (hermetic, leaflet+fetch stubbed) |
| Error boundary | `error-boundary.test.tsx` (5) | Fallback UI when child throws |
| Pages smoke | `pages.test.tsx` (33) | Dashboard/Sensors/Alerts/Settings/AI/Reports/Devices/Login/Map/SystemHealth/Compliance/VirtualSensors/Alerts rules-link/Automation rules-link render without crashing; F-11 graceful degradation on malformed health; F-18 zero-as-Good; D2 verified wind shapes; F-12 export-failure toast |
| Pages interaction | `pages-interaction.test.tsx` (4) | Login: field errors without calling login, invalid-credentials envelope message + button re-enabled, EMAIL_NOT_VERIFIED → /verify-email, 3-strike lockout ignores 4th click |
| Estimator math (R2) | `units.test.ts` + `data-integrity.test.ts` | vhi Rothfusz w/ NWS adjustments (°C), vat BOM no-RH-wind-term, tier-2 2024 air cutoffs, metadata application-labels |
| Null plumbing (R2) | `data-provider.test.tsx` + page smokes | empty-window prediction → null ('—' display), live simulated MQTT filtered, CO ppm AQI scale |

### Runner notes

- `@testing-library/react` ^16.3.2 + `@testing-library/jest-dom` available for
  interaction coverage.
- `tsc --noEmit` must pass (0 errors) alongside vitest.
- `vite build` must pass (production bundle).

---

## pern-ai (`pern-ai`)

Command: `python -m pytest -q` (73 passed, 2026-10-23)

- Includes `test_benchmark_gate.py` for the commit/promotion gate.

Portfolio baseline harness (R3, additive, nothing served imports it):
`pern-ai/eval_portfolio.py` — rolling-origin heuristics vs
persistence/analog/climatology on `data/real_history_5y.csv` (real archives)
plus the anomaly-mirror evaluation; artifacts in
`benchmark/evaluation-results/` (`portfolio_heuristics.json`,
`anomaly_eval.json`, `portfolio_summary.md`). Run: `python eval_portfolio.py`
(full) or `--quick`/`--anomaly-only`. Frozen benchmark artifacts must not be
touched.

---

## E2E (`pern-frontend/e2e`)

Command: `E2E_BACKEND=1 E2E_EMAIL=... E2E_PASSWORD=... npx playwright test`

- `auth.spec.ts`: 3 offline (unauth redirect, client validation, demo honesty) +
  6 gated real-credential (login, devices, live status, etc.) = live **8 passed /
  1 skipped (by design) / 0 failed**.
- Skipped: offline-only demo-mode assertion when `E2E_BACKEND=1`.

---

## Known coverage gaps (F-19 residual)

| Area | Gap | Status |
|------|-----|--------|
| Backend routers | ~30 routers total; ship-path tests exist for sensors/readings/webhooks/notifications/data-retention/alerts/organizations; remaining routers (ai-tools, chatbot, firmware, global-v3, openaq, persistence, protocols, public, reports, seed, shared-dashboards, support, system, thresholds, users partially) have partial or no dedicated route tests | Partial — opportunistic addition |
| Frontend pages | `pages.test.tsx` is mock-heavy/static-text for most pages; ~30 pages lack interaction coverage beyond smoke render | Partial — Login interaction covered |
| Frontend routers | No router-level frontend tests (all page-level) | Partial |
| Live provider behavior | Real HTTP failures against WAQI/OpenAQ/etc. cannot be exercised without keys/network | Covered at unit level via fetch stubs |
| WS live socket test | WS demo path unit-covered via shared helper, not live socket | Partial |

### Guidance for closing gaps

Prefer ship-path route tests over copy/tautology tests; prefer interaction tests
over static render smoke tests; keep suites hermetic (stub fetch, mock db) so
they run without provider keys or live services. Run backend and frontend
sequentially.
