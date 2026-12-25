import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/score.js';
import { mergeMarine, buildDays, medianDir } from '../js/data.js';
import { facingFromCoast, packClimate } from '../js/newspot.js';

const spot = { lat: 40.58, lon: -73.81, facing: 170, tz: 'America/New_York' };

test('breaking height grows with size and period, shrinks off-angle', () => {
  const a = S.surfFt(1, 8, 170, spot);
  assert.ok(a > 3 && a < 4.5, a);
  assert.ok(S.surfFt(2, 8, 170, spot) > a && S.surfFt(1, 14, 170, spot) > a);
  assert.ok(S.surfFt(1, 8, 350, spot) < a * 0.35);
  assert.equal(S.surfFt(null, 8, 170, spot), null);
});

test('swell window overrides the default angle', () => {
  const rincon = { facing: 200, window: [230, 300] };
  assert.equal(S.dirFactor(270, rincon), 1);
  assert.ok(S.dirFactor(150, rincon) < 0.4);
});

test('wind is named from where it blows against the beach', () => {
  assert.equal(S.windType(30, 350, 170), 'offshore');
  assert.equal(S.windType(30, 170, 170), 'onshore');
  assert.equal(S.windType(30, 260, 170), 'cross');
  assert.equal(S.windType(5, 170, 170), 'glassy');
});

test('clean long-period swell rates high, onshore chop very poor', () => {
  assert.equal(S.gradeLabel(S.quality({ h: 1.2, period: 12, dir: 170, wind: 12, windDir: 350 }, spot)), 'Good');
  assert.equal(S.gradeLabel(S.quality({ h: 1.2, period: 6, dir: 170, wind: 35, windDir: 170 }, spot)), 'Very poor');
});

