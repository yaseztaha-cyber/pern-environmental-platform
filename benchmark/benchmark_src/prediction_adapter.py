"""PERN benchmark // prediction adapter (protocol C1 / EXPL-SERVED).

Builds per-fold *benchmark-local* artifacts with the exact production recipe
(H helpers imported verbatim from pern-ai build_forecast_artifact.py /
eval_horizons.py) on fold-truncated POWER-truth series, then scores every case
through the real served engine (`app.ml.forecast.ForecastEngine`).

Nothing in pern-ai is executed against its production state except
ForecastEngine class code; production artifacts are never written to.
"""
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

PERN_AI = Path(__file__).resolve().parents[2] / "pern-ai"
sys.path.insert(0, str(PERN_AI))

from app.ml.metrics import rmse  # noqa: E402
from app.ml.mos import MOSModel, blend_weights  # noqa: E402
from app.ml.quantile_ensemble import QuantileEnsemble  # noqa: E402
from eval_horizons import (  # noqa: E402
    ALPHA, CALIB_FRAC, build_center, build_series, conditional_calibration,
)

from .protocol import FOLDS, GRID_SITES, TRAIN_START

ANOMALY_HARMONICS = 3
ANOMALY_WINDOW = 1


def fold_series_sites(power_truth, fold):
    """Series list in production site order, truncated to the fold-train window.

    Each row is labeled by the NEXT day's value (same convention as
    data/real_history_3y.csv): dates at j, vals[j] = t2m(j); the pair set uses
    (j, k=j+1) indices via the k offset in pair construction -> identical to
    the artifact builder's (i, j, k=j+h) indexing.
    """
    sites = []
    for (lat, lng) in GRID_SITES:
        cell = power_truth.get((float(lat), float(lng)), {})
        dates, vals = [], []
        for d in sorted(cell):
            if d > FOLDS[fold]["train_end"]:
                break
            dates.append(pd.Timestamp(d))
            vals.append(float(cell[d]))
        sites.append((np.asarray(dates), np.asarray(vals, dtype=float)))
    return sites


def _fold_split(sites, h):
    """60/40 per-site split *within* the fold-train slice (production `_split`)."""
    cal_pairs, ev = [], []
    for site_i, (dates, vals) in enumerate(sites):
        n = len(vals)
        pairs = list(range(n - h))
        n_cal = int(len(pairs) * CALIB_FRAC)
        for idx in pairs[:n_cal]:
            cal_pairs.append((site_i, idx, idx + h))
        for idx in pairs[n_cal:]:
            ev.append((site_i, idx, idx + h))
    return cal_pairs, ev


def _nwp_map_from_arch(sites, arch_by_site, h):
    """{(site, target_date): archived d_h forecast mean} for the fold slice."""
    out = {}
    for i, (dates, _vals) in enumerate(sites):
        sub = arch_by_site.get((float(GRID_SITES[i][0]), float(GRID_SITES[i][1])), {})
        for d in (pd.Timestamp(t).normalize() for t in dates):
            rec = sub.get(d.strftime("%Y-%m-%d"))
            if rec is None:
                continue
            v = rec.get(f"d{h}")
            if v is not None and np.isfinite(v):
                out[(i, d)] = float(v)
    return out


def _mos_layer(sites, nwp_map, anomaly, h):
    mos = MOSModel(horizon=h)
    site_triples = {}
    cal_err = {"anomaly": [], "normal": [], "mos": []}
    for i, j, k in _fold_split(sites, h)[0]:
        date_k = pd.Timestamp(sites[i][0][k]).normalize()
        nwp_k = nwp_map.get((i, date_k), float("nan"))
        a_j = sites[i][1][j] - anomaly.normal(i, j)
        obs_k = sites[i][1][k]
        if np.isfinite(nwp_k) and np.isfinite(a_j) and np.isfinite(obs_k):
            site_triples.setdefault(i, []).append((nwp_k, a_j, obs_k))
        cal_err["anomaly"].append(obs_k - anomaly(i, j, k))
        cal_err["normal"].append(obs_k - anomaly.normal(i, k))
    for i, triples in site_triples.items():
        arr = np.asarray(triples, float)
        mos.fit(i, arr[:, 0], arr[:, 1], arr[:, 2])
    if site_triples:
        cal_err["mos"] = np.concatenate([
            np.asarray(t, float)[:, 2]
            - mos.center(i, np.asarray(t, float)[:, 0], np.asarray(t, float)[:, 1])
            for i, t in site_triples.items()
        ])
    skill = {c: float(-np.mean(np.asarray(e) ** 2)) for c, e in cal_err.items() if len(e) > 0}
    weights = blend_weights(skill)
    return {
        "coef": {str(i): list(map(float, mos.coef[i])) for i in mos.coef},
        "half_width": {str(i): float(mos.half_width[i]) for i in mos.half_width},
        "n": {str(i): int(mos.n[i]) for i in mos.n},
        "blend_weights": {c: round(w, 3) for c, w in weights.items()},
    }


