import csv, math, json, subprocess, os

ROOT = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5"
plist = os.path.join(ROOT, "benchmark", "bench-data", "cache", "ghcnh-station-list.csv")
grid = [(la, lo) for la in [30.0, 30.5, 31.0, 31.5] for lo in [30.5, 31.0, 31.5, 32.0]]


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


rows = []
with open(plist, encoding="utf-8") as fh:
    for row in csv.DictReader(fh):
        if row["ISO_CODE"] != "EG":
            continue
        try:
            la = float(row["LATITUDE"]); lo = float(row["LONGITUDE"])
        except (ValueError, KeyError):
            continue
        if not (-90 < la < 90 and -180 < lo < 180):
            continue
        dmin = min(haversine_km(la, lo, s[0], s[1]) for s in grid)
        rows.append((row["GHCN_ID"], la, lo, row["NAME"].strip(), dmin))

print(f"EG stations total: {len(rows)}")
with open(os.path.join(ROOT, "benchmark", "bench-data", "cache", "ghcnh_eg_all.json"), "w") as fh:
    json.dump(rows, fh, indent=1)

# HEAD by-year files for all, keep those existing
live = []
for sid, la, lo, name, dmin in rows:
    got = {}
    for yr in (2025, 2026):
        url = f"https://noaa-ghcnh-pds.s3.amazonaws.com/hourly/access/by-year/{yr}/psv/GHCNh_{sid}_{yr}.psv"
        r = subprocess.run(["curl.exe", "-s", "-o", "NUL", "-w", "%{http_code}", "-I", "--max-time", "30", url], capture_output=True, text=True)
        code = (r.stdout or "").strip()[-3:]
        if code == "200":
            got[yr] = True
    if got:
        live.append((sid, la, lo, name, round(dmin, 1), sorted(got)))
        print(f"LIVE {sid:14} d={dmin:6.1f}km years={sorted(got)} {name}")
