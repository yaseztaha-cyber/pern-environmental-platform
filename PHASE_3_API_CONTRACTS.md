# PHASE 3 API CONTRACTS

## Base URL: /api/research

### Response Format
All endpoints return JSON. Success: { ...data }. Error: { error: "message" } (dev) or { success: false, error: { code, message } } (prod via error handler).

### Endpoints

#### POST /experiments
Request: { title, researchQuestion, hypothesis, taskType, targetVariable, inputFeatures[], candidateModels[], baselines[], datasetVersion, randomSeeds[] }
Response: { id, status: "created" }

#### GET /experiments
Query: status, taskType, limit
Response: [ { id, org_id, title, ... } ]

#### GET /experiments/:id
Response: { id, org_id, title, research_question, ... }

#### POST /experiments/eligibility
Request: { targetVariable, inputFeatures[], candidateModels[], baselines[], datasetVersion }
Response: { eligible: bool, checks: [{name, passed, message}], recommendation }

#### PUT /experiments/:id/status
Request: { status, results }
Response: { id, status }

#### POST /experiments/:id/execute
Response: { experiment_id, started_at, methods: {}, evaluation: {}, completed_at, total_execution_time_ms, errors: [] }

#### GET /experiments/:id/results
Response: { id, title, status, results, created_at, updated_at }

#### POST /experiments/:id/reproduce
Response: { original_experiment, reproduction_experiment, original_results, reproduction_results, reproducible }

#### POST /data-quality/assess
Request: { observations: [{ value, timestamp }] }
Response: { quality_status, issues: [], metrics: {} }

#### POST /data-quality/sensor-health
Request: { sensorId, observations: [], calibrationAgeDays }
Response: { sensor_id, health_status, data_availability, missing_ratio, noise_level, ... }

#### POST /calibration/fit-linear
Request: { pairedData: [{ raw, reference }] }
Response: { model_type, parameters: { slope, intercept }, metrics: { mae, rmse, bias, ... }, predict }

#### POST /calibration/compare
Request: { pairedData: [{ raw, reference }] }
Response: [ { model_type, metrics, rank } ]

#### POST /virtual-sensors/validate-eligibility
Request: { target, inputs: [], labels: [{ value, provenance }] }
Response: { eligible, checks: [], recommendation }

#### GET /virtual-sensors/types
Response: { DETERMINISTIC, COMPOSITE_SCORE, ML_ESTIMATE }

#### POST /cross-sensor/correlation
Request: { sensorData: { sensorId: [values] } }
Response: { "sensor1__sensor2": { correlation, strength, n_samples } }

#### POST /cross-sensor/inconsistency
Request: { sensorData: { sensorId: [values] } }
Response: { consistent: bool, issues: [] }

#### POST /priority/rank
Request: { experiments: [{ dataPoints, hasIndependentLabels, practicalValue, computationalCost, requiresHardware }] }
Response: [ { ...exp, priority_score, priority_factors } ]

#### POST /models/register
Request: { modelType, targetVariable, version, artifactPath, trainingDatasetHash, metrics }
Response: { id, status: "candidate" }

#### GET /models
Query: targetVariable, status
Response: [ { id, org_id, model_type, ... } ]

#### POST /models/:id/promote
Request: { (no body required) }
Response: { id, status: "champion", promoted: true }

#### POST /datasets/register
Request: { name, source, license, fingerprint, metadata, userId }
Response: { id, name, source, license, fingerprint, status: "registered" }

#### GET /datasets
Response: [ { id, title, task_type, dataset_version, dataset_hash, created_at } ]

#### POST /benchmarks/run
Request: { datasetFingerprint, targetVariable, baselines: [], candidates: [], splitPolicy, userId }
Response: { benchmark_id, baselines: {}, candidates: {}, comparison: {}, total_execution_time_ms }

#### POST /artifacts/register
Request: { modelId, artifactPath, checksum, version, metadata }
Response: { id, modelId, artifactPath, checksum, version, status: "registered" }

#### POST /artifacts/verify
Request: { artifactPath, expectedChecksum }
Response: { verified: bool, computed, expected } or { verified: false, error }

#### GET /health
Response: { status: "ok", service: "research-engine", version: "1.0.0" }
EOF
Write-Host "Created PHASE_3_API_CONTRACTS.md"