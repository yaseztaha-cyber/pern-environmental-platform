"""Missing feature honesty for POST /v1/confidence.

A request missing ANY expected artifact feature must fail with HTTP 422
(detail "missing_features: ...") instead of silently scoring zeros; a
request supplying every expected feature keeps returning 200.
"""
import joblib
import numpy as np
import pytest

from app.ml.conformal import cqr_quantile
from app.ml.cv import calibration_split
from app.ml.models import LightGBMQuantile
from app.ml.synthetic import make_synthetic
from fastapi.testclient import TestClient


@pytest.fixture(scope="module")
def ctx(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("model")
    path = str(tmp / "artifact.joblib")

    df = make_synthetic(n_sites=6, days=40, seed=5)
    fit_idx, calib_idx = calibration_split(np.arange(len(df)), df, frac=0.3)
    feats = list(df.drop(columns=["target", "ts"]).select_dtypes(include=[np.number]).columns)
    X = df[feats].to_numpy()
    y = df["target"].to_numpy(dtype=float)
    model = LightGBMQuantile(n_estimators=60, num_leaves=16)
    model.fit(X[fit_idx], y[fit_idx])
    qhat = cqr_quantile(model.predict_interval, X[calib_idx], y[calib_idx], alpha=0.1)
    joblib.dump(
        {
            "features": feats,
            "model": model,
            "model_type": "lightgbm",
            "alpha": 0.1,
            "qhat": qhat,
            "target_std": float(y.std()),
            "reference_stats": {
                c: {"mean": float(np.nanmean(X[:, i])), "std": float(np.nanstd(X[:, i]))}
                for i, c in enumerate(feats)
            },
            "training_sites": [[30.0, 31.0], [30.5, 31.5], [31.0, 30.0]],
            "trained_ts": "2026-08-11T00:00:00+00:00",
        },
        path,
    )

    import app.main as main

    main.MODEL_PATH = path
    main._artifact = None
    main._artifact_loaded = False
    client = TestClient(main.app)

    body = {"latitude": 30.0, "longitude": 31.0}
    supplied = {c: float(i + 1) for i, c in enumerate(feats) if c not in ("latitude", "longitude")}

    return {"client": client, "expected": feats, "body": body, "supplied": supplied}


def test_confidence_ok_when_all_features_provided(ctx):
    client = ctx["client"]
    r = client.post("/v1/confidence", json={**ctx["body"], "features": ctx["supplied"]})
    assert r.status_code == 200
    payload = r.json()
    assert 0.0 <= payload["score"] <= 100.0
    assert payload["lower"] < payload["center"] < payload["upper"]
    assert payload["drift"]["hint"] in ("in-distribution", "off-distribution")


def test_confidence_422_when_a_feature_is_missing(ctx):
    client = ctx["client"]
    missing = next(c for c in ctx["expected"] if c not in ("latitude", "longitude"))
    supplied = {k: v for k, v in ctx["supplied"].items() if k != missing}
    r = client.post("/v1/confidence", json={**ctx["body"], "features": supplied})
    assert r.status_code == 422
    assert f"missing_features: {missing}" in r.json()["detail"]


def test_confidence_422_names_every_unsupplied_feature(ctx):
    """Features the artifact expects but the caller never sent are all named;
    latitude/longitude are auto-filled from the request coordinates."""
    client = ctx["client"]
    expected_missing = [c for c in ctx["expected"] if c not in ("latitude", "longitude")]
    assert expected_missing
    r = client.post("/v1/confidence", json={**ctx["body"], "features": {}})
    assert r.status_code == 422
    assert r.json()["detail"] == f"missing_features: {', '.join(expected_missing)}"
