"""Load benchmark input tables from the frozen cache directory."""
import csv
from pathlib import Path

from . import protocol


def load_power_truth():
    """{(lat,lng): {date: t2m}} daily-mean 2m temperature (degC) from NASA POWER."""
    out = {}
    p = protocol.CACHE / "power_truth_daily.csv"
    with open(p, encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            lat = float(r["latitude"]); lng = float(r["longitude"])
            v = r["t2m"]
            if v == "" or v == "-999.0":
                continue
            out.setdefault((lat, lng), {})[r["date"]] = float(v)
    return out


def load_station_truth(min_obs_day=4):
    """{station_id: {date: {"t_mean": float, "n_obs": int}}} GHCNh daily means."""
    out = {}
    p = protocol.CACHE / "ghcnh_daily.csv"
    with open(p, encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            n = int(r["n_obs"])
            out.setdefault(r["station"], {})[r["date"]] = {
                "t_mean": float(r["t_mean"]), "t_max": float(r["t_max"]),
                "t_min": float(r["t_min"]), "n_obs": n,
            }
    return out


def load_nwp_prevruns():
    """{(lat,lng): {date: {"analysis": float, "d1": float, "d7": float}}} degC daily means.

    Values may be NaN (missing) when <4 valid hourly obs existed for that day.
    """
    import math
    out = {}
    p = protocol.CACHE / "nwp_prevruns_daily.csv"
    with open(p, encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            key = (float(r["latitude"]), float(r["longitude"]))

            def num(v):
                return math.nan if v == "" else float(v)

            out.setdefault(key, {})[r["date"]] = {
                "analysis": num(r["t2m_analysis_mean"]),
                "d1": num(r["t2m_prev_day1_mean"]),
                "d7": num(r["t2m_prev_day7_mean"]),
            }
    return out