def _ensemble_layer(sites, nwp_map, anomaly, cal_pairs, ev, h, alpha=ALPHA):
    def features(ps):
        rows, obs = [], []
        for i, j, k in ps:
            date_k = pd.Timestamp(sites[i][0][k]).normalize()
            nwp_k = nwp_map.get((i, date_k), float("nan"))
            a_j = sites[i][1][j] - anomaly.normal(i, j)
            obs_k = sites[i][1][k]
            if not (np.isfinite(nwp_k) and np.isfinite(a_j) and np.isfinite(obs_k)):
                continue
            rows.append([nwp_k, anomaly.normal(i, k), a_j, sites[i][1][j],
                         float(pd.Timestamp(sites[i][0][k]).dayofyear), i])
            obs.append(obs_k)
        return np.asarray(rows, float), np.asarray(obs, float)

    X_cal, y_cal = features(cal_pairs)
    X_ev, y_ev = features(ev)
    if len(X_cal) < 100 or len(X_ev) < 30:
        return None, None
    model = QuantileEnsemble(horizon=h, alpha=alpha).fit(X_cal, y_cal)
    c, _, _ = model.predict(X_ev).T
    eval_rmse = float(np.sqrt(np.mean((y_ev - c) ** 2)))
    return model, eval_rmse


def _blend_eval_rmse(sites, nwp_map, anomaly, mos_layer, ev, h):
    w = mos_layer.get("blend_weights", {})
    wm, wa, wn = w.get("mos", 0.0), w.get("anomaly", 0.0), w.get("normal", 0.0)
    denom = wm + wa + wn
    if denom <= 0:
        return None
    errs = []
    for i, j, k in ev:
        date_k = pd.Timestamp(sites[i][0][k]).normalize()
        nwp_k = nwp_map.get((i, date_k), float("nan"))
        a_j = sites[i][1][j] - anomaly.normal(i, j)
        obs_k = sites[i][1][k]
        coef = mos_layer.get("coef", {}).get(str(i))
        if not (np.isfinite(nwp_k) and np.isfinite(a_j) and np.isfinite(obs_k) and coef):
            continue
        a, b, c = coef
        c_mos = a + b * nwp_k + c * a_j
        c_blend = (wm * c_mos + wa * anomaly(i, j, k) + wn * anomaly.normal(i, k)) / denom
        errs.append(obs_k - c_blend)
    if len(errs) < 30:
        return None
    return float(np.sqrt(np.mean(np.asarray(errs) ** 2)))


def _normals(sites, pred):
    if not getattr(pred, "norm_per_site", False):
        return {"_pooled": pred.norm_model}
    out = {}
    for si, m in pred.norm_model.items():
        if m is not None:
            out[str(si)] = {"coef": list(map(float, m.coef_)),
                            "std": list(map(float, m.std_)),
                            "n_harmonics": int(m.n_harmonics)}
    return out


