"""Print pooled headline stats + per-fold summary for report writing."""
import json
import pathlib

root = pathlib.Path(__file__).resolve().parents[1]
run = root / "benchmark-results" / "run_20261022T121409"
m = json.loads((run / "metrics.json").read_text())

def fmt(x, nd=3):
    return "-" if x is None else f"{x:+.{nd}f}" if isinstance(x, float) else f"{x}"

print("== pooled C1-GRID / C1-STA / EXPL-SERVED ==")
for track in ("C1-GRID", "C1-STA", "EXPL-SERVED"):
    t = m["tracks"][track]
    print(f"\n-- {track} --")
    for h, b in t["pooled"].items():
        pern = next((m for m in ("pern", "pern-prod") if m in b["methods"]), None)
        v = b["methods"][pern]
        print(f"{h}: {b['verdict']} | pern({pern}) mae={v['mae']:.3f} cov={v['coverage']} nom={v['coverage_nominal']} miscal={b['methods'][pern].get('miscalibration_flag')} | gate>=3000: {b['headline_case_gate_met']} months: {b['contiguous_test_months']}")
        for k, pv in b.items():
            if k.startswith("skill_pern_vs") and isinstance(pv, dict) and "skill" in pv:
                lo, hi = pv["ci"]
                print(f"   {k}: {pv['skill']:+.4f} CI[{lo:+.4f},{hi:+.4f}] n={pv['n']}")
        b1 = b["methods"].get("B1_persistence", {})
        b3 = b["methods"].get("B3_climatology", {})
        print(f"   B1 mae={b1.get('mae') and round(b1['mae'],3)} B3 mae={b3.get('mae') and round(b3['mae'],3)} (B3 n={b3.get('n')})")

print("\n== C2 components pooled pern vs B4 (nwp lean) ==")
for track in ("C1-GRID", "C1-STA"):
    for h, b in m["tracks"][track]["pooled"].items():
        k = "skill_pern_vs_B4_nwp_lean"
        pv = b.get(k)
        if isinstance(pv, dict) and "skill" in pv:
            lo, hi = pv["ci"]
            print(f"  {track} {h}: {pv['skill']:+.4f} CI[{lo:+.4f},{hi:+.4f}] n={pv['n']}")
        else:
            print(f"  {track} {h}: insufficient")

print("\n== folds: b4 vs b1/b3 (archived NWP beats baselines C2 part-1) ==")
for h, b in m["tracks"]["C1-GRID"]["horizons"].items():
    b4b1 = b.get("skill_B4_vs_B1")
    b4b3 = b.get("skill_B4_vs_B3")
    if isinstance(b4b1, dict) and "skill" in b4b1:
        lo, hi = b4b1["ci"]
        print(f"  B4vsB1 {h}: {b4b1['skill']:+.4f} CI[{lo:+.4f},{hi:+.4f}]")
    if isinstance(b4b3, dict) and "skill" in b4b3:
        lo, hi = b4b3["ci"]
        print(f"  B4vsB3 {h}: {b4b3['skill']:+.4f} CI[{lo:+.4f},{hi:+.4f}]")
