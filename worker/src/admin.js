// /api/admin/* — every route declares its permission; requireStaff() checks the token,
// the role claim and the live staff record on every call.
import { Firestore, q, where, whole } from './firestore.js';
import { authenticate, requireRecentSignIn, setClaims, revokeSessions, lookupUsers, createAuthUser } from './auth.js';
import { requireStaff, can, permsFor, ROLES } from './roles.js';
import { audit, scrub } from './audit.js';
import { PROVIDERS, keyStatus, saveKeys, recordTest, getKeys, clearKeyCache } from './vault.js';
import * as paystack from './paystack.js';
import * as media from './media.js';
import { recheck } from './checkout.js';
import { accessExpiry } from './fulfil.js';
import { publishedSite, publicSettings, clearSiteCache, filmPublic, catalog, allCopy } from './site.js';
import { dayTotals } from './stats.js';
import { exportUserData, deleteUserData } from './me.js';
import { report, reportCsv } from './reports.js';
import { validateSite, publishBlockers, DEFAULTS } from '../../public/js/site-schema.js';
import * as render from './render.js';
import { setupState } from './setup.js';
import { HttpError, bad, json, readJson, str, int, bool, normalisePhone, randomId, dayKey, EMAIL, ID, SLUG, notFound } from './util.js';

const R = [];
const route = (method, pattern, perm, fn) => R.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), perm, fn });

export async function handleAdmin(env, req, ctx, path, url) {
  const sub = path.replace(/^\/api\/admin/, '') || '/';
  for (const r of R) {
    if (r.method !== req.method) continue;
    const m = sub.match(r.re);
    if (!m) continue;
    if (r.perm === null) return r.fn({ env, req, ctx, url, params: m.groups || {} });
    const staff = await requireStaff(env, req, r.perm, ctx);
    return r.fn({ env, req, ctx, url, params: m.groups || {}, staff, db: new Firestore(env) });
  }
  throw notFound();
}

const filmFields = (b, partial) => {
  const out = {};
  const set = (k, v) => { if (v !== undefined) out[k] = v; };
  if (!partial || 'title' in b) set('title', str(b.title, { max: 120, required: !partial, name: 'Title' }));
  if (!partial || 'slug' in b) {
    const s = str(b.slug || (b.title ? b.title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : ''), { max: 80, required: !partial, name: 'Web address', pattern: SLUG });
    set('slug', s);
  }
  if ('tagline' in b) set('tagline', str(b.tagline, { max: 160, name: 'One-line hook' }));
  if ('synopsis' in b) set('synopsis', str(b.synopsis, { max: 4000, name: 'Synopsis' }));
  if ('theme' in b) set('theme', str(b.theme, { max: 200, name: 'Theme' }));
  if ('genre' in b) set('genre', str(b.genre, { max: 40, name: 'Genre' }));
  if ('year' in b) set('year', b.year === null || b.year === '' ? null : int(b.year, { min: 1900, max: 2100, name: 'Year' }));
  if ('runtimeMinutes' in b) set('runtimeMinutes', b.runtimeMinutes === null || b.runtimeMinutes === '' ? null : int(b.runtimeMinutes, { min: 1, max: 600, name: 'Running time' }));
  if ('cast' in b) {
    if (!Array.isArray(b.cast)) throw bad('invalid', 'Cast must be a list');
    set('cast', b.cast.slice(0, 30).map((c) => str(c, { max: 80, name: 'Cast member' })).filter(Boolean));
  }
  if ('priceCents' in b) set('priceCents', b.priceCents === null || b.priceCents === '' ? null : int(b.priceCents, { min: 0, max: 10000000, name: 'Price' }));
  if ('status' in b) { if (!['draft', 'published', 'archived'].includes(b.status)) throw bad('invalid', 'Unknown status'); set('status', b.status); }
  if ('featured' in b) set('featured', bool(b.featured));
  if ('publishedAt' in b) set('publishedAt', b.publishedAt === null ? null : int(b.publishedAt, { min: 0, max: 4102444800000, name: 'Publish time' }));
  if ('expiresAt' in b) set('expiresAt', b.expiresAt === null ? null : int(b.expiresAt, { min: 0, max: 4102444800000, name: 'Expiry time' }));
  if ('posterKey' in b) { if (b.posterKey !== null && !/^images\/[A-Za-z0-9]{20}$/.test(b.posterKey)) throw bad('invalid', 'Upload the poster through the panel'); set('posterKey', b.posterKey); }
  if ('backdropKey' in b) { if (b.backdropKey !== null && !/^images\/[A-Za-z0-9]{20}$/.test(b.backdropKey)) throw bad('invalid', 'Upload the image through the panel'); set('backdropKey', b.backdropKey); }
  if ('trailerKey' in b) { if (b.trailerKey !== null && !media.validKey(b.trailerKey, 'trailer')) throw bad('invalid', 'Upload the trailer through the panel'); set('trailerKey', b.trailerKey); }
  return out;
};

// ---------------- session ----------------
route('GET', '/me', 'overview', async ({ staff }) => json({ uid: staff.uid, name: staff.name, email: staff.email, role: staff.role, roleLabel: ROLES[staff.role], perms: permsFor(staff.role) }));

// First sign-in after an invite: attach the role claim.
route('POST', '/claim-invite', null, async ({ env, req }) => {
  const user = await authenticate(env, req);
  if (!user.email || (!user.emailVerified && user.provider !== 'google.com')) throw new HttpError(403, 'verify-email', 'Verify your email address first (use the password reset link we sent), then sign in again.');
  const db = new Firestore(env);
  const emailKey = user.email.toLowerCase();
  const [invite, existing] = await db.getAll([`staffInvites/${emailKey}`, `staff/${user.uid}`]);
  if (existing?.active) return json({ role: existing.role });
  if (!invite || invite.expiresAt < Date.now()) throw new HttpError(403, 'no-invite', 'There is no invitation for this email address. Ask the Owner to invite you.');
  await setClaims(env, user.uid, { role: invite.role });
  await db.commit([
    db.set(`staff/${user.uid}`, { name: invite.name || user.email, email: user.email, role: invite.role, active: true, invitedBy: invite.invitedBy, joinedAt: Date.now(), lastSeenAt: Date.now() }),
    db.delete(`staffInvites/${emailKey}`),
  ]);
  await audit(env, { uid: user.uid, name: user.email, role: invite.role }, 'team.join', `staff/${user.uid}`, { after: { role: invite.role } });
  return json({ role: invite.role });
});

