// The one page. The poster fills the screen. PLAY: trailer (with Skip) → pay card → the film,
// all in the full-screen layer on top. Referral link, read more and suggestions open as pop-ups.
import { initCommon } from './common.js';
import { initSuggest } from './hero.js';
import { bootData, t, esc, icon, owned, price, api, toast } from './api.js';
import { track } from './track.js';
import { busy } from './bubble.js';
import { createPlayer } from './player.js';

initCommon();
initSuggest();

const film = bootData().film;
const rules = bootData().rules || {};
const screen = document.querySelector('[data-screen]');
track('visit', film?.id || '');

const priceText = () => (film.priceCents === 0 ? 'Free' : price(film.priceCents));

// ---------- the layer on top ----------
function openScreen(html) {
  screen.className = 'stage-screen';
  screen.innerHTML = html;
  screen.hidden = false;
  screen.querySelector('[data-close-screen]')?.addEventListener('click', closeScreen);
}
function closeScreen() {
  screen.querySelector('video')?.pause();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  try { globalThis.screen.orientation?.unlock?.(); } catch {}
  screen.hidden = true;
  screen.innerHTML = '';
  document.querySelector('[data-play-main]')?.focus();
}
// Play goes full screen straight away (it must run inside the click). Phones also turn to landscape
// where the browser allows it. A phone still held upright gets a 3-second guide to turn it sideways;
// the video plays inline under it (never Apple's own player, which would hide the guide).
function goFull() {
  if (!document.fullscreenEnabled || document.fullscreenElement) return;
  try {
    screen.requestFullscreen({ navigationUI: 'hide' })
      .then(() => globalThis.screen.orientation?.lock?.('landscape'))
      .catch(() => {});
  } catch { /* not allowed */ }
}
const upright = matchMedia('(orientation: portrait) and (pointer: coarse)');
function turnHint() {
  screen.querySelector('.turn-guide')?.remove();
  if (!upright.matches) return;
  screen.insertAdjacentHTML('beforeend', `<div class="turn-guide" role="status"><div class="turn-phone" aria-hidden="true"><span></span></div>
    <p><strong>Turn your phone sideways</strong><span>for the best view</span></p></div>`);
  const el = screen.querySelector('.turn-guide');
  const done = () => { el.classList.add('is-out'); setTimeout(() => el.remove(), 350); upright.removeEventListener('change', onTurn); };
  const onTurn = () => { if (!upright.matches) done(); };
  upright.addEventListener('change', onTurn);
  el.addEventListener('click', done);
  setTimeout(done, 3000);
}

const closeBtn = `<button class="screen-close" type="button" data-close-screen aria-label="Close">${icon('close')}</button>`;

async function pay() {
  const { openCheckout } = await import('./checkout.js');
  openCheckout(film);
}

function showPayCard() {
  openScreen(`${film.poster ? `<img class="screen-fill" src="${esc(film.poster['480'])}" alt=""><img class="screen-poster" src="${esc(film.poster['1600'])}" alt="">` : ''}${closeBtn}<div class="screen-pay"><div class="pay-card">
    <p class="pay-price">Watch full movie · ${esc(priceText())}</p>
    <h2>${esc(film.title)}</h2>
    <button class="sbtn sbtn--play" type="button" data-pay>${icon('play', 'icon--fill')}Pay now</button>
    ${rules.referrals ? `<button class="sbtn sbtn--ghost" type="button" data-referral>${icon('gift')}Get referral link</button>` : ''}
    ${film.trailerUrl ? `<button class="stage-link" type="button" data-replay>${icon('refresh')}Watch trailer again</button>` : ''}
  </div></div>`);
  screen.querySelector('[data-pay]').addEventListener('click', pay);
  screen.querySelector('[data-referral]')?.addEventListener('click', openReferral);
  screen.querySelector('[data-replay]')?.addEventListener('click', playTrailer);
}

function playTrailer() {
  track('trailer', film.id);
  openScreen(`${closeBtn}<video class="screen-video" playsinline controls autoplay preload="auto" ${film.poster ? `poster="${esc(film.poster['1600'])}"` : ''}></video>
    <button class="screen-skip" type="button" data-skip>Skip trailer ${icon('chevron-right')}</button>`);
  goFull();
  const v = screen.querySelector('video');
  turnHint();
  v.src = film.trailerUrl;
  v.play().catch(() => {});
  v.addEventListener('ended', showPayCard);
  screen.querySelector('[data-skip]').addEventListener('click', () => { v.pause(); showPayCard(); });
}

