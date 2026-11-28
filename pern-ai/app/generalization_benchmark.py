"""Phase 3.2 generalization benchmark."""
import hashlib
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import HTTPException
from pydantic import BaseModel
from sklearn.linear_model import LinearRegression


def _load():
    p = Path("data/real_labeled.csv")
    df = pd.read_csv(p).sort_values("ts").reset_index(drop=True)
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


def _baselines(train, test):
    y_test = test["target"].to_numpy(float)
    out = {}
    out["persistence"] = _metrics(y_test, test["temperature"].to_numpy(float))
    clim = train.groupby("day_of_year")["target"].mean()
    clim_pred = test["day_of_year"].map(clim).fillna(train["target"].mean()).to_numpy(float)
    out["climatology"] = _metrics(y_test, clim_pred)
    ma_val = float(train["target"].tail(7).mean())
    out["moving_average"] = _metrics(y_test, np.full(len(y_test), ma_val))
    feats = ["temperature", "humidity", "wind_speed", "month", "day_of_year"]
    lr = LinearRegression().fit(train[feats].to_numpy(float), train["target"].to_numpy(float))
    lr_pred = lr.predict(test[feats].to_numpy(float))
    out["linear_regression"] = _metrics(y_test, lr_pred)
    return out, clim


def run_generalization(split_ratio=0.8, seed=42):
    df, p = _load()
    split = int(len(df) * split_ratio)
    train, test = df.iloc[:split].copy(), df.iloc[split:].copy()
    rng = np.random.default_rng(seed)

    base, clim = _baselines(train, test)

    windows = []
    n = len(df)
    win_size = n // 5
    for i in range(3):
        tr_end = win_size * (2 + i)
        te_end = min(tr_end + win_size, n)
        tr = df.iloc[:tr_end]
        te = df.iloc[tr_end:te_end]
        if len(te) < 10:
            continue
        b, _ = _baselines(tr, te)
        windows.append({"window": i + 1, "train_rows": len(tr), "test_rows": len(te),
                        "train_end": str(tr["ts"].iloc[-1]), "test_start": str(te["ts"].iloc[0]),
                        "metrics": b})

    q1, q2 = train["temperature"].quantile([0.33, 0.67])
    cond = {}
    for label, mask in [("low", test["temperature"] <= q1),
                        ("mid", (test["temperature"] > q1) & (test["temperature"] <= q2)),
                        ("high", test["temperature"] > q2)]:
        sub = test[mask]
        if len(sub) < 5:
            cond[label] = {"n": len(sub), "note": "insufficient samples"}
            continue
        m = _metrics(sub["target"].to_numpy(float), sub["temperature"].to_numpy(float))
        cond[label] = {"n": len(sub), "persistence": m}

    y_true = test["target"].to_numpy(float)
    y_pred = test["temperature"].to_numpy(float)
    boot_maes = []
    for _ in range(1000):
        idx = rng.integers(0, len(y_true), len(y_true))
        boot_maes.append(float(np.mean(np.abs(y_pred[idx] - y_true[idx]))))
    ci_lo = float(np.percentile(boot_maes, 2.5))
    ci_hi = float(np.percentile(boot_maes, 97.5))

    clim_pred = test["day_of_year"].map(clim).fillna(train["target"].mean()).to_numpy(float)
    diffs = []
    for _ in range(1000):
        idx = rng.integers(0, len(y_true), len(y_true))
        m_p = np.mean(np.abs(y_pred[idx] - y_true[idx]))
        m_c = np.mean(np.abs(clim_pred[idx] - y_true[idx]))
        diffs.append(m_p - m_c)
    diff_ci = (float(np.percentile(diffs, 2.5)), float(np.percentile(diffs, 97.5)))

    missing_results = {}
    for rate in (0.1, 0.2, 0.3):
        masked = test["temperature"].to_numpy(float).copy()
        nmask = int(len(masked) * rate)
        idx = rng.choice(len(masked), nmask, replace=False)
        masked[idx] = np.nan
        imputed = np.where(np.isnan(masked), train["temperature"].mean(), masked)
        missing_results[f"rate_{int(rate*100)}pct"] = _metrics(y_true, imputed)

    spatial = {"status": "NOT_EVALUABLE_SINGLE_LOCATION", "unique_locations": int(df[["latitude", "longitude"]].drop_duplicates().shape[0])}

    return {
        "dataset_id": "real_labeled",
        "dataset_fingerprint": hashlib.sha256(Path("data/real_labeled.csv").read_bytes()).hexdigest(),
        "primary_split": {"train_rows": len(train), "test_rows": len(test), "ratio": split_ratio},
        "baselines": base,
        "rolling_origin": windows,
        "condition_breakdown": cond,
        "bootstrap_ci_persistence_mae": {"ci_95": [round(ci_lo, 4), round(ci_hi, 4)], "seed": seed},
        "paired_bootstrap_persistence_vs_climatology_mae_diff": {"ci_95": [round(diff_ci[0], 4), round(diff_ci[1], 4)], "seed": seed},
        "missing_data_sensitivity": missing_results,
        "spatial_generalization": spatial,
        "version": "phase3.2-generalization-1.0",
    }


class GenRequest(BaseModel):
    split_ratio: float = 0.8
    seed: int = 42


def register_routes(app):
    @app.post("/v1/benchmark/generalization")
    def gen(req: GenRequest):
        return run_generalization(req.split_ratio, req.seed)