// Lets staff see past maintenance mode on public pages (an HttpOnly, signed, 12-hour cookie).
route('POST', '/bypass', 'overview', async ({ env, staff }) => {
  const exp = Date.now() + 12 * 3600e3;
  const sig = await bypassSig(env, `${staff.uid}.${exp}`);
  return json({ ok: true }, 200, { 'set-cookie': `ld_staff=${staff.uid}.${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=43200` });
});
export async function bypassSig(env, data) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(`bypass:${env.VAULT_KEY}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data)));
  return [...s.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------------- overview, live, reports ----------------
route('GET', '/overview', 'overview', async ({ env, staff, db }) => {
  const role = staff.role;
  const today = dayKey();
  const weekAgo = dayKey(Date.now() - 7 * 864e5);
  const out = { role, alerts: await alerts(env, db, staff) };
  const [t, w] = await Promise.all([dayTotals(db, today), dayTotals(db, weekAgo)]);
  if (can(role, 'live') || can(role, 'reports')) {
    const live = await liveSessions(db);
    out.watchingNow = live.length;
    out.plays = { today: t.f?.played?.n || 0, lastWeek: w.f?.played?.n || 0 };
    out.visits = { today: t.f?.visit?.n || 0, lastWeek: w.f?.visit?.n || 0 };
    out.map = { estimated: t.f?.played?.cnt || {}, visits: t.f?.visit?.cnt || {} };
    out.pulses = pulses(live);
  }
  if (can(role, 'payments') || can(role, 'reports')) {
    out.revenue = { today: t.pay?.cents || 0, lastWeek: w.pay?.cents || 0, paidToday: t.pay?.n || 0, failedToday: t.fail?.n || 0 };
  }
  if (can(role, 'payments')) {
    const sales = await db.query(q('payments', { filters: [where('status', '==', 'paid')], order: [['paidAt', 'desc']], limit: 8 }));
    out.latestSales = sales.map((p) => ({ ref: p.id, name: p.name || 'Viewer', film: p.filmTitle, amountCents: p.amountCents, method: p.method, at: p.paidAt, county: p.loc?.county || null, country: p.loc?.country }));
  }
  if (can(role, 'films')) {
    const films = await db.query(q('films', { limit: 200 }));
    out.films = { published: films.filter((f) => f.status === 'published').length, drafts: films.filter((f) => f.status === 'draft').length };
  }
  if (can(role, 'suggestions')) out.newSuggestions = await db.count(q('suggestions', { filters: [where('status', '==', 'new')] }));
  out.setup = await setupStatus(env);
  return json(out);
});

async function liveSessions(db) {
  const docs = await db.query(q('sessions', { filters: [where('lastSeenAt', '>', Date.now() - 2 * 60e3)], order: [['lastSeenAt', 'desc']], limit: 300 }));
  return docs.filter((s) => !s.staff && !s.bot);
}
function pulses(live) {
  const by = {};
  for (const s of live) {
    const k = s.loc?.country === 'KE' ? (s.loc?.told && s.loc.told !== 'OUT' ? s.loc.told : s.loc?.county || 'KE') : s.loc?.country || 'XX';
    by[k] = (by[k] || 0) + 1;
  }
  return by;
}

route('GET', '/live', 'live', async ({ env, staff, db }) => {
  const live = await liveSessions(db);
  const names = can(staff.role, 'live.names');
  const uids = names ? [...new Set(live.filter((s) => s.uid).map((s) => s.uid))] : [];
  const users = uids.length ? await db.getAll(uids.map((u) => `users/${u}`)) : [];
  const nameOf = Object.fromEntries(uids.map((u, i) => [u, users[i]?.name || 'Viewer']));
  const filmIds = [...new Set(live.map((s) => s.filmId))];
  const films = filmIds.length ? await db.getAll(filmIds.map((f) => `films/${f}`)) : [];
  const titleOf = Object.fromEntries(filmIds.map((f, i) => [f, films[i]?.title || 'Film']));
  const today = dayKey();
  const t = await dayTotals(db, today);
  const out = {
    now: Date.now(),
    watching: live.map((s) => ({
      id: s.id, film: titleOf[s.filmId], viewer: s.uid && names ? nameOf[s.uid] : 'Private viewer',
      place: s.loc?.country === 'KE' ? (s.loc?.told && s.loc.told !== 'OUT' ? s.loc.told : s.loc?.county || 'unknown') : s.loc?.country,
      placeSource: s.loc?.told ? 'told' : 'estimated', country: s.loc?.country, device: s.dev?.type, os: s.dev?.os, model: s.dev?.model, network: s.loc?.network,
      position: s.position || 0, duration: s.durationSeconds || 0, minutes: Math.round((s.watchedSeconds || 0) / 60), lastSeenAt: s.lastSeenAt,
    })),
    pulses: pulses(live),
  };
  if (can(staff.role, 'payments') || can(staff.role, 'reports')) {
    out.revenueToday = t.pay?.cents || 0;
    out.paidToday = t.pay?.n || 0;
    const start = Date.parse(`${today}T00:00:00Z`) - 3 * 3600e3;
    const sales = await db.query(q('payments', { filters: [where('status', '==', 'paid'), where('paidAt', '>=', start)], order: [['paidAt', 'desc']], limit: 30 }));
    out.sales = sales.map((p) => ({ ref: can(staff.role, 'payments') ? p.id : null, name: can(staff.role, 'payments') ? (p.name || 'Viewer') : 'Viewer', film: p.filmTitle, amountCents: p.amountCents, method: p.method, at: p.paidAt, place: p.loc?.county || p.loc?.country }));
  }
  return json(out);
});

route('GET', '/reports/:kind', 'reports', async ({ env, url, params, staff, db }) => {
  if (params.kind.endsWith('.csv')) {
    const kind = params.kind.slice(0, -4);
    const csv = await reportCsv(env, kind, url, staff);
    await audit(env, staff, 'export.report', `reports/${kind}`, { note: url.search.slice(0, 200) });
    return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="lumendeo-${kind}-${dayKey()}.csv"`, 'cache-control': 'no-store' } });
  }
  return json(await report(env, params.kind, url, staff));
});

// Client-generated CSV exports (tables) are logged here; report CSVs are logged by the report route.
route('POST', '/exports', 'overview', async ({ env, req, staff }) => {
  const b = await readJson(req);
  await audit(env, staff, 'export.table', String(b.what || '').slice(0, 40), { note: `${Number(b.rows) || 0} rows` });
  return json({ ok: true });
});

// ---------------- alerts ----------------
async function setupStatus(env) {
  const [p, a, c] = await Promise.all([getKeys(env, 'paystack'), getKeys(env, 'aws'), getKeys(env, 'cloudfront')]).catch(() => [null, null, null]);
  const missing = [];
  if (!p) missing.push({ card: 'paystack', message: 'Add your Paystack keys so viewers can pay.' });
  if (!a) missing.push({ card: 'aws', message: 'Add your AWS storage keys so you can upload films.' });
  if (!c) missing.push({ card: 'cloudfront', message: 'Add your CloudFront details so films can play.' });
  return { missing, paystackMode: p ? (p.secretKey.startsWith('sk_live_') ? 'live' : 'test') : null };
}

async function alerts(env, db, staff) {
  const out = [];
  const role = staff.role;
  const open = await db.query(q('alerts', { filters: [where('open', '==', true)], limit: 20 }));
  for (const a of open) if (can(role, 'payments') || can(role, 'health')) out.push({ id: a.id, kind: a.kind, message: a.message, at: a.at });
  if (can(role, 'health')) {
    const h = await db.get('settings/health');
    if (h?.webhookRejected && h.lastWebhookRejectedAt > (h.webhookAckAt || 0) && Date.now() - h.lastWebhookRejectedAt < 3 * 864e5) out.push({ id: 'webhook', kind: 'webhook', message: 'A payment notification was refused because its signature did not match. If this repeats, check the webhook URL and secret key in Paystack.', at: h.lastWebhookRejectedAt });
    if (h?.lastWebhookAt && Date.now() - h.lastWebhookAt > 3 * 864e5) {
      const recentPaid = await db.count(q('payments', { filters: [where('status', '==', 'paid'), where('paidAt', '>', Date.now() - 3 * 864e5)] }));
      if (recentPaid > 0) out.push({ id: 'webhook-silent', kind: 'webhook', message: 'No payment notifications from Paystack in 3 days, although payments went through. Check the webhook URL in Paystack.', at: Date.now() });
    }
  }
  if (can(role, 'payments') || can(role, 'reports')) {
    const t = await dayTotals(db, dayKey());
    const failed = t.fail?.n || 0, paid = t.pay?.n || 0;
    if (failed >= 5 && failed > paid) out.push({ id: 'failures', kind: 'payments', message: `${failed} payments failed today against ${paid} successful. Open Payments to see the reasons.`, at: Date.now() });
  }
  if (can(role, 'films')) {
    const soon = await db.query(q('films', { filters: [where('status', '==', 'published'), where('expiresAt', '>', Date.now()), where('expiresAt', '<', Date.now() + 3 * 864e5)], limit: 10 }));
    for (const f of soon) out.push({ id: `expiry-${f.id}`, kind: 'film', message: `${f.title} leaves the site on ${new Date(f.expiresAt).toLocaleDateString('en-KE', { day: 'numeric', month: 'long' })}.`, at: f.expiresAt });
  }
  const usage = await db.get(`usage/${dayKey()}`);
  if (usage && can(role, 'health')) {
    if ((usage.requests || 0) > 80000) out.push({ id: 'worker-limit', kind: 'limits', message: `About ${usage.requests.toLocaleString()} Worker requests today. The free plan allows 100,000 a day; consider the $5 plan.`, at: Date.now() });
    const gb = (usage.bytes || 0) / 1024 ** 3;
    if (gb > 50) out.push({ id: 'bandwidth', kind: 'limits', message: `About ${gb.toFixed(0)} GB of film was delivered today. Check your AWS bill.`, at: Date.now() });
  }
  return out;
}
route('POST', '/alerts/:id/ack', 'overview', async ({ env, params, staff, db }) => {
  if (params.id === 'webhook') await db.commit([db.merge('settings/health', { webhookAckAt: Date.now() })]);
  else if (ID.test(params.id) || /^mismatch-[A-Za-z0-9]+$/.test(params.id)) await db.commit([db.merge(`alerts/${params.id}`, { open: false, ackBy: staff.uid, ackAt: Date.now() })]).catch(() => {});
  return json({ ok: true });
});

