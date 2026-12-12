// Sample data for showing the admin at full scale. Every record it writes carries demo: true,
// and the counters it adds are written down in demoSeed/*, so "remove" takes it all back out.
//   node scripts/demo-data.mjs seed   path/to/service-account.json
//   node scripts/demo-data.mjs remove path/to/service-account.json
// The sample films are past films of the month (ended), so the public home page is unchanged.
import { readFileSync } from 'node:fs';
import { Firestore, q, where, key } from '../worker/src/firestore.js';
import { buildCube, dateRange } from '../worker/src/stats.js';
import { dayKey, EAT } from '../worker/src/util.js';

const [mode, saPath] = process.argv.slice(2);
if (!['seed', 'remove'].includes(mode) || !saPath) { console.error('Usage: node scripts/demo-data.mjs seed|remove <service-account.json>'); process.exit(1); }
const sa = JSON.parse(readFileSync(saPath, 'utf8'));
const env = { FIREBASE_SERVICE_ACCOUNT: JSON.stringify(sa), FIREBASE_PROJECT_ID: sa.project_id };
const db = new Firestore(env);
const DAYS = 90;
const NOW = Date.now();
const TODAY = dayKey(NOW);
const FIRST = dayKey(NOW - (DAYS - 1) * 864e5);

async function commitAll(writes, label) {
  for (let i = 0; i < writes.length; i += 400) {
    for (let t = 0; ; t++) {
      try { await db.commit(writes.slice(i, i + 400)); break; } catch (e) { if (t >= 4) throw e; await new Promise((r) => setTimeout(r, 2000)); }
    }
    process.stdout.write(`\r${label}: ${Math.min(i + 400, writes.length)}/${writes.length}   `);
  }
  if (writes.length) process.stdout.write('\n');
}

// ---------------- remove ----------------
const DEMO_COLLECTIONS = ['payments', 'entitlements', 'sessions', 'credits', 'users', 'referrals', 'promos', 'suggestions', 'auditLog', 'staff', 'filmFiles', 'films'];
async function remove() {
  const meta = await db.get('demoSeed/meta');
  for (const c of DEMO_COLLECTIONS) {
    let n = 0;
    for (;;) {
      const docs = await db.query(q(c, { filters: [where('demo', '==', true)], limit: 400, select: ['demo'] }));
      if (!docs.length) break;
      await db.commit(docs.map((d) => db.delete(`${c}/${d.id}`)));
      n += docs.length;
    }
    console.log(`${c}: removed ${n}`);
  }
  if (meta) {
    const writes = [];
    for (const date of meta.dates || []) {
      const s = await db.get(`demoSeed/${date}`);
      if (s?.inc) writes.push(db.inc(`stats/${date}/shards/${meta.shard}`, Object.fromEntries(Object.entries(flat(s.inc)).map(([k, v]) => [k, -v]))));
      writes.push(db.delete(`demoSeed/${date}`), db.delete(`cubes/${date}`));
    }
    for (const id of meta.films || []) writes.push(db.delete(`filmStats/${id}/shards/0`));
    writes.push(db.delete('demoSeed/meta'));
    await commitAll(writes, 'counters');
  }
  console.log('Sample data removed. Daily summaries rebuild themselves from the real data.');
}
function flat(o, p = '', out = {}) {
  for (const [k, v] of Object.entries(o)) { const path = p ? `${p}.${k}` : k; if (v && typeof v === 'object') flat(v, path, out); else out[path] = v; }
  return out;
}

if (mode === 'remove') { await remove(); process.exit(0); }
if (await db.get('demoSeed/meta')) { console.error('Sample data is already there. Run "remove" first.'); process.exit(1); }

// ---------------- seed ----------------
let seed = 20261209;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const weighted = (pairs) => { const tot = pairs.reduce((s, [, w]) => s + w, 0); let r = rnd() * tot; for (const [v, w] of pairs) { if ((r -= w) <= 0) return v; } return pairs[0][0]; };
const ALNUM = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const rid = (n = 20, set = ALNUM) => Array.from({ length: n }, () => set[Math.floor(rnd() * set.length)]).join('');

