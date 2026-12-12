// Admin shell: sign-in, role-aware navigation, router, Ctrl/Cmd K search.
// Screens are separate modules, loaded on demand. The Worker enforces every permission;
// hiding a button here is only a convenience.
import '/js/bubble.js';
import { initTheme, setTheme, pref } from '/js/theme.js';
import { setTokenSource } from '/js/api.js';
import { loadFirebase } from '/js/firebase.js';
import { adm, esc, icon, toast, busy } from './ui.js';

const app = document.getElementById('app');
const MOCK = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('mock');

const SCREENS = [
  { id: 'overview', label: 'Overview', icon: 'home', perm: 'overview', mod: './overview.js' },
  { id: 'live', label: 'Live', icon: 'live', perm: 'live', mod: './live.js' },
  { id: 'analytics', label: 'Analytics', icon: 'chart', perm: 'reports', mod: './analytics.js' },
  { id: 'films', label: 'Films', icon: 'film', perm: 'films', mod: './films.js' },
  { id: 'people', label: 'People', icon: 'users', perm: 'people', mod: './people.js' },
  { id: 'payments', label: 'Payments', icon: 'card', perm: 'payments', mod: './payments.js' },
  { id: 'promos', label: 'Promos and referrals', icon: 'percent', perm: 'promos', mod: './promos.js' },
  { id: 'suggestions', label: 'Suggestions', icon: 'message', perm: 'suggestions', mod: './suggestions.js' },
  { id: 'site', label: 'Site editor', icon: 'palette', perm: 'site', mod: './site-editor.js' },
  { id: 'team', label: 'Team', icon: 'users', perm: 'team', mod: './team.js' },
  { id: 'keys', label: 'Keys and health', icon: 'key', perm: 'keys', mod: './keys.js' },
  { id: 'security', label: 'Security', icon: 'shield', perm: 'keys', mod: './security.js' },
  { id: 'audit', label: 'Audit log', icon: 'log', perm: 'audit', mod: './audit.js' },
];
const BOTTOM = ['overview', 'live', 'films', 'payments', 'analytics', 'people', 'site', 'suggestions'];

let me = null, auth = null, fb = null;

async function start() {
  initTheme();
  if (MOCK) {
    if (/[?&]signin(&|$)/.test(location.search)) return signIn(); // preview the sign-in screen
    setTokenSource(async () => 'mock');
  } else {
    fb = await loadFirebase();
    auth = fb.auth;
    await auth.authStateReady();
    setTokenSource(async () => { if (!auth.currentUser) throw new Error('signed-out'); return auth.currentUser.getIdToken(); });
    if (!auth.currentUser || auth.currentUser.isAnonymous) return signIn();
  }
  try {
    me = await adm('/me');
  } catch (e) {
    if (e.code === 'not-staff' || e.status === 403) {
      // Maybe a fresh invite: try to claim it, then refresh the token for the new role claim.
      try {
        await adm('/claim-invite', { method: 'POST' });
        await auth.currentUser.getIdToken(true);
        me = await adm('/me');
      } catch (e2) { return signIn(e2.message || e.message); }
    } else return signIn(e.message);
  }
  if (!MOCK) adm('/bypass', { method: 'POST' }).catch(() => {});
  shell();
  addEventListener('hashchange', route);
  route();
}

