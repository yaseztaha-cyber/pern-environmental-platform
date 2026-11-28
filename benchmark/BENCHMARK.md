# PERN Scientific Benchmark

Real-data concept validation for the served `pern-ai` forecasting stack. It answers one
question with frozen, pre-registered rules: **does the stack demonstrate a forecast
advantage on real public reference data, through the actual served inference path?**

- Protocol (frozen, pre-registered): [`PROTOCOL.md`](PROTOCOL.md) — v1.0.0, seed
  20261019. Nothing here may change mid-run.
- Configuration: [`config.yaml`](config.yaml) — data sources, eligibility, folds,
  baselines, gates.
- Code: `benchmark_src/` (package), executed as `python -m benchmark_src.run` from
  `pern-ai/` with `$env:PYTHONPATH` pointing at this `benchmark/` folder.
- Latest canonical results: `benchmark-results/run_20261022T121409/` — start with
  `report.md` and [`EXECUTIVE_SUMMARY.md`](EXECUTIVE_SUMMARY.md).

## Current one-line verdict (C1-GRID primary, pooled, gate met)

At 1-day lead the served stack is SUPPORTED (beats persistence and climatology with
CIs excluding zero) but is *itself beaten by raw archived NWP*; at 7d/30d no advantage
over climatology is demonstrated. Stations track: exploratory-negative with a
diagnosed nearest-grid MOS transfer problem. Details and all numbers:
`benchmark-results/run_20261022T121409/report.md`.

## How to run

```pwsh
# from repo root
$env:PYTHONPATH = "<abs path to>\benchmark"
cd pern-ai
.\.venv\Scripts\python.exe -m benchmark_src.run              # ~5 min, deterministic
```

Artifacts land in `benchmark/benchmark-results/run_<UTC>/` (metrics.json,
predictions.csv, station_manifest.json, config_fingerprint.json) and
`benchmark/artifacts/run_<UTC>/`; generate post-hoc with:

```pwsh
.\.venv\Scripts\python.exe ..\benchmark\bench-data\make_figures.py         # fig1..fig4
.\.venv\Scripts\python.exe ..\benchmark\bench-data\make_data_manifest.py   # SHA-256 manifest
.\.venv\Scripts\python.exe ..\benchmark\bench-data\make_report.py          # report.md
```

## How verdicts are decided (conservative-strict application)

`SUPPORTED BY THIS BENCHMARK` requires MAE skill > 0 against BOTH persistence (B1)
and climatology (B3), with paired site×ISO-week block-bootstrap CIs excluding zero
(B=2000, seed 20261019) — strictly harder than the frozen "worse-of-two-baselines"
rule. Verdicts are computed by `benchmark_src/statistics.py` and emitted inside
pooled blocks of `metrics.json` (keys `skill_point`, `ci_low`, `ci_high`, flat
`skill_<m1>_vs_<m2>`).

## Tracks

- **C1-GRID** (primary): POWER daily T2M truth at 16 grid sites; headline gate
  ≥3,000 pooled cases/horizon. `pooled` blocks in metrics.json carry the headline.
- **C1-STA** (headline-gated, exploratory): GHCNh station truth; needs ≥5 stations
  and ≥3,000 cases — currently 3 stations / 1,534 cases → labeled exploratory,
  never admissible as headline.
- **EXPL-SERVED** (dirty, labeled): production artifact evaluated against its own
  internal history (selection overlap) — regime contrast only.
- **C2** (capability of the archived-NWP chain): two pooled comparisons — B4 vs
  engine-baselines (archival works) and pern vs B4 (value-add of the blend rungs).

## Integrity tracks (platform honesty, separate from skill)

Run from repo root with Node; results into `integrity-results/*.json`:

```pwsh
node benchmark\integrity\d1_ingestion_integrity.js   # real rows -> served normalizer
node benchmark\integrity\d3_indices_integrity.js     # parity fixture vs independent EPA impl
node benchmark\integrity\e_live_platform.js          # live :3000/:5174 honesty probes (stack up)
```

Run A is a documented anomaly (calibration window predates the IFS archive start
2024-02-08) — never silently retried; see report §Threats. A script-style regression
check for the engine patch lives at `benchmark/tests/test_fast_vol_patch.py` (run it
directly as a python script).

## Ground rules

1. Protocol frozen pre-benchmark; any change = new protocol version + fresh run.
2. No hand-typed numbers in `report.md` — everything programmatic from metrics.json.
3. Reference snapshots are hash-pinned (`data_manifest.json` at the canonical run;
   source caches under `bench-data/cache/`); fetched only from documented public
   endpoints.
4. Negative and exploratory results are reported as-is; no verdict inflation.
5. Truth/NWP snapshots are fetched by `bench-data/fetch_*.py` into
   `bench-data/cache/` and hash-pinned (`*_manifest.json`); nobody edits cached data.
