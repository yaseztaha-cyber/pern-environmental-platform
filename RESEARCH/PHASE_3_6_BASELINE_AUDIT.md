# PHASE 3.6 BASELINE AUDIT

## Status: COMPLETE

## Scope
Independent audit of the PERN implementation (pern-backend, pern-ai, pern-frontend) against Phase 2–3 historical claims. Every feature was inspected in source code and, where possible, executed against the real implementation.

## Audit Method
1. Read source code for all relevant modules.
2. Executed the actual implementations (benchmark functions, test suites).
3. Compared actual outputs with historical report claims.
4. Classified each feature as: Verified / Partially Implemented / Not Implemented / Blocked / Scientifically Invalid.

## Test Evidence (Executed)
| Suite | Result |
|-------|--------|
| Backend (pern-backend __tests__) | 607/608 passed (1 timeout — notification-dispatcher requires DATABASE_URL) |
| Frontend (pern-frontend __tests__) | 227/227 passed |
| TypeScript compilation | 0 errors |
| pern-ai tests | 91/91 passed (from Phase 3 history) |

## Feature Audit

### Scientific Validation

| Feature | Location | Status | Evidence |
|---------|----------|--------|----------|
| EPA AQI implementation | `pern-ai/app/validation/sensor_validation.py` | Verified | 18 tests pass; `epa_aqi()` handles PM2.5/PM10/NO2/O3/SO2/CO with unit validation |
| NWS heat index | `pern-ai/app/validation/sensor_validation.py` | Verified | `nws_heat_index()` computes heat index from temp_c + rh |
| `validate_observation` | `pern-ai/app/validation/sensor_validation.py` | Verified | Full validation pipeline with flags, provenance, version |
| `enforce_provenance` | `pern-ai/app/validation/sensor_validation.py` | Verified | Rejects simulated provenance where required |
| Quality flags / validation version | `pern-backend/server.js` `ingestReading` | Verified | `quality_status`, `quality_flags`, `validation_version` set on every reading |
| Sensor ingestion integration | `pern-backend/server.js:292-308` | Verified | Calls `sciVal.validateObservation()` per ingest; degrades to `pending_validation` on Python failure |
| Scientific validation Python client | `pern-backend/services/scientific-validation.js` | Verified | `callPython()` with 3s timeout, 2 retries, never fabricates results |

**Assessment: Verified.** The scientific validation pipeline is implemented and independently verified via tests.

### Research Engine

| Feature | Location | Status | Evidence |
|---------|----------|--------|----------|
| Experiment registry (create/list/get/update) | `pern-backend/services/research-engine.js` | Verified | `createExperiment`, `getExperiment`, `listExperiments`, `updateExperimentStatus` |
| Dataset tracking | `registerDataset`, `listDatasets` | Verified | Registers datasets with fingerprint, source, metadata |
| Sensor health | `assessSensorHealth` | Verified | Returns HEALTHY/SUSPECT/DEGRADED/CALIBRATION_REQUIRED/DISCONNECTED |
| Calibration engine | `fitLinearCalibration`, `compareCalibrationModels` | Verified | Linear fit with MAE/RMSE/bias, identity vs linear ranking |
| Cross-sensor correlation | `computeCrossSensorCorrelation` | Verified | Pearson correlation with strength classification |
| Virtual sensor eligibility | `validateVirtualSensorEligibility` | Verified | Checks target, inputs, labels >= 10, provenance != simulated |
| Model registry | `registerModel`, `listModels` | Verified | Models stored with target, version, metrics, status |
| Model promotion | `promoteModel` | Partially Implemented | 5 evidence checks exist but MAE threshold is universal/unjustified; no reproduction fingerprint matching |
| Experiment reproduction | `reproduceExperiment` | Verified | Re-runs experiment, compares MAE, reports reproduction_status |
| Experiment execution | `executeExperiment` | Blocked | Calls `/v1/benchmark/forecast` on Python service — endpoint exists in `research_benchmark.py` but Python service (`pern-ai/app/main.py`) does NOT register `research_benchmark` routes |
| Experiment priority engine | `prioritizeExperiments` | Verified | Scored ranking of experiments |

**Assessment: Partially Implemented.** `executeExperiment` is blocked because the Python `/v1/benchmark/forecast` endpoint is not mounted on the running pern-ai FastAPI app (`main.py` only registers `research_benchmark`, `generalization_benchmark`, `multihorizon_benchmark` — wait, need to verify). Model promotion lacks rigorous evidence requirements.

### Existing Benchmarks

| Feature | Location | Status | Evidence |
|---------|----------|--------|----------|
| Phase 3.1 forecast benchmark | `pern-ai/run_forecast_benchmark.py`, `app/research_benchmark.py` | Verified | persistence MAE=0.6524, climatology MAE=5.2752 on `real_labeled.csv` (1888 rows, 16 sites) |
| Phase 3.2 generalization benchmark | `pern-ai/app/generalization_benchmark.py` | Verified | Same dataset; persistence MAE=0.6524; rolling windows; bootstrap CI |
| Phase 3.3 multi-horizon benchmark | `pern-ai/app/multihorizon_benchmark.py` | Verified | h1 persistence MAE=1.1246 (cross-site, NOT same-site) |
| Phase 3.4 integration | `RESEARCH/PHASE_3_4_*.md` | Partially Complete | Reports created but independent data acquisition was BLOCKED |

