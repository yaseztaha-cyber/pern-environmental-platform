import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5")
sys.path.insert(0, str(ROOT / "benchmark"))

from benchmark_src.baselines import ClimatologyBaseline  # noqa: E402
from benchmark_src.data_sources import load_station_truth  # noqa: E402

stations = load_station_truth()
series = {d: r["t_mean"] for d, r in stations["EGI0000HECP"].items()}
train_vals = {d: v for d, v in sorted(series.items()) if d <= "2025-03-31"}
print("train days:", len(train_vals), min(train_vals), max(train_vals))
cb = ClimatologyBaseline(train_vals, n_harmonics=3)
for t in ("2025-04-01", "2025-04-21", "2025-09-30"):
    v = cb.predict(None, t)
    print(t, "->", v, "finite:", np.isfinite(v))
