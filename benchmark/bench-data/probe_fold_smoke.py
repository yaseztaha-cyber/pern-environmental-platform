import sys, csv, math
from collections import defaultdict
from pathlib import Path

ROOT = Path(r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5")
sys.path.insert(0, str(ROOT / "benchmark"))

from benchmark_src.prediction_adapter import build_fold_artifact  # noqa: E402
from benchmark_src.data_sources import load_power_truth  # noqa: E402
from app.ml.forecast import ForecastEngine  # noqa: E402

power = load_power_truth()
print("power sites:", len(power), "sample:", next(iter(power.items()))[0])

# partial NWP map from whatever chunks exist
arch = defaultdict(dict)
nwp_dir = ROOT / "benchmark" / "bench-data" / "cache" / "openmeteo_prevruns"
n = 0
for f in sorted(nwp_dir.glob("grid_*.json")):
    js = None
    import json
    with open(f, encoding="utf-8") as fh:
        js = json.load(fh)
    payload = js.get("hourly", {})
    if not payload:
        continue
    lats = f.name.split("_")[1]
    la = float(lats.replace("n", "-").replace("p", "."))
    lngs = f.name.split("_")[2][:6]
    lo = float(lngs.replace("n", "-").replace("p", "."))
    times = payload.get("time", [])
    for var in ("temperature_2m_previous_day1",):
        if var not in payload:
            continue
        acc = {}
        for t, v in zip(times, payload[var]):
            if v is None or v != v:
                continue
            acc.setdefault(t[:10], []).append(float(v))
        for d, vals in acc.items():
            if d[:7] != f.name.split("_")[3][:7]:
                continue
            if len(vals) >= 4:
                arch[(la, lo)][d] = math.nan  # placeholder, filled below
    n += 1
# simpler: recompute daily means directly
arch = defaultdict(dict)
for f in sorted(nwp_dir.glob("grid_*.json")):
    import json
    with open(f, encoding="utf-8") as fh:
        js = json.load(fh)
    payload = js.get("hourly", {})
    if not payload:
        continue
    la = float(f.name.split("_")[1].replace("n", "-").replace("p", "."))
    lo = float(f.name.split("_")[2].replace("n", "-").replace("p", "."))
    times = payload.get("time", [])
    acc1, acc7 = {}, {}
    for t, v1, v7 in zip(times, payload.get("temperature_2m_previous_day1", []), payload.get("temperature_2m_previous_day7", [])):
        if v1 is not None and v1 == v1:
            acc1.setdefault(t[:10], []).append(float(v1))
        if v7 is not None and v7 == v7:
            acc7.setdefault(t[:10], []).append(float(v7))
    for d, vals in acc1.items():
        if len(vals) >= 4:
            arch[(la, lo)].setdefault(d, {"d1": math.nan})
    for d, vals in acc1.items():
        if len(vals) >= 4:
            arch[(la, lo)][d]["d1"] = sum(vals) / len(vals)
    for d, vals in acc7.items():
        if len(vals) >= 4:
            arch[(la, lo)].setdefault(d, {"d7": math.nan})
    for d, vals in acc7.items():
        if len(vals) >= 4:
            arch[(la, lo)][d]["d7"] = sum(vals) / len(vals)

print("nwp cells:", len(arch), "sample d1:", next(iter(next(iter(arch.values())).items()))[1])

out = ROOT / "benchmark" / "artifacts"
path = build_fold_artifact(power, dict(arch), "A", out)
print("artifact:", path)

eng = ForecastEngine.load(str(path))
r = eng.center(1, 30.5, 31.5, "2025-04-08", obs_temperature=25.0, nwp_temperature=24.0)
print("center h1:", r)
r2 = eng.center(7, 30.5, 31.5, "2025-04-14", obs_temperature=25.0, nwp_temperature=22.0)
print("center h7:", r2)
iv = eng.interval(30, 30.5, 31.5, "2025-04-30", obs_temperature=25.0)
print("interval h30:", iv)
