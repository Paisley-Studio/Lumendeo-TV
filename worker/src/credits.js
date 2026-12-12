// Free credits and referral links. Both require a linked (Google or email) account.
// Nothing is ever looked up or spent by phone number.
import { Firestore, q, where } from './firestore.js';
import { publishedSite, isLive } from './site.js';
import { accessExpiry } from './fulfil.js';
import { entitlementActive } from './checkout.js';
import { shard } from './stats.js';
import { HttpError, bad, json, readJson, rateLimit, clientKey, randomId, ID } from './util.js';

const requireLinked = (user) => {
  if (user.anonymous) throw new HttpError(403, 'link-required', 'Save your films to a Google or email account first.');
};

export const availableCreditsQuery = (uid, limit = 50) => q('credits', {
  filters: [where('uid', '==', uid), where('status', '==', 'available'), where('expiresAt', '>', Date.now())],
  order: [['expiresAt', 'asc']],
  limit,
});

// One transaction: spend the soonest-expiring credit and create the entitlement.
// Two simultaneous redemptions contend on the same credit document; Firestore lets only
// one commit, and the retry then finds the film already unlocked.
export async function redeem(env, req, user) {
  requireLinked(user);
  const body = await readJson(req);
  if (!ID.test(body.filmId || '')) throw bad('invalid', 'Unknown film');
  await rateLimit(env, 'RL_CHECKOUT', `cr:${user.uid}`, { limit: 6, period: 60 });
  const cfg = await publishedSite(env);
  if (!cfg.rules.credits) throw new HttpError(503, 'credits-off', 'Credits cannot be used right now.');
  const db = new Firestore(env);
  const now = Date.now();
  const result = await db.transaction(async (tx) => {
    const [film, ent, u] = await tx.getAll([`films/${body.filmId}`, `entitlements/${user.uid}_${body.filmId}`, `users/${user.uid}`]);
    if (!film || !isLive(film, now)) throw new HttpError(404, 'film-unavailable', 'This film is not available right now.');
    if (u?.blocked) throw new HttpError(403, 'blocked', 'This account cannot use credits. Please contact us.');
    if (entitlementActive(ent, film, now)) throw new HttpError(409, 'owned', 'You already have this film.');
    const [credit] = await tx.query(availableCreditsQuery(user.uid, 1));
    if (!credit) throw new HttpError(409, 'no-credits', 'You have no free credits left.');
    tx.write(
      db.merge(`credits/${credit.id}`, { status: 'used', usedOnFilmId: film.id, usedAt: now }),
      db.set(`entitlements/${user.uid}_${film.id}`, { uid: user.uid, filmId: film.id, source: 'credit', sourceRef: credit.id, grantedAt: now, ...accessExpiry(film, cfg.rules, now), revoked: false }),
      db.inc(`users/${user.uid}`, { creditBalance: -1 }),
      db.inc(shard(), { 'credit.used': 1, [`credit.film.${film.id}`]: 1 }),
    );
    return { creditId: credit.id };
  });
  return json({ status: 'unlocked', ...result });
}

export async function createReferral(env, req, user) {
  requireLinked(user);
  const cfg = await publishedSite(env);
  if (!cfg.rules.referrals) throw new HttpError(503, 'referrals-off', 'Invite links are switched off right now.');
  const db = new Firestore(env);
  const u = await db.get(`users/${user.uid}`);
  if (u?.blocked) throw new HttpError(403, 'blocked', 'This account cannot invite friends.');
  if (u?.referralCode) {
    const r = await db.get(`referrals/${u.referralCode}`);
    if (r) return json({ code: u.referralCode, clicks: r.clicks || 0, conversions: r.conversions || 0, creditsEarned: r.creditsEarned || 0 });
  }
  for (let i = 0; i < 5; i++) {
    const code = randomId(7).replace(/[^A-Za-z0-9]/g, '');
    try {
      await db.commit([
        db.create(`referrals/${code}`, { uid: user.uid, clicks: 0, conversions: 0, creditsEarned: 0, createdAt: Date.now(), disabled: false }),
        db.merge(`users/${user.uid}`, { referralCode: code, ...(u ? {} : { createdAt: Date.now(), creditBalance: 0, blocked: false }) }),
      ]);
      return json({ code, clicks: 0, conversions: 0, creditsEarned: 0 });
    } catch (e) { if (e.code !== 'precondition') throw e; }
  }
  throw new HttpError(500, 'server', 'Could not create a link. Please try again.');
}

// Count clicks, de-duplicated per visitor per code per day without storing who clicked.
export async function referralClick(env, req) {
  const body = await readJson(req, 1024);
  const code = String(body.code || '');
  if (!/^[A-Za-z0-9]{4,16}$/.test(code)) return json({ ok: true });
  const who = await clientKey(req, env);
  await rateLimit(env, 'RL_TRACK', `rc:${who}`, { limit: 10, period: 60 });
  const db = new Firestore(env);
  const day = new Date().toISOString().slice(0, 10);
  const dedupe = `refClicks/${code}_${day}_${who.slice(0, 16)}`;
  try {
    await db.commit([
      db.create(dedupe, { at: Date.now() }), // removed by the nightly job after two days
      db.inc(`referrals/${code}`, { clicks: 1 }, { mustExist: true }),
      db.inc(shard(), { 'ref.clicks': 1 }),
    ]);
  } catch (e) { if (e.code !== 'precondition') return json({ ok: true }); }
  return json({ ok: true });
}
