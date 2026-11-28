import sys
from pathlib import Path

import pandas as pd

ROOT = Path(r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5")
sys.path.insert(0, str(ROOT / "benchmark"))

from benchmark_src.data_sources import load_power_truth, load_nwp_prevruns  # noqa: E402
from benchmark_src.prediction_adapter import fold_series_sites, _nwp_map_from_arch  # noqa: E402
from benchmark_src import protocol as P  # noqa: E402

power = load_power_truth()
arch = load_nwp_prevruns()
print("arch keys:", list(arch)[:3], len(arch))
first = next(iter(arch.items()))
print("first cell keys:", list(first[1])[:3])

sites = fold_series_sites(power, "B")
print("fold B site 0: dates", len(sites[0][0]), "last:", sites[0][0][-1])
for h in (1, 7):
    m = _nwp_map_from_arch(sites, arch, h)
    print(f"h={h}: nwp_map size = {len(m)}")
    if m:
        k = next(iter(m))
        print("  sample:", k[1].date(), m[k])
