#!/usr/bin/env python3
"""Does "usual range for this date" hold up against real buoys?

Range and correction factor come from 2016-2022; it is scored on 2023-2025, which
neither has seen. Writes correction.json (buoy position + factor) for the app.
"""
import concurrent.futures as cf
import datetime as dt
import gzip
import json
import statistics as st
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUOYS = {"44065": (40.368, -73.701), "44025": (40.251, -73.164), "46053": (34.241, -119.839),
         "46221": (33.860, -118.641), "46026": (37.750, -122.838)}
TRAIN, TEST = range(2016, 2023), range(2023, 2026)
BAND = (0.07, 0.93)  # same as typical() in js/score.js


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "surf-web"}), timeout=90) as r:
        return r.read()


def buoy_daily(bid):
    out = {}
    for y in [*TRAIN, *TEST]:
        try:
            raw = gzip.decompress(get(f"https://www.ndbc.noaa.gov/data/historical/stdmet/{bid}h{y}.txt.gz"))
        except Exception:
            continue
        for line in raw.decode("ascii", "replace").splitlines():
            f = line.split()
            if len(f) < 9 or f[0].startswith("#"):
                continue
            h = float(f[8])
            if h < 50:  # 99.00 = missing
                day = dt.date(int(f[0]), int(f[1]), int(f[2]))
                out[day] = max(h, out.get(day, 0))
    return out


def model_daily(lat, lon):
    j = json.loads(get(f"https://marine-api.open-meteo.com/v1/marine?latitude={lat}&longitude={lon}"
                       "&daily=wave_height_max&start_date=2016-01-01&end_date=2025-12-31&models=era5_ocean"))
    d = j["daily"]
    return {dt.date.fromisoformat(t): v for t, v in zip(d["time"], d["wave_height_max"]) if v is not None}


def pct(a, p):
    i = (len(a) - 1) * p
    lo = int(i)
    return a[lo] + (a[min(lo + 1, len(a) - 1)] - a[lo]) * (i - lo)


def one(bid):
    lat, lon = BUOYS[bid]
    real, model = buoy_daily(bid), model_daily(lat, lon)
    both = [d for d in real if d in model and d.year in TRAIN and model[d] > 0]
    factor = st.median(real[d] for d in both) / st.median(model[d] for d in both)

    def band(day):
        vals = []
        for y in TRAIN:
            centre = dt.date(y, day.month, min(day.day, 28))
            vals += [model[c] for k in range(-7, 8) if (c := centre + dt.timedelta(k)) in model]
        vals = sorted(v * factor for v in vals)
        return pct(vals, BAND[0]), pct(vals, BAND[1])

    tested = [d for d in real if d.year in TEST]
    bands = [(real[d], *band(d)) for d in tested]
    n = len(bands)
    return bid, {"lat": lat, "lon": lon, "factor": round(factor, 3)}, {
        "days": n, "inside": sum(lo <= v <= hi for v, lo, hi in bands) / n,
        "below": sum(v < lo for v, lo, _ in bands) / n, "above": sum(v > hi for v, _, hi in bands) / n}


def main():
    corr = {}
    with cf.ThreadPoolExecutor(5) as ex:
        for bid, c, r in ex.map(one, BUOYS):
            corr[bid] = c
            print(f"{bid}  factor {c['factor']:.2f}  days {r['days']}  inside {r['inside']:.0%}"
                  f"  below {r['below']:.0%}  above {r['above']:.0%}")
    (ROOT / "correction.json").write_text(json.dumps(corr) + "\n")


if __name__ == "__main__":
    main()
