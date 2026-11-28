# PERN Virtual Sensor Research

## Status: IMPLEMENTED (Core Framework)

### Three Virtual Sensor Types

#### Type A — Deterministic Scientific Formulas
- AQI (EPA 2024 PM2.5 breakpoints)
- Thermal Comfort (Heat index formula)
- Dew Point, VPD (standard formulas)
- Validated against authoritative specifications

#### Type B — Application-Defined Composite Scores
- EHI (Environmental Health Index)
- WQI (Water Quality Index)
- Indoor Air Score
- Corrosion Index
- BOD Estimate
- Agricultural Suitability
- Eutrophication Risk
- Human Exposure Index

These are application-defined scores, NOT standardized scientific measurements.
Weights, assumptions, and limitations must be documented.

#### Type C — ML-Estimated Virtual Measurements
- Requires independent reference labels
- Requires provenance verification (non-simulated)
- Requires minimum 10 labeled samples
- Eligibility check: target, inputs, labels, provenance

### Virtual Sensor Eligibility Validation

Implemented in `research-engine.js`:
- `validateVirtualSensorEligibility(target, inputs, labels)`
- Checks: target defined, inputs available (>=1), labels available (>=10), provenance verified (non-simulated)
- Returns: eligible boolean, checks array, recommendation

### Model Competition Framework

Candidate models for virtual sensor estimation:
- Mean/median baseline
- Linear regression
- Ridge regression
- Elastic Net
- Polynomial regression
- Spline regression
- Random Forest
- Extra Trees
- HistGradientBoosting
- SVR
- MLP

### Independent Evaluation Requirements
- Chronological splits
- Device holdouts
- Location holdouts
- Group-aware splitting
- Train-only preprocessing
- Dataset versioning with hashes

### Metrics
- MAE, RMSE, Bias, R²
- Error by environmental range
- Error by location, season, device
- Inference latency
- Model complexity

### Status Classification
- UNVALIDATED: No reference labels available
- PROVISIONAL: Labels available but not independently verified
- VALIDATED: Independent evaluation completed
- WITHHELD: Insufficient evidence for estimate
EOF
Write-Host "Created PERN_VIRTUAL_SENSOR_RESEARCH.md"