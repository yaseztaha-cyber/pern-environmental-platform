"""NASA POWER truth refetch for the benchmark (protocol C1-GRID).

Fetches daily T2M/T2M_MAX/T2M_MIN for the 16 production grid points,
2022-01-01 .. 2026-08-31 (TEST_END), into benchmark/bench-data/cache/power/,
then writes a tidy CSV `power_truth_daily.csv` and a manifest with source,
parameters, and fetch timestamp.  Only benchmark-local files are written.
"""
import json
import os
import time
import urllib.request
from datetime import date, timedelta

ROOT = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5"
CACHE = os.path.join(ROOT, "benchmark", "bench-data", "cache", "power")
os.makedirs(CACHE, exist_ok=True)

LATS = [30.0, 30.5, 31.0, 31.5]
LNGS = [30.5, 31.0, 31.5, 32.0]
START = "20220101"
END = "20260831"
PARAMS = "T2M,T2M_MAX,T2M_MIN"
SENTINELS = {-999.0}


def fetch_point(lat, lng, retries=4):
    url = (f"https://power.larc.nasa.gov/api/temporal/daily/point"
           f"?parameters={PARAMS}&community=AG&latitude={lat}&longitude={lng}"
           f"&start={START}&end={END}&format=JSON")
    last_err = None
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(url, timeout=120) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            last_err = e
            wait = 10 * (attempt + 1)
            print(f"  retry {attempt + 1} for ({lat},{lng}) after {wait}s: {e}")
            time.sleep(wait)
    raise RuntimeError(f"POWER fetch failed for ({lat},{lng}): {last_err}")


def main():
    manifest = {"source": "https://power.larc.nasa.gov/api/temporal/daily/point",
                "params": PARAMS, "community": "AG", "start": START, "end": END,
                "sentinels": sorted(SENTINELS), "fetched_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "points": []}
    rows = []
    for lat in LATS:
        for lng in LNGS:
            key = f"lat{str(lat).replace('-', 'n').replace('.', 'p')}_lon{str(lng).replace('-', 'n').replace('.', 'p')}"
            cache_path = os.path.join(CACHE, f"{key}.json")
            fresh = False
            if os.path.exists(cache_path) and os.path.getsize(cache_path) > 20000:
                fresh = True
                with open(cache_path, encoding="utf-8") as fh:
                    js = json.load(fh)
            else:
                js = fetch_point(lat, lng)
                with open(cache_path, "w", encoding="utf-8") as fh:
                    json.dump(js, fh)
            pp = js["properties"]["parameter"]
            dates = sorted(pp["T2M"])
            n_valid_t2m = sum(1 for d in dates if pp["T2M"][d] not in SENTINELS)
            for d in dates:
                t2m = pp["T2M"][d]; tmax = pp["T2M_MAX"][d]; tmin = pp["T2M_MIN"][d]
                rows.append((lat, lng, f"{d[:4]}-{d[4:6]}-{d[6:]}",
                             None if t2m in SENTINELS else t2m,
                             None if tmax in SENTINELS else tmax,
                             None if tmin in SENTINELS else tmin))
            manifest["points"].append({"key": key, "latitude": lat, "longitude": lng,
                                       "n_days": len(dates), "n_t2m_valid": n_valid_t2m,
                                       "cached": fresh})
            print(f"({lat},{lng}): days={len(dates)} valid_t2m={n_valid_t2m} cached={fresh}")

    out_csv = os.path.join(ROOT, "benchmark", "bench-data", "cache", "power_truth_daily.csv")
    with open(out_csv, "w", encoding="utf-8", newline="") as fh:
        fh.write("latitude,longitude,date,t2m,t2m_max,t2m_min\n")
        for r in rows:
            fh.write(f"{r[0]},{r[1]},{r[2]},{'' if r[3] is None else r[3]},"
                     f"{'' if r[4] is None else r[4]},{'' if r[5] is None else r[5]}\n")

    man_path = os.path.join(ROOT, "benchmark", "bench-data", "power_truth_manifest.json")
    with open(man_path, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
    print(f"wrote {out_csv} rows={len(rows)}")
    print(f"wrote {man_path}")


if __name__ == "__main__":
    main()