// ---------------- search (Ctrl/Cmd K) ----------------
route('GET', '/search', 'overview', async ({ url, staff, db }) => {
  const term = (url.searchParams.get('q') || '').trim().slice(0, 80);
  const out = [];
  if (term.length < 2) return json({ results: out });
  const lower = term.toLowerCase();
  if (can(staff.role, 'films')) {
    const films = await db.query(q('films', { limit: 200, select: ['title', 'slug', 'status'] }));
    for (const f of films) if (f.title?.toLowerCase().includes(lower) || f.slug?.includes(lower)) out.push({ type: 'film', id: f.id, label: f.title, sub: f.status, href: `#/films/${f.id}` });
  }
  if (can(staff.role, 'people')) {
    const phone = normalisePhone(term);
    const found = phone
      ? await db.query(q('users', { filters: [where('phone', '==', phone)], limit: 5 }))
      : EMAIL.test(term) ? await db.query(q('users', { filters: [where('email', '==', lower)], limit: 5 }))
        : await db.query(q('users', { filters: [where('nameLower', '>=', lower), where('nameLower', '<', `${lower}`)], limit: 5 }));
    for (const u of found) out.push({ type: 'person', id: u.id, label: u.name || u.email || u.phone || 'Viewer', sub: u.email || u.phone || '', href: `#/people/${u.id}` });
  }
  if (can(staff.role, 'payments')) {
    if (/^LD[A-Z0-9]{6,}$/i.test(term)) {
      const p = await db.get(`payments/${term.toUpperCase()}`);
      if (p) out.push({ type: 'payment', id: p.id, label: p.id, sub: `${p.status} · ${p.filmTitle}`, href: `#/payments/${p.id}` });
    }
    const phone = normalisePhone(term);
    if (phone) {
      const ps = await db.query(q('payments', { filters: [where('phone', '==', phone)], order: [['createdAt', 'desc']], limit: 5 }));
      for (const p of ps) out.push({ type: 'payment', id: p.id, label: `${p.name || 'Viewer'} · ${p.id}`, sub: p.status, href: `#/payments/${p.id}` });
    }
  }
  const screens = [['Overview', 'overview', 'overview'], ['Live', 'live', 'live'], ['Analytics', 'analytics', 'reports'], ['Films', 'films', 'films'], ['People', 'people', 'people'], ['Payments', 'payments', 'payments'], ['Promos and referrals', 'promos', 'promos'], ['Suggestions', 'suggestions', 'suggestions'], ['Site editor', 'site', 'site'], ['Team', 'team', 'team'], ['Keys and health', 'keys', 'keys'], ['Audit log', 'audit', 'audit'], ['Business rules', 'site/rules', 'site'], ['Colours', 'site/look', 'site'], ['Typography', 'site/type', 'site'], ['Content and pages', 'site/content', 'site']];
  for (const [label, hash, perm] of screens) if (can(staff.role, perm) && label.toLowerCase().includes(lower)) out.push({ type: 'screen', id: hash, label, sub: 'Go to screen', href: `#/${hash}` });
  return json({ results: out.slice(0, 20) });
});

// ---------------- films ----------------
route('GET', '/films', 'films', async ({ env, url, db }) => {
  const docs = await db.query(q('films', { limit: 300 }));
  const files = docs.length ? await db.getAll(docs.map((f) => `filmFiles/${f.id}`)) : [];
  const cfg = await publishedSite(env);
  const { mediaDomain } = await publicSettings(env);
  const showArchived = url.searchParams.get('archived') === '1';
  return json({
    films: docs.filter((f) => showArchived || f.status !== 'archived').map((f, i) => ({
      ...strip(f), poster: filmPublic(f, cfg, mediaDomain).poster, trailerUrl: filmPublic(f, cfg, mediaDomain).trailerUrl,
      video: files[i] ? { size: files[i].size, type: files[i].type, uploadedAt: files[i].uploadedAt } : null,
    })).sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || (b.createdAt || 0) - (a.createdAt || 0)),
    defaultPriceCents: cfg.rules.priceCents,
    mediaReady: !!mediaDomain,
  });
});
const strip = (d) => { const { __path, __updated, ...r } = d; return r; };

async function slugFree(db, slug, except) {
  const hits = await db.query(q('films', { filters: [where('slug', '==', slug)], limit: 2 }));
  return !hits.some((h) => h.id !== except);
}

route('POST', '/films', 'films', async ({ env, req, staff, db }) => {
  const b = await readJson(req, 64 * 1024);
  const data = filmFields(b, false);
  if (!(await slugFree(db, data.slug))) throw bad('slug-taken', 'Another film already uses that web address. Change it slightly.');
  const id = randomId(20);
  const doc = { status: 'draft', featured: false, cast: [], synopsis: '', tagline: '', theme: '', genre: '', priceCents: null, publishedAt: null, expiresAt: null, posterKey: null, backdropKey: null, trailerKey: null, order: 999, ...data, createdAt: Date.now(), updatedAt: Date.now(), createdBy: staff.uid };
  await db.commit([db.create(`films/${id}`, doc)]);
  await audit(env, staff, 'film.create', `films/${id}`, { after: doc });
  clearSiteCache();
  return json({ id });
});

route('GET', '/films/:id', 'films', async ({ env, params, db }) => {
  const [f, file] = await db.getAll([`films/${params.id}`, `filmFiles/${params.id}`]);
  if (!f) throw notFound('Film not found');
  const cfg = await publishedSite(env);
  const { mediaDomain } = await publicSettings(env);
  const pub = filmPublic(f, cfg, mediaDomain);
  return json({ film: { ...strip(f), poster: pub.poster, trailerUrl: pub.trailerUrl }, video: file ? strip(file) : null, defaultPriceCents: cfg.rules.priceCents });
});

route('PATCH', '/films/:id', 'films', async ({ env, req, params, staff, db }) => {
  const b = await readJson(req, 64 * 1024);
  const before = await db.get(`films/${params.id}`);
  if (!before) throw notFound('Film not found');
  const data = filmFields(b, true);
  if (data.slug && !(await slugFree(db, data.slug, params.id))) throw bad('slug-taken', 'Another film already uses that web address.');
  if (data.status === 'published' && !before.publishedAt && data.publishedAt === undefined) data.publishedAt = Date.now();
  if (data.status === 'published') {
    const file = await db.get(`filmFiles/${params.id}`);
    if (!file?.videoKey) throw bad('no-video', 'Upload the film before publishing it.');
  }
  data.updatedAt = Date.now();
  const writes = [db.merge(`films/${params.id}`, data)];
  // Only one film is the film of the month.
  if (data.featured === true) {
    const others = await db.query(q('films', { filters: [where('featured', '==', true)], limit: 20 }));
    for (const o of others) if (o.id !== params.id) writes.push(db.merge(`films/${o.id}`, { featured: false }));
  }
  await db.commit(writes);
  await audit(env, staff, 'film.update', `films/${params.id}`, { before: pick(before, Object.keys(data)), after: data });
  clearSiteCache();
  return json({ ok: true });
});
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => k in (o || {})).map((k) => [k, o[k]]));

route('POST', '/films/:id/duplicate', 'films', async ({ env, params, staff, db }) => {
  const f = await db.get(`films/${params.id}`);
  if (!f) throw notFound('Film not found');
  const id = randomId(20);
  let slug = `${f.slug}-copy`;
  for (let i = 2; !(await slugFree(db, slug)) && i < 20; i++) slug = `${f.slug}-copy-${i}`;
  const { id: _i, __path, __updated, ...rest } = f;
  await db.commit([db.create(`films/${id}`, { ...rest, title: `${f.title} (copy)`, slug, status: 'draft', featured: false, publishedAt: null, createdAt: Date.now(), updatedAt: Date.now(), createdBy: staff.uid })]);
  await audit(env, staff, 'film.duplicate', `films/${id}`, { note: `from ${params.id}` });
  return json({ id });
});

route('POST', '/films/reorder', 'films', async ({ env, req, staff, db }) => {
  const b = await readJson(req);
  if (!Array.isArray(b.ids) || b.ids.length > 300 || !b.ids.every((x) => ID.test(x))) throw bad('invalid', 'Invalid order');
  await db.commit(b.ids.map((id, i) => db.merge(`films/${id}`, { order: i }, { mustExist: true })));
  await audit(env, staff, 'film.reorder', 'films', { after: b.ids });
  clearSiteCache();
  return json({ ok: true });
});

// Deleting archives first; permanent deletion needs the title typed in and the Owner role.
route('DELETE', '/films/:id', 'films.delete', async ({ env, req, params, staff, db }) => {
  const b = await readJson(req);
  const [f, file] = await db.getAll([`films/${params.id}`, `filmFiles/${params.id}`]);
  if (!f) throw notFound('Film not found');
  if (f.status !== 'archived') throw bad('archive-first', 'Archive the film first.');
  if (String(b.confirmTitle || '').trim() !== f.title) throw bad('confirm', 'Type the film title exactly to delete it permanently.');
  const keys = [file?.videoKey, f.trailerKey, ...(f.posterKey ? [480, 960, 1600].map((w) => `${f.posterKey}-${w}.webp`) : []), ...(f.backdropKey ? [480, 960, 1600].map((w) => `${f.backdropKey}-${w}.webp`) : [])].filter(Boolean);
  for (const k of keys) await media.deleteObject(env, k).catch(() => {});
  await db.commit([db.delete(`films/${params.id}`), db.delete(`filmFiles/${params.id}`)]);
  await audit(env, staff, 'film.delete', `films/${params.id}`, { before: f, note: `Removed ${keys.length} stored files` });
  clearSiteCache();
  return json({ ok: true });
});

