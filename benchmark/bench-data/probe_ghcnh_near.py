import csv, math, os

ROOT = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5"
plist = os.path.join(ROOT, "benchmark", "bench-data", "cache", "ghcnh-station-list.csv")
grid_lats = [30.0, 30.5, 31.0, 31.5]
grid_lngs = [30.5, 31.0, 31.5, 32.0]
sites = [(la, lo) for la in grid_lats for lo in grid_lngs]


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


hits = []
with open(plist, encoding="utf-8") as fh:
    for row in csv.DictReader(fh):
        try:
            la = float(row["LATITUDE"]); lo = float(row["LONGITUDE"])
        except (ValueError, KeyError):
            continue
        if not (29.0 <= la <= 32.5 and 29.0 <= lo <= 32.5):
            continue
        ok = row.get("ISO_CODE") == "EG"
        dmin = min(haversine_km(la, lo, s[0], s[1]) for s in sites)
        nearest = min(sites, key=lambda s: haversine_km(la, lo, s[0], s[1]))
        hits.append((row["GHCN_ID"], la, lo, row["ELEVATION"], row["NAME"].strip(), round(dmin, 1), nearest, ok))

hits.sort(key=lambda h: h[5])
for h in hits:
    print(f"{h[0]:14} la={h[1]:7.3f} lo={h[2]:8.3f} elev={h[3]:>7} d={h[5]:5.1f}km near={h[6]} name={h[4]:34} EG={h[7]}")
print(f"\n{sum(1 for h in hits if h[7] and h[5] <= 60)} EG stations within 60km, {sum(1 for h in hits if h[5] <= 60)} stations within 60km total")
