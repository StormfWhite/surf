import * as S from './score.js';
import { getJSON, fetchForecast, fetchTides, fetchAlerts, tidesFromLevel, buildDays, bestWindow, mergeMarine, MODELS } from './data.js';
import * as N from './newspot.js';
import { dayChart, longChart, hourText, miniBars, arrow, clock } from './charts.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BUOYS = 'https://raw.githubusercontent.com/StormfWhite/surf/data/buoys.json';
const HOUR = 36e5;

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('surf.' + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem('surf.' + k, JSON.stringify(v)); },
};
// forecasts, tides and history are too big for localStorage
const cache = {
  async get(k) { try { const r = await (await caches.open('surf-data')).match('/__data/' + k); return r ? await r.json() : null; } catch { return null; } },
  async set(k, v) { try { await (await caches.open('surf-data')).put('/__data/' + k, new Response(JSON.stringify(v))); } catch { /* private mode */ } },
  async drop(prefix) { try { const c = await caches.open('surf-data'); for (const r of await c.keys()) if (new URL(r.url).pathname.startsWith('/__data/' + prefix)) await c.delete(r); } catch { /* ignore */ } },
};

let builtIn = [], correction = {}, buoys = {};
const custom = () => store.get('custom', []);
const stars = () => store.get('stars', []);
const allSpots = () => [...custom(), ...builtIn];
let spot, data = {}, days = [], sel = 0, token = 0;

// ---------------------------------------------------------------- loading
async function cached(key, maxAge, make) {
  const old = await cache.get(key);
  if (old && Date.now() - old.at < maxAge) return old.v;
  try { const v = await make(); await cache.set(key, { at: Date.now(), v }); return v; } catch (e) { if (old) return old.v; throw e; }
}

const correctionFor = (s) => Object.values(correction)
  .map((c) => ({ ...c, d: N.km(s.lat, s.lon, c.lat, c.lon) })).filter((c) => c.d < 70).sort((a, b) => a.d - b.d)[0]?.factor || 1;

async function select(id) {
  spot = allSpots().find((s) => s.id === id) || builtIn.find((s) => s.id === 'rockaway-90th-st') || allSpots()[0];
  store.set('spot', spot.id);
  const mine = ++token;
  data = {}; sel = 0;
  $('spotName').textContent = spot.name;
  $('starBtn').classList.toggle('on', stars().includes(spot.id));
  $('alertBtn').hidden = true;
  const keys = [`fc/${spot.id}`, `tide/${spot.id}`, `clim/${spot.id}`, `alert/${spot.id}`];
  const [fc, tide, clim, alerts] = await Promise.all(keys.map((k) => cache.get(k)));
  if (mine !== token) return;
  data = { fc: fc?.v, tide: tide?.v, clim: clim?.v, alerts: alerts && Date.now() - alerts.at < HOUR ? alerts.v : [] };
  render();
  refresh();
}

// each source arrives on its own; one failing leaves only its part blank
async function refresh() {
  const mine = token, s = spot, failed = [];
  const today = S.nowLocal(s.tz).slice(0, 10);
  const take = async (name, label, job) => {
    try { const v = await job(); if (mine !== token) return; data[name] = v; render(); } catch (e) { console.warn(label, e); failed.push(label); }
  };
  status('updating…');
  await Promise.all([
    take('fc', 'forecast', () => cached(`fc/${s.id}`, HOUR, () => fetchForecast(s))),
    s.tide ? take('tide', 'tides', () => cached(`tide/${s.id}`, 24 * HOUR, () => fetchTides(s, S.addDays(today, -1), S.addDays(today, 92)))) : null,
    take('clim', 'history', () => cached(`clim/${s.id}`, 180 * 24 * HOUR, () => N.fetchClimate(s.sea, +today.slice(0, 4) - 1))),
    s.us !== false ? take('alerts', 'warnings', () => cached(`alert/${s.id}`, HOUR / 4, () => fetchAlerts(s))) : null,
    getJSON(BUOYS, { cache: 'no-cache' }).then((j) => { buoys = j.buoys; if (mine === token) render(); }).catch(() => {}),
  ]);
  if (mine !== token) return;
  const age = data.fc ? Math.round((Date.now() - data.fc.at) / 60000) : null;
  status((age == null ? 'no forecast yet' : age < 2 ? 'updated just now' : `updated ${age < 90 ? age + ' min' : Math.round(age / 60) + ' h'} ago`) + (failed.length ? ` · couldn’t reach ${failed.join(', ')}` : ''));
}
const status = (t) => { $('status').textContent = t; };

