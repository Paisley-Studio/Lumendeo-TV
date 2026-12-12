// The viewer's own account: profile, consent, county, merge, export and deletion.
import { Firestore, q, where } from './firestore.js';
import { verifyIdToken, deleteAuthUser } from './auth.js';
import { publishedSite, publicSettings, filmPublic, isLive } from './site.js';
import { availableCreditsQuery } from './credits.js';
import { entitlementActive } from './checkout.js';
import { HttpError, bad, json, readJson, str, rateLimit, randomId, EMAIL, ID } from './util.js';
import { audit } from './audit.js';

const COUNTY = /^(KE-(0[1-9]|[1-3][0-9]|4[0-7])|OUT)$/;

export async function getMe(env, req, user) {
  const db = new Firestore(env);
  const cfg = await publishedSite(env);
  const { mediaDomain } = await publicSettings(env);
  const [u, ents, credits, ref] = await Promise.all([
    db.get(`users/${user.uid}`),
    db.query(q('entitlements', { filters: [where('uid', '==', user.uid)], limit: 100 })),
    user.anonymous ? [] : db.query(availableCreditsQuery(user.uid, 50)),
    null,
  ]);
  const films = ents.length ? await db.getAll(ents.map((e) => `films/${e.filmId}`)) : [];
  const referral = u?.referralCode ? await db.get(`referrals/${u.referralCode}`) : ref;
  const now = Date.now();
  return json({
    user: {
      name: u?.name || '', email: user.email || '', linked: !user.anonymous, analyticsConsent: u?.analyticsConsent ?? null,
      county: u?.county || null, blocked: !!u?.blocked,
    },
    films: ents.map((e, i) => {
      const f = films[i];
      if (!f || f.status === 'archived') return null;
      const pub = filmPublic(f, cfg, mediaDomain);
      return { filmId: e.filmId, title: f.title, slug: f.slug, poster: pub.poster?.['480'] || null, active: entitlementActive(e, f, now) && (isLive(f, now) || !e.untilFilm), expiresAt: e.untilFilm ? f.expiresAt || null : e.expiresAt || null };
    }).filter(Boolean),
    creditsAvailable: credits.length,
    credits: credits.map((c) => ({ status: c.status, expiresAt: c.expiresAt })),
    referral: referral ? { code: u.referralCode, clicks: referral.clicks || 0, conversions: referral.conversions || 0, creditsEarned: referral.creditsEarned || 0 } : null,
  });
}

export async function patchMe(env, req, user) {
  const body = await readJson(req);
  const db = new Firestore(env);
  const u = await db.get(`users/${user.uid}`);
  const update = {};
  const writes = [];
  if (body.syncProfile && !user.anonymous) {
    if (user.email) update.email = user.email.toLowerCase().slice(0, 190);
    update.linkedAt = u?.linkedAt || Date.now();
  }
  if ('county' in body) {
    if (body.county !== null && !COUNTY.test(String(body.county))) throw bad('invalid', 'Unknown county');
    update.county = body.county;
  }
  if ('name' in body) { update.name = str(body.name, { max: 80, name: 'Name' }); update.nameLower = update.name.toLowerCase(); }
  if ('analyticsConsent' in body) {
    const yes = body.analyticsConsent === true;
    update.analyticsConsent = yes;
    update.consentAt = Date.now();
    // Withdrawing consent removes the name from past sessions too.
    if (!yes) {
      const sessions = await db.query(q('sessions', { filters: [where('uid', '==', user.uid)], limit: 400 }));
      for (const s of sessions) writes.push(db.merge(`sessions/${s.id}`, { uid: null, private: true, visitorId: randomId(12) }));
    }
  }
  if (!u) Object.assign(update, { createdAt: Date.now(), creditBalance: 0, blocked: false });
  writes.push(db.merge(`users/${user.uid}`, update));
  for (let i = 0; i < writes.length; i += 450) await db.commit(writes.slice(i, i + 450));
  return json({ ok: true });
}

