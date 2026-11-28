"""Phase 2.1 data quality + suitability audit."""
import csv, json, math, hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[0]
DATA = ROOT / "data"

def audit_csv(path):
    rows = list(csv.DictReader(open(path)))
    n = len(rows)
    cols = list(rows[0].keys()) if rows else []
    missing = {c: sum(1 for r in rows if r.get(c) in (None, "", "nan", "NaN")) for c in cols}
    dup = n - len({json.dumps(r, sort_keys=True) for r in rows})
    # suitability heuristics
    has_target = "target" in cols
    has_ts = "ts" in cols
    has_site = "latitude" in cols and "longitude" in cols
    eligible_forecast = has_target and has_ts
    eligible_calibration = False  # no reference instrument metadata
    eligible_virtual_ml = False
    return {"file": path.name, "rows": n, "cols": cols, "missing": missing,
            "duplicates": dup, "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "suitability": {
                "forecasting": eligible_forecast,
                "calibration": eligible_calibration,
                "virtual_sensor_ml": eligible_virtual_ml,
                "reasons": ["no independent reference instrument metadata"] if not eligible_calibration else [],
            }}

def main():
    out = {f.name: audit_csv(f) for f in sorted(DATA.glob("*.csv"))}
    (ROOT / "RESEARCH_DATA_QUALITY.json").write_text(json.dumps(out, indent=2))
    print("audited", len(out), "datasets")

if __name__ == "__main__":
    main()
