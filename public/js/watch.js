// The film player, started in place on the one page: get a signed link from the Worker (after its entitlement check),
// play, send a heartbeat once a minute, and keep the resume position.
// Every tracking call is fire-and-forget: if they all fail, the film keeps playing.
import { api, t, esc, icon, owned } from './api.js';
import { currentUser, ensureUser } from './auth.js';
import { createPlayer, formatTime } from './player.js';
import { visitorId } from './track.js';

export function startWatch(root, film, { onLocked = () => {} } = {}) {
const POS_KEY = `ld-pos-${film?.id}`;
let session = null, player, beatTimer, refreshTimer;
let watched = 0, lastT = null, stalls = 0, ttff = null, playAsked = 0, sentFinish = false, errors = 0;

function message(title, body, actions = '') {
  root.innerHTML = `<div class="player-message"><div><h1>${esc(title)}</h1>${body ? `<p>${esc(body)}</p>` : ''}<div class="hero-actions" style="justify-content:center">${actions}</div></div></div>`;
  root.querySelectorAll('[data-reload]').forEach((b) => b.addEventListener('click', () => location.reload()));
}

async function getLink(sessionId) {
  const q = new URLSearchParams({ vid: visitorId() });
  if (sessionId) q.set('session', sessionId);
  return api(`/api/play/${encodeURIComponent(film.id)}?${q}`, { auth: true });
}

async function token() {
  try { return await (await currentUser())?.getIdToken(); } catch { return null; }
}

// Heartbeat: position, seconds actually watched since the last beat, stalls, time to first frame.
async function beat(event = 'beat', useBeacon = false) {
  if (!session) return;
  const v = player?.video;
  const body = { event, pos: Math.floor(v?.currentTime || 0), watched: Math.round(watched), stalls, ttff, dur: Math.floor(v?.duration || 0) };
  watched = 0; stalls = 0;
  try { localStorage.setItem(POS_KEY, String(body.pos)); } catch {}
  try {
    const tok = await token();
    if (!tok) return;
    const url = `/api/sessions/${encodeURIComponent(session.sessionId)}/beat`;
    if (useBeacon && navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([JSON.stringify({ ...body, token: tok })], { type: 'application/json' }));
    } else {
      const r = await api(url, { method: 'POST', auth: true, body });
      if (r?.stop === 'stream-limit') { player.video.pause(); message(t('watch.limit', { count: r.limit }), ''); }
    }
  } catch { /* never interrupt playback */ }
}

function onEvent(type, err) {
  const v = player.video;
  if (type === 'play') { if (!ttff) playAsked = performance.now(); clearInterval(beatTimer); beatTimer = setInterval(() => beat(), 60000); }
  if (type === 'playing' && ttff === null && playAsked) { ttff = Math.round(performance.now() - playAsked); beat('start'); }
  if (type === 'pause') { clearInterval(beatTimer); if (!v.ended) beat('pause'); }
  if (type === 'stall' && ttff !== null) stalls++;
  if (type === 'finish' && !sentFinish) { sentFinish = true; clearInterval(beatTimer); beat('finish'); try { localStorage.removeItem(POS_KEY); } catch {} }
  if (type === 'error') onError(err);
}

// A link that expired mid-film is replaced and playback continues from the same second.
async function onError(err) {
  if (++errors > 4) {
    message(t('watch.error'), '', `<button class="btn" type="button" data-reload>${icon('refresh')}Try again</button>`);
    beat('error');
    return;
  }
  try {
    const next = await getLink(session?.sessionId);
    session = { ...session, ...next };
    await player.reload(next.url);
    scheduleRefresh();
  } catch (e) { handleError(e); }
}

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  const ms = Math.max(60000, (session.expiresAt || Date.now() + 6 * 3600e3) - Date.now() - 10 * 60000);
  refreshTimer = setTimeout(async () => {
    try {
      const next = await getLink(session.sessionId);
      session = { ...session, ...next };
      if (player.video.paused) await player.reload(next.url); // swap quietly while paused
      scheduleRefresh();
    } catch { /* the error handler will fetch one if needed */ }
  }, ms);
}

function handleError(e) {
  const back = `<a class="btn" href="/">${icon('arrow-left')}${esc(film.title)}</a>`;
  if (e.code === 'not-entitled') { owned.remove(film.id); return onLocked(); }
  if (e.code === 'expired') return message(film.title, t('watch.expired'), back);
  if (e.code === 'stream-limit') return message(film.title, t('watch.limit', { count: e.data?.limit ?? 2 }), `<button class="btn" type="button" data-reload>${icon('refresh')}Try again</button>`);
  if (e.code === 'blocked') return message(film.title, t('watch.blocked'));
  if (e.code === 'film-unavailable') return message(film.title, t('film.unavailable'));
  return message(film.title, t('watch.error'), `<button class="btn" type="button" data-reload>${icon('refresh')}Try again</button>`);
}

async function start() {
  if (!film) return message(t('film.unavailable'), '');
  let user = await currentUser().catch(() => null);
  if (!user) user = await ensureUser().catch(() => null);
  if (!user) return message(film.title, t('watch.error'));
  try {
    session = await getLink();
  } catch (e) { return handleError(e); }
  owned.add(film.id);
  player = createPlayer(root, { title: esc(film.title), poster: film.poster?.['1600'] ? esc(film.poster['1600']) : '', onEvent });
  const v = player.video;
  v.addEventListener('timeupdate', () => {
    const now = v.currentTime;
    if (lastT !== null && !v.paused && !v.seeking) { const d = now - lastT; if (d > 0 && d < 2) watched += d; }
    lastT = now;
  });
  v.addEventListener('seeking', () => { lastT = null; });
  const local = Number(localStorage.getItem(POS_KEY) || 0);
  const resumeAt = Math.max(session.resumeAt || 0, local);
  scheduleRefresh();
  if (resumeAt > 30 && (!film.runtimeMinutes || resumeAt < film.runtimeMinutes * 60 - 60)) {
    player.load(session.url, 0);
    const box = document.createElement('div');
    box.className = 'player-message';
    box.style.background = 'var(--scrim)';
    box.innerHTML = `<div><h1>${esc(film.title)}</h1><div class="hero-actions" style="justify-content:center">
      <button class="btn" type="button" data-resume>${icon('play', 'icon--fill')}${esc(t('watch.resume', { time: formatTime(resumeAt) }))}</button>
      <button class="btn btn--quiet" type="button" data-over style="--btn-fg:var(--player-text)">${esc(t('watch.startOver'))}</button></div></div>`;
    root.append(box);
    box.querySelector('[data-resume]').focus();
    box.querySelector('[data-resume]').addEventListener('click', () => { v.currentTime = resumeAt; box.remove(); v.play().catch(() => {}); });
    box.querySelector('[data-over]').addEventListener('click', () => { v.currentTime = 0; box.remove(); v.play().catch(() => {}); });
  } else {
    player.load(session.url, 0);
    v.play().catch(() => {});
  }
  addEventListener('pagehide', () => beat('leave', true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && !v.paused) beat('beat', true); });
}

return start();
}
