"""Paired block bootstrap (protocol): site x ISO-week blocks, B=2000, seed 20261019."""
import numpy as np

B_BOOT = 2000
SEED = 20261019


def _iso_week(dates):
    import pandas as pd
    ts = pd.to_datetime(pd.Series(list(dates)))
    iso = ts.dt.isocalendar()
    return ((iso["year"].astype(int) * 100 + iso["week"].astype(int)).to_numpy())


def paired_skill_ci(site_ids, dates, truth, pred_pern, pred_base, n_boot=B_BOOT,
                    seed=SEED, skillof=None):
    """95% CI for Skill_MAE = 1 - MAE_pern/MAE_base via block bootstrap.

    Blocks = (site, ISO-week).  Cases are paired: the SAME resampled indices
    apply to pern and to the baseline, so the skill difference remains paired.
    """
    t = np.asarray(truth, float)
    p1 = np.asarray(pred_pern, float)
    p2 = np.asarray(pred_base, float)
    s = np.asarray(site_ids)
    wk = _iso_week(np.asarray(dates))
    ok = ~(np.isnan(t) | np.isnan(p1) | np.isnan(p2))
    t, p1, p2, s, wk = t[ok], p1[ok], p2[ok], s[ok], wk[ok]
    if len(t) < 50:
        return None
    blocks = {}
    for i in range(len(t)):
        blocks.setdefault((s[i], wk[i]), []).append(i)
    keys = list(blocks)
    key_arrays = [np.asarray(blocks[k], int) for k in keys]
    rng = np.random.default_rng(seed)
    n_keys = len(keys)
    idx_choices = rng.integers(0, n_keys, size=(n_boot, n_keys))
    skills = np.empty(n_boot, float)
    mae1 = np.empty(n_boot, float)
    mae2 = np.empty(n_boot, float)
    for b in range(n_boot):
        idx = np.concatenate([key_arrays[k] for k in idx_choices[b]])
        e1 = np.abs(p1[idx] - t[idx])
        e2 = np.abs(p2[idx] - t[idx])
        m1 = float(np.mean(e1))
        m2 = float(np.mean(e2))
        mae1[b], mae2[b] = m1, m2
        skills[b] = 1.0 - m1 / m2 if m2 != 0 else np.nan
    lo, hi = np.nanpercentile(skills, [2.5, 97.5])
    return {"skill_point": float(1.0 - np.mean(np.abs(p1 - t)) / np.mean(np.abs(p2 - t))),
            "ci_low": float(lo), "ci_high": float(hi),
            "mae_pern_point": float(np.mean(np.abs(p1 - t))),
            "mae_base_point": float(np.mean(np.abs(p2 - t))),
            "blocks": n_keys, "n": int(len(t))}