// Merge an anonymous browser's purchases and credits into an existing linked account.
// Both ID tokens are verified; the move happens in one transaction.
export async function merge(env, req, target) {
  if (target.anonymous) throw new HttpError(400, 'invalid', 'Sign in to the account you want to keep first.');
  const body = await readJson(req, 8192);
  const from = await verifyIdToken(env, body.fromToken);
  if (!from.anonymous) throw new HttpError(400, 'invalid', 'Only a browser-only account can be merged.');
  if (from.uid === target.uid) return json({ ok: true, moved: 0 });
  await rateLimit(env, 'RL_CHECKOUT', `m:${target.uid}`, { limit: 5, period: 60 });
  const db = new Firestore(env);
  const now = Date.now();
  const moved = await db.transaction(async (tx) => {
    const [fu, tu] = await tx.getAll([`users/${from.uid}`, `users/${target.uid}`]);
    const [ents, credits, pays, progress] = await Promise.all([
      tx.query(q('entitlements', { filters: [where('uid', '==', from.uid)], limit: 100 })),
      tx.query(q('credits', { filters: [where('uid', '==', from.uid)], limit: 100 })),
      tx.query(q('payments', { filters: [where('uid', '==', from.uid)], limit: 100 })),
      tx.query(q('progress', { filters: [where('uid', '==', from.uid)], limit: 100 })),
    ]);
    const targetEnts = ents.length ? await tx.getAll(ents.map((e) => `entitlements/${target.uid}_${e.filmId}`)) : [];
    let n = 0;
    ents.forEach((e, i) => {
      const existing = targetEnts[i];
      const better = !existing || existing.revoked || (!existing.untilFilm && (e.untilFilm || (e.expiresAt || Infinity) > (existing.expiresAt || 0)));
      if (better) {
        const { id, __path, __updated, ...data } = e;
        tx.write(db.set(`entitlements/${target.uid}_${e.filmId}`, { ...data, uid: target.uid, mergedFrom: from.uid }));
      }
      tx.write(db.delete(`entitlements/${e.id}`));
      n++;
    });
    for (const c of credits) { tx.write(db.merge(`credits/${c.id}`, { uid: target.uid })); n++; }
    for (const p of pays) { tx.write(db.merge(`payments/${p.id}`, { uid: target.uid, mergedFrom: from.uid })); n++; }
    for (const p of progress) {
      tx.write(db.set(`progress/${target.uid}_${p.filmId}`, { uid: target.uid, filmId: p.filmId, pos: p.pos, updatedAt: p.updatedAt }));
      tx.write(db.delete(`progress/${p.id}`));
    }
    const fromBalance = fu?.creditBalance || 0;
    tx.write(db.merge(`users/${target.uid}`, {
      email: target.email || tu?.email || '',
      name: tu?.name || fu?.name || '',
      phone: tu?.phone || fu?.phone || '',
      county: tu?.county || fu?.county || null,
      analyticsConsent: tu?.analyticsConsent ?? fu?.analyticsConsent ?? null,
      firstPaidAt: Math.min(tu?.firstPaidAt || Infinity, fu?.firstPaidAt || Infinity) === Infinity ? null : Math.min(tu?.firstPaidAt || Infinity, fu?.firstPaidAt || Infinity),
      blocked: !!(tu?.blocked || fu?.blocked),
      ...(tu ? {} : { createdAt: now }),
      linkedAt: tu?.linkedAt || now,
    }, { transforms: [
      { fieldPath: 'creditBalance', increment: { integerValue: String(fromBalance) } },
      { fieldPath: 'paidCount', increment: { integerValue: String(fu?.paidCount || 0) } },
      { fieldPath: 'paidCents', increment: { integerValue: String(fu?.paidCents || 0) } },
    ] }));
    if (fu) tx.write(db.delete(`users/${from.uid}`));
    tx.write(db.delete(`streams/${from.uid}`));
    return n;
  });
  await deleteAuthUser(env, from.uid).catch(() => {});
  return json({ ok: true, moved });
}

async function collect(db, uid) {
  const [u, ents, credits, pays, progress, sessions, sugg] = await Promise.all([
    db.get(`users/${uid}`),
    db.query(q('entitlements', { filters: [where('uid', '==', uid)], limit: 500 })),
    db.query(q('credits', { filters: [where('uid', '==', uid)], limit: 500 })),
    db.query(q('payments', { filters: [where('uid', '==', uid)], limit: 500 })),
    db.query(q('progress', { filters: [where('uid', '==', uid)], limit: 500 })),
    db.query(q('sessions', { filters: [where('uid', '==', uid)], limit: 500 })),
    db.query(q('suggestions', { filters: [where('uid', '==', uid)], limit: 500 })),
  ]);
  const ref = u?.referralCode ? await db.get(`referrals/${u.referralCode}`) : null;
  const clean = (d) => { if (!d) return d; const { __path, __updated, ...rest } = d; return rest; };
  return { u, ents, credits, pays, progress, sessions, sugg, ref, clean };
}

