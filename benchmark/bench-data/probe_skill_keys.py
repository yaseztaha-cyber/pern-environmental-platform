"""Print raw pooled skill dicts from the canonical run."""
import json
import pathlib

root = pathlib.Path(__file__).resolve().parents[1]
m = json.loads((root / "benchmark-results" / "run_20261022T121409" / "metrics.json").read_text())
b = m["tracks"]["C1-GRID"]["pooled"]["h1"]
for k, v in b.items():
    if k.startswith("skill_"):
        print(k, json.dumps(v))
