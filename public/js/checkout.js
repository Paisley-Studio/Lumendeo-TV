// Checkout: M-PESA first, then card and free credits. The Worker prices everything and
// confirms with Paystack; this page only shows progress. It keeps checking if the viewer
// switches apps to enter their PIN, and resumes after the browser is closed and reopened.
import { api, t, price, esc, icon, owned, bootData, toast } from './api.js';
import { ensureUser, currentUser, saveWithGoogle, saveWithEmail, authMessage, isLinked } from './auth.js';
import { busy } from './bubble.js';
import { track, arrival } from './track.js';
import { countySelect } from './counties.js';

const STK_SECONDS = 180;
const PENDING_KEY = 'ld-pending';
let dlg, film, state = {};

const normalisePhone = (raw) => {
  const d = String(raw).replace(/[^\d+]/g, '').replace(/^\+/, '');
  const m = d.match(/^(?:254|0)?([17]\d{8})$/);
  return m ? `254${m[1]}` : null;
};
const prettyPhone = (p) => `0${p.slice(3, 6)} ${p.slice(6, 9)} ${p.slice(9)}`;

function sheet() {
  if (dlg) return dlg;
  if (!document.querySelector('link[href="/css/checkout.css"]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = '/css/checkout.css';
    document.head.append(l);
  }
  dlg = document.createElement('dialog');
  dlg.className = 'sheet';
  dlg.setAttribute('aria-labelledby', 'co-title');
  dlg.addEventListener('close', () => { stopPolling(); state = {}; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg && state.stage !== 'waiting') dlg.close(); });
  document.body.append(dlg);
  return dlg;
}

function head(title) {
  return `<div class="sheet-grip" aria-hidden="true"></div><div class="sheet-body"><div class="sheet-head"><h2 id="co-title">${esc(title)}</h2>
  <button class="icon-btn" type="button" data-close aria-label="Close">${icon('close')}</button></div>`;
}

function render(html) {
  const d = sheet();
  d.innerHTML = html + '</div>';
  d.querySelector('[data-close]')?.addEventListener('click', () => d.close());
  if (!d.open) d.showModal();
  const f = d.querySelector('[autofocus]');
  if (f) f.focus();
}

function filmLine() {
  const p = film.poster?.['480'];
  return `<div class="checkout-film">${p ? `<img src="${esc(p)}" width="96" height="54" alt="">` : ''}<div><strong>${esc(film.title)}</strong>
  <span class="checkout-price">${esc(price(state.amountCents ?? film.priceCents))}</span></div></div>`;
}

// ---------------- stage: form ----------------
async function formStage(error = '') {
  state.stage = 'form';
  const b = bootData();
  const rules = b.rules || {};
  const avail = b.payments || {};
  const saved = JSON.parse(localStorage.getItem('ld-payer') || '{}');
  const amount = state.amountCents ?? film.priceCents;
  const mpesaOn = rules.mpesa && avail.mpesa;
  const cardOn = rules.card && avail.card;
  const credits = state.credits || 0;
  render(`${head(t('checkout.title', { film: film.title }))}
    ${filmLine()}
    ${error ? `<div class="notice notice--bad" role="alert">${icon('alert')}<span>${esc(error)}</span></div>` : ''}
    ${!mpesaOn && !cardOn && !(rules.credits && credits) ? `<div class="notice" role="status">${icon('info')}<span>${esc(t('checkout.unavailable'))}</span></div>` : ''}
    ${mpesaOn ? `<form class="checkout-form" novalidate data-mpesa>
      <div class="field"><label for="co-name">${esc(t('checkout.name'))}</label>
        <input class="input" id="co-name" name="name" autocomplete="name" maxlength="80" required value="${esc(saved.name || '')}" ${saved.name ? '' : 'autofocus'}></div>
      <div class="field"><label for="co-phone">${esc(t('checkout.phone'))}</label>
        <input class="input num" id="co-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="16" required placeholder="0712 345 678" value="${esc(saved.phone ? prettyPhone(saved.phone) : '')}" aria-describedby="co-phone-hint" ${saved.name ? 'autofocus' : ''}>
        <span class="hint" id="co-phone-hint">${esc(t('checkout.phoneHint'))}</span></div>
      <button class="btn btn--block" type="submit">${amount === 0 ? esc(t('hero.free')) : esc(t('checkout.pay', { price: price(amount) }))}</button>
    </form>` : ''}
    ${(cardOn || (rules.credits && credits)) ? `<div class="alt-methods">${mpesaOn ? `<div class="or-row">or</div>` : ''}
      ${cardOn ? `<button class="btn btn--quiet btn--block" type="button" data-card>${icon('card')}${esc(t('checkout.card'))}</button>` : ''}
      ${rules.credits && credits ? `<button class="btn btn--secondary btn--block" type="button" data-credit>${icon('ticket')}${esc(t('checkout.credit', { count: credits }))}</button>` : ''}
    </div>` : ''}
    ${mpesaOn || cardOn ? `<div data-promo-wrap>${state.promo
      ? `<p class="notice notice--good">${icon('check')}<span>${esc(state.promo)}: ${esc(price(amount))}</span></p>`
      : `<button class="promo-toggle" type="button" data-promo-toggle>${esc(t('checkout.promo'))}</button>`}</div>
    <p class="secure-note">${icon('lock')}${esc(t('checkout.secure'))}</p>` : ''}`);

  const d = dlg;
  d.querySelector('[data-mpesa]')?.addEventListener('submit', onMpesa);
  d.querySelector('[data-card]')?.addEventListener('click', onCard);
  d.querySelector('[data-credit]')?.addEventListener('click', onCredit);
  d.querySelector('[data-promo-toggle]')?.addEventListener('click', (e) => {
    e.target.closest('[data-promo-wrap]').innerHTML = `<form class="field" data-promo><label for="co-promo">${esc(t('checkout.promoLabel'))}</label>
      <div class="copy-field"><input class="input" id="co-promo" maxlength="24" autocapitalize="characters" autocomplete="off" required>
      <button class="btn btn--quiet btn--small" type="submit">${esc(t('checkout.promoApply'))}</button></div><span class="field-error" data-promo-err role="alert"></span></form>`;
    d.querySelector('[data-promo]').addEventListener('submit', onPromo);
    d.querySelector('#co-promo').focus();
  });
}

