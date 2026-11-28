"""Phase 3.5 spatial holdout validation on independent OpenAQ data.

Trains baselines on a subset of OpenAQ stations and evaluates on held-out
stations to measure spatial generalization.  Also runs multi-horizon
validation on each held-out station independently.

Output: pern-ai/models/openaq_spatial_holdout.json
"""
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data" / "openaq_labeled.csv"
OUT = ROOT / "models" / "openaq_spatial_holdout.json"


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


def _baselines(train, test):
    y_test = test["target"].to_numpy(float)
    out = {}
    out["persistence"] = _metrics(y_test, test["pm25"].to_numpy(float))
    clim = train.groupby("day_of_year")["target"].mean()
    clim_pred = test["day_of_year"].map(clim).fillna(train["target"].mean()).to_numpy(float)
    out["climatology"] = _metrics(y_test, clim_pred)
    ma_val = float(train["target"].tail(7).mean())
    out["moving_average"] = _metrics(y_test, np.full(len(y_test), ma_val))
    feats = ["pm25", "pm10", "no2", "so2", "o3", "month", "day_of_year", "day_of_week"]
    avail = [f for f in feats if f in train.columns and train[f].notna().any()]
    if avail:
        lr = LinearRegression().fit(train[avail].fillna(0).to_numpy(float), train["target"].to_numpy(float))
        lr_pred = lr.predict(test[avail].fillna(0).to_numpy(float))
        out["linear_regression"] = _metrics(y_test, lr_pred)
    return out


def run_spatial_holdout(holdout_fraction=0.4, seed=42):
    df = pd.read_csv(DATA)
    df["ts"] = pd.to_datetime(df["ts"])
    df = df.sort_values(["latitude", "longitude", "ts"]).reset_index(drop=True)

    sites = df.groupby(["latitude", "longitude"]).ngroups
    site_keys = list(df.groupby(["latitude", "longitude"]).groups.keys())
    n_sites = len(site_keys)
    n_holdout = max(1, int(n_sites * holdout_fraction))
    rng = np.random.default_rng(seed)
    holdout_idx = set(rng.choice(n_sites, size=n_holdout, replace=False).tolist())

    train_sites = [k for i, k in enumerate(site_keys) if i not in holdout_idx]
    holdout_sites = [k for i, k in enumerate(site_keys) if i in holdout_idx]

    train = df[df.set_index(["latitude", "longitude"]).index.isin(train_sites)].copy()
    holdout = df[df.set_index(["latitude", "longitude"]).index.isin(holdout_sites)].copy()

    # Chronological split within train for hyperparameter-free evaluation
    split = int(len(train) * 0.8)
    tr = train.iloc[:split].copy()
    te = train.iloc[split:].copy()

    train_baselines = _baselines(tr, te)

    # Evaluate train-baselines on held-out stations (spatial generalization)
    holdout_results = {}
    for site_key in holdout_sites:
        hs = holdout[holdout.set_index(["latitude", "longitude"]).index == site_key].copy()
        if len(hs) < 5:
            continue
        lat, lng = site_key
        city = hs["city"].iloc[0] if "city" in hs.columns else "unknown"
        site_baselines = _baselines(train, hs)
        holdout_results[f"{city}_{lat}_{lng}"] = {
            "city": city,
            "latitude": float(lat),
            "longitude": float(lng),
            "n_rows": len(hs),
            "date_start": str(hs["ts"].min()),
            "date_end": str(hs["ts"].max()),
            "baselines": site_baselines,
        }

    # Multi-horizon on each held-out station
    mh_results = {}
    for site_key in holdout_sites:
        hs = holdout[holdout.set_index(["latitude", "longitude"]).index == site_key].copy().sort_values("ts")
        if len(hs) < 10:
            continue
        lat, lng = site_key
        city = hs["city"].iloc[0] if "city" in hs.columns else "unknown"
        horizons = [1, 3, 7, 14]
        station_mh = {}
        for h in horizons:
            origins = list(range(len(hs) - h))
            if len(origins) < 3:
                station_mh[f"h{h}"] = {"error": "insufficient samples", "n": len(origins)}
                continue
            y_true = hs["target"].iloc[[o + h for o in origins]].to_numpy(float)
            pers_pred = hs["pm25"].iloc[origins].to_numpy(float)
            clim = hs.groupby("day_of_year")["target"].mean()
            clim_pred = np.array([clim.get(hs["day_of_year"].iloc[o + h], hs["target"].mean()) for o in origins], float)
            station_mh[f"h{h}"] = {
                "horizon_steps": h,
                "n": len(origins),
                "persistence": _metrics(y_true, pers_pred),
                "climatology": _metrics(y_true, clim_pred),
            }
        mh_results[f"{city}_{lat}_{lng}"] = {
            "city": city,
            "latitude": float(lat),
            "longitude": float(lng),
            "horizons": station_mh,
        }

    result = {
        "dataset_id": "openaq_labeled",
        "dataset_fingerprint": hashlib.sha256(DATA.read_bytes()).hexdigest(),
        "n_sites_total": n_sites,
        "n_sites_train": len(train_sites),
        "n_sites_holdout": len(holdout_sites),
        "holdout_fraction": holdout_fraction,
        "seed": seed,
        "train_rows": len(train),
        "holdout_rows": len(holdout),
        "train_baselines_on_chronological_test": train_baselines,
        "spatial_holdout_results": holdout_results,
        "multihorizon_on_holdout": mh_results,
        "version": "phase3.5-spatial-holdout-1.0",
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, indent=2, default=str), encoding="utf-8")
    print(json.dumps({
        "n_sites_total": n_sites,
        "n_sites_train": len(train_sites),
        "n_sites_holdout": len(holdout_sites),
        "train_rows": len(train),
        "holdout_rows": len(holdout),
        "train_baselines": train_baselines,
    }, indent=2))
    print(f"wrote -> {OUT}")
    return result


if __name__ == "__main__":
    run_spatial_holdout()
