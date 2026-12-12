// Fulfilment: the single, idempotent path from "Paystack says success" to "the viewer can watch".
// Used by the webhook, the status check and the nightly reconciliation.
// It confirms status, reference, amount and currency against our own record, then in ONE
// transaction marks the payment paid, grants access, awards referral credits and updates stats.
// Running it ten times has the same result as running it once.
import { Firestore, q, where } from './firestore.js';
import { publishedSite } from './site.js';
import { shard } from './stats.js';
import { classify } from './paystack.js';
import { randomId } from './util.js';

export function accessExpiry(film, rules, now = Date.now()) {
  if (rules.accessDays > 0) return { expiresAt: now + rules.accessDays * 864e5, untilFilm: false };
  return { expiresAt: null, untilFilm: true };
}

export async function fulfil(env, reference, verified) {
  const db = new Firestore(env);
  const cfg = await publishedSite(env);
  const now = Date.now();
  return db.transaction(async (tx) => {
    const pay = await tx.get(`payments/${reference}`);
    if (!pay) return { status: 'unknown' };
    if (pay.status === 'paid' || pay.status === 'refunded') return { status: pay.status, already: true };
    if (!verified || verified.status !== 'success') return { status: pay.status };

    // Never trust anything but an exact match with our own record.
    const mismatch = verified.reference !== reference || verified.amount !== pay.amountCents || String(verified.currency).toUpperCase() !== pay.currency;
    if (mismatch) {
      tx.write(db.merge(`payments/${reference}`, { status: 'review', failureReason: 'mismatch', reviewNote: `Paystack reported ${verified.amount} ${verified.currency}`, updatedAt: now }));
      tx.write(db.set(`alerts/mismatch-${reference}`, { kind: 'payment-mismatch', ref: reference, message: `Payment ${reference} did not match: expected ${pay.amountCents} ${pay.currency}, Paystack reported ${verified.amount} ${verified.currency}. No access was granted.`, at: now, open: true }));
      return { status: 'review' };
    }

    const entPath = `entitlements/${pay.uid}_${pay.filmId}`;
    const reads = [entPath, `users/${pay.uid}`, `films/${pay.filmId}`];
    const refCode = cfg.rules.referrals && pay.referralCode ? pay.referralCode : null;
    if (refCode) reads.push(`referrals/${refCode}`);
    const [ent, user, film, ref] = await tx.getAll(reads);
    let refUser = null;
    if (ref?.uid) refUser = await tx.get(`users/${ref.uid}`);

    const writes = [];
    writes.push(db.merge(`payments/${reference}`, {
      status: 'paid', paidAt: verified.paidAt || now, feesCents: verified.fees || 0, channel: verified.channel || pay.method,
      gatewayResponse: verified.gatewayResponse || '', failureReason: null, updatedAt: now,
    }));

    const access = accessExpiry(film, cfg.rules, now);
    const keepLonger = ent && !ent.revoked && (ent.untilFilm || (ent.expiresAt && access.expiresAt && ent.expiresAt > access.expiresAt));
    if (!keepLonger) {
      writes.push(db.set(entPath, { uid: pay.uid, filmId: pay.filmId, source: 'payment', sourceRef: reference, grantedAt: now, ...access, revoked: false }));
    }

    const firstPayment = !user?.firstPaidAt;
    writes.push(db.merge(`users/${pay.uid}`, {
      ...(firstPayment ? { firstPaidAt: now } : {}),
      ...(user?.name ? {} : { name: pay.name || '', nameLower: (pay.name || '').toLowerCase() }),
      ...(user?.phone ? {} : { phone: pay.phone || '' }),
      ...(user ? {} : { createdAt: now, creditBalance: 0, blocked: false, analyticsConsent: null }),
      lastPaidAt: now,
    }, { transforms: [{ fieldPath: 'paidCount', increment: { integerValue: '1' } }, { fieldPath: 'paidCents', increment: { integerValue: String(pay.amountCents) } }] }));

    // Referral credits: only on the friend's first successful payment, never to themselves.
    let awarded = 0;
    if (ref && firstPayment && ref.uid && ref.uid !== pay.uid && !(refUser?.phone && pay.phone && refUser.phone === pay.phone) && !refUser?.blocked) {
      const n = cfg.rules.creditsPerReferral;
      for (let i = 0; i < n; i++) {
        writes.push(db.create(`credits/${randomId(20)}`, {
          uid: ref.uid, source: 'referral', sourceRef: reference, status: 'available', createdAt: now,
          expiresAt: now + cfg.rules.creditExpiryDays * 864e5, usedOnFilmId: null, usedAt: null,
        }));
      }
      awarded = n;
      writes.push(db.merge(`referrals/${refCode}`, { lastConversionAt: now }, { transforms: [
        { fieldPath: 'conversions', increment: { integerValue: '1' } },
        { fieldPath: 'creditsEarned', increment: { integerValue: String(n) } },
      ] }));
      writes.push(db.inc(`users/${ref.uid}`, { creditBalance: n }));
    } else if (ref && firstPayment) {
      writes.push(db.merge(`payments/${reference}`, { referralRejected: ref.uid === pay.uid ? 'self' : 'self-phone' }));
    }

    // Stats (a report is never the source of truth for money; payments is).
    const m = pay.method || 'mpesa';
    const inc = {
      'pay.n': 1, 'pay.cents': pay.amountCents, 'pay.fees': verified.fees || 0,
      [`pay.method.${m}.n`]: 1, [`pay.method.${m}.cents`]: pay.amountCents,
      [`pay.film.${pay.filmId}.n`]: 1, [`pay.film.${pay.filmId}.cents`]: pay.amountCents,
      [`pay.cty.${pay.loc?.country || 'XX'}.cents`]: pay.amountCents,
      'f.paid.n': 1, [`f.paid.film.${pay.filmId}`]: 1, [`f.paid.src.${pay.src || 'direct'}`]: 1,
      [`f.paid.cty.${pay.loc?.country || 'XX'}`]: 1, [`f.paid.dev.${pay.dev || 'phone'}`]: 1,
    };
    if (pay.loc?.county) { inc[`pay.cnt.${pay.loc.county}.cents`] = pay.amountCents; inc[`f.paid.cnt.${pay.loc.county}`] = 1; }
    if (awarded) { inc['ref.conversions'] = 1; inc['ref.credits'] = awarded; }
    if (firstPayment) inc['pay.firstTime'] = 1;
    writes.push(db.inc(shard(), inc));
    if (pay.promoCode) writes.push(db.inc(`promos/${pay.promoCode}`, { uses: 1 }));
    tx.write(writes);
    return { status: 'paid', awarded };
  });
}

