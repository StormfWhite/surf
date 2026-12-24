// Live check of the automatic setup on pins that are not in the built-in list.
import { readFileSync } from 'node:fs';
import { buildSpot, fetchClimate } from '../js/newspot.js';
import { fetchForecast, fetchTides, buildDays } from '../js/data.js';
import { nowLocal, addDays } from '../js/score.js';

const PINS = [
  ['NJ Manasquan', 40.103, -74.032], ['NC Wrightsville', 34.210, -77.795], ['RI Narragansett', 41.431, -71.456],
  ['OR Seaside', 45.993, -123.932], ['HI Pipeline', 21.665, -158.053], ['SF bay shore (Alameda)', 37.758, -122.273],
  ['Catalina Is. Avalon', 33.343, -118.325], ['inland (Sacramento)', 38.58, -121.49], ['France Hossegor', 43.665, -1.443], ['Mexico Sayulita', 20.869, -105.441],
];
const buoys = JSON.parse(readFileSync(process.argv[2])).buoys;
for (const [label, lat, lon] of PINS.slice(+(process.argv[3] || 0), +(process.argv[4] || 10))) {
  try {
    const r = await buildSpot(lat, lon, label, buoys);
    if (r.error) { console.log(label.padEnd(24), 'refused:', r.error); continue; }
    const s = r.spot, today = nowLocal(s.tz).slice(0, 10);
    const [fc, clim, tides] = await Promise.all([fetchForecast(s), fetchClimate(s.sea, 2025), fetchTides(s, today, addDays(today, 92))]);
    const days = buildDays({ spot: s, forecast: fc, clim, today });
    const n = (k) => days.filter((d) => d.kind === k).length;
    console.log(label.padEnd(24), `faces ${s.facing}${r.unsure ? ' (guessed)' : ''} tide ${s.tide ?? 'model'} ${tides?.length ?? '-'} buoy ${s.buoy} | ${n('forecast')}+${n('loose')}+${n('usual')} days, none ${n('none')} | today ${days[0].ft?.toFixed(1)} ft`);
  } catch (e) { console.log(label.padEnd(24), 'FAILED', e.message); }
  await new Promise((r) => setTimeout(r, 4000));
}