function fieldError(input, msg) {
  input.setAttribute('aria-invalid', 'true');
  let e = input.parentElement.querySelector('.field-error');
  if (!e) { e = document.createElement('span'); e.className = 'field-error'; e.id = `${input.id}-err`; input.parentElement.append(e); }
  e.innerHTML = `${icon('alert')}${esc(msg)}`;
  input.setAttribute('aria-describedby', e.id);
  input.focus();
}

async function onPromo(e) {
  e.preventDefault();
  const input = dlg.querySelector('#co-promo');
  const code = input.value.trim().toUpperCase();
  const btn = e.target.querySelector('button');
  busy(btn, true);
  try {
    await ensureUser();
    const q = await api('/api/checkout/quote', { method: 'POST', auth: true, body: { filmId: film.id, promo: code } });
    state.promo = code;
    state.amountCents = q.amountCents;
    formStage();
  } catch (err) {
    busy(btn, false);
    dlg.querySelector('[data-promo-err]').textContent = err.message || t('checkout.err.generic');
  }
}

async function onMpesa(e) {
  e.preventDefault();
  const form = e.target;
  const name = form.name.value.trim();
  const phone = normalisePhone(form.phone.value);
  form.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
  form.querySelectorAll('.field-error').forEach((i) => i.remove());
  if (!name) return fieldError(form.name, t('checkout.err.name'));
  if (!phone) return fieldError(form.phone, t('checkout.err.phone'));
  const btn = form.querySelector('[type=submit]');
  busy(btn, true);
  btn.setAttribute('aria-label', t('checkout.sending'));
  localStorage.setItem('ld-payer', JSON.stringify({ name, phone }));
  try {
    await ensureUser();
    const a = arrival();
    const ref = JSON.parse(localStorage.getItem('ld-ref') || 'null');
    const res = await api('/api/checkout/mpesa', {
      method: 'POST', auth: true,
      body: { filmId: film.id, name, phone, promo: state.promo || undefined, ref: ref?.code || undefined, src: a.src },
    });
    track('prompt_sent', film.id);
    if (res.status === 'paid') return success();
    state.phone = phone;
    remember(res.reference, res.expiresAt);
    waitingStage(res.reference, res.expiresAt);
  } catch (err) {
    busy(btn, false);
    formStage(errorText(err));
  }
}