function signIn(error = '') {
  const email = new URLSearchParams(location.search).get('email') || '';
  app.innerHTML = `<div class="gate">
  <aside class="gate-brand">
    <img class="gate-logo" src="/img/logo-full.webp" alt="LumenDeo.TV" width="405" height="409">
    <h2>Admin console</h2>
    <p>Films, payments, viewers and the site, in one place.</p>
  </aside>
  <main class="gate-main"><div class="gate-card">
    <h1>Team sign-in</h1>
    <p class="lede">Use the email address you were invited with.</p>
    ${error ? `<div class="notice notice--bad" role="alert">${icon('alert')}<span>${esc(error)}</span></div>` : ''}
    <form data-email novalidate>
      <div class="field"><label for="ad-email">Email</label><input class="input" id="ad-email" type="email" inputmode="email" autocomplete="username" required value="${esc(email)}"></div>
      <div class="field"><label for="ad-pass">Password</label><div class="pw-wrap"><input class="input" id="ad-pass" type="password" autocomplete="current-password" required>
        <button class="pw-toggle" type="button" data-eye aria-label="Show the password">${icon('eye')}</button></div></div>
      <span class="field-error" role="alert" data-err></span>
      <button class="btn btn--block" type="submit">${icon('arrow-right')}Sign in</button>
      <button class="btn btn--quiet btn--small" type="button" data-reset>Set or reset password</button>
    </form>
    <div class="or-row">or</div>
    <button class="btn btn--quiet btn--block" type="button" data-google>${icon('google')}Continue with Google</button>
  </div>
  <p class="gate-foot">New invite with no password yet? Enter your email and choose "Set or reset password".</p></main></div>`;
  app.querySelector(email ? '#ad-pass' : '#ad-email')?.focus();
  app.querySelector('[data-eye]').addEventListener('click', (e) => {
    const i = app.querySelector('#ad-pass'); const show = i.type === 'password';
    i.type = show ? 'text' : 'password'; e.currentTarget.innerHTML = icon(show ? 'eye-off' : 'eye');
    e.currentTarget.setAttribute('aria-label', show ? 'Hide the password' : 'Show the password');
  });
  const m = fb?.m;
  app.querySelector('[data-google]').addEventListener('click', async (e) => {
    busy(e.currentTarget, true);
    try { if (auth.currentUser?.isAnonymous) await m.signOut(auth); await m.signInWithPopup(auth, new m.GoogleAuthProvider()); location.reload(); }
    catch (err) { busy(e.currentTarget, false); toast(err.message); }
  });
  app.querySelector('[data-email]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('[type=submit]');
    busy(btn, true);
    try { if (auth.currentUser?.isAnonymous) await m.signOut(auth); await m.signInWithEmailAndPassword(auth, e.target.querySelector('#ad-email').value.trim(), e.target.querySelector('#ad-pass').value); location.reload(); }
    catch (err) { busy(btn, false); e.target.querySelector('[data-err]').textContent = /invalid|wrong|not-found/.test(err.code) ? 'That email and password do not match.' : err.message; }
  });
  app.querySelector('[data-reset]').addEventListener('click', async () => {
    const email = app.querySelector('#ad-email').value.trim();
    if (!email) { app.querySelector('[data-err]').textContent = 'Enter your email first.'; return; }
    try { await m.sendPasswordResetEmail(auth, email); toast('Check your email for a link to set your password.'); } catch (err) { toast(err.message); }
  });
}

const allowed = (s) => me.perms.includes(s.perm);

function shell() {
  const nav = SCREENS.filter(allowed);
  app.innerHTML = `<a class="skip-link" href="#adm-main">Skip to content</a><div class="adm-shell">
    <aside class="adm-side" aria-label="Admin">
      <a class="brand" href="/" target="_blank" rel="noopener" aria-label="LumenDeo.TV, open the site"><img src="/img/logo-mark.png" alt="" width="34" height="34"><span><strong>LumenDeo.TV</strong><small>Admin console</small></span></a>
      <nav class="adm-nav" aria-label="Screens">${nav.map((s) => `<a href="#/${s.id}" data-nav="${s.id}">${icon(s.icon)}${esc(s.label)}</a>`).join('')}</nav>
      <div class="foot"><div class="who"><span class="avatar" aria-hidden="true">${esc(String(me.name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase())}</span><span><strong>${esc(me.name)}</strong><span class="soft">${esc(me.roleLabel)}</span></span></div>
        <div class="actions"><button class="btn btn--quiet btn--small" type="button" data-theme-toggle>${icon('moon')}Theme</button>
        ${MOCK ? '' : `<button class="btn btn--quiet btn--small" type="button" data-signout>${icon('logout')}Sign out</button>`}</div></div>
    </aside>
    <div class="adm-main">
      <header class="adm-top"><h1 data-title>Overview</h1>${MOCK ? `<span class="sample-flag">${icon('info')}Sample data</span>` : ''}
        <button class="search-btn" type="button" data-search aria-label="Search (Ctrl K)">${icon('search')}<span>Search</span><kbd>Ctrl K</kbd></button>
        <button class="icon-btn" type="button" data-theme-toggle aria-label="Switch theme">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button>
      </header>
      <main class="adm-content" id="adm-main" tabindex="-1"></main>
    </div>
    <nav class="adm-bottom" aria-label="Screens">${nav.filter((s) => BOTTOM.includes(s.id)).slice(0, 4).map((s) => `<a href="#/${s.id}" data-nav="${s.id}">${icon(s.icon)}${esc(s.label.split(' ')[0])}</a>`).join('')}
      <button type="button" data-more aria-haspopup="menu">${icon('menu')}More</button></nav>
  </div>`;
  app.querySelectorAll('[data-theme-toggle]').forEach((b) => b.addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', b)));
  app.querySelector('[data-signout]')?.addEventListener('click', async () => { await fb.m.signOut(auth); location.reload(); });
  app.querySelector('[data-search]').addEventListener('click', palette);
  app.querySelector('[data-more]').addEventListener('click', (e) => {
    let m = document.querySelector('.more-menu');
    if (m) { m.remove(); return; }
    m = document.createElement('div');
    m.className = 'popover more-menu';
    m.style.cssText = 'position:fixed;right:8px;bottom:76px;display:grid;z-index:50;max-height:70vh;overflow:auto';
    m.innerHTML = `${nav.map((s) => `<a href="#/${s.id}">${icon(s.icon)}${esc(s.label)}</a>`).join('')}<hr>${MOCK ? '' : `<button class="row" type="button" data-so>${icon('logout')}Sign out</button>`}`;
    document.body.append(m);
    m.addEventListener('click', async (ev) => { if (ev.target.closest('[data-so]')) { await fb.m.signOut(auth); location.reload(); } m.remove(); });
  });
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); } });
}

