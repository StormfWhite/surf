// SVG drawing only. Every chart shares one 0–24h (or date) axis and can be scrubbed with a finger.
import { surfFt, grade, quality, windType, moonPhase, hourOf, tideAt } from './score.js';
import * as F from './format.js';

const r1 = (v) => Math.round(v * 10) / 10;
export const arrow = (from, size = 12) => `<path transform="rotate(${Math.round(from + 180)})" d="M0 ${-size / 2}L${size / 3} ${size / 2}L0 ${size / 4}L${-size / 3} ${size / 2}Z" fill="currentColor"/>`;
export const WIND_CLASS = { offshore: 'w-off', glassy: 'w-off', cross: 'w-cross', onshore: 'w-on' };

// round-topped bar standing on y
const bar = (x, y, w, h, cls, extra = '') => {
  const r = Math.min(3, w / 2, h);
  return `<path class="${cls}" ${extra} d="M${r1(x)} ${r1(y)}v${r1(-(h - r))}q0 ${-r} ${r} ${-r}h${r1(w - 2 * r)}q${r} 0 ${r} ${r}v${r1(h - r)}z"/>`;
};
const svg = (W, H, label, body) => `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${label}">${body}</svg>`;

export function scrub(el, pick) {
  const at = (e) => { const b = el.getBoundingClientRect(); pick(Math.max(0, Math.min(1, (e.clientX - b.left) / b.width))); };
  el.onpointerdown = (e) => { el.setPointerCapture(e.pointerId); at(e); };
  el.onpointermove = (e) => { if (el.hasPointerCapture(e.pointerId)) at(e); };
}

// a round number for the top gridline
const nice = (v) => [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 30, 40, 50, 60, 80, 100].find((n) => n >= v) || Math.ceil(v / 50) * 50;

function frame(el, H, ctx) {
  const W = el.clientWidth || 340, L = 26, x = (h) => L + (h / 24) * (W - L);
  const night = (a, b) => (b > a ? `<rect x="${r1(x(a))}" y="0" width="${r1(x(b) - x(a))}" height="${H - 14}" class="night"/>` : '');
  let back = night(0, Math.max(0, ctx.light.first)) + night(Math.min(24, ctx.light.last), 24);
  for (const h of [0, 6, 12, 18]) back += `<text x="${r1(x(h))}" y="${H - 2}">${F.clock(h)}</text>`;
  const front = (ctx.now != null ? `<line x1="${r1(x(ctx.now))}" x2="${r1(x(ctx.now))}" y1="0" y2="${H - 14}" class="nowline"/>` : '')
    + `<line class="cursor" x1="${r1(x(ctx.hour + 0.5))}" x2="${r1(x(ctx.hour + 0.5))}" y1="0" y2="${H - 14}"/>`;
  return { W, L, x, back, front };
}
const grid = (W, L, y, value) => `<line x1="${L}" x2="${W}" y1="${r1(y)}" y2="${r1(y)}" class="grid"/><text x="0" y="${r1(y + 3.5)}">${value}</text>`;
const onHourScrub = (el, L, onHour) => scrub(el, (f) => { const w = el.clientWidth; onHour(Math.max(0, Math.min(23, Math.floor(((f * w - L) / (w - L)) * 24)))); });

export function moveCursor(el, hour) {
  const c = el.querySelector('.cursor');
  if (!c) return;
  const W = el.clientWidth || 340, x = 26 + ((hour + 0.5) / 24) * (W - 26);
  c.setAttribute('x1', x); c.setAttribute('x2', x);
}

export function surfChart(el, ctx) {
  const H = 120, base = H - 14, { W, L, x, back, front } = frame(el, H, ctx);
  const fts = ctx.hours.map((o) => surfFt(o.h, o.period, o.dir, ctx.spot));
  const top = nice(Math.max(2, ...fts.map((v) => +F.fromFt(v, 2))));
  const y = (v) => base - (v / top) * (base - 14);
  let s = back + grid(W, L, y(top), `${top}${F.hUnit()}`) + grid(W, L, y(top / 2), top / 2);
  ctx.hours.forEach((o, i) => {
    const v = +F.fromFt(fts[i], 2);
    s += bar(x(hourOf(o.t)) + 1, base, (W - L) / 24 - 2, Math.max(2, base - y(v)), grade(quality(o, ctx.spot)));
  });
  el.innerHTML = svg(W, H, 'Surf height by hour, coloured by rating', s + `<line x1="${L}" x2="${W}" y1="${base}" y2="${base}" class="grid"/>` + front);
  onHourScrub(el, L, ctx.onHour);
}

