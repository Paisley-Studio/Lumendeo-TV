// Small fetch wrapper for the Worker API. Signed-in calls fetch the ID token lazily,
// so public pages never load Firebase until it is needed.
export class ApiError extends Error {
  constructor(status, code, message, data) { super(message || code); this.status = status; this.code = code; this.data = data; }
}

let tokenSource = null;
export const setTokenSource = (fn) => { tokenSource = fn; };

export async function api(path, { method = 'GET', body, auth = false, signal, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined && !(body instanceof Blob)) h['content-type'] = 'application/json';
  if (auth) {
    if (!tokenSource) throw new ApiError(401, 'no-auth', 'Not signed in');
    h.authorization = `Bearer ${await tokenSource()}`;
  }
  let res;
  try {
    // Nothing waits forever: plain calls give up after 15 seconds (uploads keep their own signal).
    const sig = signal || (body instanceof Blob ? undefined : AbortSignal.timeout(15000));
    res = await fetch(path, { method, headers: h, body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body), signal: sig, credentials: 'same-origin' });
  } catch (e) {
    if (e.name === 'TimeoutError') throw new ApiError(0, 'timeout', 'The server is taking too long. Check your connection and try again.');
    if (e.name === 'AbortError') throw e;
    throw new ApiError(0, 'network', 'Network error');
  }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json().catch(() => ({})) : await res.text();
  if (!res.ok) throw new ApiError(res.status, data?.error || `http-${res.status}`, data?.message, data);
  return data;
}

// Data injected into the page by the Worker (catalogue, copy, rules).
let boot;
export function bootData() {
  if (boot) return boot;
  const el = document.getElementById('boot');
  try { boot = el ? JSON.parse(el.textContent) : {}; } catch { boot = {}; }
  return boot;
}

export function t(key, vars = {}) {
  const raw = bootData().copy?.[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}

export function price(cents, currency = bootData().rules?.currency || 'KES') {
  const v = cents / 100;
  return `${currency} ${Number.isInteger(v) ? v.toLocaleString('en-KE') : v.toFixed(2)}`;
}

export function toast(msg) {
  let region = document.querySelector('.toast-region');
  if (!region) { region = document.createElement('div'); region.className = 'toast-region'; region.setAttribute('role', 'status'); document.body.append(region); }
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  region.append(el);
  setTimeout(() => el.remove(), 4200);
}

export const icon = (name, cls = '') => `<svg class="icon ${cls}" aria-hidden="true"><use href="/img/icons.svg#${name}"/></svg>`;

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Films the viewer has unlocked in this browser (a hint for button labels only;
// the Worker decides access).
export const owned = {
  get: () => { try { return JSON.parse(localStorage.getItem('ld-owned') || '[]'); } catch { return []; } },
  add(id) { const s = new Set(this.get()); s.add(id); localStorage.setItem('ld-owned', JSON.stringify([...s])); },
  has(id) { return this.get().includes(id); },
  remove(id) { localStorage.setItem('ld-owned', JSON.stringify(this.get().filter((x) => x !== id))); },
};
