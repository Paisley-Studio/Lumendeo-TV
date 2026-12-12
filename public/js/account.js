import { initCommon } from './common.js';
import { api, t, esc, icon, toast, bootData, owned } from './api.js';
import { currentUser, isLinked, saveWithGoogle, saveWithEmail, signInGoogle, signInEmail, resetPassword, signOut, authMessage } from './auth.js';
import { busy } from './bubble.js';
import { countySelect } from './counties.js';
import { track } from './track.js';

initCommon();
track('visit');
const box = document.querySelector('[data-account]');
const fmtDate = (ms) => new Date(ms).toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' });

function emailForm(onSubmit, submitLabel, extra = '') {
  return `<form class="link-choices" data-email-form novalidate>
    <div class="field"><label for="ac-email">Email</label><input class="input" id="ac-email" type="email" autocomplete="email" required></div>
    <div class="field"><label for="ac-pass">Password</label><input class="input" id="ac-pass" type="password" autocomplete="current-password" minlength="8" required></div>
    <span class="field-error" role="alert" data-err></span>
    <div class="hero-actions"><button class="btn btn--secondary" type="submit">${esc(submitLabel)}</button>${extra}</div></form>`;
}

function wireEmail(root, action) {
  const form = root.querySelector('[data-email-form]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    const email = form.querySelector('#ac-email').value.trim(), pass = form.querySelector('#ac-pass').value;
    if (pass.length < 8) { form.querySelector('[data-err]').textContent = authMessage({ code: 'auth/weak-password' }); return; }
    busy(btn, true);
    try { await action(email, pass); location.reload(); }
    catch (err) { busy(btn, false); form.querySelector('[data-err]').textContent = authMessage(err); }
  });
  form.querySelector('[data-reset]')?.addEventListener('click', async () => {
    const email = form.querySelector('#ac-email').value.trim();
    if (!email) { form.querySelector('[data-err]').textContent = 'Enter your email first.'; return; }
    try { await resetPassword(email); toast('Check your email for a reset link.'); } catch (err) { form.querySelector('[data-err]').textContent = authMessage(err); }
  });
}

function signedOut() {
  box.innerHTML = `<section class="acct-section"><h2>Sign in to see your films</h2>
    <p class="soft measure">Use the Google or email account you saved your films to. If you paid on this device without saving, your films are already here.</p>
    <div class="link-choices"><button class="btn btn--secondary" type="button" data-google>${icon('google')}${esc(t('save.google'))}</button></div>
    <div class="or-row" style="max-width:26rem">or</div>
    ${emailForm(null, 'Sign in', '<button class="btn btn--quiet btn--small" type="button" data-reset>Forgot password</button>')}
  </section>`;
  box.querySelector('[data-google]').addEventListener('click', async (e) => {
    busy(e.currentTarget, true);
    try { await signInGoogle(); location.reload(); } catch (err) { busy(e.currentTarget, false); toast(authMessage(err)); }
  });
  wireEmail(box, signInEmail);
}

