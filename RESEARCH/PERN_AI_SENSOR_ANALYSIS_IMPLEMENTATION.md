# PERN AI Sensor Analysis Implementation

## Scope

Documents the current and intended AI sensor analysis capability.

## Current implementation

- `pern-backend/services/ai-analysis.js` provides:
  - `explainAnomaly`
  - `analyzeTrend`
  - `predictMaintenance`
  - `diagnoseSensors`
- Each result is enriched with risk level, references, health score, timestamp, model, cache flag.
- LLM is optional; deterministic fallback exists.
- Cached via `ai-cache`.

## Physical sensor analysis

Supported inputs: sensor name, value, previous value, device id, context, history.

Outputs include severity, possible causes, environmental factors, recommended actions, confidence, references.

## Virtual sensor analysis

Status: PARTIALLY_IMPLEMENTED.

- Virtual sensors are computed client-side from physical telemetry.
- Backend analysis services accept a sensor key and history but do not yet validate virtual sensor definitions, dependencies, or provenance.
- Required upgrade: add virtual-sensor-aware analysis that checks input availability, staleness, and dependency failures.

## Unified environmental intelligence

Status: PARTIALLY_IMPLEMENTED.

- Copilot and health briefing provide unified summaries.
- Cross-sensor causal claims are avoided; correlations only.

## Scientific integrity

- Deterministic findings are distinguished from LLM explanations.
- No fabricated fallback data for forecasts.
- LLM cannot override validation results.

## Remaining work

- First-class virtual sensor analysis endpoint.
- Dependency/staleness propagation checks.
- Evidence-to-chart navigation in frontend.
