// Fetching and merging. merge* functions are pure so they can be tested.
import { addDays, daysBetween, quality, surfFt, typical, sun, percentile, hourOf } from './score.js';

export const MODELS = ['meteofrance_wave', 'ecmwf_wam', 'ncep_gfswave016', 'ncep_gfswave025'];
const MARINE = 'https://marine-api.open-meteo.com/v1/marine';
const WEATHER = 'https://api.open-meteo.com/v1/forecast';
const NOAA = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';

export async function getJSON(url, opts = {}) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeout || 25000) });
  if (!r.ok) throw new Error(`${r.status} ${new URL(url).host}`);
  return r.json();
}

export const median = (a) => percentile([...a].sort((x, y) => x - y), 0.5);
export function medianDir(dirs) {
  if (!dirs.length) return null;
  const x = dirs.reduce((s, d) => s + Math.cos(d * Math.PI / 180), 0);
  const y = dirs.reduce((s, d) => s + Math.sin(d * Math.PI / 180), 0);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

// A model is used only where it has real sea: GFS returns all zeros on land cells.
export function usableModels(hourly) {
  return MODELS.filter((m) => (hourly[`wave_height_${m}`] || []).some((v) => v > 0));
}

export function mergeMarine(json) {
  const H = json.hourly, models = usableModels(H);
  // the two GFS grids are one opinion: keep the finer one if it exists
  const use = models.filter((m) => !(m === 'ncep_gfswave025' && models.includes('ncep_gfswave016')));
  const col = (name, m) => H[`${name}_${m}`];
  return H.time.map((t, i) => {
    const got = use.filter((m) => col('wave_height', m)?.[i] > 0 && col('wave_period', m)?.[i] > 0);
    if (!got.length) return { t };
    const hs = got.map((m) => col('wave_height', m)[i]);
    const sw = use.find((m) => col('swell_wave_height', m)?.[i] > 0);
    return {
      t, models: got.length,
      h: median(hs), hLo: Math.min(...hs), hHi: Math.max(...hs),
      period: median(got.map((m) => col('wave_period', m)[i])),
      dir: medianDir(got.map((m) => col('wave_direction', m)[i]).filter((v) => v != null)),
      swell: sw ? { h: col('swell_wave_height', sw)[i], period: col('swell_wave_period', sw)[i], dir: col('swell_wave_direction', sw)[i] } : null,
    };
  });
}

export async function fetchForecast(spot) {
  const at = `latitude=${spot.sea[0]}&longitude=${spot.sea[1]}`;
  const parts = { s1: 'swell_wave', s2: 'secondary_swell_wave', s3: 'wind_wave' };
  const vars = 'wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_period,swell_wave_direction';
  const extra = Object.values(parts).flatMap((n) => [`${n}_height`, `${n}_period`, `${n}_direction`]);
  const [marine, wx, sst] = await Promise.all([
    getJSON(`${MARINE}?${at}&hourly=${vars}&models=${MODELS.join(',')}&forecast_days=16&timezone=auto`),
    getJSON(`${WEATHER}?latitude=${spot.lat}&longitude=${spot.lon}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,weather_code&forecast_days=16&timezone=auto`),
    getJSON(`${MARINE}?${at}&hourly=sea_surface_temperature,sea_level_height_msl,${extra}&forecast_days=16&timezone=auto`).catch(() => null),
  ]);
  const byTime = new Map(wx.hourly.time.map((t, i) => [t, i]));
  const sIdx = new Map((sst?.hourly.time || []).map((t, i) => [t, i]));
  const hours = mergeMarine(marine).map((o) => {
    const i = byTime.get(o.t), j = sIdx.get(o.t), W = wx.hourly;
    // the separate swells all come from one model, so they add up consistently
    const swells = {};
    for (const [key, n] of Object.entries(parts)) {
      const H = sst?.hourly, h = H?.[`${n}_height`]?.[j], period = H?.[`${n}_period`]?.[j], dir = H?.[`${n}_direction`]?.[j];
      if (h > 0.05 && period > 0 && dir != null) swells[key] = { h, period, dir };
    }
    return {
      ...o, swells,
      wind: W.wind_speed_10m[i] ?? null, windDir: W.wind_direction_10m[i] ?? null, gust: W.wind_gusts_10m[i] ?? null,
      air: W.temperature_2m[i] ?? null, code: W.weather_code[i] ?? null,
      water: sst?.hourly.sea_surface_temperature[j] ?? null, level: sst?.hourly.sea_level_height_msl[j] ?? null,
    };
  });
  return { at: Date.now(), tz: marine.timezone, hours };
}

export async function fetchTides(spot, from, to) {
  if (!spot.tide) return null;
  const c = (d) => d.replaceAll('-', '');
  const j = await getJSON(`${NOAA}?product=predictions&application=surf-web&begin_date=${c(from)}&end_date=${c(to)}&datum=MLLW&station=${spot.tide}&time_zone=lst_ldt&units=english&interval=hilo&format=json`);
  if (!j.predictions) throw new Error(j.error?.message || 'no tide data');
  return j.predictions.map((p) => ({ t: p.t, v: +p.v, type: p.type }));
}

// Without a NOAA station: turning points of the model sea level (forecast days only).
export function tidesFromLevel(hours) {
  const out = [];
  for (let i = 1; i < hours.length - 1; i++) {
    const [a, b, c] = [hours[i - 1].level, hours[i].level, hours[i + 1].level];
    if (a == null || b == null || c == null) continue;
    if (b >= a && b > c) out.push({ t: hours[i].t.replace('T', ' '), v: b * 3.28084, type: 'H' });
    if (b <= a && b < c) out.push({ t: hours[i].t.replace('T', ' '), v: b * 3.28084, type: 'L' });
  }
  return out;
}

export async function fetchAlerts(spot) {
  const j = await getJSON(`https://api.weather.gov/alerts/active?point=${spot.lat},${spot.lon}`);
  return j.features.map((f) => f.properties)
    .filter((p) => /surf|rip|coastal|beach|tsunami|gale|storm|hurricane/i.test(p.event))
    .map((p) => ({ event: p.event, headline: p.headline, text: p.description, ends: p.ends }));
}

// ---- one row per day for 90 days
export function hourQuality(o, spot) { return o.h == null ? null : quality(o, spot); }

export function bestWindow(hours, spot, light) {
  const day = hours.filter((o) => o.h != null && hourOf(o.t) >= light.first && hourOf(o.t) <= light.last - 0.5);
  if (day.length < 3) return null;
  let best = null;
  for (let i = 0; i + 3 <= day.length; i++) {
    const q = (hourQuality(day[i], spot) + hourQuality(day[i + 1], spot) + hourQuality(day[i + 2], spot)) / 3;
    if (!best || q > best.q) best = { q, from: hourOf(day[i].t), to: hourOf(day[i + 2].t) + 1 };
  }
  return best;
}

export const FIRM = 8; // days shown as a plain forecast; after that it is eased toward the usual value

export function buildDays({ spot, forecast, clim, today, n = 90 }) {
  const byDay = new Map();
  for (const o of forecast?.hours || []) {
    const d = o.t.slice(0, 10);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(o);
  }
  const tz = forecast?.tz || spot.tz;
  return Array.from({ length: n }, (_, k) => {
    const date = addDays(today, k);
    const usual = clim ? typical(clim, spot, date) : null;
    const hours = (byDay.get(date) || []).filter((o) => o.h != null);
    const light = sun(date, spot.lat, spot.lon, tz);
    const best = bestWindow(hours, spot, light);
    if (!best) return { date, k, kind: usual ? 'usual' : 'none', usual, light };
    const lit = hours.filter((o) => hourOf(o.t) >= light.first && hourOf(o.t) <= light.last);
    const fts = lit.map((o) => surfFt(o.h, o.period, o.dir, spot));
    let ft = median(fts);
    let lo = median(lit.map((o) => surfFt(o.hLo, o.period, o.dir, spot)));
    let hi = median(lit.map((o) => surfFt(o.hHi, o.period, o.dir, spot)));
    if (k > FIRM && usual) {
      const w = Math.max(0.5, 1 - (k - FIRM) / 12);
      ft = w * ft + (1 - w) * usual.mid;
      lo = Math.min(ft, w * lo + (1 - w) * usual.lo);
      hi = Math.max(ft, w * hi + (1 - w) * usual.hi);
    }
    return { date, k, kind: k > FIRM ? 'loose' : 'forecast', ft, lo, hi, q: best.q, best, usual, light };
  });
}
export const daysLeft = (days, date) => daysBetween(days[0].date, date);
