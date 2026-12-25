// One spot: now, the next 16 days hour by hour, the 90-day outlook, and the spot itself.
import { $, esc, data, store, spotById, allSpots, stars, toggleStar, removeSpot, custom, loadSpot, overview, correctionFor, HOUR } from '../state.js';
import * as F from '../format.js';
import * as S from '../score.js';
import { tidesFromLevel, buildDays, bestWindow } from '../data.js';
import { km } from '../newspot.js';
import { outlook } from '../outlook.js';
import * as C from '../charts.js';
import { sheet, closeSheet } from '../sheet.js';
import { logSheet } from './more.js';

let el, spot, got = null, days = [], sel = 0, hour = 12, token = 0, wantDate = null, loadedAt = 0, userPicked = false;

function mount() {
  el = $('v-forecast');
  el.innerHTML = `<header class="top">
      <a class="icon" href="#spots" aria-label="All spots"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></a>
      <div class="title"><h1 id="fName"></h1><small id="fRegion"></small></div>
      <button id="fEdit" class="icon" aria-label="Edit spot" hidden><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/></svg></button>
      <button id="fStar" class="icon" aria-label="Favorite"><svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.800 6.300.7-4.700 4.300 1.300 6.200L12 16.800 6.400 20l1.300-6.200L3 9.500l6.300-.7z"/></svg></button>
    </header>
    <div id="fWarn"></div>
    <div id="fNow" class="card hero"></div>
    <section id="fCam" class="card cam" hidden></section>
    <div id="fSummary" class="card" hidden></div>
    <div class="sticky"><div id="fDays" class="days" role="tablist"></div><div id="fRead" class="read" aria-live="polite"></div></div>
    <div id="fHourly">
      <section class="card"><h2>Surf <small id="hSurf"></small></h2><div id="cSurf" class="chart"></div><p class="legend"></p></section>
      <section class="card"><h2>Swell</h2><div id="cSwell" class="chart"></div><p class="legend" id="swellKey"></p></section>
      <section class="card"><h2>Wind <small id="hWind"></small></h2><div id="cWind" class="chart"></div><p class="legend"><i class="w-off"></i>offshore <i class="w-cross"></i>cross <i class="w-on"></i>onshore <i class="gustkey"></i>gust</p></section>
    </div>
    <div id="fUsual" class="card usual" hidden></div>
    <section class="card"><h2>Tide</h2><div id="cTide" class="chart"></div></section>
    <section class="card"><h2>Weather and light</h2><div id="fWeather"></div></section>
    <section class="card" id="fTableCard"><h2>Every 3 hours</h2><div id="fTable"></div></section>
    <section class="card"><h2>90 days</h2><div id="cLong" class="chart"></div>
      <p class="legend">Bars: forecast. Band: usual size on that date. Strip: greener = better odds. Tap or drag to open a day.</p></section>
    <section class="card" id="fGuide"></section>
    <section id="fNear"></section>
    <p class="foot" id="fStatus"></p>`;
  $('fStar').onclick = () => { toggleStar(spot.id); $('fStar').classList.toggle('on', stars().includes(spot.id)); };
  $('fEdit').onclick = editSpot;
  $('fDays').onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) pickDay(+b.dataset.i); };
  $('fWarn').onclick = () => sheet('Warnings', got.warnings.map((a) => `<div class="alert"><h3>${esc(a.event)}</h3><p>${esc(String(a.text ?? '').replace(/([^\n])\n(?![\n*])/g, '$1 '))}</p></div>`).join(''));
  $('fTable').onclick = (e) => { const tr = e.target.closest('[data-h]'); if (tr) setHour(+tr.dataset.h); };
}

export function show(id, date) {
  if (!el) mount();
  const next = spotById(id) || spotById(store.get('spot')) || spotById('rockaway-90th-st') || allSpots()[0];
  wantDate = date || null;
  const same = spot && spot.id === next.id && JSON.stringify(spot) === JSON.stringify(next);
  if (!same) {
    spot = next; got = null; days = []; sel = 0; userPicked = false;
    store.set('spot', spot.id);
    el.parentElement.scrollTop = 0; window.scrollTo(0, 0);
    load();
  } else if (Date.now() - loadedAt > HOUR / 4) load();
  else render();
}