async function onCard(e) {
  const btn = e.currentTarget;
  busy(btn, true);
  try {
    await ensureUser();
    const ref = JSON.parse(localStorage.getItem('ld-ref') || 'null');
    const res = await api('/api/checkout/card', {
      method: 'POST', auth: true,
      body: { filmId: film.id, promo: state.promo || undefined, ref: ref?.code || undefined, src: arrival().src },
    });
    track('prompt_sent', film.id);
    if (res.status === 'paid') return success();
    remember(res.reference, Date.now() + 3600e3);
    location.assign(res.url);
  } catch (err) {
    busy(btn, false);
    formStage(errorText(err));
  }
}

async function onCredit(e) {
  const btn = e.currentTarget;
  busy(btn, true);
  try {
    await api('/api/credits/redeem', { method: 'POST', auth: true, body: { filmId: film.id } });
    success();
  } catch (err) {
    busy(btn, false);
    formStage(errorText(err));
  }
}

function errorText(err) {
  if (err.code === 'network') return t('checkout.err.network');
  if (err.status === 429) return t('checkout.err.rate');
  if (err.code === 'owned') { owned.add(film.id); return t('checkout.owned'); }
  if (err.code === 'payments-unavailable') return t('checkout.unavailable');
  if (err.code === 'invalid-phone') return t('checkout.err.phone');
  return err.message && err.status < 500 ? err.message : t('checkout.err.generic');
}

// ---------------- stage: waiting (the rising sun) ----------------
let pollTimer, tickTimer;
function stopPolling() { clearTimeout(pollTimer); clearInterval(tickTimer); document.removeEventListener('visibilitychange', onVisible); }
function onVisible() { if (document.visibilityState === 'visible' && state.ref) poll(state.ref, true); }

function remember(ref, expiresAt) {
  localStorage.setItem(PENDING_KEY, JSON.stringify({ ref, filmId: film.id, slug: film.slug, expiresAt, at: Date.now() }));
}

function waitingStage(ref, expiresAt) {
  state.stage = 'waiting';
  state.ref = ref;
  state.expiresAt = expiresAt || Date.now() + STK_SECONDS * 1000;
  const p = price(state.amountCents ?? film.priceCents);
  render(`${head(t('checkout.wait.title'))}
    <div class="sun" role="status" aria-live="polite">
      <div class="sun-disc"><svg viewBox="0 0 200 200" aria-hidden="true">
        <defs><clipPath id="sun-clip"><circle cx="100" cy="100" r="96"/></clipPath></defs>
        <circle class="sun-outline" cx="100" cy="100" r="96"/>
        <g clip-path="url(#sun-clip)"><rect class="sun-fill" x="0" y="200" width="200" height="200" data-sun-fill/></g>
      </svg><span class="sun-count" data-count>3:00</span></div>
      <p>${esc(t('checkout.wait.body', { phone: state.phone ? prettyPhone(state.phone) : '' }))}</p>
      <ol class="steps" role="list"><li>${esc(t('checkout.wait.step1'))}</li><li>${esc(t('checkout.wait.step2', { price: p }))}</li><li>${esc(t('checkout.wait.step3'))}</li></ol>
      <p class="small soft">${esc(t('checkout.wait.switch'))}</p>
    </div>`);
  const fill = dlg.querySelector('[data-sun-fill]');
  const count = dlg.querySelector('[data-count]');
  const total = STK_SECONDS * 1000;
  const tick = () => {
    const left = Math.max(0, state.expiresAt - Date.now());
    const done = 1 - left / total;
    fill.setAttribute('y', String(200 - 200 * Math.min(1, Math.max(0, done))));
    const s = Math.ceil(left / 1000);
    count.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    count.classList.toggle('is-on-light', done > 0.52);
    if (left <= 0) { clearInterval(tickTimer); finalCheck(ref); }
  };
  tick();
  tickTimer = setInterval(tick, 1000);
  document.addEventListener('visibilitychange', onVisible);
  pollTimer = setTimeout(() => poll(ref), 5000);
}

async function poll(ref, once = false) {
  clearTimeout(pollTimer);
  try {
    const p = await api(`/api/payments/${encodeURIComponent(ref)}`, { auth: true });
    if (p.status === 'paid') return success();
    if (p.status === 'failed') return failed(p.failureReason);
  } catch { /* keep trying */ }
  if (!once && state.stage === 'waiting' && Date.now() < state.expiresAt) {
    const elapsed = STK_SECONDS * 1000 - (state.expiresAt - Date.now());
    pollTimer = setTimeout(() => poll(ref), elapsed < 40000 ? 3000 : 5000);
  }
}

