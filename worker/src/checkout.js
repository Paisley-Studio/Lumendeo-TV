// Checkout routes. Prices come from Firestore (film price or the default), never from the client.
// A film only unlocks after the Worker has confirmed the payment with Paystack.
import { Firestore, q, where } from './firestore.js';
import { publishedSite, isLive } from './site.js';
import { geo } from './stats.js';
import * as paystack from './paystack.js';
import { fulfil, markFailed, fulfilFree } from './fulfil.js';
import { HttpError, bad, json, readJson, str, normalisePhone, reference, rateLimit, clientKey, device, ID } from './util.js';

const STK_MS = 180_000;
const PROMO = /^[A-Z0-9]{3,24}$/;

export const entitlementActive = (ent, film, now = Date.now()) =>
  !!ent && !ent.revoked && (ent.untilFilm ? !!film && isLive(film, now) : !ent.expiresAt || ent.expiresAt > now);

async function loadContext(env, user, filmId) {
  if (!ID.test(filmId || '')) throw bad('invalid', 'Unknown film');
  const db = new Firestore(env);
  const cfg = await publishedSite(env);
  if (cfg.rules.maintenance) throw new HttpError(503, 'maintenance', 'LumenDeo.TV is being updated. Please try again shortly.');
  const [film, u, ent] = await db.getAll([`films/${filmId}`, `users/${user.uid}`, `entitlements/${user.uid}_${filmId}`]);
  if (!film || !isLive(film)) throw new HttpError(404, 'film-unavailable', 'This film is not available right now.');
  if (u?.blocked) throw new HttpError(403, 'blocked', 'This account cannot make purchases. Please contact us.');
  if (!u && !cfg.rules.signups) throw new HttpError(403, 'signups-closed', 'New sign-ups are paused for now.');
  if (entitlementActive(ent, film)) throw new HttpError(409, 'owned', 'You already have this film.');
  const base = Number.isInteger(film.priceCents) ? film.priceCents : cfg.rules.priceCents;
  return { db, cfg, film, u, base };
}

// Validates a promo code and prices it. Returns the amount to charge.
async function price(db, { code, film, base, uid }) {
  if (!code) return { amountCents: base, promo: null };
  if (!PROMO.test(code)) throw bad('promo-invalid', 'That promo code is not valid.');
  const p = await db.get(`promos/${code}`);
  const now = Date.now();
  if (!p || !p.active) throw bad('promo-invalid', 'That promo code is not valid.');
  if (p.expiresAt && p.expiresAt < now) throw bad('promo-expired', 'That promo code has expired.');
  if (p.startsAt && p.startsAt > now) throw bad('promo-invalid', 'That promo code is not active yet.');
  if (p.filmId && p.filmId !== film.id) throw bad('promo-invalid', 'That promo code is for a different film.');
  if (p.maxUses && (p.uses || 0) >= p.maxUses) throw bad('promo-used', 'That promo code has been fully used.');
  if (p.oncePerViewer !== false) {
    const used = await db.query(q('payments', { filters: [where('uid', '==', uid), where('promoCode', '==', code), where('status', '==', 'paid')], limit: 1 }));
    if (used.length) throw bad('promo-used', 'You have already used this promo code.');
  }
  let amount = base;
  if (p.kind === 'percent') amount = Math.round(base * (100 - Math.min(100, Math.max(0, p.value))) / 100);
  else if (p.kind === 'fixed') amount = Math.max(0, base - p.value);
  // Paystack's smallest M-PESA charge is KES 1; anything between 0 and 1 rounds to free.
  if (amount > 0 && amount < 100) amount = 100;
  return { amountCents: amount, promo: code };
}

async function referralFor(db, code, user, phone) {
  if (!code || !/^[A-Za-z0-9]{4,16}$/.test(code)) return null;
  const r = await db.get(`referrals/${code}`);
  if (!r || r.uid === user.uid || r.disabled) return null;
  if (phone) {
    const owner = await db.get(`users/${r.uid}`);
    if (owner?.phone && owner.phone === phone) return null; // self-referral by phone
  }
  return code;
}

function baseRecord(user, film, { amountCents, method, promo, referral, name, phone, src, req, body }) {
  const g = geo(req);
  return {
    uid: user.uid, filmId: film.id, filmTitle: film.title, amountCents, currency: 'KES', method, status: 'pending',
    name: name || '', nameLower: (name || '').toLowerCase(), phone: phone || '', email: (user.email || '').toLowerCase(), promoCode: promo || null, referralCode: referral || null,
    src: src || 'direct', loc: { country: g.country, county: g.county || null, network: g.network }, dev: device(req, body).type,
    createdAt: Date.now(), paidAt: null, failureReason: null, attempts: 1,
  };
}