// ---------------- uploads (direct to S3) ----------------
route('POST', '/uploads/start', 'films', async ({ env, req, staff }) => {
  const b = await readJson(req);
  const kind = b.kind;
  if (!['film', 'trailer'].includes(kind)) throw bad('invalid', 'Unknown upload kind');
  if (kind === 'film' && !can(staff.role, 'films')) throw new HttpError(403, 'forbidden', 'Your role does not allow this.');
  const size = int(b.size, { min: 1, max: media.KINDS[kind].max, name: 'File size' });
  if (!media.KINDS[kind].types.includes(b.type)) throw bad('invalid', 'Films and trailers must be MP4 (H.264 and AAC).');
  const key = media.newKey(kind, 'mp4');
  const uploadId = await media.startMultipart(env, { key, type: b.type });
  return json({ key, uploadId, partSize: media.PART_SIZE, parts: Math.ceil(size / media.PART_SIZE) });
});
route('POST', '/uploads/parts', 'films', async ({ env, req }) => {
  const b = await readJson(req);
  if (!(media.validKey(b.key, 'film') || media.validKey(b.key, 'trailer')) || typeof b.uploadId !== 'string' || b.uploadId.length > 400) throw bad('invalid', 'Unknown upload');
  if (!Array.isArray(b.parts) || !b.parts.length || b.parts.length > 50 || !b.parts.every((n) => Number.isInteger(n) && n >= 1 && n <= 10000)) throw bad('invalid', 'Invalid parts');
  return json({ urls: await media.partUrls(env, { key: b.key, uploadId: b.uploadId, parts: b.parts }) });
});
route('POST', '/uploads/list', 'films', async ({ env, req }) => {
  const b = await readJson(req);
  if (!(media.validKey(b.key, 'film') || media.validKey(b.key, 'trailer'))) throw bad('invalid', 'Unknown upload');
  return json({ parts: await media.listParts(env, { key: b.key, uploadId: String(b.uploadId) }) });
});
route('POST', '/uploads/complete', 'films', async ({ env, req, staff, db }) => {
  const b = await readJson(req, 512 * 1024);
  const kind = media.validKey(b.key, 'film') ? 'film' : media.validKey(b.key, 'trailer') ? 'trailer' : null;
  if (!kind || !ID.test(b.filmId || '')) throw bad('invalid', 'Unknown upload');
  if (!Array.isArray(b.parts) || !b.parts.length || b.parts.length > 10000) throw bad('invalid', 'Invalid parts');
  const parts = b.parts.map((p) => ({ n: int(p.n, { min: 1, max: 10000 }), etag: str(p.etag, { max: 80, required: true, pattern: /^"?[A-Za-z0-9-]+"?$/ }) }));
  const film = await db.get(`films/${b.filmId}`);
  if (!film) throw notFound('Film not found');
  await media.completeMultipart(env, { key: b.key, uploadId: String(b.uploadId), parts });
  const head = await media.headObject(env, b.key);
  if (kind === 'film') {
    const old = await db.get(`filmFiles/${b.filmId}`);
    await db.commit([db.set(`filmFiles/${b.filmId}`, { videoKey: b.key, size: head?.size || 0, type: 'video/mp4', uploadedAt: Date.now(), uploadedBy: staff.uid })]);
    if (old?.videoKey && old.videoKey !== b.key) await media.deleteObject(env, old.videoKey).catch(() => {});
  } else {
    await db.commit([db.merge(`films/${b.filmId}`, { trailerKey: b.key, updatedAt: Date.now() })]);
    if (film.trailerKey && film.trailerKey !== b.key) await media.deleteObject(env, film.trailerKey).catch(() => {});
    clearSiteCache();
  }
  await audit(env, staff, `film.upload.${kind}`, `films/${b.filmId}`, { after: { key: b.key, size: head?.size || 0 } });
  return json({ ok: true, size: head?.size || 0 });
});
route('POST', '/uploads/abort', 'films', async ({ env, req }) => {
  const b = await readJson(req);
  if (media.validKey(b.key, 'film') || media.validKey(b.key, 'trailer')) await media.abortMultipart(env, { key: b.key, uploadId: String(b.uploadId) }).catch(() => {});
  return json({ ok: true });
});
// Images are resized to WebP in the admin's browser; this returns one presigned PUT per size.
route('POST', '/uploads/image', 'overview', async ({ env, req, staff }) => {
  const b = await readJson(req);
  const purpose = b.purpose;
  if (['poster', 'backdrop'].includes(purpose) && !can(staff.role, 'films')) throw new HttpError(403, 'forbidden', 'Your role does not allow this.');
  if (['logo', 'favicon', 'share', 'font', 'seo'].includes(purpose) && !can(staff.role, 'site')) throw new HttpError(403, 'forbidden', 'Your role does not allow this.');
  if (purpose === 'poster' || purpose === 'backdrop') {
    const base = `images/${randomId(20)}`;
    const urls = {};
    for (const w of [480, 960, 1600]) urls[w] = await media.presign(env, { method: 'PUT', key: `${base}-${w}.webp`, expires: 1800 });
    return json({ base, urls });
  }
  const ext = purpose === 'font' ? 'woff2' : ['webp', 'png', 'svg', 'jpg'].includes(b.ext) ? b.ext : null;
  if (!ext || !['logo', 'favicon', 'share', 'font', 'seo'].includes(purpose)) throw bad('invalid', 'Unknown image type');
  const key = media.newKey(purpose === 'font' ? 'font' : 'image', ext);
  const url = await media.presign(env, { method: 'PUT', key, expires: 1800 });
  const domain = (await publicSettings(env)).mediaDomain;
  return json({ key, url, publicUrl: domain ? `https://${domain}/${key}` : null });
});

// ---------------- people ----------------
route('GET', '/people', 'people', async ({ url, db }) => {
  const term = (url.searchParams.get('q') || '').trim().slice(0, 80);
  const cursor = Number(url.searchParams.get('cursor')) || null;
  const filter = url.searchParams.get('filter');
  let docs;
  const phone = normalisePhone(term);
  if (phone) docs = await db.query(q('users', { filters: [where('phone', '==', phone)], limit: 50 }));
  else if (EMAIL.test(term)) docs = await db.query(q('users', { filters: [where('email', '==', term.toLowerCase())], limit: 50 }));
  else if (term) { const l = term.toLowerCase(); docs = await db.query(q('users', { filters: [where('nameLower', '>=', l), where('nameLower', '<', `${l}`)], limit: 50 })); }
  else {
    const filters = filter === 'blocked' ? [where('blocked', '==', true)] : filter === 'paying' ? [where('paidCount', '>', 0)] : [];
    docs = await db.query(q('users', { filters, order: filter === 'paying' ? [['paidCount', 'desc']] : [['createdAt', 'desc']], limit: 50, startAfter: cursor && filter !== 'paying' ? [cursor] : undefined }));
  }
  return json({
    people: docs.map((u) => ({ uid: u.id, name: u.name || '', email: u.email || '', phone: u.phone || '', paidCount: u.paidCount || 0, paidCents: u.paidCents || 0, credits: u.creditBalance || 0, blocked: !!u.blocked, createdAt: u.createdAt || null, linked: !!u.email })),
    next: docs.length === 50 && !term && filter !== 'paying' ? docs[49].createdAt : null,
  });
});

