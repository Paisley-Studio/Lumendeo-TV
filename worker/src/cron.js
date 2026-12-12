// Nightly job (cron): build yesterday's analytics cube, reconcile payments with reports,
// re-check stuck payments, expire credits, delete raw sessions past the retention period,
// and delete old referral-click de-dupe records.
import { Firestore, q, where } from './firestore.js';
import { buildCube, dayTotals } from './stats.js';
import { publishedSite } from './site.js';
import { recheck } from './checkout.js';
import { dayKey, EAT, randomId } from './util.js';

export async function nightly(env) {
  const db = new Firestore(env);
  const cfg = await publishedSite(env);
  const yesterday = dayKey(Date.now() - 864e5);
  const log = { at: Date.now(), steps: {} };

  // 1. Late M-PESA confirmations: anything pending for over 10 minutes is asked once more.
  try {
    const stuck = await db.query(q('payments', { filters: [where('status', '==', 'pending'), where('createdAt', '<', Date.now() - 10 * 60e3), where('createdAt', '>', Date.now() - 3 * 864e5)], limit: 100 }));
    let fixed = 0;
    for (const p of stuck) { const s = await recheck(env, p.id, p); if (s === 'paid') fixed++; }
    log.steps.recheck = { checked: stuck.length, nowPaid: fixed };
  } catch (e) { log.steps.recheck = { error: e.message }; }

  // 2. Reconcile: payments (the source of truth) against the revenue counters.
  try {
    const start = Date.parse(`${yesterday}T00:00:00Z`) - EAT;
    const paid = await db.query(q('payments', { filters: [where('status', 'in', ['paid', 'refunded']), where('paidAt', '>=', start), where('paidAt', '<', start + 864e5)], limit: 5000, select: ['amountCents', 'method'] }));
    const truth = paid.filter((p) => p.method !== 'free').reduce((s, p) => s + p.amountCents, 0);
    const t = await dayTotals(db, yesterday);
    const counted = t.pay?.cents || 0;
    log.steps.reconcile = { date: yesterday, payments: truth, counters: counted, ok: truth === counted };
    if (truth !== counted) {
      await db.commit([db.set(`alerts/reconcile-${yesterday}`, { kind: 'reconcile', open: true, at: Date.now(), message: `Reports for ${yesterday} show KES ${(counted / 100).toLocaleString()} but payment records total KES ${(truth / 100).toLocaleString()}. Payment records are correct; the report counters are off by KES ${((truth - counted) / 100).toLocaleString()}.` })]);
    }
  } catch (e) { log.steps.reconcile = { error: e.message }; }

  // 3. Yesterday's cube (and today's, so the morning view is fresh).
  try { await buildCube(env, yesterday); log.steps.cube = 'ok'; } catch (e) { log.steps.cube = { error: e.message }; }

  // 4. Expire credits.
  try {
    const old = await db.query(q('credits', { filters: [where('status', '==', 'available'), where('expiresAt', '<', Date.now())], limit: 400 }));
    const writes = [];
    const perUser = {};
    for (const c of old) { writes.push(db.merge(`credits/${c.id}`, { status: 'expired' })); perUser[c.uid] = (perUser[c.uid] || 0) + 1; }
    for (const [uid, n] of Object.entries(perUser)) writes.push(db.inc(`users/${uid}`, { creditBalance: -n }));
    for (let i = 0; i < writes.length; i += 450) await db.commit(writes.slice(i, i + 450));
    log.steps.credits = { expired: old.length };
  } catch (e) { log.steps.credits = { error: e.message }; }

  // 5. Delete raw sessions past the retention period. Anonymous totals (stats, cubes) are kept.
  try {
    const cutoff = Date.now() - cfg.rules.retentionDays * 864e5;
    let removed = 0;
    for (let i = 0; i < 10; i++) {
      const old = await db.query(q('sessions', { filters: [where('startedAt', '<', cutoff)], limit: 400, select: ['startedAt'] }));
      if (!old.length) break;
      await db.commit(old.map((s) => db.delete(`sessions/${s.id}`)));
      removed += old.length;
      if (old.length < 400) break;
    }
    log.steps.sessions = { removed };
  } catch (e) { log.steps.sessions = { error: e.message }; }

  // 5b. Delete referral-click de-dupe records older than two days. This replaces a Firestore TTL
  // policy, which needs billing turned on; the job works on the free plan too.
  try {
    const cutoff = Date.now() - 2 * 864e5;
    let removed = 0;
    for (let i = 0; i < 10; i++) {
      const old = await db.query(q('refClicks', { filters: [where('at', '<', cutoff)], limit: 400, select: ['at'] }));
      if (!old.length) break;
      await db.commit(old.map((r) => db.delete(`refClicks/${r.id}`)));
      removed += old.length;
      if (old.length < 400) break;
    }
    log.steps.refClicks = { removed };
  } catch (e) { log.steps.refClicks = { error: e.message }; }

  // 6. Film expiry reminders are computed live in the overview; unusual referral bursts too.
  await db.commit([db.merge('settings/health', { reconcile: log.steps.reconcile || null, lastNightly: log })]).catch(() => {});
  return log;
}
