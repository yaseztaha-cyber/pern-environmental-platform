# PERN — Virtual Sensor Validation Plan

## Overview

This document defines the validation plan for every virtual sensor and derived indicator in PERN. No virtual sensor is considered scientifically validated based solely on unit tests.

## Validation Status Summary

| Sensor | Math Verified | Reference Validated | Empirically Validated | Hardware Validated | Overall |
|--------|--------------|-------------------|---------------------|-------------------|---------|
| AQI (PM2.5) | Yes | Yes (EPA vectors) | No | No | Math + reference only |
| WQI | Yes | Partial (NSF WQI) | No | No | Math only |
| EHI | Yes | Cross-runtime parity | No | No | Math only |
| CAMS Virtual Sensor | Yes | No | No | No | Software only |
| Trust Score | Yes | No | No | No | Software only |

## Validation Requirements by Sensor

### AQI (PM2.5)
- **Intended quantity**: Air Quality Index from PM2.5 concentration
- **Valid range**: 0-500 (AQI), 0-500.4 ug/m3 (PM2.5)
- **Reference**: EPA AQI Technical Assistance Document (40 CFR Part 58 App G)
- **Co-location protocol**: N/A (formula-based, no physical sensor)
- **Metrics**: Exact integer match with EPA calculator
- **Acceptance**: 100% match with official EPA AQI calculator for all breakpoints
- **Missing**: Real PM2.5 measurements to validate against ground truth
- **Status**: Mathematically verified via parity tests (22/22 D3 checks)

### WQI
- **Intended quantity**: Water Quality Index from water parameters
- **Valid range**: 0-100
- **Reference**: NSF Water Quality Index (Brown et al. 1970)
- **Co-location protocol**: N/A (formula-based)
- **Metrics**: MAE vs independent NSF WQI implementation
- **Acceptance**: MAE < 1.0 vs reference implementation
- **Missing**: Real water quality measurements; full NSF WQI requires more parameters than currently collected
- **Status**: Mathematically verified for available parameters; simplified fallback (pH-deviation penalty) is NOT full NSF WQI

### EHI
- **Intended quantity**: Environmental Health Index composite
- **Valid range**: 18-96 (clamped)
- **Reference**: None (engineering-defined weights 30/25/20/15/10)
- **Co-location protocol**: N/A (derived from multiple sensors)
- **Metrics**: Cross-runtime parity (backend + frontend)
- **Acceptance**: Backend and frontend produce identical results for same inputs
- **Missing**: No standard defines these weights; no empirical validation against health outcomes
- **Status**: Cross-runtime parity verified; weights are engineering choices, not validated

### CAMS Virtual Sensor
- **Intended quantity**: Satellite-derived air quality concentrations
- **Valid range**: Pollutant-specific (NO2: 0-200 ug/m3, O3: 0-300 ug/m3, etc.)
- **Reference**: CAMS reanalysis documentation
- **Co-location protocol**: Deploy co-located physical sensors; compare virtual vs physical readings
- **Metrics**: RMSE, MAE, bias per pollutant
- **Acceptance**: RMSE < 0.5 * target std for each pollutant
- **Missing**: Co-located physical sensors; real CAMS API key for live data
- **Status**: Software verified; simulated fallback properly labeled

### Trust Score
- **Intended quantity**: Data source reliability score
- **Valid range**: 0-1 (or null for insufficient evidence)
- **Reference**: None (engineering-defined weights)
- **Co-location protocol**: N/A (meta-metric)
- **Metrics**: Software test coverage
- **Acceptance**: Unknown factors never inflate score; null returned for insufficient evidence
- **Missing**: Empirical calibration against actual data quality
- **Status**: Software verified (12 trust-engine tests)

## Required Validation Steps (Blocked)

1. **Co-located sensor deployment** — Deploy physical sensors next to virtual sensor locations; compare readings over 30+ days
2. **Reference instrument comparison** — Use EPA-grade instruments as ground truth
3. **Spatial interpolation validation** — Compare virtual sensor values at unobserved points with nearby physical sensors
4. **Temporal stability** — Verify virtual sensor consistency over seasonal variations
5. **Uncertainty quantification** — Establish prediction intervals for virtual sensor estimates

## Non-Claims

- No virtual sensor is claimed to be scientifically validated
- No virtual sensor is claimed to be physically calibrated
- No virtual sensor is claimed to replace physical monitoring
- Formula correctness does not imply empirical accuracy
- Software tests do not establish scientific validity

---

## 2026-10-27/28 update — ML/reward-penalty benchmark executed (pointer appended; prior text above unchanged)

The tiered-estimator registry was audited and benchmarked. Machine-readable
source of truth: `pern-frontend/src/lib/virtual-sensor-estimators/status.ts`
(`ESTIMATOR_AUDIT` — 21 estimators — and `COMPOSITE_AUDIT` — 10 composites),
with the reward/acceptance machinery in `reward.ts` (reward-v1.0.0).

Frozen benchmark run: **`benchmark/virtual-sensors/`** (protocol v1.0.0,
`PROTOCOL.md` frozen before scoring; §10 pre-registers the verdict). Artifacts:
`virtual_sensor_inventory.json` (31 subjects + formula-audit checks, 10/11
PASS with the documented vdp constant-family difference REPORTED),
`dataset_manifest.json` (dev DB snapshot: sensor_readings 20×`unknown`,
device_readings 88×`unknown` + 2×`forecast`, demo_readings 20×`simulated` —
**zero** policy-eligible paired reference rows),
`benchmark_results.json`, per-target `predictions/*.json` (all honest empty
records) and `VIRTUAL_SENSOR_ML_BENCHMARK.md` with count-only charts.

**Run verdict (pre-registered class reached): `INSUFFICIENT REFERENCE DATA —
NOT SAFE TO CLAIM VALIDATION`.** Simulated rows / `demo_readings` are
excluded as `FABRICATED_TARGETS` hard rejections; `unknown`-provenance legacy
rows are `INVALID_PROVENANCE` for validation claims and counted
informationally only. No estimator/composite may be labeled validated; the
`metadata.ts` rSquared values remain project-defined illustrative anchors.
Formula-level corrections locked by tests: WBGT re-attribution (BOM sWBGT,
not Stull 2011), NH₃ fraction-of-TAN via exact Emerson pKa (`%`, not
ppm-at-assumed-TAN), pH/turbidity estimates disabled
(`UNSUPPORTED_INPUTS`), evapotranspiration/UV labeled application-defined
proxies.
