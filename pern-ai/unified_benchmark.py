"""Phase 3.6 unified multi-horizon benchmarking runner.

Runs all benchmark suites across both datasets (real_labeled.csv and
openaq_labeled.csv) and emits a consolidated JSON report.

Usage:
    python unified_benchmark.py [--out models/unified_benchmark.json]
"""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
OUT = ROOT / "models" / "unified_benchmark.json"

REAL = DATA / "real_labeled.csv"
OPENAQ = DATA / "openaq_labeled.csv"


def _metrics(y_true, y_pred):
    y_true = np.asarray(y_true, float)
    y_pred = np.asarray(y_pred, float)
    mask = np.isfinite(y_true) & np.isfinite(y_pred)
    if not mask.any():
        return {"mae": None, "rmse": None, "bias": None, "r2": None, "n": 0}
    y_true = y_true[mask]
    y_pred = y_pred[mask]
    mae = float(np.mean(np.abs(y_pred - y_true)))
    rmse = float(np.sqrt(np.mean((y_pred - y_true) ** 2)))
    bias = float(np.mean(y_pred - y_true))
    ss_res = float(np.sum((y_true - y_pred) ** 2))
    ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
    r2 = 1 - ss_res / ss_tot if ss_tot > 0 else 0.0
    return {"mae": round(mae, 4), "rmse": round(rmse, 4), "bias": round(bias, 4), "r2": round(r2, 4), "n": len(y_true)}


def _forecast_baselines(df, target_col="target", feat_col="temperature", split_ratio=0.8):
    """Phase 3.1-style forecast benchmark: same-row persistence on chronological test."""
    df = df.sort_values("ts").reset_index(drop=True)
    split = int(len(df) * split_ratio)
    train, test = df.iloc[:split], df.iloc[split:]
    y_test = test[target_col].to_numpy(float)
    pers_pred = test[feat_col].to_numpy(float)
    out = {}
    out["persistence"] = _metrics(y_test, pers_pred)
    clim = train.groupby("day_of_year")[target_col].mean()
    clim_pred = test["day_of_year"].map(clim).fillna(train[target_col].mean()).to_numpy(float)
    out["climatology"] = _metrics(y_test, clim_pred)
    return {
        "train_rows": len(train),
        "test_rows": len(test),
        "methods": out,
    }


def _multihorizon_per_site(df, target_col="target", feat_col="temperature",
                            horizons=(1, 3, 7, 14), split_ratio=0.8):
    """Phase 3.3-style multi-horizon: per-site same-site temporal forecasting."""
    df = df.copy()
    df["site_id"] = df.groupby(["latitude", "longitude"]).ngroup()
    site_train, site_test = [], []
    for _, g in df.groupby("site_id"):
        g = g.sort_values("ts").reset_index(drop=True)
        split = int(len(g) * split_ratio)
        site_train.append(g.iloc[:split])
        site_test.append(g.iloc[split:])
    train = pd.concat(site_train, ignore_index=True)
    test = pd.concat(site_test, ignore_index=True)

    clim = train.groupby("day_of_year")[target_col].mean()
    global_mean = float(train[target_col].mean())

    results = {}
    for h in horizons:
        y_true_list, pers_list, clim_list = [], [], []
        for _, g in test.groupby("site_id"):
            g = g.sort_values("ts").reset_index(drop=True)
            origins = list(range(len(g) - h))
            for o in origins:
                y_true_list.append(g[target_col].iloc[o + h])
                pers_list.append(g[feat_col].iloc[o])
                clim_list.append(clim.get(g["day_of_year"].iloc[o + h], global_mean))
        n = len(y_true_list)
        if n < 5:
            results[f"h{h}"] = {"error": "insufficient samples", "n": n}
            continue
        results[f"h{h}"] = {
            "horizon_steps": h,
            "persistence": _metrics(np.array(y_true_list, float), np.array(pers_list, float)),
            "climatology": _metrics(np.array(y_true_list, float), np.array(clim_list, float)),
        }
    return {
        "train_rows": len(train),
        "test_rows": len(test),
        "sites": int(df["site_id"].nunique()),
        "horizons": results,
    }


