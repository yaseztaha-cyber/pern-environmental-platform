"""Parse cached GHCNh by-year PSV files -> daily station aggregates.

Outputs benchmark/bench-data/cache/ghcnh_daily.csv with columns:
station, date (UTC+2 local-day bucket), t_mean, t_max, t_min, n_obs
(cohort + eligibility computed downstream in the benchmark builder).
"""
import os
import csv
import datetime as dt

ROOT = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5"
CACHE = os.path.join(ROOT, "benchmark", "bench-data", "cache")

COHORT = {
    "EGI0000HECP": ("CAPITAL INTL ARPT", 30.049, 31.840),
    "EGI0000HEPS": ("PORT SAID", 31.279, 32.240),
    "EGM00062440": ("ISMAILIA", 30.600, 32.250),
    "EGM00062325": ("BALTIM", 30.550, 31.100),
}

UTC_OFF = dt.timedelta(hours=2)   # Egypt standard time bucket (DST ignored, documented)


def parse_file(fname):
    per_day = {}
    p = os.path.join(CACHE, fname)
    with open(p, encoding="utf-8", errors="replace") as fh:
        header = fh.readline().rstrip("\n").split("|")
        if header[0] not in ("STATION", "station"):
            raise ValueError(f"{fname}: unexpected header {header[:4]}")
        ti = header.index("temperature")
        qi = header.index("temperature_Quality_Code")
        di = header.index("DATE")
        for ln in fh:
            r = ln.rstrip("\n").split("|")
            if len(r) < max(ti, qi, di) + 1:
                continue
            try:
                t = dt.datetime.fromisoformat(r[di])
            except ValueError:
                continue
            v = r[ti]
            q = r[qi]
            if not v or v in ("-9999", "-9999.0", "-9999.9"):
                continue
            if q not in ("", "1"):  # only good-quality obs
                continue
            fv = float(v)
            if not (-60 <= fv <= 60):
                continue
            d_local = (t + UTC_OFF).date().isoformat()
            per_day.setdefault(d_local, []).append(fv)
    return per_day


def main():
    rows = []
    stats = {}
    for sid, (name, la, lo) in COHORT.items():
        per_day = {}
        for yr in range(2020, 2027):
            fname = f"ghcnh_{sid}_{yr}.psv"
            if not os.path.exists(os.path.join(CACHE, fname)):
                continue
            try:
                pd_y = parse_file(fname)
            except ValueError as e:
                print(f"skip {fname}: {e}")
                continue
            for d, vals in pd_y.items():
                per_day.setdefault(d, []).extend(vals)
        n = 0
        for d, vals in sorted(per_day.items()):
            rows.append((sid, d, round(sum(vals) / len(vals), 4),
                         round(max(vals), 2), round(min(vals), 2), len(vals)))
            n += 1
        if n:
            stats[sid] = {"name": name, "lat": la, "lon": lo, "days": n,
                          "first": min(per_day), "last": max(per_day),
                          "n_obs": sum(len(v) for v in per_day.values())}
        print(f"{sid} {name}: days={n} range={stats.get(sid, {}).get('first')}..{stats.get(sid, {}).get('last')}")

    out = os.path.join(CACHE, "ghcnh_daily.csv")
    with open(out, "w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["station", "date", "t_mean", "t_max", "t_min", "n_obs"])
        w.writerows(rows)
    print(f"wrote {out} rows={len(rows)}")


if __name__ == "__main__":
    main()
