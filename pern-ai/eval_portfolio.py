"""Portfolio heuristic baseline evaluation (Mission R3, 2026-10-23).

Evaluates the SERVED heuristic forecasting family against classical baselines
on REAL daily Open-Meteo/NASA-POWER archive series, and separately evaluates
the served z-score anomaly detector against a robust MAD variant.

Honesty contracts:
- Data: pern-ai/data/real_history_5y.csv — REAL daily observations for the
  canonical 16-site Nile Delta grid used by the frozen temperature benchmark
  (temperature deg C, humidity %RH, wind m/s). Provenance: archives
  (external_observation), NOT device data.
- Served models mirrored math-faithfully from source:
  * DES/Holt (alpha .3, beta .1) + WMA(5) + Holt-Winters(season 7, gamma .2),
    ensemble weights DES .35 / WMA .25 / HW .40 — pern-frontend
    src/lib/prediction-engine.ts. DES and WMA terms are FLAT at any horizon;
    only the HW term extrapolates level + trend*h (with DES fallback when
    history < 2 seasons).
  * Linear-trend fallback — pern-backend analysis-engine.js/ai-analysis.js:
    center = latest + slope*h via OLS on the last 40 samples (product labels
    its bounds/confidence as project-specific heuristics; here we score the
    center itself).
  * Improvement candidate scored as a CENTER only (not shipped): damped Holt
    phi=0.9, forecast = level + trend * sum(phi^j, j=1..h).
- Baselines: flat persistence (origin value held), weekly analog (same
  weekday one cycle back from the target date, adjusted to stay <= origin),
  expanding day-of-year climatology (+/-7-day window, data <= origin only).
- Rolling origin: at every evaluated date t, only data <= t is used. No
  leakage. Eval window = final 365 days.
- The served temperature model is NOT re-evaluated — canonical frozen
  benchmark run_20261022T121409 remains the reference.
- Anomaly-mode injected events are SYNTHETIC INSTRUMENTATION FOR EVALUATION
  ONLY (seeded, clearly excluded from real-series false-alarm stats), never
  persisted or served.
- Served z-score detector semantics mirrored from
  pern-backend/services/anomaly-detector.js: rolling 50-sample window,
  population std, min 10 samples, flag when z > 3.0. Robust variant matches
  the frontend live-mode pipeline semantics: modified z-score with
  MAD*1.4826, flag when |z_m| > 3.5.
- EHI-device-history backtest is NOT feasible: the dev database contains 0
  ehi_history rows (documented limitation, see capability inventory).

Outputs: benchmark/evaluation-results/portfolio_heuristics.json
         benchmark/evaluation-results/anomaly_eval.json
         benchmark/evaluation-results/portfolio_summary.md
"""
import argparse
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
CSV = ROOT / "data" / "real_history_5y.csv"
OUT = ROOT.parent / "benchmark" / "evaluation-results"

VARIABLES = {"temperature": "deg C", "humidity": "%RH", "wind_speed": "m/s"}
HORIZONS = [1, 2, 7, 30]
TOLERANCE = {"temperature": 1.0, "humidity": 10.0, "wind_speed": 1.5}
EVAL_DAYS = 365

ANOM_WINDOW = 50
ANOM_MIN = 10
ANOM_Z_THRESH = 3.0
ROBUST_Z_THRESH = 3.5
EVENT_SEED = 20261022
EVENTS_PER_SITE = 8
DETECTION_LAG = 3


# ---------------------------------------------------------------- loading ---
def load_sites():
    df = pd.read_csv(CSV)
    df["ts"] = pd.to_datetime(df["ts"])
    df = df.sort_values("ts").drop_duplicates(subset=["latitude", "longitude", "ts"])
    sites = []
    for _, grp in df.groupby(["latitude", "longitude"], sort=False):
        grp = grp.sort_values("ts")
        if len(grp) < 400:
            continue
        sites.append({
            "lat": float(grp["latitude"].iloc[0]),
            "lng": float(grp["longitude"].iloc[0]),
            "dates": pd.DatetimeIndex(grp["ts"]),
            "doy": grp["ts"].dt.dayofyear.to_numpy(),
            "series": {v: grp[v].to_numpy(dtype=float) for v in VARIABLES},
        })
    return sites


