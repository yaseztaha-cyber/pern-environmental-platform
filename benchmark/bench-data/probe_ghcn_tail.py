import collections, gzip, os

ROOT = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5"
CACHE = os.path.join(ROOT, "benchmark", "bench-data", "cache")
ids = [
    "EGM00062378", "EGE00147729", "EGE00147727", "EGE00147732", "EGE00147726",
    "EGE00147730", "EGE00147728", "EGM00062318", "EGE00147733",
]
for sid in ids:
    with gzip.open(os.path.join(CACHE, f"ghcndgz_{sid}.csv.gz"), "rt", encoding="utf-8") as fh:
        rows = [ln.rstrip("\n").split(",") for ln in fh]
    last = ""
    per_yr = collections.Counter()
    for r in rows:
        st, d, el, val, mf, qf, sf, ot = (r + [""] * 8)[:8]
        if el in ("TAVG", "TMAX", "TMIN"):
            per_yr[(el, d[:4])] += 1
            if d > last:
                last = d
    g = lambda el, yr: per_yr.get((el, yr), 0)
    print(f"{sid}  last={last}  TAVG25={g('TAVG',2025):5d} TAVG26={g('TAVG',2026):5d} TMAX25={g('TMAX',2025):5d} TMAX26={g('TMAX',2026):5d} n={len(rows)}")
