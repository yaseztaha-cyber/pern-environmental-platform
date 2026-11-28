# PHASE 3 BENCHMARK PROTOCOLS

## Benchmark Categories

### 1. Environmental Forecasting
- Targets: Temperature, Humidity, PM2.5, AQI
- Horizons: 1d, 7d, 30d
- Baselines: Persistence, Climatology, Seasonal persistence
- Candidates: Linear, Ridge, RF, GB, Existing PERN
- Metrics: MAE, RMSE, R², Bias
- Split: Chronological (train first 80%, test last 20%)

### 2. Sensor Calibration
- Targets: Temperature, pH, TDS, DO, Soil moisture
- Baselines: Identity (no correction)
- Candidates: Linear, Polynomial, Spline, RF, GB
- Metrics: MAE, RMSE, Bias, Max abs error, Slope, Intercept
- Split: Random (k-fold) with reference instrument holdout

### 3. Virtual Sensors
- Targets: PM2.5, DO, Soil moisture
- Baselines: Mean, Median
- Candidates: Linear, Ridge, RF, GB, SVR, MLP
- Metrics: MAE, RMSE, R², Bias by range/location/season
- Split: Device holdout + chronological

### 4. Anomaly Detection
- Targets: Sensor faults, Environmental events
- Baselines: Static threshold, Rolling z-score
- Candidates: EWMA, CUSUM, Isolation Forest, LOF
- Metrics: Precision, Recall, F1, False alarm rate, Detection delay
- Split: Temporal holdout with labeled events

### 5. Cross-Sensor Consistency
- Targets: Sensor pair correlations
- Baselines: Pearson correlation
- Candidates: Granger causality, Transfer entropy
- Metrics: Correlation coefficient, p-value, lag
- Split: Temporal

### 6. Adaptive Monitoring
- Targets: Sampling efficiency, Event detection
- Baselines: Fixed interval, Threshold-based, Event-triggered
- Candidates: Rule-based adaptive, RL (when justified)
- Metrics: Energy, Coverage, Recall, False positive rate, Delay
- Split: Simulation scenarios

## Data Leakage Prevention
- Temporal holdout (future excluded from training)
- Location holdout (unseen locations in test)
- Sensor-level holdout (unseen sensors in test)
- No overlapping windows
- No future information in features
- Preprocessing fit on training only

## Current Status
- Forecasting benchmark: Data exists (horizon_eval.json), reproduction not implemented
- Sensor calibration: Framework implemented, no real data
- Virtual sensors: Eligibility checker implemented, no real training
- Anomaly detection: Basic methods implemented, no labeled evaluation
- Cross-sensor: Basic correlation implemented
- Adaptive monitoring: NOT IMPLEMENTED
EOF
Write-Host "Created PHASE_3_BENCHMARK_PROTOCOLS.md"