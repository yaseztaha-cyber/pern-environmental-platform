# PHASE 3 BASELINE AUDIT

## Existing Research Capabilities

| Capability | Existing Implementation | Actual Verification | Remaining Work |
|-----------|----------------------|---------------------|----------------|
| Experiment Registry | `research-engine.js`: createExperiment, listExperiments, getExperiment, updateExperimentStatus | API endpoints tested manually | No execution engine, no reproducibility |
| Experiment Eligibility | `checkExperimentEligibility()` validates target, inputs, dataset, models, baselines | Unit-tested via API | No dataset validation, no data leakage checks |
| Data Quality Assessment | `assessDataQuality()` detects missing, duplicates, future timestamps, flatline, jumps, stale | Unit-tested via API | No database persistence of assessments |
| Sensor Health | `assessSensorHealth()` computes availability, noise, drift, calibration age | Unit-tested via API | No historical tracking, no trend analysis |
| Linear Calibration | `fitLinearCalibration()` fits y=mx+b | Unit-tested via API | Only linear model, no polynomial/spline |
| Calibration Comparison | `compareCalibrationModels()` compares identity vs linear | Unit-tested via API | Only 2 models, no RF/GB |
| Virtual Sensor Eligibility | `validateVirtualSensorEligibility()` checks target, inputs, labels, provenance | Unit-tested via API | No actual ML training, no evaluation |
| Cross-Sensor Correlation | `computeCrossSensorCorrelation()` Pearson correlation | Unit-tested via API | No Granger causality, no time-lagged analysis |
| Cross-Sensor Inconsistency | `detectCrossSensorInconsistency()` flatline, temp-humidity | Unit-tested via API | Limited inconsistency types |
| Experiment Prioritization | `prioritizeExperiments()` scores by data, labels, value, cost, hardware | Unit-tested via API | Simplified scoring |
| Model Registry | `registerModel()`, `promoteModel()`, `listModels()` | Unit-tested via API | No artifact storage, no checksums |
| Research API Routes | 18 endpoints in research.js | Manually tested | No auth integration with JWT |
| Database Tables | 6 research tables in connection.js | Schema verified | No migration versioning |
| Benchmark Data | horizon_eval.json (2 tracks, 16 sites, 3 horizons) | Parsed and documented | No reproduction pipeline |
| Python AI | 73 tests passing, forecast.py, anomaly detection | Tests verified | No integration with research engine |
| Frontend Research UI | None | N/A | Needs full implementation |

## Gaps Summary

1. **No experiment execution engine** — experiments are created and tracked but never actually run
2. **No reproducibility** — no dataset fingerprinting, no deterministic execution
3. **No benchmark reproduction** — benchmark data exists but no pipeline to reproduce
4. **No dataset acquisition** — no external data connectors
5. **No model artifact storage** — models registered but artifacts not persisted
6. **No research workbench frontend** — no UI for research workflows
7. **No end-to-end acceptance test** — no complete research workflow test
8. **Simplified auth** — research routes use simplified auth (no JWT)
EOF
Write-Host "Created PHASE_3_BASELINE_AUDIT.md"