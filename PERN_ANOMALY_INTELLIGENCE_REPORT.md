# PERN Anomaly Intelligence Report

## Status: PARTIALLY IMPLEMENTED

### Anomaly Detection Methods

#### Implemented
- Z-score (rolling)
- Robust MAD (median absolute deviation)
- EWMA (exponentially weighted moving average)
- Threshold-based alerts

#### Planned (Not Yet Implemented)
- CUSUM (cumulative sum)
- Isolation Forest
- Local Outlier Factor
- One-Class SVM
- Autoencoder (requires sufficient data)

### Sensor Fault vs Environmental Event
- Sensor faults: flatline, stuck readings, sudden jumps, noise changes
- Environmental events: sudden pollution increases, unusual patterns
- Cross-sensor consistency checks help distinguish

### Detection Quality Metrics (when labels exist)
- Precision, Recall, F1
- False alarm rate
- Missed events
- Detection delay
- Event-level recall

### Current Limitations
- No independently labeled anomaly dataset
- Supervised evaluation blocked (no ground truth labels)
- Threshold-based detection may produce false positives
- No automated sensor fault classification
EOF
Write-Host "Created PERN_ANOMALY_INTELLIGENCE_REPORT.md"