// All spots on a map, Windy's swell, wind and wave layers, and adding a new spot.
import { $, esc, data, store, allSpots, custom, spotById, overview } from '../state.js';
import * as F from '../format.js';
import { grade, gradeLabel } from '../score.js';
import * as N from '../newspot.js';
import { getJSON } from '../data.js';

const WINDY = { swell: ['swell1', 'ecmwfWaves'], wind: ['wind', 'ecmwf'], waves: ['waves', 'ecmwfWaves'] };
let el, map, marks, pin, pinAt, adding = false, layer = 'spots';

function mount() {
  el = $('v-map');
  el.innerHTML = `<div class="segs" id="layers">${[['spots', 'Spots'], ['swell', 'Swell'], ['wind', 'Wind'], ['waves', 'Waves']].map(([k, n]) => `<button data-l="${k}">${n}</button>`).join('')}</div>
    <form id="search" hidden><input id="q" type="search" placeholder="Search a beach, or tap the map" autocomplete="off" enterkeyhint="search"><button type="button" class="btn plain" id="cancel">Cancel</button></form>
    <div id="mapBox"><div id="map"></div><iframe id="windy" title="Windy forecast map" hidden></iframe><button id="addFab" class="btn">+ Add spot</button></div>
    <div id="addBar" hidden><input id="newName" aria-label="Spot name" placeholder="Name this spot"><button id="save" class="btn">Add</button></div>
    <p id="mapMsg"></p>`;
  map = L.map('map', { zoomControl: false }).setView([40.65, -73.3], 8);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap', referrerPolicy: 'strict-origin-when-cross-origin' }).addTo(map);
  marks = L.layerGroup().addTo(map);
  map.on('click', (e) => { if (adding) drop(e.latlng.lat, e.latlng.wrap().lng); });
  $('layers').onclick = (e) => { const b = e.target.closest('[data-l]'); if (b) setLayer(b.dataset.l); };
  $('addFab').onclick = () => { location.hash = '#map/add'; };
  $('cancel').onclick = () => { location.hash = '#map'; };
  $('search').onsubmit = search;
  $('save').onclick = save;
  const s = spotById(store.get('spot'));
  if (s) map.setView([s.lat, s.lon], 9);
}
const msg = (t) => { $('mapMsg').textContent = t; };

function setLayer(next) {
  layer = next;
  for (const b of $('layers').children) b.classList.toggle('on', b.dataset.l === layer);
  const windy = layer !== 'spots';
  $('windy').hidden = !windy; $('addFab').hidden = windy || adding;
  if (windy) {
    const c = map.getCenter(), [overlay, product] = WINDY[layer];
    const src = `https://embed.windy.com/embed2.html?lat=${c.lat.toFixed(2)}&lon=${c.lng.toFixed(2)}&zoom=${Math.max(5, Math.min(10, map.getZoom() - 1))}&level=surface&overlay=${overlay}&product=${product}&message=true&calendar=now`;
    if ($('windy').src !== src) $('windy').src = src;
  }
}

async function drawSpots() {
  let ov = {};
  const draw = () => {
    marks.clearLayers();
    for (const s of allSpots()) {
      const o = ov[s.id];
      L.marker([s.lat, s.lon], { title: s.name, icon: L.divIcon({ className: '', html: `<div class="dot ${grade(o?.q) || 'none'}"></div>`, iconSize: [22, 22] }) })
        .bindPopup(`<b>${esc(s.name)}</b><br>${o?.q != null ? `${F.range(o.ft)} ${F.hUnit()} · ${gradeLabel(o.q)}<br>` : ''}<a href="#forecast/${esc(s.id)}">Open forecast →</a>`, { closeButton: false })
        .on('click', (e) => { if (adding) { e.target.closePopup(); drop(s.lat, s.lon); } })
        .addTo(marks);
    }
  };
  draw();
  try { ov = await overview(); draw(); } catch (e) { console.warn(e); }
}

function setAdding(on) {
  adding = on;
  $('search').hidden = !on; $('layers').hidden = on; $('addFab').hidden = on;
  if (on) { setLayer('spots'); $('addFab').hidden = true; msg('Search, or tap the beach on the map.'); }
  else { msg(''); $('addBar').hidden = true; pin?.remove(); pin = pinAt = null; }
}

export function show(arg) {
  if (!el) mount();
  setAdding(arg === 'add');
  if (!adding) setLayer(layer);
  drawSpots();
  setTimeout(() => map.invalidateSize(), 0);
}

function drop(lat, lon, name) {
  pinAt = [+lat.toFixed(4), +lon.toFixed(4)];
  pin?.remove();
  pin = L.marker(pinAt, { icon: L.divIcon({ className: '', html: '<div class="pin"></div>', iconSize: [18, 18] }) }).addTo(map);
  $('addBar').hidden = false; $('newName').value = name || ''; msg('');
  const at = pinAt;
  if (!name) N.placeName(...at).then((p) => { if (at === pinAt && !$('newName').value) $('newName').value = p.name; }).catch(() => {});
}

async function search(e) {
  e.preventDefault();
  const q = $('q').value.trim();
  if (!q) return;
  $('q').blur(); msg('Searching…');
  try {
    const [hit] = await getJSON(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`);
    if (!hit) return msg('Nothing found. Try tapping the map.');
    map.setView([+hit.lat, +hit.lon], 14);
    drop(+hit.lat, +hit.lon, hit.name);
    msg('Tap the exact beach to move the pin.');
  } catch { msg('Search is unavailable. Tap the map instead.'); }
}

async function save() {
  const [lat, lon] = pinAt;
  $('save').disabled = true;
  try {
    const { spot, unsure, error } = await N.buildSpot(lat, lon, $('newName').value.trim(), data.buoys, msg);
    if (error) return msg(error);
    store.set('custom', [spot, ...custom()]);
    $('q').value = '';
    setAdding(false);
    location.hash = `#forecast/${spot.id}`;
    if (unsure) setTimeout(() => $('fEdit')?.click(), 300);
  } catch (e) {
    console.warn(e); msg('Couldn’t reach a data source. Tap Add to try again.');
  } finally { $('save').disabled = false; }
}