// ---------------------------------------------------------------- drawing
const tidesNow = () => data.tide || (!spot.tide && data.fc ? tidesFromLevel(data.fc.hours) : null);

function render() {
  const tz = data.fc?.tz || spot.tz, now = S.nowLocal(tz), today = now.slice(0, 10);
  const clim = data.clim && { ...data.clim, factor: correctionFor(spot) };
  days = buildDays({ spot, forecast: data.fc, clim, today });
  renderNow(now);
  renderDay(now);
  longChart($('longChart'), { days, selected: sel, onDay: (i) => { if (i !== sel) { sel = i; render(); } } });
  $('alertBtn').hidden = !data.alerts?.length;
}

const ICON = {
  swell: '<svg viewBox="0 0 24 24"><path d="M2 9c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 16c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  tide: '<svg viewBox="0 0 24 24"><path d="M2 19c2.500 0 2.500-2 5-2s2.500 2 5 2 2.500-2 5-2 2.500 2 5 2M12 13V3M8 7l4-4 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  water: '<svg viewBox="0 0 24 24"><path d="M10 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0zM12 11v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
};
const dirIcon = (d) => `<svg viewBox="-10 -10 20 20">${d == null ? '' : arrow(d, 17)}</svg>`;
const stat = (icon, value, label) => `<div class="stat">${icon}<b>${value}</b><span>${label}</span></div>`;

function renderNow(now) {
  const o = data.fc?.hours.find((h) => h.t.slice(0, 13) === now.slice(0, 13));
  if (!o || o.h == null) {
    const u = days[0].usual;
    $('now').innerHTML = u ? `<div class="big"><b>${S.heightRange(u.mid)}<small>ft</small></b></div><p class="note">usual for today · live forecast not loaded</p>` : '<p class="note">loading…</p>';
    return;
  }
  const ft = S.surfFt(o.h, o.period, o.dir, spot), g = S.grade(S.quality(o, spot));
  const tides = tidesNow(), next = tides && S.nextTide(tides, now), level = tides && S.tideAt(tides, now);
  const nextH = next && S.hourOf(next.t.replace(' ', 'T'));
  const d0 = days[0];
  const tomorrow = data.fc && S.hourOf(now) > d0.light.last - 1;
  const best = tomorrow ? days[1].best : bestWindow(data.fc.hours.filter((h) => h.t.startsWith(now.slice(0, 10)) && h.t >= now.slice(0, 13)), spot, d0.light) || d0.best;
  const b = buoys[spot.buoy];
  const fresh = b && Date.now() - Date.parse(b.t) < 3 * HOUR;
  const wtype = S.windType(o.wind, o.windDir, spot.facing);
  $('now').innerHTML = `
    <div class="big"><b>${S.heightRange(ft)}<small>ft</small></b><span class="tag ${g}">${g}</span>
      ${best ? `<span class="best">${tomorrow ? 'best tomorrow' : 'best today'}<b>${clock(best.from)}–${clock(best.to)}</b></span>` : ''}</div>
    <div class="stats">
      ${stat(ICON.swell, `${Math.round(o.period)}s ${S.compass(o.dir)}`, `${(o.h * S.FT).toFixed(1)} ft out`)}
      ${stat(dirIcon(o.windDir), `${Math.round(o.wind * S.KT)} kt ${S.compass(o.windDir)}`, wtype || 'wind')}
      ${stat(ICON.tide, level == null ? '–' : `${level.toFixed(1)} ft`, next ? `${next.type === 'H' ? 'high' : 'low'} ${clock(nextH)}` : 'tide')}
      ${stat(ICON.water, fresh && b.wtmp != null ? `${Math.round(b.wtmp * 1.8 + 32)}°` : o.water != null ? `${Math.round(o.water * 1.8 + 32)}°` : '–', `water · air ${o.air == null ? '–' : Math.round(o.air * 1.8 + 32) + '°'}`)}
    </div>
    ${fresh && b.wvht != null ? `<p class="note">buoy now: ${(b.wvht * S.FT).toFixed(1)} ft${b.dpd != null ? ` every ${Math.round(b.dpd)}s` : ''}</p>` : ''}`;
}