export async function quote(env, req, user) {
  const body = await readJson(req);
  await rateLimit(env, 'RL_CHECKOUT', `q:${user.uid}`, { limit: 20, period: 60 });
  const ctx = await loadContext(env, user, body.filmId);
  const code = str(body.promo, { max: 24, name: 'Promo code' }).toUpperCase();
  const p = await price(ctx.db, { code, film: ctx.film, base: ctx.base, uid: user.uid });
  return json({ amountCents: p.amountCents, baseCents: ctx.base, promo: p.promo });
}

export async function mpesa(env, req, user) {
  const body = await readJson(req);
  await rateLimit(env, 'RL_CHECKOUT', `u:${user.uid}`, { limit: 6, period: 60 });
  await rateLimit(env, 'RL_CHECKOUT', `ip:${await clientKey(req, env)}`, { limit: 20, period: 60 });
  const ctx = await loadContext(env, user, body.filmId);
  const { db, cfg, film } = ctx;
  if (!cfg.rules.mpesa) throw new HttpError(503, 'payments-unavailable', 'M-PESA payments are switched off right now.');
  const name = str(body.name, { max: 80, required: true, name: 'Name' });
  const phone = normalisePhone(body.phone);
  if (!phone) throw bad('invalid-phone', 'Enter a Kenyan mobile number, for example 0712 345 678.');
  const code = str(body.promo, { max: 24 }).toUpperCase();
  const p = await price(db, { code, film, base: ctx.base, uid: user.uid });
  const src = typeof body.src === 'string' ? body.src.slice(0, 20) : 'direct';
  const referral = cfg.rules.referrals ? await referralFor(db, str(body.ref, { max: 16 }), user, phone) : null;

  // Reuse a recent pending prompt instead of starting a second STK push.
  const recent = await db.query(q('payments', {
    filters: [where('uid', '==', user.uid), where('filmId', '==', film.id), where('status', '==', 'pending'), where('createdAt', '>', Date.now() - STK_MS)],
    order: [['createdAt', 'desc']], limit: 1,
  }));
  if (recent[0] && recent[0].method === 'mpesa' && recent[0].phone === phone && recent[0].amountCents === p.amountCents) {
    return json({ reference: recent[0].id, status: 'pending', expiresAt: recent[0].createdAt + STK_MS, reused: true });
  }

  const ref = reference();
  const rec = baseRecord(user, film, { amountCents: p.amountCents, method: 'mpesa', promo: p.promo, referral, name, phone, src, req, body });
  if (p.amountCents === 0) {
    try { await fulfilFree(env, { reference: ref, uid: user.uid, film, promoCode: p.promo, base: rec }); }
    catch (e) { throw new HttpError(e.status || 400, e.code || 'promo-invalid', e.message); }
    return json({ reference: ref, status: 'paid' });
  }
  if (!(await paystackReady(env))) throw new HttpError(503, 'payments-unavailable', 'Payments are not available yet.');
  await db.commit([db.create(`payments/${ref}`, rec)]);
  const r = await paystack.chargeMpesa(env, {
    email: paystack.payerEmail(user), amountCents: p.amountCents, currency: 'KES', phone, reference: ref,
    metadata: { filmId: film.id, uid: user.uid, custom_fields: [{ display_name: 'Film', variable_name: 'film', value: film.title }] },
  });
  if (!r.ok) {
    await markFailed(env, ref, r.message, r.reason === 'other' ? 'start_failed' : r.reason);
    const msg = {
      invalid_phone: 'That number cannot receive M-PESA prompts. Check it and try again.',
      unreachable: 'Your phone could not be reached. Check it is on and has signal, then try again.',
      limit: 'M-PESA declined the amount. Try again later or pay by card.',
    }[r.reason] || 'We could not send the M-PESA prompt. Please try again in a moment.';
    throw new HttpError(402, 'charge-failed', msg, { reason: r.reason });
  }
  if (r.status === 'success') {
    const v = await paystack.verify(env, ref);
    await fulfil(env, ref, v);
    return json({ reference: ref, status: 'paid' });
  }
  return json({ reference: ref, status: 'pending', expiresAt: rec.createdAt + STK_MS });
}

export async function card(env, req, user, origin) {
  const body = await readJson(req);
  await rateLimit(env, 'RL_CHECKOUT', `u:${user.uid}`, { limit: 6, period: 60 });
  const ctx = await loadContext(env, user, body.filmId);
  const { db, cfg, film } = ctx;
  if (!cfg.rules.card) throw new HttpError(503, 'payments-unavailable', 'Card payments are switched off right now.');
  const code = str(body.promo, { max: 24 }).toUpperCase();
  const p = await price(db, { code, film, base: ctx.base, uid: user.uid });
  const referral = cfg.rules.referrals ? await referralFor(db, str(body.ref, { max: 16 }), user, null) : null;
  const ref = reference();
  const rec = baseRecord(user, film, { amountCents: p.amountCents, method: 'card', promo: p.promo, referral, src: String(body.src || '').slice(0, 20), req, body });
  if (p.amountCents === 0) {
    try { await fulfilFree(env, { reference: ref, uid: user.uid, film, promoCode: p.promo, base: rec }); }
    catch (e) { throw new HttpError(e.status || 400, e.code || 'promo-invalid', e.message); }
    return json({ reference: ref, status: 'paid' });
  }
  if (!(await paystackReady(env))) throw new HttpError(503, 'payments-unavailable', 'Payments are not available yet.');
  await db.commit([db.create(`payments/${ref}`, rec)]);
  const url = await paystack.initializeCard(env, {
    email: paystack.payerEmail(user), amountCents: p.amountCents, currency: 'KES', reference: ref,
    callbackUrl: `${origin}/`, metadata: { filmId: film.id, uid: user.uid },
  });
  return json({ reference: ref, status: 'pending', url });
}

