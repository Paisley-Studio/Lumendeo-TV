// /setup: create the first Owner once. The Worker checks the setup secret, refuses while an Owner
// exists, and switches this page off when it succeeds (Admin > Security can keep it off for good).
import { busy } from '/js/bubble.js';

const $ = (s) => document.querySelector(s);
const form = $('[data-form]'), note = $('[data-note]'), err = $('[data-err]');
const icon = (n) => `<svg class="icon" aria-hidden="true"><use href="/img/icons.svg#${n}"/></svg>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const notice = (kind, ic, html) => `<div class="notice ${kind === 'bad' ? 'notice--bad' : kind === 'good' ? 'notice--good' : ''}" role="${kind === 'bad' ? 'alert' : 'status'}">${icon(ic)}<span>${html}</span></div>`;

async function call(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { 'content-type': 'application/json' }, credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || `Error ${res.status}`), { status: res.status, code: data.error });
  return data;
}

// Mirrors the Worker's rule, so people see problems before they press the button.
function passwordProblem(pw, email, name) {
  if (pw.length < 10) return 'Use at least 10 characters.';
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw)) return 'Mix upper and lower case letters and at least one number.';
  const low = pw.toLowerCase(), local = email.split('@')[0].toLowerCase();
  if ((local.length > 3 && low.includes(local)) || name.toLowerCase().split(/\s+/).some((w) => w.length > 3 && low.includes(w))) return 'Do not use your name or email in the password.';
  return '';
}
function score(pw) {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 10) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (pw.length >= 14 || /[^A-Za-z0-9]/.test(pw)) s++;
  return Math.max(1, s);
}

document.querySelectorAll('[data-eye]').forEach((b) => b.addEventListener('click', () => {
  const input = document.getElementById(b.dataset.eye);
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  b.innerHTML = icon(show ? 'eye-off' : 'eye');
  b.setAttribute('aria-label', `${show ? 'Hide' : 'Show'} ${b.dataset.eye === 's-secret' ? 'the setup secret' : 'the password'}`);
}));
form.password.addEventListener('input', () => { $('[data-meter]').dataset.score = String(score(form.password.value)); });

function closed(html) {
  form.remove();
  note.innerHTML = html;
}

async function init() {
  try {
    const s = await call('/api/setup/status');
    if (s.disabled) return closed(notice('info', 'lock', 'This page is switched off for security. An Owner can turn it back on in Admin &gt; Security.'));
    if (s.ownerExists) return closed(notice('info', 'check', 'LumenDeo.TV is already set up. <a href="/admin/">Sign in to the admin</a>.'));
    if (!s.configured) note.innerHTML = notice('bad', 'alert', 'The setup secret (SETUP_SECRET) is not set on the server yet, so setup cannot run. See SETUP.md, step 6.');
    form.hidden = false;
    form.secret.focus();
  } catch (e) {
    note.innerHTML = notice('bad', 'alert', `Could not reach the server. ${esc(e.message)}`);
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  err.textContent = '';
  const v = Object.fromEntries(new FormData(form));
  v.name = v.name.trim(); v.email = v.email.trim().toLowerCase();
  const fail = (msg, field) => { err.textContent = msg; if (field) form[field].focus(); };
  if (!v.secret) return fail('Enter the setup secret.', 'secret');
  if (!v.name) return fail('Enter your full name.', 'name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return fail('Enter a valid email address.', 'email');
  const p = passwordProblem(v.password, v.email, v.name);
  if (p) return fail(p, 'password');
  if (v.password !== v.password2) return fail('The two passwords do not match.', 'password2');
  const btn = form.querySelector('[type=submit]');
  busy(btn, true);
  try {
    await call('/api/setup', { method: 'POST', body: JSON.stringify({ secret: v.secret, name: v.name, email: v.email, password: v.password }) });
    $('[data-card]').innerHTML = `<div class="gate-done"><span class="tick">${icon('check')}</span><h1>You are the Owner</h1>
      <p class="lede" style="margin:0">Your account <strong>${esc(v.email)}</strong> is ready. This page has switched itself off.</p>
      <a class="btn btn--block" href="/admin/?email=${encodeURIComponent(v.email)}">${icon('arrow-right')}Sign in to the admin</a></div>`;
  } catch (e2) {
    busy(btn, false);
    fail(e2.message, e2.code === 'bad-secret' ? 'secret' : e2.code === 'email-exists' ? 'email' : null);
  }
});

init();