async function finalCheck(ref) {
  const c = dlg.querySelector('[data-count]');
  if (c) c.textContent = '…';
  const p = dlg.querySelector('.sun > p');
  if (p) p.textContent = t('checkout.checking');
  try {
    const r = await api(`/api/payments/${encodeURIComponent(ref)}?final=1`, { auth: true });
    if (r.status === 'paid') return success();
    if (r.status === 'failed' && r.failureReason !== 'timeout') return failed(r.failureReason);
  } catch { /* fall through */ }
  expired();
}

function expired() {
  stopPolling();
  state.stage = 'expired';
  render(`${head(t('checkout.expired.title'))}${filmLine()}
    <p>${esc(t('checkout.expired.body'))}</p>
    <button class="btn btn--block" type="button" data-retry>${esc(t('checkout.retry'))}</button>`);
  dlg.querySelector('[data-retry]').addEventListener('click', () => formStage());
}

function failed(reason) {
  stopPolling();
  localStorage.removeItem(PENDING_KEY);
  const key = { cancelled: 'checkout.err.cancelled', insufficient_funds: 'checkout.err.funds', wrong_pin: 'checkout.err.pin', unreachable: 'checkout.err.busy', timeout: 'checkout.err.busy' }[reason] || 'checkout.err.generic';
  formStage(t(key));
}

// ---------------- stage: success ----------------
async function success() {
  stopPolling();
  localStorage.removeItem(PENDING_KEY);
  owned.add(film.id);
  track('paid', film.id);
  state.stage = 'success';
  await bloom();
  const user = await currentUser().catch(() => null);
  const linked = isLinked(user);
  const me = await api('/api/me', { auth: true }).catch(() => ({}));
  render(`${head(t('checkout.success.title'))}${filmLine()}
    <p>${esc(t('checkout.success.body'))}</p>
    <a class="btn btn--block" href="/#play" data-watch>${icon('play', 'icon--fill')}${esc(t('checkout.watchNow'))}</a>
    <div class="after-pay">
      ${me.user?.analyticsConsent === undefined || me.user?.analyticsConsent === null ? `<fieldset class="field" data-consent style="border:0;padding:0;margin:0">
        <legend class="label">${esc(t('consent.question'))}</legend>
        <span class="hint">${esc(t('consent.detail'))}</span>
        <div class="hero-actions"><button class="btn btn--quiet btn--small" type="button" data-consent-v="yes">${esc(t('consent.yes'))}</button>
        <button class="btn btn--quiet btn--small" type="button" data-consent-v="no">${esc(t('consent.no'))}</button></div></fieldset>` : ''}
      ${!me.user?.county ? `<div class="field" data-county><label for="co-county">${esc(t('county.question'))}</label>
        <div class="copy-field">${countySelect('co-county', '', t)}<button class="btn btn--quiet btn--small" type="button" data-county-skip>${esc(t('county.skip'))}</button></div></div>` : ''}
      ${linked ? '' : `<div class="notice" data-save><div style="display:grid;gap:var(--sp-3)"><strong>${esc(t('save.title'))}</strong><span>${esc(t('save.body'))}</span>
        <div class="hero-actions"><button class="btn btn--secondary btn--small" type="button" data-google>${icon('google')}${esc(t('save.google'))}</button>
        <button class="btn btn--quiet btn--small" type="button" data-email>${icon('mail')}${esc(t('save.email'))}</button></div></div></div>`}
    </div>`);
  const d = dlg;
  d.querySelectorAll('[data-consent-v]').forEach((b) => b.addEventListener('click', async () => {
    const yes = b.dataset.consentV === 'yes';
    d.querySelector('[data-consent]').innerHTML = `<p class="small soft">${yes ? 'Thank you.' : 'Your viewing stays private.'}</p>`;
    api('/api/me', { method: 'PATCH', auth: true, body: { analyticsConsent: yes } }).catch(() => {});
  }));
  d.querySelector('#co-county')?.addEventListener('change', (e) => {
    if (!e.target.value) return;
    api('/api/me', { method: 'PATCH', auth: true, body: { county: e.target.value } }).catch(() => {});
    d.querySelector('[data-county]').innerHTML = `<p class="small soft">Thank you.</p>`;
  });
  d.querySelector('[data-county-skip]')?.addEventListener('click', () => d.querySelector('[data-county]').remove());
  d.querySelector('[data-google]')?.addEventListener('click', async (e) => {
    busy(e.currentTarget, true);
    try { await saveWithGoogle(); d.querySelector('[data-save]').innerHTML = `${icon('check')}<span>Saved to your Google account.</span>`; }
    catch (err) { busy(e.currentTarget, false); toast(authMessage(err)); }
  });
  d.querySelector('[data-email]')?.addEventListener('click', () => emailForm(d.querySelector('[data-save]')));
}