route('GET', '/people/:uid', 'people', async ({ env, params, staff, db }) => {
  const uid = params.uid;
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(uid)) throw notFound();
  const [u, notes] = await db.getAll([`users/${uid}`, `staffNotes/${uid}`]);
  if (!u) throw notFound('Person not found');
  const [pays, ents, credits, sessions] = await Promise.all([
    db.query(q('payments', { filters: [where('uid', '==', uid)], order: [['createdAt', 'desc']], limit: 50 })),
    db.query(q('entitlements', { filters: [where('uid', '==', uid)], limit: 100 })),
    db.query(q('credits', { filters: [where('uid', '==', uid)], order: [['createdAt', 'desc']], limit: 100 })),
    u.analyticsConsent === true ? db.query(q('sessions', { filters: [where('uid', '==', uid)], order: [['startedAt', 'desc']], limit: 50 })) : [],
  ]);
  const filmIds = [...new Set(ents.map((e) => e.filmId).concat(sessions.map((s) => s.filmId)))];
  const films = filmIds.length ? await db.getAll(filmIds.map((f) => `films/${f}`)) : [];
  const title = Object.fromEntries(filmIds.map((f, i) => [f, films[i]?.title || '(deleted film)']));
  const authUser = (await lookupUsers(env, { uids: [uid] }).catch(() => []))[0];
  await audit(env, staff, 'profile.view', `users/${uid}`);
  const devices = {};
  for (const s of sessions) { const k = `${s.dev?.model || s.dev?.os} · ${s.dev?.browser}`; devices[k] = Math.max(devices[k] || 0, s.lastSeenAt || 0); }
  return json({
    person: { uid, name: u.name || '', email: u.email || authUser?.email || '', phone: u.phone || '', county: u.county || null, blocked: !!u.blocked, blockedReason: u.blockedReason || '', credits: u.creditBalance || 0, paidCount: u.paidCount || 0, paidCents: u.paidCents || 0, createdAt: u.createdAt, consent: u.analyticsConsent ?? null, linked: !!(authUser?.email || u.email), providers: (authUser?.providerUserInfo || []).map((p) => p.providerId), lastSignIn: authUser?.lastLoginAt ? Number(authUser.lastLoginAt) : null },
    payments: pays.map((p) => ({ ref: p.id, film: p.filmTitle, amountCents: p.amountCents, method: p.method, status: p.status, at: p.createdAt, paidAt: p.paidAt, failureReason: p.failureReason })),
    access: ents.map((e) => ({ filmId: e.filmId, film: title[e.filmId], source: e.source, grantedAt: e.grantedAt, expiresAt: e.expiresAt, untilFilm: !!e.untilFilm, revoked: !!e.revoked })),
    credits: credits.map((c) => ({ id: c.id, source: c.source, status: c.status, expiresAt: c.expiresAt, createdAt: c.createdAt, usedOn: c.usedOnFilmId ? title[c.usedOnFilmId] || c.usedOnFilmId : null })),
    devices: Object.entries(devices).map(([label, lastSeen]) => ({ label, lastSeen })),
    viewing: sessions.map((s) => ({ film: title[s.filmId], at: s.startedAt, minutes: Math.round((s.watchedSeconds || 0) / 60), finished: !!s.finished, device: s.dev?.type, place: s.loc?.told || s.loc?.county || s.loc?.country })),
    notes: notes?.items || [],
  });
});

route('POST', '/people/:uid/grant', 'people', async ({ env, req, params, staff, db }) => {
  const b = await readJson(req);
  if (!ID.test(b.filmId || '')) throw bad('invalid', 'Choose a film');
  const days = b.days === null || b.days === undefined || b.days === '' ? null : int(b.days, { min: 1, max: 365, name: 'Days' });
  const [film, u] = await db.getAll([`films/${b.filmId}`, `users/${params.uid}`]);
  if (!film || !u) throw notFound();
  const cfg = await publishedSite(env);
  const access = days ? { expiresAt: Date.now() + days * 864e5, untilFilm: false } : accessExpiry(film, cfg.rules);
  await db.commit([db.set(`entitlements/${params.uid}_${b.filmId}`, { uid: params.uid, filmId: b.filmId, source: 'admin', sourceRef: staff.uid, grantedAt: Date.now(), ...access, revoked: false, reason: str(b.reason, { max: 200 }) })]);
  await audit(env, staff, 'access.grant', `users/${params.uid}`, { after: { film: film.title, ...access }, note: b.reason });
  return json({ ok: true });
});
route('POST', '/people/:uid/revoke', 'people', async ({ env, req, params, staff, db }) => {
  const b = await readJson(req);
  if (!ID.test(b.filmId || '')) throw bad('invalid', 'Choose a film');
  const ent = await db.get(`entitlements/${params.uid}_${b.filmId}`);
  if (!ent) throw notFound('No access to remove');
  await db.commit([db.merge(`entitlements/${params.uid}_${b.filmId}`, { revoked: true, revokedAt: Date.now(), revokedBy: staff.uid })]);
  await audit(env, staff, 'access.revoke', `users/${params.uid}`, { before: ent, note: b.reason });
  return json({ ok: true });
});
// Support may give up to 5 credits per person per day; Owner and Manager have no daily cap.
route('POST', '/people/:uid/credits', 'credits', async ({ env, req, params, staff, db }) => {
  const b = await readJson(req);
  const n = int(b.count, { min: -50, max: 50, name: 'Credits' });
  if (n === 0) throw bad('invalid', 'Enter a number of credits');
  const reason = str(b.reason, { max: 200, required: true, name: 'Reason' });
  const u = await db.get(`users/${params.uid}`);
  if (!u) throw notFound('Person not found');
  const cfg = await publishedSite(env);
  const now = Date.now();
  const writes = [];
  if (n > 0) {
    if (!can(staff.role, 'credits.unlimited')) {
      const dayStart = Date.parse(`${dayKey()}T00:00:00Z`) - 3 * 3600e3;
      const today = await db.query(q('credits', { filters: [where('uid', '==', params.uid), where('source', '==', 'admin'), where('createdAt', '>=', dayStart)], limit: 20 }));
      if (today.length + n > 5) throw new HttpError(403, 'limit', `Support can give at most 5 credits per person per day. ${Math.max(0, 5 - today.length)} left today for this person.`);
    }
    for (let i = 0; i < n; i++) writes.push(db.create(`credits/${randomId(20)}`, { uid: params.uid, source: 'admin', sourceRef: staff.uid, reason, status: 'available', createdAt: now, expiresAt: now + cfg.rules.creditExpiryDays * 864e5, usedOnFilmId: null, usedAt: null }));
    writes.push(db.inc(`users/${params.uid}`, { creditBalance: n }));
  } else {
    const avail = await db.query(q('credits', { filters: [where('uid', '==', params.uid), where('status', '==', 'available')], order: [['expiresAt', 'asc']], limit: -n }));
    for (const c of avail) writes.push(db.merge(`credits/${c.id}`, { status: 'removed', removedBy: staff.uid, removedAt: now }));
    if (avail.length) writes.push(db.inc(`users/${params.uid}`, { creditBalance: -avail.length }));
  }
  await db.commit(writes);
  await audit(env, staff, 'credits.adjust', `users/${params.uid}`, { after: { count: n }, note: reason });
  return json({ ok: true });
});
route('POST', '/people/:uid/block', 'people', async ({ env, req, params, staff, db }) => {
  const b = await readJson(req);
  const blocked = bool(b.blocked);
  const before = await db.get(`users/${params.uid}`);
  if (!before) throw notFound('Person not found');
  await db.commit([db.merge(`users/${params.uid}`, { blocked, blockedReason: blocked ? str(b.reason, { max: 200 }) : '', blockedAt: blocked ? Date.now() : null, blockedBy: blocked ? staff.uid : null })]);
  if (blocked) await revokeSessions(env, params.uid).catch(() => {});
  await audit(env, staff, blocked ? 'person.block' : 'person.unblock', `users/${params.uid}`, { before: { blocked: !!before.blocked }, after: { blocked }, note: b.reason });
  return json({ ok: true });
});
route('POST', '/people/:uid/note', 'people', async ({ env, req, params, staff, db }) => {
  const b = await readJson(req);
  const text = str(b.text, { max: 1000, min: 1, required: true, name: 'Note' });
  const doc = await db.get(`staffNotes/${params.uid}`);
  const items = [{ text, by: staff.name, at: Date.now() }, ...(doc?.items || [])].slice(0, 100);
  await db.commit([db.set(`staffNotes/${params.uid}`, { items })]);
  await audit(env, staff, 'person.note', `users/${params.uid}`, { after: { text } });
  return json({ ok: true, items });
});
route('GET', '/people/:uid/export', 'people', async ({ env, params, staff }) => {
  const data = await exportUserData(env, params.uid);
  await audit(env, staff, 'export.person', `users/${params.uid}`);
  return json(data);
});
route('DELETE', '/people/:uid', 'people.delete', async ({ env, req, params, staff }) => {
  const b = await readJson(req);
  if (b.confirm !== 'DELETE') throw bad('confirm', 'Type DELETE to confirm');
  const r = await deleteUserData(env, params.uid);
  await audit(env, staff, 'person.delete', `users/${params.uid}`, { removed: r.removed });
  return json({ ok: true });
});

