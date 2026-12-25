// Weekend alerts, the session log, units, and where the numbers come from.
import { $, esc, store, cache, HOUR } from '../state.js';
import * as F from '../format.js';
import * as S from '../score.js';
import { sheet, closeSheet } from '../sheet.js';
import { VAPID_PUBLIC } from '../vapid.js';

let el, sub = null;
export const alertsOn = () => store.get('alerts', false);

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const bytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const code = () => 'SURF1.' + btoa(JSON.stringify(sub.toJSON())).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function currentSub() {
  if (!canPush()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

async function turnOn() {
  const msg = (t) => { $('alertMsg').textContent = t; };
  try {
    // the permission question must come straight from the tap on iPhone
    if ((await Notification.requestPermission()) !== 'granted') return drawAlerts();
    msg('Setting up…');
    const reg = await navigator.serviceWorker.ready;
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(VAPID_PUBLIC) });
    store.set('alerts', true);
    drawAlerts();
  } catch (e) { console.warn(e); msg(`That did not work: ${e.message}`); }
}

function drawAlerts() {
  const box = $('alerts');
  const rule = '<p class="sub">A notification on Thursday when a beach near Brooklyn (Rockaway 90th or 67th, Long Beach, Lido or Jones) has at least 3 daylight hours of fair or better surf that weekend (2 ft or more). One more if that changes.</p>';
  if (isIOS() && !installed()) {
    box.innerHTML = `${rule}<p><b>First add this app to your home screen:</b></p><ol><li>Tap the Share button in Safari</li><li>Tap “Add to Home Screen”</li><li>Open Surf from the new icon and come back here</li></ol>`;
  } else if (!canPush()) {
    box.innerHTML = `${rule}<p>This browser cannot receive notifications. On iPhone it needs iOS 16.4 or newer.</p>`;
  } else if (Notification.permission === 'denied') {
    box.innerHTML = `${rule}<p><b>Notifications are blocked.</b> Open Settings → Notifications → Surf and allow them, then reopen the app.</p>`;
  } else if (!sub) {
    store.set('alerts', false);
    box.innerHTML = `${rule}<button class="btn wide" id="alertsOn">🔔 Turn on weekend alerts</button><p id="alertMsg" class="sub"></p>`;
    $('alertsOn').onclick = turnOn;
  } else {
    box.innerHTML = `${rule}<p><b>This phone is ready.</b> One last step, only once: send this code to the person who shared the app with you. You will get a test notification when you are added.</p>
      <p><button class="btn" id="send">Send code</button> <button class="btn plain" id="copy">Copy code</button></p><p id="alertMsg" class="sub">Reinstalled the app or changed phones? Send the new code.</p>`;
    $('copy').onclick = async () => {
      try { await navigator.clipboard.writeText(code()); $('alertMsg').textContent = 'Copied. Paste it into a message.'; }
      catch { sheet('Your code', `<textarea readonly rows="8">${esc(code())}</textarea>`); }
    };
    $('send').onclick = async () => {
      try { if (navigator.share) await navigator.share({ text: code() }); else $('copy').click(); } catch { /* closed the share sheet */ }
    };
  }
}

// ---------------------------------------------------------------- session log (kept on this phone)
const sessions = () => store.get('log', []);

