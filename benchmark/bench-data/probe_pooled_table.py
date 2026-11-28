"""Compact report table: pooled skills (skill_point, CI) for all tracks/horizons."""
import json
import pathlib

root = pathlib.Path(__file__).resolve().parents[1]
m = json.loads((root / "benchmark-results" / "run_20261022T121409" / "metrics.json").read_text())

for track in ("C1-GRID", "C1-STA", "EXPL-SERVED"):
    print(f"== {track} (pooled) ==")
    for h, b in m["tracks"][track]["pooled"].items():
        print(f"-- {h} verdict={b['verdict'].split()[0]} n={b.get('paired_cases_per_horizon')}")
        for k, v in b.items():
            if k.startswith("skill_") and isinstance(v, dict) and "skill_point" in v:
                print(f"   {k.replace('skill_','')}: {v['skill_point']:+.4f} [{v['ci_low']:+.4f},{v['ci_high']:+.4f}] n={v['n']}")
            elif k.startswith("skill_") and isinstance(v, dict) and v.get("insufficient"):
                print(f"   {k.replace('skill_','')}: insufficient n={v.get('n')}")
