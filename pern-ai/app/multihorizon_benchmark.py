"""Phase 3.3 multi-horizon forecasting benchmark (real data, per-site)."""
import hashlib
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import HTTPException
from pydantic import BaseModel


def _load():
    p = Path("data/real_labeled.csv")
    df = pd.read_csv(p).sort_values(["latitude", "longitude", "ts"]).reset_index(drop=True)
    df["site_id"] = df.groupby(["latitude", "longitude"]).ngroup()
    return df, p


def _metrics(y_true, y_pred):
    y_true = np.asarray(y_true, float)
    y_pred = np.asarray(y_pred, float)
    mae = float(np.mean(np.abs(y_pred - y_true)))
    rmse = float(np.sqrt(np.mean((y_pred - y_true) ** 2)))
    bias = float(np.mean(y_pred - y_true))
    ss_res = float(np.sum((y_true - y_pred) ** 2))
    ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
    r2 = 1 - ss_res / ss_tot if ss_tot > 0 else 0.0
    return {"mae": round(mae, 4), "rmse": round(rmse, 4), "bias": round(bias, 4), "r2": round(r2, 4), "n": len(y_true)}


def run_multihorizon(horizons=(1, 3, 7, 14), split_ratio=0.8):
    df, p = _load()

    # Per-site chronological split
    site_train, site_test = [], []
    for _, g in df.groupby("site_id"):
        g = g.sort_values("ts").reset_index(drop=True)
        split = int(len(g) * split_ratio)
        site_train.append(g.iloc[:split])
        site_test.append(g.iloc[split:])
    train = pd.concat(site_train, ignore_index=True)
    test = pd.concat(site_test, ignore_index=True)

    # climatology from train (global across sites)
    clim = train.groupby("day_of_year")["target"].mean()
    global_mean = float(train["target"].mean())

    results = {}
    for h in horizons:
        y_true_list, pers_list, clim_list = [], [], []
        for _, g in test.groupby("site_id"):
            g = g.sort_values("ts").reset_index(drop=True)
            origins = list(range(len(g) - h))
            if len(origins) < 1:
                continue
            y_true_list.extend([g["target"].iloc[o + h] for o in origins])
            pers_list.extend([g["temperature"].iloc[o] for o in origins])
            clim_list.extend([clim.get(g["day_of_year"].iloc[o + h], global_mean) for o in origins])
        n = len(y_true_list)
        if n < 5:
            results[f"h{h}"] = {"error": "insufficient same-site samples", "n": n}
            continue
        results[f"h{h}"] = {
            "horizon_steps": h,
            "elapsed": "%d steps (sampling ~daily, per-site same-site)" % h,
            "n": n,
            "persistence": _metrics(np.array(y_true_list, float), np.array(pers_list, float)),
            "climatology": _metrics(np.array(y_true_list, float), np.array(clim_list, float)),
        }
    return {
        "dataset_id": "real_labeled",
        "dataset_fingerprint": hashlib.sha256(p.read_bytes()).hexdigest(),
        "train_rows": len(train),
        "test_rows": len(test),
        "sites": int(df["site_id"].nunique()),
        "horizons": results,
        "version": "phase3.3-multihorizon-2.0-per-site",
    }


class MHRequest(BaseModel):
    horizons: list = [1, 3, 7, 14]
    split_ratio: float = 0.8


def register_routes(app):
    @app.post("/v1/benchmark/multihorizon")
    def mh(req: MHRequest):
        return run_multihorizon(tuple(req.horizons), req.split_ratio)
