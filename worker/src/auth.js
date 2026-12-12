// Firebase ID token verification and the Google service-account access token.
// Keys and tokens are cached in isolate memory to stay inside the free plan's CPU budget.
import { HttpError, b64url, b64urlDecode, enc } from './util.js';

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let jwks = { keys: new Map(), exp: 0 };
let sa = null; // parsed service account
let saKey = null;
let gToken = { token: '', exp: 0 };

async function loadJwks() {
  if (Date.now() < jwks.exp && jwks.keys.size) return jwks.keys;
  const res = await fetch(JWKS_URL, { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!res.ok) throw new HttpError(503, 'auth-keys', 'Could not verify sign-in right now');
  const data = await res.json();
  const maxAge = Number((res.headers.get('cache-control') || '').match(/max-age=(\d+)/)?.[1] || 3600);
  const keys = new Map();
  for (const k of data.keys) {
    keys.set(k.kid, await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
  }
  jwks = { keys, exp: Date.now() + Math.min(maxAge, 6 * 3600) * 1000 };
  return keys;
}

// Verifies signature, algorithm, audience, issuer, expiry, issue time and subject.
export async function verifyIdToken(env, token) {
  if (!token || typeof token !== 'string' || token.length > 4096) throw new HttpError(401, 'unauthenticated', 'Please sign in');
  const parts = token.split('.');
  if (parts.length !== 3) throw new HttpError(401, 'unauthenticated', 'Please sign in');
  let header, claims;
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])));
  } catch { throw new HttpError(401, 'unauthenticated', 'Please sign in'); }
  if (header.alg !== 'RS256' || !header.kid) throw new HttpError(401, 'unauthenticated', 'Please sign in');
  let keys = await loadJwks();
  if (!keys.has(header.kid)) { jwks.exp = 0; keys = await loadJwks(); }
  const key = keys.get(header.kid);
  if (!key) throw new HttpError(401, 'unauthenticated', 'Please sign in again');
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlDecode(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new HttpError(401, 'unauthenticated', 'Please sign in again');
  const now = Math.floor(Date.now() / 1000);
  const project = env.FIREBASE_PROJECT_ID;
  if (claims.aud !== project || claims.iss !== `https://securetoken.google.com/${project}`) throw new HttpError(401, 'unauthenticated', 'Please sign in again');
  if (typeof claims.exp !== 'number' || claims.exp < now - 5) throw new HttpError(401, 'token-expired', 'Your sign-in expired. Please try again.');
  if (typeof claims.iat !== 'number' || claims.iat > now + 300) throw new HttpError(401, 'unauthenticated', 'Please sign in again');
  if (typeof claims.auth_time !== 'number' || claims.auth_time > now + 300) throw new HttpError(401, 'unauthenticated', 'Please sign in again');
  if (!claims.sub || typeof claims.sub !== 'string' || claims.sub.length > 128) throw new HttpError(401, 'unauthenticated', 'Please sign in again');
  return {
    uid: claims.sub,
    claims,
    anonymous: claims.firebase?.sign_in_provider === 'anonymous',
    provider: claims.firebase?.sign_in_provider,
    email: claims.email || '',
    emailVerified: !!claims.email_verified,
    role: typeof claims.role === 'string' ? claims.role : null,
    authTime: claims.auth_time,
  };
}

export async function authenticate(env, req) {
  const h = req.headers.get('authorization') || '';
  const m = h.match(/^Bearer (.+)$/);
  if (!m) throw new HttpError(401, 'unauthenticated', 'Please sign in');
  return verifyIdToken(env, m[1]);
}

// Sensitive actions (keys, refunds) need a sign-in within the last 5 minutes.
export function requireRecentSignIn(user, seconds = 300) {
  if (Math.floor(Date.now() / 1000) - user.authTime > seconds) {
    throw new HttpError(401, 'reauth', 'For your security, please sign in again to do this.');
  }
}

// ---------- service account ----------
function serviceAccount(env) {
  if (sa) return sa;
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new HttpError(503, 'not-configured', 'The server is not configured yet');
  try { sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT); } catch { throw new HttpError(503, 'not-configured', 'The service account secret is not valid JSON'); }
  return sa;
}

export function pemToDer(pem) {
  const b = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
}

export async function googleToken(env) {
  if (gToken.token && Date.now() < gToken.exp) return gToken.token;
  const s = serviceAccount(env);
  saKey ||= await crypto.subtle.importKey('pkcs8', pemToDer(s.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: s.private_key_id })));
  const body = b64url(enc.encode(JSON.stringify({
    iss: s.client_email,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/firebase https://www.googleapis.com/auth/cloud-platform',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })));
  const sig = b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', saKey, enc.encode(`${head}.${body}`)));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${head}.${body}.${sig}`,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    console.error('google token', res.status, data.error);
    throw new HttpError(503, 'google-auth', 'Could not reach the database');
  }
  gToken = { token: data.access_token, exp: Date.now() + (Number(data.expires_in || 3600) - 300) * 1000 };
  return gToken.token;
}

// ---------- Firebase Auth admin (Identity Toolkit REST) ----------
async function idt(env, path, body) {
  const token = await googleToken(env);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || 'auth error';
    throw new HttpError(res.status === 400 ? 400 : 502, 'auth-admin', msg);
  }
  return data;
}
export const lookupUsers = (env, { uids, emails }) => idt(env, 'accounts:lookup', uids ? { localId: uids } : { email: emails }).then((d) => d.users || []);
export const setClaims = (env, uid, claims) => idt(env, 'accounts:update', { localId: uid, customAttributes: JSON.stringify(claims || {}) });
export const revokeSessions = (env, uid) => idt(env, 'accounts:update', { localId: uid, validSince: String(Math.floor(Date.now() / 1000)) });
export const disableUser = (env, uid, disabled) => idt(env, 'accounts:update', { localId: uid, disableUser: disabled });
export const deleteAuthUser = (env, uid) => idt(env, 'accounts:delete', { localId: uid });
export const createAuthUser = (env, email) => idt(env, 'accounts', { email, emailVerified: false });
export const createPasswordUser = (env, { email, password, name }) => idt(env, 'accounts', { email, password, displayName: name, emailVerified: false });