# ------------------------------------------------- per-origin precompute ---
def precompute_origin(data, i):
    """Compute served-model state once per origin index i (uses data <= i)."""
    h = data[: i + 1]
    n = len(h)

    # DES state (served: level=data[0], trend=data[1]-data[0])
    level, trend = h[0], h[1] - h[0]
    for j in range(1, n):
        prev = level
        level = 0.3 * h[j] + 0.7 * (level + trend)
        trend = 0.1 * (level - prev) + 0.9 * trend
    des = {"level": level, "trend": trend}

    # WMA5 last value (served linear weights 1..5)
    w = np.arange(1, 6, dtype=float)
    wma = float(np.dot(h[-5:], w) / 15.0) if n >= 5 else float(h[-1])

    # HW state (served; DES fallback forecast when n < 14)
    if n < 14:
        hw = {"fallback": True}
        hwfx = {"fallback": True}
    else:
        seasonal = (h / (h[:7].mean() or 1.0)).astype(float)
        lv = h[:7].mean()
        tr = (h[7:14].mean() - lv) / 7
        for j in range(n):
            prev = lv
            lv = 0.3 * (h[j] / seasonal[j]) + 0.7 * (lv + tr)
            tr = 0.1 * (lv - prev) + 0.9 * tr
            safe = lv if lv != 0 else 1.0
            seasonal[j] = 0.2 * (h[j] / safe) + 0.8 * seasonal[j % 7]
        hw = {"fallback": False, "level": lv, "trend": tr, "seasonal": seasonal, "n": n}
        # hw_fixed: candidate fix — weekday-slot read/write (index j -> j%7)
        seasonf = np.ones(7, dtype=float)
        for j in range(7):
            first = h[:7].mean()
            seasonf[j] = (h[j::7].mean() / first) if first != 0 else 1.0
        lfx = h[:7].mean()
        tfx = (h[7:14].mean() - lfx) / 7
        for j in range(n):
            prev = lfx
            lfx = 0.3 * (h[j] / seasonf[j % 7]) + 0.7 * (lfx + tfx)
            tfx = 0.1 * (lfx - prev) + 0.9 * tfx
            safe = lfx if lfx != 0 else 1.0
            seasonf[j % 7] = 0.2 * (h[j] / safe) + 0.8 * seasonf[j % 7]
        hwfx = {"fallback": False, "level": lfx, "trend": tfx, "seasonal": seasonf, "n": n}

    # OLS trend over last 40 samples (served analysis-engine.linearTrend)
    tail = h[-40:]
    m = len(tail)
    if m < 3:
        slope = 0.0
    else:
        idx = np.arange(m, dtype=float)
        denom = m * (idx * idx).sum() - idx.sum() ** 2
        slope = (m * (idx * tail).sum() - idx.sum() * tail.sum()) / denom if denom != 0 else 0.0

    return {"des": des, "wma": wma, "hw": hw, "hwfx": hwfx, "slope": float(slope)}


