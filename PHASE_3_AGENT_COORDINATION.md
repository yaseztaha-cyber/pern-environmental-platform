# PHASE 3 AGENT COORDINATION

## Agent Ownership

### AGENT A — Research Engine & Scientific Infrastructure
Owns: Experimental execution engine, benchmark reproduction, dataset acquisition, dataset validation, model artifact storage, experiment reproducibility, evaluation metrics, backend APIs, database migrations, automated backend tests.

### AGENT B — Research Workbench & Integration
Owns: Research workbench frontend, experiment creation/management workflows, dataset inspection interfaces, benchmark comparison interfaces, model registry/governance interfaces, backend/frontend integration, end-to-end tests, usability/error-state verification.

## API Contracts (Agent A → Agent B)

### Experiment Endpoints
- `POST /api/research/experiments` — Create experiment (body: {title, researchQuestion, hypothesis, taskType, targetVariable, datasetVersion, datasetHash, inputFeatures, candidateModels, baselines, validationProtocol, randomSeeds})
- `GET /api/research/experiments` — List experiments (query: status, taskType, limit)
- `GET /api/research/experiments/:id` — Get experiment
- `POST /api/research/experiments/eligibility` — Check eligibility
- `PUT /api/research/experiments/:id/status` — Update status (body: {status, results})
- `POST /api/research/experiments/:id/execute` — Execute experiment
- `GET /api/research/experiments/:id/results` — Get experiment results
- `POST /api/research/experiments/:id/reproduce` — Reproduce experiment

### Data Quality Endpoints
- `POST /api/research/data-quality/assess` — Assess data quality (body: {observations})
- `POST /api/research/data-quality/sensor-health` — Assess sensor health

### Calibration Endpoints
- `POST /api/research/calibration/fit-linear` — Fit linear calibration
- `POST /api/research/calibration/compare` — Compare calibration models

### Virtual Sensor Endpoints
- `POST /api/research/virtual-sensors/validate-eligibility` — Validate eligibility
- `GET /api/research/virtual-sensors/types` — Get types

### Cross-Sensor Endpoints
- `POST /api/research/cross-sensor/correlation` — Compute correlation
- `POST /api/research/cross-sensor/inconsistency` — Detect inconsistencies

### Model Governance Endpoints
- `POST /api/research/models/register` — Register model
- `GET /api/research/models` — List models
- `POST /api/research/models/:id/promote` — Promote to champion

### Benchmark Endpoints (NEW)
- `POST /api/research/benchmarks/run` — Run benchmark (body: {datasetFingerprint, targetVariable, baselines, candidates, splitPolicy})
- `GET /api/research/benchmarks/:id` — Get benchmark results
- `GET /api/research/benchmarks` — List benchmarks

### Dataset Endpoints (NEW)
- `POST /api/research/datasets/register` — Register dataset (body: {name, source, license, fingerprint, metadata})
- `GET /api/research/datasets` — List datasets
- `GET /api/research/datasets/:id` — Get dataset
- `POST /api/research/datasets/:id/quality` — Assess dataset quality

### Artifact Endpoints (NEW)
- `POST /api/research/artifacts/register` — Register artifact (body: {modelId, artifactPath, checksum, version})
- `GET /api/research/artifacts/:id` — Get artifact
- `GET /api/research/artifacts/:id/verify` — Verify checksum

## Database Migration Ownership
- Agent A owns all database schema changes
- New tables: experiments, benchmark_runs, datasets, artifacts (in addition to existing research tables)
- Migrations must be additive (CREATE TABLE IF NOT EXISTS)

## Current Implementation Status
- Research engine service: IMPLEMENTED (experiment registry, data quality, calibration, virtual sensors, cross-sensor, model governance)
- Research API routes: IMPLEMENTED (18 endpoints)
- Database tables: 6 research tables created
- Research workbench frontend: NOT_IMPLEMENTED
- Experiment execution engine: NOT_IMPLEMENTED (needs enhancement)
- Benchmark reproduction: NOT_IMPLEMENTED
- Dataset acquisition: NOT_IMPLEMENTED
- Model artifact storage: NOT_IMPLEMENTED
- End-to-end acceptance: NOT_IMPLEMENTED

## Integration Requirements
- Frontend must consume real /api/research/* endpoints
- No mock data in production UI
- All displayed values from backend responses
- Error states must be honest (no fake success)
EOF
Write-Host "Created PHASE_3_AGENT_COORDINATION.md"