import os
from collections import Counter, defaultdict

ROOT = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5"
CACHE = os.path.join(ROOT, "benchmark", "bench-data", "cache")
stations = [
    "EGI0000HECP",   # CAPITAL INTL ARPT
    "EGI0000HEPS",   # PORT SAID
    "EGM00062440",   # ISMAILIA
    "EGM00062325",   # BALTIM
]
for sid in stations:
    for yr in (2025, 2026):
        p = os.path.join(CACHE, f"ghcnh_{sid}_{yr}.psv")
        if not os.path.exists(p) or os.path.getsize(p) < 1000:
            print(f"{sid} {yr}: no usable file")
            continue
        per_day = defaultdict(list)
        with open(p, encoding="utf-8", errors="replace") as fh:
            header = fh.readline().rstrip("\n").split("|")
            ti = header.index("temperature")
            for ln in fh:
                r = ln.rstrip("\n").split("|")
                d = r[2][:10]
                v = r[ti]
                if v and v not in ("-9999", "-9999.0", "-9999.9"):
                    per_day[d].append(float(v))
        ndays = len(per_day)
        n8 = sum(1 for dv in per_day.values() if len(dv) >= 8)
        n4 = sum(1 for dv in per_day.values() if len(dv) >= 4)
        obs = sum(len(dv) for dv in per_day.values())
        lastd = max(per_day) if per_day else "NA"
        print(f"{sid} {yr}: days={ndays:4d} days>=4obs={n4:4d} days>=8obs={n8:4d} total_obs={obs:5d} last={lastd}")
