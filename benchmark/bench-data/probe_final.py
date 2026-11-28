import json
from pathlib import Path

root = Path(r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5")
run = sorted((root / "benchmark" / "benchmark-results").glob("run_*"))[-1]
m = json.load(open(run / "metrics.json", encoding="utf-8"))
print("run:", run.name)

for track in ("C1-GRID", "C1-STA"):
    tr = m["tracks"][track]
    print(f"\n=== {track} cases={tr['case_count']} ===")
    print("engine method mix (pern):", json.dumps(tr.get("engine_method_mix")))
    diag = tr.get("b3_climatology_diagnostics", {})
    degen = {k: v for k, v in diag.items() if v.get("degenerate")}
    print(f"B3 degenerate sites: {len(degen)}/{len(diag)} -> {list(degen)[:6]}")
    for key, res in tr["horizons"].items():
        ms = res["methods"]
        p = ms.get("pern", {})
        nw = ms.get("pern-no-nwp", {})
        print(f"\n{key}: verdict={res.get('verdict')}")
        for nm, mm in (("pern", p), ("pern-no-nwp", nw), ("B1", ms.get("B1_persistence", {})),
                       ("B3", ms.get("B3_climatology", {})), ("B4", ms.get("B4_nwp_lean", {}))):
            if mm.get("n"):
                print(f"  {nm:11} n={mm['n']:5d} mae={mm['mae']:.3f} bias={mm['bias']:+.3f} "
                      f"cov={mm.get('coverage')} nom={mm.get('coverage_nominal')} "
                      f"{'MISCAL' if mm.get('miscalibration_flag') else ''}")
        for k in ("skill_pern_vs_B1_persistence", "skill_pern_vs_B3_climatology", "skill_pern_vs_B4_nwp_lean"):
            v = res.get(k)
            if not v:
                continue
            if v.get("insufficient"):
                print(f"  {k}: insufficient n={v.get('n')}")
            else:
                print(f"  {k}: skill={v['skill_point']:+.4f} CI[{v['ci_low']:+.4f},{v['ci_high']:+.4f}] n={v['n']}")
        for k in ("skill_B3_vs_B1", "skill_B4_vs_B1", "skill_B4_vs_B3"):
            v = res.get(k)
            if v and not v.get("insufficient"):
                print(f"  {k}: skill={v['skill_point']:+.4f} CI[{v['ci_low']:+.4f},{v['ci_high']:+.4f}]")
