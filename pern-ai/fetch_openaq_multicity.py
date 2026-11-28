"""Fetch real OpenAQ PM2.5 labels for multiple cities (Phase 3.5).

Acquires independent, geographically-dispersed air quality data from OpenAQ v3
for spatial holdout validation.  Emits a labeled CSV with the same schema as
real_labeled.csv:

    ts,latitude,longitude,feature_group,temperature,humidity,wind_speed,
    pm25,pm10,no2,so2,o3,month,day_of_year,day_of_week,target,city

Weather features are NOT available from OpenAQ and are left as NaN; benchmarks
use pm25 persistence/climatology baselines that do not require weather features.

target = next day's PM2.5 (1-day-ahead forecasting task) per station.

OpenAQ v3 serves measurements per sensor, not per location.  Each location has
one sensor per parameter.  The script:
  1. Resolves each city to its nearest OpenAQ station via /v3/locations?bbox
  2. Lists the station's sensors via /v3/locations/{id}
  3. Picks the pm25 sensor
  4. Fetches hourly measurements via /v3/sensors/{sensor_id}/measurements
  5. Daily-averages and builds a labeled frame with target = next-day pm25

Usage:
    python fetch_openaq_multicity.py [--start 2017-01-01] [--end 2024-01-01]
                                     [--out data/openaq_labeled.csv]
                                     [--cities Cairo:30.04:31.23:EG,...]
Env:
    OPENAQ_API_KEY   required v3 key
"""
import argparse
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
DEFAULT_OUT = DATA / "openaq_labeled.csv"

OPENAQ_BASE = "https://api.openaq.org/v3"
PAGE_SIZE = 1000
MAX_PAGES = 20
SLEEP_SECS = 0.2

DEFAULT_CITIES = [
    ("Cairo", 30.0441, 31.2358, "EG"),
    ("Cairo_Walkthru", 30.0994, 31.6385, "EG"),
    ("Tokyo", 35.6889, 139.5639, "JP"),
    ("MexicoCity", 19.3573, -99.2628, "MX"),
    ("Johannesburg", -25.6257, 27.8518, "ZA"),
]


def _openaq_get(path, api_key, params=None):
    r = requests.get(
        f"{OPENAQ_BASE}{path}",
        headers={"X-API-Key": api_key},
        params=params,
        timeout=60,
    )
    if r.status_code == 404:
        return None
    r.raise_for_status()
    return r.json()


def find_station(lat, lng, api_key):
    half = 50000 / 111000.0
    bbox = f"{lng - half},{lat - half},{lng + half},{lat + half}"
    body = _openaq_get("/locations", api_key, params={"bbox": bbox, "limit": 5})
    if not body:
        return None
    results = body.get("results") or []
    if not results:
        return None
    loc = results[0]
    return {
        "id": loc.get("id"),
        "name": loc.get("name"),
        "lat": (loc.get("coordinates") or {}).get("latitude"),
        "lng": (loc.get("coordinates") or {}).get("longitude"),
    }


def pm25_sensor_id(station_id, api_key):
    body = _openaq_get(f"/locations/{station_id}", api_key)
    if not body:
        return None
    results = body.get("results") or []
    if not results:
        return None
    for s in results[0].get("sensors") or []:
        if s.get("parameter", {}).get("name") == "pm25":
            return s.get("id")
    return None


def fetch_measurements(sensor_id, start, end, api_key):
    rows = []
    offset = 0
    for _ in range(MAX_PAGES):
        body = _openaq_get(
            f"/sensors/{sensor_id}/measurements",
            api_key,
            params={
                "datetime_from": start,
                "datetime_to": end,
                "limit": PAGE_SIZE,
                "offset": offset,
            },
        )
        if not body:
            break
        results = body.get("results") or []
        if not results:
            break
        for r in results:
            value = r.get("value")
            period = r.get("period") or {}
            df = period.get("datetimeFrom") or {}
            ts = df.get("utc")
            if ts is not None and value is not None:
                rows.append((ts, float(value)))
        meta = body.get("meta") or {}
        found_raw = meta.get("found")
        found = None
        if found_raw is not None:
            try:
                found = int(found_raw)
            except (ValueError, TypeError):
                found = None
        offset += len(results)
        if found is not None and offset >= found:
            break
        time.sleep(SLEEP_SECS)
    return rows


def fetch_city_hourly(city, lat, lng, start, end, api_key):
    station = find_station(lat, lng, api_key)
    if not station:
        print(f"[OpenAQ] {city}: no station found", file=sys.stderr)
        return None
    sensor = pm25_sensor_id(station["id"], api_key)
    if sensor is None:
        print(f"[OpenAQ] {city}: no pm25 sensor", file=sys.stderr)
        return None
    try:
        rows = fetch_measurements(sensor, start + "T00:00:00Z", end + "T00:00:00Z", api_key)
    except Exception as exc:
        print(f"[OpenAQ] {city}: fetch failed: {exc}", file=sys.stderr)
        return None
    if not rows:
        print(f"[OpenAQ] {city}: no measurements in {start}..{end}", file=sys.stderr)
        return None
    return {
        "city": city,
        "station": station,
        "sensor_id": sensor,
        "pm25": rows,
    }