const COUNTIES = [['KE-30', 34], ['KE-13', 12], ['KE-28', 8], ['KE-31', 7], ['KE-17', 6], ['KE-22', 5], ['KE-10', 4], ['KE-44', 4], ['KE-36', 3], ['KE-26', 3], ['KE-11', 3], ['KE-16', 2], ['KE-14', 2], ['KE-03', 2], ['KE-29', 2], ['unknown', 5]];
const COUNTRIES = [['KE', 92], ['UG', 2], ['TZ', 2], ['GB', 1.5], ['US', 1.5], ['AE', 1]];
const NETWORKS = [['Safaricom', 62], ['Airtel', 18], ['Zuku', 7], ['Faiba', 5], ['Telkom', 4], ['Starlink', 2], ['Liquid', 2]];
const SOURCES = [['whatsapp', 40], ['direct', 22], ['facebook', 15], ['referral', 10], ['tiktok', 5], ['instagram', 4], ['search', 3], ['x', 1]];
const PHONES = ['Tecno Spark 10', 'Infinix Hot 30', 'Samsung Galaxy A14', 'Redmi Note 12', 'Oppo A57', 'itel A70', 'Samsung Galaxy A05', 'Tecno Camon 20'];
function device() {
  const type = weighted([['phone', 78], ['computer', 15], ['tablet', 4], ['tv', 3]]);
  if (type === 'phone') {
    const ios = rnd() < 0.14;
    return { type, os: ios ? 'iOS' : 'Android', browser: ios ? 'Safari' : weighted([['Chrome', 76], ['Samsung Internet', 12], ['Opera Mini', 7], ['Firefox', 5]]), model: ios ? 'iPhone' : pick(PHONES), app: rnd() < 0.18 };
  }
  if (type === 'computer') { const mac = rnd() < 0.2; return { type, os: mac ? 'macOS' : 'Windows', browser: mac ? weighted([['Safari', 50], ['Chrome', 50]]) : weighted([['Chrome', 75], ['Edge', 15], ['Firefox', 10]]), model: '', app: false }; }
  if (type === 'tablet') return { type, os: 'Android', browser: 'Chrome', model: 'Samsung Galaxy Tab A8', app: false };
  return { type, os: 'Android', browser: 'Chrome', model: 'Smart TV', app: false };
}
function place() {
  const country = weighted(COUNTRIES);
  return { country, county: country === 'KE' ? weighted(COUNTIES) : null, network: country === 'KE' ? weighted(NETWORKS) : pick(['MTN', 'Vodafone', 'Airtel', 'Liquid']) };
}

// Films: six past films of the month and one draft for next month.
const FILMS = [
  ['Fireproof', 2008, 122, 'Drama', 'Never leave your partner behind.', 'A firefighter takes on a 40-day challenge to save his marriage.', ['Kirk Cameron', 'Erin Bethea'], 'Marriage'],
  ['Courageous', 2011, 129, 'Drama', 'Honor begins at home.', 'Four police officers make a vow to be the fathers their families need.', ['Alex Kendrick', 'Ken Bevel'], 'Fatherhood'],
  ['Facing the Giants', 2006, 111, 'Sport', 'Never give up. Never back down.', 'A struggling coach learns to trust God with his team and his life.', ['Alex Kendrick', 'Shannen Fields'], 'Faith'],
  ['Heaven Is for Real', 2014, 99, 'Drama', 'Believe in more.', 'A small-town pastor\'s son says he visited heaven during surgery.', ['Greg Kinnear', 'Kelly Reilly'], 'Hope'],
  ['I Can Only Imagine', 2018, 110, 'Music', 'The true story behind the song.', 'The life of the singer whose song became the most played Christian single of all time.', ['J. Michael Finley', 'Dennis Quaid'], 'Forgiveness'],
  ['Overcomer', 2019, 119, 'Sport', 'Who are you?', 'A coach helps a young runner discover who she really is.', ['Alex Kendrick', 'Aryn Wright-Thompson'], 'Identity'],
];
const films = FILMS.map(([title, year, runtimeMinutes, genre, tagline, synopsis, cast, theme], i) => {
  const end = NOW - (FILMS.length - 1 - i) * 30 * 864e5 - 3600e3; // the newest ended an hour ago
  return { id: rid(), title, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), year, runtimeMinutes, genre, tagline, synopsis, cast, theme,
    status: 'published', featured: false, priceCents: null, order: i, posterKey: null, backdropKey: null, trailerKey: null,
    publishedAt: end - 30 * 864e5, expiresAt: end, createdAt: end - 35 * 864e5, updatedAt: end - 30 * 864e5, createdBy: 'demo', demo: true };
});
films.push({ id: rid(), title: 'The Jesus Revolution', slug: 'the-jesus-revolution', year: 2023, runtimeMinutes: 120, genre: 'Drama', tagline: 'The movement that changed a generation.', synopsis: 'A young man searching for meaning finds it in a California church in the 1970s.', cast: ['Joel Courtney', 'Kelsey Grammer'], theme: 'Revival', status: 'draft', featured: false, priceCents: null, order: 6, posterKey: null, backdropKey: null, trailerKey: null, publishedAt: null, expiresAt: null, createdAt: NOW - 4 * 864e5, updatedAt: NOW - 864e5, createdBy: 'demo', demo: true });
const filmFor = (t) => films.slice(0, 6).find((f) => t >= f.publishedAt && t < f.expiresAt) || films[5];

