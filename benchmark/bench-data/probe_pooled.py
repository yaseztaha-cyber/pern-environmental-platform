"""Probe pooled per-horizon results from the latest benchmark run."""
import json
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parents[1]
runs = sorted((root / "benchmark-results").glob("run_*"))
run = root / "benchmark-results" / (runs[-1].name)
print("run:", run.name)
m = json.loads((run / "metrics.json").read_text())

for track in ("C1-GRID", "C1-STA", "EXPL-SERVED"):
    t = m["tracks"][track]
    print(f"\n=== {track} pooled ===")
    for h, b in t.get("pooled", {}).items():
        print(f"{h}: verdict={b['verdict']}")
        for name, v in b["methods"].items():
            mae = v.get("mae")
            cov = v.get("coverage")
            nom = v.get("coverage_nominal")
            print(f"  {name:<22} n={v.get('n')!s:>5} mae={mae if mae is None else round(mae,3)} bias={v.get('bias') if v.get('bias') is None else round(v['bias'],3)} cov={cov if cov is None else round(cov,3)} nom={nom}")
        for kk, v in b.get("pairwise", {}).items():
            print(f"  {kk}: skill={v['skill']:.4f} CI{v['ci']} n={v.get('n')}")
        print(f"  gates: cases={b.get('paired_cases_per_horizon')} >=3000:{b.get('headline_case_gate_met')} months={b.get('contiguous_test_months')} range={b.get('month_range')}")

# station gate + fold-level verdict summary for C1-STA
print("\n=== C1-STA fold verdicts ===")
for h, b in m["tracks"]["C1-STA"].get("horizons", {}).items():
    print(h, b["verdict"])

# EXPL pooled
print("\n=== EXPL-SERVED pooled detail ===")
for h, b in m["tracks"]["EXPL-SERVED"].get("pooled", {}).items():
    print(h, b["verdict"], {k: round(v['mae'], 3) for k, v in b['methods'].items() if v.get('mae') is not None})
