import csv
from collections import defaultdict

p = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5\benchmark\bench-data\cache\nwp_prevruns_daily.csv"
rows = list(csv.DictReader(open(p, encoding="utf-8")))
print("rows:", len(rows))

cells = defaultdict(dict)
for r in rows:
    key = (r["point_key"], r["date"])
    cells[key][f"{r['latitude']},{r['longitude']}"] = r

dup_keys = {k for k, v in cells.items() if len(v) > 1}
print("distinct (point,date):", len(cells), "dups:", len(dup_keys))
if dup_keys:
    k = next(iter(dup_keys))
    print("sample dup:", k, list(cells[k].values())[0], list(cells[k].values())[1])

# Feb chunks check: any month-bound spill rows
feb = [r["date"] for r in rows if r["date"].startswith("2025-02") or r["date"].startswith("2026-02")]
print("feb rows:", len(feb), "distinct feb dates:", len(set(feb)))
bad = [d for d in set(feb) if not d[:9] in ("2025-02-3", "2026-02-3")]
dates_feb = sorted(set(feb))
if dates_feb:
    print("min/max feb date:", dates_feb[0], dates_feb[-1])

# coverage per point
pts = defaultdict(set)
for r in rows:
    pts[r["point_key"]].add(r["date"])
for k in sorted(pts):
    ds = sorted(pts[k])
    print(f"{k}: {len(ds)} days {ds[0]}..{ds[-1]}")
