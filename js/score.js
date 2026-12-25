// Pure maths: no page, no network. Used by the app, the tools and the tests.
export const FT = 3.28084;
export const KT = 0.539957; // km/h -> knots

export const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
export const compass = (d) => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round((((d % 360) + 360) % 360) / 22.5) % 16];

const inArc = (d, [from, to]) => ((d - from + 360) % 360) <= ((to - from + 360) % 360);

// 0..1: how much of the swell reaches this beach.
export function dirFactor(dir, spot) {
  if (dir == null) return 1;
  if (spot.window) {
    if (inArc(dir, spot.window)) return 1;
    const off = Math.min(angleDiff(dir, spot.window[0]), angleDiff(dir, spot.window[1]));
    return off >= 70 ? 0.3 : 1 - 0.7 * (off / 70);
  }
  const off = angleDiff(dir, spot.facing);
  if (off <= 45) return 1;
  if (off >= 135) return 0.3;
  return 1 - 0.7 * ((off - 45) / 90);
}

// Breaking height in feet (Komar-Gaughan), shoaling/refraction losses folded into K.
export const K = 0.75;
export function surfFt(h, period, dir, spot) {
  if (h == null || period == null) return null;
  const hb = 0.39 * 9.81 ** 0.2 * (period * h * h) ** 0.4;
  return hb * K * dirFactor(dir, spot) * FT;
}

export function heightRange(ft) {
  if (ft == null) return '–';
  if (ft < 0.8) return 'flat';
  const lo = Math.max(1, Math.round(ft * 0.85)), hi = Math.max(lo + 1, Math.round(ft * 1.15));
  return `${lo}–${hi}`;
}

const steps = (v, table, last) => { for (const [lim, s] of table) if (v < lim) return s; return last; };
// straight lines between [x, y] points, so a small change never jumps the rating
const curve = (x, pts) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [a, ya] = pts[i - 1], [b, yb] = pts[i];
    if (x <= b) return ya + (yb - ya) * ((x - a) / (b - a));
  }
  return pts.at(-1)[1];
};
export const sizeScore = (ft) => curve(ft, [[0.8, 0.05], [1.5, 0.45], [2.5, 0.8], [3.5, 1], [8, 1], [10, 0.8], [14, 0.5]]);
export const periodScore = (s) => curve(s, [[5, 0.25], [7, 0.55], [9, 0.75], [11.5, 0.95], [14, 1]]);

// wind direction is where it blows FROM
export function windType(speedKmh, from, facing) {
  if (speedKmh == null || from == null) return null;
  if (speedKmh * KT < 5) return 'glassy';
  const a = angleDiff(from, facing);
  return a >= 120 ? 'offshore' : a <= 60 ? 'onshore' : 'cross';
}

// score by knots for a wind straight off the land, along the beach, and straight in
const WIND = {
  off: [[4, 1], [15, 1], [22, 0.75], [30, 0.45], [40, 0.25]],
  cross: [[4, 1], [8, 0.75], [14, 0.5], [22, 0.28], [30, 0.2]],
  on: [[4, 1], [8, 0.6], [12, 0.4], [18, 0.18], [28, 0.12]],
};
export function windScore(speedKmh, from, facing) {
  if (speedKmh == null || from == null) return 0.7;
  const kt = speedKmh * KT, a = angleDiff(from, facing), cross = curve(kt, WIND.cross);
  const mix = (other, t) => cross + (curve(kt, other) - cross) * Math.max(0, Math.min(1, t));
  return a < 90 ? mix(WIND.on, (75 - a) / 30) : mix(WIND.off, (a - 105) / 30);
}

export function quality({ h, period, dir, wind, windDir }, spot) {
  const ft = surfFt(h, period, dir, spot);
  if (ft == null) return null;
  return sizeScore(ft) * (0.4 + 0.6 * periodScore(period)) * windScore(wind, windDir, spot.facing);
}

// seven steps, worst to best: [lowest quality, css key, label]
export const LEVELS = [
  [0, 'r1', 'Very poor'], [0.15, 'r2', 'Poor'], [0.3, 'r3', 'Poor to fair'], [0.42, 'r4', 'Fair'],
  [0.55, 'r5', 'Fair to good'], [0.7, 'r6', 'Good'], [0.98, 'r7', 'Epic'],
];
export const FAIR = LEVELS[3][0], GOOD = LEVELS[5][0];
export const level = (q) => (q == null ? -1 : LEVELS.findLastIndex(([min]) => q >= min));
export const grade = (q) => LEVELS[level(q)]?.[1] ?? null;
export const gradeLabel = (q) => LEVELS[level(q)]?.[2] ?? '';

