// /setup: one-time creation of the first Owner (email and password), after VHR's setup page.
// Guarded three ways: the SETUP_SECRET held only on the server, a switch in Admin > Security
// (it turns itself off after a successful run), and it refuses to run while an Owner exists.
import { Firestore, q, where } from './firestore.js';
import { HttpError, json, readJson, rateLimit, clientKey } from './util.js';
import { createPasswordUser, setClaims, deleteAuthUser } from './auth.js';
import { audit } from './audit.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOCK = 'settings/setupLock';

// Constant-time comparison of the typed secret with SETUP_SECRET.
async function sameSecret(given, expected) {
  if (typeof given !== 'string' || !given || !expected) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, expected].map((v) => crypto.subtle.digest('SHA-256', enc.encode(v))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export function passwordProblem(pw, { email = '', name = '' } = {}) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Use at least 10 characters.';
  if (pw.length > 128) return 'Use at most 128 characters.';
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw)) return 'Mix upper and lower case letters and at least one number.';
  const low = pw.toLowerCase();
  const local = email.split('@')[0].toLowerCase();
  if ((local.length > 3 && low.includes(local)) || name.toLowerCase().split(/\s+/).some((w) => w.length > 3 && low.includes(w))) return 'Do not use your name or email in the password.';
  return '';
}

export async function setupState(env) {
  const db = new Firestore(env);
  const [sec, owners] = await Promise.all([
    db.get('settings/security'),
    db.query(q('staff', { filters: [where('role', '==', 'owner'), where('active', '==', true)], limit: 1 })),
  ]);
  return { disabled: sec?.setupDisabled === true, ownerExists: owners.length > 0, configured: !!env.SETUP_SECRET, security: sec || {} };
}

export async function setupStatus(env) {
  const s = await setupState(env);
  return json({ open: !s.disabled && !s.ownerExists && s.configured, disabled: s.disabled, ownerExists: s.ownerExists, configured: s.configured }, 200, { 'cache-control': 'no-store' });
}

export async function bootstrap(env, req) {
  await rateLimit(env, 'RL_CHECKOUT', `setup:${await clientKey(req, env)}`, { limit: 5, period: 600 });
  const s = await setupState(env);
  if (s.disabled) throw new HttpError(404, 'not-found', 'This page is not available. Setup is switched off in Admin > Security.');
  if (!s.configured) throw new HttpError(503, 'not-configured', 'SETUP_SECRET is not set on the server yet. See SETUP.md.');
  const b = await readJson(req, 4096);
  if (!(await sameSecret(b.secret, env.SETUP_SECRET))) throw new HttpError(403, 'bad-secret', 'The setup secret is incorrect.');
  if (s.ownerExists) throw new HttpError(409, 'already-done', 'An Owner already exists. Sign in at /admin.');

  const name = String(b.name || '').trim().slice(0, 80);
  const email = String(b.email || '').trim().toLowerCase().slice(0, 190);
  if (!name) throw new HttpError(400, 'invalid', 'Enter your full name.');
  if (!EMAIL.test(email)) throw new HttpError(400, 'invalid', 'Enter a valid email address.');
  const problem = passwordProblem(b.password, { email, name });
  if (problem) throw new HttpError(400, 'invalid', problem);

  // Only one run can pass this line at a time. A lock left by a crashed run expires after 10 minutes.
  const db = new Firestore(env);
  const takeLock = () => db.commit([db.create(LOCK, { at: Date.now() })]);
  try { await takeLock(); } catch (e) {
    if (e.code !== 'precondition') throw e;
    const lock = await db.get(LOCK);
    if (lock && Date.now() - lock.at < 10 * 60e3) throw new HttpError(409, 'busy', 'Setup is already running. Try again in a few minutes.');
    await db.commit([db.delete(LOCK)]);
    await takeLock();
  }

  let uid = null;
  try {
    try { uid = (await createPasswordUser(env, { email, password: b.password, name })).localId; } catch (e) {
      if (/EMAIL_EXISTS/.test(e.message)) throw new HttpError(409, 'email-exists', 'An account with this email already exists. Use another email address.');
      throw e;
    }
    await setClaims(env, uid, { role: 'owner' });
    const now = Date.now();
    await db.commit([
      db.set(`staff/${uid}`, { name, email, role: 'owner', active: true, joinedAt: now, invitedBy: 'setup-page' }),
      db.merge('settings/security', { setupDisabled: true, setupRunAt: now, updatedAt: now, updatedBy: name }),
      db.delete(LOCK),
    ]);
  } catch (e) {
    if (uid) await deleteAuthUser(env, uid).catch(() => {});
    await db.commit([db.delete(LOCK)]).catch(() => {});
    throw e;
  }
  await audit(env, { uid, name, role: 'owner' }, 'setup.owner', `staff/${uid}`, { after: { name, email, role: 'owner' }, note: 'First Owner created from the setup page. The setup page switched itself off.' });
  return json({ ok: true, email });
}
