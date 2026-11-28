import sys
from pathlib import Path
import numpy as np
import pandas as pd

ROOT = Path(r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5")
sys.path.insert(0, str(ROOT / "benchmark"))

from benchmark_src.data_sources import load_power_truth, load_nwp_prevruns  # noqa: E402
import benchmark_src.prediction_adapter as pa  # noqa: E402

power = load_power_truth()
arch = load_nwp_prevruns()

# instrument _mos_layer
orig_mos = pa._mos_layer


def spy_mos(sites, nwp_map, anomaly, h):
    print(f"[spy] h={h} nwp_map size={len(nwp_map)}")
    triples_debug = pa._fold_split(sites, h)[0]
    n_finite = sum(1 for i, j, k in triples_debug
                   if np.isfinite(nwp_map.get((i, pd.Timestamp(sites[i][0][k]).normalize()), float("nan"))))
    print(f"[spy] cal pairs={len(triples_debug)} with nwp={n_finite}")
    return orig_mos(sites, nwp_map, anomaly, h)


pa._mos_layer = spy_mos
out = pa.build_fold_artifact(power, arch, "B", ROOT / "benchmark" / "artifacts" / "debug_mos")
print("built", out)
