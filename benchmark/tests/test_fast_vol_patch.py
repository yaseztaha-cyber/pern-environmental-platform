"""Assert the fast seasonal-vol patch reproduces the original exactly."""
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "benchmark"))

from benchmark_src.prediction_adapter import install_fast_engine  # noqa: E402
from benchmark_src.data_sources import load_power_truth  # noqa: E402
from benchmark_src.prediction_adapter import build_fold_artifact  # noqa: E402
from app.ml.forecast import ForecastEngine  # noqa: E402

power = load_power_truth()
art_path = build_fold_artifact(power, {}, "A", ROOT / "benchmark" / "artifacts" / "test_patch")
orig = install_fast_engine()

eng = ForecastEngine.load(str(art_path))
rng = np.random.default_rng(7)
for trial in range(50):
    h = str(rng.choice([1, 7, 30]))
    si = int(rng.integers(0, 16))
    ts = pd.Timestamp("2025-04-01") + pd.Timedelta(days=int(rng.integers(0, 150)))
    a = orig(eng, h, si, ts)
    b = eng._seasonal_vol(h, si, ts)
    # identical math; matrix predict reorders float ops at the ~1e-15 level
    assert abs(a - b) < 1e-12, (trial, h, si, ts, a, b)
print("50/50 identical (|diff| < 1e-12): fast seasonal vol matches original")
