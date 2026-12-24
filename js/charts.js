// SVG drawing only. Each chart returns nothing and can be scrubbed with a finger.
import { surfFt, grade, quality, windType, compass, heightRange, tideAt, moonPhase, hourOf, KT } from './score.js';

const r1 = (v) => Math.round(v * 10) / 10;
export const clock = (h) => { const H = ((Math.floor(h) % 24) + 24) % 24; return `${H % 12 || 12}${H < 12 ? 'a' : 'p'}`; };
export const arrow = (from, size = 12) => `<path transform="rotate(${Math.round(from + 180)})" d="M0 ${-size / 2}L${size / 3} ${size / 2}L0 ${size / 4}L${-size / 3} ${size / 2}Z" fill="currentColor"/>`;

// round-topped bar standing on y
const bar = (x, y, w, h, cls, extra = '') => {
  const r = Math.min(3, w / 2, h);
  return `<path class="${cls}" ${extra} d="M${r1(x)} ${r1(y)}v${r1(-(h - r))}q0 ${-r} ${r} ${-r}h${r1(w - 2 * r)}q${r} 0 ${r} ${r}v${r1(h - r)}z"/>`;
};

function scrub(el, pick) {
  const at = (e) => { const b = el.getBoundingClientRect(); pick(Math.max(0, Math.min(1, (e.clientX - b.left) / b.width))); };
  el.onpointerdown = (e) => { el.setPointerCapture(e.pointerId); at(e); };
  el.onpointermove = (e) => { if (el.hasPointerCapture(e.pointerId)) at(e); };
}

// One shared 0–24h axis: wave bars, wind, tide, with night shaded behind all three.
export function dayChart(el, { date, hours, light, tides, spot, day, now, onHour }) {
  const W = el.clientWidth || 340, H = 188, x = (h) => (h / 24) * W;
  const night = (a, b) => `<rect x="${r1(x(a))}" y="0" width="${r1(x(b - a))}" height="174" fill="var(--night)"/>`;
  let s = night(0, Math.max(0, light.first)) + night(Math.min(24, light.last), 24);

  const base = 78;
  if (hours.length) {
    const fts = hours.map((o) => surfFt(o.h, o.period, o.dir, spot));
    const top = Math.max(4, ...fts);
    s += `<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--line)"/>`;
    hours.forEach((o, i) => { s += bar(x(hourOf(o.t)) + 1, base, W / 24 - 2, Math.max(2, (fts[i] / top) * 66), grade(quality(o, spot))); });
    const peak = fts.indexOf(Math.max(...fts));
    s += `<text class="val" x="${r1(Math.min(W - 18, Math.max(18, x(hourOf(hours[peak].t) + 0.5))))}" y="${r1(base - (fts[peak] / top) * 66 - 3)}" text-anchor="middle">${heightRange(fts[peak])} ft</text>`;
    for (const o of hours) {
      const h = hourOf(o.t);
      if (h % 3 !== 1 || o.wind == null) continue;
      const clean = ['offshore', 'glassy'].includes(windType(o.wind, o.windDir, spot.facing));
      s += `<g transform="translate(${r1(x(h + 0.5))} 92)" style="color:${clean ? 'var(--water)' : 'var(--soft)'}">${arrow(o.windDir, 13)}</g><text x="${r1(x(h + 0.5))}" y="111" text-anchor="middle">${Math.round(o.wind * KT)}</text>`;
    }
    s += `<text x="0" y="119">wind, knots · colored arrow = clean</text>`;
  } else if (day?.usual) {
    const u = day.usual;
    s += `<text class="val" x="${W / 2}" y="34" text-anchor="middle" style="font-size:22px">usually ${heightRange(u.mid)} ft</text>
      <text x="${W / 2}" y="55" text-anchor="middle" style="font-size:12.5px">range ${r1(u.lo)}–${r1(u.hi)} ft on this date in past years</text>
      <text x="${W / 2}" y="76" text-anchor="middle" style="font-size:12.5px">${Math.round(u.surfable * 100)}% chance of fair or good surf</text>
      <text x="${W / 2}" y="100" text-anchor="middle">too far ahead for a real forecast${tides?.length ? ' · tides below are exact' : ''}</text>`;
  } else {
    s += `<text x="${W / 2}" y="55" text-anchor="middle">loading…</text>`;
  }

  if (tides?.length) {
    const pts = [];
    for (let h = 0; h <= 24; h += 0.5) {
      const t = h === 24 ? `${date}T23:59` : `${date}T${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`;
      const v = tideAt(tides, t);
      if (v != null) pts.push([h, v]);
    }
    if (pts.length > 1) {
      const vs = pts.map((p) => p[1]), lo = Math.min(...vs), hi = Math.max(...vs);
      const y = (v) => 157 - ((v - lo) / (hi - lo || 1)) * 21;
      const line = pts.map((p, i) => `${i ? 'L' : 'M'}${r1(x(p[0]))} ${r1(y(p[1]))}`).join('');
      s += `<path d="${line}L${r1(x(pts.at(-1)[0]))} 174L${r1(x(pts[0][0]))} 174Z" fill="var(--water-fill)"/><path d="${line}" fill="none" stroke="var(--water)" stroke-width="2"/>`;
      for (const e of tides.filter((e) => e.t.startsWith(date))) {
        const h = hourOf(e.t.replace(' ', 'T'));
        s += `<text class="val" x="${r1(Math.min(W - 22, Math.max(22, x(h))))}" y="${e.type === 'H' ? r1(y(e.v) - 5) : 170}" text-anchor="middle">${e.v.toFixed(1)}′ ${clock(h)}</text>`;
      }
    }
  }
  for (const h of [0, 6, 12, 18]) s += `<text x="${r1(x(h) + 1)}" y="186">${clock(h)}</text>`;
  if (now != null) s += `<line x1="${r1(x(now))}" x2="${r1(x(now))}" y1="0" y2="174" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="3 3"/>`;
  s += `<line id="cursor" y1="0" y2="174" stroke="var(--ink)" stroke-width="1" visibility="hidden"/>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Waves, wind and tide by hour">${s}</svg>`;
  scrub(el, (f) => {
    const h = Math.min(23, Math.floor(f * 24)), c = el.querySelector('#cursor');
    c.setAttribute('x1', x(h + 0.5)); c.setAttribute('x2', x(h + 0.5)); c.setAttribute('visibility', 'visible');
    const stamp = `${date}T${String(h).padStart(2, '0')}:00`;
    onHour(h, hours.find((o) => o.t === stamp), tides ? tideAt(tides, stamp) : null);
  });
}

