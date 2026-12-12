// Behaviour for the film hero, invite and suggestion sections (home and film pages).
import { bootData, t, owned, esc, icon, api, toast } from './api.js';
import { track } from './track.js';
import { busy } from './bubble.js';

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initHero() {
  const hero = document.querySelector('.hero');
  if (!hero) return;
  // The disc rises once, on first view of the session.
  if (!reduce() && !sessionStorage.getItem('ld-rose')) {
    hero.classList.add('is-rising');
    sessionStorage.setItem('ld-rose', '1');
    hero.addEventListener('animationend', () => hero.classList.remove('is-rising'), { once: true });
  }
  const film = bootData().film;
  if (!film) return;
  const watch = hero.querySelector('[data-watch]');
  if (watch && owned.has(film.id)) {
    watch.textContent = t('hero.watchOwned');
    watch.setAttribute('href', `/watch/${encodeURIComponent(film.slug)}`);
  }
  watch?.addEventListener('click', async (e) => {
    if (owned.has(film.id)) return; // the link goes straight to the player
    e.preventDefault();
    const { openCheckout } = await import('./checkout.js');
    openCheckout(film);
  });
  hero.querySelector('[data-trailer]')?.addEventListener('click', (e) => openTrailer(film, e.currentTarget));
}

// The disc expands until it becomes the screen, then the trailer plays. Closing shrinks it back.
function openTrailer(film, btn) {
  if (!film.trailerUrl) return;
  track('trailer', film.id);
  const disc = document.querySelector('.hero-disc');
  const r = (disc || btn).getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2, r0 = r.width / 2;
  const layer = document.createElement('div');
  layer.className = 'takeover';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-label', `${film.title} trailer`);
  layer.innerHTML = `<button class="btn btn--icon close" type="button" aria-label="Close trailer">${icon('close')}</button>
    <video playsinline controls preload="auto" ${film.poster?.['1600'] ? `poster="${esc(film.poster['1600'])}"` : ''}></video>`;
  document.body.append(layer);
  document.body.style.overflow = 'hidden';
  const video = layer.querySelector('video');
  const closeBtn = layer.querySelector('.close');
  const from = `circle(${r0}px at ${x}px ${y}px)`, to = `circle(150vmax at ${x}px ${y}px)`;
  const opts = { duration: reduce() ? 1 : 620, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'both' };
  layer.animate([{ clipPath: from }, { clipPath: to }], opts).finished.then(() => {
    video.src = film.trailerUrl; // fetched only on tap
    video.play().catch(() => {});
    layer.classList.add('is-playing');
  });
  closeBtn.focus();
  const close = () => {
    video.pause();
    layer.classList.remove('is-playing');
    layer.animate([{ clipPath: to }, { clipPath: from }], opts).finished.then(() => {
      layer.remove();
      document.body.style.overflow = '';
      btn.focus();
    });
    removeEventListener('keydown', onKey);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === closeBtn ? video : closeBtn).focus(); } };
  addEventListener('keydown', onKey);
  closeBtn.addEventListener('click', close);
}

export function initInvite() {
  const sec = document.querySelector('[data-section="invite"]');
  if (!sec) return;
  const film = bootData().film;
  const base = `${location.origin}/`;
  let code = '';
  const link = (tag) => `${base}?s=${tag}${code ? `&r=${code}` : ''}`;
  const getCode = async () => {
    if (code) return code;
    // Referral links need a linked account; viewers without one share a plain tagged link.
    try {
      const { currentUser, isLinked } = await import('./auth.js');
      const u = await currentUser();
      if (isLinked(u)) code = (await api('/api/referrals', { method: 'POST', auth: true })).code || '';
    } catch { /* plain link */ }
    return code;
  };
  sec.querySelector('[data-share-wa]')?.addEventListener('click', async (e) => {
    e.preventDefault();
    const win = window.open('', '_blank');
    if (localStorage.getItem('ld-owned')) await getCode();
    const msg = `${t('invite.message', { film: film?.title || 'LumenDeo.TV' })} ${link('wa')}`;
    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    if (win) win.location = url; else location.assign(url);
  });
  sec.querySelector('[data-share-copy]')?.addEventListener('click', async () => {
    if (localStorage.getItem('ld-owned')) await getCode();
    const url = link('cp');
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'LumenDeo.TV', text: t('invite.message', { film: film?.title || '' }), url });
      else { await navigator.clipboard.writeText(url); toast(t('invite.copied')); }
    } catch { /* cancelled */ }
    if (!code) toast(t('invite.needAccount'));
  });
}

