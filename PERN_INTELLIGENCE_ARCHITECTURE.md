# PERN Intelligence Architecture

## Overview

PERN's intelligence layer transforms environmental observations into trustworthy insights, forecasts, and decision support. This document describes the architecture, data flows, and scientific validation approach.

## Intelligence Services

### 1. Forecasting Service
**Location**: `pern-backend/services/ai-forecast-client.js`, `pern-ai/app/ml/benchmark_suite.py`

**Capabilities**:
- Temporal forecasting with walk-forward validation
- Multiple model families: persistence, ridge, random forest, gradient boosting
- Baseline comparison: persistence, seasonal/climatological
- Prediction intervals via conformal prediction
- Multi-horizon support (h1, h3, h7 steps)

**Evaluation metrics**: MAE, RMSE, MAPE, R², coverage, interval width

**Validation**: 4-fold walk-forward cross-validation, temporal split (no future data in training)

**Model versioning**: `pern-bench-2.1` methodology, `pern-ai/benchmark-suite/2.1.0` engine

### 2. Anomaly Detection Service
**Location**: `pern-backend/services/anomaly-detector.js`

**Capabilities**:
- Statistical anomaly detection (z-score, IQR)
- Temporal anomaly detection (sudden changes)
- Spatial anomaly detection (location-based)
- Severity classification (low, medium, high, critical)

**Detection method**: Each anomaly includes:
- Detection method used
- Original observation
- Historical context (mean, std, percentiles)
- Affected location and time
- Severity classification

### 3. Environmental Risk Assessment
**Location**: `pern-backend/services/analysis-engine.js`, `pern-backend/services/trust-engine.js`

**Capabilities**:
- Transparent calculation rules with defined thresholds
- Input indicators: air quality, temperature, humidity, etc.
- Missing data handling
- Confidence and uncertainty quantification
- Clear distinction between measured and estimated risk

**Risk categories**: Low, Moderate, High, Critical

**Input indicators**: Configurable per deployment; defaults based on WHO/EPA standards

### 4. Trend Analysis Service
**Location**: `pern-backend/services/ai-analysis.js`

**Capabilities**:
- Historical comparison (time-range filtering)
- Temporal changes (hourly, daily, weekly, monthly)
- Geographic comparisons
- Parameter comparisons
- Data availability information

**Charts**: Generated from real query results, not mock data

### 5. Scientific Validation Service
**Location**: `pern-backend/services/scientific-validation.js`, `pern-ai/app/ml/`

**Capabilities**:
- Observation validation via Python service
- Quality flag assignment
- Fallback to `pending_validation` when Python unavailable
- Never fabricates validation results

## Intelligence Result Structure

Every intelligence result includes:

```json
{
  "id": "unique identifier",
  "geographic_reference": "location/station ID",
  "parameter": "environmental parameter",
  "source_observations": ["array of observation IDs"],
  "method": "calculation or model method",
  "model_version": "model version string",
  "generated_at": "ISO 8601 timestamp",
  "evaluation": {
    "mae": "number",
    "rmse": "number",
    "coverage": "number",
    "limitations": ["array of limitations"]
  },
  "quality_status": "validated | pending_validation | suspect | rejected",
  "limitations": ["array of limitations"]
}
```

## Data Flow

```
┌─────────────┐     ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│  ESP32 /    │────▶│  Backend     │────▶│  PostgreSQL  │────▶│  Frontend     │
│  External   │     │  Ingestion   │     │  Storage     │     │  Display     │
│  Data       │     │  + Validation│     │              │     │              │
└─────────────┘     └──────────────┘     └──────────────┘     └──────────────┘
                           │                      │                      │
                           ▼                      ▼                      ▼
                    ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
                    │  Python AI   │     │  Research    │     │  Intelligence │
                    │  Service     │     │  Experiments │     │  Center UI    │
                    │  (Forecast,  │     │  (Benchmark  │     │  (Predictions,│
                    │  Anomaly,    │     │  Suite 2.1)  │     │  Analytics)   │
                    │  Risk)       │     │              │     │              │
                    └──────────────┘     └──────────────┘     └──────────────┘
```

## Model Lifecycle

```
RESEARCH → VALIDATION → REVIEW → APPROVAL → DEPLOYMENT → MONITORING
```