// Mark a payment failed (never overriding a paid one) and count the reason.
export async function markFailed(env, reference, reasonText, explicitReason) {
  const db = new Firestore(env);
  const reason = explicitReason || classify(reasonText);
  return db.transaction(async (tx) => {
    const pay = await tx.get(`payments/${reference}`);
    if (!pay || pay.status !== 'pending') return pay?.status || 'unknown';
    tx.write(
      db.merge(`payments/${reference}`, { status: 'failed', failureReason: reason, gatewayResponse: String(reasonText || '').slice(0, 200), updatedAt: Date.now() }),
      db.inc(shard(), { 'fail.n': 1, [`fail.reason.${reason}`]: 1, [`fail.method.${pay.method || 'mpesa'}`]: 1 }),
    );
    return 'failed';
  });
}

// Free (100%) promo: no Paystack. The promo's use limit is checked and counted in the
// same transaction that creates the payment record and the entitlement.
export async function fulfilFree(env, { reference, uid, film, promoCode, base }) {
  const db = new Firestore(env);
  const cfg = await publishedSite(env);
  const now = Date.now();
  return db.transaction(async (tx) => {
    const [promo, ent] = await tx.getAll([`promos/${promoCode}`, `entitlements/${uid}_${film.id}`]);
    if (!promo || !promo.active) throw Object.assign(new Error('That promo code is not valid.'), { status: 400, code: 'promo-invalid' });
    if (promo.maxUses && (promo.uses || 0) >= promo.maxUses) throw Object.assign(new Error('That promo code has been fully used.'), { status: 400, code: 'promo-used' });
    if (ent && !ent.revoked && (ent.untilFilm || !ent.expiresAt || ent.expiresAt > now)) throw Object.assign(new Error('You already have this film.'), { status: 409, code: 'owned' });
    const perUser = await tx.query(q('payments', { filters: [where('uid', '==', uid), where('promoCode', '==', promoCode), where('status', '==', 'paid')], limit: 1 }));
    if (perUser.length && promo.oncePerViewer !== false) throw Object.assign(new Error('You have already used this promo code.'), { status: 400, code: 'promo-used' });
    tx.write(
      db.create(`payments/${reference}`, { ...base, amountCents: 0, method: 'free', status: 'paid', paidAt: now, promoCode }),
      db.set(`entitlements/${uid}_${film.id}`, { uid, filmId: film.id, source: 'promo', sourceRef: reference, grantedAt: now, ...accessExpiry(film, cfg.rules, now), revoked: false }),
      db.inc(`promos/${promoCode}`, { uses: 1 }),
      db.inc(shard(), { 'f.paid.n': 1, [`f.paid.film.${film.id}`]: 1, 'promo.free': 1 }),
    );
    return { status: 'paid' };
  });
}