// People
const FIRST_NAMES = ['Wanjiku', 'Otieno', 'Amina', 'Kiprop', 'Grace', 'Mutua', 'Achieng', 'Kamau', 'Njeri', 'Omondi', 'Wambui', 'Cheruiyot', 'Faith', 'Brian', 'Mercy', 'Kevin', 'Esther', 'Dennis', 'Joy', 'Peter', 'Lucy', 'Samuel', 'Ruth', 'David', 'Mary', 'John', 'Naliaka', 'Wekesa', 'Atieno', 'Kibet', 'Halima', 'Moraa', 'Nyambura', 'Juma', 'Sharon', 'Collins'];
const LAST_NAMES = ['Mwangi', 'Odhiambo', 'Hassan', 'Kiptoo', 'Njoroge', 'Musyoka', 'Ouma', 'Kariuki', 'Wairimu', 'Onyango', 'Chebet', 'Kimani', 'Wafula', 'Nyaga', 'Barasa', 'Mutiso', 'Owino', 'Gitau', 'Kirui', 'Ndungu'];
const users = Array.from({ length: 420 }, () => {
  const name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
  const linked = rnd() < 0.62;
  return { id: rid(28), name, nameLower: name.toLowerCase(), email: linked ? `${name.toLowerCase().replace(' ', '.')}${int(1, 99)}@example.com` : '', phone: `2547${int(10, 99)}${String(int(0, 999999)).padStart(6, '0')}`,
    county: rnd() < 0.5 ? weighted(COUNTIES.filter(([c]) => c !== 'unknown')) : null, analyticsConsent: rnd() < 0.55 ? true : rnd() < 0.5 ? false : null,
    createdAt: NOW - int(1, 120) * 864e5 - int(0, 86399) * 1000, creditBalance: 0, blocked: false, paidCount: 0, paidCents: 0, demo: true };
});
for (const u of users.slice(0, 3)) { u.blocked = true; u.blockedReason = 'Shared the film link publicly'; }
const referrers = users.slice(10, 36);
for (const u of referrers) { u.referralCode = rid(7, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'); }
const referrals = Object.fromEntries(referrers.map((u) => [u.referralCode, { uid: u.id, clicks: 0, conversions: 0, creditsEarned: 0, createdAt: u.createdAt, disabled: false, demo: true }]));

// Counters per day, as the Worker would have counted them.
const inc = {};
const add = (date, path, n = 1) => { const o = (inc[date] ||= {}); o[path] = (o[path] || 0) + n; };

// Payments, access, credits, viewing sessions
const payments = [], ents = new Map(), credits = [], sessions = [];
const owned = new Set();
const filmStats = {};
const FAIL = [['cancelled', 45], ['insufficient_funds', 25], ['unreachable', 15], ['wrong_pin', 10], ['timeout', 5]];
const GATEWAY = { cancelled: 'Request cancelled by user', insufficient_funds: 'Insufficient funds', unreachable: 'DS timeout user cannot be reached', wrong_pin: 'The initiator information is invalid', timeout: 'Transaction expired' };

for (let d = DAYS - 1; d >= 0; d--) {
  const dayStart = Date.parse(`${dayKey(NOW - d * 864e5)}T00:00:00Z`) - EAT;
  const date = dayKey(dayStart + 3600e3);
  const weekday = new Date(dayStart + EAT + 12 * 3600e3).getUTCDay();
  const growth = 0.55 + ((DAYS - d) / DAYS) * 0.75;
  const film = filmFor(dayStart + 12 * 3600e3);
  const sinceRelease = (dayStart - film.publishedAt) / 864e5;
  const launch = sinceRelease < 4 ? 1.7 : sinceRelease < 10 ? 1.25 : 1;
  const weekend = weekday === 0 || weekday === 6 ? 1.35 : weekday === 5 ? 1.15 : 1;
  let paidN = Math.round(16 * growth * launch * weekend * (0.85 + rnd() * 0.3));
  const endOfDay = d === 0 ? NOW : dayStart + 864e5;
  if (d === 0) paidN = Math.round(paidN * ((NOW - dayStart) / 864e5));
  const attempts = Math.round(paidN / 0.8);
  for (let i = 0; i < attempts; i++) {
    const hour = weighted([[6, 1], [7, 2], [8, 2], [9, 2], [10, 2], [11, 2], [12, 4], [13, 4], [14, 2], [15, 2], [16, 3], [17, 4], [18, 6], [19, 9], [20, 11], [21, 10], [22, 6], [23, 3], [0, 1]]);
    const createdAt = Math.min(endOfDay - 60e3, dayStart + hour * 3600e3 + int(0, 3599) * 1000);
    if (createdAt > NOW - 60e3) continue;
    let u = pick(users), tries = 0;
    while ((owned.has(`${u.id}_${film.id}`) || u.blocked) && tries++ < 10) u = pick(users);
    const loc = place();
    const dev = device();
    const method = rnd() < 0.08 ? 'card' : rnd() < 0.02 ? 'free' : 'mpesa';
    const src = weighted(SOURCES);
    const refCode = src === 'referral' ? pick(referrers).referralCode : null;
    const failed = i >= paidN && method !== 'free';
    const ref = `LD${rid(10, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789')}`;
    const amountCents = method === 'free' ? 0 : 1000;
    const paidAt = failed ? null : createdAt + int(15, 70) * 1000;
    const reason = failed ? weighted(FAIL) : null;
    const p = { uid: u.id, filmId: film.id, filmTitle: film.title, amountCents, currency: 'KES', method, status: failed ? 'failed' : 'paid',
      name: u.name, nameLower: u.nameLower, phone: u.phone, email: u.email, promoCode: method === 'free' ? 'KARIBU' : null, referralCode: refCode,
      src, loc: { country: loc.country, county: loc.county, network: loc.network }, dev: dev.type, createdAt, paidAt, failureReason: reason, attempts: 1,
      feesCents: method === 'mpesa' ? 15 : method === 'card' ? 29 : 0, channel: method === 'card' ? 'card' : method === 'mpesa' ? 'mobile_money' : 'free',
      gatewayResponse: failed ? GATEWAY[reason] : 'Approved', updatedAt: paidAt || createdAt + 60e3, demo: true };
    payments.push([ref, p]);
    add(date, 'f.prompt_sent.n'); add(date, `f.prompt_sent.src.${src}`); add(date, `f.prompt_sent.film.${film.id}`); add(date, `f.prompt_sent.dev.${dev.type}`); add(date, `f.prompt_sent.cty.${loc.country}`);
    if (failed) { add(date, 'fail.n'); add(date, `fail.reason.${reason}`); add(date, `fail.method.${method}`); continue; }
    owned.add(`${u.id}_${film.id}`);
    const firstPayment = !u.paidCount;
    u.paidCount++; u.paidCents += amountCents; u.firstPaidAt ||= paidAt; u.lastPaidAt = paidAt;
    if (u.county) p.loc.told = u.county;
    ents.set(`${u.id}_${film.id}`, { uid: u.id, filmId: film.id, source: method === 'free' ? 'promo' : 'payment', sourceRef: ref, grantedAt: paidAt, expiresAt: null, untilFilm: true, revoked: false, demo: true });
    const pd = dayKey(paidAt);
    if (method === 'free') { add(pd, 'promo.free'); } else {
      add(pd, 'pay.n'); add(pd, 'pay.cents', amountCents); add(pd, 'pay.fees', p.feesCents); add(pd, `pay.method.${method}.n`); add(pd, `pay.method.${method}.cents`, amountCents);
      add(pd, `pay.film.${film.id}.n`); add(pd, `pay.film.${film.id}.cents`, amountCents); add(pd, `pay.cty.${loc.country}.cents`, amountCents);
      if (loc.county) add(pd, `pay.cnt.${loc.county}.cents`, amountCents);
      if (firstPayment) add(pd, 'pay.firstTime');
    }
    add(pd, 'f.paid.n'); add(pd, `f.paid.film.${film.id}`); add(pd, `f.paid.src.${src}`); add(pd, `f.paid.cty.${loc.country}`); add(pd, `f.paid.dev.${dev.type}`);
    if (loc.county) add(pd, `f.paid.cnt.${loc.county}`);
    // Referral credits on a friend's first payment
    if (refCode && firstPayment && referrals[refCode].uid !== u.id) {
      const r = referrals[refCode]; r.conversions++; r.creditsEarned += 3; r.lastConversionAt = paidAt;
      add(pd, 'ref.conversions'); add(pd, 'ref.credits', 3);
      const owner = users.find((x) => x.id === r.uid);
      for (let c = 0; c < 3; c++) {
        const used = rnd() < 0.35 && paidAt < NOW - 2 * 864e5;
        const expired = !used && paidAt + 30 * 864e5 < NOW;
        if (!used && !expired) owner.creditBalance++;
        const usedAt = used ? paidAt + int(1, 6) * 864e5 : null;
        if (used) add(dayKey(usedAt), 'credit.used');
        credits.push({ uid: r.uid, source: 'referral', sourceRef: ref, status: used ? 'used' : expired ? 'expired' : 'available', createdAt: paidAt, expiresAt: paidAt + 30 * 864e5, usedOnFilmId: used ? filmFor(usedAt).id : null, usedAt, demo: true });
      }
    }
    // Viewing: one to three sessions after paying
    const nSess = weighted([[1, 60], [2, 30], [3, 10]]);
    let watched = 0;
    const dur = film.runtimeMinutes * 60;
    for (let s = 0; s < nSess; s++) {
      const startedAt = paidAt + (s === 0 ? int(1, 20) * 60e3 : int(2, 72) * 3600e3);
      if (startedAt > NOW - 5 * 60e3) break;
      const last = s === nSess - 1;
      const finishes = last && rnd() < 0.58;
      const chunk = finishes ? dur - watched : Math.min(dur - watched, int(4, 70) * 60);
      if (chunk <= 0) break;
      watched += chunk;
      const maxPos = Math.min(dur, watched);
      const sdev = s === 0 ? dev : device();
      const sid = rid(20);
      const ttff = Math.round(weighted([[900, 30], [1500, 30], [2500, 20], [3800, 10], [5500, 7], [8000, 3]]) * (0.8 + rnd() * 0.4));
      const sess = { filmId: film.id, uid: u.analyticsConsent === true ? u.id : null, private: u.analyticsConsent !== true, visitorId: u.analyticsConsent === true ? null : rid(12, '0123456789'),
        staff: false, bot: false, dev: sdev, loc: { country: loc.country, region: '', city: '', county: loc.county, told: u.county || null, network: loc.network },
        src, quality: 'mp4', position: finishes ? 0 : maxPos, maxPosition: maxPos, watchedSeconds: chunk, pauses: int(0, 4), stalls: loc.network === 'Starlink' || loc.network === 'Zuku' ? int(0, 1) : weighted([[0, 70], [1, 18], [2, 8], [4, 4]]),
        errors: rnd() < 0.02 ? 1 : 0, ttffMs: ttff, counted: chunk >= 30, finished: finishes || maxPos >= dur * 0.9, retStep: Math.min(19, Math.floor((maxPos / dur) * 20)), durationSeconds: dur,
        startedAt, lastSeenAt: startedAt + chunk * 1000, day: dayKey(startedAt), demo: true };
      sessions.push([sid, sess]);
      const sd = dayKey(startedAt);
      const fs = (filmStats[film.id] ||= { plays: 0, finishes: 0, seconds: 0, ret: {} });
      fs.seconds += chunk;
      if (sess.counted && s === 0) { fs.plays++; add(sd, 'f.played.n'); add(sd, `f.played.film.${film.id}`); add(sd, `f.played.cty.${loc.country}`); add(sd, `f.played.dev.${sdev.type}`); add(sd, `f.played.src.${src}`); if (loc.county) add(sd, `f.played.cnt.${loc.county}`); }
      if (sess.finished) { fs.finishes++; add(sd, 'f.finished.n'); add(sd, `f.finished.film.${film.id}`); add(sd, `f.finished.cty.${loc.country}`); add(sd, `f.finished.dev.${sdev.type}`); add(sd, `f.finished.src.${src}`); if (loc.county) add(sd, `f.finished.cnt.${loc.county}`); }
      if (last) for (let b = 0; b <= sess.retStep; b++) fs.ret[`b${b}`] = (fs.ret[`b${b}`] || 0) + 1;
      if (sess.finished) break;
    }
  }
  // Visits and the earlier funnel steps, in proportion to payments
  const visits = Math.round(attempts * (7 + rnd() * 3));
  for (let v = 0; v < visits; v++) {
    const loc = place(), dev = device(), src = weighted(SOURCES);
    const h = weighted([[6, 1], [8, 2], [10, 2], [12, 4], [13, 4], [16, 3], [17, 4], [18, 6], [19, 9], [20, 11], [21, 10], [22, 6], [23, 3]]);
    const steps = ['visit', ...(rnd() < 0.45 ? ['trailer'] : []), ...(rnd() < 0.2 ? ['checkout_open'] : [])];
    for (const st of steps) { add(date, `f.${st}.n`); add(date, `f.${st}.src.${src}`); add(date, `f.${st}.cty.${loc.country}`); add(date, `f.${st}.dev.${dev.type}`); add(date, `f.${st}.film.${film.id}`); if (loc.county) add(date, `f.${st}.cnt.${loc.county}`); }
    add(date, `v.hour.h${h}`); add(date, `v.br.${key(dev.browser)}`); add(date, `v.os.${key(dev.os)}`); add(date, `v.net.${key(loc.network)}`); add(date, `v.app.${dev.app ? 'yes' : 'no'}`);
    if (rnd() < 0.62) { add(date, 'v.uniq'); add(date, `v.ret.${rnd() < 0.4 ? 'returning' : 'new'}`); add(date, `v.uniqcty.${loc.country}`); if (loc.county) add(date, `v.uniqcnt.${loc.county}`); }
  }
  add(date, 'ref.clicks', int(12, 50));
  for (const r of Object.values(referrals)) r.clicks += int(0, 3);
}
for (const r of Object.values(referrals)) r.clicks += r.conversions * 4;

// A few refunds and payments still waiting on the phone
for (const [, p] of payments.filter(([, x]) => x.status === 'paid' && x.method === 'mpesa').slice(40, 44)) {
  p.status = 'refunded'; p.refund = { at: p.paidAt + 2 * 3600e3, status: 'processed', byName: 'Daniel Otieno', endAccess: false, reason: 'Paid twice by mistake' };
}
for (let i = 0; i < 3; i++) {
  const u = pick(users), film = films[5], loc = place();
  payments.push([`LD${rid(10, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789')}`, { uid: u.id, filmId: film.id, filmTitle: film.title, amountCents: 1000, currency: 'KES', method: 'mpesa', status: 'pending', name: u.name, nameLower: u.nameLower, phone: u.phone, email: u.email, promoCode: null, referralCode: null, src: 'whatsapp', loc, dev: 'phone', createdAt: NOW - int(1, 4) * 60e3, paidAt: null, failureReason: null, attempts: 1, updatedAt: NOW, demo: true }]);
}

// People watching right now (kept "live" for two weeks so the Live screen is never empty)
for (let i = 0; i < 17; i++) {
  const film = films[5], loc = place(), dev = device(), u = pick(users);
  const mins = int(3, 110);
  sessions.push([rid(20), { filmId: film.id, uid: u.analyticsConsent === true ? u.id : null, private: u.analyticsConsent !== true, visitorId: u.analyticsConsent === true ? null : rid(12, '0123456789'), staff: false, bot: false, dev,
    loc: { country: loc.country, region: '', city: '', county: loc.county, told: rnd() < 0.4 ? u.county : null, network: loc.network }, src: weighted(SOURCES), quality: 'mp4',
    position: mins * 60, maxPosition: mins * 60, watchedSeconds: mins * 60, pauses: int(0, 2), stalls: int(0, 1), errors: 0, ttffMs: int(800, 3500), counted: true, finished: false,
    retStep: Math.floor((mins / film.runtimeMinutes) * 20), durationSeconds: film.runtimeMinutes * 60, startedAt: NOW - mins * 60e3, lastSeenAt: NOW + 14 * 864e5, day: TODAY, demo: true }]);
}

// Promos, suggestions, team, audit log
const promos = {
  KARIBU: { kind: 'percent', value: 100, filmId: null, maxUses: 100, expiresAt: null, startsAt: null, oncePerViewer: true, active: true, uses: payments.filter(([, p]) => p.method === 'free').length, note: 'Free film for church partners', createdAt: NOW - 80 * 864e5 },
  YOUTH20: { kind: 'percent', value: 20, filmId: null, maxUses: null, expiresAt: NOW + 20 * 864e5, startsAt: null, oncePerViewer: true, active: true, uses: 37, note: 'Youth fellowship', createdAt: NOW - 40 * 864e5 },
  CHURCHGROUP: { kind: 'fixed', value: 500, filmId: null, maxUses: 200, expiresAt: null, startsAt: null, oncePerViewer: true, active: true, uses: 118, note: 'KES 5 off for church groups', createdAt: NOW - 70 * 864e5 },
  EASTER50: { kind: 'percent', value: 50, filmId: null, maxUses: 500, expiresAt: NOW - 30 * 864e5, startsAt: NOW - 45 * 864e5, oncePerViewer: true, active: false, uses: 211, note: 'Easter weekend', createdAt: NOW - 46 * 864e5 },
  STAFFPREVIEW: { kind: 'percent', value: 100, filmId: films[6].id, maxUses: 10, expiresAt: null, startsAt: null, oncePerViewer: true, active: true, uses: 4, note: 'Team preview of next month\'s film', createdAt: NOW - 3 * 864e5 },
};
const SUGG = [
  ['request', 'The Chosen', 0, 'Please bring The Chosen season one. My whole family would watch it together.'],
  ['request', 'The Chosen', 0, 'The Chosen please!'],
  ['request', 'The Passion of the Christ', 0, 'Could you show this one during Easter?'],
  ['request', 'War Room', 0, 'Bring back War Room, I missed it the first time.'],
  ['request', 'War Room', 0, 'War Room again please, for our women\'s group.'],
  ['request', 'Jesus Revolution', 0, 'Heard great things about this one.'],
  ['request', 'Miracles from Heaven', 0, 'A good one for children too.'],
  ['request', 'The Chosen', 0, 'Any plans for The Chosen?'],
  ['request', 'Unbroken: Path to Redemption', 0, 'Powerful story of forgiveness.'],
  ['review', 'Overcomer', 5, 'Watched with my daughter. We both cried. Thank you!'],
  ['review', 'Overcomer', 4, 'Very good film. Played smoothly on Safaricom data.'],
  ['review', 'I Can Only Imagine', 5, 'Best film so far. The song at the end!'],
  ['review', 'Courageous', 5, 'Every father in Kenya should watch this.'],
  ['review', 'Heaven Is for Real', 3, 'Nice film but it buffered a few times in the evening.'],
  ['review', 'Fireproof', 5, 'Saved my marriage, honestly.'],
  ['other', '', 0, 'Can I pay once for the whole family on different phones?'],
  ['other', '', 0, 'Please add subtitles in Swahili.'],
  ['other', '', 0, 'The M-PESA prompt came quickly. Great service.'],
  ['other', '', 0, 'Could you add a way to download and watch offline?'],
];
const suggestions = Array.from({ length: 46 }, (_, i) => {
  const [type, filmTitle, rating, message] = SUGG[i % SUGG.length];
  const u = pick(users);
  return { uid: u.id, type, filmId: '', filmTitle, rating, message, name: rnd() < 0.7 ? u.name : '', email: u.email, status: i < 7 ? 'new' : weighted([['reading', 2], ['planned', 2], ['done', 3], ['archived', 2]]), assignee: i % 5 === 0 ? 'Grace Wambui' : null, createdAt: NOW - (i < 7 ? int(1, 40) * 3600e3 : int(2, 85) * 864e5), demo: true };
});
const staff = [
  ['Grace Wambui', 'grace@example.com', 'editor'], ['Daniel Otieno', 'daniel@example.com', 'manager'], ['Faith Chebet', 'faith@example.com', 'support'], ['Brian Kimani', 'brian@example.com', 'analyst'],
].map(([name, email, role], i) => [rid(28), { name, email, role, active: i !== 3 || true, joinedAt: NOW - (80 - i * 15) * 864e5, lastSeenAt: NOW - int(1, 72) * 3600e3, invitedBy: 'demo', demo: true }]);
const AUDIT = [
  ['film.create', (f) => `films/${f.id}`, 'Grace Wambui', 'editor'], ['film.update', (f) => `films/${f.id}`, 'Grace Wambui', 'editor'], ['site.publish', () => 'site/published', 'Daniel Otieno', 'manager'],
  ['promo.create', () => 'promos/YOUTH20', 'Daniel Otieno', 'manager'], ['payment.recheck', () => `payments/${payments[5][0]}`, 'Faith Chebet', 'support'], ['payment.refund', () => `payments/${payments[40][0]}`, 'Daniel Otieno', 'manager'],
  ['profile.view', () => `users/${users[20].id}`, 'Faith Chebet', 'support'], ['export.report', () => 'reports/money', 'Brian Kimani', 'analyst'], ['people.block', () => `users/${users[0].id}`, 'Faith Chebet', 'support'],
  ['suggestion.update', () => 'suggestions', 'Grace Wambui', 'editor'],
];
const audit = Array.from({ length: 60 }, () => {
  const [action, target, actorName, actorRole] = pick(AUDIT);
  const at = NOW - int(1, 88 * 24) * 3600e3;
  return [`${(9999999999999 - at).toString().padStart(13, '0')}${rid(6)}`, { at, action, target: target(pick(films)), actorUid: 'demo', actorName, actorRole, before: null, after: null, note: action === 'payment.refund' ? 'Paid twice by mistake' : null, removed: null, demo: true }];
});

// ---------------- write ----------------
const SHARD = 7;
const dates = dateRange(FIRST, TODAY);
console.log(`Writing ${films.length} films, ${users.length} people, ${payments.length} payments, ${sessions.length} viewing sessions, ${credits.length} credits, ${suggestions.length} suggestions…`);
await db.commit([db.set('demoSeed/meta', { at: NOW, shard: SHARD, dates, films: films.map((f) => f.id) })]);
await commitAll([
  ...films.map((f) => db.set(`films/${f.id}`, f)),
  ...films.slice(0, 6).map((f) => db.set(`filmFiles/${f.id}`, { videoKey: `demo/${f.slug}.mp4`, size: int(900, 1400) * 1e6, type: 'video/mp4', uploadedAt: f.createdAt + 864e5, demo: true })),
  ...users.map((u) => db.set(`users/${u.id}`, u)),
  ...Object.entries(referrals).map(([c, r]) => db.set(`referrals/${c}`, r)),
  ...Object.entries(promos).map(([c, p]) => db.set(`promos/${c}`, { ...p, createdBy: 'demo', demo: true })),
  ...staff.map(([id, s]) => db.set(`staff/${id}`, s)),
  ...suggestions.map((s) => db.set(`suggestions/${rid()}`, s)),
  ...audit.map(([id, a]) => db.set(`auditLog/${id}`, a)),
], 'people, films, promos');
await commitAll(payments.map(([ref, p]) => db.set(`payments/${ref}`, p)), 'payments');
await commitAll([...ents].map(([id, e]) => db.set(`entitlements/${id}`, e)), 'access');
await commitAll(credits.map((c) => db.set(`credits/${rid()}`, c)), 'credits');
await commitAll(sessions.map(([id, s]) => db.set(`sessions/${id}`, s)), 'viewing sessions');
await commitAll([
  ...Object.entries(inc).flatMap(([date, o]) => [db.inc(`stats/${date}/shards/${SHARD}`, o), db.set(`demoSeed/${date}`, { inc: o })]),
  ...Object.entries(filmStats).map(([id, s]) => db.set(`filmStats/${id}/shards/0`, { plays: s.plays, finishes: s.finishes, seconds: s.seconds, ret: s.ret, demo: true })),
], 'daily counters');
for (let i = 0; i < dates.length; i++) {
  for (let t = 0; ; t++) { try { await buildCube(env, dates[i]); break; } catch (e) { if (t >= 4) throw e; await new Promise((r) => setTimeout(r, 2000)); } } process.stdout.write(`\rdaily summaries: ${i + 1}/${dates.length}   `); }
console.log('\nDone. Open the admin to see it. Remove it all later with: node scripts/demo-data.mjs remove <service-account.json>');
