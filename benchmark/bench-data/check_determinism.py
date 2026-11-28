"""Determinism check: canonical run vs the long pooled run (identical data+seed)."""
import json
import pathlib

root = pathlib.Path(__file__).resolve().parents[1]
a = json.loads((root / "benchmark-results" / "run_20261020T165632" / "metrics.json").read_text())
b = json.loads((root / "benchmark-results" / "run_20261022T121409" / "metrics.json").read_text())

diffs = []
for track in a["tracks"]:
    for scope in ("pooled", "horizons"):
        for h, blk in a["tracks"][track].get(scope, {}).items():
            blk_b = b["tracks"][track].get(scope, {}).get(h)
            if blk_b is None:
                diffs.append((track, scope, h, "missing in b"))
                continue
            if blk.get("verdict") != blk_b.get("verdict"):
                diffs.append((track, scope, h, "verdict differs"))
            for m, v in blk.get("methods", {}).items():
                vb = blk_b.get("methods", {}).get(m)
                if vb is None:
                    diffs.append((track, scope, h, f"method {m} missing in b"))
                    continue
                for k in ("mae", "bias", "n", "coverage"):
                    if v.get(k) is not None and round(float(v[k]), 10) != round(float(vb.get(k, -1)), 10):
                        diffs.append((track, scope, h, f"{m}.{k}: {v.get(k)} vs {vb.get(k)}"))
            for k, v in blk.items():
                if k.startswith("skill_") and isinstance(v, dict) and "skill" in v:
                    vb = blk_b.get(k)
                    if vb is None or round(float(v["skill"]), 10) != round(float(vb["skill"]), 10):
                        diffs.append((track, scope, h, f"{k} differs"))
print("determinism diffs:", len(diffs))
for d in diffs[:20]:
    print("  ", d)