def _spatial_holdout(df, target_col="target", feat_col="pm25",
                     holdout_fraction=0.4, seed=42):
    """Spatial holdout: train on subset of sites, evaluate on held-out sites."""
    df = df.sort_values(["latitude", "longitude", "ts"]).reset_index(drop=True)
    site_keys = list(df.groupby(["latitude", "longitude"]).groups.keys())
    n_sites = len(site_keys)
    n_holdout = max(1, int(n_sites * holdout_fraction))
    rng = np.random.default_rng(seed)
    holdout_idx = set(rng.choice(n_sites, size=n_holdout, replace=False).tolist())

    train_sites = [k for i, k in enumerate(site_keys) if i not in holdout_idx]
    holdout_sites = [k for i, k in enumerate(site_keys) if i in holdout_idx]

    train = df[df.set_index(["latitude", "longitude"]).index.isin(train_sites)].copy()
    holdout = df[df.set_index(["latitude", "longitude"]).index.isin(holdout_sites)].copy()

    split = int(len(train) * 0.8)
    tr = train.iloc[:split].copy()
    te = train.iloc[split:].copy()

    def baselines(tr_df, te_df):
        y_test = te_df[target_col].to_numpy(float)
        feat_pred = te_df[feat_col].to_numpy(float)
        out = {}
        out["persistence"] = _metrics(y_test, feat_pred)
        clim = tr_df.groupby("day_of_year")[target_col].mean()
        clim_pred = te_df["day_of_year"].map(clim).fillna(tr_df[target_col].mean()).to_numpy(float)
        out["climatology"] = _metrics(y_test, clim_pred)
        return out

    train_baselines = baselines(tr, te)
    holdout_results = {}
    for site_key in holdout_sites:
        lat, lng = site_key
        hs = holdout[holdout.set_index(["latitude", "longitude"]).index == site_key].copy()
        if len(hs) < 5:
            continue
        city = hs["city"].iloc[0] if "city" in hs.columns else "unknown"
        site_baselines = baselines(train, hs)
        holdout_results[f"{city}_{lat}_{lng}"] = {
            "city": city,
            "latitude": float(lat),
            "longitude": float(lng),
            "n_rows": len(hs),
            "baselines": site_baselines,
        }

    return {
        "n_sites_total": n_sites,
        "n_sites_train": len(train_sites),
        "n_sites_holdout": len(holdout_sites),
        "train_rows": len(train),
        "holdout_rows": len(holdout),
        "train_baselines_on_chronological_test": train_baselines,
        "spatial_holdout_results": holdout_results,
    }


def main():
    report = {
        "version": "phase3.6-unified-benchmark-1.0",
        "datasets": {},
    }

    # ---- real_labeled.csv ----
    if REAL.exists():
        df = pd.read_csv(REAL)
        df["ts"] = pd.to_datetime(df["ts"])
        fp = hashlib.sha256(REAL.read_bytes()).hexdigest()
        report["datasets"]["real_labeled"] = {
            "path": str(REAL),
            "fingerprint": fp,
            "rows": len(df),
            "sites": int(df.groupby(["latitude", "longitude"]).ngroups),
            "forecast_benchmark": _forecast_baselines(df, target_col="target", feat_col="temperature"),
            "multihorizon": _multihorizon_per_site(df, target_col="target", feat_col="temperature"),
        }

    # ---- openaq_labeled.csv ----
    if OPENAQ.exists():
        df = pd.read_csv(OPENAQ)
        df["ts"] = pd.to_datetime(df["ts"])
        fp = hashlib.sha256(OPENAQ.read_bytes()).hexdigest()
        report["datasets"]["openaq_labeled"] = {
            "path": str(OPENAQ),
            "fingerprint": fp,
            "rows": len(df),
            "sites": int(df.groupby(["latitude", "longitude"]).ngroups),
            "forecast_benchmark": _forecast_baselines(df, target_col="target", feat_col="pm25"),
            "multihorizon": _multihorizon_per_site(df, target_col="target", feat_col="pm25"),
            "spatial_holdout": _spatial_holdout(df, target_col="target", feat_col="pm25"),
        }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
    print("Unified benchmark written ->", OUT)
    print(json.dumps({
        "datasets": {k: {"rows": v["rows"], "sites": v["sites"]} for k, v in report["datasets"].items()},
    }, indent=2))
    return report


if __name__ == "__main__":
    main()
