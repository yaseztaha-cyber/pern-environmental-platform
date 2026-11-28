"""Benchmark core constants: folds, paths, seeds (mirrors benchmark/config.yaml).

Frozen by benchmark/PROTOCOL.md v1.0.0 -- any change must bump the protocol
version and re-freeze BEFORE any scoring happens.
"""
from pathlib import Path

SEED = 20261019
TEST_END = "2026-08-31"
HORIZONS = (1, 7, 30)

ROOT = Path(__file__).resolve().parents[2]          # repo root
PERN_AI = ROOT / "pern-ai"
BENCH = ROOT / "benchmark"
CACHE = BENCH / "bench-data" / "cache"
RESULTS = BENCH / "benchmark-results"
ARTIFACTS_DIR = BENCH / "artifacts"

# max squared distance (size units) for a station to bind to a grid site is
# irrelevant here: the served engine binds every (lat,lng) to its nearest site.

FOLDS = {
    "A": {"train_end": "2025-03-31", "test": ("2025-04-01", "2025-09-30")},
    "B": {"train_end": "2025-09-30", "test": ("2025-10-01", "2026-03-31")},
    "C": {"train_end": "2026-03-31", "test": ("2026-04-01", "2026-08-31")},
}

TRAIN_START = "2022-01-01"

# GHCNh station cohort (frozen from cache/ghcnh_daily.csv; Baltim excluded by
# the >=40%-of-test-window gate, validated per fold in the eligibility probe)
STATION_COHORT = [
    {"id": "EGI0000HECP", "lat": 30.049, "lng": 31.840, "name": "CAPITAL INTL ARPT"},
    {"id": "EGI0000HEPS", "lat": 31.279, "lng": 32.240, "name": "PORT SAID"},
    {"id": "EGM00062440", "lat": 30.600, "lng": 32.250, "name": "ISMAILIA"},
]

LATS = [30.0, 30.5, 31.0, 31.5]
LNGS = [30.5, 31.0, 31.5, 32.0]
GRID_SITES = [(la, lo) for la in LATS for lo in LNGS]  # order = production site index


def site_index(lat, lng):
    d2 = (lat - GRID_SITES[0][0]) ** 2  # placeholder; real lookup uses numpy
    return min(range(len(GRID_SITES)),
               key=lambda i: (GRID_SITES[i][0] - lat) ** 2 + (GRID_SITES[i][1] - lng) ** 2)