function emailForm(box) {
  box.innerHTML = `<form class="checkout-form" style="width:100%" data-email-form novalidate>
    <strong>${esc(t('save.email'))}</strong>
    <div class="field"><label for="sv-email">Email</label><input class="input" id="sv-email" type="email" autocomplete="email" required></div>
    <div class="field"><label for="sv-pass">Password</label><input class="input" id="sv-pass" type="password" autocomplete="new-password" minlength="8" required>
    <span class="hint">At least 8 characters. If you already have an account, use its password.</span></div>
    <span class="field-error" role="alert" data-err></span>
    <button class="btn btn--secondary" type="submit">Save</button></form>`;
  box.querySelector('#sv-email').focus();
  box.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('[type=submit]');
    const email = e.target.querySelector('#sv-email').value.trim();
    const pass = e.target.querySelector('#sv-pass').value;
    if (pass.length < 8) { e.target.querySelector('[data-err]').textContent = authMessage({ code: 'auth/weak-password' }); return; }
    busy(btn, true);
    try { await saveWithEmail(email, pass); box.innerHTML = `${icon('check')}<span>Saved. Sign in with ${esc(email)} on any device.</span>`; }
    catch (err) { busy(btn, false); e.target.querySelector('[data-err]').textContent = authMessage(err); }
  });
}

// Payment confirmed: the disc blooms across the screen.
function bloom() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
  const disc = dlg.querySelector('.sun-disc') || dlg.querySelector('.btn');
  const r = disc ? disc.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const el = document.createElement('div');
  el.className = 'bloom';
  document.body.append(el);
  const a = el.animate([
    { clipPath: `circle(${r.width / 2}px at ${x}px ${y}px)`, opacity: 1 },
    { clipPath: `circle(150vmax at ${x}px ${y}px)`, opacity: 1, offset: 0.6 },
    { clipPath: `circle(150vmax at ${x}px ${y}px)`, opacity: 0 },
  ], { duration: 1100, easing: 'cubic-bezier(.3,.7,.2,1)' });
  return new Promise((res) => { setTimeout(res, 640); a.finished.then(() => el.remove()); });
}

// ---------------- entry points ----------------
export async function openCheckout(f) {
  film = f;
  state = {};
  track('checkout_open', film.id);
  render(`${head(t('checkout.title', { film: film.title }))}${filmLine()}<div class="sun"><span class="btn btn--quiet" aria-busy="true" style="min-width:8rem">Loading</span></div>`);
  try {
    const user = await ensureUser();
    if (isLinked(user) && bootData().rules?.credits) {
      const me = await api('/api/me', { auth: true }).catch(() => null);
      state.credits = me?.creditsAvailable || 0;
      if (me?.films?.some((x) => x.filmId === film.id && x.active)) { owned.add(film.id); location.assign(`/#play`); return; }
    }
  } catch (err) {
    return formStage(t('checkout.err.network'));
  }
  formStage();
}

// Resume a payment after the browser was closed, the app switched, or a card redirect.
export async function resumePending(films) {
  const q = new URLSearchParams(location.search);
  const cardRef = q.get('reference') || q.get('trxref');
  let pending = null;
  try { pending = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null'); } catch {}
  if (cardRef && /^[A-Za-z0-9_-]{6,64}$/.test(cardRef)) pending = { ...(pending || {}), ref: cardRef, filmId: pending?.filmId };
  if (!pending?.ref) return;
  if (Date.now() - (pending.at || 0) > 7 * 864e5 && !cardRef) { localStorage.removeItem(PENDING_KEY); return; }
  await currentUser().catch(() => null);
  const res = await api(`/api/payments/${encodeURIComponent(pending.ref)}`, { auth: true }).catch(() => null);
  if (!res) return;
  film = films.find((f) => f.id === (res.filmId || pending.filmId));
  if (cardRef) history.replaceState(null, '', location.pathname);
  if (!film) return;
  if (res.status === 'paid') { state = { stage: 'resume' }; render(`${head(t('checkout.title', { film: film.title }))}${filmLine()}`); return success(); }
  if (res.status === 'pending' && Date.now() < (pending.expiresAt || 0) + 60000) { state = {}; waitingStage(pending.ref, pending.expiresAt); return; }
  if (res.status !== 'pending') localStorage.removeItem(PENDING_KEY);
}