def forecast_from_state(state, h, kind):
    des, hw = state["des"], state["hw"]
    des_flat = des["level"] + des["trend"]
    wma = state["wma"]
    if hw["fallback"]:
        # served DES-fallback forecast: lastVal + trendVal*steps
        hw_v = None  # filled by caller pattern below
    if kind == "persistence":
        return None  # handled with data access by caller
    if kind == "des_holt":
        return des_flat
    if kind == "des_damped0.9":
        phi = 0.9
        return des["level"] + des["trend"] * sum(phi ** j for j in range(1, h + 1))
    if kind == "wma5":
        return wma
    if kind == "hw":
        if hw["fallback"]:
            return None  # caller must use served-fallback path with data
        return (hw["level"] + hw["trend"] * h) * hw["seasonal"][(hw["n"] + h - 1) % 7]
    if kind == "ensemble":
        if hw["fallback"]:
            return des_flat  # all three reduce to DES-family flat projection
        return 0.35 * des_flat + 0.25 * wma + 0.40 * (
            (hw["level"] + hw["trend"] * h) * hw["seasonal"][(hw["n"] + h - 1) % 7])
    if kind == "hw_fixed":
        hwfx = state["hwfx"]
        if hwfx["fallback"]:
            return None
        return (hwfx["level"] + hwfx["trend"] * h) * hwfx["seasonal"][(hwfx["n"] + h - 1) % 7]
    if kind in ("hw_dfix", "ensemble_dfix"):
        hwf = state["hwfx"]
        if hwf["fallback"]:
            return des_flat if kind == "ensemble_dfix" else None
        phi = 0.9
        damp = ((1 - phi ** h) / (1 - phi)) if phi < 1 else h
        fc = (hwf["level"] + hwf["trend"] * damp) * hwf["seasonal"][(hwf["n"] + h - 1) % 7]
        if kind == "hw_dfix":
            return fc
        return 0.35 * des_flat + 0.25 * wma + 0.40 * fc
    if kind == "ensemble_fixed":
        if state["hwfx"]["fallback"]:
            return des_flat
        hwf = state["hwfx"]
        return 0.35 * des_flat + 0.25 * wma + 0.40 * (
            (hwf["level"] + hwf["trend"] * h) * hwf["seasonal"][(hwf["n"] + h - 1) % 7])
    raise ValueError(kind)


# ---------------------------------------------------------- portfolio run ---
def run_portfolio(sites, eval_days, stride):
    rows = []
    for var in VARIABLES:
        for site in sites:
            data = site["series"][var]
            dates = site["dates"]
            doy = site["doy"]
            n = len(data)
            i0 = max(60, n - eval_days)
            last_origin = n - max(HORIZONS) - 1
            if i0 >= last_origin:
                continue
            # expanding climatology index (per site): pairs of (date, doy, val)
            dt = dates.values
            for i in range(i0, last_origin + 1, stride):
                st = precompute_origin(data, i)
                # climatology: DOY mean +/- 7d using data <= i
                cutoff = np.datetime64(dt[i])
                hist = dt[: i + 1]
                mask_date = hist <= cutoff
                doy_hist, val_hist = doy[: i + 1][mask_date], data[: i + 1][mask_date]
                w = np.abs(((doy_hist - doy[i] + 182) % 365) - 182) <= 7
                clim_vals = val_hist[w]
                clim = float(clim_vals.mean()) if clim_vals.size >= 3 else float(data[i])
                base_i = i
                for h in HORIZONS:
                    obs = data[i + h]
                    if not np.isfinite(obs) or not np.isfinite(data[i]):
                        continue
                    # flat persistence: origin value held
                    rows.append((var, f"{site['lat']:.2f},{site['lng']:.2f}", h, i,
                                 "persistence", float(data[i]), float(obs)))
                    # weekly analog: same weekday one cycle back from target,
                    # adjusted backward in whole weeks to stay <= origin
                    j = i + h - 7
                    if j > i:
                        j -= 7 * math.ceil((j - i) / 7)
                    if j >= 0 and np.isfinite(data[j]):
                        rows.append((var, f"{site['lat']:.2f},{site['lng']:.2f}", h, i,
                                     "weekly_analog", float(data[j]), float(obs)))
                    rows.append((var, f"{site['lat']:.2f},{site['lng']:.2f}", h, i,
                                 "climatology", clim, float(obs)))
                    for kind in ("des_holt", "des_damped0.9", "wma5", "hw", "ensemble",
                                 "hw_fixed", "ensemble_fixed", "hw_dfix", "ensemble_dfix"):
                        fc = forecast_from_state(st, h, kind)
                        if fc is None:
                            # served HW DES-fallback path (history < 2 seasons)
                            if kind == "hw":
                                fc = st["des"]["level"] + st["des"]["trend"] * h
                            elif kind == "ensemble":
                                fc = st["des"]["level"] + st["des"]["trend"]
                            else:
                                fc = st["des"]["level"] + st["des"]["trend"] if kind == "hw" else None
                        if fc is None or not np.isfinite(fc):
                            # served OLS-trend for hw fallback should not happen
                            fc = st["des"]["level"] + st["des"]["trend"] * h
                        rows.append((var, f"{site['lat']:.2f},{site['lng']:.2f}", h, i,
                                     kind if kind != "hw" else
                                     ("hw" if not st["hw"]["fallback"] else "hw_desfallback"),
                                     float(fc), float(obs)))
                    # served OLS-trend center: latest + slope*h
                    rows.append((var, f"{site['lat']:.2f},{site['lng']:.2f}", h, i,
                                 "ols_trend", float(data[i] + st["slope"] * h), float(obs)))
    return pd.DataFrame(rows, columns=["var", "site", "h", "i", "center", "pred", "obs"])