export const SWELLS = [['s1', 'main swell'], ['s2', 'second swell'], ['s3', 'wind waves']];
export function swellChart(el, ctx) {
  const H = 118, base = H - 30, { W, L, x, back, front } = frame(el, H, ctx);
  const series = SWELLS.map(([key]) => ctx.hours.map((o) => [hourOf(o.t), o.swells?.[key]]).filter(([, w]) => w));
  const top = nice(Math.max(1, ...series.flat().map(([, w]) => +F.fromM(w.h, 2))));
  const y = (v) => base - (v / top) * (base - 10);
  let s = back + grid(W, L, y(top), `${top}${F.hUnit()}`) + grid(W, L, y(top / 2), top / 2) + grid(W, L, y(0), 0);
  series.forEach((pts, i) => {
    if (pts.length) s += `<path class="line ${SWELLS[i][0]}" d="${pts.map(([h, w], k) => `${k ? 'L' : 'M'}${r1(x(h + 0.5))} ${r1(y(+F.fromM(w.h, 2)))}`).join('')}"/>`;
  });
  for (const [h, w] of series[0]) if (h % 3 === 1) s += `<g transform="translate(${r1(x(h + 0.5))} ${H - 21})" class="s1-arrow">${arrow(w.dir, 11)}</g>`;
  el.innerHTML = svg(W, H, 'Swell heights by hour', s + front);
  onHourScrub(el, L, ctx.onHour);
}

export function windChart(el, ctx) {
  const H = 124, base = H - 42, { W, L, x, back, front } = frame(el, H, ctx);
  const have = ctx.hours.filter((o) => o.wind != null);
  const top = nice(Math.max(4, ...have.map((o) => F.windVal(o.gust ?? o.wind))));
  const y = (v) => base - (v / top) * (base - 10);
  let s = back + grid(W, L, y(top), top) + grid(W, L, y(top / 2), top / 2) + grid(W, L, y(0), 0);
  for (const o of have) {
    const h = hourOf(o.t), cls = WIND_CLASS[windType(o.wind, o.windDir, ctx.spot.facing)], bw = (W - L) / 24 - 2;
    s += bar(x(h) + 1, base, bw, Math.max(2, base - y(F.windVal(o.wind))), cls);
    if (o.gust != null) s += `<line x1="${r1(x(h) + 1)}" x2="${r1(x(h) + 1 + bw)}" y1="${r1(y(F.windVal(o.gust)))}" y2="${r1(y(F.windVal(o.gust)))}" class="gust"/>`;
    if (h % 3 === 1) s += `<g transform="translate(${r1(x(h + 0.5))} ${H - 32})" class="${cls}-arrow">${arrow(o.windDir, 12)}</g><text x="${r1(x(h + 0.5))}" y="${H - 17}" text-anchor="middle">${F.windVal(o.wind)}</text>`;
  }
  el.innerHTML = svg(W, H, 'Wind and gusts by hour', s + front);
  onHourScrub(el, L, ctx.onHour);
}

