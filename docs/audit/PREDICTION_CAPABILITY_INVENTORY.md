# Prediction Capability Inventory — Mission R3 (2026-10-23)

Classifies every prediction / inference / scoring surface in the repo and its
evidence status. Evidence vocabulary:

- **Benchmarked (real)** — scored against real observations with a documented,
  leakage-free protocol.
- **Fixture-locked (verified math)** — deterministic formulas pinned by unit
  tests against literature/reference vectors; empirical accuracy NOT claimed.
- **Heuristic (measured)** — project-specific rules ranked against baselines on
  real archives; confidence surfaces declared heuristic, not calibrated.
- **Inconclusive** — cannot be validated with data available in-repo
  (reason stated; not brushed away).
- **Unverified** — no runnable evidence either way.

Canonical frozen artifacts (never edited): `benchmark/benchmark-results/
run_20261022T121409`, `benchmark/PROTOCOL.md`, `EXECUTIVE_SUMMARY.md`.
R3 harness artifacts: `benchmark/evaluation-results/*` (new, additive).

| # | Task | Implementation | Served via | Evidence status | Baseline comparison (this mission) |
|---|---|---|---|---|---|
| 1 | Temperature forecast 1/7/30 d | pern-ai LightGBM + per-method conformal (`app/main.py`, `models/forecast_artifact.joblib`) | `POST /ai-tools/forecast` → pern-ai `/v1/forecast`; Predictions "Calibrated" card | **Benchmarked (real)**: MAE 0.878 / 1.731 / 2.709 °C, coverage 0.921 / 0.878 / 0.734; 7d/30d miscal disclosed (R-SCI-07; R-F1 in code, artifact predates re-run) | Canonical benchmark; NOT re-run (frozen) |
| 2 | EHI outlook cards 24h/48h/7d/30d | pern-frontend `prediction-engine.ts` ensemble (DES+WMA+HW .35/.25/.40) | Predictions "Experimental outlook" cards | **Heuristic (measured)**; confidence heuristic; disclosed C2/F-09 | R3: ensemble temp MAE 3.572→1.161 °C (24h) after HW fix (§3 of PREDICTION_BASELINE_AND_REMEDIATION_R3.md); DES beats persistence 7-30d, loses to climatology at 7d |
| 3 | EHI 30-day projection chart | Predictions.tsx Holt DES flat projection (α .3 β .1) | Predictions chart + 30-day outlook | **Heuristic (measured)** | damped candidate best temp 30d (2.745); flat DES 2.981 vs climatology 2.970 (parity) |
| 4 | ai-analysis: explain-anomaly | `services/ai-analysis.js` LLM + Z-fallback | `/ai-tools/*` routes; AI page | Fixture-locked (unit tests) + **heuristic (measured)** anomaly rule | Section 4 of R3 report: FAR 0-50/10 k, precision 0.67-1.0, recall 0.44-0.53 |
| 5 | ai-analysis: trend | `ai-analysis.js` (analyzeTrendImpl) | AI page trend cards | **Heuristic (measured)**; bounds/confidence declared project-specific | center ≈ persistence at 1d (MAE 0.940 vs 0.938); degrades at 7d (1.822 vs climatology 1.448) |
| 6 | ai-analysis: predictive maintenance | `ai-analysis.js` (predictMaintenanceImpl) | `/ai-tools/maintenance` | **Inconclusive** — no failure labels anywhere in repo; deterministic bands only | Cannot be honestly benchmarked; no fabricated probabilities (R1) |
| 7 | ai-analysis: diagnose | `ai-analysis.js` (diagnoseSensorsImpl) | `/ai-tools/diagnose` | Fixture-locked (threshold tables ref-cited) | N/A (rule table, not performance claim) |
| 8 | Node z-score anomaly detector | `services/anomaly-detector.js` | ingestion pipeline → alerts | **Heuristic (measured)** on daily-archive proxy; telemetry-rate behavior unmeasured | Section 4 of R3 report; MAD alternative considered, not shipped |
| 9 | Wind forecast fetch (Open-Meteo) | `services/wind-engine.js` fetchForecast (TTL 1 h) | Maps/plume UI | **Unverified-live-domain** (provider reachable; accuracy unaudited) | provider-competitor, not evaluable in-repo |
| 10 | Plume trajectory (bell + real-wind gate) | `wind-engine.js` calculatePlumePath | Map overlay | **Inconclusive** — no plume ground truth; refusal when no cached real wind verified in tests | N/A |
| 11 | Virtual-sensor estimators tier 1-4 (21) | `virtual-sensor-estimators/*` | VS pages, EHI inputs | **Fixture-locked** (units/data-integrity tests, R2); empirical device validation pending (R-SCI-02) | Baseline comparison not applicable to physics formulas; documented per-estimator |
| 12 | EHI composite (scientific) | `scientific-ehi.ts` (+ backend parity) | Dashboard/AI/Reports | Fixture-locked + parity tests | Device-history backtest **inconclusive** — dev DB has 0 `ehi_history` rows (probe 2026-10-23); data required |
| 13 | AQI (EPA 2024) | `epa-standards.ts` | Sensors/Compliance/Reports | **Fixture-locked + reference-validated** (22/22 vectors; R2 re-anchored 2024 TAD) | N/A lookup table |
| 14 | pern-ai confidence surfaces | `/v1/confidence` (422 without features), conformal intervals | Predictions card coverage % | **Calibrated** at 1d (0.921); 7d/30d disclosed miscalibration | canonical artifact |
| 15 | Confidence-scoring lib (factors) | `confidence-scoring.ts` statistical confidence | AI page confidence breakdown | **Heuristic (documented)** — factor weights 0.25/0.2/0.2/0.15/0.2 engineering choices | No accuracy claim; honesty-labeled |
| 16 | Trust engine (data-fabric evidence scoring) | `services/trust-engine.js` (B4 gate, cross-device evidence) | public API `/trust`, AI briefing | Fixture-locked (R2 rewrite; 600 backend tests green) | Ranks evidence quality; not a forecast |
| 17 | Automation engine conditions | `services/automation.js`, alert engine | Automation page | Fixture-locked (rule semantics) | Rule executor, not prediction |
| 18 | pern-ai air track (PM2.5 model) | pern-ai `air_artifact.joblib` (stub) + synthetic labels | NOT served to UI | **Inconclusive/unverified-served** — synthetic labels only (R-SCI-03); artifact is a stub | No UI surface consumes it; disclosed |
| 19 | Agriculture forecasts | pern-ai history datasets | NOT visible in UI predictions | **Inconclusive** — synthetic labels for soil/ET/crop (R-SCI-04) | Real-temp track only is benchmarked |
| 20 | Weather API forecast fetch (frontend) | `api-client.ts` Open-Meteo | Weather card | Unverified provider | Competitor data, not a PERN prediction |
| 21 | PernForecastCard + pern-forecast.ts | components/PernForecastCard.tsx | **Orphan UI** (no page imports; Predictions.tsx has its own flow) | Fixture-locked helpers (payload shape tests) | Duplicates Predictions.tsx's `/ai-tools/forecast` flow; documented, not deleted |

