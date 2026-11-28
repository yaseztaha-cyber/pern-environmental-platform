"""Open-Meteo Previous Runs API fetch for the benchmark (protocol C2 + NWP input).

Download archived NWP daily-mean forecasts for the 16 grid points and the
GHCNh station cohort coords, targets 2025-01-01 .. 2026-08-31, monthly chunks.
Bucketed client-side from hourly `temperature_2m` (analysis), plus
`temperature_2m_previous_day1` / `..._day7` (archived runs issued 1 / 7 days
before the valid time) -- per the previous-runs API semantics.

Writes tidy CSV `nwp_prevruns_daily.csv` + manifest.  Benchmark-local only.
"""
import json
import os
import time
import urllib.request
import urllib.error

ROOT = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5"
CACHE = os.path.join(ROOT, "benchmark", "bench-data", "cache", "openmeteo_prevruns")
os.makedirs(CACHE, exist_ok=True)

BASE = "https://previous-runs-api.open-meteo.com/v1/forecast"
MODEL = "ecmwf_ifs025"
HOURLY = "temperature_2m,temperature_2m_previous_day1,temperature_2m_previous_day7"

LATS = [30.0, 30.5, 31.0, 31.5]
LNGS = [30.5, 31.0, 31.5, 32.0]
# GHCNh station cohort (rows = station id, lat, lon):
STATIONS = [
    ("EGI0000HECP", 30.049, 31.840),
    ("EGI0000HEPS", 31.279, 32.240),
    ("EGM00062440", 30.600, 32.250),
    ("EGM00062325", 30.550, 31.100),
]
START_YM = ("2024", "02")
END_YM = ("2026", "08")


def month_end(y, m):
    import calendar
    return calendar.monthrange(y, m)[1]


def month_range():
    months = []
    y, m = int(START_YM[0]), int(START_YM[1])
    ey, em = int(END_YM[0]), int(END_YM[1])
    while (y, m) <= (ey, em):
        months.append((y, m))
        m += 1
        if m == 13:
            y, m = y + 1, 1
    return months


def fetch(url, retries=5):
    last = None
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(url, timeout=120) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (400, 404):
                print(f"  HTTP {e.code} fatal: {e.read()[:300]}")
                raise
            wait = 15 * (attempt + 1)
            print(f"  retry {attempt + 1}: HTTP {e.code} -> sleep {wait}s")
            time.sleep(wait)
        except Exception as e:  # noqa: BLE001
            last = e
            wait = 15 * (attempt + 1)
            print(f"  retry {attempt + 1}: {e} -> sleep {wait}s")
            time.sleep(wait)
    raise RuntimeError(f"fetch failed: {last}")


def daily_means(hourly, date_from):
    """ISO date -> dict of daily means per variable (local Egyptian UTC+2)."""
    import datetime as dt

    fmt = "%Y-%m-%dT%H:%M"
    per_var = {k: v for k, v in hourly.items() if k != "time"}
    per_day = {}
    times = hourly["time"]
    for k, vals in per_var.items():
        acc = {}
        for t, v in zip(times, vals):
            d = t[:10]
            if v is None or v != v:  # None / nan
                continue
            acc.setdefault(d, []).append(float(v))
        for d, vals2 in acc.items():
            if len(vals2) < 4:  # require >=4 valid hourly obs for a stable day mean
                continue
            per_day.setdefault(d, {})[f"{k}_mean"] = sum(vals2) / len(vals2)
    return {d: {k2: r for k2, r in vv.items() if d >= date_from} for d, vv in per_day.items()}


def main():
    months = month_range()
    coords = []
    for lat in LATS:
        for lng in LNGS:
            coords.append((f"grid_{lat}_{lng}", lat, lng))
    for sid, la, lo in STATIONS:
        coords.append((f"station_{sid}", la, lo))

    manifest = {"source": BASE, "model": MODEL, "hourly": HOURLY,
                "coverage_req_hours": 4, "months": [f"{y}-{m:02d}" for y, m in months],
                "fetched_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "files": []}
    rows = []
    n = 0
    for key, la, lo in coords:
        for y, m in months:
            fname = f"{key}_{y}{m:02d}.json"
            cpath = os.path.join(CACHE, fname)
            if os.path.exists(cpath) and os.path.getsize(cpath) > 1000:
                with open(cpath, encoding="utf-8") as fh:
                    js = json.load(fh)
                cached = True
            else:
                q = (f"?latitude={la}&longitude={lo}&hourly={HOURLY}"
                     f"&start_date={y}-{m:02d}-01&end_date={y}-{m:02d}-{month_end(y, m)}"
                     f"&models={MODEL}&wind_speed_unit=ms")
                js = None
                try:
                    js = fetch(BASE + q)
                except Exception as e:  # noqa: BLE001
                    print(f"FAILED {fname}: {e}")
                    continue
                with open(cpath, "w", encoding="utf-8") as fh:
                    json.dump(js, fh)
                cached = False
                n += 1
                time.sleep(0.4)
            date_from = f"{y}-{m:02d}-01"
            dm = daily_means(js.get("hourly", {}), date_from)
            for d, rec in sorted(dm.items()):
                rows.append((la, lo, key, d,
                             round(rec.get("temperature_2m_mean", float("nan")), 4),
                             round(rec.get("temperature_2m_previous_day1_mean", float("nan")), 4),
                             round(rec.get("temperature_2m_previous_day7_mean", float("nan")), 4)))
            manifest["files"].append({"key": key, "ym": f"{y}-{m:02d}", "cached": cached})
            print(f"{fname}: cached={cached} days={len(dm)}")

    out_csv = os.path.join(ROOT, "benchmark", "bench-data", "cache", "nwp_prevruns_daily.csv")
    with open(out_csv, "w", encoding="utf-8", newline="") as fh:
        fh.write("latitude,longitude,point_key,date,t2m_analysis_mean,t2m_prev_day1_mean,t2m_prev_day7_mean\n")
        for r in rows:
            fh.write(",".join("" if (isinstance(v, float) and v != v) else str(v) for v in r) + "\n")
    man_path = os.path.join(ROOT, "benchmark", "bench-data", "nwp_prevruns_manifest.json")
    with open(man_path, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)
    print(f"wrote {out_csv} rows={len(rows)}  fetched_new_calls={n}")
    print(f"wrote {man_path}")


if __name__ == "__main__":
    main()