export async function exportUserData(env, uid) {
  const db = new Firestore(env);
  const c = await collect(db, uid);
  return {
    exportedAt: new Date().toISOString(),
    account: c.clean(c.u),
    films: c.ents.map(c.clean),
    payments: c.pays.map((p) => { const { gatewayResponse, ...rest } = c.clean(p); return rest; }),
    credits: c.credits.map(c.clean),
    referral: c.clean(c.ref),
    resumePositions: c.progress.map(c.clean),
    viewing: c.sessions.map(c.clean),
    suggestions: c.sugg.map(c.clean),
  };
}

export async function exportMe(env, req, user) {
  await rateLimit(env, 'RL_CHECKOUT', `x:${user.uid}`, { limit: 3, period: 60 });
  const data = await exportUserData(env, user.uid);
  await audit(env, { uid: user.uid, name: 'Viewer (self)' }, 'self.export', `users/${user.uid}`);
  return json(data);
}

// Removes personal details but keeps the minimum payment record.
export async function deleteUserData(env, uid) {
  const db = new Firestore(env);
  const c = await collect(db, uid);
  const writes = [];
  for (const e of c.ents) writes.push(db.delete(`entitlements/${e.id}`));
  for (const x of c.credits) writes.push(db.delete(`credits/${x.id}`));
  for (const p of c.progress) writes.push(db.delete(`progress/${p.id}`));
  for (const s of c.sessions) writes.push(db.merge(`sessions/${s.id}`, { uid: null, private: true, visitorId: randomId(12) }));
  for (const s of c.sugg) writes.push(db.merge(`suggestions/${s.id}`, { uid: null, name: '', email: '' }));
  for (const p of c.pays) writes.push(db.merge(`payments/${p.id}`, { uid: `deleted-${randomId(8)}`, name: '', phone: '', email: '', deletedUser: true }));
  if (c.u?.referralCode) writes.push(db.merge(`referrals/${c.u.referralCode}`, { uid: null, disabled: true }));
  writes.push(db.delete(`users/${uid}`), db.delete(`streams/${uid}`));
  for (let i = 0; i < writes.length; i += 450) await db.commit(writes.slice(i, i + 450));
  await deleteAuthUser(env, uid).catch(() => {});
  return { removed: writes.length };
}

export async function deleteMe(env, req, user) {
  await rateLimit(env, 'RL_CHECKOUT', `d:${user.uid}`, { limit: 2, period: 60 });
  const r = await deleteUserData(env, user.uid);
  await audit(env, { uid: 'viewer', name: 'Viewer (self)' }, 'self.delete', 'users/(deleted)', { removed: r.removed });
  return json({ ok: true });
}

// Suggestions go through the Worker for rate limiting; the rules also allow strict direct creates.
export async function suggest(env, req, user) {
  const cfg = await publishedSite(env);
  if (!cfg.rules.suggestions) throw new HttpError(503, 'closed', 'Suggestions are closed for now.');
  await rateLimit(env, 'RL_TRACK', `sg:${user.uid}`, { limit: 3, period: 60 });
  const b = await readJson(req, 8192);
  const type = ['request', 'review', 'other'].includes(b.type) ? b.type : 'other';
  const doc = {
    uid: user.uid,
    type,
    filmId: typeof b.filmId === 'string' && ID.test(b.filmId) ? b.filmId : '',
    filmTitle: str(b.filmTitle, { max: 120, name: 'Film title' }),
    rating: type === 'review' && Number.isInteger(b.rating) && b.rating >= 1 && b.rating <= 5 ? b.rating : 0,
    message: str(b.message, { max: 2000, min: 2, required: true, name: 'Message' }),
    name: str(b.name, { max: 80, name: 'Name' }),
    email: str(b.email, { max: 120, name: 'Email', pattern: EMAIL }),
    status: 'new',
    assignee: null,
    createdAt: Date.now(),
  };
  const db = new Firestore(env);
  await db.commit([db.create(`suggestions/${randomId(20)}`, doc)]);
  return json({ ok: true });
}