## Downstream-consumer map (prediction → UI)

| Prediction surface | Consumed by | Labeling |
|---|---|---|
| pern-ai temperature forecast | Predictions calibrated card | "Calibrated Temperature Forecast", coverage %, model version |
| EHI ensemble outlooks | Predictions experimental cards, Dashboard hero sub-forecasts | "Experimental outlook" amber disclosure (C2/F-09) |
| maintenance/diagnose/trend | AI page | honesty fields (`basis`, `method`, `confidenceBasis`) |
| anomaly flags | ingestion alerts, AI page | z-based, no fabrication into EHI |
| virtual-sensor estimates | VS pages, EHI inputs, automation | provenance + tier/reliance labels (R2) |

## Known gaps this inventory exposes (ranked)

1. **Device-history starvation**: 0 `ehi_history` / 0 `feature_vectors` rows in
   the dev DB — EHI composite and served-value backtests await real device
   accumulation (archive proxies used instead, clearly labeled).
2. **Telemetry-rate anomaly behavior unmeasured** — daily-archive proxy only.
3. **Failure labels absent** — maintenance prediction can never be validated
   without incident history.
4. **Orphan/duplicated forecast UI** (`PernForecastCard`) — risk of divergence
   from `Predictions.tsx` if `/ai-tools/forecast` payload evolves; tracked here.
5. **7d/30d interval miscalibration** (R-SCI-07) — fix shipped in code;
   re-benchmark owned by the parallel stream.
