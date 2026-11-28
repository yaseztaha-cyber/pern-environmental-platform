"""Inspect one pooled block's structure."""
import json
import pathlib

root = pathlib.Path(__file__).resolve().parents[1]
run = sorted((root / "benchmark-results").glob("run_*"))[-1]
m = json.loads((run / "metrics.json").read_text())
b = m["tracks"]["C1-GRID"]["pooled"]["h1"]
print("block keys:", sorted(b.keys()))
pw = b.get("pairwise", {})
for k, v in pw.items():
    print(k, "skill=", round(v["skill"], 4), "CI", v["ci"], "n=", v.get("n"))