test('seven levels, with words for size, suit and power', () => {
  assert.deepEqual([0, 0.2, 0.35, 0.45, 0.6, 0.8, 1].map(S.grade), ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7']);
  assert.equal(S.grade(null), null);
  assert.equal(S.bodyHeight(3.5), 'waist to chest');
  assert.match(S.wetsuit(45), /5\/4/);
  assert.ok(Math.abs(S.wavePower(1, 10) - 4.9) < 1e-9);
});

test('direction median wraps through north', () => {
  const m = medianDir([350, 10]);
  assert.ok(m < 1 || m > 359, m);
});

test('an all-zero model counts as missing', () => {
  const H = { time: ['2026-12-24T00:00'] };
  for (const [m, h] of [['meteofrance_wave', 1], ['ecmwf_wam', 1.4], ['ncep_gfswave025', 0], ['ncep_gfswave016', 0]]) {
    H[`wave_height_${m}`] = [h]; H[`wave_period_${m}`] = [h ? 10 : 0]; H[`wave_direction_${m}`] = [h ? 270 : 0];
  }
  const [o] = mergeMarine({ hourly: H });
  assert.equal(o.models, 2);
  assert.ok(Math.abs(o.h - 1.2) < 1e-9);
});

test('dates cross month, year and the March clock change', () => {
  assert.equal(S.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(S.addDays('2027-03-13', 1), '2027-03-14');
  assert.equal(S.addDays('2027-03-13', 2), '2027-03-15');
  assert.equal(S.daysBetween('2026-12-23', '2027-03-23'), 90);
  assert.equal(S.tzOffsetHours('America/New_York', '2027-03-13'), -5);
  assert.equal(S.tzOffsetHours('America/New_York', '2027-03-15'), -4);
  assert.equal(S.nowLocal('America/Los_Angeles', new Date('2027-01-01T03:00:00Z')), '2026-12-31T19:00');
});

test('sunrise and sunset in New York', () => {
  const s = S.sun('2026-12-24', 40.58, -73.81, 'America/New_York');
  assert.ok(Math.abs(s.rise - 7.3) < 0.15 && Math.abs(s.set - 16.55) < 0.15, JSON.stringify(s));
});

test('tide curve passes through the events', () => {
  const e = [{ t: '2026-12-24 06:00', v: 5, type: 'H' }, { t: '2026-12-24 12:00', v: -1, type: 'L' }];
  assert.equal(S.tideAt(e, '2026-12-24T06:00'), 5);
  assert.ok(Math.abs(S.tideAt(e, '2026-12-24T09:00') - 2) < 1e-6);
  assert.equal(S.tideAt(e, '2026-12-24T13:00'), null);
  assert.equal(S.nextTide(e, '2026-12-24T07:00').type, 'L');
});

test('coastline with sea on the right gives the seaward bearing', () => {
  // walking east, sea on the right = south
  const way = [{ lat: 40.58, lon: -73.82 }, { lat: 40.58, lon: -73.80 }];
  assert.equal(facingFromCoast([way], 40.581, -73.81, 0.6).facing, 180);
  assert.equal(facingFromCoast([way], 40.7, -73.81, 0.6), null);
});

const clim = (() => {
  const time = Array.from({ length: 3653 }, (_, i) => S.addDays('2016-01-01', i));
  const fill = (v) => time.map(() => v);
  return packClimate({ time, wave_height_max: fill(1), wave_period_max: fill(9), wave_direction_dominant: fill(170) }, { wind_speed_10m_mean: fill(10), wind_direction_10m_dominant: fill(350) });
})();

test('usual range for a date uses every year', () => {
  const u = S.typical(clim, spot, '2027-01-02');
  assert.ok(u.n > 140, u.n);
  assert.equal(u.lo, u.hi);
  assert.equal(u.surfable, 1);
});

test('90 days: forecast, then loose, then usual', () => {
  const hours = [];
  for (let d = 0; d < 14; d++) for (let h = 0; h < 24; h++) hours.push({ t: `${S.addDays('2026-12-24', d)}T${String(h).padStart(2, '0')}:00`, h: 2, hLo: 1.5, hHi: 2.5, period: 10, dir: 170, wind: 8, windDir: 350 });
  const days = buildDays({ spot, forecast: { hours, tz: spot.tz }, clim, today: '2026-12-24' });
  assert.equal(days.length, 90);
  assert.equal(days[0].kind, 'forecast');
  assert.equal(days[10].kind, 'loose');
  assert.equal(days[40].kind, 'usual');
  assert.ok(days[13].ft < days[0].ft, 'eased toward the usual size');
  assert.ok(days[89].usual);
});

test('a sound behind a barrier island is not the surf side', () => {
  // ocean shore walking north-to-south... sea on the right: east side walks north, west side walks south
  const ocean = [{ lat: 34.20, lon: -77.800 }, { lat: 34.22, lon: -77.800 }];
  const sound = [{ lat: 34.22, lon: -77.803 }, { lat: 34.20, lon: -77.803 }];
  const mainland = [{ lat: 34.20, lon: -77.806 }, { lat: 34.22, lon: -77.806 }];
  assert.equal(facingFromCoast([ocean, sound, mainland], 34.21, -77.8028, 2.5).facing, 90);
});

test('a tiny change in wind, size or period never jumps the rating', async () => {
  const { windScore, sizeScore, periodScore } = await import('../js/score.js');
  for (let a = 0; a <= 180; a += 1) for (let kmh = 0; kmh < 80; kmh += 1) {
    assert.ok(Math.abs(windScore(kmh, a, 0) - windScore(kmh + 1, a, 0)) < 0.12, `wind speed ${kmh} at ${a}`);
    assert.ok(Math.abs(windScore(kmh, a, 0) - windScore(kmh, a + 1, 0)) < 0.05, `wind angle ${a} at ${kmh}`);
  }
  for (let x = 0; x < 20; x += 0.1) {
    assert.ok(Math.abs(sizeScore(x) - sizeScore(x + 0.1)) < 0.07, `size ${x}`);
    assert.ok(Math.abs(periodScore(x) - periodScore(x + 0.1)) < 0.02, `period ${x}`);
  }
  // offshore beats cross beats onshore at the same speed
  assert.ok(windScore(25, 180, 0) > windScore(25, 90, 0) && windScore(25, 90, 0) > windScore(25, 0, 0));
});
