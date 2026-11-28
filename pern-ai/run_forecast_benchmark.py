"""Real forecast benchmark on real_labeled.csv (no fabrication)."""
import json, hashlib
import numpy as np
import pandas as pd
from pathlib import Path

ROOT = Path(__file__).resolve().parents[0]
df = pd.read_csv(ROOT / "data" / "real_labeled.csv")
df = df.sort_values("ts").reset_index(drop=True)
split = int(len(df) * 0.8)
train, test = df.iloc[:split], df.iloc[split:]
y_test = test["target"].to_numpy(float)

pers_pred = test["temperature"].to_numpy(float)
mae_pers = float(np.mean(np.abs(pers_pred - y_test)))
rmse_pers = float(np.sqrt(np.mean((pers_pred - y_test) ** 2)))

clim = train.groupby("day_of_year")["target"].mean()
clim_pred = test["day_of_year"].map(clim).fillna(train["target"].mean()).to_numpy(float)
mae_clim = float(np.mean(np.abs(clim_pred - y_test)))
rmse_clim = float(np.sqrt(np.mean((clim_pred - y_test) ** 2)))

result = {
    "dataset": "real_labeled.csv",
    "rows": len(df),
    "train_rows": len(train),
    "test_rows": len(test),
    "split": "chronological 80/20",
    "baselines": {
        "persistence": {"mae": round(mae_pers, 4), "rmse": round(rmse_pers, 4)},
        "climatology": {"mae": round(mae_clim, 4), "rmse": round(rmse_clim, 4)},
    },
    "sha256": hashlib.sha256((ROOT/"data"/"real_labeled.csv").read_bytes()).hexdigest(),
}
(ROOT / "forecast_benchmark_result.json").write_text(json.dumps(result, indent=2))
print(json.dumps(result, indent=2))
