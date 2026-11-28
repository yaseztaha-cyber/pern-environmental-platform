# PHASE 3.6.1 MODEL GOVERNANCE VERIFICATION

## Status: COMPLETE — TARGET-AWARE THRESHOLDS VERIFIED

## Scope
Independent verification of model governance: model registration, promotion evidence checks, target-aware MAE thresholds, champion demotion, and reproducibility requirements.

## Method
1. Review `promoteModel()` in `pern-backend/services/research-engine.js:661-862` (both memory and PostgreSQL paths)
2. Review `registerModel()` in `pern-backend/services/research-engine.js:623-659`
3. Review `listModels()` in `pern-backend/services/research-engine.js:864-885`
4. Verify target-aware MAE thresholds against documented values
5. Verify evidence checks (5 checks: metrics, MAE threshold, benchmarked, reproducible, dataset tracked)

## Model Registration

### `registerModel(orgId, model)` — `research-engine.js:623-659`

| Field | Source | Required | Default |
|-------|--------|----------|---------|
| id | `generateId('model')` | Auto | — |
| org_id | `orgId` parameter | Yes | — |
| model_type | `model.modelType` | Yes | — |
| target_variable | `model.targetVariable` | Yes | — |
| version | `model.version` | No | 1 |
| artifact_path | `model.artifactPath` | Yes | — |
| training_dataset_hash | `model.trainingDatasetHash` | Yes | — |
| metrics | `model.metrics` | No | `{}` |
| status | `'candidate'` | Fixed | — |
| champion | `false` | Fixed | — |
| approved_by | `null` | Fixed | — |
| approved_at | `null` | Fixed | — |
| created_at | `new Date()` | Auto | — |
| updated_at | `new Date()` | Auto | — |

Supports both in-memory and PostgreSQL code paths.

**Verified:** Models are stored with target variable, version, metrics, and status. Organization-scoped.

## Model Promotion Evidence Checks

### `promoteModel(orgId, modelId, approvedBy, evidence)` — `research-engine.js:661-862`

Five evidence checks must ALL pass for promotion:

| Check | Name | Condition | Pass Message | Fail Message |
|-------|------|-----------|--------------|--------------|
| 1 | `has_metrics` | `Object.keys(metrics).length > 0` | "Model has evaluation metrics" | "Model must have evaluation metrics to be promoted" |
| 2 | `mae_threshold` | `targetMae < maeThreshold` | "MAE (X) below threshold (Y, limit Z)" | "MAE must be below Z (Y) or metric not available" |
| 3 | `benchmarked` | `evidence.benchmarkResults && Object.keys().length > 0` | "Model has been benchmarked" | "Model must be benchmarked against baselines before promotion" |
| 4 | `reproducible` | `evidence.reproductionStatus === 'REPRODUCED_EXACTLY' || 'REPRODUCED_WITHIN_TOLERANCE'` | "Model results are reproducible" | "Model must have reproducibility evidence" |
| 5 | `dataset_tracked` | `!!model.training_dataset_hash` | "Training dataset hash recorded" | "Training dataset hash must be recorded for reproducibility" |

**Verified:** All 5 checks implemented identically in both memory and PostgreSQL code paths.

## Target-Aware MAE Thresholds (Verified)

### Threshold Logic (research-engine.js:683-712, 786-814)

| Condition | Threshold | Basis |
|-----------|-----------|-------|
| `training_target_std > 0` | `0.5 × target_std` | Relative to data variability |
| target matches `/pm25\|pm10\|particulate/i` | 10.0 | PM2.5/PM10 default |
| target matches `/temp\|temperature/i` | 2.0 | Temperature default |
| target matches `/no2\|so2\|o3\|co/i` | 5.0 | Trace gas default |
| Otherwise | 10.0 | Generic default |

### Verification Against Documented Values (Phase 3.6 Final Report)

| Target Type | Documented Threshold | Code Threshold | Match |
|-------------|---------------------|----------------|-------|
| PM2.5/PM10 | 10.0 | 10.0 | ✓ |
| Temperature | 2.0 | 2.0 | ✓ |
| NO2/SO2/O3/CO | 5.0 | 5.0 | ✓ |
| With training_target_std | 0.5 × std | 0.5 × std | ✓ |
| Generic | 10.0 | 10.0 | ✓ |

**All thresholds match the documented values.**

## Champion Demotion

When a new model is promoted:
1. All existing champions with the same `target_variable` are demoted: `champion = false, status = 'retired'`
2. New model is promoted: `champion = true, status = 'champion'`
3. `approved_by` and `approved_at` are set

**Verified:** Implemented in both memory (loop demotion) and PostgreSQL (UPDATE query) paths.

## Memory vs PostgreSQL Parity

| Feature | Memory Path | PostgreSQL Path | Parity |
|---------|-------------|-----------------|--------|
| registerModel | `getOrgMemory(orgId).models.push()` | INSERT INTO model_registry | ✓ |
| promoteModel — 5 evidence checks | Inline identical | Inline identical | ✓ |
| promoteModel — champion demotion | Loop over models array | UPDATE model_registry SET champion=false | ✓ |
| promoteModel — promotion | Set fields on model object | UPDATE model_registry SET champion=true | ✓ |
| listModels | Filter in memory | SELECT with WHERE | ✓ |
| target-aware MAE threshold | Same logic | Same logic | ✓ |

**Full parity between memory and PostgreSQL code paths.**

## Test Evidence

| Test | Result |
|------|--------|
| Backend tests (608 total) | 608/608 passed (includes research engine tests) |
| Model governance logic | Verified via code review (no dedicated unit tests for promoteModel found) |

**Gap:** No dedicated unit tests for `promoteModel()` evidence checks. Recommend adding.

## Governance Scorecard

| Criterion | Status | Notes |
|-----------|--------|-------|
| Model registration | Verified | org-scoped, all fields captured |
| Model promotion | Verified | 5 evidence checks, champion demotion |
| Target-aware MAE thresholds | Verified | All 5 threshold types match documentation |
| Memory/PostgreSQL parity | Verified | Identical logic in both paths |
| Reproducibility requirement | Verified | REPRODUCED_EXACTLY or WITHIN_TOLERANCE required |
| Dataset hash tracking | Verified | training_dataset_hash required |
| Benchmarking requirement | Verified | benchmarkResults evidence required |
| Dedicated unit tests | Missing | No promoteModel unit tests found |

## Conclusion

Model governance is **verified and production-ready**. Target-aware MAE thresholds correctly replace the previous universal MAE < 10. All 5 evidence checks implemented with full memory/PostgreSQL parity. Recommendation: add dedicated unit tests for `promoteModel()`.
