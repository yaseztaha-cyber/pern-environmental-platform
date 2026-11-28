"""Frozen-method baselines for the benchmark (protocol section 6).

All baselines see ONLY the same inputs pern sees at origin t plus the same
fold-train history: B1 persistence obs, B2 trailing-30 mean, B3 3-harmonic
climatology fit on fold-train (per site / per station), B4 archived NWP lean
(plain ECMWF daily mean for the target, no MOS).

A baseline emits (center, lower, upper, method) per (case, horizon).  Interval
baselines use fold-train residual inflation matching the same tolerance alpha
convention — simple per-site holdout std x normal-quantile(z=1.28, alpha=0.10).
"""
import math

import numpy as np

Z90 = 1.2815515655  # normal quantile for 80% two-sided (alpha=0.10)


class PersistenceBaseline:
    """B1: obs at origin carried to the target (exact frozen method)."""

    name = "B1_persistence"
    needs_obs_origin = True
    needs_nwp = False

    def predict(self, obs_origin, truth_d1, truth_d7, nwp_row, target_date):
        if obs_origin is None or not np.isfinite(obs_origin):
            return None
        return float(obs_origin)

    def interval_width(self, train_tail_resid_std):
        return Z90 * train_tail_resid_std


class TrailingMeanBaseline:
    """B2: mean of the last <=30 daily obs up to and including origin."""

    name = "B2_trailing30"
    needs_obs_origin = True
    needs_nwp = False

    def predict(self, recent_obs, target_date):
        vals = [v for v in recent_obs if np.isfinite(v)]
        if len(vals) < 15:
            return None
        return float(np.mean(vals[-30:]))


class ClimatologyBaseline:
    """B3: 3-harmonic ClimateNormals fit on fold-train obs (app.ml.models)."""

    name = "B3_climatology"
    needs_obs_origin = False
    needs_nwp = False

    def __init__(self, train_dict, n_harmonics=3):
        import pandas as pd
        from app.ml.models import ClimateNormals  # noqa: PLC0415

        self.norms = ClimateNormals(doy_idx=0, year_idx=1, n_harmonics=n_harmonics)
        X, y = [], []
        for d, v in sorted(train_dict.items()):
            if not np.isfinite(v):
                continue
            ts = pd.Timestamp(d)
            X.append([float(ts.dayofyear), float(ts.year)])
            y.append(float(v))
        if len(y) < 60:
            raise ValueError("not enough train days for climatology")
        self.norms.fit(np.asarray(X, float), np.asarray(y, float))

    def predict(self, obs_origin, target_date):
        import pandas as pd
        ts = pd.Timestamp(target_date)
        return float(self.norms.predict(np.array([[float(ts.dayofyear), float(ts.year)]]))[0])


class NWPLeanBaseline:
    """B4: archived ECMWF daily mean itself."""

    name = "B4_nwp_lean"
    needs_obs_origin = False
    needs_nwp = True

    def predict(self, nwp_row, h):
        if not nwp_row or not np.isfinite(nwp_row.get(f"d{h}", math.nan)):
            return None
        return float(nwp_row[f"d{h}"])
