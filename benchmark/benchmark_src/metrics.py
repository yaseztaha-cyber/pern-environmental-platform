"""Benchmark metrics (frozen): MAE/RMSE/MedAE/bias/coverage + Skill_MAE."""
import numpy as np


def evaluate(truth_left, pred_left, lower_left, upper_left):
    """NaN-safe aggregate metrics over paired case arrays."""
    t = np.asarray(truth_left, float)
    p = np.asarray(pred_left, float)
    lo = np.asarray(lower_left, float)
    hi = np.asarray(upper_left, float)
    ok = ~(np.isnan(t) | np.isnan(p) | np.isnan(lo) | np.isnan(hi))
    t, p, lo, hi = t[ok], p[ok], lo[ok], hi[ok]
    if len(t) == 0:
        return {"n": 0}
    err = p - t
    return {
        "n": int(len(t)),
        "mae": float(np.mean(np.abs(err))),
        "rmse": float(np.sqrt(np.mean(err ** 2))),
        "medae": float(np.median(np.abs(err))),
        "bias": float(np.mean(err)),
        "coverage": float(np.mean((t >= lo) & (t <= hi))),
        "interval_width": float(np.mean(hi - lo)),
    }


def skill_mae(mae_pern, mae_base):
    """Skill = 1 - MAE_pern / MAE_base (None when undefined/na)."""
    if mae_pern is None or mae_base is None or mae_base == 0:
        return None
    return float(1.0 - mae_pern / mae_base)
