"""
PERN Benchmark Suite v2
=======================

Rigorous, leakage-safe evaluation of environmental forecasting models.

Design notes (verified against the actual data, 2026-11-14):

  real_labeled.csv
    1888 rows, 16 sites (lat/lon), 118 daily timestamps (2026-04-12..2026-08-07).
    `target` == next-day `temperature` for the same site (1872/1872 exact).
    -> genuine 1-day-ahead forecasting; today's `temperature` is a valid feature.

  openaq_labeled.csv
    231 rows, 5 city labels mapping to 4 coordinates (Cairo and Cairo_Walkthru
    share identical coordinates and are merged). `target` == next available
    `pm25` for the same site (rounded to 3 dp). Units: µg/m³.
    -> genuine 1-step-ahead; only `pm25` is populated (all other pollutants and
    weather columns are 100% missing, so they are NOT used).

Every feature below is available at prediction time t (no future target values,
no same-row target). Preprocessing is fitted per training fold only.

Output: a single JSON object per (dataset, family) on stdout.
"""

from __future__ import annotations

import json
import sys
import warnings
from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import (
    ExtraTreesRegressor,
    GradientBoostingRegressor,
    HistGradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.linear_model import LinearRegression, Ridge

warnings.filterwarnings("ignore")

SEED = 42
METHODOLOGY_VERSION = "pern-bench-2.1"
ENGINE_VERSION = "pern-ai/benchmark-suite/2.1.0"


# ----------------------------------------------------------------------------
# Dataset loading & feature construction (past-only)
# ----------------------------------------------------------------------------

@dataclass
class Dataset:
    name: str
    frame: pd.DataFrame           # columns: site, ts, target, unit, + raw features
    feature_cols: list[str]
    unit: str
    target_label: str
    horizon_steps: int = 1
    horizon_kind: str = "fixed"   # "fixed" | "next_observation"


def _read(path: str, dataset: str, horizon: int = 1) -> Dataset:
    df = pd.read_csv(path)
    df.columns = [c.strip().lstrip("\ufeff") for c in df.columns]
    df["ts"] = pd.to_datetime(df["ts"])

    if dataset == "real_labeled":
        df["site"] = df["latitude"].astype(str) + "," + df["longitude"].astype(str)
        df = df.sort_values(["site", "ts"]).reset_index(drop=True)
        # Target is the temperature `horizon` days ahead at the same site.
        # Features below are drawn only from day <= t, so no future value leaks.
        df["target"] = df.groupby("site")["temperature"].shift(-horizon)
        df = df.dropna(subset=["target"]).reset_index(drop=True)

        # Past-only features (all known at day t).
        df["lag1"] = df["temperature"]                      # today's temperature
        df["lag2"] = df.groupby("site")["temperature"].shift(1)
        df["roll3"] = df.groupby("site")["temperature"].transform(lambda s: s.rolling(3, min_periods=1).mean())
        df["roll7"] = df.groupby("site")["temperature"].transform(lambda s: s.rolling(7, min_periods=1).mean())
        df["roll7_std"] = df.groupby("site")["temperature"].transform(lambda s: s.rolling(7, min_periods=2).std())
        df["target_lag1"] = df.groupby("site")["target"].shift(1)  # == yesterday's known target
        df["target_lag2"] = df.groupby("site")["target"].shift(2)

        feats = [
            "lag1", "lag2", "roll3", "roll7", "roll7_std", "target_lag1", "target_lag2",
            "temperature_max", "temperature_min", "precipitation", "humidity",
            "wind_speed", "month", "day_of_year", "day_of_week", "latitude", "longitude",
        ]
        df["unit"] = "°C"
        return Dataset(dataset, df, feats, "°C", f"{horizon}-day-ahead temperature", horizon, "fixed")

    if dataset == "openaq_labeled":
        # Merge identical coordinates (Cairo / Cairo_Walkthru).
        df["site"] = df["latitude"].round(5).astype(str) + "," + df["longitude"].round(5).astype(str)
        df = df.sort_values(["site", "ts"]).reset_index(drop=True)

        # target is the next available pm25 for the same site (verified).
        df["target"] = df.groupby("site")["pm25"].shift(-1)
        df = df.dropna(subset=["target"]).reset_index(drop=True)

        # forward-fill pm25 within site using past values only.
        df["pm25_ff"] = df.groupby("site")["pm25"].transform(lambda s: s.ffill())
        df["pm25_ff"] = df.groupby("site")["pm25_ff"].transform(lambda s: s.bfill())  # leading gap only
        df["lag1"] = df["pm25_ff"]
        df["lag2"] = df.groupby("site")["pm25_ff"].shift(1)
        df["roll3"] = df.groupby("site")["pm25_ff"].transform(lambda s: s.rolling(3, min_periods=1).mean())
        df["roll7"] = df.groupby("site")["pm25_ff"].transform(lambda s: s.rolling(7, min_periods=1).mean())
        df["roll7_std"] = df.groupby("site")["pm25_ff"].transform(lambda s: s.rolling(7, min_periods=2).std())
        df["target_lag1"] = df.groupby("site")["target"].shift(1)
        df["target_lag2"] = df.groupby("site")["target"].shift(2)

        feats = ["lag1", "lag2", "roll3", "roll7", "roll7_std", "target_lag1", "target_lag2",
                 "month", "day_of_year", "day_of_week"]
        df["unit"] = "µg/m³"
        return Dataset(dataset, df, feats, "µg/m³", "Next-available-observation PM2.5", 1, "next_observation")

    raise ValueError(f"unknown dataset {dataset}")


# ----------------------------------------------------------------------------
# Models
# ----------------------------------------------------------------------------

class ResidualModel:
    """Model the anomaly (target - persistence) instead of the level.

    Persistence is a strong reference for 1-step-ahead environmental series;
    modelling the residual is a standard, leakage-free way for a learner to
    add value on top of it. Final prediction = lag1 + f(features).
    """

    def __init__(self, base):
        self.base = base

    def fit(self, X, y):
        # X carries `lag1` because it is part of the feature frame; the model
        # never sees the target itself.
        self.base.fit(X, y - X["lag1"].to_numpy(dtype=float))
        return self

    def predict(self, X):
        return X["lag1"].to_numpy(dtype=float) + self.base.predict(X)


def _build_model(name: str) -> Any:
    """Construct only the requested model (avoids building all 9 per call)."""
    if name == "linear_regression":
        return LinearRegression()
    if name == "ridge":
        return Ridge(alpha=1.0, random_state=SEED)
    if name == "random_forest":
        return RandomForestRegressor(n_estimators=60, min_samples_leaf=3, max_features="sqrt",
                                     random_state=SEED, n_jobs=2)
    if name == "extra_trees":
        return ExtraTreesRegressor(n_estimators=60, min_samples_leaf=3, max_features="sqrt",
                                   random_state=SEED, n_jobs=2)
    if name == "gradient_boosting":
        return GradientBoostingRegressor(n_estimators=80, max_depth=3, random_state=SEED)
    if name == "hist_gradient_boosting":
        return HistGradientBoostingRegressor(max_iter=150, random_state=SEED)
    if name == "ridge_residual":
        return ResidualModel(Ridge(alpha=1.0, random_state=SEED))
    if name == "gradient_boosting_residual":
        return ResidualModel(GradientBoostingRegressor(n_estimators=100, max_depth=3, random_state=SEED))
    if name == "hist_gradient_boosting_residual":
        return ResidualModel(HistGradientBoostingRegressor(max_iter=150, random_state=SEED))
    raise ValueError(name)


def model_names() -> list[str]:
    return [
        "linear_regression", "ridge", "random_forest", "extra_trees",
        "gradient_boosting", "hist_gradient_boosting",
        "ridge_residual", "gradient_boosting_residual", "hist_gradient_boosting_residual",
    ]


def build_models() -> dict[str, Any]:
    return {name: _build_model(name) for name in model_names()}


def _baseline(name: str, train: pd.DataFrame, test: pd.DataFrame) -> np.ndarray:
    if name == "persistence":
        return test["lag1"].to_numpy(dtype=float)
    if name == "climatology":
        return np.full(len(test), float(train["target"].mean()))
    if name == "seasonal_naive":
        # Training-period mean per calendar month; fall back to global mean.
        m = train.groupby("month")["target"].mean().to_dict()
        g = float(train["target"].mean())
        return test["month"].map(lambda x: m.get(x, g)).to_numpy(dtype=float)
    raise ValueError(name)


# ----------------------------------------------------------------------------
# Metrics
# ----------------------------------------------------------------------------

def metrics(y_true: np.ndarray, y_pred: np.ndarray, train_naive_mae: float | None = None) -> dict[str, float | None]:
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    ok = np.isfinite(y_true) & np.isfinite(y_pred)
    y_true, y_pred = y_true[ok], y_pred[ok]
    n = len(y_true)
    if n == 0:
        return {"mae": None, "rmse": None, "r2": None, "medae": None, "mase": None, "wape": None, "n_test": 0}

    err = y_pred - y_true
    mae = float(np.mean(np.abs(err)))
    rmse = float(np.sqrt(np.mean(err ** 2)))
    medae = float(np.median(np.abs(err)))
    ss_res = float(np.sum(err ** 2))
    ss_tot = float(np.sum((y_true - y_true.mean()) ** 2))
    r2 = None if ss_tot <= 1e-12 else float(1 - ss_res / ss_tot)
    denom = float(np.sum(np.abs(y_true)))
    wape = None if denom <= 1e-12 else float(np.sum(np.abs(err)) / denom)
    mase = None
    if train_naive_mae and train_naive_mae > 1e-12:
        mase = float(mae / train_naive_mae)
    return {
        "mae": round(mae, 4), "rmse": round(rmse, 4),
        "r2": None if r2 is None else round(r2, 4),
        "medae": round(medae, 4),
        "mase": None if mase is None else round(mase, 4),
        "wape": None if wape is None else round(wape, 4),
        "n_test": int(n),
    }


# ----------------------------------------------------------------------------
# Evaluation families
# ----------------------------------------------------------------------------

def _fit_predict(model: Any, train: pd.DataFrame, test: pd.DataFrame, feats: list[str]) -> np.ndarray:
    med = train[feats].median(numeric_only=True)
    Xtr = train[feats].fillna(med).fillna(0.0)
    Xte = test[feats].fillna(med).fillna(0.0)
    model.fit(Xtr, train["target"])
    return np.asarray(model.predict(Xte), dtype=float)


def _score_all(train: pd.DataFrame, test: pd.DataFrame, feats: list[str]) -> dict[str, dict]:
    naive_mae = float(np.mean(np.abs(train["target"] - train["lag1"]))) if len(train) else None
    out: dict[str, dict] = {}
    for name in ("persistence", "climatology", "seasonal_naive"):
        try:
            out[name] = metrics(test["target"].to_numpy(), _baseline(name, train, test), naive_mae)
        except Exception:
            out[name] = metrics(test["target"].to_numpy(), np.full(len(test), np.nan), naive_mae)
    for name in model_names():
        model = _build_model(name)
        try:
            pred = _fit_predict(model, train, test, feats)
            out[name] = metrics(test["target"].to_numpy(), pred, naive_mae)
        except Exception as exc:  # pragma: no cover - defensive
            out[name] = {"mae": None, "rmse": None, "r2": None, "medae": None,
                         "mase": None, "wape": None, "n_test": 0, "error": str(exc)[:160]}
    return out


def temporal_folds(ds: Dataset, n_folds: int = 4) -> list[dict]:
    dates = np.array(sorted(ds.frame["ts"].unique()))
    if len(dates) < n_folds * 4:
        n_folds = max(2, len(dates) // 8)
    blocks = np.array_split(dates, n_folds + 1)  # first block is initial training only
    folds = []
    for k in range(1, n_folds + 1):
        train_dates = set(np.concatenate(blocks[:k]).tolist())
        test_dates = set(blocks[k].tolist())
        train = ds.frame[ds.frame["ts"].isin(train_dates)]
        test = ds.frame[ds.frame["ts"].isin(test_dates)]
        if len(train) < 20 or len(test) < 5:
            continue
        folds.append({"train": train, "test": test, "train_dates": (str(pd.Timestamp(min(train_dates)).date()), str(pd.Timestamp(max(train_dates)).date())),
                      "test_dates": (str(pd.Timestamp(min(test_dates)).date()), str(pd.Timestamp(max(test_dates)).date()))})
    return folds


def eval_temporal(ds: Dataset) -> dict:
    folds = temporal_folds(ds)
    fold_results, per_model_preds, per_model_actual = [], {}, {}
    for i, f in enumerate(folds, start=1):
        scores = _score_all(f["train"], f["test"], ds.feature_cols)
        fold_results.append({
            "fold": i,
            "train_period": list(f["train_dates"]),
            "evaluation_period": list(f["test_dates"]),
            "n_train": int(len(f["train"])),
            "n_test": int(len(f["test"])),
            "metrics": scores,
        })
        for name in scores:
            per_model_preds.setdefault(name, []).extend(
                _predictions_for(name, f["train"], f["test"], ds.feature_cols)
            )
            per_model_actual.setdefault(name, []).extend(f["test"]["target"].to_numpy(dtype=float).tolist())

    aggregated = _aggregate(fold_results)
    best = min(
        (m for m in aggregated if aggregated[m].get("mae") is not None),
        key=lambda m: aggregated[m]["mae"],
    )

    # Split-conformal 90% intervals for the best model, calibrated on the
    # second-to-last fold and measured on the last fold (never overlapping).
    uncertainty = _conformal(ds, folds, best) if len(folds) >= 2 else {"available": False, "reason": "Insufficient folds"}
    return {
        "family": "temporal_forecast",
        "split_policy": "walk_forward",
        "folds": fold_results,
        "models": aggregated,
        "best_method": best,
        "best_mae": aggregated[best]["mae"],
        "series": {
            "actual": per_model_actual.get(best, []),
            f"{best}_prediction": per_model_preds.get(best, []),
            "persistence_prediction": per_model_preds.get("persistence", []),
        },
        "uncertainty": uncertainty,
    }


def _predictions_for(name: str, train: pd.DataFrame, test: pd.DataFrame, feats: list[str]) -> list[float]:
    if name in ("persistence", "climatology", "seasonal_naive"):
        return _baseline(name, train, test).tolist()
    model = _build_model(name)
    return _fit_predict(model, train, test, feats).tolist()


def _aggregate(fold_results: list[dict]) -> dict:
    models: dict[str, dict] = {}
    names = set()
    for f in fold_results:
        names.update(f["metrics"].keys())
    for name in sorted(names):
        vals = [f["metrics"][name] for f in fold_results if f["metrics"].get(name, {}).get("mae") is not None]
        if not vals:
            models[name] = {"mae": None, "rmse": None, "r2": None, "medae": None, "mase": None,
                            "wape": None, "n_test": 0, "note": "not evaluable"}
            continue
        def mean(key):
            xs = [v[key] for v in vals if v.get(key) is not None]
            return round(float(np.mean(xs)), 4) if xs else None
        model_maes = [v["mae"] for v in vals]
        models[name] = {
            "mae": mean("mae"), "rmse": mean("rmse"), "r2": mean("r2"),
            "medae": mean("medae"), "mase": mean("mase"), "wape": mean("wape"),
            "n_test": int(sum(v["n_test"] for v in vals)),
            "mae_std_across_folds": round(float(np.std(model_maes)), 4) if len(model_maes) > 1 else 0.0,
            "n_folds_evaluated": len(vals),
        }
    return models


def _conformal(ds: Dataset, folds: list[dict], model_name: str) -> dict:
    """Per-fold split-conformal intervals at 90%.

    For each evaluated fold k, calibration uses the residuals of folds < k only.
    The evaluation fold never contributes to its own interval width.
    """
    if len(folds) < 2:
        return {"available": False, "reason": "Insufficient folds"}

    level = 0.90
    per_fold = []
    cal_true, cal_pred = [], []
    for k, f in enumerate(folds):
        if k == 0:
            cal_true.extend(f["test"]["target"].to_numpy(dtype=float).tolist())
            cal_pred.extend(np.asarray(_predictions_for(model_name, f["train"], f["test"], ds.feature_cols), dtype=float).tolist())
            continue

        cal_t = np.asarray(cal_true, dtype=float)
        cal_p = np.asarray(cal_pred, dtype=float)
        ok = np.isfinite(cal_t) & np.isfinite(cal_p)
        n_cal = int(ok.sum())
        if n_cal < 10:
            per_fold.append({"fold": f.get("fold", k + 1), "available": False, "reason": "Calibration sample too small",
                             "n_calibration": n_cal})
            continue

        idx = min(n_cal, int(np.ceil((n_cal + 1) * level)))
        q = float(np.sort(np.abs(cal_t[ok] - cal_p[ok]))[idx - 1])

        test_pred = np.asarray(_predictions_for(model_name, f["train"], f["test"], ds.feature_cols), dtype=float)
        test_true = f["test"]["target"].to_numpy(dtype=float)
        ok2 = np.isfinite(test_pred) & np.isfinite(test_true)
        if ok2.sum() == 0:
            per_fold.append({"fold": f.get("fold", k + 1), "available": False, "reason": "No finite evaluation values",
                             "n_calibration": n_cal})
            continue

        widths = 2 * q
        covered = np.abs(test_true[ok2] - test_pred[ok2]) <= q
        per_fold.append({
            "fold": f.get("fold", k + 1),
            "available": True,
            "level": level,
            "q_abs_residual": round(q, 4),
            "coverage": round(float(np.mean(covered)), 4),
            "mean_width": round(float(widths), 4),
            "n_calibration": n_cal,
            "n_evaluated": int(ok2.sum()),
        })

        # grow the calibration pool with this fold's (now historical) residuals
        cal_true.extend(test_true.tolist())
        cal_pred.extend(test_pred.tolist())

    valid = [x for x in per_fold if x.get("available")]
    if not valid:
        return {"available": False, "reason": "No fold had a usable calibration set", "folds": per_fold}

    return {
        "available": True,
        "method": "split_conformal",
        "level": level,
        "coverage": round(float(np.mean([x["coverage"] for x in valid])), 4),
        "coverage_std_across_folds": round(float(np.std([x["coverage"] for x in valid])), 4) if len(valid) > 1 else 0.0,
        "mean_width": round(float(np.mean([x["mean_width"] for x in valid])), 4),
        "median_width": round(float(np.median([x["mean_width"] for x in valid])), 4),
        "n_calibration": valid[-1]["n_calibration"],
        "n_evaluated": int(sum(x["n_evaluated"] for x in valid)),
        "folds": per_fold,
        "note": ("Prediction intervals (not confidence intervals). Empirical coverage on a "
                 "time-ordered holdout is not a guaranteed future coverage rate: time-series "
                 "dependence and distribution shift can break exchangeability."),
    }


def eval_spatial(ds: Dataset) -> dict:
    sites = sorted(ds.frame["site"].unique())
    if len(sites) < 3:
        return {"family": "spatial_generalization", "split_policy": "leave_site_out",
                "spatial_task": "unseen_site_transfer_with_local_observations",
                "cold_start": {"status": "NOT_EVALUABLE",
                               "reason": "No external weather/geo features exist to predict without a local measurement"},
                "models": {}, "best_method": None, "best_mae": None, "folds": [], "series": {},
                "not_evaluable": True, "reason": "Fewer than 3 distinct sites"}

    dates = np.array(sorted(ds.frame["ts"].unique()))
    cutoff_idx = max(1, int(len(dates) * 0.8))
    cutoff = dates[cutoff_idx - 1]

    site_results, fold_results = {}, []
    all_actual, all_pred, all_persist = [], [], []
    for i, site in enumerate(sites, start=1):
        test = ds.frame[(ds.frame["site"] == site) & (ds.frame["ts"] > cutoff)]
        train = ds.frame[(ds.frame["site"] != site) & (ds.frame["ts"] <= cutoff)]
        if len(train) < 40 or len(test) < 5:
            continue
        scores = _score_all(train, test, ds.feature_cols)
        site_results[site] = scores
        fold_results.append({
            "fold": i, "held_out_site": site,
            "train_period": [str(pd.Timestamp(dates[0]).date()), str(pd.Timestamp(cutoff).date())],
            "evaluation_period": [str(pd.Timestamp(test["ts"].min()).date()), str(pd.Timestamp(test["ts"].max()).date())],
            "n_train": int(len(train)), "n_test": int(len(test)), "metrics": scores,
        })

    if not fold_results:
        return {"family": "spatial_generalization", "split_policy": "leave_site_out",
                "models": {}, "best_method": None, "best_mae": None, "folds": [],
                "sites": {}, "series": {}, "not_evaluable": True,
                "reason": "No site had enough held-out samples"}

    aggregated = _aggregate(fold_results)
    best = min((m for m in aggregated if aggregated[m].get("mae") is not None), key=lambda m: aggregated[m]["mae"])
    # Aggregate series across held-out sites for the chosen model.
    for f, res in zip(fold_results, site_results.values()):
        pass
    for site in site_results:
        test = ds.frame[(ds.frame["site"] == site) & (ds.frame["ts"] > cutoff)]
        train = ds.frame[(ds.frame["site"] != site) & (ds.frame["ts"] <= cutoff)]
        if len(train) < 40 or len(test) < 5:
            continue
        all_actual.extend(test["target"].to_numpy(dtype=float).tolist())
        all_pred.extend(_predictions_for(best, train, test, ds.feature_cols))
        all_persist.extend(_baseline("persistence", train, test).tolist())

    return {
        "family": "spatial_generalization",
        "split_policy": "leave_site_out",
        "spatial_task": "unseen_site_transfer_with_local_observations",
        "cold_start": {"status": "NOT_EVALUABLE",
                       "reason": "Cold-start prediction would require external weather/geo features that are not present in this dataset"},
        "models": aggregated,
        "best_method": best,
        "best_mae": aggregated[best]["mae"],
        "folds": fold_results,
        "sites": site_results,
        "n_sites_total": len(sites),
        "n_sites_evaluated": len(fold_results),
        "partial": len(fold_results) < len(sites),
        "series": {"actual": all_actual, f"{best}_prediction": all_pred, "persistence_prediction": all_persist},
        "uncertainty": {"available": False, "reason": "Spatial holdout does not provide a disjoint calibration set"},
    }


def eval_reference_holdout(ds: Dataset) -> dict:
    dates = np.array(sorted(ds.frame["ts"].unique()))
    split = int(len(dates) * 0.8)
    cutoff = dates[split - 1]
    train = ds.frame[ds.frame["ts"] <= cutoff]
    test = ds.frame[ds.frame["ts"] > cutoff]
    scores = _score_all(train, test, ds.feature_cols)
    best = min((m for m in scores if scores[m].get("mae") is not None), key=lambda m: scores[m]["mae"])
    return {
        "family": "reference_holdout",
        "split_policy": "chronological_holdout",
        "models": scores,
        "best_method": best,
        "best_mae": scores[best]["mae"],
        "folds": [{
            "fold": 1,
            "train_period": [str(pd.Timestamp(dates[0]).date()), str(pd.Timestamp(cutoff).date())],
            "evaluation_period": [str(pd.Timestamp(test["ts"].min()).date()), str(pd.Timestamp(test["ts"].max()).date())],
            "n_train": int(len(train)), "n_test": int(len(test)), "metrics": scores,
        }],
        "series": {
            "actual": test["target"].to_numpy(dtype=float).tolist(),
            f"{best}_prediction": _predictions_for(best, train, test, ds.feature_cols),
            "persistence_prediction": _baseline("persistence", train, test).tolist(),
        },
        "uncertainty": {"available": False, "reason": "Single holdout has no disjoint calibration set"},
    }


# ------------------------------------------------------------ feature ablation

FEATURE_GROUPS = {
    "persistence_only": [],
    "temporal": ["month", "day_of_year", "day_of_week"],
    "environmental": ["temperature_max", "temperature_min", "precipitation", "humidity", "wind_speed"],
    "site_context": ["latitude", "longitude"],
}


def eval_ablation(ds: Dataset) -> dict:
    """Same folds, incrementally added feature groups, one learner per group.

    Reports whether extra information actually helps beyond persistence.
    """
    folds = temporal_folds(ds)
    base_features = [c for c in ("lag1", "lag2", "roll3", "roll7", "roll7_std", "target_lag1", "target_lag2")
                     if c in ds.feature_cols]

    ablations = []
    for group_name, extra in FEATURE_GROUPS.items():
        feats = base_features + [c for c in extra if c in ds.feature_cols]
        if not feats:
            feats = ["lag1"] if "lag1" in ds.feature_cols else ds.feature_cols[:1]

        per_model = {}
        for model_name in ("linear_regression", "hist_gradient_boosting_residual"):
            maes = []
            for f in folds:
                med = f["train"][feats].median(numeric_only=True)
                Xtr = f["train"][feats].fillna(med).fillna(0.0)
                Xte = f["test"][feats].fillna(med).fillna(0.0)
                m = _build_model(model_name)
                m.fit(Xtr, f["train"]["target"])
                pred = np.asarray(m.predict(Xte), dtype=float)
                maes.append(metrics(f["test"]["target"].to_numpy(), pred)["mae"])
            per_model[model_name] = {
                "mae": round(float(np.mean(maes)), 4),
                "mae_std_across_folds": round(float(np.std(maes)), 4),
                "n_folds": len(maes),
            }

        ablations.append({
            "group": group_name,
            "features": feats,
            "n_features": len(feats),
            "models": per_model,
        })

    return {"family": "feature_ablation", "split_policy": "walk_forward", "ablations": ablations}


# ------------------------------------------------------------ openaq horizon audit

def openaq_audit(path: str) -> dict:
    """Describe the actual observation cadence so 'next observation' is not
    mistaken for a fixed 24h forecast."""
    df = pd.read_csv(path)
    df.columns = [c.strip().lstrip("\ufeff") for c in df.columns]
    df["ts"] = pd.to_datetime(df["ts"])
    df["site"] = df["latitude"].round(5).astype(str) + "," + df["longitude"].round(5).astype(str)

    per_site = []
    all_gaps = []
    for site, g in df.sort_values(["site", "ts"]).groupby("site"):
        gaps = g["ts"].diff().dt.total_seconds().dropna() / 3600.0
        all_gaps.extend(gaps.tolist())
        if len(gaps):
            per_site.append({
                "site": site,
                "n_observations": int(len(g)),
                "median_gap_hours": round(float(gaps.median()), 2),
                "min_gap_hours": round(float(gaps.min()), 2),
                "max_gap_hours": round(float(gaps.max()), 2),
                "p90_gap_hours": round(float(gaps.quantile(0.9)), 2),
            })

    gaps = pd.Series(sorted(all_gaps))
    return {
        "family": "openaq_horizon_audit",
        "n_observations": int(len(df)),
        "n_sites": int(df["site"].nunique()),
        "median_gap_hours": round(float(gaps.median()), 2),
        "p10_gap_hours": round(float(gaps.quantile(0.1)), 2),
        "p90_gap_hours": round(float(gaps.quantile(0.9)), 2),
        "min_gap_hours": round(float(gaps.min()), 2),
        "max_gap_hours": round(float(gaps.max()), 2),
        "share_within_24h": round(float((gaps <= 24).mean()), 4),
        "share_within_48h": round(float((gaps <= 48).mean()), 4),
        "per_site": per_site,
        "fixed_24h_forecast": {
            "status": "NOT_EVALUABLE",
            "reason": ("Observation spacing is irregular; there is no 24h-matched target series. "
                       "Matching within tolerance would silently drop most samples."),
        },
        "note": "Target is the NEXT AVAILABLE observation, not a fixed-horizon forecast.",
    }


def main() -> None:
    data_dir = sys.argv[1] if len(sys.argv) > 1 else "data"
    dataset = sys.argv[2] if len(sys.argv) > 2 else "real_labeled"
    family = sys.argv[3] if len(sys.argv) > 3 else "temporal"
    horizon = int(sys.argv[4]) if len(sys.argv) > 4 else 1
    mode = sys.argv[5] if len(sys.argv) > 5 else "eval"

    if dataset == "openaq_labeled" and horizon != 1:
        raise SystemExit("openaq supports next-observation evaluation only")

    ds = _read(f"{data_dir}/{dataset}.csv", dataset, horizon=horizon)

    if mode == "audit":
        payload = openaq_audit(f"{data_dir}/{dataset}.csv")
    elif mode == "ablation":
        payload = eval_ablation(ds)
    elif family == "temporal":
        payload = eval_temporal(ds)
    elif family == "spatial":
        payload = eval_spatial(ds)
    elif family == "reference":
        payload = eval_reference_holdout(ds)
    else:
        raise SystemExit(f"unknown family {family}")

    out = {
        "dataset_id": dataset,
        "target_variable": "target",
        "target_label": ds.target_label,
        "unit": ds.unit,
        "horizon_steps": ds.horizon_steps,
        "horizon_kind": ds.horizon_kind,
        "n_rows": int(len(ds.frame)),
        "n_sites": int(ds.frame["site"].nunique()),
        "features": ds.feature_cols,
        "methodology_version": METHODOLOGY_VERSION,
        "engine_version": ENGINE_VERSION,
        "seed": SEED,
        **payload,
    }
    json.dump(out, sys.stdout)


if __name__ == "__main__":
    main()