def summarize(df):
    out = {}
    for (var, h), g in df.groupby(["var", "h"]):
        entry = {}
        pers_mae = None
        clim_mae = None
        for center, gc in g.groupby("center"):
            p, o = gc["pred"].to_numpy(), gc["obs"].to_numpy()
            ok = np.isfinite(p) & np.isfinite(o)
            p, o = p[ok], o[ok]
            if len(o) < 30:
                continue
            mae = float(np.mean(np.abs(p - o)))
            tol = float(np.mean(np.abs(p - o) <= TOLERANCE[var]))
            entry[center] = {"n": int(len(o)), "mae": round(mae, 4),
                             "rmse": round(float(math.sqrt(np.mean((p - o) ** 2))), 4),
                             "bias": round(float(np.mean(p - o)), 4),
                             "tol": round(tol, 4)}
            if center == "persistence":
                pers_mae = mae
            if center == "climatology":
                clim_mae = mae
        for center in entry:
            e = entry[center]
            if pers_mae:
                e["ss_pers"] = round(1 - e["mae"] / pers_mae, 4)
            if clim_mae:
                e["ss_clim"] = round(1 - e["mae"] / clim_mae, 4)
        valid = {c: e for c, e in entry.items() if e["mae"] is not None}
        best = min(valid.items(), key=lambda kv: kv[1]["mae"]) if valid else (None, {})
        out[f"{var}|h{h}"] = {"unit": VARIABLES[var], "best": best[0],
                              "best_mae": best[1].get("mae"), "n": best[1].get("n"),
                              "all": dict(sorted(valid.items()))}
    return out


# ------------------------------------------------------------ anomaly eval ---
def robust_z(x, med, mad):
    s = mad * 1.4826
    return 0.0 if s == 0 else (x - med) / s


