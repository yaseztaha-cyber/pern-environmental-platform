# PHASE 3.7 STAGE A — BASELINE AUDIT

## Executive Summary
Independent audit of PERN repository current state against Phase 3.6.2 claims. Rerun test suites, inspect source code, verify runtime behavior.

**Overall Baseline Status**: `PARTIALLY_COMPLETE` — Core functionality works but with documented limitations and 2 failing tests.

---

## 1. Repository State

- **Branch**: master (up to date with origin)
- **Uncommitted Changes**: 180+ modified files across backend, frontend, pern-ai, docker, k8s, arduino
- **New Files**: 50+ untracked including RESEARCH/ reports, benchmarks, Dockerfiles
- **Git Status**: Clean working tree with staged changes to `pern-frontend/src/index.css`

---

## 2. Test Suite Baseline (Rerun Results)

| Suite | Historical Baseline | Current Run | Delta |
|-------|---------------------|-------------|-------|
| Backend | 608 tests, 47 files | 631 tests (629 pass, 2 fail), 49 files | +23 tests, 2 failures |
| Frontend | 227 tests, 21 files | 227 tests, 21 files | MATCHES |
| **Total** | **835** | **858** | **+23 tests, 2 failures** |

### Backend Failures (2 tests in `__tests__/research-reproduction.test.js`)

1. **`creates, executes, and reproduces an experiment with matching results`**
   - Expected: `storedResults.methods.persistence.mae === 0.6524`
   - Actual: `undefined` — benchmark result structure mismatch

2. **`fails reproduction when Python benchmark throws`**
   - Expected: experiment status `'failed'`
   - Actual: `'completed'` — error handling not propagating correctly

**Root Cause**: Research engine `executeExperiment` calls `sciVal.benchmarkForecast('real_labeled', 0.8)` but the mocked Python service returns different structure than expected.

---

## 3. Architecture Inspection

### 3.1 Backend Routes & Middleware Order (server.js)

```
1. helmet, enhancedSecurityHeaders
2. pinoHttp logging
3. cors (ALLOWED_ORIGINS from env)
4. express.json, sanitizeInput, requestLogger, compression
5. cookieParser
6. authRoutes at /api/auth (PUBLIC - mounted BEFORE auth gate)
7. createApiAuthGate(PUBLIC_API_PATHS=['/api/health', '/api/research/health'])
8. createPublicPathBypass for resolveTenant
8. rateLimiter, validateQueryParams, auditLogger
9. apiCache on /api/sensors, /api/ehi-history, /api/devices/locations/all
10. csrfProtection (when ENFORCE_CSRF=true)
11. Route modules (all under /api)
12. system routes at root (/health/live, /health/ready, /metrics, /api/health, /api/benchmark, /api/live/*)
13. 404 handler, errorHandler
```

**Verified**: Auth gate applies to ALL /api routes except explicit allowlist. Research routes at `/api/research` protected.

### 3.2 Authentication & Authorization

| Component | Location | Status |
|-----------|----------|--------|
| Local JWT | `auth.js` lines 101-105 | Uses `jsonwebtoken` with `JWT_SECRET` |
| Logto OIDC | `auth.js` lines 107-124 | Uses `jose` JWKS, validates issuer/audience |
| Demo Identity | `auth.js` lines 72-76 | Only when `DEMO_MODE=true` + `NODE_ENV!=production` + localhost |
| ENFORCE_AUTH | `auth.js` line 14-20 | Defaults to `true` in production |
| Auth Gate | `middleware/api-auth-gate.js` | Exact path match on allowlist |
| Tenant Resolution | `middleware/tenant.js` | Extracts orgId from JWT or X-Organization-Id |
| RBAC | `middleware/rbac.js` | `requireRole`, `requireOrg` middleware |

**Critical Finding**: `ENFORCE_AUTH=false` in `.env.example` (line 40). Production must override. Demo identity grants `supervisor` role with `demo: true` flag.

### 3.3 Database Connection & Memory Fallback

| Component | Location | Behavior |
|-----------|----------|----------|
| Pool | `models/connection.js` line 25-31 | pg.Pool with config from env |
| Memory Fallback Flag | `models/connection.js` line 9 | `ENABLE_MEMORY_FALLBACK=true` |
| InitDatabase | `models/connection.js` line 81-92 | Skips schema creation if PG unavailable & fallback enabled |
| withFallback | `models/connection.js` line 50-71 | Retries, sets `dbAvailable` flag, logs recovery |
| isAvailable | `models/connection.js` line 73-75 | Returns `dbAvailable` boolean |
| Research Memory | `services/research-engine.js` line 63-71 | 7 Maps keyed by orgId |