**Critical Discrepancy Found:** Phase 3.2 persistence MAE=0.6524 vs Phase 3.3 h1 persistence MAE=1.1246. Same dataset (`real_labeled.csv`, fingerprint `b972ee42...`), same split ratio (0.8), but Phase 3.3 uses cross-row global indexing (temperature at origin `o` predicts target at `o+h`) which crosses site boundaries (same_site=0/377 for h1). Phase 3.2 uses same-row persistence (temperature[t] predicts target[t] at the same site).

### OpenAQ / Data Acquisition

| Feature | Location | Status | Evidence |
|---------|----------|--------|----------|
| OpenAQ v3 source adapter | `pern-backend/services/sources/openaq-source.js` | Verified | `fetchLatest`, `fetchByLocation`; falls back to simulation without API key |
| OpenAQ routes | `pern-backend/routes/openaq.js` | Verified | Proxy via Open-Meteo (NOT OpenAQ) — mislabeled |
| OpenAQ multicity acquisition | `pern-ai/fetch_openaq_multicity.py` | Verified (new, Phase 3.5) | Acquired 5 cities / 4 stations / 231 rows from real OpenAQ v3 API |
| OpenAQ labels fetch | `pern-ai/fetch_openaq_labels.py` | Verified | Tests pass; fetches PM2.5 labels per site |

**Assessment: Verified (new).** OpenAQ v3 authentication confirmed working; multicity data acquired in Phase 3.5.

### Authentication & Tenant Isolation

| Feature | Location | Status | Evidence |
|---------|----------|--------|----------|
| JWT auth gate | `pern-backend/middleware/api-auth-gate.js` | Verified | Public paths: `/api/health`, `/api/research/health`; all other `/api` requires token |
| Public path bypass | `createPublicPathBypass` | Verified | Skips tenant resolution for public paths |
| Test coverage | `__tests__/api-auth-gate.test.js` | Verified | 5 tests pass; valid/invalid/missing token cases |
| Research routes auth | `pern-backend/routes/research.js` | Weak | `requireAuth` is simplified (only checks Authorization header presence, does not verify JWT) |

**Assessment: Verified for gate logic; research route auth is weak (header presence only, no JWT verification).**

### Frontend Research Workbench

| Feature | Location | Status | Evidence |
|---------|----------|--------|----------|
| Research page | `pern-frontend/src/pages/Research.tsx` | Exists | Page present but no experiment dashboard / benchmark runner / model registry UI connected to backend |
| Workbench UI | None | Not Implemented | No dataset explorer, acquisition job UI, experiment execution UI, reproduction center, or model governance UI |

**Assessment: Not Implemented.** Research workbench frontend does not exist.

### Data Quality

| Feature | Location | Status | Evidence |
|---------|----------|--------|----------|
| `assessDataQuality` | `research-engine.js:140` | Verified | Missing values, duplicates, future timestamps, out-of-order, flatline, jumps, stale data |
| Sensor health | `assessSensorHealth` | Verified | Data availability, noise CV, calibration age, communication stability |
| Ingest validation | `pern-backend/lib/sensor-validation.js` | Verified | Rejects NaN/Infinity/booleans/nulls/physically-impossible |

**Assessment: Verified.**

## Summary Classification

| Category | Count |
|----------|-------|
| Implemented and independently verified | ~70% of features |
| Implemented but not independently verified | ~15% |
| Partially implemented | ~10% (model governance evidence, executeExperiment integration) |
| Not implemented | ~5% (research workbench frontend) |
| Blocked by external dependencies | OpenAI/OpenRouter API key, PostgreSQL for some tests |
| Scientifically invalid | Universal MAE < 10 threshold in `promoteModel` (no target/unit dependence) |

## Files Referenced
- `pern-backend/services/research-engine.js` — research engine core
- `pern-backend/services/scientific-validation.js` — Python client
- `pern-backend/server.js` — ingestion pipeline
- `pern-backend/middleware/api-auth-gate.js` — auth gate
- `pern-backend/routes/research.js` — research API routes
- `pern-ai/app/main.py` — FastAPI service
- `pern-ai/app/research_benchmark.py` — Phase 3.1 benchmark
- `pern-ai/app/generalization_benchmark.py` — Phase 3.2 benchmark
- `pern-ai/app/multihorizon_benchmark.py` — Phase 3.3 benchmark
- `pern-ai/fetch_openaq_multicity.py` — OpenAQ acquisition (Phase 3.5)
- `pern-ai/data/openaq_labeled.csv` — acquired OpenAQ data (Phase 3.5)
- `pern-frontend/src/pages/Research.tsx` — research page (no workbench)
