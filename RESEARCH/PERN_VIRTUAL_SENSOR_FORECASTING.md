# PERN Virtual Sensor Forecasting

## Methods

### Method A — Derived forecast from predicted input variables

For formula-derived virtual sensors (Category A), forecast eligible physical inputs, validate them, then apply the same formula.

Status: PARTIALLY_IMPLEMENTED.

- Frontend formulas exist and are tested.
- Backend temperature forecast exists.
- Full orchestration for all virtual sensors is not yet implemented.

### Method B — Dedicated ML virtual sensor forecasting

Status: SCIENTIFICALLY_INELIGIBLE.

- No independent reference targets or approved models.

### Method C — Unsupported prediction

- Mark unavailable with explanation.
- No invented values or misleading confidence.

## Prediction Center

- Temperature forecast available via `/api/ai/forecast`.
- Other variables and virtual sensors require input forecasts and eligibility checks.

## Governance

- Model governance and provenance services exist.
- No model becomes approved solely by returning a response.
