# PHASE 3 RESEARCH ENGINE AUDIT

## Audit Date: 2026-11-08
## Commit: 99c4f7f64d0938afb35c8ccfccae9a191fe85893

## 1. Research Engine Functions Audit

### Experiment Registry
| Function | Real Logic | DB Persist | Validation | Tenant Isolation | Status |
|----------|-----------|------------|------------|------------------|--------|
| createExperiment | ✅ Yes | ✅ Yes | ⚠️ Partial (no input validation) | ✅ Yes (org_id filter) | IMPLEMENTED |
| getExperiment | ✅ Yes | ✅ Yes | N/A | ✅ Yes | IMPLEMENTED |
| listExperiments | ✅ Yes | ✅ Yes | N/A | ✅ Yes | IMPLEMENTED |
| updateExperimentStatus | ✅ Yes | ✅ Yes | N/A | ✅ Yes | IMPLEMENTED |
| checkExperimentEligibility | ✅ Yes | ❌ No (stateless) | ✅ Yes | N/A | IMPLEMENTED |

### Data Quality
| Function | Real Logic | DB Persist | Validation | Tenant Isolation | Status |
|----------|-----------|------------|------------|------------------|--------|
| assessDataQuality | ✅ Yes (real calculations) | ❌ No | ✅ Yes | N/A (stateless) | IMPLEMENTED |
| assessSensorHealth | ✅ Yes | ❌ No | ✅ Yes | N/A (stateless) | IMPLEMENTED |

### Calibration
| Function | Real Logic | DB Persist | Validation | Tenant Isolation | Status |
|----------|-----------|------------|------------|------------------|--------|
| fitLinearCalibration | ✅ Yes (least squares) | ❌ No | ⚠️ Partial (min 2 samples) | N/A (stateless) | IMPLEMENTED |
| compareCalibrationModels | ✅ Yes (identity vs linear) | ❌ No | ⚠️ Partial | N/A (stateless) | IMPLEMENTED |

### Virtual Sensors
| Function | Real Logic | DB Persist | Validation | Tenant Isolation | Status |
|----------|-----------|------------|------------|------------------|--------|
| validateVirtualSensorEligibility | ✅ Yes | ❌ No | ✅ Yes | N/A (stateless) | IMPLEMENTED |
| VIRTUAL_SENSOR_TYPES | ✅ Yes (constants) | N/A | N/A | N/A | IMPLEMENTED |

### Cross-Sensor
| Function | Real Logic | DB Persist | Validation | Tenant Isolation | Status |
|----------|-----------|------------|------------|------------------|--------|
| computeCrossSensorCorrelation | ✅ Yes (Pearson) | ❌ No | ⚠️ Partial (min 5 samples) | N/A (stateless) | IMPLEMENTED |
| detectCrossSensorInconsistency | ✅ Yes | ❌ No | ⚠️ Partial | N/A (stateless) | IMPLEMENTED |

### Experiment Execution
| Function | Real Logic | DB Persist | Validation | Tenant Isolation | Status |
|----------|-----------|------------|------------|------------------|--------|
| executeExperiment | ⚠️ Partial (calls Python benchmark which fails) | ✅ Yes | ⚠️ Partial | ✅ Yes | PARTIAL |
| reproduceExperiment | ⚠️ Partial (creates new experiment, executes) | ✅ Yes | ⚠️ Partial | ✅ Yes | PARTIAL |
| getExperimentResults | ✅ Yes | ✅ Yes | N/A | ✅ Yes | IMPLEMENTED |

### Dataset Management
| Function | Real Logic | DB Persist | Validation | Tenant Isolation | Status |
|----------|-----------|------------|------------|------------------|--------|
| registerDataset | ✅ Yes | ✅ Yes (as experiment) | ⚠️ Minimal | ✅ Yes | IMPLEMENTED |
| listDatasets | ✅ Yes | ✅ Yes | N/A | ✅ Yes | IMPLEMENTED |

### Benchmark Execution
| Function | Real Logic | DB Persist | Validation | Tenant Isolation | Status |
|----------|-----------|------------|------------|------------------|--------|
| runBenchmark | ❌ NO (uses Math.random()) | ✅ Yes (as experiment) | ❌ No | ✅ Yes | FAIL — Fabricated metrics |

### Artifact Management
| Function | Real Logic | DB Persist | Validation | Tenant Isolation | Status |
|----------|-----------|------------|------------|------------------|--------|
| registerArtifact | ⚠️ Partial (metadata only, no file storage) | ✅ Yes (updates model_registry) | ⚠️ Minimal | ✅ Yes | PARTIAL |
| verifyArtifact | ✅ Yes (SHA-256) | ❌ No | ✅ Yes | N/A | IMPLEMENTED (but untested with real files) |