export function load() {
  if (!spot) return;
  const mine = ++token;
  loadedAt = Date.now();
  if (!got) renderShell();
  loadSpot(spot, (out) => {
    // a refresh must not blank what is already on screen
    got = { ...out, fc: out.fc || got?.fc, tide: out.tide || got?.tide, clim: out.clim || got?.clim };
    render();
  }, () => mine === token);
}

function renderShell() {
  $('fName').textContent = spot.name;
  $('fRegion').textContent = spot.region;
  $('fStar').classList.toggle('on', stars().includes(spot.id));
  $('fEdit').hidden = !spot.custom;
  $('fNow').innerHTML = '<p class="empty">Loading the forecast…</p>';
  for (const id of ['fDays', 'fRead', 'fWarn', 'fTable', 'fWeather', 'fNear', 'cSurf', 'cSwell', 'cWind', 'cTide', 'cLong']) $(id).innerHTML = '';
  $('fSummary').hidden = true; $('fUsual').hidden = true;
  renderCam();
}

// drawn once per spot, so a refresh never restarts a playing stream
function renderCam() {
  const links = [spot.surfline && [spot.surfline, 'Surfline cam'], spot.cam && [spot.cam, 'Another cam site']].filter(Boolean);
  $('fCam').hidden = !spot.yt && !links.length;
  $('fCam').innerHTML = `${spot.yt ? `<iframe src="https://www.youtube-nocookie.com/embed/${esc(spot.yt)}?playsinline=1&rel=0" title="Live cam" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
    <p class="sub">${esc(spot.ytName)}. If it says unavailable, the owner has stopped the stream.</p>` : ''}
    ${links.length ? `<div class="actions">${links.map(([u, n]) => `<a class="btn plain" href="${esc(u)}" target="_blank" rel="noopener">📷 ${n} ↗</a>`).join('')}</div>` : ''}`;
}

const tz = () => got?.fc?.tz || spot.tz;
const tides = () => got?.tide || (!spot.tide && got?.fc ? tidesFromLevel(got.fc.hours) : null);
const hoursOf = (date) => (got?.fc?.hours || []).filter((o) => o.t.startsWith(date) && o.h != null);
const dayLabel = (i, date) => (i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : F.dayName(date, { weekday: 'long', month: 'short', day: 'numeric' }));

export function render() {
  if (!el || !spot || !got || el.hidden) return;
  renderShellNames();
  const now = S.nowLocal(tz()), today = now.slice(0, 10);
  const clim = got.clim && { ...got.clim, factor: correctionFor(spot) };
  days = buildDays({ spot, forecast: got.fc, clim, today });
  if (wantDate) {
    const i = days.findIndex((d) => d.date === wantDate);
    if (i >= 0 && got.fc) { sel = i; userPicked = false; wantDate = null; hour = defaultHour(now); userPicked = true; }
  }
  if (!userPicked) hour = defaultHour(now);
  renderHero(now);
  renderSummary();
  renderDays();
  renderDay(now);
  C.longChart($('cLong'), { days, selected: sel, onDay: (i) => { if (i !== sel) pickDay(i); } });
  renderGuide();
  renderNear();
  renderWarn();
  const age = got.fc ? Math.round((Date.now() - got.fc.at) / 60000) : null;
  $('fStatus').textContent = (age == null ? (got.loading ? 'Loading…' : 'No forecast yet') : age < 2 ? 'Updated just now' : `Updated ${age < 90 ? `${age} min` : `${Math.round(age / 60)} h`} ago`)
    + (got.failed.length ? ` · couldn’t reach ${got.failed.join(', ')}` : '');
}
function renderShellNames() { $('fName').textContent = spot.name; $('fRegion').textContent = spot.region; }

// today: the current hour; other days: the middle of the best window
function defaultHour(now) {
  if (sel === 0) return Math.floor(S.hourOf(now));
  const d = days[sel];
  return d?.best ? Math.floor(d.best.from) + 1 : 9;
}

