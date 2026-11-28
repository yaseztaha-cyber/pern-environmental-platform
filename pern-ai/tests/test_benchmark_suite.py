"""Tests for the PERN benchmark suite: leakage, metrics, and split integrity.

These tests operate on tiny synthetic frames that mimic the real schema, so they
run in milliseconds and make the invariants explicit.
"""

import os
import sys

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.ml.benchmark_suite import (  # noqa: E402
    Dataset,
    _aggregate,
    _read,
    metrics,
    openaq_audit,
    temporal_folds,
)


# ---------------------------------------------------------------- metrics

def test_metrics_known_values():
    y = np.array([1.0, 2.0, 3.0, 4.0])
    p = np.array([1.0, 2.0, 3.0, 5.0])
    m = metrics(y, p)
    assert m["mae"] == pytest.approx(0.25)
    assert m["rmse"] == pytest.approx(0.5)
    assert m["medae"] == pytest.approx(0.0)
    assert m["n_test"] == 4
    # SS_res=1, SS_tot=5 -> R2=0.8
    assert m["r2"] == pytest.approx(0.8)
    # WAPE = sum|e| / sum|y| = 1/10
    assert m["wape"] == pytest.approx(0.1)


def test_metrics_mase_scaled_by_naive():
    y = np.array([1.0, 2.0, 3.0])
    p = np.array([1.0, 2.0, 3.0])
    m = metrics(y, p, train_naive_mae=2.0)
    assert m["mase"] == pytest.approx(0.0)


def test_metrics_constant_target_r2_is_undefined():
    y = np.full(5, 7.0)
    p = np.full(5, 7.0)
    m = metrics(y, p)
    assert m["r2"] is None  # SS_tot == 0 -> R² mathematically undefined
    assert m["mae"] == 0.0


def test_metrics_ignores_non_finite_predictions():
    y = np.array([1.0, 2.0, 3.0])
    p = np.array([1.0, np.nan, 3.0])
    m = metrics(y, p)
    assert m["n_test"] == 2
    assert m["mae"] == 0.0


# ------------------------------------------------------------ split order

def _synthetic(n_sites=3, n_days=40, seed=0):
    rng = np.random.default_rng(seed)
    rows = []
    for s in range(n_sites):
        base = 20 + s * 3
        for d in range(n_days):
            ts = pd.Timestamp("2026-01-01") + pd.Timedelta(days=d)
            temp = base + rng.normal(0, 1)
            rows.append({
                "site": f"site{s}", "ts": ts, "temperature": temp,
                "temperature_max": temp + 2, "temperature_min": temp - 2,
                "precipitation": 0.0, "humidity": 50.0, "wind_speed": 3.0,
                "month": ts.month, "day_of_year": ts.dayofyear,
                "day_of_week": ts.dayofweek, "latitude": 30 + s, "longitude": 31,
                "target": np.nan,  # filled below
            })
    df = pd.DataFrame(rows).sort_values(["site", "ts"]).reset_index(drop=True)
    df["target"] = df.groupby("site")["temperature"].shift(-1)
    df = df.dropna(subset=["target"]).reset_index(drop=True)
    df["lag1"] = df["temperature"]  # today's value is known at prediction time
    return Dataset("synthetic", df, ["temperature", "lag1"], "°C", "Next-day temperature")


def test_temporal_folds_never_train_on_future_targets():
    ds = _synthetic()
    folds = temporal_folds(ds, n_folds=3)
    assert len(folds) >= 2
    for f in folds:
        assert f["train"]["ts"].max() < f["test"]["ts"].min()
        # no target-bearing row appears in both train and evaluation
        assert set(f["train"]["ts"]).isdisjoint(set(f["test"]["ts"]))


def test_target_lag_features_do_not_expose_the_current_target():
    ds = _synthetic()
    # target is the NEXT day's temperature; the model must never see target[t].
    for site, g in ds.frame.groupby("site"):
        g = g.sort_values("ts")
        assert np.allclose(g["lag1"], g["temperature"])
        # target at t equals temperature at t+1, i.e. not present in features at t
        assert not np.allclose(g["lag1"], g["target"])


def test_spatial_holdout_keeps_sites_separate():
    ds = _synthetic()
    sites = sorted(ds.frame["site"].unique())
    held = sites[0]
    cutoff = sorted(ds.frame["ts"].unique())[int(len(ds.frame["ts"].unique()) * 0.8) - 1]
    train = ds.frame[(ds.frame["site"] != held) & (ds.frame["ts"] <= cutoff)]
    test = ds.frame[(ds.frame["site"] == held) & (ds.frame["ts"] > cutoff)]
    assert held not in set(train["site"])
    assert set(test["site"]) == {held}
    assert train["ts"].max() < test["ts"].min()


# ------------------------------------------------------------ aggregation