- **RESEARCH**: Model developed and evaluated in Research Lab
- **VALIDATION**: Cross-validation, baseline comparison, metric assessment
- **REVIEW**: Expert review of methodology and results
- **APPROVAL**: Approved for production deployment
- **DEPLOYMENT**: Deployed as production intelligence service
- **MONITORING**: Ongoing performance monitoring

A model must not become a production service merely because it can generate a prediction. Research models are distinguished from deployed models.

## Baseline Methods

### Persistence Baseline
- Simplest baseline: predict last observed value
- Used as reference for all model comparisons
- Skill score = 1 - (model_MAE / persistence_MAE)

### Seasonal/Climatological Baseline
- Uses historical mean for same time-of-day/season
- More appropriate for diurnal/seasonal patterns
- Requires sufficient historical data

### Model Comparison
- Random Forest, Gradient Boosting, Ridge Regression
- Walk-forward cross-validation (no future data in training)
- Spatial transfer evaluation (when sufficient data)
- Per-horizon performance reporting

## Uncertainty Estimation

### Conformal Prediction
- Split-conformal method for prediction intervals
- Per-fold coverage and width reporting
- Calibration via held-out validation set

### Confidence Scoring
- Based on data quality, model performance, and data availability
- Displayed as percentage (0-100%)
- Accompanied by uncertainty range where available

## Data Quality Integration

### Quality Status Flow
```
Ingestion → Sanitization → Validation → Storage → Display
    │           │            │            │          │
    │           │            │            │          └── Quality badge + flags
    │           │            │            └── quality_status, quality_flags
    │           │            └── Python service or pending_validation
    │           └── sanitizeSensors (reject null, NaN, booleans)
    └── Timestamp validation (epoch ms gate)
```

### Quality Flags
- `python_service_unavailable`: Python validation service offline
- `unknown_sensor:*`: Sensor key not in registry
- `timestamp_corrected`: Timestamp replaced with server time
- `calibration_missing`: Calibration parameters not available
- `stale_data`: Data older than freshness threshold
- `duplicate`: Duplicate sequence detected
- `out_of_range`: Value outside expected range

## Intelligence Center UI

### Predictions Page (`/predictions`)
- Location/station selector
- Parameter selector
- Forecast horizon selector (h1, h3, h7)
- Historical observations chart
- Forecast values with prediction intervals
- Model identification and version
- Forecast generation timestamp
- Evaluation metrics (MAE, RMSE, coverage)
- Baseline comparison
- Limitations display

### Analytics Page (`/analytics`)
- Time-range filtering
- Geographic comparisons
- Parameter comparisons
- Historical trends
- Data availability information
- Real data only (no mock data)

### Benchmark Results Page (`/benchmark-results`)
- Category filter (forecast, ablation, conformal)
- Horizon filter (h1, h3, h7)
- Run history table
- Comparison panel (best method, MAE, RMSE)
- Detail panel (fold-level metrics, conformal intervals)
- Ablation table (feature group contributions)

## Research Lab UI

### Research Workbench (`/research-workbench`)
- Dataset discovery and filtering
- Model comparison
- Experiment history
- Temporal validation results
- Spatial validation results
- Error analysis
- Prediction interval analysis
- Exportable experiment results

### Experiment Record
- Dataset identifier and version
- Target variable
- Forecast horizon
- Features used
- Model and configuration
- Training and evaluation periods
- Validation strategy
- Baseline methods
- Metrics (MAE, RMSE, coverage, width)
- Limitations

## Scientific Integrity Rules

1. **No fabricated data**: Never invent observations, forecasts, or metrics
2. **No silent mock substitution**: Failed APIs must not be replaced with mock data
3. **Provenance always displayed**: Every result shows source, method, timestamp, limitations
4. **Model claims require evidence**: No "better" claims without evaluation support
5. **Forecast ≠ Observation**: Clear visual distinction between measured and predicted
6. **Missing data explicit**: Show "insufficient data" rather than interpolating
7. **Research vs Production**: Clear distinction between research models and deployed services

---

*Generated on: 2026-11-21*
*Mission: PERN Phase 2: Complete the Environmental Intelligence Platform*
*Status: Intelligence architecture documented*