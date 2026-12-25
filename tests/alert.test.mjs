import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, weekendWindows, saturdayOf, inSendWindow } from '../js/alert-rule.js';
import { addDays } from '../js/score.js';

const spot = { name: 'Rockaway', lat: 40.58, lon: -73.81, facing: 170, tz: 'America/New_York' };
const good = { h: 1, period: 10, dir: 170, wind: 8, windDir: 350 };
const flat = { h: 0.15, period: 5, dir: 170, wind: 30, windDir: 170 };
// hourly forecast from a date; `pick(date, hour)` says which conditions
const make = (from, pick, days = 5) => [{ spot, hours: Array.from({ length: days }, (_, d) => Array.from({ length: 24 }, (_, h) => {
  const date = addDays(from, d);
  return { t: `${date}T${String(h).padStart(2, '0')}:00`, ...pick(date, h) };
})).flat() }];

const THU = '2026-12-31T09:00', SAT = '2027-01-02';
const goodSat = make('2026-12-31', (d) => (d === SAT ? good : flat));
const allFlat = make('2026-12-31', () => flat);

test('weekend and sending hours', () => {
  assert.equal(saturdayOf('2026-12-31'), SAT);
  assert.equal(saturdayOf('2027-01-03'), SAT);
  assert.ok(inSendWindow(THU));
  assert.ok(!inSendWindow('2026-12-31T07:59') && !inSendWindow('2026-12-31T20:00') && !inSendWindow('2026-12-30T12:00'));
});

test('surfable means three daylight hours in a row', () => {
  const [w] = weekendWindows(goodSat, THU);
  assert.equal(w.date, SAT);
  assert.ok(w.from >= 6 && w.to <= 18 && w.to - w.from >= 3);
  assert.equal(weekendWindows(make('2026-12-31', (d, h) => (d === SAT && h >= 10 && h < 12 ? good : flat)), THU).length, 0);
  assert.equal(weekendWindows(make('2026-12-31', (d, h) => (d === SAT && h < 6 ? good : flat)), THU).length, 0, 'darkness does not count');
});

test('one alert on Thursday, not repeated', () => {
  const a = decide({ now: THU, forecasts: goodSat, state: {} });
  assert.match(a.message.body, /^Saturday .*Rockaway: .* ft, /);
  assert.equal(decide({ now: '2026-12-31T15:00', forecasts: goodSat, state: a.state }).message, null);
});

test('flat week stays silent, then speaks once if it turns good', () => {
  const a = decide({ now: THU, forecasts: allFlat, state: {} });
  assert.equal(a.message, null);
  const b = decide({ now: '2027-01-01T09:00', forecasts: goodSat, state: a.state });
  assert.match(b.message.title, /turned/);
  assert.equal(decide({ now: '2027-01-01T12:00', forecasts: allFlat, state: b.state }).message, null, 'never a third message');
});

test('an announced weekend that falls apart is called off once', () => {
  const a = decide({ now: THU, forecasts: goodSat, state: {} });
  const b = decide({ now: '2027-01-01T09:00', forecasts: allFlat, state: a.state });
  assert.match(b.message.title, /off/);
  assert.equal(decide({ now: '2027-01-01T12:00', forecasts: allFlat, state: b.state }).message, null);
});

test('a session that has already happened is not called off', () => {
  const a = decide({ now: THU, forecasts: goodSat, state: {} });
  assert.equal(decide({ now: '2027-01-02T18:00', forecasts: allFlat, state: a.state }).message, null);
});

test('a new weekend starts over, across the March clock change', () => {
  const f = make('2027-03-11', (d) => (d === '2027-03-14' ? good : flat));
  const a = decide({ now: '2027-03-11T08:00', forecasts: f, state: { weekend: '2027-03-06', status: 'done', days: [] } });
  assert.match(a.message.body, /^Sunday/);
});

test('the offline copy lists every script, so a new file cannot be forgotten', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const root = new URL('..', import.meta.url);
  const sw = readFileSync(new URL('sw.js', root), 'utf8');
  const files = readdirSync(new URL('js', root), { recursive: true }).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 10);
  for (const f of files) assert.ok(sw.includes(`'js/${f}'`), `sw.js is missing js/${f}`);
});

test('the nearest beach is named first unless another is clearly better; the rest are listed', () => {
  const at = (name, pick) => ({ spot: { ...spot, name }, hours: make('2026-12-31', (d, h) => (d === SAT ? pick : flat))[0].hours });
  const [same] = weekendWindows([at('Near', good), at('Far', good)], THU);
  assert.equal(same.spot, 'Near');
  assert.deepEqual(same.also, ['Far']);
  const [better] = weekendWindows([at('Near', { ...good, period: 8, wind: 22 }), at('Far', good)], THU);
  assert.equal(better.spot, 'Far');
});