function renderDay(now) {
  const d = days[sel], tz = data.fc?.tz || spot.tz;
  const title = sel === 0 ? 'Today' : sel === 1 ? 'Tomorrow' : new Date(d.date + 'T12:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  $('dayTitle').textContent = title;
  const note = d.kind === 'loose' ? 'rough: far-off forecast' : d.kind === 'usual' ? 'from past years' : sel && d.ft != null ? `${S.heightRange(d.ft)} ft · best ${clock(d.best.from)}–${clock(d.best.to)}` : 'drag for any hour';
  $('readout').textContent = note;
  const hours = d.kind === 'usual' ? [] : (data.fc?.hours || []).filter((o) => o.t.startsWith(d.date) && o.h != null);
  dayChart($('dayChart'), {
    date: d.date, hours, light: d.light || S.sun(d.date, spot.lat, spot.lon, tz), tides: tidesNow(), spot, day: d,
    now: sel === 0 ? S.hourOf(now) : null,
    onHour: (h, o, tide) => { $('readout').textContent = hourText(h, o, tide, spot); },
  });
}

// ---------------------------------------------------------------- spot list
// same models and same maths as the main screen, so the numbers agree
async function overview() {
  const list = allSpots();
  return cached(`list/${list.map((s) => s.id).join().length}-${list.length}`, HOUR, async () => {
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
      return [s.id, { now: o?.h == null ? null : S.surfFt(o.h, o.period, o.dir, s), days: days.map((d) => ({ ft: d.ft, grade: S.grade(d.q) })) }];
    }));
  });
}

function drawList(ov = {}) {
  const fav = stars(), mine = allSpots();
  const groups = new Map();
  const add = (g, s) => { if (!groups.has(g)) groups.set(g, []); groups.get(g).push(s); };
  mine.filter((s) => fav.includes(s.id)).forEach((s) => add('Favorites', s));
  mine.filter((s) => !fav.includes(s.id)).forEach((s) => add(s.region, s));
  $('list').innerHTML = [...groups].map(([g, spots]) => `<p class="region">${esc(g)}</p>` + spots.map((s) => {
    const d = ov[s.id];
    return `<button class="row${s.id === spot.id ? ' on' : ''}" data-id="${esc(s.id)}"><span class="name">${esc(s.name)}</span>${d ? miniBars(d.days) : '<svg></svg>'}<b>${d ? S.heightRange(d.now) : ''}</b></button>`;
  }).join('')).join('');
}

