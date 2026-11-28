import json, urllib.request

params = "T2M,T2M_MAX,T2M_MIN"
url = (f"https://power.larc.nasa.gov/api/temporal/daily/point?parameters={params}"
       "&community=AG&longitude=31.5&latitude=31.0&start=20260820&end=20260831&format=JSON")
with urllib.request.urlopen(url, timeout=90) as r:
    js = json.load(r)
prop = js["properties"]["parameter"]["T2M"]
print("T2M tail:", {k: prop[k] for k in list(prop)[-8:]})
missing = prop[-1][1] if False else None
print("station/metadata keys:", list(js.get("geometry", {}).keys())[:2], js.get("header", {}).get("title"))