async function playFilm() {
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  openScreen('');
  screen.classList.add('player');
  goFull();
  const { startWatch } = await import('./watch.js');
  startWatch(screen, film, { onLocked: showPayCard });
  turnHint();
}

// No film of the month yet: Play shows the War Room trailer, free, in the full player.
const DEFAULT_TRAILER = '/media/war-room-trailer.mp4';
function playDefault() {
  track('trailer', '');
  openScreen('');
  screen.classList.add('player');
  goFull();
  const p = createPlayer(screen, { title: 'War Room · Trailer', poster: '/img/default-poster.webp' });
  p.video.preload = 'auto';
  screen.querySelector('.player-top a')?.addEventListener('click', (e) => { e.preventDefault(); closeScreen(); });
  p.video.addEventListener('ended', () => { closeScreen(); soon(); });
  p.load(DEFAULT_TRAILER);
  p.play().catch(() => {});
  turnHint();
}
function soon() {
  popup('No movie of the month yet', `<div class="more-body"><p>We are picking the next film of the month. Stay tuned, it is coming soon.</p>
<p class="small soft">Have a film you would love to watch? Tell us in the Suggestion box.</p></div>`);
}

function onPlay() {
  if (owned.has(film.id)) return playFilm();
  if (film.trailerUrl) return playTrailer();
  showPayCard();
}

// ---------- small pop-ups ----------
function popup(title, body) {
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet';
  dlg.innerHTML = `<div class="sheet-grip" aria-hidden="true"></div><div class="sheet-body">
    <div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" type="button" data-x aria-label="Close">${icon('close')}</button></div>
    <div data-pop>${body}</div></div>`;
  document.body.append(dlg);
  dlg.querySelector('[data-x]').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
  return dlg.querySelector('[data-pop]');
}

function openMore() {
  const paras = String(film.synopsis || '').split(/\n{2,}|\r\n\r\n/).map((s) => s.trim()).filter(Boolean);
  popup(film.title, `<div class="more-body">${film.tagline ? `<p><em>${esc(film.tagline)}</em></p>` : ''}
    ${paras.map((p) => `<p>${esc(p)}</p>`).join('')}
    ${film.cast?.length ? `<p class="small soft">Cast: ${esc(film.cast.join(', '))}</p>` : ''}</div>`);
}

// Referral link: needs a saved account (Google or email) so credits follow the person.
async function openReferral() {
  const box = popup('Your referral link', `<span class="btn btn--quiet" aria-busy="true" style="min-width:8rem">Loading</span>`);
  const timeout = (ms) => new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms));
  try {
    const auth = await import('./auth.js');
    const user = await Promise.race([auth.currentUser().then((u) => u || auth.ensureUser()), timeout(12000)]);
    if (!auth.isLinked(user)) return askToSave(box, auth);
    await Promise.race([showLink(box), timeout(12000)]);
  } catch {
    box.innerHTML = `<div class="notice notice--bad" role="alert">${icon('alert')}<span>Could not load your link. Check your connection and try again.</span></div>`;
  }
}

function askToSave(box, auth) {
  const n = rules.creditsPerReferral || 3;
  box.innerHTML = `<div style="display:grid;gap:0.9rem">
    <p>Share your own link. When a friend pays, you get <strong>${n} free movie${n === 1 ? '' : 's'}</strong>.</p>
    <p class="small soft">First save your account, so your free movies stay yours on any phone.</p>
    <button class="sbtn sbtn--ghost" type="button" data-google>${icon('google')}Continue with Google</button>
    <form class="ref-email" novalidate style="display:grid;gap:0.5rem">
      <input class="input" type="email" name="email" placeholder="Email" autocomplete="email" required>
      <input class="input" type="password" name="pass" placeholder="Password (8+ characters)" autocomplete="new-password" minlength="8" required>
      <span class="field-error" role="alert" data-err></span>
      <button class="sbtn sbtn--play" type="submit">Continue with email</button>
    </form></div>`;
  const done = () => showLink(box).catch(() => { box.innerHTML = '<p>Could not load your link. Please try again.</p>'; });
  box.querySelector('[data-google]').addEventListener('click', async (e) => {
    busy(e.currentTarget, true);
    try { await auth.saveWithGoogle(); done(); } catch (err) { busy(e.currentTarget, false); toast(auth.authMessage(err)); }
  });
  box.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget, btn = f.querySelector('[type=submit]');
    if (f.pass.value.length < 8) { f.querySelector('[data-err]').textContent = auth.authMessage({ code: 'auth/weak-password' }); return; }
    busy(btn, true);
    try { await auth.saveWithEmail(f.email.value.trim(), f.pass.value); done(); }
    catch (err) { busy(btn, false); f.querySelector('[data-err]').textContent = auth.authMessage(err); }
  });
}

