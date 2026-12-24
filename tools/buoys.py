#!/usr/bin/env python3
"""Latest wave readings from every NOAA buoy, as JSON."""
import json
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
path = Path(sys.argv[1])
path.parent.mkdir(parents=True, exist_ok=True)
path.write_text(json.dumps({"buoys": out}, separators=(",", ":")))
print(len(out), "buoys")