// ---------------- payments ----------------
route('GET', '/payments', 'payments', async ({ url, db }) => {
  const term = (url.searchParams.get('q') || '').trim().slice(0, 80);
  const status = url.searchParams.get('status');
  const method = url.searchParams.get('method');
  const cursor = Number(url.searchParams.get('cursor')) || null;
  let docs;
  if (/^LD[A-Z0-9]{6,}$/i.test(term)) { const p = await db.get(`payments/${term.toUpperCase()}`); docs = p ? [p] : []; }
  else if (normalisePhone(term)) docs = await db.query(q('payments', { filters: [where('phone', '==', normalisePhone(term))], order: [['createdAt', 'desc']], limit: 50 }));
  else if (term) { const l = term.toLowerCase(); docs = await db.query(q('payments', { filters: [where('nameLower', '>=', l), where('nameLower', '<', `${l}`)], limit: 50 })); }
  else {
    const filters = [];
    if (['pending', 'paid', 'failed', 'refunded', 'review'].includes(status)) filters.push(where('status', '==', status));
    if (['mpesa', 'card', 'free'].includes(method)) filters.push(where('method', '==', method));
    docs = await db.query(q('payments', { filters, order: [['createdAt', 'desc']], limit: 50, startAfter: cursor ? [cursor] : undefined }));
  }
  return json({
    payments: docs.map((p) => ({ ref: p.id, name: p.name || '', phone: p.phone || '', film: p.filmTitle, amountCents: p.amountCents, method: p.method, status: p.status, failureReason: p.failureReason, createdAt: p.createdAt, paidAt: p.paidAt, uid: p.uid })),
    next: docs.length === 50 && !term ? docs[49].createdAt : null,
  });
});
route('GET', '/payments/:ref', 'payments', async ({ params, staff, db }) => {
  const p = await db.get(`payments/${params.ref}`);
  if (!p) throw notFound('Payment not found');
  const timeline = [
    { at: p.createdAt, label: `${p.method === 'mpesa' ? 'M-PESA prompt sent' : p.method === 'card' ? 'Card checkout opened' : 'Promo applied'}` },
    p.lastCheckedAt && { at: p.lastCheckedAt, label: 'Last checked with Paystack' },
    p.paidAt && { at: p.paidAt, label: 'Paid and access granted' },
    p.status === 'failed' && { at: p.updatedAt, label: `Failed: ${p.failureReason}${p.gatewayResponse ? ` (${p.gatewayResponse})` : ''}` },
    p.refund?.at && { at: p.refund.at, label: `Refund ${p.refund.status} by ${p.refund.byName || 'staff'}${p.refund.endAccess ? ', access ended' : ', access kept'}` },
  ].filter(Boolean).sort((a, b) => a.at - b.at);
  return json({ payment: { ...scrub(strip(p)), ref: p.id }, timeline, canRefund: can(staff.role, 'payments.refund') });
});
route('POST', '/payments/:ref/recheck', 'recheck', async ({ env, params, staff, db }) => {
  const p = await db.get(`payments/${params.ref}`);
  if (!p) throw notFound('Payment not found');
  const before = p.status;
  const after = p.status === 'pending' || p.status === 'failed' ? await recheckAny(env, params.ref, p) : p.status;
  await audit(env, staff, 'payment.recheck', `payments/${params.ref}`, { before: { status: before }, after: { status: after } });
  return json({ status: after });
});
async function recheckAny(env, ref, p) {
  // A failed payment can still turn out paid (late M-PESA confirmation); fulfilment is idempotent.
  if (p.status === 'failed') {
    const db = new Firestore(env);
    const v = await paystack.verify(env, ref);
    if (v.found && v.status === 'success') {
      await db.commit([db.merge(`payments/${ref}`, { status: 'pending' })]);
      const { fulfil } = await import('./fulfil.js');
      return (await fulfil(env, ref, v)).status;
    }
    return 'failed';
  }
  return recheck(env, ref, p);
}
// Refunds: Owner only, recent sign-in, run once however many times the button is pressed.
route('POST', '/payments/:ref/refund', 'payments.refund', async ({ env, req, params, staff, db }) => {
  requireRecentSignIn(staff);
  const b = await readJson(req);
  const endAccess = bool(b.endAccess);
  const ref = params.ref;
  const claim = await db.transaction(async (tx) => {
    const p = await tx.get(`payments/${ref}`);
    if (!p) throw notFound('Payment not found');
    if (p.status !== 'paid') throw bad('not-paid', 'Only paid payments can be refunded.');
    if (p.refund && p.refund.status !== 'failed') return { already: true, p };
    if (!p.amountCents) throw bad('free', 'This was a free promo; there is nothing to refund.');
    tx.write(db.merge(`payments/${ref}`, { refund: whole({ status: 'requested', at: Date.now(), by: staff.uid, byName: staff.name, endAccess, reason: str(b.reason, { max: 200 }) }) }));
    return { already: false, p };
  });
  if (claim.already) return json({ ok: true, already: true, refund: claim.p.refund });
  try {
    const r = await paystack.refund(env, { reference: ref, amountCents: claim.p.amountCents });
    const writes = [db.merge(`payments/${ref}`, { status: 'refunded', refund: { status: 'processed', gatewayId: r.id || null, gatewayStatus: r.status || null } })];
    if (endAccess) writes.push(db.merge(`entitlements/${claim.p.uid}_${claim.p.filmId}`, { revoked: true, revokedAt: Date.now(), revokedBy: staff.uid }));
    writes.push(db.inc(`stats/${dayKey()}/shards/0`, { 'refund.n': 1, 'refund.cents': claim.p.amountCents }));
    await db.commit(writes);
  } catch (e) {
    await db.commit([db.merge(`payments/${ref}`, { refund: { status: 'failed', error: String(e.message).slice(0, 200) } })]);
    throw e;
  }
  await audit(env, staff, 'payment.refund', `payments/${ref}`, { after: { amountCents: claim.p.amountCents, endAccess } });
  return json({ ok: true });
});

// ---------------- promos and referrals ----------------
route('GET', '/promos', 'promos', async ({ db }) => {
  const docs = await db.query(q('promos', { order: [['createdAt', 'desc']], limit: 200 }));
  return json({ promos: docs.map((p) => ({ code: p.id, ...strip(p) })) });
});
const promoFields = (b) => {
  const out = {};
  if ('kind' in b) { if (!['percent', 'fixed'].includes(b.kind)) throw bad('invalid', 'Choose percent or fixed'); out.kind = b.kind; }
  if ('value' in b) out.value = int(b.value, { min: 1, max: b.kind === 'percent' ? 100 : 10000000, name: 'Discount' });
  if ('filmId' in b) { if (b.filmId && !ID.test(b.filmId)) throw bad('invalid', 'Unknown film'); out.filmId = b.filmId || null; }
  if ('maxUses' in b) out.maxUses = b.maxUses === null || b.maxUses === '' ? null : int(b.maxUses, { min: 1, max: 1000000, name: 'Use limit' });
  if ('expiresAt' in b) out.expiresAt = b.expiresAt === null ? null : int(b.expiresAt, { min: 0, max: 4102444800000 });
  if ('startsAt' in b) out.startsAt = b.startsAt === null ? null : int(b.startsAt, { min: 0, max: 4102444800000 });
  if ('oncePerViewer' in b) out.oncePerViewer = bool(b.oncePerViewer);
  if ('active' in b) out.active = bool(b.active);
  if ('note' in b) out.note = str(b.note, { max: 200 });
  return out;
};
route('POST', '/promos', 'promos', async ({ env, req, staff, db }) => {
  const b = await readJson(req);
  const code = str(b.code, { max: 24, min: 3, required: true, name: 'Code', pattern: /^[A-Za-z0-9]+$/ }).toUpperCase();
  const data = { kind: 'percent', value: 100, filmId: null, maxUses: null, expiresAt: null, startsAt: null, oncePerViewer: true, active: true, uses: 0, note: '', ...promoFields({ kind: 'percent', ...b }), createdAt: Date.now(), createdBy: staff.uid };
  try { await db.commit([db.create(`promos/${code}`, data)]); } catch (e) { if (e.code === 'precondition') throw bad('exists', 'That code already exists.'); throw e; }
  await audit(env, staff, 'promo.create', `promos/${code}`, { after: data });
  return json({ code });
});
route('PATCH', '/promos/:code', 'promos', async ({ env, req, params, staff, db }) => {
  const b = await readJson(req);
  const before = await db.get(`promos/${params.code}`);
  if (!before) throw notFound('Promo not found');
  const data = promoFields({ kind: before.kind, ...b });
  await db.commit([db.merge(`promos/${params.code}`, data)]);
  await audit(env, staff, 'promo.update', `promos/${params.code}`, { before: pick(before, Object.keys(data)), after: data });
  return json({ ok: true });
});
route('GET', '/referrals', 'referrals', async ({ env, staff, db }) => {
  const top = await db.query(q('referrals', { order: [['conversions', 'desc']], limit: 25 }));
  const users = top.length ? await db.getAll(top.filter((r) => r.uid).map((r) => `users/${r.uid}`)) : [];
  const byUid = Object.fromEntries(top.filter((r) => r.uid).map((r, i) => [r.uid, users[i]]));
  const showNames = can(staff.role, 'people');
  // Suspicious patterns: many payers sharing a phone, or many conversions in a short time.
  const recent = await db.query(q('payments', { filters: [where('status', '==', 'paid'), where('paidAt', '>', Date.now() - 30 * 864e5)], order: [['paidAt', 'desc']], limit: 500 }));
  const byCode = {};
  for (const p of recent) if (p.referralCode) (byCode[p.referralCode] ||= []).push(p);
  const flags = [];
  for (const [code, ps] of Object.entries(byCode)) {
    const phones = new Set(ps.map((p) => p.phone).filter(Boolean));
    const uids = new Set(ps.map((p) => p.uid));
    if (ps.length >= 3 && phones.size < ps.length / 2) flags.push({ code, message: `${ps.length} referred payments came from only ${phones.size} phone number${phones.size === 1 ? '' : 's'}.` });
    const hour = ps.filter((p) => p.paidAt > Date.now() - 3600e3).length;
    if (hour >= 5) flags.push({ code, message: `${hour} referred payments in the last hour.` });
    if (uids.size >= 5 && ps.every((p) => p.loc?.network === ps[0].loc?.network && p.dev === ps[0].dev && p.loc?.county === ps[0].loc?.county)) flags.push({ code, message: 'Every referred payment came from the same network, device type and area.' });
  }
  const cfg = await publishedSite(env);
  return json({
    leaderboard: top.map((r) => ({ code: r.id, name: showNames ? (byUid[r.uid]?.name || byUid[r.uid]?.email || 'Viewer') : `Referrer ${r.id}`, uid: showNames ? r.uid : null, clicks: r.clicks || 0, conversions: r.conversions || 0, creditsEarned: r.creditsEarned || 0, disabled: !!r.disabled })),
    flags,
    creditValueCents: cfg.rules.priceCents,
  });
});
route('PATCH', '/referrals/:code', 'referrals', async ({ env, req, params, staff, db }) => {
  const b = await readJson(req);
  await db.commit([db.merge(`referrals/${params.code}`, { disabled: bool(b.disabled) }, { mustExist: true })]);
  await audit(env, staff, b.disabled ? 'referral.disable' : 'referral.enable', `referrals/${params.code}`);
  return json({ ok: true });
});

