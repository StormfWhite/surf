#!/usr/bin/env python3
"""Buoy readings as JSON: the latest for every NOAA buoy, plus 48 hours for those the built-in spots use."""
import concurrent.futures as cf
import datetime as dt
import json
import os
import sys
import urllib.request
from pathlib import Path

BASE = "https://www.ndbc.noaa.gov/data"
ROOT = Path(__file__).resolve().parent.parent
NOW = dt.datetime.now(dt.timezone.utc)


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "surf-web"})
    return urllib.request.urlopen(req, timeout=60).read().decode("ascii", "replace")


def num(v):
    return None if v == "MM" else float(v)


def stamp(y, mo, d, h, mi):
    return f"{y}-{mo}-{d}T{h}:{mi}:00Z"


def ago(hours):
    return (NOW - dt.timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:00Z")


def latest():
    out = {}
    for line in get(f"{BASE}/latest_obs/latest_obs.txt").splitlines():
        f = line.split()
        if line.startswith("#") or len(f) < 19 or f[11] == "MM":
            continue
        out[f[0]] = {"lat": float(f[1]), "lon": float(f[2]), "t": stamp(*f[3:8]),
                     "wvht": num(f[11]), "dpd": num(f[12]), "mwd": num(f[14]), "wtmp": num(f[18])}
    return out


def history(bid):
    """[time, height m, period s, direction] oldest first; wave values arrive hourly, water more often."""
    rows, water = [], None
    try:
        lines = get(f"{BASE}/realtime2/{bid}.txt").splitlines()
    except Exception as e:
        print(bid, "no history:", e)
        return bid, [], None
    for line in lines[2:]:
        f = line.split()
        t = stamp(*f[:5])
        if t < ago(48):
            break
        water = water if water is not None else num(f[14])
        if f[8] != "MM":
            rows.append([t, num(f[8]), num(f[9]), num(f[11])])
    return bid, rows[::-1], water


def positions():
    out = {}
    for line in get(f"{BASE}/latest_obs/latest_obs.txt").splitlines()[2:]:
        f = line.split()
        out[f[0]] = (float(f[1]), float(f[2]))
    return out


out = latest()
if not out:
    sys.exit("no buoy readings: leaving the last file in place")

# the latest row often has no wave value, so keep each buoy's last reading for a few hours
repo = os.environ.get("GITHUB_REPOSITORY", "StormfWhite/surf")
try:
    old = json.loads(get(f"https://raw.githubusercontent.com/{repo}/data/buoys.json"))["buoys"]
except Exception as e:
    print("no earlier readings:", e)
    old = {}
for bid, reading in old.items():
    if reading["t"] > ago(6) and reading["t"] > out.get(bid, {}).get("t", ""):
        out[bid] = reading

mine = sorted({s["buoy"] for s in json.loads((ROOT / "spots.json").read_text()) if s.get("buoy")})
where = positions()
with cf.ThreadPoolExecutor(6) as pool:
    for bid, rows, water in pool.map(history, mine):
        if not rows or bid not in where:
            continue
        t, wvht, dpd, mwd = rows[-1]
        out[bid] = {"lat": where[bid][0], "lon": where[bid][1], "t": t, "wvht": wvht, "dpd": dpd, "mwd": mwd,
                    "wtmp": water, "hist": rows}

path = Path(sys.argv[1])
path.parent.mkdir(parents=True, exist_ok=True)
path.write_text(json.dumps({"buoys": out}, separators=(",", ":")))
print(len(out), "buoys,", sum("hist" in b for b in out.values()), "with history")
