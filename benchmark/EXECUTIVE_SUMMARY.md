# PERN Benchmark — Executive Summary

Canonical run: `benchmark/benchmark-results/run_20261022T121409/` · protocol
`benchmark/PROTOCOL.md` v1.0.0 (frozen, seed 20261019) · deterministic (0-diff rerun
verified) · full detail in that run's `report.md`, byte-pinned inputs in
`data_manifest.json`.

**Question under test**: does the served `pern-ai` stack deliver a *demonstrable*
forecast advantage on real public reference data, run through the actual served
inference path?

## Headline verdict (C1-GRID primary track, pooled)

Truth: NASA POWER daily T2M at 16 grid sites · 8,288 paired cases per horizon ·
17 contiguous test months (2025-04..2026-08) · headline gate (≥3,000 cases) **met**.
Verdict = MAE skill > 0 vs persistence (B1) AND vs climatology (B3), both paired
site×ISO-week block-bootstrap CIs excluding zero (B=2000, seed 20261019).

| horizon | verdict | pern MAE | vs B1 | vs B3 | vs raw archived NWP (B4) |
|---|---|---|---|---|---|
| 1d | **SUPPORTED** | 0.878 | +7.7% [+4.1,+10.9] | +48.5% [+46.5,+50.3] | −13.4% [−18.7,−8.6] |
| 7d | NO DEMONSTRATED ADVANTAGE | 1.731 | +9.4% [+5.6,+12.8] | −1.5% [−3.9,+0.9] | −55.2% [−62.2,−48.1] |
| 30d | NO DEMONSTRATED ADVANTAGE | 2.709 | +12.0% [+8.9,+14.9] | −58.8% [−62.4,−55.2] | insufficient (n=0) |

(→ percentages are MAE improvements; negatives mean the opponent is better.)

Plain statement:

1. **The name-the-thing caveat (C2, part 2)** — the value-add of PERN's NWP+MOS /
   ensemble rungs *over the raw archived NWP itself* is **NOT DEMONSTRATED pooled**:
   raw archived ECMWF (Open-Meteo Previous Runs) beats the served center at h=1
   (B4 0.775 vs 0.878) and dramatically at h=7 (B4 1.116 vs 1.731). The blend is
   losing information the raw GCN-family forecast carries. Remediation R-F3.
2. **C2, part 1 — SUPPORTED**: the archived-NWP ingest→serve chain works and real
   operational NWP skill is real on identical paired cases (B4 vs B1 +18.6%
   [+15.0,+22.1], vs B3 +54.6% at h=1; +41.6%/+34.6% at h=7).
3. **Fold-wise nuance**: fold B/C serve `nwp_mos` and win at h=1 and h=7 (6 of 9
   site-horizon cells SUPPORTED); fold A is structurally anomaly-rung-only (its
   calibration window ends 2024-01, before the IFS archive starts 2024-02-08).
4. **h=30**: climatology wins outright (pern −58.8% vs B3); the +2.3 °C warm-biased
   historical normal is the floor — no NWP skill exists at 30 days here.

## C1-STA (station truth) — exploratory, gates NOT met

3 eligible GHCNh stations (< 5 required), 1,534 < 3,000 cases → reported
exploratory/inconclusive per frozen protocol. Negative at all horizons. Mechanistic
diagnosis: the engine binds requests to the nearest POWER grid cell; MOS was fit on
grid-cell observations while station targets sit ~+3 °C off (HECP/ISMAILIA), so
with-NWP transfers worse than without-NWP (h1 1.808 vs 1.170). Remediation R-F2.

## Interval honesty

Pooled h=1 coverage 0.921 vs 0.954 nominal: OK. h=7 (0.878) and h=30 (0.734): MISCAL.
Root cause: conformal table calibrated on anomaly-center residuals but served center
is MOS-blend where NWP is available — fold B h=1 under-covers (0.837), fold C h=1
over-covers (0.995). Fix = per-engine-method conditional recalibration (R-F1).

## EXPL-SERVED (dirty label, not admissible)

The production artifact scores +43.8%/+66.6% vs B1/B3 at h=1 with honest h=1 coverage
(0.970 vs 0.95) — but against its own ERA5-proxy history with selection overlap. Kept
only as the regime contrast.

## Integrity tracks (platform honesty — all PASS)

- **D1 ingestion (24/24)**: real GHCNh/POWER/archived-NWP rows through the served
  normalizer + units layer; units never silently converted, gaps dropped not
  zero-filled, keys never renamed, provenance stamped, ISO instants exact.
- **D3 reference vectors (22/22)**: independent EPA piecewise re-implementation
  matches the parity fixture (18/18 vectors); backend 84/84 + frontend 12/12 vitest
  parity locks pass. One documented discrepancy: shipped PM2.5 AQI table = 2012
  pre-May-2024 breakpoints though the code cites the 2024 AQI TAD (89 FR 16202 moved
  Good upper bound 12.0→9.0, Unhealthy upper →125.4). Inside-consistent everywhere —
  fix = coordinated table+fixture bump (R-F4).
- **E live platform (9/9)**: :3000/:5174 up; sensors/keys/ehi-history 401 at the auth
  gate; fabricated login 401; docs 200; chatbot unavailable-honestly.

## Remediation list (beyond benchmark scope)

- **R-F1** per-engine-method conditional conformal recalibration (h≥7 coverage).
- **R-F2** station-aware MOS when binding to a distant grid cell.
- **R-F3** feed raw archived NWP into the h=7 ensemble (fold-C h=1 already shows
  +21.5% vs B4 when MOS is calibrated on enough data).
- **R-F4** PM2.5 AQI table + parity fixture bump to EPA 2024 breakpoints.
- **R-F5** config.yaml Open-Meteo host name fix (`customer-archive-api` →
  `previous-runs-api`).
- **R-F6** fold-A anomaly-rung-only documentation (done in report; keep enforced).

## Where everything lives

- `benchmark/benchmark-results/run_20261022T121409/` — metrics.json, predictions.csv,
  report.md, data_manifest.json (SHA-256), fig1..fig4, station_manifest.json.
- `benchmark/integrity-results/*.json` — D1/D3/E machine-readable check lists.
- Reproduce: `$env:PYTHONPATH=<root>\benchmark; python -m benchmark_src.run` (~5 min)
  then `make_figures.py` / `make_data_manifest.py` / `make_report.py`.