// ---------------- suggestions ----------------
route('GET', '/suggestions', 'suggestions', async ({ url, staff, db }) => {
  const status = url.searchParams.get('status');
  const filters = ['new', 'reading', 'planned', 'done', 'archived'].includes(status) ? [where('status', '==', status)] : [];
  const docs = await db.query(q('suggestions', { filters, order: [['createdAt', 'desc']], limit: 200 }));
  const showContact = can(staff.role, 'people') || staff.role === 'editor';
  const demand = {};
  for (const s of docs) if (s.type === 'request' && s.filmTitle) { const k = s.filmTitle.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' '); (demand[k] ||= { title: s.filmTitle.trim(), count: 0 }).count++; }
  return json({
    suggestions: docs.map((s) => ({ id: s.id, type: s.type, filmTitle: s.filmTitle, rating: s.rating, message: s.message, name: showContact ? s.name : '', email: showContact ? s.email : '', status: s.status, assignee: s.assignee, createdAt: s.createdAt })),
    demand: Object.values(demand).sort((a, b) => b.count - a.count).slice(0, 20),
  });
});
route('PATCH', '/suggestions/:id', 'suggestions', async ({ env, req, params, staff, db }) => {
  const b = await readJson(req);
  const data = {};
  if ('status' in b) { if (!['new', 'reading', 'planned', 'done', 'archived'].includes(b.status)) throw bad('invalid', 'Unknown status'); data.status = b.status; }
  if ('assignee' in b) data.assignee = b.assignee ? str(b.assignee, { max: 80 }) : null;
  await db.commit([db.merge(`suggestions/${params.id}`, { ...data, updatedAt: Date.now() }, { mustExist: true })]);
  await audit(env, staff, 'suggestion.update', `suggestions/${params.id}`, { after: data });
  return json({ ok: true });
});

// ---------------- site editor ----------------
route('GET', '/site', 'site', async ({ db }) => {
  const [draft, pub] = await db.getAll(['site/draft', 'site/published']);
  const versions = await db.query(q('siteVersions', { order: [['at', 'desc']], limit: 30, select: ['at', 'byName', 'note', 'restoredFrom'] }));
  return json({
    draft: validateSite(draft?.config || pub?.config || {}).value,
    draftSavedAt: draft?.savedAt || null,
    published: validateSite(pub?.config || {}).value,
    publishedAt: pub?.publishedAt || null,
    versions: versions.map((v) => ({ id: v.id, at: v.at, by: v.byName, note: v.note || '', restoredFrom: v.restoredFrom || null })),
    defaults: DEFAULTS,
  });
});
route('PUT', '/site/draft', 'site', async ({ env, req, staff, db }) => {
  const b = await readJson(req, 256 * 1024);
  const { value, errors } = validateSite(b.config);
  await db.commit([db.set('site/draft', { config: value, savedAt: Date.now(), savedBy: staff.uid })]);
  return json({ ok: true, errors, blockers: publishBlockers(value), config: value });
});
route('POST', '/site/publish', 'site', async ({ env, req, staff, db }) => {
  const b = await readJson(req);
  const [draft, pub] = await db.getAll(['site/draft', 'site/published']);
  const { value } = validateSite(draft?.config || {});
  const blockers = publishBlockers(value);
  if (blockers.length) throw new HttpError(400, 'contrast', 'Some text would be hard to read. Fix the highlighted colours before publishing.', { blockers });
  const id = `${(9999999999999 - Date.now()).toString().padStart(13, '0')}${randomId(4)}`;
  await db.commit([
    db.set('site/published', { config: value, publishedAt: Date.now(), publishedBy: staff.uid, version: id }),
    db.set(`siteVersions/${id}`, { config: value, at: Date.now(), by: staff.uid, byName: staff.name, note: str(b.note, { max: 200 }) }),
  ]);
  await audit(env, staff, 'site.publish', 'site/published', { before: diffSummary(pub?.config, value), note: b.note });
  clearSiteCache();
  return json({ ok: true, version: id });
});
route('POST', '/site/restore/:id', 'site', async ({ env, params, staff, db }) => {
  const v = await db.get(`siteVersions/${params.id}`);
  if (!v) throw notFound('Version not found');
  const { value } = validateSite(v.config);
  const id = `${(9999999999999 - Date.now()).toString().padStart(13, '0')}${randomId(4)}`;
  await db.commit([
    db.set('site/published', { config: value, publishedAt: Date.now(), publishedBy: staff.uid, version: id }),
    db.set('site/draft', { config: value, savedAt: Date.now(), savedBy: staff.uid }),
    db.set(`siteVersions/${id}`, { config: value, at: Date.now(), by: staff.uid, byName: staff.name, note: `Restored version from ${new Date(v.at).toISOString().slice(0, 16).replace('T', ' ')}`, restoredFrom: params.id }),
  ]);
  await audit(env, staff, 'site.restore', 'site/published', { note: `Restored ${params.id}` });
  clearSiteCache();
  return json({ ok: true });
});
function diffSummary(a = {}, b = {}) {
  const out = {};
  for (const k of Object.keys(b)) if (JSON.stringify(a?.[k]) !== JSON.stringify(b[k])) out[k] = 'changed';
  return out;
}
// Rendered preview of the draft, for the editor's iframe (scripts do not run in it).
route('POST', '/site/preview', 'site', async ({ env, req, url }) => {
  const b = await readJson(req, 256 * 1024);
  const { value } = validateSite(b.config);
  value.__preview = b.theme === 'dark' ? 'dark' : 'light';
  const page = ['home', 'film', 'account', 'privacy', 'terms', 'about', 'help', 'notfound'].includes(b.page) ? b.page : 'home';
  const films = await catalog(env);
  const tpl = async (name) => (await env.ASSETS.fetch(new Request(new URL(`/${name}`, url.origin)))).text();
  const settings = await publicSettings(env);
  const common = { cfg: value, url: new URL('/', url.origin), copy: allCopy(value), payments: { mpesa: settings.payments, card: settings.payments } };
  let html;
  if (page === 'home') html = render.renderHome(await tpl('index.html'), { ...common, films });
  else if (page === 'film' && films[0]) html = render.renderFilm(await tpl('film.html'), { ...common, films, film: films[0] });
  else if (page === 'account') html = render.renderAccount(await tpl('account.html'), { ...common, films });
  else if (['privacy', 'terms', 'about', 'help'].includes(page)) html = render.renderPage(await tpl('page.html'), { ...common, key: page });
  else html = render.renderMessage(await tpl('404.html'), { ...common, title: value.copy['notfound.title'] || 'This page has wandered off', body: 'Preview', status: 404 });
  // Scripts never run in the preview frame; strip them so nothing is even attempted.
  html = html.replace(/<script\b(?![^>]*application\/json)[^>]*>[\s\S]*?<\/script>/g, '');
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
});