def build_fold_artifact(power_truth, arch_nwp_by_site, fold, out_dir):
    """Refit the production recipe on fold-train data only; dump joblib artifact."""
    sites = fold_series_sites(power_truth, fold)
    if len(sites) != 16:
        raise RuntimeError(f"fold {fold}: expected 16 sites, got {len(sites)}")
    artifact = {
        "version": 1,
        "build_ts": pd.Timestamp.utcnow().isoformat(),
        "config": {"alpha": ALPHA, "calib_frac": CALIB_FRAC,
                   "anomaly_normal": "harmonic", "anomaly_harmonics": ANOMALY_HARMONICS,
                   "anomaly_window": ANOMALY_WINDOW},
        "sites": [{"latitude": float(lat), "longitude": float(lng)} for lat, lng in GRID_SITES],
        "horizons": {},
    }
    for h in (1, 7, 30):
        cal_pairs, ev = _fold_split(sites, h)
        anomaly = build_center("anomaly", sites, cal_pairs,
                               anomaly_normal="harmonic", anomaly_per_site=True,
                               anomaly_harmonics=ANOMALY_HARMONICS,
                               anomaly_window=ANOMALY_WINDOW,
                               anomaly_rho_per_site=True)
        cal_center = np.array([anomaly(i, j, k) for i, j, k in cal_pairs], dtype=float)
        cal_y = np.array([sites[i][1][k] for i, _, k in cal_pairs], dtype=float)
        ev_center = np.array([anomaly(i, j, k) for i, j, k in ev], dtype=float)
        ev_actual = np.array([sites[i][1][k] for i, _, k in ev], dtype=float)
        lower, upper, cm = conditional_calibration(
            sites, anomaly, cal_pairs, cal_center, cal_y, ev, ev_center, h)
        coverage = float(np.mean((ev_actual >= lower) & (ev_actual <= upper)))
        width = float(np.mean(upper - lower))
        cov_by_month = {}
        for m in sorted(set(pd.Timestamp(sites[i][0][k]).month for i, _, k in ev)):
            msk = np.array([pd.Timestamp(sites[i][0][k]).month for i, _, k in ev]) == m
            if msk.sum() >= 10:
                cov_by_month[str(m)] = round(float(np.mean(
                    (ev_actual[msk] >= lower[msk]) & (ev_actual[msk] <= upper[msk]))), 4)

        rec = {
            "rho": round(float(anomaly.rho), 4),
            "rho_by_site": ({str(i): round(float(r), 4) for i, r in anomaly.rho_by_site.items()}
                            if anomaly.rho_by_site else {}),
            "rho_by_month": ({str(m): round(float(r), 4) for m, r in anomaly.rho_by_month.items()}
                             if anomaly.rho_by_month else {}),
            "anomaly_window": int(anomaly.anomaly_window),
            "normals": _normals(sites, anomaly),
            "alpha_tuned": cm["alpha_tuned"],
            "inflation": cm["inflation"],
            "holdout_coverage": cm["holdout_coverage"],
            "n_bins": cm["n_bins"],
            "min_bin": cm["min_bin"],
            "vol_edges": cm["vol_edges"],
            "anom_edges": cm["anom_edges"],
            "qhats": cm["qhats"],
            "month_fallback": cm["month_fallback"],
            "global_fallback": cm["global_fallback"],
            "coverage": round(coverage, 4),
            "interval_width": round(width, 3),
            "rmse": round(float(rmse(ev_actual, ev_center)), 3),
            "target_std": round(float(np.std(ev_actual)), 3),
            "coverage_by_month": cov_by_month,
            "center": "anomaly",
        }
        if h in (1, 7):
            nwp_map = _nwp_map_from_arch(sites, arch_nwp_by_site, h)
            mos_layer = _mos_layer(sites, nwp_map, anomaly, h)
            rec["mos"] = mos_layer
            rec["mos_fit_n"] = sum(int(v) for v in mos_layer["n"].values())
            if h == 7:
                ens_model, ens_rmse = _ensemble_layer(sites, nwp_map, anomaly, cal_pairs, ev, h)
                blend_rmse = _blend_eval_rmse(sites, nwp_map, anomaly, mos_layer, ev, h)
                rec["selection"] = ("ensemble" if (ens_model is not None and
                                                   (blend_rmse is None or ens_rmse < blend_rmse))
                                    else "blend")
                if ens_model is not None and rec["selection"] == "ensemble":
                    rec["ensemble"] = ens_model
                rec["selection_rmse"] = {"ensemble": round(ens_rmse, 3) if ens_rmse else None,
                                         "blend": round(blend_rmse, 3) if blend_rmse else None}
        artifact["horizons"][str(h)] = rec

    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"fold_{fold}_artifact.joblib"
    joblib.dump(artifact, path)
    return path


def score_case(engine, h, lat, lng, target_date, obs_at_origin=None, nwp_for_target=None):
    """Run the real served engine exactly as /v1/forecast would."""
    c, method, ctx = engine.center(h, float(lat), float(lng), target_date,
                                   obs_temperature=obs_at_origin,
                                   nwp_temperature=nwp_for_target)
    lo, hi, im = engine.interval(h, float(lat), float(lng), target_date,
                                 obs_temperature=obs_at_origin,
                                 nwp_temperature=nwp_for_target)
    return {"center": float(c), "lower": float(lo), "upper": float(hi),
            "method": method, "engine_meta": im}


# --- performance-only patch (identical math, asserted equal in tests) --------
def _fast_seasonal_vol(self, h, si, date):
    """Vectorized equivalent of ForecastEngine._seasonal_vol (std of the
    normal over target_date +/- 15 days).  One predict call instead of 31."""
    m = self._normals[h][si]
    ts = pd.Timestamp(date)
    days = [ts + pd.Timedelta(days=d) for d in range(-15, 16)]
    X = np.array([[t.dayofyear, t.year] for t in days], dtype=float)
    vals = m.predict(X)
    return float(np.std(vals))


def install_fast_engine():
    """Monkey-patch ForecastEngine._seasonal_vol with the vectorized version
    and a per-instance memo cache.  Pure performance; no behavior change."""
    from app.ml.forecast import ForecastEngine

    if getattr(ForecastEngine, "_benchmark_fast", False):
        return
    orig = ForecastEngine._seasonal_vol

    def vol_cached(self, h, si, date):
        key = (h, si, pd.Timestamp(date).value)
        cache = getattr(self, "_vol_cache", None)
        if cache is None:
            cache = self._vol_cache = {}
        hit = cache.get(key)
        if hit is None:
            hit = _fast_seasonal_vol(self, h, si, date)
            cache[key] = hit
        return hit

    vol_cached._orig = orig  # type: ignore[attr-defined]
    ForecastEngine._seasonal_vol = vol_cached
    ForecastEngine._benchmark_fast = True
    return orig