function pickDay(i) {
  sel = i; userPicked = false;
  const now = S.nowLocal(tz());
  hour = defaultHour(now);
  userPicked = true;
  renderDays();
  renderDay(now);
  C.longChart($('cLong'), { days, selected: sel, onDay: (k) => { if (k !== sel) pickDay(k); } });
}

function renderWarn() {
  const w = got.warnings || [];
  $('fWarn').innerHTML = w.length ? `<button class="warn">⚠ ${esc(w[0].event)}${w.length > 1 ? ` +${w.length - 1} more` : ''} <span>Read</span></button>` : '';
}

// the best window still to come: today's remaining hours, or tomorrow's once the light has gone
function bestAhead(now) {
  const d0 = days[0], late = S.hourOf(now) > d0.light.last - 1;
  const best = late ? days[1].best : bestWindow(hoursOf(d0.date).filter((h) => h.t >= now.slice(0, 13)), spot, d0.light) || d0.best;
  return { late, best };
}

function renderHero(now) {
  const o = got.fc?.hours.find((h) => h.t.slice(0, 13) === now.slice(0, 13));
  if (!o || o.h == null) {
    const u = days[0]?.usual;
    $('fNow').innerHTML = u ? `<div class="big"><b>${F.range(u.mid)}<small>${F.hUnit()}</small></b></div><p class="sub">Usual for today. The live forecast has not loaded.</p>` : `<p class="empty">${got.loading ? 'Loading the forecast…' : 'No forecast. Check your connection and reopen.'}</p>`;
    return;
  }
  const q = S.quality(o, spot), ft = S.surfFt(o.h, o.period, o.dir, spot);
  const t = tides(), next = t && S.nextTide(t, now), lvl = t && S.tideAt(t, now);
  const { late, best } = bestAhead(now);
  const b = data.buoys[spot.buoy], fresh = b && Date.now() - Date.parse(b.t) < 8 * HOUR;
  const wtype = S.windType(o.wind, o.windDir, spot.facing);
  const water = fresh && b.wtmp != null ? b.wtmp : o.water;
  // ripples too small to surf are left to the chart
  const swells = C.SWELLS.map(([k]) => o.swells?.[k] && { ...o.swells[k], k }).filter((w) => w && w.h >= 0.25);
  const hasCam = spot.yt || spot.surfline || spot.cam;
  $('fNow').innerHTML = `
    <div class="rating ${S.grade(q)}">${S.gradeLabel(q)}</div>
    <div class="scale">${S.LEVELS.map(([, c], i) => `<i class="${c}${i === S.level(q) ? ' on' : ''}"></i>`).join('')}</div>
    <div class="big"><b>${F.range(ft)}<small>${ft < 0.8 ? '' : F.hUnit()}</small></b><span>${S.bodyHeight(ft)}</span></div>
    ${best ? `<p class="best">${late ? 'Best tomorrow' : 'Best today'} <b>${F.clock(best.from)}–${F.clock(best.to)}</b> · ${S.gradeLabel(best.q).toLowerCase()}</p>` : ''}
    <dl class="facts">
      <div><dt>Wind</dt><dd><svg viewBox="-10 -10 20 20" class="${C.WIND_CLASS[wtype]}-arrow">${o.windDir == null ? '' : C.arrow(o.windDir, 17)}</svg>${F.wind(o.wind, o.windDir)}</dd><dd class="sub">${wtype || ''}${o.gust != null ? ` · gusts ${F.windVal(o.gust)}` : ''}</dd></div>
      <div><dt>Tide</dt><dd>${lvl == null ? '–' : F.tide(lvl)}</dd><dd class="sub">${next ? `${next.type === 'H' ? 'high' : 'low'} at ${F.clockMin(S.hourOf(next.t.replace(' ', 'T')))}` : ''}</dd></div>
      <div><dt>Swell</dt>${swells.length ? swells.map((w) => `<dd class="sw">${F.fromM(w.h)}${F.hUnit()} ${Math.round(w.period)}s ${S.compass(w.dir)}${w.k === 's3' ? ' <small>wind</small>' : ''}</dd>`).join('') : `<dd class="sw">${F.fromM(o.h)}${F.hUnit()} ${Math.round(o.period)}s ${S.compass(o.dir)}</dd>`}</div>
      <div><dt>Water ${F.temp(water)}</dt><dd>${water == null ? '' : S.wetsuit(water * 1.8 + 32)}</dd><dd class="sub">air ${F.temp(o.air)}</dd></div>
    </dl>
    ${fresh && b.wvht != null ? `<a class="buoyline" href="#buoys/${esc(spot.buoy)}">Buoy ${esc(spot.buoy)}: ${F.fromM(b.wvht)} ${F.hUnit()}${b.dpd != null ? ` every ${Math.round(b.dpd)}s` : ''} · ${F.ago(b.t)}</a>` : ''}
    <div class="actions">${hasCam ? '<button class="btn plain" id="toCam">📷 Cam</button>' : `<a class="btn plain" href="https://www.google.com/search?q=${encodeURIComponent(spot.name + ' live surf cam')}" target="_blank" rel="noopener">📷 Find a cam</a>`}<button class="btn plain" id="logIt">✎ Log a session</button></div>`;
  $('logIt').onclick = () => logSheet(spot, o);
  if (hasCam) $('toCam').onclick = () => $('fCam').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function renderSummary() {
  const { late, best } = got.fc ? bestAhead(S.nowLocal(tz())) : {};
  const day = days[late ? 1 : 0];
  const lines = got.fc ? outlook({ hours: hoursOf(day.date), spot, light: day.light, tides: tides(), best: best || undefined }) : [];
  $('fSummary').hidden = !lines.length;
  $('fSummary').innerHTML = `<h2>${late ? 'Tomorrow' : 'Today'} <small>automatic summary</small></h2><p>${lines.map(esc).join(' ')}</p>`;
}

function renderDays() {
  const bar = $('fDays'), left = bar.scrollLeft;
  bar.innerHTML = days.slice(0, 16).filter((d) => d.ft != null || d.k === 0).map((d, i) => `
    <button role="tab" aria-selected="${i === sel}" data-i="${i}" class="${i === sel ? 'on' : ''}">
      <b>${i === 0 ? 'Today' : F.dayName(d.date)}</b><small>${+d.date.slice(8)}</small>
      <i class="${S.grade(d.q) || 'none'}"></i><span>${d.ft == null ? '–' : F.range(d.ft)}</span></button>`).join('')
    + `<button data-i="${sel > 15 ? sel : 16}" class="${sel > 15 ? 'on' : ''}"><b>${sel > 15 ? F.dayName(days[sel].date, { month: 'short' }) : 'Later'}</b><small>${sel > 15 ? +days[sel].date.slice(8) : '›'}</small><i class="none"></i><span>${sel > 15 && days[sel].usual ? F.range(days[sel].usual.mid) : '90d'}</span></button>`;
  bar.scrollLeft = left;
  const on = bar.querySelector('.on');
  if (on && (on.offsetLeft < bar.scrollLeft || on.offsetLeft + on.offsetWidth > bar.scrollLeft + bar.clientWidth)) bar.scrollLeft = on.offsetLeft - 60;
}

function readout() {
  const d = days[sel], o = got.fc?.hours.find((x) => x.t === `${d.date}T${String(hour).padStart(2, '0')}:00`);
  const t = tides(), lvl = t && S.tideAt(t, `${d.date}T${String(hour).padStart(2, '0')}:00`);
  if (d.kind === 'usual' || !o || o.h == null) {
    $('fRead').innerHTML = `<b>${dayLabel(sel, d.date)}</b><span>${d.kind === 'usual' ? 'what past years did · not a forecast' : 'no forecast for this day'}</span>`;
    return;
  }
  const q = S.quality(o, spot), ft = S.surfFt(o.h, o.period, o.dir, spot), sw = o.swells?.s1 || o;
  $('fRead').innerHTML = `<b>${F.dayName(d.date)} ${F.clock(hour)}</b><span class="chip ${S.grade(q)}">${S.gradeLabel(q)}</span>
    <span>${F.range(ft)} ${F.hUnit()} · ${Math.round(sw.period)}s ${S.compass(sw.dir)} · ${F.wind(o.wind, o.windDir)}${lvl == null ? '' : ` · tide ${F.fromFt(lvl)}`}</span>`;
}

function setHour(h) {
  if (h === hour) return;
  hour = h; userPicked = true;
  for (const id of ['cSurf', 'cSwell', 'cWind', 'cTide']) C.moveCursor($(id), hour);
  readout();
  for (const tr of $('fTable').querySelectorAll('tr[data-h]')) tr.classList.toggle('on', +tr.dataset.h === hour - (hour % 3));
}

const ICONS = [[0, '☀️'], [2, '🌤️'], [3, '☁️'], [48, '🌫️'], [57, '🌦️'], [67, '🌧️'], [77, '🌨️'], [82, '🌧️'], [86, '🌨️'], [99, '⛈️']];
const icon = (code) => (code == null ? '' : ICONS.find(([max]) => code <= max)?.[1] || '');

function renderDay(now) {
  const d = days[sel], hours = d.kind === 'usual' ? [] : hoursOf(d.date);
  const light = d.light || S.sun(d.date, spot.lat, spot.lon, tz());
  const usualOnly = !hours.length;
  $('fHourly').hidden = usualOnly;
  $('fTableCard').hidden = usualOnly;
  $('fUsual').hidden = !usualOnly;
  const ctx = { date: d.date, hours, spot, light, tides: tides(), hour, now: sel === 0 ? S.hourOf(now) : null, onHour: setHour };
  if (usualOnly) {
    const u = d.usual;
    $('fUsual').innerHTML = u ? `<h2>${dayLabel(sel, d.date)}</h2><div class="big"><b>${F.range(u.mid)}<small>${F.hUnit()}</small></b><span>usual on this date</span></div>
      <p>Past years ranged ${F.fromFt(u.lo)}–${F.fromFt(u.hi)} ${F.hUnit()}. Chance of fair surf or better: <b>${Math.round(u.surfable * 100)}%</b>.</p>
      <p class="sub">Too far ahead for a real forecast.${ctx.tides?.length ? ' The tide below is exact.' : ''}</p>` : `<p class="empty">${got.loading ? 'Loading past years…' : got.failed.includes('history') ? 'Couldn’t load past years. Reopen to try again.' : 'No history for this spot.'}</p>`;
  } else {
    $('hSurf').textContent = d.kind === 'loose' ? 'rough: far-off forecast' : 'colour = rating';
    $('hWind').textContent = F.windUnit();
    C.surfChart($('cSurf'), ctx);
    C.swellChart($('cSwell'), ctx);
    const present = C.SWELLS.filter(([k]) => hours.some((o) => o.swells?.[k]));
    $('swellKey').innerHTML = present.map(([k, name]) => `<i class="${k}"></i>${name} `).join('') + (present.length ? '· arrows: main swell direction' : 'No separate swell data for this day.');
    C.windChart($('cWind'), ctx);
  }
  C.tideChart($('cTide'), ctx);
  $('cTide').parentElement.hidden = !ctx.tides?.length;

  const slots = hours.filter((o) => S.hourOf(o.t) % 3 === 0 && S.hourOf(o.t) >= 6 && S.hourOf(o.t) <= 18);
  $('fWeather').innerHTML = `${slots.length ? `<div class="wx">${slots.map((o) => `<div><small>${F.clock(S.hourOf(o.t))}</small><span>${icon(o.code)}</span><b>${F.temp(o.air)}</b></div>`).join('')}</div>` : ''}
    <dl class="light"><div><dt>First light</dt><dd>${F.clockMin(light.first)}</dd></div><div><dt>Sunrise</dt><dd>${F.clockMin(light.rise)}</dd></div><div><dt>Sunset</dt><dd>${F.clockMin(light.set)}</dd></div><div><dt>Last light</dt><dd>${F.clockMin(light.last)}</dd></div></dl>`;

  const rows = hours.filter((o) => S.hourOf(o.t) % 3 === 0);
  $('fTable').innerHTML = rows.length ? `<table><thead><tr><th>Time</th><th>Surf (${F.hUnit()})</th><th>Main swell</th><th>Wind (${F.windUnit()})</th><th>Tide</th></tr></thead><tbody>${rows.map((o) => {
    const h = S.hourOf(o.t), q = S.quality(o, spot), sw = o.swells?.s1 || o, t = ctx.tides && S.tideAt(ctx.tides, o.t);
    return `<tr data-h="${h}" class="${h === hour - (hour % 3) ? 'on' : ''}"><td>${F.clock(h)}</td><td><span class="chip ${S.grade(q)}" title="${S.gradeLabel(q)}">${F.range(S.surfFt(o.h, o.period, o.dir, spot))}</span></td><td>${F.fromM(sw.h)} · ${Math.round(sw.period)}s ${S.compass(sw.dir)}</td><td class="${C.WIND_CLASS[S.windType(o.wind, o.windDir, spot.facing)]}-arrow">${o.wind == null ? '–' : `${F.windVal(o.wind)} ${S.compass(o.windDir)}`}</td><td>${t == null ? '–' : F.fromFt(t)}</td></tr>`;
  }).join('')}</tbody></table>` : '';
  readout();
}

function renderGuide() {
  const c = S.compass, window = spot.window || [(spot.facing + 315) % 360, (spot.facing + 45) % 360];
  $('fGuide').innerHTML = `<h2>Spot guide</h2>
    <dl class="guide"><div><dt>Beach faces</dt><dd>${c(spot.facing)}</dd></div><div><dt>Offshore wind</dt><dd>${c((spot.facing + 180) % 360)}</dd></div>
    <div><dt>Best swell from</dt><dd>${c(window[0])} to ${c(window[1])}</dd></div></dl>
    ${spot.notes ? `<ul>${spot.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    ${spot.source ? `<p class="sub"><a href="${esc(spot.source)}" target="_blank" rel="noopener">Official local rules</a> (check for closures)</p>` : ''}
    <p class="sub">Wind and swell lines are worked out from the shape of the coast.</p>
    <p><a href="https://maps.apple.com/?daddr=${spot.lat},${spot.lon}" target="_blank" rel="noopener">Directions →</a></p>`;
}

async function renderNear() {
  const near = allSpots().filter((s) => s.id !== spot.id).map((s) => ({ s, d: km(spot.lat, spot.lon, s.lat, s.lon) })).filter((x) => x.d < 150).sort((a, b) => a.d - b.d).slice(0, 4);
  const mine = spot.id;
  let ov = {};
  try { ov = await overview(); } catch { /* names alone are still useful */ }
  if (spot.id !== mine) return;
  $('fNear').innerHTML = near.length ? `<h2 class="region">Nearby</h2><div class="card list">${near.map(({ s, d }) => `<a class="row" href="#forecast/${esc(s.id)}"><span class="stripe ${S.grade(ov[s.id]?.q) || 'none'}"></span><span class="name"><b>${esc(s.name)}</b><small>${Math.round(d * 0.621)} mi${ov[s.id]?.q != null ? ` · ${S.gradeLabel(ov[s.id].q)}` : ''}</small></span>${ov[s.id] ? C.miniDays(ov[s.id].days) : ''}<span class="h"><b>${ov[s.id] ? F.range(ov[s.id].ft) : ''}</b></span></a>`).join('')}</div>` : '';
}

function editSpot() {
  const id = spot.id;
  sheet(`Edit ${spot.name}`, `<label>Name<input id="eName" value="${esc(spot.name)}"></label>
    <label>Beach faces <b id="faceOut"></b><input id="face" type="range" min="0" max="359" value="${spot.facing}"></label>
    <p class="sub">The direction you look when standing on the beach facing the water.</p>
    <p><button class="btn" id="eSave">Save</button> <button class="btn plain danger" id="eDel">Delete spot</button></p>`);
  const out = () => { $('faceOut').textContent = `${S.compass(+$('face').value)} (${$('face').value}°)`; };
  $('face').oninput = out; out();
  $('eSave').onclick = () => {
    store.set('custom', custom().map((s) => (s.id === id ? { ...s, facing: +$('face').value, name: $('eName').value.trim() || s.name } : s)));
    closeSheet(); spot = null; show(id);
  };
  $('eDel').onclick = async () => {
    if ($('eDel').dataset.sure !== '1') { $('eDel').dataset.sure = '1'; $('eDel').textContent = 'Tap again to delete'; return; }
    await removeSpot(id);
    closeSheet(); spot = null; location.hash = '#spots';
  };
}