async function showLink(box) {
  const [ref, me] = await Promise.all([
    api('/api/referrals', { method: 'POST', auth: true }),
    api('/api/me', { auth: true }).catch(() => ({})),
  ]);
  const link = `${location.origin}/?r=${encodeURIComponent(ref.code)}`;
  const msg = `${t('invite.message', { film: film?.title || 'LumenDeo.TV' })} ${link}`;
  const n = rules.creditsPerReferral || 3;
  box.innerHTML = `<div style="display:grid;gap:0.9rem">
    <div class="ref-link"><input class="input" value="${esc(link)}" readonly aria-label="Your link"><button class="sbtn sbtn--play sbtn--small" type="button" data-copy>${icon('copy')}Copy</button></div>
    <p class="small soft">When friends pay with your link, you get <strong>${n} free movie${n === 1 ? '' : 's'}</strong>.</p>
    <div class="ref-share">
      <a class="sbtn sbtn--small wa" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${icon('whatsapp')}WhatsApp</a>
      <a class="sbtn sbtn--small fb" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}" target="_blank" rel="noopener">${icon('facebook')}Facebook</a>
      <a class="sbtn sbtn--small xx" href="https://x.com/intent/post?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${icon('x')}X</a>
    </div>
    <div class="ref-stats">
      <div><strong>${ref.clicks || 0}</strong><span>Link clicks</span></div>
      <div><strong>${ref.conversions || 0}</strong><span>Friends who paid</span></div>
      <div><strong>${ref.creditsEarned || 0}</strong><span>Credits earned</span></div>
      <div><strong>${me.creditsAvailable || 0}</strong><span>Credits to use</span></div>
    </div>
    <ol class="ref-steps"><li>Share your link with friends</li><li>They open it and pay for the movie</li><li>You get ${n} free movie${n === 1 ? '' : 's'}</li><li>Press Play and use a credit instead of paying</li></ol>
  </div>`;
  box.querySelector('[data-copy]').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link); toast(t('invite.copied')); } catch { box.querySelector('input').select(); }
  });
}

// ---------- wire up ----------
if (!film && screen) {
  // No film of the month yet: Play shows the War Room trailer; at its end, a note to stay tuned.
  const frame = document.querySelector('[data-frame]');
  (frame || document.querySelector('[data-play-main]'))?.addEventListener('click', playDefault);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !screen.hidden && !document.querySelector('dialog[open]')) closeScreen(); });
}
if (film && screen) {
  // The whole thumbnail plays (its centre button included); without a poster, the Play button does.
  const frame = document.querySelector('[data-frame]');
  if (frame) frame.addEventListener('click', onPlay);
  else document.querySelector('[data-play-main]')?.addEventListener('click', onPlay);
  document.querySelector('[data-more]')?.addEventListener('click', openMore);
  document.querySelectorAll('[data-referral]').forEach((b) => b.addEventListener('click', openReferral));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !screen.hidden && !document.querySelector('dialog[open]')) closeScreen(); });
  // Checkout's "Watch now" points to #play.
  const onHash = () => { if (location.hash === '#play') { history.replaceState(null, '', '/'); playFilm(); } };
  addEventListener('hashchange', onHash);
  onHash();
}
if (localStorage.getItem('ld-pending') || /[?&](reference|trxref)=/.test(location.search)) {
  import('./checkout.js').then((m) => m.resumePending(bootData().films || []));
}
