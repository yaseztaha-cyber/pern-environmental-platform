import csv, json
from collections import Counter
from pathlib import Path

root = Path(r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5")
run = root / "benchmark" / "benchmark-results" / "run_20261019T180403"
rows = list(csv.DictReader(open(run / "predictions.csv", encoding="utf-8")))
for fold in ("A", "B", "C"):
    sel = [r for r in rows if r["track"] == "C1-GRID" and r["fold"] == fold and r["method"] == "pern" and r["h"] == "1"]
    print(f"GRID {fold} h1 pern engine_method:", Counter(r["engine_method"] for r in sel))
sel = [r for r in rows if r["track"] == "EXPL-SERVED" and r["method"] == "pern-prod" and r["h"] == "1"]
print("EXPL h1 pern-prod engine_method:", Counter(r["engine_method"] for r in sel))
m = json.load(open(run / "metrics.json", encoding="utf-8"))
ex = m["tracks"]["EXPL-SERVED"]["horizons"]["EXPL|h1"]
print("EXPL h1 pern-prod:", json.dumps(ex["methods"].get("pern-prod"), indent=1))
for k in ("skill_pern-prod_vs_B1_persistence", "skill_pern-prod_vs_B3_climatology", "skill_pern-prod_vs_B4_nwp_lean"):
    print(k, json.dumps(ex.get(k), default=str))
