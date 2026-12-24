#!/usr/bin/env python3
"""Latest wave readings from every NOAA buoy, as JSON."""
import datetime as dt
import json
import os
import sys
import urllib.request
from pathlib import Path

URL = "https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt"
req = urllib.request.Request(URL, headers={"User-Agent": "surf-web"})
text = urllib.request.urlopen(req, timeout=60).read().decode("ascii", "replace")


def num(v):
    return None if v == "MM" else float(v)


out = {}
for line in text.splitlines():
    f = line.split()
    if line.startswith("#") or len(f) < 19 or f[11] == "MM":
        continue
    out[f[0]] = {"lat": float(f[1]), "lon": float(f[2]), "t": f"{f[3]}-{f[4]}-{f[5]}T{f[6]}:{f[7]}:00Z",
                 "wvht": num(f[11]), "dpd": num(f[12]), "wtmp": num(f[18])}
if not out:
    sys.exit("no buoy readings: leaving the last file in place")
# NOAA's latest row often has no wave value, so keep each buoy's last reading for a few hours
repo = os.environ.get("GITHUB_REPOSITORY", "StormfWhite/surf")
try:
    old_url = f"https://raw.githubusercontent.com/{repo}/data/buoys.json"
    old = json.load(urllib.request.urlopen(old_url, timeout=30))["buoys"]
except Exception as e:
    print("no earlier readings:", e)
    old = {}
cutoff = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=6)).strftime("%Y-%m-%dT%H:%M:00Z")
for bid, reading in old.items():
    if reading["t"] > cutoff and reading["t"] > out.get(bid, {}).get("t", ""):
        out[bid] = reading
path = Path(sys.argv[1])
path.parent.mkdir(parents=True, exist_ok=True)
path.write_text(json.dumps({"buoys": out}, separators=(",", ":")))
print(len(out), "buoys")
