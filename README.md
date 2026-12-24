# Surf

A 90-day surf outlook as a home-screen web app, for New York and California, plus any spot you add.

Open https://stormfwhite.github.io/surf/ in Safari → Share → Add to Home Screen.

| Days | What is shown |
|---|---|
| 0–8 | Forecast (several wave models) |
| 9–15 | Forecast eased toward the usual size, with its spread |
| 16–90 | What that date is usually like (10 years of history). Not a forecast |
| 0–90 | Tides (NOAA), sun and moon |

Heights are estimates, not safety advice.

Data: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, free for non-commercial use), NOAA CO-OPS and NDBC,
National Weather Service, © OpenStreetMap contributors.

## Working on it
- `node --test tests/*.test.mjs`
- `node tools/check_spots.mjs` rebuilds `spots.json` from `tools/spots_src.txt`
- `python3 tools/backtest.py` scores the history ranges against buoys and writes `correction.json`
- Bump `VERSION` in `sw.js` when files change
