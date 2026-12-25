// Start-up and the five bottom tabs. Each screen lives in js/views/.
import { $, data, store, loadBuoys, HOUR } from './state.js';
import { getJSON } from './data.js';
import { closeSheet } from './sheet.js';
import * as spots from './views/spots.js';
import * as forecast from './views/forecast.js';
import * as map from './views/map.js';
import * as buoys from './views/buoys.js';
import * as more from './views/more.js';

const views = { spots, forecast, map, buoys, more };
const scroll = {};
let current = null;

// #forecast/<spot>/<date>
function route() {
  const [name, a, b] = location.hash.slice(1).split('/').map(decodeURIComponent);
  const view = views[name] ? name : store.get('spot') ? 'forecast' : 'spots';
  closeSheet();
  if (current) scroll[current] = window.scrollY;
  for (const v of Object.keys(views)) {
    $(`v-${v}`).hidden = v !== view;
    $(`t-${v}`).classList.toggle('on', v === view);
    $(`t-${v}`).setAttribute('aria-current', v === view ? 'page' : 'false');
  }
  const same = current === view;
  current = view;
  views[view].show(a, b);
  if (!same) window.scrollTo(0, scroll[view] || 0);
}

$('sheetClose').onclick = closeSheet;
$('sheet').onclick = (e) => { if (e.target.id === 'sheet') closeSheet(); };

const again = () => {
  if (document.hidden) return;
  if (current === 'forecast') forecast.load();
  else if (current) route();
};
document.addEventListener('visibilitychange', again);
addEventListener('online', again);
setInterval(() => { if (!document.hidden && current === 'forecast') forecast.load(); }, HOUR / 4);
let width = innerWidth;
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; if (current === 'forecast') forecast.render(); } });

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.open) location.hash = e.data.open; });
}
[data.builtIn, data.correction] = await Promise.all([getJSON('spots.json'), getJSON('correction.json').catch(() => ({}))]);
loadBuoys();
addEventListener('hashchange', route);
route();
