import json, urllib.request, urllib.error

BASE = "https://previous-runs-api.open-meteo.com/v1/forecast"
q = {
    "latitude": "30.6",
    "longitude": "31.0167",
    "hourly": "temperature_2m,temperature_2m_previous_day1,temperature_2m_previous_day7",
    "start_date": "2025-11-06",
    "end_date": "2025-11-07",
    "models": "ecmwf_ifs025",
    "wind_speed_unit": "ms",
}
url = BASE + "?" + "&".join(f"{k}={v}" for k, v in q.items())
print("GET", url)
try:
    with urllib.request.urlopen(url, timeout=90) as r:
        js = json.load(r)
    h = js.get("hourly", {})
    for k, v in h.items():
        if isinstance(v, list):
            print(f"{k}: n={len(v)} first={v[0]} mid={v[len(v)//2]} last={v[-1]}")
        else:
            print(f"{k}: {v}")
except urllib.error.HTTPError as e:
    print("HTTP", e.code, e.read()[:600])