def run_anomaly(sites, eval_days):
    """Real-series false-alarm rates + injected-event detection (eval-only)."""
    rng = np.random.default_rng(EVENT_SEED)
    stats = defaultdict(lambda: {"clean_flags": 0, "clean_steps": 0,
                                 "matched_flags": 0, "events": 0,
                                 "detected": 0, "delays": [], "event_flags": 0})
    for var in VARIABLES:
        for site in sites:
            data = np.array(site["series"][var], dtype=float)
            n = len(data)
            i0 = max(60, n - eval_days)
            if i0 >= n - 40:
                continue
            seg = data[i0:].copy()
            m = len(seg)
            if m < 120:
                continue
            sigma = float(np.nanstd(seg[:-40]))
            # inject events at fixed fractional positions (deterministic)
            slots = [int(m * f) for f in np.linspace(0.08, 0.92, EVENTS_PER_SITE)]
            kinds = ["spike", "shift", "drift"]
            events = []
            for k, pos in enumerate(slots):
                kind = kinds[k % 3]
                events.append((pos, kind))
                if kind == "spike":
                    seg[pos] += 6 * sigma
                elif kind == "shift":
                    seg[pos: pos + 6] += 1.5 * sigma
                else:
                    seg[pos: pos + 8] += 0.2 * sigma * np.arange(1, 9)
            ev_mask = np.zeros(m, dtype=bool)
            delay_hit = {}
            for pos, kind in events:
                win = 6 if kind == "shift" else (8 if kind == "drift" else 1)
                ev_mask[pos: pos + win] = True
            flags = {c: np.zeros(m, dtype=bool) for c in
                     ("zscore3.0", "mad3.5", "hybrid_zandmad")}
            for c in flags:
                flags_z = np.zeros(m, dtype=bool)
                flags_m = np.zeros(m, dtype=bool)
            for c in flags:
                fp = 0
                fm = 0
                ev = 0
                det = 0
                clean = 0
                for t in range(1, m):
                    wstart = max(0, t - ANOM_WINDOW)
                    win = seg[wstart:t]
                    win = win[np.isfinite(win)]
                    if len(win) < ANOM_MIN:
                        continue
                    mu = win.mean()
                    sd = win.std()  # population std, mirror of served ddof=0
                    z_std = 0.0 if sd == 0 else abs((seg[t] - mu) / sd)
                    med = np.median(win)
                    mad = np.median(np.abs(win - med))
                    z_mad = abs(robust_z(seg[t], med, mad))
                    if c == "zscore3.0":
                        flag = z_std > ANOM_Z_THRESH
                    elif c == "mad3.5":
                        flag = z_mad > ROBUST_Z_THRESH
                    else:  # hybrid: intersection of served z-rule and robust rule
                        flag = z_std > ANOM_Z_THRESH and z_mad > 2.0
                    flags_z[t] = z_std > ANOM_Z_THRESH
                    flags_m[t] = z_mad > ROBUST_Z_THRESH
                    if flag:
                        flags[c][t] = True
                        if ev_mask[t]:
                            fm += 1
                        else:
                            fp += 1
                    else:
                        clean += 1
                ev = len(events)
                detected = 0
                delays = []
                for pos, kind in events:
                    win = 6 if kind == "shift" else (8 if kind == "drift" else 1)
                    hit = None
                    for t in range(pos, min(pos + win + DETECTION_LAG, m)):
                        if flags[c][t]:
                            hit = t - pos
                            break
                    if hit is not None:
                        detected += 1
                        delays.append(hit)
                st = stats[(var, c)]
                st["clean_flags"] += fp
                st["clean_steps"] += clean
                st["matched_flags"] += fm
                st["event_window_flags"] = st.get("event_window_flags", 0) + int(flags[c][ev_mask].sum())
                st["events"] += ev
                st["detected"] += detected
                st["delays"] += delays
    out = {}
    for (var, c), st in stats.items():
        far = (st["clean_flags"] / st["clean_steps"] * 1e4) if st["clean_steps"] else None
        prec = st["matched_flags"] / (st["matched_flags"] + st["clean_flags"]) if \
            (st["matched_flags"] + st["clean_flags"]) else None
        rec = st["detected"] / st["events"] if st["events"] else None
        delay = float(np.median(st["delays"])) if st["delays"] else None
        out[f"{var}|{c}"] = {
            "false_alarms_per_10k": round(far, 2) if far is not None else None,
            "precision": round(prec, 4) if prec is not None else None,
            "recall": round(rec, 4) if rec is not None else None,
            "median_delay_steps": delay,
            "clean_flags": st["clean_flags"], "clean_steps": st["clean_steps"],
            "events": st["events"], "detected": st["detected"],
        }
    return out


