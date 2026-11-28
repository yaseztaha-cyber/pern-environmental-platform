import json, urllib.request

BASE = "https://previous-runs-api.open-meteo.com/v1/forecast"
for date in ("2024-01-15", "2024-03-15", "2024-06-15", "2024-09-15"):
    q = (f"?latitude=30.5&longitude=31.5"
         f"&hourly=temperature_2m_previous_day1,temperature_2m_previous_day7"
         f"&start_date={date}&end_date={date}&models=ecmwf_ifs025")
    try:
        with urllib.request.urlopen(BASE + q, timeout=90) as r:
            js = json.load(r)
        h = js.get("hourly", {})
        d1 = h.get("temperature_2m_previous_day1", [])
        d7 = h.get("temperature_2m_previous_day7", [])
        n1 = sum(1 for v in d1 if v is not None)
        n7 = sum(1 for v in d7 if v is not None)
        s1 = next((v for v in d1 if v is not None), None)
        print(f"{date}: d1 valid={n1}/24 d7 valid={n7}/24 sample_d1={s1}")
    except Exception as e:
        print(f"{date}: ERROR {e}")
