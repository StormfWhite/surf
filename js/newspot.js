// Everything a new spot needs, from a single pin. Runs on the phone (and in tools/ under node).
import { getJSON, MODELS, usableModels } from './data.js';
import { angleDiff } from './score.js';

const rad = Math.PI / 180;
export function km(aLat, aLon, bLat, bLon) {
  const x = (bLon - aLon) * rad * Math.cos((aLat + bLat) / 2 * rad), y = (bLat - aLat) * rad;
  return 6371 * Math.hypot(x, y);
}
export function move(lat, lon, bearing, dist) {
  return [lat + (dist / 111.2) * Math.cos(bearing * rad), lon + (dist / (111.2 * Math.cos(lat * rad))) * Math.sin(bearing * rad)];
}

// does a ray from (px,py) along (nx,ny), `len` km long, cross the segment?
function crosses(px, py, nx, ny, len, s) {
  const den = nx * s.dy - ny * s.dx;
  if (Math.abs(den) < 1e-12) return false;
  const along = ((s.ax - px) * s.dy - (s.ay - py) * s.dx) / den, on = ((s.ax - px) * ny - (s.ay - py) * nx) / den;
  return along > 0.03 && along < len && on >= 0 && on <= 1;
}

// OSM draws coastlines with the sea on the right, so each segment's seaward bearing is its heading + 90.
// Shores with another shore just across the water (sounds, channels, harbours) are not surf beaches.
export function facingFromCoast(ways, lat, lon, radius) {
  const mx = 111.2 * Math.cos(lat * rad), segs = [];
  for (const w of ways) {
    for (let i = 1; i < w.length; i++) {
      const ax = (w[i - 1].lon - lon) * mx, ay = (w[i - 1].lat - lat) * 111.2;
      const dx = (w[i].lon - lon) * mx - ax, dy = (w[i].lat - lat) * 111.2 - ay;
      const len = Math.hypot(dx, dy);
      if (!len) continue;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (len * len)));
      segs.push({ ax, ay, dx, dy, len, dist: Math.hypot(ax + t * dx, ay + t * dy), nx: dy / len, ny: -dx / len });
    }
  }
  const open = (s) => !segs.some((o) => o !== s && crosses(s.ax + s.dx / 2, s.ay + s.dy / 2, s.nx, s.ny, 1.5, o));
  // nearest first, so only shores close to the pin get the costly openness test
  segs.sort((a, b) => a.dist - b.dist);
  let near = null, x = 0, y = 0;
  for (const s of segs) {
    if (s.dist > radius || (near != null && s.dist > near + 0.3)) break;
    if (!open(s)) continue;
    near ??= s.dist;
    const weight = s.len / (1 + ((s.dist - near) / 0.15) ** 2);
    x += s.nx * weight; y += s.ny * weight;
  }
  if (near == null) return null;
  return { facing: Math.round((Math.atan2(x, y) / rad + 360) % 360), dist: near };
}

export async function findFacing(lat, lon) {
  const hosts = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  for (const radius of [2500, 6000]) {
    const q = `[out:json][timeout:25];way(around:${radius},${lat},${lon})[natural=coastline];out geom;`;
    let j, err;
    for (let n = 0; !j && n < 2; n++) {
      if (n) await new Promise((r) => setTimeout(r, 8000)); // the public servers rate-limit bursts
      for (const h of hosts) {
        try { j = await getJSON(`${h}?data=${encodeURIComponent(q)}`, { timeout: 30000 }); break; } catch (e) { err = e; }
      }
    }
    if (!j) throw err;
    const got = facingFromCoast(j.elements.map((e) => e.geometry), lat, lon, radius / 1000);
    if (got) return got;
  }
  return null; // no coast within 6 km
}

// nearest offshore point where the wave models have sea
export async function findSea(lat, lon, facing) {
  const pts = [2, 6, 12, 22, 35].map((d) => move(lat, lon, facing, d).map((v) => +v.toFixed(3)));
  const j = await getJSON(`https://marine-api.open-meteo.com/v1/marine?latitude=${pts.map((p) => p[0])}&longitude=${pts.map((p) => p[1])}&hourly=wave_height&models=${MODELS.join(',')}&forecast_days=1&timezone=auto`);
  const list = Array.isArray(j) ? j : [j];
  const counts = list.map((r) => usableModels(r.hourly).length);
  const want = Math.min(3, Math.max(...counts));
  if (!want) return null;
  const i = counts.findIndex((c) => c >= want);
  return { sea: pts[i], tz: list[i].timezone };
}