$('spotBtn').onclick = async () => {
  $('drawer').hidden = false;
  drawList();
  $('list').scrollTop = 0;
  try { drawList(await overview()); } catch (e) { console.warn(e); }
};
$('list').onclick = (e) => {
  const row = e.target.closest('.row');
  if (!row) return;
  $('drawer').hidden = true;
  select(row.dataset.id);
};
$('starBtn').onclick = () => {
  const s = stars(), i = s.indexOf(spot.id);
  if (i < 0) s.push(spot.id); else s.splice(i, 1);
  store.set('stars', s);
  $('starBtn').classList.toggle('on', i < 0);
};
// holding the name of a spot you added opens its settings
let held;
$('spotName').addEventListener('pointerdown', () => { held = setTimeout(() => { held = 'done'; editSpot(); }, 550); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('spotName').addEventListener(ev, () => { if (held !== 'done') clearTimeout(held); });
$('spotBtn').addEventListener('click', (e) => { if (held === 'done') { held = null; e.stopImmediatePropagation(); $('drawer').hidden = true; } }, true);

for (const b of document.querySelectorAll('.close')) b.onclick = () => { b.closest('.sheet').hidden = true; };

const sheet = (title, html) => { $('infoTitle').textContent = title; $('infoBody').innerHTML = html; $('info').hidden = false; };
$('alertBtn').onclick = () => sheet('Warnings', data.alerts.map((a) => `<div class="alert"><h2>${esc(a.event)}</h2><p>${esc(String(a.text ?? '').replace(/([^\n])\n(?![\n*])/g, '$1 '))}</p></div>`).join(''));

function editSpot() {
  if (!spot.custom) return;
  sheet(spot.name, `<p>Beach faces <b id="faceOut"></b></p><input id="face" type="range" min="0" max="359" value="${spot.facing}">
    <p class="alert"></p><button class="btn" id="faceSave">Save</button> <button class="btn plain" id="del">Delete spot</button>`);
  const out = () => { $('faceOut').textContent = `${S.compass(+$('face').value)} (${$('face').value}°)`; };
  $('face').oninput = out; out();
  const id = spot.id;
  $('faceSave').onclick = () => { store.set('custom', custom().map((s) => (s.id === id ? { ...s, facing: +$('face').value } : s))); $('info').hidden = true; select(id); };
  $('del').onclick = async () => {
    if ($('del').dataset.sure !== '1') { $('del').dataset.sure = '1'; $('del').textContent = 'Tap again to delete'; return; }
    store.set('custom', custom().filter((s) => s.id !== id));
    store.set('stars', stars().filter((s) => s !== id));
    await Promise.all(['fc/', 'tide/', 'clim/', 'alert/'].map((p) => cache.drop(p + id)));
    $('info').hidden = true; select(null);
  };
}

// ---------------------------------------------------------------- adding a spot
let map, pin, pinAt;
$('addBtn').onclick = () => {
  $('drawer').hidden = true;
  $('mapSheet').hidden = false;
  if (!map) {
    map = L.map('map', { zoomControl: false }).setView([spot.lat, spot.lon], 10);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap', referrerPolicy: 'strict-origin-when-cross-origin' }).addTo(map);
    map.on('click', (e) => drop(e.latlng.lat, e.latlng.wrap().lng));
  }
  setTimeout(() => map.invalidateSize(), 0);
};
const mapMsg = (t) => { $('mapMsg').textContent = t; };

async function drop(lat, lon, name) {
  pinAt = [+lat.toFixed(4), +lon.toFixed(4)];
  pin?.remove();
  pin = L.marker(pinAt, { icon: L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [16, 16] }) }).addTo(map);
  $('addBar').hidden = false; $('newName').value = name || ''; mapMsg('');
  const at = pinAt;
  if (!name) N.placeName(...at).then((p) => { if (at === pinAt && !$('newName').value) $('newName').value = p.name; }).catch(() => {});
}

$('search').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('q').value.trim();
  if (!q) return;
  $('q').blur(); mapMsg('searching…');
  try {
    const [hit] = await getJSON(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`);
    if (!hit) return mapMsg('Nothing found. Try tapping the map.');
    map.setView([+hit.lat, +hit.lon], 14);
    drop(+hit.lat, +hit.lon, hit.name);
    mapMsg('Tap the exact beach to move the pin.');
  } catch { mapMsg('Search is unavailable. Tap the map instead.'); }
};

$('save').onclick = async () => {
  const [lat, lon] = pinAt;
  $('save').disabled = true;
  try {
    const { spot: s, unsure, error } = await N.buildSpot(lat, lon, $('newName').value.trim(), buoys, mapMsg);
    if (error) return mapMsg(error);
    store.set('custom', [s, ...custom()]);
    $('mapSheet').hidden = true; $('addBar').hidden = true; mapMsg(''); pin.remove();
    await select(s.id);
    if (unsure) editSpot();
  } catch (e) {
    console.warn(e); mapMsg('Couldn’t reach a data source. Tap Add to try again.');
  } finally { $('save').disabled = false; }
};

// ---------------------------------------------------------------- start
const again = () => { if (spot && !document.hidden) refresh(); };
document.addEventListener('visibilitychange', again);
addEventListener('online', again);
setInterval(again, HOUR / 4);
let width = innerWidth;
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; render(); } });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
[builtIn, correction] = await Promise.all([getJSON('spots.json'), getJSON('correction.json').catch(() => ({}))]);
select(store.get('spot'));
