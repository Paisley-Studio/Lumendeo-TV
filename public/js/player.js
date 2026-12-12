// The film player: custom controls over a <video>. Always dark.
// Source handling is isolated in attachSource() so HLS can be added later
// without touching the controls.
const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
};
export const formatTime = fmt;
const ic = (n, cls = '') => `<svg class="icon ${cls}" aria-hidden="true"><use href="/img/icons.svg#${n}"/></svg>`;
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export function attachSource(video, url) {
  // MP4 today. For HLS later: if (/\.m3u8/.test(url) && !video.canPlayType('application/vnd.apple.mpegurl')) load hls.js here.
  video.src = url;
}

export function createPlayer(root, { title, poster, onEvent = () => {} }) {
  root.innerHTML = `<video playsinline preload="metadata" ${poster ? `poster="${poster}"` : ''}></video>
  <div class="player-ui">
    <div class="player-top"><h1>${title}</h1><a class="pbtn" href="/" aria-label="Close">${ic('close')}</a></div>
    <div class="player-center"><button class="big" type="button" data-big aria-label="Play">${ic('play', 'icon--fill')}</button></div>
    <div class="player-bar">
      <div class="scrub" role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0" aria-valuetext="0:00">
        <div class="scrub-track"><div class="scrub-buf"></div><div class="scrub-fill"></div></div><div class="scrub-knob"></div></div>
      <div class="player-row">
        <button class="pbtn" type="button" data-play aria-label="Play">${ic('play', 'icon--fill')}</button>
        <button class="pbtn" type="button" data-back aria-label="Back 10 seconds">${ic('back10')}</button>
        <button class="pbtn" type="button" data-fwd aria-label="Forward 10 seconds">${ic('fwd10')}</button>
        <button class="pbtn" type="button" data-mute aria-label="Mute">${ic('volume')}</button>
        <span class="time" aria-live="off"><span data-cur>0:00</span> / <span data-dur>0:00</span></span>
        <span class="spacer"></span>
        <button class="pbtn" type="button" data-speed aria-haspopup="menu" aria-label="Playback speed, 1×">1×</button>
        <button class="pbtn" type="button" data-fs aria-label="Full screen">${ic('fullscreen')}</button>
      </div>
    </div>
  </div>`;
  const v = root.querySelector('video');
  const $ = (s) => root.querySelector(s);
  const scrub = $('.scrub'), fill = $('.scrub-fill'), buf = $('.scrub-buf'), knob = $('.scrub-knob');
  const playBtn = $('[data-play]'), big = $('[data-big]'), cur = $('[data-cur]'), dur = $('[data-dur]');
  let idleTimer, dragging = false, toastTimer;

  const toast = (msg) => {
    let el = root.querySelector('.player-toast');
    if (!el) { el = document.createElement('div'); el.className = 'player-toast'; el.setAttribute('role', 'status'); root.append(el); }
    el.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), 900);
  };
  const setPlayIcon = () => {
    const playing = !v.paused;
    playBtn.innerHTML = ic(playing ? 'pause' : 'play', 'icon--fill');
    playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    big.hidden = playing;
  };
  const draw = () => {
    const d = v.duration || 0, t = v.currentTime || 0;
    const pct = d ? (t / d) * 100 : 0;
    fill.style.width = `${pct}%`;
    knob.style.left = `${pct}%`;
    cur.textContent = fmt(t);
    scrub.setAttribute('aria-valuenow', String(Math.floor(t)));
    scrub.setAttribute('aria-valuetext', `${fmt(t)} of ${fmt(d)}`);
    if (v.buffered.length && d) buf.style.width = `${(v.buffered.end(v.buffered.length - 1) / d) * 100}%`;
  };
  const toggle = () => (v.paused ? v.play().catch(() => {}) : v.pause());
  const seekBy = (s) => { v.currentTime = Math.max(0, Math.min((v.duration || 0) - 1, v.currentTime + s)); toast(`${s > 0 ? '+' : '−'}${Math.abs(s)} s`); draw(); };
  const wake = () => {
    root.classList.remove('is-idle');
    clearTimeout(idleTimer);
    if (!v.paused) idleTimer = setTimeout(() => root.classList.add('is-idle'), 3000);
  };

  v.addEventListener('loadedmetadata', () => { dur.textContent = fmt(v.duration); scrub.setAttribute('aria-valuemax', String(Math.floor(v.duration))); draw(); });
  v.addEventListener('timeupdate', () => { if (!dragging) draw(); });
  v.addEventListener('progress', draw);
  v.addEventListener('play', () => { setPlayIcon(); wake(); onEvent('play'); });
  v.addEventListener('pause', () => { setPlayIcon(); wake(); onEvent('pause'); });
  v.addEventListener('ended', () => onEvent('finish'));
  v.addEventListener('waiting', () => onEvent('stall'));
  v.addEventListener('playing', () => onEvent('playing'));
  v.addEventListener('error', () => onEvent('error', v.error));
  playBtn.addEventListener('click', toggle);
  big.addEventListener('click', toggle);
  v.addEventListener('click', toggle);
  $('[data-back]').addEventListener('click', () => seekBy(-10));
  $('[data-fwd]').addEventListener('click', () => seekBy(10));
  const mute = $('[data-mute]');
  mute.addEventListener('click', () => { v.muted = !v.muted; mute.innerHTML = ic(v.muted ? 'mute' : 'volume'); mute.setAttribute('aria-label', v.muted ? 'Unmute' : 'Mute'); });

  // Speed menu
  const speedBtn = $('[data-speed]');
  speedBtn.addEventListener('click', () => {
    let menu = root.querySelector('.speed-menu');
    if (menu) { menu.remove(); return; }
    menu = document.createElement('div');
    menu.className = 'popover speed-menu';
    menu.setAttribute('role', 'menu');
    menu.style.cssText = 'position:absolute;right:1rem;bottom:5.5rem;display:grid';
    menu.innerHTML = SPEEDS.map((s) => `<button class="row" type="button" role="menuitemradio" aria-checked="${v.playbackRate === s}" data-rate="${s}">${s}×${ic('check', 'check-mark')}</button>`).join('');
    root.append(menu);
    menu.querySelector('[aria-checked="true"]')?.focus();
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rate]');
      if (!b) return;
      v.playbackRate = Number(b.dataset.rate);
      speedBtn.textContent = `${b.dataset.rate}×`;
      speedBtn.setAttribute('aria-label', `Playback speed, ${b.dataset.rate}×`);
      menu.remove();
      speedBtn.focus();
    });
    menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { menu.remove(); speedBtn.focus(); } });
  });

  // Fullscreen, with landscape lock where the browser allows it.
  const fsBtn = $('[data-fs]');
  const inFs = () => !!document.fullscreenElement;
  fsBtn.addEventListener('click', async () => {
    try {
      if (inFs()) { await document.exitFullscreen(); return; }
      if (root.requestFullscreen) {
        await root.requestFullscreen({ navigationUI: 'hide' });
        await screen.orientation?.lock?.('landscape').catch(() => {});
      } else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen(); // iPhone
    } catch { /* not allowed */ }
  });
  document.addEventListener('fullscreenchange', () => {
    fsBtn.innerHTML = ic(inFs() ? 'fullscreen-exit' : 'fullscreen');
    fsBtn.setAttribute('aria-label', inFs() ? 'Exit full screen' : 'Full screen');
    if (!inFs()) screen.orientation?.unlock?.();
  });

  // Scrubbing with pointer and keyboard.
  const seekTo = (clientX) => {
    const r = scrub.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    if (v.duration) v.currentTime = p * v.duration;
    draw();
  };
  scrub.addEventListener('pointerdown', (e) => { dragging = true; scrub.setPointerCapture(e.pointerId); seekTo(e.clientX); });
  scrub.addEventListener('pointermove', (e) => { if (dragging) seekTo(e.clientX); });
  scrub.addEventListener('pointerup', () => { dragging = false; });
  scrub.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { seekBy(-10); e.preventDefault(); e.stopPropagation(); }
    if (e.key === 'ArrowRight') { seekBy(10); e.preventDefault(); e.stopPropagation(); }
    if (e.key === 'Home') { v.currentTime = 0; e.preventDefault(); }
    if (e.key === 'End') { v.currentTime = Math.max(0, v.duration - 5); e.preventDefault(); }
  });

  // Keyboard anywhere on the page.
  addEventListener('keydown', (e) => {
    if (!v.isConnected) return; // this player was closed
    if (e.target.closest('input, textarea, select, [role=menu], dialog')) return;
    const k = e.key.toLowerCase();
    if ((k === ' ' && !e.target.closest('button, a')) || k === 'k') { toggle(); e.preventDefault(); }
    else if (k === 'arrowleft' || k === 'j') { seekBy(-10); e.preventDefault(); }
    else if (k === 'arrowright' || k === 'l') { seekBy(10); e.preventDefault(); }
    else if (k === 'f') fsBtn.click();
    else if (k === 'm') mute.click();
    else if (k === 'arrowup') { v.volume = Math.min(1, v.volume + 0.1); toast(`Volume ${Math.round(v.volume * 100)}%`); e.preventDefault(); }
    else if (k === 'arrowdown') { v.volume = Math.max(0, v.volume - 0.1); toast(`Volume ${Math.round(v.volume * 100)}%`); e.preventDefault(); }
    else if (e.key === '>' || e.key === '<') {
      const i = SPEEDS.indexOf(v.playbackRate) + (e.key === '>' ? 1 : -1);
      if (SPEEDS[i]) { v.playbackRate = SPEEDS[i]; speedBtn.textContent = `${SPEEDS[i]}×`; toast(`${SPEEDS[i]}×`); }
    }
    wake();
  });
  root.addEventListener('pointermove', wake, { passive: true });
  root.addEventListener('touchstart', wake, { passive: true });

  return {
    video: v,
    load(url, startAt = 0) {
      attachSource(v, url);
      if (startAt > 0) v.addEventListener('loadedmetadata', () => { v.currentTime = startAt; }, { once: true });
    },
    // Swap to a fresh link and continue from the same second.
    async reload(url) {
      const at = v.currentTime, wasPlaying = !v.paused || v.error;
      attachSource(v, url);
      await new Promise((res) => v.addEventListener('loadedmetadata', res, { once: true }));
      v.currentTime = at;
      if (wasPlaying) v.play().catch(() => {});
    },
    play: () => v.play(),
    toast,
  };
}
