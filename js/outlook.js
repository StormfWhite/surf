// The written summary, made by rules from the numbers. Pure.
import { bestWindow } from './data.js';
import { surfFt, gradeLabel, bodyHeight, windType, compass, tideAt, hourOf, KT } from './score.js';

const hr = (h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
const HOW = { offshore: 'offshore', glassy: 'glassy', cross: 'cross-shore', onshore: 'onshore' };

function windAt(hours, h, spot) {
  const o = hours.find((x) => hourOf(x.t) === h && x.wind != null);
  return o && { type: windType(o.wind, o.windDir, spot.facing), dir: compass(o.windDir), kt: Math.round(o.wind * KT) };
}
const windPhrase = (w) => (w.type === 'glassy' ? 'glassy' : `${HOW[w.type]} ${w.dir} ${w.kt} kt`);

// best: the window already on screen, so the words never disagree with it
export function outlook({ hours, spot, light, tides, best = bestWindow(hours, spot, light) }) {
  if (!best) return [];
  const mid = hours.find((o) => hourOf(o.t) === Math.floor(best.from) + 1) || hours.find((o) => hourOf(o.t) === best.from);
  const ft = surfFt(mid.h, mid.period, mid.dir, spot);
  const out = [`Best ${hr(best.from)}–${hr(best.to)}: ${gradeLabel(best.q).toLowerCase()}, ${bodyHeight(ft)}, from the ${compass((mid.swells?.s1 || mid).dir)} every ${Math.round((mid.swells?.s1 || mid).period)} seconds.`];
  const am = windAt(hours, Math.ceil(light.first) + 1, spot), pm = windAt(hours, 15, spot);
  if (am && pm) out.push(am.type === pm.type ? `Wind ${windPhrase(am)} in the morning, much the same later.` : `Wind ${windPhrase(am)} in the morning, ${windPhrase(pm)} by afternoon.`);
  const day = hours[0].t.slice(0, 10), stamp = (h) => `${day}T${String(Math.floor(h)).padStart(2, '0')}:00`;
  const a = tides && tideAt(tides, stamp(best.from)), b = tides && tideAt(tides, stamp(Math.min(23, best.to)));
  if (a != null && b != null) out.push(Math.abs(b - a) < 0.4 ? 'The tide is near its turn then.' : `The tide is ${b > a ? 'rising' : 'falling'} then.`);
  return out;
}
