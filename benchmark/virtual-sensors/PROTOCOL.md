# Virtual-Sensor Estimator Benchmark — PROTOCOL (FROZEN)

Frozen on 2026-10-28 **before any paired-pair counts or decision outputs were
computed** for this run. Any later change to provenance policy, evidence gates,
metrics or decision mapping must be documented as a protocol revision.

Benchmark protocol version: **1.0.0**
Scope version: estimators as committed on 2026-10-27 (audit pass in
`pern-frontend/src/lib/virtual-sensor-estimators/`).

This protocol is subordinate to the frozen platform benchmark
(`benchmark/PROTOCOL.md` v1.0.0) and covers ONLY the frontend virtual-sensor
estimator layer (21 single-target estimators + 10 composite indices = 31
subjects). It reuses no scores from the forecast benchmark.

---

## 1. Scope

| ID | Capability under evaluation |
|----|------------------------------|
| VS-INST | Full inventory classification of every served estimator/composite (category A–E, target, inputs, formula basis, defects, corrections) |
| VS-DATA | Evidence-availability audit: how many paired (estimate, reference) samples the platform actually holds, under the provenance policy (§4) |
| VS-FORM | Formula-level verification of corrected implementations against independent in-house re-implementations (psychrometrics, Rothfusz, Emerson) — math verification, never a field-validation claim |
| VS-DEC | Finalized selection decision per subject under the reward-and-penalty framework (reward-v1.0.0, acceptance gates v1.0.0) |

Explicit out-of-scope claims: physical sensor accuracy, satellite grid-cell
virtual sensors (`virtual_sensors` backend table — a different system),
ML-supervised skill, "validated" labels of any kind.

## 2. Statistical paradigm (non-negotiable)

- **Supervised regression selection ONLY where genuine reference labels exist.**
  This is NOT reinforcement learning: there is no sequential decision
  environment, no actions, no environment feedback. Candidates would be
  estimation methods scored against a baseline on identical masked paired
  samples.
- **No candidate exists in this codebase to score against a learned
  alternative.** The reward/acceptance machinery (`reward.ts`) is exercised
  only (a) via unit tests on documented fixtures and (b) as the FROZEN gate
  definition for any future candidate. Every subject in this run therefore
  concludes BEFORE any candidate-vs-baseline comparison.

## 3. Inventory honesty contract

- Registry counts are RUNTIME facts: `N estimated + 10 composites` on a live
  page; the registry is 21 estimators + 10 composites = 31 audited subjects.
  Counts must never be invented or force-frozen to a number.
- `vph` (pH) and `vtb` (turbidity) are DISABLED (return null always,
  UNSUPPORTED_INPUTS). They remain in the registry as recorded corrections.
- All `metadata.ts` `rSquared` numbers are PROJECT-DEFINED ILLUSTRATIVE
  ANCHORS (`basis: 'project-defined'`): never measured against PERN data,
  never presented as local validation, and used only by internal scoring.
- The estimator `confidence` field is an UNGRADED internal input-coverage
  score. It is never a probability and never a validation metric.

## 4. Provenance policy (frozen before scoring)

Data pools (backend `pern-backend/models/connection.js`):

