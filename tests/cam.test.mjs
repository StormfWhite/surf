import test from 'node:test';
import assert from 'node:assert/strict';
import { dead } from '../js/cam.js';

const data = (videoData, playerState) => ({ event: 'infoDelivery', info: { videoData, playerState } });

test('a live stream stays; removed, blocked and finished ones give way to the link', () => {
  const live = {};
  assert.equal(dead(data({ isPlayable: true, isLive: false }, 5), live), false); // not started: unknown yet
  assert.equal(dead(data({ isLive: true }, -1), live), false);
  assert.equal(dead(data(undefined, 1), live), false);
  assert.equal(dead(data({ isPlayable: false }, -1), {}), true);
  assert.equal(dead({ event: 'onError', info: 150 }, {}), true);
  const old = {};
  assert.equal(dead(data({ isPlayable: true, isLive: false }, 5), old), false);
  assert.equal(dead(data(undefined, 1), old), true);
});
