import csv, os
from collections import defaultdict

ROOT = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5"
files = {
    "EGI0000HECP": os.path.join(ROOT, "benchmark", "bench-data", "cache", "ghcnh_daily.csv"),
}
# stations from ghcnh_daily.csv
per = defaultdict(dict)
with open(os.path.join(ROOT, "benchmark", "bench-data", "cache", "ghcnh_daily.csv"), encoding="utf-8") as fh:
    for r in csv.DictReader(fh):
        per[r["station"]][r["date"]] = (float(r["t_mean"]), int(r["n_obs"]))

# POWER nearest cells
powr = defaultdict(dict)
with open(os.path.join(ROOT, "benchmark", "bench-data", "cache", "power_truth_daily.csv"), encoding="utf-8") as fh:
    for r in csv.DictReader(fh):
        powr[(r["latitude"], r["longitude"])][r["date"]] = float(r["t2m"])

nearest = {
    "EGI0000HECP": ("30.0", "32.0"),
    "EGI0000HEPS": ("31.5", "32.0"),
    "EGM00062440": ("30.5", "32.0"),
    "EGM00062325": ("30.5", "31.0"),
}
folds = {
    "A": ("2025-04-01", "2025-09-30"),
    "B": ("2025-10-01", "2026-03-31"),
    "C": ("2026-04-01", "2026-08-31"),
}
for sid in ("EGI0000HECP", "EGI0000HEPS", "EGM00062440", "EGM00062325"):
    d = per[sid]
    for fn, (a, b) in folds.items():
        days = [k for k in d if a <= k <= b]
        n4 = sum(1 for k in days if d[k][1] >= 4)
        gate = 0.40 * ((183, 182, 153)[list(folds).index(fn)])
        print(f"{sid} fold {fn}: days_with_data={len(days)} days>=4obs={n4} "
              f"({n4 / (183 if fn == 'A' else 182 if fn == 'B' else 153):.0%}) gate40%={gate:.0f} -> {'ELIGIBLE' if n4 >= gate else 'FAIL'}")
        # bias check vs POWER nearest
        cell = nearest[sid]
        pairs = [(d[k][0], powr[cell][k]) for k in days if k in powr[cell]]
        if pairs:
            import statistics as st
            bias = st.mean(s - p for s, p in pairs)
            corr = st.correlation([s for s, _ in pairs], [p for _, p in pairs]) if len(pairs) > 2 else float("nan")
            print(f"    vs POWER: n={len(pairs)} bias={bias:.2f}C corr={corr:.4f}")