async function render() {
  const user = await currentUser().catch(() => null);
  if (!user) return signedOut();
  let me;
  try { me = await api('/api/me', { auth: true }); } catch (e) {
    box.innerHTML = `<div class="notice notice--bad">${icon('alert')}<span>${esc(t('checkout.err.network'))}</span></div>`;
    return;
  }
  const linked = isLinked(user);
  const films = me.films || [];
  films.filter((f) => f.active).forEach((f) => owned.add(f.filmId));
  const rules = bootData().rules || {};
  box.innerHTML = `
  <section class="acct-section" aria-labelledby="h-films"><h2 id="h-films">${esc(t('account.title'))}</h2>
    ${films.length ? `<div class="my-films">${films.map((f) => `<div class="my-film">
      ${f.poster ? `<img src="${esc(f.poster)}" width="80" height="120" alt="">` : '<span class="poster"></span>'}
      <div><strong>${esc(f.title)}</strong><span class="small soft">${f.active ? (f.expiresAt ? `Until ${fmtDate(f.expiresAt)}` : 'Yours to watch') : 'Access ended'}</span>
      ${f.active ? `<a class="btn btn--small" href="/#play">${icon('play', 'icon--fill')}${esc(t('checkout.watchNow'))}</a>` : ''}</div></div>`).join('')}</div>`
    : `<div class="empty"><p>${esc(t('account.empty'))}</p><a class="btn" href="/">${esc(t('nav.films'))}</a></div>`}
  </section>

  ${linked ? '' : `<section class="acct-section" aria-labelledby="h-save"><h2 id="h-save">${esc(t('save.title'))}</h2>
    <p class="soft measure">${esc(t('save.body'))}</p>
    <div class="link-choices"><button class="btn btn--secondary" type="button" data-google>${icon('google')}${esc(t('save.google'))}</button></div>
    <div class="or-row" style="max-width:26rem">or</div>${emailForm(null, 'Save to email')}</section>`}

  ${linked && rules.credits ? `<section class="acct-section" aria-labelledby="h-credits"><h2 id="h-credits">${esc(t('account.credits'))}</h2>
    <p class="big-number">${me.creditsAvailable || 0}</p>
    ${(me.credits || []).filter((c) => c.status === 'available').slice(0, 5).map((c) => `<p class="small soft">One credit expires ${fmtDate(c.expiresAt)}</p>`).join('')}
  </section>` : ''}

  ${linked && rules.referrals ? `<section class="acct-section" aria-labelledby="h-invite"><h2 id="h-invite">${esc(t('account.invite'))}</h2>
    <p class="soft measure">${esc(t('invite.body', { credits: rules.creditsPerReferral, days: rules.creditExpiryDays }))}</p>
    <div data-ref>${me.referral?.code ? refBlock(me.referral) : `<button class="btn" type="button" data-make-ref>${icon('gift')}Get my invite link</button>`}</div>
  </section>` : ''}

  <section class="acct-section" aria-labelledby="h-privacy"><h2 id="h-privacy">${esc(t('account.privacy'))}</h2>
    <label class="choice"><input type="checkbox" data-consent ${me.user?.analyticsConsent ? 'checked' : ''}><span><strong>${esc(t('consent.question'))}</strong><br><span class="small soft">${esc(t('consent.detail'))}</span></span></label>
    <div class="field" style="max-width:26rem"><label for="ac-county">${esc(t('county.question'))}</label>${countySelect('ac-county', me.user?.county || '', t)}</div>
  </section>

  <section class="acct-section" aria-labelledby="h-display"><h2 id="h-display">${esc(t('theme.label'))} and ${esc(t('textsize.label').toLowerCase())}</h2>
    <div class="prefs"><div class="seg" role="group" aria-label="${esc(t('theme.label'))}">
      ${['light', 'dark', 'system'].map((v) => `<button type="button" data-set-theme="${v}" aria-pressed="false">${esc(t(`theme.${v}`))}</button>`).join('')}</div>
    <div class="seg" role="group" aria-label="${esc(t('textsize.label'))}">
      ${[['1', 'normal'], ['1.15', 'large'], ['1.3', 'xlarge']].map(([v, k]) => `<button type="button" data-set-text="${v}" aria-pressed="false">${esc(t(`textsize.${k}`))}</button>`).join('')}</div></div>
  </section>

  <section class="acct-section danger-zone" aria-labelledby="h-data"><h2 id="h-data">Your data</h2>
    <div class="hero-actions"><button class="btn btn--quiet" type="button" data-export>${icon('download')}${esc(t('account.export'))}</button>
    ${linked ? `<button class="btn btn--quiet" type="button" data-signout>${icon('logout')}Sign out</button>` : ''}
    <button class="btn btn--quiet" type="button" data-delete style="--btn-fg:var(--bad);--btn-line:var(--bad)">${icon('trash')}${esc(t('account.delete'))}</button></div>
  </section>`;

  // Seg buttons reflect current preferences.
  const pref = localStorage.getItem('ld-theme') || document.documentElement.dataset.default || 'light';
  box.querySelectorAll('[data-set-theme]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setTheme === pref)));
  box.querySelectorAll('[data-set-text]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.setText) === Number(localStorage.getItem('ld-text') || 1))));
  box.addEventListener('click', (e) => {
    const th = e.target.closest('[data-set-theme]');
    if (th) box.querySelectorAll('[data-set-theme]').forEach((b) => b.setAttribute('aria-pressed', String(b === th)));
  });

  box.querySelector('[data-google]')?.addEventListener('click', async (e) => {
    busy(e.currentTarget, true);
    try { await saveWithGoogle(); location.reload(); } catch (err) { busy(e.currentTarget, false); toast(authMessage(err)); }
  });
  if (box.querySelector('[data-email-form]')) wireEmail(box, saveWithEmail);
  box.querySelector('[data-make-ref]')?.addEventListener('click', async (e) => {
    busy(e.currentTarget, true);
    try { const r = await api('/api/referrals', { method: 'POST', auth: true }); box.querySelector('[data-ref]').innerHTML = refBlock(r); wireRef(); }
    catch (err) { busy(e.currentTarget, false); toast(err.message || t('checkout.err.generic')); }
  });
  wireRef();
  box.querySelector('[data-consent]').addEventListener('change', async (e) => {
    try { await api('/api/me', { method: 'PATCH', auth: true, body: { analyticsConsent: e.target.checked } }); toast(e.target.checked ? 'Thank you. Viewing is now linked to your account.' : 'Done. Your viewing is private, including past viewing.'); }
    catch { e.target.checked = !e.target.checked; toast(t('checkout.err.network')); }
  });
  box.querySelector('#ac-county').addEventListener('change', (e) => {
    api('/api/me', { method: 'PATCH', auth: true, body: { county: e.target.value || null } }).then(() => toast('Saved'), () => toast(t('checkout.err.network')));
  });
  box.querySelector('[data-export]').addEventListener('click', async (e) => {
    busy(e.currentTarget, true);
    try {
      const data = await api('/api/me/export', { auth: true });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      a.download = 'lumendeo-my-data.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch { toast(t('checkout.err.network')); }
    busy(e.currentTarget, false);
  });
  box.querySelector('[data-signout]')?.addEventListener('click', async () => { await signOut(); location.reload(); });
  box.querySelector('[data-delete]').addEventListener('click', confirmDelete);
}

function refBlock(r) {
  const url = `${location.origin}/?r=${encodeURIComponent(r.code)}&s=wa`;
  return `<div class="copy-field" style="max-width:34rem"><input class="input" readonly value="${esc(url)}" aria-label="${esc(t('account.invite'))}">
    <button class="btn btn--quiet btn--small" type="button" data-copy-ref>${icon('copy')}Copy</button></div>
    <div class="share-row" style="margin-top:var(--sp-3)"><a class="btn" href="https://wa.me/?text=${encodeURIComponent(`${t('invite.message', { film: 'LumenDeo.TV' })} ${url}`)}" target="_blank" rel="noopener">${icon('whatsapp')}${esc(t('invite.whatsapp'))}</a></div>
    <div class="rows" style="margin-top:var(--sp-4);max-width:34rem"><div><span>Link opened</span><strong class="num">${r.clicks || 0}</strong></div><div><span>Friends who paid</span><strong class="num">${r.conversions || 0}</strong></div><div><span>Credits earned</span><strong class="num">${r.creditsEarned || 0}</strong></div></div>`;
}
function wireRef() {
  box.querySelector('[data-copy-ref]')?.addEventListener('click', async () => {
    const v = box.querySelector('[data-ref] input').value;
    try { await navigator.clipboard.writeText(v); toast(t('invite.copied')); } catch { box.querySelector('[data-ref] input').select(); }
  });
}

function confirmDelete() {
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet';
  dlg.innerHTML = `<form class="sheet-body" method="dialog"><div class="sheet-head"><h2>${esc(t('account.delete'))}</h2></div>
    <p>This removes your name, email, phone number, films, credits, invite link and viewing history from LumenDeo.TV. It cannot be undone.</p>
    <p class="soft">We keep a minimal record of each payment (amount, date and reference, without your name) because the law requires sales records.</p>
    <div class="field"><label for="del-confirm">Type DELETE to confirm</label><input class="input" id="del-confirm" autocomplete="off"></div>
    <span class="field-error" role="alert" data-err></span>
    <div class="hero-actions"><button class="btn btn--quiet" value="cancel">Cancel</button><button class="btn" type="button" data-go style="--btn-bg:var(--bad);--btn-fg:var(--surface)">${esc(t('account.delete'))}</button></div></form>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('[data-go]').addEventListener('click', async (e) => {
    if (dlg.querySelector('#del-confirm').value.trim() !== 'DELETE') { dlg.querySelector('[data-err]').textContent = 'Type DELETE to confirm.'; return; }
    busy(e.currentTarget, true);
    try {
      await api('/api/me', { method: 'DELETE', auth: true });
      localStorage.clear();
      await signOut().catch(() => {});
      location.assign('/');
    } catch { busy(e.currentTarget, false); dlg.querySelector('[data-err]').textContent = t('checkout.err.network'); }
  });
  dlg.showModal();
}

render();