export function hourText(h, o, tide, spot) {
  const bits = [clock(h)];
  if (o?.h != null) {
    bits.push(`${heightRange(surfFt(o.h, o.period, o.dir, spot))} ft`, `${Math.round(o.period)}s ${compass(o.dir)}`);
    if (o.wind != null) bits.push(`${Math.round(o.wind * KT)}kt ${compass(o.windDir)} ${windType(o.wind, o.windDir, spot.facing)}`);
  }
  if (tide != null) bits.push(`tide ${tide.toFixed(1)}′`);
  return bits.join(' · ');
}

export function longChart(el, { days, selected, onDay }) {
  const W = el.clientWidth || 340, H = 138, n = days.length, col = W / n, base = 100;
  const max = Math.max(5, ...days.map((d) => (d.kind === 'usual' ? d.usual?.hi : d.kind === 'none' ? 0 : d.hi) || 0));
  const y = (ft) => base - (ft / max) * 78;
  const cx = (i) => (i + 0.5) * col;
  let s = `<rect x="${r1(selected * col - 1)}" y="6" width="${r1(col + 2)}" height="112" rx="2" fill="var(--ink)" opacity=".13"/>`;

  const usual = days.map((d, i) => [d, i]).filter(([d]) => d.kind === 'usual' && d.usual);
  if (usual.length) {
    const top = usual.map(([d, i]) => `${r1(cx(i))} ${r1(y(d.usual.hi))}`);
    const bottom = usual.map(([d, i]) => `${r1(cx(i))} ${r1(y(d.usual.lo))}`).reverse();
    s += `<path d="M${top.join('L')}L${bottom.join('L')}Z" fill="var(--water-fill)"/><path d="M${usual.map(([d, i]) => `${r1(cx(i))} ${r1(y(d.usual.mid))}`).join('L')}" fill="none" stroke="var(--water)" stroke-width="1.5"/>`;
    // strip under the band: the stronger the colour, the better the odds on that date
    for (const [d, i] of usual) s += `<rect class="good" x="${r1(i * col)}" y="103" width="${r1(col + 0.3)}" height="6" opacity="${r1(0.08 + 0.92 * d.usual.surfable)}"/>`;
  }
  days.forEach((d, i) => {
    if (d.kind !== 'forecast' && d.kind !== 'loose') return;
    const g = grade(d.q);
    s += bar(i * col + 0.4, base, Math.max(1.5, col - 0.8), Math.max(2, base - y(d.ft)), g, d.kind === 'loose' ? 'opacity=".65"' : '');
    if (d.kind === 'loose') s += `<line x1="${r1(cx(i))}" x2="${r1(cx(i))}" y1="${r1(y(d.lo))}" y2="${r1(y(d.hi))}" stroke="var(--soft)" stroke-width="1"/>`;
    s += `<rect class="${g}" x="${r1(i * col)}" y="103" width="${r1(col - 0.4)}" height="6"/>`;
  });
  for (const ft of [max > 9 ? 6 : 3]) s += `<line x1="0" x2="${W}" y1="${r1(y(ft))}" y2="${r1(y(ft))}" stroke="var(--line)" stroke-dasharray="2 3"/><text x="${W}" y="${r1(y(ft) - 2)}" text-anchor="end">${ft} ft</text>`;
  s += `<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--line)"/>`;

  days.forEach((d, i) => {
    // new and full moon: the biggest tide swings
    const p = moonPhase(d.date), q = moonPhase(days[i + 1]?.date || d.date);
    const full = p <= 0.5 && q > 0.5, dark = q < p;
    if (full || dark) s += `<circle cx="${r1(cx(i))}" cy="4" r="3.2" fill="${full ? 'var(--soft)' : 'none'}" stroke="var(--soft)" stroke-width="1.3"/>`;
    const dom = +d.date.slice(8);
    if (i === 0) s += `<text x="0" y="130">today</text>`;
    else if (dom === 1) s += `<line x1="${r1(i * col)}" x2="${r1(i * col)}" y1="103" y2="120" stroke="var(--soft)"/><text x="${r1(Math.min(W - 20, i * col + 2))}" y="130">${new Date(d.date + 'T12:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}</text>`;
  });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Surf size for the next 90 days">${s}</svg>`;
  scrub(el, (f) => onDay(Math.min(n - 1, Math.floor(f * n))));
}

export function miniBars(list) {
  const max = Math.max(5, ...list.map((d) => d.ft || 0));
  return `<svg viewBox="0 0 63 24">${list.map((d, i) => (d.ft == null ? '' : bar(i * 9, 24, 7, Math.max(2, (d.ft / max) * 23), d.grade))).join('')}</svg>`;
}
