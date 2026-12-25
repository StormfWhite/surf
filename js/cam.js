// The embedded live stream. If it cannot show live video, a link to the owner's page takes its place.
import { esc } from './state.js';

const ORIGIN = 'https://www.youtube-nocookie.com';

// reads what the player posts back; true once there is nothing live to watch
export function dead(msg, seen) {
  const info = msg.info || {};
  if (info.videoData && 'isLive' in info.videoData) seen.live = info.videoData.isLive;
  if (msg.event === 'onError' || info.videoData?.isPlayable === false) return true;
  // playing, but a finished recording: old waves must not pass for today's
  return info.playerState === 1 && seen.live === false;
}

export function player(box, spot) {
  const link = () => {
    box.innerHTML = `<p><a class="btn plain wide" href="${esc(spot.ytMore)}" target="_blank" rel="noopener">📷 Watch on the cam owner’s page ↗</a></p><p class="sub">${esc(spot.ytName)}</p>`;
  };
  if (!navigator.onLine) return link();
  box.innerHTML = `<iframe src="${ORIGIN}/embed/${esc(spot.yt)}?playsinline=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(location.origin)}" title="Live cam" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
    <p class="sub">${esc(spot.ytName)}</p>`;
  const frame = box.querySelector('iframe'), seen = {};
  let heard = false;
  const stop = () => removeEventListener('message', hear);
  const give = () => { stop(); link(); };
  function hear(e) {
    if (!frame.isConnected) return stop(); // another spot is on screen
    if (e.source !== frame.contentWindow || e.origin !== ORIGIN) return;
    heard = true;
    try { if (dead(JSON.parse(e.data), seen)) give(); } catch { /* not the player talking */ }
  }
  addEventListener('message', hear);
  frame.addEventListener('load', () => {
    const say = (m) => frame.contentWindow?.postMessage(JSON.stringify({ ...m, id: 1, channel: 'widget' }), ORIGIN);
    say({ event: 'listening' });
    say({ event: 'command', func: 'addEventListener', args: ['onError'] });
    // a frame that loads but never speaks is an error page
    setTimeout(() => { if (frame.isConnected && !heard) give(); }, 10000);
  });
}