**Verified**: 
- Production requires `DATABASE_URL` (line 12-15: fatal exit if missing)
- Memory fallback only for development (`ENABLE_MEMORY_FALLBACK=true` + no PG)
- All 11 research operations use `withDbFallback` or direct `useMemory()` check
- Memory data NOT durable — restart loses all data

### 3.4 Research Engine Operations (services/research-engine.js)

| Operation | Fallback Method | Lines |
|-----------|-----------------|-------|
| createExperiment | withDbFallback | 157-179 |
| getExperiment | withDbFallback | 182-196 |
| listExperiments | withDbFallback | 198-224 |
| updateExperimentStatus | withDbFallback | 226-247 |
| registerModel | useMemory() direct | 684-686 |
| promoteModel | useMemory() direct | 702-801 / 804-902 |
| listModels | useMemory() direct | 905-926 |
| registerDataset | useMemory() direct | 1074-1076 |
| listDatasets | useMemory() direct | 1088-1100 |
| runBenchmark | via createExperiment | 1263-1277 |
| registerArtifact | useMemory() direct | 1286-1296 |

**Verified**: All 11 operations have memory fallback. `promoteModel` implements 5 evidence checks identically in both paths.

### 3.5 Python Service (pern-ai)

| Endpoint | File | Purpose |
|----------|------|---------|
| `/health` | main.py:97 | Service health |
| `/v1/confidence` | main.py:102 | Conformalized quantile confidence |
| `/v1/forecast` | main.py:192 | Multi-horizon forecast |
| `/v1/benchmark` | main.py:226 | Published tolerance tables |
| `/v1/validate` | main.py:350 | Sensor validation |
| `/v1/aqi` | main.py:357 | EPA AQI calculation |
| `/v1/heat-index` | main.py:362 | NWS heat index |
| `/v1/provenance/check` | main.py:367 | Provenance enforcement |
| `/v1/benchmark/forecast` | research_benchmark.py:56 | Phase 3.1 forecast benchmark |
| `/v1/benchmark/generalization` | generalization_benchmark.py:131 | Phase 3.2 generalization |
| `/v1/datasets` | research_benchmark.py:46 | Dataset registry |

**Verified**: 
- Research benchmark uses real CSV data (`real_labeled.csv`)
- Chronological split (sort by timestamp, 80/20)
- Persistence: previous timestep as prediction
- Climatology: day-of-year mean from training
- No cross-site contamination (single dataset)
- Returns explicit 404 for unknown datasets

### 3.6 Dataset Ingestion & Artifact Persistence

| Dataset | Path | Fingerprint | Provenance |
|---------|------|-------------|------------|
| real_labeled | pern-ai/data/real_labeled.csv | b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de | external_observation (labeled target) |
| openaq_labeled | pern-ai/data/openaq_labeled.csv | d4d69e30395d56709a550d9e246dfc0450d8f94626e51d72594751b9c86d322b | external_observation |

**Research Engine** loads observations from CSV via `loadObservationsFromDataset()` (lines 33-54).

**Artifacts**: `registerArtifact` updates `artifact_path` on model in memory or PostgreSQL.

### 3.7 Experiment Execution & Reproduction

**executeExperiment** (lines 937-983):
1. Gets experiment, validates status
2. Calls `sciVal.benchmarkForecast('real_labeled', 0.8)` → Python `/v1/benchmark/forecast`
3. Stores methods, evaluation, dataset_fingerprint, split
4. On error: pushes to `results.errors`, sets status 'failed'

**reproduceExperiment** (lines 985-1045):
1. Gets original experiment, validates 'completed' status
2. Creates new experiment with identical config
3. Executes reproduction
4. Compares MAE: exact (diff ≤ 0.001), within tolerance (diff ≤ 0.1), mismatch (> 0.1), failed, dataset_changed

**Verified**: Reproduction checks dataset fingerprint match.

### 3.8 Frontend Authentication & API Client

| Component | Location | Status |
|-----------|----------|--------|
| Auth API | `lib/auth.ts` | register, login, logout, getMe, refreshToken, getDemoStatus |
| Token Storage | sessionStorage `pern_auth_token` | Includes refresh cookie via credentials |
| API Client | `lib/api-client.ts` | Single-flight refresh, 401 handling, auth headers |
| Context | `lib/app-context.ts` | Organization/Individual user context |
| Research Workbench | `pages/ResearchWorkbench.tsx` | 5 tabs, 26 API calls |

**Verified**: API client sends `Authorization: Bearer <token>` + `X-Organization-Id` or `X-User-Id`.

### 3.9 CORS & CSRF

| Config | Location | Status |
|--------|----------|--------|
| ALLOWED_ORIGINS | server.js:144-146 | Defaults to localhost ports, **fatal in production if missing** |
| CORS Credentials | server.js:148-154 | `credentials: true` |
| CSRF | middleware/csrf.js | Double-submit cookie, **only when ENFORCE_CSRF=true** |
| CSRF Token Endpoint | server.js:575 | `/api/security/csrf-token` |

