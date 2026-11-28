import csv
from collections import Counter, defaultdict

p = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5\benchmark\benchmark-results\run_20261019T165306\predictions.csv"
rows = list(csv.DictReader(open(p, encoding="utf-8")))
print("total rows:", len(rows))

sta = [r for r in rows if r["track"] == "C1-STA" and r["fold"] == "A" and r["method"] == "B3_climatology"]
print("C1-STA fold A B3 rows:", len(sta), "by site:", Counter(r["site_id"] for r in sta))

grid = [r for r in rows if r["track"] == "C1-GRID" and r["fold"] == "A" and r["method"] == "pern"]
nm = Counter(r["engine_method"] for r in grid)
print("C1-GRID fold A pern engine_method:", nm)

staper = [r for r in rows if r["track"] == "C1-STA" and r["fold"] == "A" and r["method"] == "pern"]
print("C1-STA fold A pern engine_method:", Counter(r["engine_method"] for r in staper))

# sample B3 station predictions vs truth
for r in sta[:5]:
    print("  B3 sta:", r["site_id"], r["target"], "pred", r["pred"], "truth", r["truth"], "obs", r["obs"])
