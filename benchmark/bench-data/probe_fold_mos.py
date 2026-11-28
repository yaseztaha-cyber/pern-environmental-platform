import joblib
from pathlib import Path

root = Path(r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5")
for fold in ("A", "B", "C"):
    p = root / "benchmark" / "artifacts" / f"fold_{fold}_artifact.joblib"
    if not p.exists():
        p = next(iter((root / "benchmark" / "artifacts").glob(f"*/fold_{fold}_artifact.joblib")))
    art = joblib.load(p)
    print(p.parent.name)
    for h in ("1", "7", "30"):
        rec = art["horizons"][h]
        mos = rec.get("mos") or {}
        coef_n = len(mos.get("coef", {}))
        sel = rec.get("selection", "-")
        print(f"  h={h}: mos_coefs={coef_n} n={mos.get('n')} weights={mos.get('blend_weights')} selection={sel} sel_rmse={rec.get('selection_rmse')}")