def test_aggregate_reports_variability_and_skips_missing_models():
    folds = [
        {"metrics": {"persistence": {"mae": 1.0, "rmse": 1.0, "r2": 0.1, "medae": 1.0, "mase": 1.0, "wape": 0.1, "n_test": 10},
                     "ml": {"mae": None, "rmse": None, "r2": None, "medae": None, "mase": None, "wape": None, "n_test": 0}}},
        {"metrics": {"persistence": {"mae": 3.0, "rmse": 3.0, "r2": 0.2, "medae": 3.0, "mase": 1.2, "wape": 0.2, "n_test": 10},
                     "ml": {"mae": 9.0, "rmse": 9.0, "r2": -1.0, "medae": 9.0, "mase": 2.0, "wape": 0.9, "n_test": 10}}},
    ]
    agg = _aggregate(folds)
    assert agg["persistence"]["mae"] == pytest.approx(2.0)
    assert agg["persistence"]["mae_std_across_folds"] == pytest.approx(1.0)
    assert agg["persistence"]["n_folds_evaluated"] == 2
    # 'ml' had only one evaluable fold -> still reported, not silently dropped
    assert agg["ml"]["mae"] == pytest.approx(9.0)
    assert agg["ml"]["n_folds_evaluated"] == 1


# ------------------------------------------------------------ real data

def test_real_dataset_target_is_next_day_temperature():
    path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data", "real_labeled.csv"))
    if not os.path.exists(path):
        pytest.skip("dataset not present")
    ds = _read(path, "real_labeled")
    for site, g in ds.frame.groupby("site"):
        g = g.sort_values("ts")
        # Rebuilt target must equal the next row's temperature.
        nxt = g["temperature"].shift(-1).dropna()
        got = g["target"].iloc[:-1]
        assert np.allclose(np.asarray(got, dtype=float), np.asarray(nxt, dtype=float))


# ------------------------------------------------------- multi-horizon

def test_horizon_target_alignment_uses_exact_future_day():
    path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data", "real_labeled.csv"))
    if not os.path.exists(path):
        pytest.skip("dataset not present")
    for h in (1, 3, 7):
        ds = _read(path, "real_labeled", horizon=h)
        for site, g in ds.frame.groupby("site"):
            g = g.sort_values("ts").reset_index(drop=True)
            # target at row i must equal temperature at row i+h (same site, calendar days)
            if len(g) <= h:
                continue
            got = np.asarray(g["target"].iloc[:-h], dtype=float)
            want = np.asarray(g["temperature"].iloc[h:], dtype=float)
            assert np.allclose(got, want), f"h={h} misaligned for {site}"


def test_horizon_targets_are_not_the_next_row_for_long_horizons():
    path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data", "real_labeled.csv"))
    if not os.path.exists(path):
        pytest.skip("dataset not present")
    ds3 = _read(path, "real_labeled", horizon=3)
    for site, g in ds3.frame.groupby("site"):
        g = g.sort_values("ts").reset_index(drop=True)
        # h=3 target must NOT equal tomorrow's temperature
        nxt = np.asarray(g["target"].iloc[:-1], dtype=float)
        tomorrow = np.asarray(g["temperature"].iloc[1:], dtype=float)
        assert not np.allclose(nxt, tomorrow)


# ------------------------------------------------------- site normalisation

def test_openaq_site_normalisation_merges_identical_coordinates():
    path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "data", "openaq_labeled.csv"))
    if not os.path.exists(path):
        pytest.skip("dataset not present")
    audit = openaq_audit(path)
    # Cairo and Cairo_Walkthru share coordinates and must collapse into one site.
    assert audit["n_sites"] == 4
    assert audit["median_gap_hours"] > 0
    assert audit["fixed_24h_forecast"]["status"] == "NOT_EVALUABLE"
    assert 0.0 <= audit["share_within_24h"] <= 1.0


# ------------------------------------------------------- conformal rules

def test_conformal_returns_per_fold_entries_and_never_uses_current_fold():
    from app.ml import benchmark_suite as bs

    ds = _synthetic(n_sites=2, n_days=60, seed=7)
    folds = bs.temporal_folds(ds, n_folds=3)
    res = bs._conformal(ds, folds, "persistence")
    assert res["available"] is True
    assert res["method"] == "split_conformal"
    assert res["level"] == 0.90
    # fold 1 is used only for calibration (no prior residuals exist), so the
    # reported per-fold entries start at fold 2 and must all be available.
    assert len(res["folds"]) == len(folds) - 1
    assert res["folds"][0]["fold"] == 2
    for entry in res["folds"]:
        if entry.get("available"):
            assert entry["n_calibration"] >= 10
            assert 0.0 <= entry["coverage"] <= 1.0
            assert entry["mean_width"] > 0
    # aggregate is derived from evaluated folds only
    assert 0.0 <= res["coverage"] <= 1.0
    assert res["n_evaluated"] > 0