# ------------------------------------------------------------------- main ---
def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--quick", action="store_true", help="every 2nd origin day")
    ap.add_argument("--eval-days", type=int, default=EVAL_DAYS)
    ap.add_argument("--anomaly-only", action="store_true",
                    help="skip the portfolio heuristics run (faster anomaly iterations)")
    args = ap.parse_args()
    stride = 2 if args.quick else 1

    sites = load_sites()
    if not sites:
        print("no usable series — aborting", file=sys.stderr)
        return 2
    span = (str(sites[0]["dates"][0].date()), str(sites[0]["dates"][-1].date()))
    print(f"loaded {len(sites)} sites, span {span[0]}..{span[1]}")

    OUT.mkdir(parents=True, exist_ok=True)

    if not args.anomaly_only:
        print(f"portfolio heuristics (stride={stride}, eval_days={args.eval_days})...")
        df = run_portfolio(sites, args.eval_days, stride)
        summary = summarize(df)
        json.dump({
            "track": "portfolio-heuristic-baselines",
            "date": "2026-10-23",
            "stride": stride,
            "eval_days": args.eval_days,
            "data": {
                "file": "pern-ai/data/real_history_5y.csv",
                "provenance": "external_observation (Open-Meteo/NASA-POWER archives); NOT device data",
                "sites": len(sites), "rows": int(sum(len(s["dates"]) for s in sites)),
                "span": list(span),
                "eval_window": f"final {args.eval_days} days, rolling origin (data <= t only)",
            },
            "centers": [
                "persistence (origin value held)", "weekly_analog (same weekday one cycle back)",
                "climatology (expanding DOY normals +/-7d)",
                "des_holt (served prediction-engine DES; flat projection)",
                "des_damped0.9 (candidate improvement, NOT shipped)",
                "wma5 (served; flat)", "hw (served Holt-Winters s7 gamma .2)",
                "ensemble (served weights .35/.25/.40)",
                "hw_fixed / ensemble_fixed (candidate HW weekday-slot fix, NOT shipped)",
                "hw_dfix / ensemble_dfix (candidate: slot fix + damped trend phi=0.9, NOT shipped)",
                "ols_trend (served ai-analysis fallback: latest + slope*h, last 40)",
                "hw_desfallback (served HW fallback when history < 2 seasons)",
            ],
            "results": summary,
        }, open(OUT / "portfolio_heuristics.json", "w"), indent=2)

        md = [
            "# Portfolio heuristic baselines — mission R3",
            f"_Real archives, {len(sites)} sites, final {args.eval_days} d, rolling origin, no leakage._",
            "",
            "| Variable | Horizon | n | Best center | Best MAE | SS vs persistence | SS vs climatology |",
            "|---|---|---|---|---|---|---|",
        ]
        for key, e in sorted(summary.items()):
            if e["best"] is None:
                continue
            var, h = key.split("|")
            entry = e["all"].get(e["best"], {})
            md.append(f"| {var} | {h} | {entry.get('n')} | {e['best']} | "
                      f"{entry.get('mae')} | {entry.get('ss_pers', 'n/a')} | {entry.get('ss_clim', 'n/a')} |")
        md += ["", "## Full table", "",
               "| var | h | center | n | MAE | RMSE | bias | tol | SS_pers | SS_clim |",
               "|---|---|---|---|---|---|---|---|---|---|"]
        for key, e in sorted(summary.items()):
            for c, r in e["all"].items():
                md.append(f"| {key.split('|')[0]} | {key.split('|')[1]} | {c} | {r['n']} | "
                          f"{r['mae']} | {r['rmse']} | {r['bias']} | {r['tol']} | "
                          f"{r.get('ss_pers', 'n/a')} | {r.get('ss_clim', 'n/a')} |")
        (OUT / "portfolio_summary.md").write_text("\n".join(md) + "\n")

    print("anomaly detector evaluation...")
    anom = run_anomaly(sites, args.eval_days)
    json.dump({
        "track": "anomaly-detector-baseline",
        "date": "2026-10-23",
        "data": {"file": "pern-ai/data/real_history_5y.csv",
                 "provenance": "external_observation (archives)",
                 "note": "injected events are SYNTHETIC, EVALUATION ONLY, excluded from clean stats"},
        "served_mirror": f"rolling {ANOM_WINDOW}-window population-std, min {ANOM_MIN}, z>{ANOM_Z_THRESH} "
                         "(pern-backend/services/anomaly-detector.js)",
        "robust_variant": f"modified z (MAD*1.4826), |z_m|>{ROBUST_Z_THRESH} (frontend live-mode pipeline semantics)",
        "results": anom,
    }, open(OUT / "anomaly_eval.json", "w"), indent=2)

    print("wrote portfolio_heuristics.json, anomaly_eval.json, portfolio_summary.md "
          f"under {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
