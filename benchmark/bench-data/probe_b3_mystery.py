import csv, json
from collections import defaultdict
import numpy as np

root = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5"
run = root + r"\benchmark\benchmark-results\run_20261019T165306"
m = json.load(open(run + r"\metrics.json", encoding="utf-8"))
b3 = m["tracks"]["C1-STA"]["horizons"]["A|h1"]["methods"]["B3_climatology"]
print("metrics.json A|h1 B3:", b3)

rows = list(csv.DictReader(open(run + r"\predictions.csv", encoding="utf-8")))
sel = [r for r in rows if r["track"] == "C1-STA" and r["fold"] == "A"
       and r["method"] == "B3_climatology" and r["h"] == "1"]
print("csv A|h1 B3 rows:", len(sel))
err = [abs(float(r["pred"]) - float(r["truth"])) for r in sel if r["pred"] not in ("", "nan")]
print("finite preds:", len(err), "mae:", np.mean(err) if err else None)
bad = [r for r in sel if r["pred"] in ("", "nan")]
print("nonfinite preds:", len(bad), "sample:", bad[:2])
# truth distribution for those with pred
tr = [float(r["truth"]) for r in sel if r["pred"] not in ("", "nan")]
print("truth range of scored:", min(tr), max(tr))
