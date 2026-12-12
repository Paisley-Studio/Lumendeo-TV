// Shared helpers: responses, errors, input validation, ids, rate limits.

export class HttpError extends Error {
  constructor(status, code, message, extra) { super(message || code); this.status = status; this.code = code; this.extra = extra; }
}
export const bad = (code, message, extra) => new HttpError(400, code, message, extra);
export const forbidden = (message = 'You do not have permission to do that.') => new HttpError(403, 'forbidden', message);
export const notFound = (message = 'Not found') => new HttpError(404, 'not-found', message);

const SEC_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'cache-control': 'no-store',
};

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...SEC_HEADERS, ...headers } });
}

export function errorResponse(e) {
  if (e instanceof HttpError) return json({ error: e.code, message: e.message, ...(e.extra || {}) }, e.status);
  return json({ error: 'server', message: 'Something went wrong on our side. Please try again.' }, 500);
}

export async function readJson(req, max = 32 * 1024) {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > max) throw bad('too-large', 'Request too large');
  const text = await req.text();
  if (text.length > max) throw bad('too-large', 'Request too large');
  if (!text) return {};
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0;
    return v;
  } catch { throw bad('bad-json', 'Invalid request body'); }
}

// ---------- input validation ----------
const CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g;
export function str(v, { max = 200, min = 0, required = false, name = 'value', pattern } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw bad('invalid', `${name} is required`);
    return '';
  }
  if (typeof v !== 'string') throw bad('invalid', `${name} must be text`);
  const s = v.replace(CTRL, '').trim();
  if (s.length > max) throw bad('invalid', `${name} is too long (max ${max})`);
  if (s.length < min) throw bad('invalid', `${name} is too short`);
  if (pattern && s && !pattern.test(s)) throw bad('invalid', `${name} is not valid`);
  return s;
}
export function int(v, { min = 0, max = Number.MAX_SAFE_INTEGER, name = 'value', required = true } = {}) {
  if ((v === undefined || v === null || v === '') && !required) return null;
  const n = typeof v === 'string' && /^-?\d+$/.test(v) ? Number(v) : v;
  if (!Number.isInteger(n) || n < min || n > max) throw bad('invalid', `${name} must be a whole number from ${min} to ${max}`);
  return n;
}
export const bool = (v) => v === true || v === 'true';
export const ID = /^[A-Za-z0-9_-]{1,64}$/;
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[A-Za-z]{2,24}$/;

// Kenyan mobile numbers: 07…, 01…, 254…, +254… → 2547…/2541…
export function normalisePhone(raw) {
  const d = String(raw || '').replace(/[\s\-().]/g, '').replace(/^\+/, '');
  const m = d.match(/^(?:254|0)?([17]\d{8})$/);
  return m ? `254${m[1]}` : null;
}

export function randomId(len = 20) {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let s = '';
  for (const b of bytes) s += a[b % a.length];
  return s;
}
export const reference = () => `LD${Date.now().toString(36).toUpperCase()}${randomId(8).toUpperCase()}`.replace(/[^A-Z0-9]/g, '');

// Nairobi date (UTC+3, no daylight saving) for daily buckets.
export const EAT = 3 * 3600e3;
export const dayKey = (ms = Date.now()) => new Date(ms + EAT).toISOString().slice(0, 10);
export const eatHour = (ms = Date.now()) => new Date(ms + EAT).getUTCHours();

export function b64url(bytes) {
  let s = '';
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function b64urlDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export const b64 = (bytes) => { let s = ''; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s); };
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const enc = new TextEncoder();

export async function sha256hex(data) {
  return hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data));
}

export function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ---------- rate limits ----------
// Uses the Workers Rate Limiting binding when configured; otherwise a per-isolate fallback.
const mem = new Map();
export async function rateLimit(env, binding, key, fallback = { limit: 10, period: 60 }) {
  const rl = env[binding];
  if (rl?.limit) {
    const { success } = await rl.limit({ key });
    if (!success) throw new HttpError(429, 'rate-limited', 'Too many attempts. Please wait a minute and try again.');
    return;
  }
  const now = Date.now();
  const k = `${binding}:${key}`;
  const e = mem.get(k);
  if (!e || now - e.t > fallback.period * 1000) { mem.set(k, { t: now, n: 1 }); return; }
  if (++e.n > fallback.limit) throw new HttpError(429, 'rate-limited', 'Too many attempts. Please wait a minute and try again.');
  if (mem.size > 5000) mem.clear();
}

// The client address is only used as a rate-limit and de-duplication key: it is run through
// HMAC with a key derived from VAULT_KEY and today's date, so the stored value cannot be
// reversed to an address and cannot be linked across days. The address itself is never stored.
let rlKey = null;
export async function clientKey(req, env) {
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  const day = new Date().toISOString().slice(0, 10);
  if (!env?.VAULT_KEY) return (await sha256hex(`rl:${day}:${ip}`)).slice(0, 24);
  rlKey ||= await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(`client-key:${env.VAULT_KEY}`)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', rlKey, enc.encode(`${day}:${ip}`))).slice(0, 24);
}

// ---------- device ----------
export function device(req, body = {}) {
  const ua = req.headers.get('user-agent') || '';
  const chMobile = req.headers.get('sec-ch-ua-mobile');
  const chModel = (req.headers.get('sec-ch-ua-model') || '').replace(/"/g, '').slice(0, 40);
  const chPlatform = (req.headers.get('sec-ch-ua-platform') || '').replace(/"/g, '');
  let os = 'Other';
  if (/Android/i.test(ua) || chPlatform === 'Android') os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Macintosh/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';
  let type = 'computer';
  if (/SmartTV|SMART-TV|Tizen|Web0S|webOS|HbbTV|BRAVIA|AFT[A-Z]|CrKey|GoogleTV|Android TV/i.test(ua)) type = 'tv';
  else if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) type = 'tablet';
  else if (/Mobi|iPhone|iPod/i.test(ua) || chMobile === '?1') type = 'phone';
  // iPad on iOS 13+ reports as a Mac; a touch-sized screen gives it away.
  if (os === 'macOS' && body.sw && body.sw <= 1366 && /Safari/i.test(ua) && body.touch) { type = 'tablet'; os = 'iOS'; }
  let browser = 'Other';
  if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/OPR|Opera|OPiOS/i.test(ua)) browser = 'Opera';
  else if (/Edg/i.test(ua)) browser = 'Edge';
  else if (/FBAN|FBAV|FB_IAB/i.test(ua)) browser = 'Facebook app';
  else if (/Instagram/i.test(ua)) browser = 'Instagram app';
  else if (/UCBrowser/i.test(ua)) browser = 'UC Browser';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/CriOS|Chrome/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';
  let model = '';
  if (os === 'iOS') model = /iPad/i.test(ua) || type === 'tablet' ? 'iPad' : 'iPhone';
  else if (chModel) model = chModel;
  else { const m = ua.match(/Android [\d.]+; (?:[a-z]{2}-[a-z]{2}; )?([^;)]+?)(?: Build|\))/i); if (m && m[1] !== 'K') model = m[1].trim().slice(0, 40); }
  const bot = /bot|crawl|spider|slurp|facebookexternalhit|WhatsApp\/|preview|headless|lighthouse|pingdom|uptime/i.test(ua);
  return { type, os, browser, model, app: !!body.app, bot, sw: Math.min(10000, Number(body.sw) || 0), sh: Math.min(10000, Number(body.sh) || 0) };
}