export function tideChart(el, ctx) {
  const H = 108, base = H - 14, { W, L, x, back, front } = frame(el, H, ctx);
  const pts = [];
  for (let h = 0; h <= 24; h += 0.5) {
    const v = tideAt(ctx.tides || [], h === 24 ? `${ctx.date}T23:59` : `${ctx.date}T${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`);
    if (v != null) pts.push([h, v]);
  }
  let s = back;
  if (pts.length > 1) {
    const vs = pts.map((p) => p[1]), lo = Math.min(...vs), hi = Math.max(...vs);
    const y = (v) => base - 18 - ((v - lo) / (hi - lo || 1)) * (base - 38);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${r1(x(p[0]))} ${r1(y(p[1]))}`).join('');
    s += `<path d="${line}L${r1(x(pts.at(-1)[0]))} ${base}L${r1(x(pts[0][0]))} ${base}Z" class="tide-fill"/><path d="${line}" class="line tide-line"/>`;
    for (const e of ctx.tides.filter((e) => e.t.startsWith(ctx.date))) {
      const h = hourOf(e.t.replace(' ', 'T'));
      s += `<circle cx="${r1(x(h))}" cy="${r1(y(e.v))}" r="3" class="tide-dot"/><text class="val" x="${r1(Math.min(W - 30, Math.max(L + 24, x(h))))}" y="${r1(e.type === 'H' ? y(e.v) - 7 : y(e.v) + 14)}" text-anchor="middle">${F.fromFt(e.v)}${F.hUnit()} ${F.clockMin(h)}</text>`;
    }
  }
  el.innerHTML = svg(W, H, 'Tide height through the day', s + front);
  onHourScrub(el, L, ctx.onHour);
}

export function longChart(el, { days, selected, onDay }) {
  const W = el.clientWidth || 340, H = 138, n = days.length, col = W / n, base = 100;
  const value = (ft) => +F.fromFt(ft, 2);
  const max = Math.max(F.hUnit() === 'ft' ? 5 : 1.5, ...days.map((d) => value((d.kind === 'usual' ? d.usual?.hi : d.kind === 'none' ? 0 : d.hi) || 0)));
  const y = (ft) => base - (value(ft) / max) * 78;
  const cx = (i) => (i + 0.5) * col;
  let s = `<rect x="${r1(selected * col - 1)}" y="6" width="${r1(col + 2)}" height="112" rx="2" class="pick"/>`;
  const usual = days.map((d, i) => [d, i]).filter(([d]) => d.kind === 'usual' && d.usual);
  if (usual.length) {
    const top = usual.map(([d, i]) => `${r1(cx(i))} ${r1(y(d.usual.hi))}`);
    const bottom = usual.map(([d, i]) => `${r1(cx(i))} ${r1(y(d.usual.lo))}`).reverse();
    s += `<path d="M${top.join('L')}L${bottom.join('L')}Z" class="tide-fill"/><path d="M${usual.map(([d, i]) => `${r1(cx(i))} ${r1(y(d.usual.mid))}`).join('L')}" class="line tide-line"/>`;
    // strip under the band: the stronger the colour, the better the odds on that date
    for (const [d, i] of usual) s += `<rect class="r4" x="${r1(i * col)}" y="103" width="${r1(col + 0.3)}" height="6" opacity="${r1(0.06 + 0.94 * d.usual.surfable)}"/>`;
  }
  days.forEach((d, i) => {
    if (d.kind !== 'forecast' && d.kind !== 'loose') return;
    s += bar(i * col + 0.4, base, Math.max(1.5, col - 0.8), Math.max(2, base - y(d.ft)), grade(d.q), d.kind === 'loose' ? 'opacity=".65"' : '');
    if (d.kind === 'loose') s += `<line x1="${r1(cx(i))}" x2="${r1(cx(i))}" y1="${r1(y(d.lo))}" y2="${r1(y(d.hi))}" class="whisker"/>`;
    s += `<rect class="${grade(d.q)}" x="${r1(i * col)}" y="103" width="${r1(col - 0.4)}" height="6"/>`;
  });
  const line = F.hUnit() === 'ft' ? (max > 9 ? 6 : 3) : (max > 3 ? 2 : 1);
  const ly = base - (line / max) * 78;
  s += `<line x1="0" x2="${W}" y1="${r1(ly)}" y2="${r1(ly)}" class="grid"/><text x="${W}" y="${r1(ly - 2)}" text-anchor="end">${line} ${F.hUnit()}</text><line x1="0" x2="${W}" y1="${base}" y2="${base}" class="grid"/>`;
  days.forEach((d, i) => {
    // new and full moon: the biggest tide swings
    const p = moonPhase(d.date), q = moonPhase(days[i + 1]?.date || d.date);
    const full = p <= 0.5 && q > 0.5, dark = q < p;
    if (full || dark) s += `<circle cx="${r1(cx(i))}" cy="4" r="3.2" class="${full ? 'moon-full' : 'moon-new'}"/>`;
    if (i === 0) s += `<text x="0" y="130">today</text>`;
    else if (+d.date.slice(8) === 1) s += `<line x1="${r1(i * col)}" x2="${r1(i * col)}" y1="103" y2="120" class="whisker"/><text x="${r1(Math.min(W - 20, i * col + 2))}" y="130">${F.dayName(d.date, { month: 'short' })}</text>`;
  });
  el.innerHTML = svg(W, H, 'Surf size for the next 90 days', s);
  scrub(el, (f) => onDay(Math.min(n - 1, Math.floor(f * n))));
}

// one series over the last 48 hours: [[iso time, metres, period, direction]]
export function buoyChart(el, hist, onPoint) {
  const W = el.clientWidth || 340, H = 92, L = 26, base = H - 14;
  const t = hist.map((p) => Date.parse(p[0])), t0 = t[0], span = t.at(-1) - t0 || 1;
  const top = nice(Math.max(1, ...hist.map((p) => +F.fromM(p[1], 2))));
  const x = (i) => L + ((t[i] - t0) / span) * (W - L), y = (m) => base - (+F.fromM(m, 2) / top) * (base - 10);
  const yv = (v) => base - (v / top) * (base - 10);
  const line = hist.map((p, i) => `${i ? 'L' : 'M'}${r1(x(i))} ${r1(y(p[1]))}`).join('');
  el.innerHTML = svg(W, H, 'Wave height at this buoy, last 48 hours', grid(W, L, yv(top), `${top}${F.hUnit()}`) + grid(W, L, yv(top / 2), top / 2) + grid(W, L, base, 0)
    + `<path d="${line}L${W} ${base}L${L} ${base}Z" class="tide-fill"/><path d="${line}" class="line tide-line"/><text x="${L}" y="${H - 2}">48 h ago</text><text x="${W}" y="${H - 2}" text-anchor="end">latest</text>`
    + `<line class="cursor" y1="0" y2="${base}" visibility="hidden"/>`);
  scrub(el, (f) => {
    const at = t0 + Math.max(0, (f * W - L) / (W - L)) * span;
    let i = 0;
    while (i < t.length - 1 && Math.abs(t[i + 1] - at) <= Math.abs(t[i] - at)) i++;
    const c = el.querySelector('.cursor');
    c.setAttribute('x1', x(i)); c.setAttribute('x2', x(i)); c.setAttribute('visibility', 'visible');
    onPoint(hist[i]);
  });
}

export const miniDays = (list) => `<span class="mini">${list.map((d) => `<i class="${grade(d.q) || 'none'}"></i>`).join('')}</span>`;
