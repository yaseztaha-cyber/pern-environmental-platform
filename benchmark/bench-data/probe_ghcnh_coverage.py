import os
from collections import defaultdict

ROOT = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5"
CACHE = os.path.join(ROOT, "benchmark", "bench-data", "cache")

for f in ["ghcnh_EGM00062339_2026.psv", "ghcnh_EGI0000HE35_2026.psv"]:
    p = os.path.join(CACHE, f)
    print(f"== {f} ==")
    print(open(p, encoding="utf-8", errors="replace").read()[:400])

for f in ["ghcnh_EGM00062325_2026.psv", "ghcnh_EGI0000HECP_2026.psv", "ghcnh_EGI0000HEPS_2026.psv", "ghcnh_EGM00062357_2026.psv", "ghcnh_EGI0000HE35_2026.psv"]:
    p = os.path.join(CACHE, f)
    if not os.path.exists(p):
        continue
    days = defaultdict(list)
    first = None
    with open(p, encoding="utf-8", errors="replace") as fh:
        header = fh.readline().rstrip("\n").split("|")
        for ln in fh:
            r = ln.rstrip("\n").split("|")
            if len(r) < 5:
                continue
            d = r[0][:10]
            if first is None or d < first:
                first = d
            if "temp" in header and "temp" in [h.lower() for h in header]:
                pass
            ti = header.index("temp") if "temp" in header else None
            if ti is not None:
                v = r[ti]
                if v not in ("", "-9999", "-9999.0"):
                    days[d].append(float(v))
    n = len(days)
    n_full = sum(1 for dv in days.values() if len(dv) >= 8)
    print(f"{f}: header={header[:8]}... cols={len(header)} first={first} days={n} days>=8obs={n_full} lastday={max(days) if days else 'NA'}")
