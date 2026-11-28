import json, urllib.request

BASE = "https://previous-runs-api.open-meteo.com/v1/forecast"
for date in ("2024-01-25", "2024-02-01", "2024-02-08", "2024-02-15", "2024-02-22"):
    q = (f"?latitude=30.5&longitude=31.5"
         f"&hourly=temperature_2m_previous_day1,temperature_2m_previous_day7"
         f"&start_date={date}&end_date={date}&models=ecmwf_ifs025")
    try:
        with urllib.request.urlopen(BASE + q, timeout=90) as r:
            js = json.load(r)
        h = js.get("hourly", {})
        n1 = sum(1 for v in h.get("temperature_2m_previous_day1", []) if v is not None)
        n7 = sum(1 for v in h.get("temperature_2m_previous_day7", []) if v is not None)
        print(f"{date}: d1={n1}/24 d7={n7}/24")
    except Exception as e:
        print(f"{date}: ERROR {e}")
