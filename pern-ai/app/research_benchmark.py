"""Phase 3.1 real forecast benchmark + dataset endpoints."""
import hashlib
from pathlib import Path

import numpy as np
import pandas as pd
from fastapi import HTTPException
from pydantic import BaseModel

DATASETS = {
    "real_labeled": {
        "name": "real_labeled.csv",
        "path": "data/real_labeled.csv",
        "target": "target",
        "timestamp": "ts",
    },
}


def _dataset_info(ds_id):
    meta = DATASETS[ds_id]
    p = Path(meta["path"])
    df = pd.read_csv(p)
    fp = hashlib.sha256(p.read_bytes()).hexdigest()
    return {
        "dataset_id": ds_id,
        "name": meta["name"],
        "rows": len(df),
        "columns": list(df.columns),
        "target": meta["target"],
        "timestamp": meta["timestamp"],
        "temporal_start": str(df[meta["timestamp"]].min()),
        "temporal_end": str(df[meta["timestamp"]].max()),
        "missing_total": int(df.isna().sum().sum()),
        "fingerprint": fp,
        "provenance": "external_observation (labeled target)",
    }


class BenchmarkRequest(BaseModel):
    dataset_id: str = "real_labeled"
    split_ratio: float = 0.8


def register_routes(app):
    @app.get("/v1/datasets")
    def list_datasets():
        return {"datasets": [_dataset_info(k) for k in DATASETS]}

    @app.get("/v1/datasets/{dataset_id}")
    def get_dataset(dataset_id: str):
        if dataset_id not in DATASETS:
            raise HTTPException(status_code=404, detail="unknown dataset")
        return _dataset_info(dataset_id)

    @app.post("/v1/benchmark/forecast")
    def benchmark_forecast(req: BenchmarkRequest):
        if req.dataset_id not in DATASETS:
            raise HTTPException(status_code=404, detail="unknown dataset")
        meta = DATASETS[req.dataset_id]
        p = Path(meta["path"])
        df = pd.read_csv(p).sort_values(meta["timestamp"]).reset_index(drop=True)
        split = int(len(df) * req.split_ratio)
        train, test = df.iloc[:split], df.iloc[split:]
        y_test = test[meta["target"]].to_numpy(float)

        pers_pred = test["temperature"].to_numpy(float)
        mae_pers = float(np.mean(np.abs(pers_pred - y_test)))
        rmse_pers = float(np.sqrt(np.mean((pers_pred - y_test) ** 2)))
        bias_pers = float(np.mean(pers_pred - y_test))

        clim = train.groupby("day_of_year")[meta["target"]].mean()
        clim_pred = test["day_of_year"].map(clim).fillna(train[meta["target"]].mean()).to_numpy(float)
        mae_clim = float(np.mean(np.abs(clim_pred - y_test)))
        rmse_clim = float(np.sqrt(np.mean((clim_pred - y_test) ** 2)))
        bias_clim = float(np.mean(clim_pred - y_test))

        ss_res_p = float(np.sum((y_test - pers_pred) ** 2))
        ss_tot = float(np.sum((y_test - np.mean(y_test)) ** 2))
        r2_pers = 1 - ss_res_p / ss_tot if ss_tot > 0 else 0.0
        ss_res_c = float(np.sum((y_test - clim_pred) ** 2))
        r2_clim = 1 - ss_res_c / ss_tot if ss_tot > 0 else 0.0

        return {
            "dataset_id": req.dataset_id,
            "dataset_fingerprint": hashlib.sha256(p.read_bytes()).hexdigest(),
            "split": {"type": "chronological", "ratio": req.split_ratio, "train_rows": len(train), "test_rows": len(test),
                      "train_end": str(train[meta["timestamp"]].iloc[-1]), "test_start": str(test[meta["timestamp"]].iloc[0])},
            "target": meta["target"],
            "methods": {
                "persistence": {"mae": round(mae_pers, 4), "rmse": round(rmse_pers, 4), "bias": round(bias_pers, 4), "r2": round(r2_pers, 4), "n": len(y_test)},
                "climatology": {"mae": round(mae_clim, 4), "rmse": round(rmse_clim, 4), "bias": round(bias_clim, 4), "r2": round(r2_clim, 4), "n": len(y_test)},
            },
            "quality": {"missing_total": int(df.isna().sum().sum()), "rows": len(df)},
            "version": "phase3.1-forecast-benchmark-1.0",
        }
