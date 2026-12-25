#!/usr/bin/env node
// Checks the NYC weekend and sends a web push if the rule says so.
//   node tools/alerts.mjs <state.json> [--dry] [--test] [--now=2026-12-31T09:00]
// Sending needs VAPID_PRIVATE and PUSH_SUBS (JSON list of subscriptions) in the environment.
import { readFileSync, writeFileSync } from 'node:fs';
import { fetchForecast } from '../js/data.js';
import { decide, weekendWindows, inSendWindow, SPOTS } from '../js/alert-rule.js';
import { nowLocal } from '../js/score.js';
import { VAPID_PUBLIC } from '../js/vapid.js';

const [stateFile, ...flags] = process.argv.slice(2);
const has = (f) => flags.includes(f);
const now = flags.find((f) => f.startsWith('--now='))?.slice(6) || nowLocal('America/New_York');

async function send(message) {
  const subs = JSON.parse(process.env.PUSH_SUBS || '[]');
  if (!subs.length) { console.log('no phones have turned alerts on yet'); return false; }
  const { default: webpush } = await import('web-push');
  webpush.setVapidDetails('https://stormfwhite.github.io', VAPID_PUBLIC, process.env.VAPID_PRIVATE);
  let ok = 0;
  for (const [i, sub] of subs.entries()) {
    try { await webpush.sendNotification(sub, JSON.stringify(message), { TTL: 24 * 3600 }); ok++; }
    // the log is public: say which entry failed, never its address
    catch (e) { console.error(`phone ${i + 1}: push refused (${e.statusCode})${[404, 410].includes(e.statusCode) ? ', it needs to send a new code' : ''}`); process.exitCode = 1; }
  }
  console.log(`sent to ${ok} of ${subs.length}`);
  return ok > 0;
}

if (has('--test')) {
  await send({ title: 'Surf alerts are on 🌊', body: 'You will hear from me on Thursdays when the weekend looks surfable.', tag: 'test' });
} else {
  let state = {};
  try { state = JSON.parse(readFileSync(stateFile, 'utf8')); } catch { /* first run */ }
  if (!has('--dry') && !inSendWindow(now)) { console.log(now, 'outside Thursday–Saturday 8am–8pm, nothing to do'); process.exit(0); }
  const spots = JSON.parse(readFileSync(new URL('../spots.json', import.meta.url)));
  // any spot failing fails the run: half a picture must not call a weekend flat
  const forecasts = await Promise.all(SPOTS.map(async (id) => {
    const spot = spots.find((s) => s.id === id);
    return { spot, hours: (await fetchForecast(spot)).hours };
  }));
  const out = decide({ now, forecasts, state });
  if (has('--dry')) {
    console.log(now, 'weekend windows:', weekendWindows(forecasts, now), '\nwould send:', out.message);
  } else if (!out.message || await send(out.message)) {
    writeFileSync(stateFile, JSON.stringify(out.state) + '\n'); // only remembered once it was delivered
  }
}
