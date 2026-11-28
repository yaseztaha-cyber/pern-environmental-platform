import os

ROOT = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5"
CACHE = os.path.join(ROOT, "benchmark", "bench-data", "cache")
p = os.path.join(CACHE, "ghcnh_EGM00062325_2026.psv")
with open(p, encoding="utf-8", errors="replace") as fh:
    header = fh.readline().rstrip("\n").split("|")
    print("ncols:", len(header))
    print("indices:", header[0:12])
    for i, h in enumerate(header):
        if h == "temperature":
            print("temperature at", i)
    for n, ln in enumerate(fh):
        if n < 3:
            # print first 12 fields of 3 lines
            r = ln.rstrip("\n").split("|")
            print("row:", r[:14])
        else:
            break