let current = null;
async function route() {
  const [, id = 'overview', ...rest] = (location.hash || '#/overview').split('/');
  const screen = SCREENS.find((s) => s.id === id && allowed(s)) || SCREENS.find(allowed);
  document.querySelectorAll('[data-nav]').forEach((a) => { if (a.dataset.nav === screen.id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const main = app.querySelector('#adm-main');
  const title = app.querySelector('[data-title]');
  if (current?.destroy) current.destroy();
  main.innerHTML = '';
  const setTitle = (t) => { title.textContent = t; document.title = `${t} — LumenDeo.TV admin`; };
  setTitle(screen.label);
  try {
    const mod = await import(screen.mod);
    current = (await mod.render({ main, me, params: rest.map(decodeURIComponent), setTitle, mock: MOCK })) || null;
  } catch (e) {
    main.innerHTML = `<div class="panel"><div class="notice notice--bad">${icon('alert')}<span>${esc(e.message || 'This screen could not load.')}</span></div></div>`;
  }
  main.focus({ preventScroll: true });
}

// Ctrl/Cmd K: films, people, payments and settings.
function palette() {
  if (document.querySelector('.cmdk')) return;
  const d = document.createElement('dialog');
  d.className = 'cmdk';
  d.setAttribute('aria-label', 'Search');
  d.innerHTML = `<input type="search" placeholder="Search films, people, payments, settings…" aria-label="Search" role="combobox" aria-expanded="true" aria-controls="cmdk-list"><ul id="cmdk-list" role="listbox"></ul>`;
  document.body.append(d);
  const input = d.querySelector('input'), list = d.querySelector('ul');
  let results = [], sel = 0, t;
  const draw = () => {
    list.innerHTML = results.length ? results.map((r, i) => `<li><a role="option" href="${esc(r.href)}" aria-selected="${i === sel}">${icon({ film: 'film', person: 'user', payment: 'card', screen: 'arrow-right' }[r.type] || 'search')}<span>${esc(r.label)}</span><span class="soft">${esc(r.sub || '')}</span></a></li>`).join('')
      : `<li class="soft" style="padding:0.8rem">${input.value.trim().length < 2 ? 'Type at least two letters, a phone number or a payment reference.' : 'No matches.'}</li>`;
  };
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => { try { results = (await adm(`/search?q=${encodeURIComponent(input.value.trim())}`)).results; } catch { results = []; } sel = 0; draw(); }, 220); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(results.length - 1, sel + 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
    if (e.key === 'Enter' && results[sel]) { location.hash = results[sel].href; d.close(); }
  });
  list.addEventListener('click', () => setTimeout(() => d.close(), 0));
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  draw();
  d.showModal();
  input.focus();
}

start().catch((e) => { app.innerHTML = `<div class="adm-signin"><div class="panel"><p>${esc(e.message)}</p><button class="btn" type="button" data-retry>Try again</button></div></div>`; app.querySelector('[data-retry]').addEventListener('click', () => location.reload()); });