// ---------------- team ----------------
route('GET', '/team', 'team', async ({ db }) => {
  const [staff, invites] = await Promise.all([db.query(q('staff', { limit: 100 })), db.query(q('staffInvites', { limit: 100 }))]);
  return json({
    staff: staff.map((s) => ({ uid: s.id, name: s.name, email: s.email, role: s.role, active: s.active, lastSeenAt: s.lastSeenAt || null, joinedAt: s.joinedAt || null })),
    invites: invites.map((i) => ({ email: i.id, name: i.name, role: i.role, invitedAt: i.invitedAt, expiresAt: i.expiresAt })),
    roles: ROLES,
  });
});
route('POST', '/team/invite', 'team', async ({ env, req, staff, db }) => {
  const b = await readJson(req);
  const email = str(b.email, { max: 190, required: true, name: 'Email', pattern: EMAIL }).toLowerCase();
  if (!ROLES[b.role]) throw bad('invalid', 'Choose a role');
  const name = str(b.name, { max: 80, name: 'Name' });
  await db.commit([db.set(`staffInvites/${email}`, { name, role: b.role, invitedBy: staff.uid, invitedAt: Date.now(), expiresAt: Date.now() + 14 * 864e5 })]);
  // Make sure an email account exists so they can choose a password via "Forgot password".
  const existing = await lookupUsers(env, { emails: [email] }).catch(() => []);
  if (!existing.length) await createAuthUser(env, email).catch(() => {});
  await audit(env, staff, 'team.invite', `staffInvites/${email}`, { after: { role: b.role, name } });
  return json({ ok: true });
});
route('DELETE', '/team/invite/:email', 'team', async ({ env, params, staff, db }) => {
  await db.commit([db.delete(`staffInvites/${decodeURIComponent(params.email).toLowerCase()}`)]);
  await audit(env, staff, 'team.invite.cancel', `staffInvites/${params.email}`);
  return json({ ok: true });
});
async function ownersLeft(db, except) {
  const owners = await db.query(q('staff', { filters: [where('role', '==', 'owner'), where('active', '==', true)], limit: 20 }));
  return owners.filter((o) => o.id !== except).length;
}
route('PATCH', '/team/:uid', 'team', async ({ env, req, params, staff, db }) => {
  const b = await readJson(req);
  if (!ROLES[b.role]) throw bad('invalid', 'Choose a role');
  const before = await db.get(`staff/${params.uid}`);
  if (!before?.active) throw notFound('Team member not found');
  if (before.role === 'owner' && b.role !== 'owner' && !(await ownersLeft(db, params.uid))) throw bad('last-owner', 'There must always be at least one Owner.');
  await setClaims(env, params.uid, { role: b.role });
  await revokeSessions(env, params.uid);
  await db.commit([db.merge(`staff/${params.uid}`, { role: b.role })]);
  await audit(env, staff, 'team.role', `staff/${params.uid}`, { before: { role: before.role }, after: { role: b.role } });
  return json({ ok: true });
});
route('DELETE', '/team/:uid', 'team', async ({ env, params, staff, db }) => {
  const before = await db.get(`staff/${params.uid}`);
  if (!before) throw notFound('Team member not found');
  if (before.role === 'owner' && !(await ownersLeft(db, params.uid))) throw bad('last-owner', 'There must always be at least one Owner.');
  await db.commit([db.merge(`staff/${params.uid}`, { active: false, removedAt: Date.now(), removedBy: staff.uid })]);
  await setClaims(env, params.uid, {});
  await revokeSessions(env, params.uid);
  await audit(env, staff, 'team.remove', `staff/${params.uid}`, { before: { role: before.role, email: before.email } });
  return json({ ok: true });
});

// ---------------- security ----------------
route('GET', '/security', 'keys', async ({ env }) => {
  const s = await setupState(env);
  return json({ setupDisabled: s.disabled, secretSet: s.configured, ownerExists: s.ownerExists, setupRunAt: s.security.setupRunAt || null, updatedAt: s.security.updatedAt || null, updatedBy: s.security.updatedBy || null });
});
route('PATCH', '/security', 'keys', async ({ env, req, staff, db }) => {
  const b = await readJson(req);
  if (typeof b.setupDisabled !== 'boolean') throw bad('invalid', 'Choose on or off');
  if (!b.setupDisabled) requireRecentSignIn(staff); // reopening a door needs a fresh sign-in
  const before = (await db.get('settings/security'))?.setupDisabled === true;
  if (before === b.setupDisabled) return json({ ok: true, setupDisabled: before });
  await db.commit([db.merge('settings/security', { setupDisabled: b.setupDisabled, updatedAt: Date.now(), updatedBy: staff.name })]);
  await audit(env, staff, 'security.setup', 'settings/security', { before: { setupDisabled: before }, after: { setupDisabled: b.setupDisabled }, note: `Setup page ${b.setupDisabled ? 'switched off' : 'switched ON'}` });
  return json({ ok: true, setupDisabled: b.setupDisabled });
});

// ---------------- keys and health ----------------
route('GET', '/keys', 'keys', async ({ env }) => json({ providers: await keyStatus(env) }));
route('PUT', '/keys/:provider', 'keys', async ({ env, req, params, staff }) => {
  requireRecentSignIn(staff);
  if (!PROVIDERS[params.provider]) throw notFound();
  const b = await readJson(req, 16 * 1024);
  const changed = await saveKeys(env, params.provider, b, staff);
  if (changed.length) await audit(env, staff, 'keys.update', `vault/${params.provider}`, { note: `Changed: ${changed.map((c) => PROVIDERS[params.provider].fields[c].label).join(', ')}` });
  clearSiteCache();
  return json({ ok: true, changed, status: (await keyStatus(env))[params.provider] });
});
route('POST', '/keys/:provider/test', 'keys', async ({ env, params, staff }) => {
  clearKeyCache();
  let r;
  if (params.provider === 'paystack') r = await paystack.testConnection(env);
  else if (params.provider === 'aws') r = await media.testAws(env);
  else if (params.provider === 'cloudfront') r = await media.testCloudFront(env);
  else throw notFound();
  await recordTest(env, params.provider, r);
  await audit(env, staff, 'keys.test', `vault/${params.provider}`, { note: `${r.ok ? 'OK' : 'Failed'}: ${r.message}` });
  return json(r);
});
route('GET', '/health', 'health', async ({ env, url, db }) => {
  const [h, usage] = await db.getAll(['settings/health', `usage/${dayKey()}`]);
  const errors = await db.query(q('errors', { order: [['at', 'desc']], limit: 30 }));
  const providers = await keyStatus(env);
  const pending = await db.count(q('payments', { filters: [where('status', '==', 'pending'), where('createdAt', '<', Date.now() - 15 * 60e3), where('createdAt', '>', Date.now() - 2 * 864e5)] }));
  return json({
    payments: { configured: providers.paystack.complete, mode: providers.paystack.mode, lastTest: providers.paystack.lastTest, stuckPending: pending },
    webhook: { url: `${url.origin}/api/paystack/webhook`, lastAt: h?.lastWebhookAt || null, lastEvent: h?.lastWebhookEvent || null, rejected: h?.webhookRejected || 0, lastRejectedAt: h?.lastWebhookRejectedAt || null },
    storage: { configured: providers.aws.complete && providers.cloudfront.complete, aws: providers.aws.lastTest, cloudfront: providers.cloudfront.lastTest },
    database: { ok: true },
    reconcile: h?.reconcile || null,
    usage: usage ? { requests: usage.requests || 0, beats: usage.beats || 0, plays: usage.plays || 0 } : null,
    errors: errors.map((e) => ({ at: e.at, route: e.route, message: e.message, count: e.count || 1 })),
  });
});

// ---------------- audit log ----------------
route('GET', '/audit', 'audit', async ({ url, db }) => {
  const cursor = url.searchParams.get('cursor');
  const s = q('auditLog', { limit: 50 });
  s.orderBy = [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }];
  if (cursor && /^[0-9A-Za-z]{10,40}$/.test(cursor)) s.startAt = { values: [{ referenceValue: `${db.name('auditLog')}/${cursor}` }], before: false };
  const docs = await db.query(s);
  return json({ entries: docs.map((d) => ({ id: d.id, at: d.at, action: d.action, target: d.target, actor: d.actorName, role: d.actorRole, before: d.before, after: d.after, note: d.note })), next: docs.length === 50 ? docs[49].id : null });
});
