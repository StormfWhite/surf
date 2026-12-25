// Builds spots.json from spots_src.txt with the same code the phone uses for a new pin.
// Resumable: a spot already complete in spots.json is skipped (delete it to redo).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { findFacing, findSea, findTide, nearestBuoy, coastDiff } from '../js/newspot.js';
import { getJSON } from '../js/data.js';

const root = new URL('..', import.meta.url);
const src = readFileSync(new URL('tools/spots_src.txt', root), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
const out = new URL('spots.json', root);
const have = new Map((existsSync(out) ? JSON.parse(readFileSync(out)) : []).map((s) => [s.id, s]));
const txt = await (await fetch('https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt')).text();
// buoys that reported waves now, plus the long-running wave buoys that may be between reports
const buoys = {};
for (const l of txt.split('\n').slice(2)) { const f = l.trim().split(/\s+/); if (f[11] && f[11] !== 'MM') buoys[f[0]] = { lat: +f[1], lon: +f[2] }; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const spots = [];
for (const line of src) {
  const [name, region, lat, lon, facing, window] = line.split('|');
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
  const spot = { id, name, region, lat: +lat, lon: +lon, facing: +facing, ...(window ? { window: window.split(',').map(Number) } : {}), tz: +lon > -100 ? 'America/New_York' : 'America/Los_Angeles' };
  const old = have.get(id);
  if (old?.sea && old?.tide && old.facing === spot.facing) { spots.push({ ...old, ...spot }); continue; }
  for (const k of ['cam', 'source', 'notes', 'yt', 'ytName', 'live', 'street', 'ytMore', 'surfline']) if (old?.[k]) spot[k] = old[k]; // added by hand in spots.json
  try {
    const coast = await findFacing(spot.lat, spot.lon).catch((e) => ({ err: e.message }));
    const sea = await findSea(spot.lat, spot.lon, spot.facing);
    const tide = await findTide(spot.lat, spot.lon, spot.facing);
    Object.assign(spot, { sea: sea?.sea, tide: tide?.id, buoy: nearestBuoy(buoys, spot.lat, spot.lon) });
    const diff = coast?.facing != null ? coastDiff(coast.facing, spot.facing) : null;
    console.log(`${name.padEnd(28)} mine ${spot.facing} coast ${coast?.facing ?? coast?.err ?? 'none'} ${diff > 35 ? '<<< ' + Math.round(diff) : ''} | sea ${spot.sea} | tide ${tide?.name} ${tide?.d.toFixed(0)}km | buoy ${spot.buoy}`);
  } catch (e) { console.log(`${name}: FAILED ${e.message}`); }
  spots.push(spot);
  writeFileSync(out, '[\n' + spots.map((s) => JSON.stringify(s)).join(',\n') + '\n]\n');
  await sleep(1500);
}
writeFileSync(out, '[\n' + spots.map((s) => JSON.stringify(s)).join(',\n') + '\n]\n');
console.log(spots.length, 'spots;', spots.filter((s) => !s.sea || !s.tide).map((s) => s.id).join(' ') || 'all have sea + tide');
