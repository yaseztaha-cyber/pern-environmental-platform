# PERN Research Gaps and Next Steps

## Status: DOCUMENTED

### Critical Gaps

1. **No RL Implementation** — Simulation environment, baselines, and RL algorithms not yet built
2. **No External Data Ingestion** — NASA POWER, NOAA, CAMS not integrated
3. **No Lab Experiment Execution** — Protocols documented but not automated
4. **No Research Workbench UI** — Frontend for research management not built
5. **No Model Artifact Storage** — Models registered but artifacts not persisted
6. **No Automated Benchmark Reproduction** — Manual process only
7. **Simplified Auth** — Research routes use simplified auth (no JWT verification)

### Next Steps (Priority Order)

1. Implement research workbench frontend (experiment creation, monitoring, results)
2. Add external data source ingestion (Open-Meteo first, then OpenAQ)
3. Implement non-RL baselines for adaptive monitoring
4. Build simulation environment for RL research
5. Add polynomial/spline calibration models
6. Implement Granger causality for cross-sensor analysis
7. Add model artifact storage (S3/local filesystem)
8. Create automated benchmark reproduction pipeline
9. Implement independent test set evaluation
10. Add real-time data quality monitoring dashboard

### Blocked Items

| Item | Blocker | Status |
|------|---------|--------|
| Physical calibration | No reference instruments | BLOCKED_REFERENCE_DATA_REQUIRED |
| Hardware testing | No Arduino toolchain/hardware | BLOCKED_HARDWARE_REQUIRED |
| External API verification | Some API keys unset | BLOCKED_EXTERNAL_DATA |
| RL training | No simulation environment | NOT_IMPLEMENTED |
| Independent evaluation | No independent test set | BLOCKED_REFERENCE_DATA_REQUIRED |

### Evidence Classification Summary

| Capability | Status |
|-----------|--------|
| Research experiment registry | IMPLEMENTED |
| Data quality assessment | IMPLEMENTED |
| Sensor health assessment | IMPLEMENTED |
| Linear calibration fitting | IMPLEMENTED |
| Calibration model comparison | IMPLEMENTED |
| Virtual sensor eligibility | IMPLEMENTED |
| Cross-sensor correlation | IMPLEMENTED |
| Cross-sensor inconsistency | IMPLEMENTED |
| Experiment prioritization | IMPLEMENTED |
| Model registration/governance | IMPLEMENTED |
| RL adaptive monitoring | NOT_IMPLEMENTED |
| External data ingestion | NOT_IMPLEMENTED |
| Lab experiment protocols | DOCUMENTED |
| Research workbench UI | NOT_IMPLEMENTED |
| Model artifact storage | NOT_IMPLEMENTED |
EOF
Write-Host "Created PERN_RESEARCH_GAPS_AND_NEXT_STEPS.md"