export function logSheet(spot, o) {
  const now = S.nowLocal(spot.tz);
  const cond = o?.h == null ? '' : `${F.range(S.surfFt(o.h, o.period, o.dir, spot))} ${F.hUnit()}, ${Math.round((o.swells?.s1 || o).period)}s ${S.compass((o.swells?.s1 || o).dir)}, wind ${F.wind(o.wind, o.windDir)}, ${S.gradeLabel(S.quality(o, spot)).toLowerCase()}`;
  let score = 0;
  sheet('Log a session', `<p><b>${esc(spot.name)}</b></p><label>When<input id="lWhen" type="datetime-local" value="${now}"></label>
    <p class="sub" id="lCond">${esc(cond)}</p>
    <div class="stars" id="lStars" role="radiogroup" aria-label="How was it">${[1, 2, 3, 4, 5].map((i) => `<button data-s="${i}" aria-label="${i} stars">★</button>`).join('')}</div>
    <label>Notes<textarea id="lNote" rows="3" placeholder="Board, crowd, best wave…"></textarea></label><button class="btn wide" id="lSave">Save</button>`);
  $('lStars').onclick = (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    score = +b.dataset.s;
    for (const x of $('lStars').children) x.classList.toggle('on', +x.dataset.s <= score);
  };
  $('lWhen').onchange = () => { if ($('lWhen').value.slice(0, 13) !== now.slice(0, 13)) $('lCond').textContent = ''; };
  $('lSave').onclick = () => {
    store.set('log', [{ id: Date.now(), spot: spot.name, spotId: spot.id, when: $('lWhen').value || now, cond: $('lCond').textContent, score, note: $('lNote').value.trim() }, ...sessions()]);
    closeSheet();
    if (el) drawLog();
  };
}

function drawLog() {
  const list = sessions().sort((a, b) => b.when.localeCompare(a.when));
  $('log').innerHTML = list.length ? `<p class="sub">${list.length} session${list.length > 1 ? 's' : ''}</p>${list.map((s) => `<div class="entry"><div><b>${esc(s.spot)}</b> <span class="sub">${F.dayName(s.when.slice(0, 10), { month: 'short', day: 'numeric' })}</span><br>
      <span class="gold">${'★'.repeat(s.score)}</span> <span class="sub">${esc(s.cond)}</span>${s.note ? `<br>${esc(s.note)}` : ''}</div><button class="icon" data-del="${s.id}" aria-label="Delete">✕</button></div>`).join('')}`
    : '<p class="sub">Nothing logged yet. Use “Log a session” on any spot.</p>';
}

function drawUnits() {
  const u = F.units();
  const row = (k, label, opts) => `<div class="unit"><span>${label}</span><div class="segs">${opts.map(([v, n]) => `<button data-k="${k}" data-v="${v}" class="${u[k] === v ? 'on' : ''}">${n}</button>`).join('')}</div></div>`;
  $('unitRows').innerHTML = row('height', 'Waves and tide', [['ft', 'ft'], ['m', 'm']]) + row('wind', 'Wind', [['kt', 'knots'], ['mph', 'mph'], ['km/h', 'km/h']]) + row('temp', 'Temperature', [['F', '°F'], ['C', '°C']]);
}

function mount() {
  el = $('v-more');
  el.innerHTML = `<header class="top"><h1>More</h1></header>
    <section class="card"><h2>NYC weekend alerts</h2><div id="alerts"></div></section>
    <section class="card"><h2>Session log</h2><div id="log"></div></section>
    <section class="card"><h2>Units</h2><div id="unitRows"></div></section>
    <section class="card"><h2>About the numbers</h2>
      <p>Days 1–9 are a forecast. Days 10–16 are rougher. After that the app shows what each date is usually like, never a made-up forecast. Surf heights are estimates.</p>
      <p>Ratings weigh wave size, time between waves, swell direction and wind. They do not know about sandbars or crowds.</p>
      <p class="sub">Data: <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0), NOAA tides and buoys, National Weather Service, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, map layers by <a href="https://www.windy.com">Windy</a>. Not safety advice.</p></section>`;
  $('log').onclick = (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Delete?'; return; }
    store.set('log', sessions().filter((s) => String(s.id) !== b.dataset.del));
    drawLog();
  };
  $('unitRows').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) { F.setUnit(b.dataset.k, b.dataset.v); drawUnits(); } };
}

export async function show() {
  if (!el) mount();
  drawLog(); drawUnits(); drawAlerts();
  sub = await currentSub().catch(() => null);
  if (sub) store.set('alerts', true);
  drawAlerts();
}