export const bodyHeight = (ft) => steps(ft, [[0.8, 'flat'], [2, 'ankle to knee'], [3, 'knee to waist'], [4, 'waist to chest'], [5, 'chest to shoulder'], [6.5, 'head high'], [8, 'overhead'], [11, 'well overhead']], 'double overhead+');
export const wetsuit = (f) => steps(f, [[43, '6/5 mm, hood, boots, gloves'], [52, '5/4 mm, boots, gloves'], [58, '4/3 mm, boots'], [64, '3/2 mm'], [70, '2 mm or spring suit'], [75, 'top or shorts']], 'shorts');
// deep-water wave power, kW per metre of crest
export const wavePower = (h, period) => (h == null || period == null ? null : 0.49 * h * h * period);

// ---- dates: everything is the spot's local wall-clock time, as "YYYY-MM-DD[THH:MM]" strings.
export const addDays = (date, n) => { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
export const hourOf = (t) => +t.slice(11, 13) + +t.slice(14, 16) / 60;
export function nowLocal(tz, at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export function tzOffsetHours(tz, date) {
  const at = new Date(date + 'T12:00:00Z');
  return (Date.parse(nowLocal(tz, at) + 'Z') - at.getTime()) / 36e5;
}

// ---- sun and moon
const rad = Math.PI / 180;
// local decimal hours of first light, sunrise, sunset, last light
export function sun(date, lat, lon, tz) {
  const n = daysBetween(date.slice(0, 4) + '-01-01', date) + 1;
  const g = (2 * Math.PI / 365) * (n - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const noon = (720 - 4 * lon - eq) / 60 + tzOffsetHours(tz, date);
  const half = (zen) => { const c = Math.cos(zen * rad) / (Math.cos(lat * rad) * Math.cos(dec)) - Math.tan(lat * rad) * Math.tan(dec); return Math.acos(Math.max(-1, Math.min(1, c))) / rad / 15; };
  return { first: noon - half(96), rise: noon - half(90.833), set: noon + half(90.833), last: noon + half(96) };
}

// phase 0 = new, 0.5 = full. Spring tides follow both by about a day.
export function moonPhase(date) {
  const days = (Date.parse(date + 'T12:00:00Z') - Date.parse('2000-01-06T18:14:00Z')) / 864e5;
  return (((days / 29.530588853) % 1) + 1) % 1;
}

// ---- tides: cosine curve through high/low events [{t, v (feet), type}]
const stamp = (t) => Date.parse(t.replace(' ', 'T') + ':00Z') / 36e5;
export function tideAt(events, t) {
  const x = stamp(t);
  for (let i = 1; i < events.length; i++) {
    const a = stamp(events[i - 1].t), b = stamp(events[i].t);
    if (x >= a && x <= b) {
      const f = (1 - Math.cos(Math.PI * (x - a) / (b - a || 1))) / 2;
      return events[i - 1].v + (events[i].v - events[i - 1].v) * f;
    }
  }
  return null;
}
export const nextTide = (events, t) => events.find((e) => stamp(e.t) > stamp(t)) || null;

// ---- history: clim = {start, h(cm), t(0.1s), d, w(km/h), wd, factor}
export function percentile(sorted, p) {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

// what a calendar date is usually like: all years, +/- half days around it
export function typical(clim, spot, date, half = 7) {
  const md = date.slice(5) === '02-29' ? '02-28' : date.slice(5);
  const first = +clim.start.slice(0, 4), n = clim.h.length;
  const heights = []; let surfable = 0, good = 0;
  for (let y = first; y <= first + Math.ceil(n / 365); y++) {
    const centre = daysBetween(clim.start, `${y}-${md}`);
    for (let i = centre - half; i <= centre + half; i++) {
      if (i < 0 || i >= n || clim.h[i] == null || clim.t[i] == null) continue;
      const day = { h: (clim.h[i] / 100) * (clim.factor || 1), period: clim.t[i] / 10, dir: clim.d[i], wind: clim.w[i], windDir: clim.wd[i] };
      heights.push(surfFt(day.h, day.period, day.dir, spot));
      const q = quality(day, spot);
      if (q >= FAIR) surfable++;
      if (q >= GOOD) good++;
    }
  }
  if (!heights.length) return null;
  heights.sort((a, b) => a - b);
  return { lo: percentile(heights, 0.07), mid: percentile(heights, 0.5), hi: percentile(heights, 0.93), surfable: surfable / heights.length, good: good / heights.length, n: heights.length };
}
