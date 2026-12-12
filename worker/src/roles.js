// Staff roles and permissions. Enforced on every /api/admin call; mirrored in firestore.rules.
import { authenticate } from './auth.js';
import { Firestore } from './firestore.js';
import { HttpError } from './util.js';

export const ROLES = {
  owner: 'Owner',
  manager: 'Manager',
  editor: 'Editor',
  support: 'Support',
  analyst: 'Analyst',
};

const ALL = [
  'overview', 'live', 'live.names', 'reports', 'reports.money', 'films', 'films.delete', 'people', 'people.delete',
  'payments', 'payments.refund', 'recheck', 'credits', 'credits.unlimited', 'promos', 'referrals', 'suggestions',
  'site', 'team', 'keys', 'audit', 'health',
];

export const PERMS = {
  owner: new Set(ALL),
  manager: new Set(ALL.filter((p) => !['keys', 'team', 'payments.refund', 'films.delete', 'people.delete'].includes(p))),
  editor: new Set(['overview', 'films', 'suggestions', 'site']),
  support: new Set(['overview', 'people', 'payments', 'recheck', 'credits']),
  analyst: new Set(['overview', 'live', 'reports']),
};

export const can = (role, perm) => !!PERMS[role]?.has(perm);
export const permsFor = (role) => [...(PERMS[role] || [])];

// Verifies the token, the role claim and the live staff record on every request,
// so removing someone takes effect immediately even if their token is still valid.
export async function requireStaff(env, req, perm, ctx) {
  const user = await authenticate(env, req);
  if (!user.role || !PERMS[user.role]) throw new HttpError(403, 'not-staff', 'This account is not on the team.');
  const db = new Firestore(env);
  const staff = await db.get(`staff/${user.uid}`);
  if (!staff || staff.active !== true || staff.role !== user.role) throw new HttpError(403, 'not-staff', 'Your access has been removed or changed. Sign in again.');
  if (perm && !can(staff.role, perm)) throw new HttpError(403, 'forbidden', 'Your role does not allow this.');
  if (ctx && (!staff.lastSeenAt || Date.now() - staff.lastSeenAt > 10 * 60e3)) {
    ctx.waitUntil(db.commit([db.merge(`staff/${user.uid}`, { lastSeenAt: Date.now() })]).catch(() => {}));
  }
  return { ...user, role: staff.role, name: staff.name || user.email, staff };
}
