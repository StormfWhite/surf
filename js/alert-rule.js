// When is the NYC weekend surfable, and is it worth a message? Pure: no network, no clock.
import { quality, surfFt, heightRange, gradeLabel, sun, addDays, hourOf, FAIR } from './score.js';

// surfable beaches nearest Brooklyn, closest first
export const SPOTS = ['rockaway-90th-st', 'rockaway-67th-st', 'long-beach', 'lido-beach', 'jones-beach'];
const FARTHER = 0.05; // how much better a beach farther out must be to be named first
export const MIN_HOURS = 3, MIN_FT = 2, KEEP = 0.35; // KEEP: an announced day is only cancelled below this

const dow = (date) => new Date(date + 'T12:00:00Z').getUTCDay(); // 0 = Sunday
// the Saturday of the weekend being talked about
export const saturdayOf = (date) => addDays(date, dow(date) === 0 ? -1 : 6 - dow(date));

// messages go out Thursday to Saturday, in waking hours
export const inSendWindow = (now) => [4, 5, 6].includes(dow(now.slice(0, 10))) && hourOf(now) >= 8 && hourOf(now) < 20;

const worth = (w) => w.q + Math.min(w.to - w.from, 6) / 50;

// the best run of surfable daylight hours per weekend day still ahead, over all spots
export function weekendWindows(forecasts, now, min = FAIR) {
  const sat = saturdayOf(now.slice(0, 10)), out = [];
  for (const date of [sat, addDays(sat, 1)]) {
    let best = null;
    const working = [];
    for (const { spot, hours } of forecasts) {
      let mine = null;
      const light = sun(date, spot.lat, spot.lon, spot.tz);
      let run = [];
      const close = () => {
        if (run.length >= MIN_HOURS) {
          const q = run.reduce((s, r) => s + r.q, 0) / run.length;
          const w = { date, spot: spot.name, from: hourOf(run[0].t), to: hourOf(run.at(-1).t) + 1, q, ft: Math.max(...run.map((r) => r.ft)) };
          if (!mine || worth(w) > worth(mine)) mine = w;
        }
        run = [];
      };
      for (const o of hours) {
        if (!o.t.startsWith(date) || o.t < now.slice(0, 13)) continue;
        const h = hourOf(o.t), q = o.h == null ? null : quality(o, spot), ft = q == null ? 0 : surfFt(o.h, o.period, o.dir, spot);
        if (q >= min && ft >= MIN_FT && h >= light.first && h <= light.last - 0.5) run.push({ t: o.t, q, ft });
        else close();
      }
      close();
      if (!mine) continue;
      working.push(mine.spot);
      if (!best || worth(mine) > worth(best) + FARTHER) best = mine;
    }
    if (best) out.push({ ...best, also: working.filter((n) => n !== best.spot) });
  }
  return out;
}

const clock = (h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
const dayName = (date) => (dow(date) === 6 ? 'Saturday' : 'Sunday');
const describe = (w) => `${dayName(w.date)} ${clock(w.from)}–${clock(w.to)}, ${w.spot}: ${heightRange(w.ft)} ft, ${gradeLabel(w.q).toLowerCase()}${w.also?.length ? ` (also ${w.also.join(', ')})` : ''}`;

// state = {weekend, status: 'quiet' | 'on' | 'done', days: [dates announced]}
export function decide({ now, forecasts, state }) {
  if (!inSendWindow(now)) return { state, message: null };
  const weekend = saturdayOf(now.slice(0, 10)), windows = weekendWindows(forecasts, now);
  const body = windows.map(describe).join('\n'), days = windows.map((w) => w.date);
  const say = (title, text) => ({ title, body: text, tag: `weekend-${weekend}` });
  if (state?.weekend !== weekend) {
    return windows.length
      ? { state: { weekend, status: 'on', days }, message: say('Surf this weekend 🌊', body) }
      : { state: { weekend, status: 'quiet', days: [] }, message: null };
  }
  if (state.status === 'quiet' && windows.length) return { state: { weekend, status: 'done', days }, message: say('Weekend turned surfable 🌊', body) };
  if (state.status === 'on') {
    // only call it off while an announced day is still ahead and nothing close to fair is left
    const ahead = state.days.some((d) => d > now.slice(0, 10) || (d === now.slice(0, 10) && hourOf(now) < 12));
    if (ahead && !weekendWindows(forecasts, now, KEEP).length) return { state: { weekend, status: 'done', days: [] }, message: say('Weekend surf is off', 'The forecast dropped: nothing surfable near Brooklyn now.') };
  }
  return { state, message: null };
}