async function paystackReady(env) {
  const { getKeys } = await import('./vault.js');
  return !!(await getKeys(env, 'paystack'));
}

// Owner-only status check. If still pending, ask Paystack (at most every 8 s per payment).
export async function status(env, req, user, ref, { staff = false } = {}) {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(ref)) throw bad('invalid', 'Unknown payment');
  const db = new Firestore(env);
  const pay = await db.get(`payments/${ref}`);
  if (!pay || (!staff && pay.uid !== user.uid)) throw new HttpError(404, 'not-found', 'Payment not found');
  const final = new URL(req.url).searchParams.get('final') === '1';
  let current = pay.status;
  if (current === 'pending' && (staff || final || !pay.lastCheckedAt || Date.now() - pay.lastCheckedAt > 8000)) {
    await rateLimit(env, 'RL_CHECKOUT', `s:${ref}`, { limit: 30, period: 60 });
    await db.commit([db.merge(`payments/${ref}`, { lastCheckedAt: Date.now() })]);
    current = await recheck(env, ref, pay);
  }
  const after = current === pay.status ? pay : await db.get(`payments/${ref}`);
  const expired = after.status === 'pending' && after.method === 'mpesa' && Date.now() > after.createdAt + STK_MS;
  return json({ reference: ref, status: after.status, filmId: after.filmId, failureReason: after.failureReason || (expired ? 'timeout' : null) });
}

// Ask Paystack and act on the answer. Late successes still unlock the film.
export async function recheck(env, ref, pay) {
  let v;
  try { v = await paystack.verify(env, ref); } catch { return pay.status; }
  if (!v.found) {
    if (Date.now() - pay.createdAt > 30 * 60e3) await markFailed(env, ref, 'Not found at Paystack', 'abandoned');
    return pay.status;
  }
  if (v.status === 'success') return (await fulfil(env, ref, v)).status;
  if (['failed', 'reversed'].includes(v.status)) return markFailed(env, ref, v.gatewayResponse || v.status);
  if (v.status === 'abandoned' && Date.now() - pay.createdAt > (pay.method === 'card' ? 60 * 60e3 : STK_MS + 120e3)) return markFailed(env, ref, v.gatewayResponse || 'abandoned', pay.method === 'mpesa' ? 'timeout' : 'abandoned');
  return pay.status;
}

// Paystack webhook: verify the HMAC signature over the raw body, then verify the
// transaction with Paystack itself before fulfilling. Replays are harmless (idempotent).
export async function webhook(env, req, ctx) {
  const raw = await req.text();
  if (raw.length > 256 * 1024) return new Response('too large', { status: 413 });
  const db = new Firestore(env);
  let valid = false;
  try { valid = await paystack.validSignature(env, raw, req.headers.get('x-paystack-signature')); } catch { valid = false; }
  if (!valid) {
    ctx.waitUntil(db.commit([db.inc('settings/health', { webhookRejected: 1 }), db.merge('settings/health', { lastWebhookRejectedAt: Date.now() })]).catch(() => {}));
    return new Response('invalid signature', { status: 401 });
  }
  let evt;
  try { evt = JSON.parse(raw); } catch { return new Response('bad json', { status: 400 }); }
  const ref = String(evt?.data?.reference || evt?.data?.transaction_reference || evt?.data?.transaction?.reference || '');
  ctx.waitUntil(db.commit([db.merge('settings/health', { lastWebhookAt: Date.now(), lastWebhookEvent: String(evt?.event || '').slice(0, 40) })]).catch(() => {}));
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(ref)) return new Response('ok');
  const pay = await db.get(`payments/${ref}`);
  if (!pay) return new Response('ok'); // not ours
  if (evt.event === 'charge.success' || evt.event === 'charge.failed' || evt.event === 'transaction.failed') {
    await recheck(env, ref, pay);
  } else if (/^refund\./.test(evt.event || '')) {
    await db.commit([db.merge(`payments/${ref}`, { refund: { ...(pay.refund || {}), gatewayStatus: String(evt.data?.status || evt.event).slice(0, 40), updatedAt: Date.now() } })]);
  }
  return new Response('ok');
}
