"""Generate benchmark/benchmark-results/data_manifest.json.

Captures provenance for every reference dataset actually used by the frozen
benchmark: source URL, fetch date, row counts, column schema, and SHA-256 of
the cached local copy. Frozen-snapshot discipline: the manifest pins exactly
which bytes the benchmark ran on.
"""
import csv
import hashlib
import json
import pathlib
import sys


def sha256(fp: pathlib.Path) -> str:
    h = hashlib.sha256()
    with fp.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def text_rows_ok(fp: pathlib.Path, sep: str) -> int:
    with fp.open("r", encoding="utf-8", newline="") as f:
        return sum(1 for _ in csv.reader(f, delimiter=sep)) - 1


root = pathlib.Path(__file__).resolve().parents[1]   # benchmark/
cache = root / "bench-data" / "cache"

out = {
    "manifest_version": "1.0.0",
    "generated_utc": None,
    "datasets": [],
}

datasets = out["datasets"]

# ── GHCNh station-year PSVs (real fetched public reference) ────────────────
STATIONS = ["EGI0000HECP", "EGI0000HEPS", "EGM00062440", "EGM00062325"]
YEARS = ["2025", "2026"]
for st in STATIONS:
    for yr in YEARS:
        fp = cache / f"ghcnh_{st}_{yr}.psv"
        if not fp.exists():
            continue
        datasets.append({
            "name": f"ghcnh_{st}_{yr}",
            "source": "NOAA NCEI Global Historical Climate Network Hourly (GHCNh)",
            "url": (f"https://www.ncei.noaa.gov/oa/global-historical-climatology-network/"
                    f"hourly/access/by-station/GHCNh_{st}_por.psv"),
            "url_class": "live (station POR endpoint; year slices from by-year mirrors)",
            "families": ["id=01 base publication"],
            "fetch_date": "2026-10-19",
            "local_copy": str(fp.relative_to(root.parent)),
            "sha256": sha256(fp),
            "rows": text_rows_ok(fp, "|"),
            "schema_note": "pipe-separated; DATE=col2 UTC, temperature=col11 C, temperature_Quality_Code=col13",
        })

# ── station list + docs (provenance snapshot) ─────────────────────────────
for name, desc in [
    ("ghcnh-station-list.csv", "NOAA GHCNh station inventory (id=01 base)"),
    ("ghcnh_DOCUMENTATION.pdf", "GHCNh documentation PDF snapshot"),
    ("ghcnh-columns.pdf", "GHCNh column reference PDF snapshot"),
    ("ghcnh_eg_all.json", "NOAA GHCNh Eglin-style station metadata sample (Egypt subset)"),
]:
    fp = cache / name
    if fp.exists():
        datasets.append({
            "name": name,
            "source": "NOAA NCEI GHCNh",
            "url": "https://www.ncei.noaa.gov/oa/global-historical-climatology-network/hourly/",
            "fetch_date": "2026-10-19",
            "local_copy": str(fp.relative_to(root.parent)),
            "sha256": sha256(fp),
            "rows": None,
            "schema_note": desc,
        })

# ── NASA POWER truth ──────────────────────────────────────────────────────
fp = cache / "power_truth_daily.csv"
if fp.exists():
    datasets.append({
        "name": "power_truth_daily",
        "source": "NASA POWER (API longstanding v1 daily, POINT access)",
        "url": ("https://power.larc.nasa.gov/api/temporal/point/point_daily?"
                "*community=ag parameters=T2M_T2M_MAX_T2M_MIN date-range 2022-01-01..2026-08-31* (16 grid points)"),
        "url_class": "live",
        "families": ["point", "ripe v1 correct"],
        "fetch_date": "2026-10-19",
        "local_copy": str(fp.relative_to(root.parent)),
        "sha256": sha256(fp),
        "rows": text_rows_ok(fp, ","),
        "schema": "latitude,longitude,date,t2m,t2m_max,t2m_min",
        "truth_role": "C1-GRID 6th-round reference (frozen TEST_END embargo 2026-08-31)",
    })