let tideList;
export async function findTide(lat, lon, facing) {
  tideList ||= (await getJSON('https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions')).stations;
  // how far the station lies on the land side of the beach: that usually means a bay with late tides
  const behind = (s) => {
    if (facing == null) return 0;
    const east = (s.lng - lon) * Math.cos(lat * rad) * 111.2, north = (s.lat - lat) * 111.2;
    return Math.max(0, -(east * Math.sin(facing * rad) + north * Math.cos(facing * rad)));
  };
  const near = tideList.map((s) => ({ id: s.id, name: s.name, d: km(lat, lon, s.lat, s.lng), back: behind(s), ref: s.type === 'R' }))
    // inlet and river stations lag the open coast, so they count as farther away
    .map((s) => ({ ...s, cost: s.d + (/inside|creek|river|bay|harbor|slough|lagoon|channel|marina|yacht|lake|heading|island \(|basin|boat|bridge/i.test(s.name) ? 12 : 0) + s.back - (s.ref ? 2 : 0) }))
    .filter((s) => s.d < 80).sort((a, b) => a.cost - b.cost);
  return near[0] || null;
}

export function nearestBuoy(buoys, lat, lon) {
  let best = null;
  for (const [id, b] of Object.entries(buoys || {})) {
    const d = km(lat, lon, b.lat, b.lon);
    if (d < 120 && (!best || d < best.d)) best = { id, d };
  }
  return best?.id || null;
}

// ten years of daily waves and wind, in the same shape as climate/*.json
export async function fetchClimate(sea, endYear, years = 10) {
  const range = `latitude=${sea[0]}&longitude=${sea[1]}&start_date=${endYear - years + 1}-01-01&end_date=${endYear}-12-31&timezone=auto`;
  const [m, w] = await Promise.all([
    getJSON(`https://marine-api.open-meteo.com/v1/marine?${range}&daily=wave_height_max,wave_period_max,wave_direction_dominant&models=era5_ocean`, { timeout: 60000 }),
    getJSON(`https://archive-api.open-meteo.com/v1/archive?${range}&daily=wind_speed_10m_mean,wind_direction_10m_dominant`, { timeout: 60000 }),
  ]);
  return packClimate(m.daily, w.daily);
}

export function packClimate(m, w) {
  const n = (v, k) => (v == null ? null : Math.round(v * k));
  if (!m.wave_height_max.some((v) => v > 0)) throw new Error('no wave history here');
  return {
    start: m.time[0],
    h: m.wave_height_max.map((v) => n(v, 100)), t: m.wave_period_max.map((v) => n(v, 10)), d: m.wave_direction_dominant.map((v) => n(v, 1)),
    w: w.wind_speed_10m_mean.map((v) => n(v, 1)), wd: w.wind_direction_10m_dominant.map((v) => n(v, 1)),
  };
}

export async function placeName(lat, lon) {
  const j = await getJSON(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&lat=${lat}&lon=${lon}`);
  const a = j.address || {};
  return { name: j.name || a.suburb || a.village || a.town || a.city || 'New spot', country: a.country_code, state: a.state };
}

export const coastDiff = angleDiff;

// The whole setup for one pin. `say` gets a short progress line.
export async function buildSpot(lat, lon, name, buoys, say = () => {}) {
  say('finding which way the beach faces…');
  let coast = null, unsure = false;
  try { coast = await findFacing(lat, lon); } catch { unsure = true; } // servers busy: guess, and let the user turn it
  if (!coast && !unsure) return { error: 'No coast within 6 km of that pin. Tap closer to a beach.' };
  const facing = coast?.facing ?? (lon < -100 ? 250 : 150);
  say('finding wave data…');
  const sea = await findSea(lat, lon, facing);
  if (!sea) return { error: 'No wave data near that pin.' };
  say('finding tides and buoy…');
  const place = await placeName(lat, lon).catch(() => ({}));
  const tide = await findTide(lat, lon, facing).catch(() => null);
  const us = !!tide || place.country === 'us';
  return {
    unsure,
    spot: { id: `c-${Date.now()}`, custom: true, name: name || place.name || 'New spot', region: 'My spots', lat, lon, facing, sea: sea.sea, tz: sea.tz, tide: tide?.id, buoy: nearestBuoy(buoys, lat, lon), us },
  };
}