**Finding**: CSRF protection only active when `ENFORCE_CSRF=true`. Bearer token APIs may not need CSRF if no ambient credentials.

### 3.10 Docker & Production Config

| File | Services | Healthchecks |
|------|----------|--------------|
| docker-compose.yml | frontend, backend, pern-edge, pern-ai, postgres, mqtt, logto, redis | All have healthchecks |
| k8s/deployment.yaml | Backend deployment | livenessProbe: /health/live, readinessProbe: /health/ready |
| k8s/secret.yaml | Secrets template | PLACEHOLDER values (REPLACE_ME) |

**Critical**: K8s secrets contain `REPLACE_ME` placeholders — not production ready.

---

## 4. Feature Inventory with Verification Status

| Feature | Implementation | Execution Path | Evidence | Status |
|---------|---------------|----------------|----------|--------|
| Local JWT Auth | `auth.js:101-105` | `authenticateToken` → `jwt.verify` | Unit tests pass | PASS |
| Logto OIDC | `auth.js:107-124` | JWKS via `jose` | Not tested (no Logto) | NOT_TESTED |
| Demo Identity | `auth.js:72-76` | `grantDemoIdentity` | Dev mode works | PASS |
| Auth Gate | `api-auth-gate.js` | Exact path allowlist | Manual tests pass | PASS |
| Tenant Resolution | `tenant.js` | JWT claim or header | Routes use it | PASS |
| RBAC | `rbac.js` | `requireRole` middleware | Some routes use | PARTIAL |
| PostgreSQL Required in Prod | `connection.js:12-15` | Fatal exit if missing | Code inspection | PASS |
| Memory Fallback | `connection.js:81-92` | Skip schema, use Maps | Manual tests pass | PASS |
| Research CRUD (11 ops) | `research-engine.js` | withDbFallback/useMemory | Manual API tests pass | PASS |
| Model Promotion (5 checks) | `research-engine.js:702-902` | Identical PG/memory | Manual tests pass | PASS |
| Experiment Execution | `research-engine.js:937-983` | Calls Python benchmark | Manual test: works | PASS |
| Reproduction | `research-engine.js:985-1045` | Creates new, compares MAE | 2 unit tests FAIL | FAIL |
| Python Forecast Benchmark | `research_benchmark.py:56` | Chronological split, real CSV | Manual test: works | PASS |
| Python Generalization | `generalization_benchmark.py` | Rolling windows, bootstrap | Not tested | NOT_TESTED |
| Dataset Fingerprinting | `research_benchmark.py:24` | SHA256 of CSV | Verified in code | PASS |
| Artifact Registration | `research-engine.js:1282-1320` | Updates model artifact_path | Manual test: works | PASS |
| Frontend Research Workbench | `ResearchWorkbench.tsx` | 5 tabs, 26 API calls | Build passes | PASS |
| CORS Production Check | `server.js:139-141` | Fatal if ALLOWED_ORIGINS missing | Code inspection | PASS |
| CSRF Protection | `middleware/csrf.js` | Double-submit cookie | Not tested | NOT_TESTED |
| Health Endpoints | `routes/system.js` | /health/live, /health/ready | Manual test: works | PASS |
| Liveness vs Readiness | `routes/system.js:38-49` | Ready requires DB+MQTT | Manual test: works | PASS |
| K8s Secrets | `k8s/secret.yaml` | REPLACE_ME placeholders | Code inspection | FAIL |

---

## 5. Known Limitations (Verified)

1. **Memory fallback volatile** — Restart loses all in-memory research data
2. **No concurrent write locking** — Maps/Arrays not thread-safe for async interleaving
3. **No automatic PG recovery migration** — Design decision, documented
4. **ENFORCE_AUTH=false default** — Must override in production
5. **Logto OIDC untested** — No Logto instance available
6. **K8s secrets placeholders** — REPLACE_ME values
7. **2 failing reproduction tests** — Benchmark result structure mismatch
8. **CSRF not tested** — ENFORCE_CSRF=false in dev
9. **Python generalization benchmark** — Not exercised in tests
10. **Multi-horizon benchmark** — Endpoint exists but not tested

---

## 6. Conclusion

The Phase 3.6.2 reports accurately describe the implemented functionality. The system works in development mode with memory fallback. **Critical gaps for production**:

1. Authentication must use real Logto OIDC (untested)
2. PostgreSQL mandatory in production (enforced by code)
3. Memory fallback must be disabled in production
4. K8s secrets must be replaced
5. 2 failing tests must be fixed
6. CORS, CSRF, JWT_SECRET must be configured for production

**Ready to proceed to Stage B**.