| Pool | Table | Policy |
|------|-------|--------|
| Measured device readings | `sensor_readings` rows with `provenance = 'measured'`/**verifiable ingestion provenance** | Eligible for paired evidence |
| Legacy unverified rows | `sensor_readings` rows with `provenance = 'unknown'` (pre-F-05 ingest; device can NOT be re-attested) | **Not eligible** for metric computation under this protocol: provenance unverifiable ⇒ per `HARD_REJECTION_REASONS.INVALID_PROVENANCE`, using them to claim validation would be a hard rejection. Reported as *informational counts only*. |
| Simulated rows | `sensor_readings`/`device_readings` with `provenance = 'simulated'`, and ALL `demo_readings` (F-05: seed/demo dataset) | **Excluded entirely** — simulated samples are `FABRICATED_TARGETS` hard rejections; never paired, never counted as evidence |
| External observations | `external_readings` (satellite grid system) | Out of scope for these 31 subjects |

Reference labels required per target come from `ESTIMATE_REAL_KEY`
(`validation.ts`): vco2→co2, vpm25→pm25, vdo→dO, vph→ph, vnh3→nh3, vtb→tb.
The other 15 estimators have NO real-sensor reference column in the platform ⇒
evidence availability is structurally zero.

## 5. Evidence gates (frozen; identical to status.ts)

| n valid paired samples | Level | Licenses |
|---|---|---|
| n < 3 | `none` | NO metric — status INSUFFICIENT_DATA; metrics null, never fake zeros |
| 3–29 | `exploratory` | EXPLORATORY diagnostics only — never presented as validation |
| 30–99 | `preliminary` | PRELIMINARY (diversity/temporal review required) — model-selection input, not deployment proof |
| ≥ 100 | `candidate` | Candidate for VALIDATED evaluation — STILL requires acceptance gates (§6) |

VALIDATED is reachable ONLY through reward.ts acceptance gates v1.0.0:
≥10 % held-out MAE improvement vs baseline on the same pairs, no RMSE/bias
regression > 5 %, zero physical-constraint violations, missing outputs < 5 %,
evidence ≥ preliminary, not pareto-dominated; leakage/fabricated targets/
invalid provenance/metric tampering are HARD REJECTIONS that no score can
offset.

## 6. Metric null rule (frozen)

For any subject with gate level `none`: MAE/RMSE/MBE/R²/min/max are reported
as **null**. A fabricated 0.0, a placeholder, or a simulated-row-derived
number is FORBIDDEN. `sufficient = false`.

## 7. Decision mapping (frozen)

| Situation | Decision |
|---|---|
| Formula defect found and corrected (disabled/renamed/re-attributed) | `FORMULA_CORRECTION_REQUIRED` → recorded as applied; subject keeps target status (UNSUPPORTED_INPUTS / KEEP_EXISTING) |
| Inputs cannot identify the target | `UNSUPPORTED_INPUTS` |
| Target is a proxy; formula documented correctly | `EXPERIMENTAL_ONLY` |
| Formula mathematically verified, no replacement evidence exists | `KEEP_EXISTING` |
| Reference data absent (< 3 valid pairs) | subject status `INSUFFICIENT_DATA` — nothing replaced, no performance claim |
| Candidate passed §5 gates on held-out reference data | `REPLACE_WITH_VALIDATED_MODEL` (impossible in this run — see verdict) |

## 8. Formula-audit checks (frozen fixtures)

For VS-FORM, independent in-house re-implementations (written WITHOUT importing
the estimator) are compared against the served implementations at fixed
fixtures: Magnus dew point (both constant families), Rothfusz heat index
anchors (86 °F/70 %, NWS rules), absolute humidity recompute, cloud-base
same-form, Emerson pKa exact at T ∈ {0, 10, 20, 25} °C, PPFD 0.0185 lx→µmol
factor (~2000 at 100 klux), solar 0.0079 factor. Tolerances: ≤ 0.06 °C or
≤ 1 % relative unless documented (documented constant-family differences are
reported, not pass/fail). These are MATH checks only.

## 9. Artifacts (written by the run, immutable after)

- `virtual_sensor_inventory.json` — 31 subjects, full audit fields, anchor classification, formula-check results.
- `dataset_manifest.json` — DB snapshot: row counts by provenance pool, device coverage, per-target paired counts (informational + policy-compliant), SQL, retrieval UTC timestamps. NO sensor payload dumps.
- `benchmark_results.json` — per subject: audit entry + evidence counts + gate/status + decision + formula checks + reward-verdict emissions.
- `predictions/<subject>.json` — per-target prediction records at gate level `exploratory+`; for `none`-level subjects an HONEST empty record with the reason (no fabricated rows).
- `VIRTUAL_SENSOR_ML_BENCHMARK.md` — human report; charts restricted to evidence counts, status distribution, category/decision distribution. ANY model-comparison chart is FORBIDDEN here because no candidate exists.

## 10. Expected-final-verdict pre-registration

The verdict class is PRE-REGISTERED (this is the purpose of the run): if the
policy-compliant evidence pool contains < 3 valid paired samples per subject —
and the platform provably holds no verified reference measurements for the
five reference-keyed targets — the run MUST conclude
**`INSUFFICIENT REFERENCE DATA` / `NOT SAFE TO CLAIM VALIDATION`** with no
per-subject metrics emitted. Upgrading any subject requires a NEW protocol
version + real co-located reference measurements with verifiable provenance.
