// Saved settings, cached downloads, and the spot list: shared by every screen.
import * as S from './score.js';
import { getJSON, fetchForecast, fetchTides, fetchAlerts, mergeMarine, buildDays, MODELS } from './data.js';
import * as N from './newspot.js';

export const HOUR = 36e5;
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('surf.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('surf.' + k, JSON.stringify(v)); } catch { /* full or private */ } },
};
// forecasts, tides and history are too big for localStorage
export const cache = {
  async get(k) { try { const r = await (await caches.open('surf-data')).match('/__data/' + k); return r ? await r.json() : null; } catch { return null; } },
  async set(k, v) { try { await (await caches.open('surf-data')).put('/__data/' + k, new Response(JSON.stringify(v))); } catch { /* private mode */ } },
  async drop(prefix) { try { const c = await caches.open('surf-data'); for (const r of await c.keys()) if (new URL(r.url).pathname.startsWith('/__data/' + prefix)) await c.delete(r); } catch { /* ignore */ } },
};
export async function cached(key, maxAge, make) {
  const old = await cache.get(key);
  if (old && Date.now() - old.at < maxAge) return old.v;
  try { const v = await make(); await cache.set(key, { at: Date.now(), v }); return v; } catch (e) { if (old) return old.v; throw e; }
}

export const data = { builtIn: [], correction: {}, buoys: {} };
export const custom = () => store.get('custom', []);
export const allSpots = () => [...custom(), ...data.builtIn];
export const spotById = (id) => allSpots().find((s) => s.id === id);
export const stars = () => store.get('stars', []);
export function toggleStar(id) {
  const s = stars(), i = s.indexOf(id);
  if (i < 0) s.push(id); else s.splice(i, 1);
  store.set('stars', s);
}
export async function removeSpot(id) {
  store.set('custom', custom().filter((s) => s.id !== id));
  store.set('stars', stars().filter((s) => s !== id));
  await Promise.all(['fc2/', 'tide/', 'clim/', 'warn/'].map((p) => cache.drop(p + id)));
}

const BUOYS = 'https://raw.githubusercontent.com/StormfWhite/surf/data/buoys.json';
export const loadBuoys = () => getJSON(BUOYS, { cache: 'no-cache' }).then((j) => { data.buoys = j.buoys; cache.set('buoys', j); })
  .catch(async () => { data.buoys = (await cache.get('buoys'))?.buoys || data.buoys; });

export const correctionFor = (s) => Object.values(data.correction)
  .map((c) => ({ ...c, d: N.km(s.lat, s.lon, c.lat, c.lon) })).filter((c) => c.d < 70).sort((a, b) => a.d - b.d)[0]?.factor || 1;

// Load one spot: saved copies first, then each source on its own. onData is called as pieces arrive.
export async function loadSpot(spot, onData, alive = () => true) {
  const out = { fc: null, tide: null, clim: null, warnings: [], failed: [], loading: true };
  const keys = [`fc2/${spot.id}`, `tide/${spot.id}`, `clim/${spot.id}`, `warn/${spot.id}`];
  const [fc, tide, clim, warn] = await Promise.all(keys.map((k) => cache.get(k)));
  Object.assign(out, { fc: fc?.v ?? null, tide: tide?.v ?? null, clim: clim?.v ?? null, warnings: warn && Date.now() - warn.at < HOUR ? warn.v : [] });
  if (!alive()) return;
  onData(out);
  const today = S.nowLocal(spot.tz).slice(0, 10);
  const take = async (name, label, job) => {
    try { out[name] = await job(); } catch (e) { console.warn(label, e); out.failed.push(label); }
    if (alive()) onData(out);
  };
  await Promise.all([
    take('fc', 'forecast', () => cached(keys[0], HOUR, () => fetchForecast(spot))),
    spot.tide ? take('tide', 'tides', () => cached(keys[1], 24 * HOUR, () => fetchTides(spot, S.addDays(today, -1), S.addDays(today, 92)))) : null,
    take('clim', 'history', () => cached(keys[2], 180 * 24 * HOUR, () => N.fetchClimate(spot.sea, +today.slice(0, 4) - 1))),
    spot.us !== false ? take('warnings', 'warnings', () => cached(keys[3], HOUR / 4, () => fetchAlerts(spot))) : null,
    loadBuoys().then(() => { if (alive()) onData(out); }),
  ]);
  out.loading = false;
  if (alive()) onData(out);
}

// Now and the next 7 days for every spot, with the same models and maths as the spot page.
let pending;
export function overview() {
  const list = allSpots();
  pending ||= cached(`list2/${list.length}-${list.map((s) => s.id).join('').length}`, HOUR, async () => {
    const at = (get) => `latitude=${list.map((s) => get(s)[0])}&longitude=${list.map((s) => get(s)[1])}&forecast_days=7&timezone=auto`;
    const [m, w] = await Promise.all([
      getJSON(`https://marine-api.open-meteo.com/v1/marine?${at((s) => s.sea)}&hourly=wave_height,wave_period,wave_direction&models=${MODELS.join()}`, { timeout: 60000 }),
      getJSON(`https://api.open-meteo.com/v1/forecast?${at((s) => [s.lat, s.lon])}&hourly=wind_speed_10m,wind_direction_10m`, { timeout: 60000 }),
    ]);
    return Object.fromEntries(list.map((s, i) => {
      const W = [w].flat()[i].hourly, byTime = new Map(W.time.map((t, k) => [t, k]));
      const hours = mergeMarine([m].flat()[i]).map((o) => ({ ...o, wind: W.wind_speed_10m[byTime.get(o.t)], windDir: W.wind_direction_10m[byTime.get(o.t)] }));
      const now = S.nowLocal(s.tz);
      const days = buildDays({ spot: s, forecast: { hours, tz: s.tz }, today: now.slice(0, 10), n: 7 });
      const o = hours.find((h) => h.t.slice(0, 13) === now.slice(0, 13));
      const q = o?.h == null ? null : S.quality(o, s);
      return [s.id, { q, ft: q == null ? null : S.surfFt(o.h, o.period, o.dir, s), days: days.map((d) => ({ date: d.date, ft: d.ft, q: d.q })) }];
    }));
  }).finally(() => { pending = null; });
  return pending;
}
