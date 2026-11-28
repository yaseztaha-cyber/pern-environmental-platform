import json
from pathlib import Path

run = sorted(Path(r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5\benchmark\benchmark-results").glob("run_*"))[-1]
m = json.load(open(run / "metrics.json", encoding="utf-8"))
print("run:", run.name)

for track in ("C1-GRID", "C1-STA", "EXPL-SERVED"):
    tr = m["tracks"][track]
    print(f"\n=== {track} (cases={tr.get('case_count')}) ===")
    for key, res in tr["horizons"].items():
        ms = res["methods"]
        pern = ms.get("pern", {})
        nonwp = ms.get("pern-no-nwp", {})
        b1 = ms.get("B1_persistence", {})
        b3 = ms.get("B3_climatology", {})
        b4 = ms.get("B4_nwp_lean", {})
        print(f"\n{key}: verdict={res.get('verdict')}")
        for name, mm in (("pern", pern), ("pern-no-nwp", nonwp), ("B1", b1), ("B3", b3), ("B4", b4)):
            if mm.get("n"):
                cov = mm.get("coverage")
                nom = mm.get("coverage_nominal")
                flag = mm.get("miscalibration_flag", False)
                tag = " MISCAL" if (flag and name.startswith("pern")) else ""
                print(f"  {name:12} n={mm['n']:5d} mae={mm['mae']:.3f} rmse={mm['rmse']:.3f} "
                      f"bias={mm['bias']:+.3f} cov={cov if cov is None else round(cov, 3)}"
                      f"{'' if nom is None else f' vs nom {nom}'}{tag}")
        for k in ("skill_pern_vs_B1_persistence", "skill_pern_vs_B3_climatology", "skill_pern_vs_B4_nwp_lean"):
            v = res.get(k)
            if not v:
                continue
            if v.get("insufficient"):
                print(f"  {k}: insufficient n={v.get('n')}")
            else:
                print(f"  {k}: skill={v['skill_point']:.4f} CI[{v['ci_low']:.4f},{v['ci_high']:.4f}] "
                      f"mae_pern={v.get('mae_pern', v.get('mae_m1')):.3f} mae_base={v.get('mae_base', v.get('mae_m2')):.3f} n={v['n']}")