export function initSuggest() {
  const btn = document.querySelector('[data-suggest]');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const film = bootData().film;
    const dlg = document.createElement('dialog');
    dlg.className = 'sheet';
    dlg.setAttribute('aria-labelledby', 'sg-title');
    dlg.innerHTML = `<div class="sheet-grip" aria-hidden="true"></div><form class="sheet-body" novalidate>
      <div class="sheet-head"><h2 id="sg-title">${esc(t('suggest.title'))}</h2><button class="icon-btn" type="button" data-close aria-label="Close">${icon('close')}</button></div>
      <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="label">${esc(t('suggest.type'))}</legend>
        ${['request', 'review', 'other'].map((k, i) => `<label class="choice"><input type="radio" name="type" value="${k}" ${i === 0 ? 'checked' : ''}><span>${esc(t(`suggest.type.${k}`))}</span></label>`).join('')}</fieldset>
      <div class="field"><label for="sg-film">${esc(t('suggest.film'))}</label><input class="input" id="sg-film" name="filmTitle" maxlength="120" ></div>
      <fieldset class="field" data-rating hidden style="border:0;padding:0;margin:0"><legend class="label">${esc(t('suggest.rating'))}</legend>
        <div class="stars">${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="rating" value="${n}"><span class="visually-hidden">${n} of 5</span>${icon('star')}</label>`).join('')}</div></fieldset>
      <div class="field"><label for="sg-msg">${esc(t('suggest.message'))}</label><textarea class="textarea" id="sg-msg" name="message" maxlength="2000" required></textarea></div>
      <div class="field"><label for="sg-name">${esc(t('suggest.name'))}</label><input class="input" id="sg-name" name="name" maxlength="80" autocomplete="name"></div>
      <div class="field"><label for="sg-email">${esc(t('suggest.email'))}</label><input class="input" id="sg-email" name="email" type="email" maxlength="120" autocomplete="email"></div>
      <span class="field-error" role="alert" data-err></span>
      <button class="btn btn--block" type="submit">${esc(t('suggest.send'))}</button></form>`;
    document.body.append(dlg);
    const form = dlg.querySelector('form');
    form.addEventListener('change', (e) => {
      if (e.target.name === 'type') {
        dlg.querySelector('[data-rating]').hidden = e.target.value !== 'review';
        if (e.target.value === 'review' && film && !form.filmTitle.value) form.filmTitle.value = film.title;
      }
    });
    dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => dlg.remove());
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const msg = String(fd.get('message') || '').trim();
      if (!msg) { form.querySelector('[data-err]').textContent = 'Please write a short message.'; form.message.focus(); return; }
      const sbtn = form.querySelector('[type=submit]');
      busy(sbtn, true);
      try {
        const { ensureUser } = await import('./auth.js');
        await ensureUser();
        await api('/api/suggestions', { method: 'POST', auth: true, body: {
          type: fd.get('type'), filmTitle: String(fd.get('filmTitle') || '').trim(), filmId: film?.id || '',
          rating: Number(fd.get('rating')) || 0, message: msg, name: String(fd.get('name') || '').trim(), email: String(fd.get('email') || '').trim(),
        } });
        form.innerHTML = `<div class="sheet-head"><h2>${esc(t('suggest.thanks'))}</h2><button class="icon-btn" type="button" aria-label="Close">${icon('close')}</button></div>`;
        form.querySelector('button').addEventListener('click', () => dlg.close());
      } catch (err) {
        busy(sbtn, false);
        form.querySelector('[data-err]').textContent = err.status === 429 ? t('checkout.err.rate') : (err.message || t('checkout.err.generic'));
      }
    });
    dlg.showModal();
  });
}