def daily_mean(raw_pairs):
    if not raw_pairs:
        return pd.Series(dtype=float)
    df = pd.DataFrame(raw_pairs, columns=["ts", "value"])
    df["ts"] = pd.to_datetime(df["ts"], utc=True)
    df["date"] = df["ts"].dt.normalize().dt.tz_localize(None)
    g = df.groupby("date")["value"].mean()
    g.index = g.index.rename("date")
    return g


def build_labeled_frame(city_data, start, end):
    idx = pd.date_range(start=pd.Timestamp(start), end=pd.Timestamp(end), freq="D")
    frames = []
    for city, data in city_data.items():
        if data is None:
            continue
        lat, lng = data["station"]["lat"], data["station"]["lng"]
        joined = pd.DataFrame(index=idx)
        joined["pm25"] = daily_mean(data.get("pm25") or []).reindex(idx.date)
        joined["latitude"] = lat
        joined["longitude"] = lng
        joined["city"] = city
        frames.append(joined)
    if not frames:
        return None
    df = pd.concat(frames)
    df = df.reset_index().rename(columns={"index": "ts"})
    df["ts"] = pd.to_datetime(df["ts"])
    df["feature_group"] = "air"
    df["temperature"] = np.nan
    df["humidity"] = np.nan
    df["wind_speed"] = np.nan
    df["pm10"] = np.nan
    df["no2"] = np.nan
    df["so2"] = np.nan
    df["o3"] = np.nan
    df["month"] = df["ts"].dt.month
    df["day_of_year"] = df["ts"].dt.dayofyear
    df["day_of_week"] = df["ts"].dt.weekday
    df = df.sort_values(["latitude", "longitude", "ts"]).reset_index(drop=True)
    df["target"] = df.groupby(["latitude", "longitude"])["pm25"].shift(-1)
    df = df.dropna(subset=["target"]).reset_index(drop=True)
    df["pm25"] = pd.to_numeric(df["pm25"], errors="coerce").round(2)
    cols = ["ts", "latitude", "longitude", "feature_group", "temperature", "humidity",
            "wind_speed", "pm25", "pm10", "no2", "so2", "o3",
            "month", "day_of_year", "day_of_week", "target", "city"]
    return df[cols]


def parse_cities(s):
    out = []
    for item in s.split(","):
        parts = item.split(":")
        name = parts[0]
        lat = float(parts[1])
        lng = float(parts[2])
        cc = parts[3] if len(parts) > 3 else "XX"
        out.append((name, lat, lng, cc))
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description="Fetch real OpenAQ labels for multiple cities")
    ap.add_argument("--start", default="2017-01-01")
    ap.add_argument("--end", default="2024-01-01")
    ap.add_argument("--out", default=str(DEFAULT_OUT))
    ap.add_argument("--cities", default=",".join(f"{n}:{la}:{lo}:{c}" for n, la, lo, c in DEFAULT_CITIES),
                    help="comma-separated name:lat:lng:country")
    ap.add_argument("--api-key", default=os.environ.get("OPENAQ_API_KEY", ""))
    args = ap.parse_args(argv)

    if not args.api_key:
        print("[OpenAQ] no OPENAQ_API_KEY -> aborting (no synthetic fallback for multicity)", file=sys.stderr)
        return 1

    cities = parse_cities(args.cities)
    city_data = {}
    n_ok = 0
    for name, lat, lng, cc in cities:
        try:
            data = fetch_city_hourly(name, lat, lng, args.start, args.end, args.api_key)
        except Exception as exc:
            print(f"[OpenAQ] {name} ({lat},{lng}) failed: {exc}", file=sys.stderr)
            data = None
        if data and data.get("pm25"):
            city_data[name] = data
            n_ok += 1
        time.sleep(SLEEP_SECS)

    if not city_data:
        print("[OpenAQ] no fetchable locations", file=sys.stderr)
        return 1

    df = build_labeled_frame(city_data, args.start, args.end)
    if df is None or len(df) == 0:
        print("[OpenAQ] empty labeled frame", file=sys.stderr)
        return 1

    df.to_csv(args.out, index=False)
    n_sites = df.groupby(["latitude", "longitude"]).ngroups
    n_cities = df["city"].nunique()
    print(f"[OpenAQ] {n_ok}/{len(cities)} cities with real data")
    print(f"rows: {len(df)} | sites: {n_sites} | cities: {n_cities}")
    print(f"pm25 mean {df['pm25'].mean():.2f} std {df['pm25'].std():.2f} "
          f"| target std {df['target'].std():.2f} | NaN pm25: {int(df['pm25'].isna().sum())}")
    print(f"cities: {sorted(df['city'].unique().tolist())}")
    print(f"date range: {df['ts'].min()} .. {df['ts'].max()}")
    print(f"wrote -> {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
