// Everything shown with a unit goes through here.
import { heightRange, FT, KT, compass } from './score.js';
import { store } from './state.js';

export const DEFAULTS = { height: 'ft', wind: 'kt', temp: 'F' };
export const units = () => ({ ...DEFAULTS, ...store.get('units', {}) });
export const setUnit = (k, v) => store.set('units', { ...units(), [k]: v });

export function range(ft) {
  if (units().height === 'ft' || ft == null) return heightRange(ft);
  if (ft < 0.8) return 'flat';
  const lo = Math.max(0.3, (ft * 0.85) / FT), hi = Math.max(lo + 0.2, (ft * 1.15) / FT);
  return `${lo.toFixed(1)}–${hi.toFixed(1)}`;
}
export const hUnit = () => units().height;
const fixed = (v, d) => v.toFixed(d).replace(/^-(?=0(\.0+)?$)/, ''); // no "-0.0"
export const fromFt = (ft, d = 1) => (ft == null ? '–' : fixed(units().height === 'ft' ? ft : ft / FT, d));
export const fromM = (m, d = 1) => (m == null ? '–' : fixed(units().height === 'ft' ? m * FT : m, d));
export const tide = (ft) => (ft == null ? '–' : `${fromFt(ft)} ${hUnit()}`);
export const windVal = (kmh) => Math.round(kmh * { kt: KT, mph: 0.621371, 'km/h': 1 }[units().wind]);
export const windUnit = () => units().wind;
export const wind = (kmh, dir) => (kmh == null ? '–' : `${windVal(kmh)} ${windUnit()}${dir == null ? '' : ' ' + compass(dir)}`);
export const temp = (c) => (c == null ? '–' : `${Math.round(units().temp === 'F' ? c * 1.8 + 32 : c)}°`);

export const clock = (h) => { const H = ((Math.floor(h) % 24) + 24) % 24; return `${H % 12 || 12}${H < 12 ? 'a' : 'p'}`; };
export const clockMin = (h) => { const t = Math.round(h * 60); return `${Math.floor(t / 60) % 12 || 12}:${String(t % 60).padStart(2, '0')}${t < 720 ? 'a' : 'p'}`; };
export const dayName = (date, opts = { weekday: 'short' }) => new Date(date + 'T12:00Z').toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
export const ago = (iso) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 90 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