### Model Governance
| Function | Real Logic | DB Persist | Validation | Tenant Isolation | Status |
|----------|-----------|------------|------------|------------------|--------|
| registerModel | ✅ Yes | ✅ Yes | ⚠️ Minimal | ✅ Yes | IMPLEMENTED |
| promoteModel | ⚠️ Partial (no evidence checks) | ✅ Yes | ⚠️ Partial (status check only) | ✅ Yes | PARTIAL |
| listModels | ✅ Yes | ✅ Yes | N/A | ✅ Yes | IMPLEMENTED |

## 2. Critical Findings

### CRITICAL: runBenchmark uses Math.random()
The `runBenchmark` function generates all metrics using `Math.random()`. This is **fabricated data**. The benchmark does not execute any real methods. This is a **FAIL**.

### CRITICAL: executeExperiment relies on Python service that doesn't have the endpoint
`executeExperiment` calls `sciVal.benchmarkForecast('real_labeled', 0.8)` which calls Python `/v1/benchmark/forecast`. This endpoint **does not exist** in the Python service. The function returns `{ status: 'pending_validation', error: ... }` and pushes 'benchmark unavailable' to errors. No real metrics are produced.

### HIGH: reproduceExperiment claims reproducibility without verification
The function returns `reproducible: true` regardless of whether the reproduction actually succeeded or produced matching results. No comparison between original and reproduction metrics is performed.

### HIGH: promoteModel lacks evidence checks
Model promotion only checks that the model exists and has 'candidate' status. It does NOT verify:
- Benchmark results exist
- Evaluation was performed
- Performance meets thresholds
- Statistical significance
- Subgroup analysis

### MEDIUM: registerArtifact doesn't store files
Only metadata (path, checksum) is stored. No actual file upload or storage mechanism exists. The artifact is assumed to exist at the given path.

### MEDIUM: Data quality assessments not persisted
`assessDataQuality` and `assessSensorHealth` are stateless functions. Results are not stored in the `data_quality_assessments` or `sensor_health_records` tables.

### LOW: No input validation on experiment creation
`createExperiment` accepts any input without validating required fields, data types, or ranges.

## 3. Tenant Isolation

- ✅ All database queries filter by org_id
- ✅ Experiment creation uses orgId from request
- ✅ Model registration uses orgId from request
- ⚠️ Auth is simplified (no JWT verification in research routes)
- ⚠️ orgId comes from header, not from authenticated identity

## 4. Test Coverage

- Backend: 608 tests pass, but **no tests specifically for research engine functions**
- Research engine functions are only tested via manual API calls
- No automated tests for experiment execution, reproduction, or benchmarking
- No tests for data quality assessment logic
- No tests for calibration fitting
- No tests for cross-sensor correlation

## 5. Frontend Research UI

- **NOT IMPLEMENTED** — No research workbench frontend exists
- The old Research.tsx page exists but doesn't use /api/research/* endpoints
- No experiment creation UI
- No benchmark comparison UI
- No model governance UI
- No dataset inspection UI

## 6. Database Evidence

- 6 research tables created and initialized
- Tables are empty (no test data inserted during this audit)
- No migrations versioning system
- Schema changes are applied via CREATE TABLE IF NOT EXISTS

## 7. Reproducibility

- Experiment configuration is stored in database
- Dataset fingerprint is stored but not verified
- No dataset content is stored or retrievable
- Reproduction creates new experiment but doesn't verify metric match
- No deterministic seed management in execution
- No dependency version recording

## Conclusion

The research engine has a **solid foundation** of well-structured functions and API endpoints, but several critical components are **not actually implemented** or are **fabricated**:

1. **runBenchmark** — FAIL (fabricated metrics via Math.random())
2. **executeExperiment** — PARTIAL (depends on non-existent Python endpoint)
3. **reproduceExperiment** — PARTIAL (claims reproducibility without verification)
4. **promoteModel** — PARTIAL (no evidence checks)
5. **registerArtifact** — PARTIAL (metadata only, no file storage)
6. **Research workbench frontend** — NOT IMPLEMENTED
7. **Data persistence for assessments** — NOT IMPLEMENTED (stateless functions)
8. **Input validation** — NOT IMPLEMENTED

**Overall Status: PHASE_3_INCOMPLETE**
EOF
Write-Host "Created PHASE_3_RESEARCH_ENGINE_AUDIT.md"