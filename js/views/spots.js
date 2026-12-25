// The list of spots, with this weekend in NYC on top.
import { $, esc, data, allSpots, stars, overview, cached, HOUR, store } from '../state.js';
import * as F from '../format.js';
import { grade, gradeLabel, nowLocal } from '../score.js';
import { fetchForecast } from '../data.js';
import { weekendWindows, SPOTS } from '../alert-rule.js';
import { miniDays } from '../charts.js';
import { alertsOn } from './more.js';

let el, ov = {}, query = '';

function mount() {
  el = $('v-spots');
  el.innerHTML = `<header class="top"><h1>Spots</h1><a class="btn small" href="#map/add">+ Add spot</a></header>
    <div class="pad"><input id="filter" type="search" placeholder="Search spots" autocomplete="off" aria-label="Search spots"></div>
    <a id="weekend" class="card weekend" hidden></a>
    <div id="spotList"></div>`;
  $('filter').oninput = (e) => { query = e.target.value.trim().toLowerCase(); $('weekend').hidden = !!query || !$('weekend').innerHTML; draw(); };
}

function row(s) {
  const d = ov[s.id];
  return `<a class="row" href="#forecast/${esc(s.id)}">
    <span class="stripe ${grade(d?.q) || 'none'}"></span>
    <span class="name"><b>${esc(s.name)}</b><small>${d?.q == null ? '&nbsp;' : gradeLabel(d.q)}</small></span>
    ${d ? miniDays(d.days) : ''}
    <span class="h"><b>${d ? F.range(d.ft) : ''}</b><small>${d?.ft >= 0.8 ? F.hUnit() : ''}</small></span></a>`;
}

function draw() {
  const fav = stars(), list = allSpots().filter((s) => !query || `${s.name} ${s.region}`.toLowerCase().includes(query));
  const groups = new Map();
  const add = (g, s) => { if (!groups.has(g)) groups.set(g, []); groups.get(g).push(s); };
  list.filter((s) => fav.includes(s.id)).forEach((s) => add('Favorites', s));
  // New York first: that is where the alerts are
  const order = ['My spots', 'New York City', 'Long Island', 'Fire Island', 'Hamptons', 'Montauk'];
  const rank = (s) => { const i = order.indexOf(s.region); return i < 0 ? order.length : i; };
  list.filter((s) => !fav.includes(s.id)).sort((a, b) => rank(a) - rank(b)).forEach((s) => add(s.region, s));
  $('spotList').innerHTML = [...groups].map(([g, spots]) => `<h2 class="region">${esc(g)}</h2><div class="card list">${spots.map(row).join('')}</div>`).join('')
    || '<p class="empty">No spot matches. Add it from the map with “+ Add spot”.</p>';
}

async function weekend() {
  const spots = SPOTS.map((id) => data.builtIn.find((s) => s.id === id)).filter(Boolean);
  const forecasts = await Promise.all(spots.map(async (spot) => ({ spot, hours: (await cached(`fc2/${spot.id}`, HOUR, () => fetchForecast(spot))).hours })));
  const now = nowLocal('America/New_York'), windows = weekendWindows(forecasts, now);
  const card = $('weekend');
  const first = windows[0];
  card.href = first ? `#forecast/${data.builtIn.find((s) => s.name === first.spot).id}/${first.date}` : '#forecast/rockaway-90th-st';
  card.innerHTML = `<h2>NYC this weekend</h2>${windows.length
    ? windows.map((w) => `<p><span class="chip ${grade(w.q)}">${gradeLabel(w.q)}</span> <b>${F.dayName(w.date)}</b> ${F.clock(w.from)}–${F.clock(w.to)} · ${F.range(w.ft)} ${F.hUnit()} · ${esc(w.spot)}${w.also.length ? `<br><small class="sub">also ${esc(w.also.join(', '))}</small>` : ''}</p>`).join('')
    : '<p>Nothing surfable near Brooklyn yet.</p>'}
    ${alertsOn() ? '' : '<span class="link" data-alerts>🔔 Get a notification when it is</span>'}`;
  card.hidden = !!query;
}

export async function show() {
  if (!el) mount();
  draw();
  weekend().catch((e) => console.warn(e));
  try { ov = await overview(); draw(); } catch (e) { console.warn(e); }
  store.set('lastList', Date.now());
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-alerts]')) { e.preventDefault(); location.hash = '#more'; }
});
export const overviewNow = () => ov;
