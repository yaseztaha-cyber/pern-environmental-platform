# PHASE 3 SCIENTIFIC VALIDITY AUDIT

## Audit Date: 2026-11-08

## Capability Assessment

| Capability | Status | Evidence |
|-----------|--------|----------|
| Experiment execution | PARTIAL | Calls Python /v1/benchmark/forecast which doesn't exist. Returns "benchmark unavailable". No real metrics produced. |
| Reproduction | PARTIAL | Creates new experiment with same config, executes it. Returns reproducible: true without verifying metric match. |
| Forecast benchmarking | FAIL | runBenchmark uses Math.random() for all metrics. No real computation. |
| Independent validation | BLOCKED | No independent test set or reference data |
| Temporal generalization | NOT IMPLEMENTED | No temporal holdout in experiment execution |
| Spatial generalization | NOT IMPLEMENTED | No location holdout |
| Multiple horizons | NOT IMPLEMENTED | No horizon-specific predictions |
| Statistical comparison | NOT IMPLEMENTED | No paired statistical tests |
| Uncertainty | NOT IMPLEMENTED | No confidence intervals in experiment results |
| Virtual sensors | BLOCKED | No independent reference measurements available |
| Calibration | IMPLEMENTED (basic) | Linear calibration with real least-squares. Only 2 models compared. |
| Model governance | PARTIAL | Promotion only checks status, no evidence verification |

## Detailed Findings

### 1. Experiment Execution (PARTIAL)
- **What works:** Experiment status tracking, database persistence, error handling
- **What doesn't:** No actual ML pipeline execution. Depends on non-existent Python endpoint.
- **Evidence:** executeExperiment calls sciVal.benchmarkForecast which returns {status: 'pending_validation', error: ...}
- **Fabricated:** No, but also no real computation

### 2. Reproduction (PARTIAL)
- **What works:** Creates new experiment with identical config, executes it
- **What doesn't:** Returns reproducible: true without comparing metrics. No tolerance check.
- **Evidence:** reproduceExperiment always returns reproducible: true
- **Fabricated:** The reproducible flag is unverified

### 3. Benchmarking (FAIL)
- **What works:** API endpoint exists, stores results in database
- **What doesn't:** ALL metrics are Math.random(). No real computation.
- **Evidence:** runBenchmark generates mae, rmse, r2 using Math.random()
- **Fabricated:** YES — all benchmark metrics are random

### 4. Independent Validation (BLOCKED)
- **What works:** Eligibility checker validates provenance
- **What doesn't:** No independent reference data available
- **Evidence:** validateVirtualSensorEligibility requires non-simulated labels
- **Fabricated:** No

### 5. Calibration (IMPLEMENTED - basic)
- **What works:** Linear least-squares calibration, identity comparison, MAE/RMSE/bias metrics
- **What doesn't:** Only 2 models (identity, linear). No polynomial, spline, RF, GB.
- **Evidence:** fitLinearCalibration uses real least-squares formula
- **Fabricated:** No

### 6. Model Governance (PARTIAL)
- **What works:** Registration, listing, promotion with status checks
- **What doesn't:** No evidence-based promotion criteria. No evaluation verification.
- **Evidence:** promoteModel only checks status === 'candidate'
- **Fabricated:** No, but promotion is not scientifically justified

## Scientific Integrity Assessment

The research engine has a solid architectural foundation but several critical scientific gaps:

1. **No real experiment execution** — depends on non-existent Python endpoint
2. **Fabricated benchmark metrics** — Math.random() in runBenchmark
3. **Unverified reproducibility** — claims reproducible without comparison
4. **No independent validation** — no reference data
5. **No evidence-based promotion** — model promotion lacks scientific criteria
6. **No uncertainty quantification** — no confidence intervals in results
7. **No data leakage prevention** — no temporal/spatial holdout enforcement
8. **No statistical comparison** — no paired tests

## Honest Capability Assessment

| Claim | Actual Status |
|-------|--------------|
| "Experiment execution" | PARTIAL — runs but produces no real metrics |
| "Reproduction" | PARTIAL — creates copy but doesn't verify match |
| "Benchmarking" | FAIL — fabricated metrics |
| "Model governance" | PARTIAL — no evidence checks |
| "Calibration" | IMPLEMENTED (basic) — real least-squares |
| "Data quality" | IMPLEMENTED — real calculations |
| "Sensor health" | IMPLEMENTED — real calculations |
| "Cross-sensor" | IMPLEMENTED — real correlation |
| "Virtual sensor eligibility" | IMPLEMENTED — real validation |
EOF
Write-Host "Created PHASE_3_SCIENTIFIC_VALIDITY_AUDIT.md"