fp = root / "bench-data" / "power_truth_manifest.json"
if fp.exists():
    # the fetch-time manifest: keep verbatim as a nested provenance object
    datasets.append({
        "name": "power_truth_manifest_fetchtime",
        "source": "fetch-time metadata (fetch_power_truth.py)",
        "url": "see benchmark/bench-data/power_truth_manifest.json",
        "local_copy": str(fp.relative_to(root.parent)),
        "sha256": sha256(fp),
    })

# ── Open-Meteo archived NWP (ECMWF IFS 0.25deg previous-runs API) ─────────
fp = cache / "nwp_prevruns_daily.csv"
if fp.exists():
    datasets.append({
        "name": "nwp_prevruns_daily",
        "source": "Open-Meteo Previous Runs API (archived operational ECMWF IFS forecasts)",
        "url": ("previous-runs-api.open-meteo.com/v1/forecast hourly=temperature_2m,"
                "temperature_2m_previous_day1,temperature_2m_previous_day7 models=ecmwf_ifs025 "
                "(20 points x 2024-02..2026-08)"),
        "url_class": "live (per-run archived forecasts)",
        "families": ["previous_dayN = value valid at target as predicted N*24h earlier"],
        "fetch_date": "extends 2026-10-19 (2025-01..2026-08) + 2026-10-22 (2024-02..2024-12) — both under same cache key scheme",
        "local_copy": str(fp.relative_to(root.parent)),
        "sha256": sha256(fp),
        "rows": text_rows_ok(fp, ","),
        "schema": "latitude,longitude,point_key,date,t2m_analysis_mean,t2m_prev_day1_mean,t2m_prev_day7_mean",
        "daily_aggregation": "UTC-00:30..23:30 by (lat,lng,date); >=4 valid hourly obs per day mean; <4 -> NaN",
        "truth_role": "C2 archived-NWP capability + B4_nwp_lean baseline input",
    })

fp = root / "bench-data" / "nwp_prevruns_manifest.json"
if fp.exists():
    datasets.append({
        "name": "nwp_prevruns_manifest_fetchtime",
        "source": "fetch-time metadata (fetch_openmeteo_prevruns.py)",
        "url": "see benchmark/bench-data/nwp_prevruns_manifest.json",
        "local_copy": str(fp.relative_to(root.parent)),
        "sha256": sha256(fp),
    })

# ── GHCNh daily aggregates (derived, but bytes frozen too) ────────────────
fp = cache / "ghcnh_daily.csv"
if fp.exists():
    datasets.append({
        "name": "ghcnh_daily",
        "source": "DERIVED from cached GHCNh station-year PSVs (build_ghcnh_daily.py)",
        "url_class": "derived (input bytes pinned above)",
        "families": ["UTC+2 daily bucket (DST ignored, documented)", ">=4 obs/day mean; <4 dropped", "stations counted if >=75% days >=2025-01-01"],
        "fetch_date": "2026-10-19 (built after cache snapshot)",
        "local_copy": str(fp.relative_to(root.parent)),
        "sha256": sha256(fp),
        "rows": text_rows_ok(fp, ","),
        "schema": "station,date,t_mean,t_max,t_min,n_obs",
        "truth_role": "C1-STA reference (3 frozen eligible stations)",
    })

out["generated_utc"] = None  # filled below
import datetime
out["generated_utc"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S%z")
out["frozen_protocol"] = {
    "protocol_doc": "benchmark/PROTOCOL.md (v1.0.0)",
    "seed": 20261019,
    "folds": "A/B/C per PROTOCOL.md",
    "accept": "conservative strict SUPPORTED (vs both B1 and B3, both CIs exclude 0)",
}

# write canonical location: latest run dir if complete, else bench-data root
runs = sorted((root / "benchmark-results").glob("run_*"))
target = None
for run in reversed(runs):
    if (run / "metrics.json").exists():
        target = run
        break
if target is None:
    out_fp = root / "bench-data" / "data_manifest.json"
else:
    out_fp = target / "data_manifest.json"
out_fp.write_text(json.dumps(out, indent=2))
print(f"wrote {out_fp} ({len(datasets)} datasets) into run {target.name if target else '(no complete run yet)'}")
sys.exit(0)
