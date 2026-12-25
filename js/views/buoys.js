// Live readings from the buoys near the spots.
import { $, esc, data, store, allSpots, stars, spotById, loadBuoys, HOUR } from '../state.js';
import * as F from '../format.js';
import { compass } from '../score.js';
import { km } from '../newspot.js';
import { buoyChart } from '../charts.js';

let el, all = false, focus = null;

function mount() {
  el = $('v-buoys');
  el.innerHTML = '<header class="top"><h1>Buoys</h1></header><div id="buoyList"></div>';
  $('buoyList').onclick = (e) => { if (e.target.closest('#more')) { all = true; draw(); } };
}

// favorites and the open spot first, then the rest by distance from it
function ids() {
  const home = spotById(store.get('spot')) || spotById('rockaway-90th-st');
  const spots = allSpots().filter((s) => s.buoy);
  const rank = (s) => (s.id === home?.id ? -2 : stars().includes(s.id) ? -1 : km(home.lat, home.lon, s.lat, s.lon));
  return [...new Set([focus, ...[...spots].sort((a, b) => rank(a) - rank(b)).map((s) => s.buoy)].filter(Boolean))];
}

function draw() {
  const known = ids().filter((id) => data.buoys[id]);
  const shown = all ? known : known.slice(0, 5);
  $('buoyList').innerHTML = shown.map((id) => {
    const b = data.buoys[id], home = spotById(store.get('spot')) || spotById('rockaway-90th-st');
    const near = allSpots().filter((s) => s.buoy === id).sort((x, y) => km(home.lat, home.lon, x.lat, x.lon) - km(home.lat, home.lon, y.lat, y.lon)).map((s) => s.name);
    const old = Date.now() - Date.parse(b.t) > 8 * HOUR;
    return `<section class="card buoy" id="buoy-${esc(id)}"><h2>Buoy ${esc(id)} <small class="${old ? 'stale' : ''}">${F.ago(b.t)}</small></h2>
      <p class="sub">Near ${esc(near.slice(0, 3).join(', '))}</p>
      <dl class="facts"><div><dt>Waves</dt><dd>${b.wvht == null ? '–' : `${F.fromM(b.wvht)} ${F.hUnit()}`}</dd></div>
      <div><dt>Period</dt><dd>${b.dpd == null ? '–' : `${Math.round(b.dpd)} s`}${b.mwd == null ? '' : ` ${compass(b.mwd)}`}</dd></div>
      <div><dt>Water</dt><dd>${F.temp(b.wtmp)}</dd></div></dl>
      ${b.hist?.length > 1 ? `<div class="chart" data-id="${esc(id)}"></div><p class="sub" data-read="${esc(id)}">Drag the chart for earlier readings.</p>` : ''}</section>`;
  }).join('') + (known.length > shown.length ? `<button class="btn plain wide" id="more">Show all ${known.length} buoys</button>` : '')
    || '<p class="empty">Buoy readings have not arrived yet. They come from NOAA every few hours.</p>';
  for (const c of $('buoyList').querySelectorAll('.chart')) {
    buoyChart(c, data.buoys[c.dataset.id].hist, ([t, h, period, dir]) => {
      $('buoyList').querySelector(`[data-read="${c.dataset.id}"]`).textContent = `${new Date(t).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })} (your time): ${F.fromM(h)} ${F.hUnit()}${period != null ? ` · ${Math.round(period)} s` : ''}${dir != null ? ` ${compass(dir)}` : ''}`;
    });
  }
}

export async function show(id) {
  if (!el) mount();
  focus = id || null;
  draw();
  await loadBuoys();
  draw();
}
