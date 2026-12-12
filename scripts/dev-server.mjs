// Local preview server for design work and screenshots. NOT deployed.
// Renders pages with the real renderer and serves clearly labelled SAMPLE data for the
// public pages and the admin (open /admin/?mock). No Firebase, Paystack or AWS involved.
//
//   node scripts/dev-server.mjs   →  http://localhost:8788
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as render from '../worker/src/render.js';
import { validateSite, COPY, copyText } from '../public/js/site-schema.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 8788);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const SAMPLE = 'Sample data: local preview only';

let cfg = validateSite({ announcement: { text: SAMPLE } }).value;
const copy = () => Object.fromEntries(Object.keys(COPY).map((k) => [k, copyText(cfg, k)]));
const poster = (k) => ({ 480: `/sample-media/${k}-480.webp`, 960: `/sample-media/${k}-960.webp`, 1600: `/sample-media/${k}-1600.webp` });
const empty = process.env.EMPTY === '1';
const SEC = { setupDisabled: process.env.SETUP_OPEN === '1' ? false : true, ownerExists: process.env.SETUP_OPEN !== '1' };
const FILMS = empty ? [] : [
  { id: 'warroom0000000000001', slug: 'war-room', title: 'War Room', tagline: 'A marriage in crisis. A house of prayer. A battle worth fighting.', year: 2015, runtimeMinutes: 120, genre: 'Drama', synopsis: 'Tony and Elizabeth Jordan have it all: good jobs, a beautiful daughter and their dream house. But their marriage is quietly falling apart.\n\nWhen Elizabeth meets Miss Clara, an older woman with a prayer closet and a fierce faith, she learns to fight for her family on her knees instead of with her words.', cast: ['Priscilla Shirer', 'T. C. Stallings', 'Karen Abercrombie'], theme: 'Prayer, forgiveness and the strength of a family', priceCents: 1000, featured: true, poster: poster('war-room'), trailerUrl: null },
  { id: 'heaven00000000000002', slug: 'heaven-is-for-real', title: 'Heaven Is for Real', tagline: 'A small-town father must find the courage to share his son’s story.', year: 2014, runtimeMinutes: 100, genre: 'Drama', synopsis: 'A pastor’s young son says he visited heaven during an emergency operation.', cast: ['Greg Kinnear', 'Kelly Reilly'], theme: 'Faith and doubt', priceCents: 1000, poster: poster('heaven') },
  { id: 'vatican0000000000003', slug: 'the-vatican', title: 'Inside the Vatican', tagline: '', year: 2019, runtimeMinutes: 88, genre: 'Documentary', synopsis: 'A year inside the walls of the Vatican.', cast: [], theme: 'The Church', priceCents: 1000, poster: poster('vatican') },
  { id: 'saints00000000000004', slug: 'saints', title: 'Saints of Africa', tagline: '', year: 2021, runtimeMinutes: 95, genre: 'Documentary', synopsis: 'The lives of African saints.', cast: [], theme: 'The saints', priceCents: 1000, poster: poster('magical') },
];

const counties = ['KE-30', 'KE-13', 'KE-31', 'KE-17', 'KE-28', 'KE-22', 'KE-44', 'KE-11', 'KE-36', 'KE-14', 'KE-03', 'KE-26'];
const rnd = (seed) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
const r = rnd(42);
const byCounty = Object.fromEntries(counties.map((c, i) => [c, { viewers: Math.round(400 / (i + 1) + r() * 20), plays: Math.round(500 / (i + 1)), seconds: Math.round(360000 / (i + 1)), sessions: Math.round(520 / (i + 1)) }]));

async function json(res, data, status = 200) { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); }
async function tpl(name) { return readFile(join(root, 'public', name), 'utf8'); }
const days = (n) => Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 864e5).toISOString().slice(0, 10));

async function admin(path, req, res, url) {
  const p = path.replace('/api/admin', '');
  const body = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' ? await new Promise((ok) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => ok(b ? JSON.parse(b) : {})); }) : {};
  if (p === '/me') return json(res, { uid: 'sample-owner', name: 'Sample Owner', email: 'owner@example.com', role: 'owner', roleLabel: 'Owner', perms: ['overview', 'live', 'live.names', 'reports', 'films', 'films.delete', 'people', 'people.delete', 'payments', 'payments.refund', 'recheck', 'credits', 'credits.unlimited', 'promos', 'referrals', 'suggestions', 'site', 'team', 'keys', 'audit', 'health'] });
  if (p === '/overview') return json(res, {
    alerts: [{ id: 'sample', kind: 'payments', message: `${SAMPLE}. Real alerts (failed webhooks, payment failures, expiring films) appear here.`, at: Date.now() }],
    watchingNow: 37, plays: { today: 214, lastWeek: 180 }, visits: { today: 1290, lastWeek: 1102 }, revenue: { today: 214000, lastWeek: 180000, paidToday: 214, failedToday: 9 },
    map: { estimated: { ...Object.fromEntries(counties.map((c, i) => [c, Math.round(90 / (i + 1))])), unknown: 14 } }, pulses: { 'KE-30': 12, 'KE-13': 5, 'KE-31': 3, 'KE-17': 2, 'KE-28': 2 },
    latestSales: Array.from({ length: 6 }, (_, i) => ({ ref: `LDSAMPLE${i}`, name: ['Wanjiku M.', 'Otieno K.', 'Amina H.', 'Kiprop J.', 'Grace N.', 'Mutua P.'][i], film: 'War Room', amountCents: 1000, method: i === 2 ? 'card' : 'mpesa', at: Date.now() - i * 410000, county: counties[i] })),
    films: { published: 4, drafts: 1 }, newSuggestions: 6, setup: { missing: [], paystackMode: 'test' },
  });
  if (p === '/live') return json(res, { now: Date.now(), watching: Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, film: i % 3 ? 'War Room' : 'Heaven Is for Real', viewer: i % 4 ? 'Private viewer' : ['Wanjiku M.', 'Amina H.', 'Grace N.'][i / 4], place: counties[i % 6], placeSource: i % 3 ? 'estimated' : 'told', country: i === 8 ? 'GB' : 'KE', device: i === 5 ? 'computer' : 'phone', os: i === 5 ? 'Windows' : 'Android', model: ['Tecno Spark 10', 'Samsung Galaxy A14', 'iPhone', 'Infinix Hot 30', 'Redmi Note 12', ''][i % 6], network: ['Safaricom', 'Airtel', 'Safaricom', 'Zuku', 'Safaricom', 'Telkom'][i % 6], position: 600 + i * 431, duration: 7200, minutes: 10 + i * 7, lastSeenAt: Date.now() })), pulses: { 'KE-30': 4, 'KE-13': 2, 'KE-31': 1, 'KE-17': 1, GB: 1 }, revenueToday: 214000, paidToday: 214, sales: [] });
  if (p.startsWith('/reports/')) {
    const kind = p.split('/')[2];
    const range = { from: days(7)[0], to: days(7)[6], prevFrom: days(14)[0], prevTo: days(14)[6] };
    const D = days(7);
    if (kind === 'map') return json(res, { kind, range, estimated: { ...byCounty, unknown: { viewers: 41, plays: 50, seconds: 30000, sessions: 52 } }, told: Object.fromEntries(Object.entries(byCounty).slice(0, 8).map(([k, o]) => [k, { ...o, viewers: Math.round(o.viewers / 3), sessions: Math.round(o.sessions / 3) }])), countries: { KE: { viewers: 1600, plays: 1900, seconds: 999999, sessions: 2000 }, GB: { viewers: 41, plays: 50, seconds: 70000, sessions: 52 }, US: { viewers: 33, plays: 40, seconds: 60000, sessions: 40 }, AE: { viewers: 18, plays: 22, seconds: 30000, sessions: 22 }, UG: { viewers: 12, plays: 14, seconds: 12000, sessions: 14 } }, revenueByCounty: Object.fromEntries(counties.map((c, i) => [c, Math.round(300000 / (i + 1))])), revenueByCountry: { KE: 1900000, GB: 50000, US: 40000 }, coverage: { kenyaSessions: 2000, toldPct: 31.4, estimatedPct: 92.1 }, notes: { estimated: 'Estimated from the network (sample).', told: 'Told us (sample).' } });
    if (kind === 'audience') return json(res, { kind, range, viewers: { now: 1680, prev: 1490, pct: 12.8 }, sessions: { now: 2100, prev: 1850 }, visits: { now: 8200, prev: 7600 }, newVsReturning: { new: 5100, returning: 3100 }, perDay: D.map((d, i) => ({ date: d, value: 180 + Math.round(Math.sin(i) * 40 + i * 12) })), hoursNairobi: Array.from({ length: 24 }, (_, h) => Math.round(20 + 180 * Math.exp(-((h - 20.5) ** 2) / 6) + (h > 6 && h < 9 ? 30 : 0))), weekdays: [420, 210, 230, 240, 260, 380, 460], devices: { phone: { viewers: 1490, sessions: 1800 }, computer: { viewers: 120, sessions: 200 }, tablet: { viewers: 40, sessions: 60 }, tv: { viewers: 30, sessions: 40 } }, os: { Android: { viewers: 1300 }, iOS: { viewers: 190 }, Windows: { viewers: 110 } }, browsers: { Chrome: { viewers: 1100 }, 'Opera': { viewers: 210 }, Safari: { viewers: 190 }, 'Facebook app': { viewers: 120 } }, networks: { Safaricom: { viewers: 1210 }, Airtel: { viewers: 260 }, Zuku: { viewers: 90 }, Telkom: { viewers: 50 } }, sources: { whatsapp: { viewers: 820 }, direct: { viewers: 420 }, facebook: { viewers: 260 }, referral: { viewers: 120 }, search: { viewers: 60 } }, installed: { yes: 210, no: 7990 }, notes: { viewers: 'A viewer is one person on one day (sample data).', visits: '' } });
    if (kind === 'films') return json(res, { kind, range, films: FILMS.map((f, i) => ({ id: f.id, title: f.title, viewers: 1200 / (i + 1) | 0, sessions: 1400 / (i + 1) | 0, plays: 1300 / (i + 1) | 0, finishes: 700 / (i + 1) | 0, seconds: 3000000 / (i + 1) | 0, prevPlays: 1100 / (i + 1) | 0, finishRate: 53.8, avgMinutes: 74.2, runtimeMinutes: f.runtimeMinutes })), retention: { [FILMS[0]?.id]: { plays: 1300, ret: Array.from({ length: 20 }, (_, i) => Math.round(1300 * (i < 2 ? 1 - i * 0.12 : 0.76 - i * 0.012 - (i > 12 ? 0.08 : 0)))) } }, notes: { play: 'A play counts after 30 seconds.', finish: 'A finish at 90%.', retention: 'Sample data.' } });
    if (kind === 'money') return json(res, { kind, range, revenue: { now: 1480000, prev: 1290000 }, payments: { now: 1480, prev: 1290 }, fees: 22200, refunds: 1000, avgPerViewer: 1060, byMethod: { mpesa: { n: 1390, cents: 1390000 }, card: { n: 90, cents: 90000 } }, byDay: D.map((d, i) => ({ date: d, value: 160000 + i * 9000 })), failures: { cancelled: 41, insufficient_funds: 23, unreachable: 12, wrong_pin: 6 }, attempts: 1562, byFilm: FILMS.map((f, i) => ({ id: f.id, title: f.title, n: 900 / (i + 1) | 0, cents: 900000 / (i + 1) | 0, fees: 13500 / (i + 1) | 0, gb: 840 / (i + 1) | 0, bandwidthCents: 1190000 / (i + 1) | 0, profitCents: (900000 - 13500 - 1190000) / (i + 1) | 0 })), notes: { source: 'Sample data.', bandwidth: 'Bandwidth is estimated (sample).' } });
    if (kind === 'funnel') return json(res, { kind, range, steps: [['visit', 'Visited', 8200], ['trailer', 'Watched trailer', 2100], ['checkout_open', 'Opened checkout', 1900], ['prompt_sent', 'Payment started', 1600], ['paid', 'Paid', 1480], ['played', 'Played 30 s', 1420], ['finished', 'Finished', 760]].map(([key, label, now]) => ({ key, label, now, prev: Math.round(now * 0.9) })), notes: { filter: 'Sample data.' } });
    if (kind === 'referrals') return json(res, { kind, range, clicks: 640, conversions: 120, creditsGiven: 360, creditsUsed: 210, valueGivenCents: 360000, valueUsedCents: 210000, top: [{ code: 'aB3xY9k', name: 'Wanjiku M.', clicks: 80, conversions: 19, credits: 57 }, { code: 'Kp2mQ7r', name: 'Otieno K.', clicks: 52, conversions: 11, credits: 33 }], notes: { value: 'Sample data.' } });
    if (kind === 'health') return json(res, { kind, range, totals: { sessions: 2100, slowStarts: 140, stalls: 610, errors: 12, avgStartMs: 2300 }, byNetwork: { Safaricom: { sessions: 1500, slowPct: 5.1, stallsPerSession: 0.2, errors: 6, avgStartMs: 2100 }, Airtel: { sessions: 330, slowPct: 11.4, stallsPerSession: 0.6, errors: 4, avgStartMs: 3400 } }, byCounty: { 'KE-30': { sessions: 800, slowPct: 4.2, stallsPerSession: 0.2, errors: 2 }, 'KE-43': { sessions: 20, slowPct: 21, stallsPerSession: 1.4, errors: 1 } }, byDevice: { phone: { sessions: 1800, slowPct: 7.2, stallsPerSession: 0.3, errors: 9 } }, byOs: {}, notes: { slow: 'Sample data.' } });
  }
  if (p.startsWith('/films') && req.method === 'GET') {
    if (p === '/films' || p.startsWith('/films?')) return json(res, { films: FILMS.map((f, i) => ({ ...f, status: i === 3 ? 'draft' : 'published', order: i, video: i === 3 ? null : { size: 1.05e9, type: 'video/mp4', uploadedAt: Date.now() - 864e5 * 3 } })), defaultPriceCents: 1000, mediaReady: true });
    const f = FILMS.find((x) => p.endsWith(x.id)) || FILMS[0];
    return json(res, { film: { ...f, status: 'published', publishedAt: Date.now() - 864e5 * 5, expiresAt: Date.now() + 864e5 * 25 }, video: { size: 1.05e9, uploadedAt: Date.now() - 864e5 * 3 }, defaultPriceCents: 1000 });
  }
  if (p.startsWith('/people')) {
    if (p === '/people' || p.startsWith('/people?')) return json(res, { people: ['Wanjiku M.', 'Otieno K.', 'Amina H.', 'Kiprop J.', 'Grace N.', 'Mutua P.'].map((n, i) => ({ uid: `u${i}`, name: n, email: i % 2 ? '' : `${n.split(' ')[0].toLowerCase()}@example.com`, phone: `25471200000${i}`, paidCount: 3 - (i % 3), paidCents: (3 - (i % 3)) * 1000, credits: i % 2, blocked: i === 5, createdAt: Date.now() - i * 864e5 * 4, linked: true })), next: null });
    return json(res, { person: { uid: 'u0', name: 'Wanjiku M.', email: 'wanjiku@example.com', phone: '254712000000', county: 'KE-13', blocked: false, credits: 2, paidCount: 3, paidCents: 3000, createdAt: Date.now() - 864e5 * 60, consent: true, linked: true, providers: ['google.com'], lastSignIn: Date.now() - 3600e3 }, payments: [{ ref: 'LDSAMPLE1', film: 'War Room', amountCents: 1000, method: 'mpesa', status: 'paid', at: Date.now() - 864e5 }], access: [{ filmId: FILMS[0]?.id, film: 'War Room', source: 'payment', grantedAt: Date.now() - 864e5, untilFilm: true }], credits: [{ id: 'c1', source: 'referral', status: 'available', expiresAt: Date.now() + 20 * 864e5, createdAt: Date.now() - 864e5 }], devices: [{ label: 'Tecno Spark 10 · Chrome', lastSeen: Date.now() - 3600e3 }], viewing: [{ film: 'War Room', at: Date.now() - 864e5, minutes: 118, finished: true, device: 'phone', place: 'KE-13' }], notes: [] });
  }
  if (p.startsWith('/payments')) {
    if (p === '/payments' || p.startsWith('/payments?')) return json(res, { payments: Array.from({ length: 12 }, (_, i) => ({ ref: `LDSAMPLE${i}`, name: ['Wanjiku M.', 'Otieno K.', 'Amina H.', 'Kiprop J.'][i % 4], phone: `25471200000${i % 10}`, film: 'War Room', amountCents: 1000, method: i % 5 ? 'mpesa' : 'card', status: ['paid', 'paid', 'failed', 'paid', 'pending', 'paid'][i % 6], failureReason: i % 6 === 2 ? 'cancelled' : null, createdAt: Date.now() - i * 1800e3 })), next: null });
    return json(res, { payment: { ref: 'LDSAMPLE0', filmTitle: 'War Room', amountCents: 1000, status: 'paid', method: 'mpesa', name: 'Wanjiku M.', phone: '254712000000', feesCents: 15, loc: { county: 'KE-13', country: 'KE', network: 'Safaricom' }, uid: 'u0' }, timeline: [{ at: Date.now() - 7200e3, label: 'M-PESA prompt sent' }, { at: Date.now() - 7150e3, label: 'Paid and access granted' }], canRefund: true });
  }
  if (p === '/promos') return json(res, { promos: [{ code: 'EASTER', kind: 'percent', value: 100, filmId: null, uses: 41, maxUses: 100, active: true, expiresAt: Date.now() + 5 * 864e5 }, { code: 'FAMILY', kind: 'fixed', value: 500, filmId: null, uses: 12, maxUses: null, active: false }] });
  if (p === '/referrals') return json(res, { leaderboard: [{ code: 'aB3xY9k', name: 'Wanjiku M.', uid: 'u0', clicks: 80, conversions: 19, creditsEarned: 57 }], flags: [{ code: 'Zq8wE2t', message: '6 referred payments came from only 1 phone number. (sample)' }], creditValueCents: 1000 });
  if (p.startsWith('/suggestions')) return json(res, { suggestions: [{ id: 'a', type: 'request', filmTitle: 'The Chosen', message: 'Please bring The Chosen season 1!', name: 'Grace', email: '', status: 'new', createdAt: Date.now() - 3600e3 }, { id: 'b', type: 'review', filmTitle: 'War Room', rating: 5, message: 'We watched as a family. Beautiful.', name: 'Otieno', status: 'reading', createdAt: Date.now() - 864e5 }], demand: [{ title: 'The Chosen', count: 14 }, { title: 'Jesus Revolution', count: 9 }, { title: 'Fireproof', count: 6 }] });
  if (p === '/site' && req.method === 'GET') return json(res, { draft: cfg, published: cfg, publishedAt: Date.now() - 864e5, draftSavedAt: null, versions: [{ id: 'v1', at: Date.now() - 864e5, by: 'Sample Owner', note: 'Launch' }], defaults: validateSite({}).value });
  if (p === '/site/draft') { const v = validateSite(body.config); return json(res, { ok: true, errors: v.errors, blockers: [], config: v.value }); }
  if (p === '/site/preview') {
    const v = validateSite(body.config).value;
    v.__preview = body.theme;
    const common = { cfg: v, url: new URL(`http://localhost:${PORT}/`), copy: copy(), payments: { mpesa: true, card: true } };
    const html = body.page === 'film' ? render.renderFilm(await tpl('film.html'), { ...common, films: FILMS, film: FILMS[0] }) : ['privacy', 'about', 'help', 'terms'].includes(body.page) ? render.renderPage(await tpl('page.html'), { ...common, key: body.page }) : render.renderHome(await tpl('index.html'), { ...common, films: FILMS });
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(html.replace(/<script\b(?![^>]*application\/json)[^>]*>[\s\S]*?<\/script>/g, ''));
  }
  if (p === '/security' && req.method === 'GET') return json(res, { setupDisabled: SEC.setupDisabled, secretSet: true, ownerExists: SEC.ownerExists, setupRunAt: Date.now() - 864e5 * 3, updatedAt: Date.now() - 3600e3, updatedBy: 'Sample Owner' });
  if (p === '/security' && req.method === 'PATCH') { SEC.setupDisabled = !!body.setupDisabled; return json(res, { ok: true, setupDisabled: SEC.setupDisabled }); }
  if (p === '/team') return json(res, { staff: [{ uid: 'sample-owner', name: 'Sample Owner', email: 'owner@example.com', role: 'owner', active: true, lastSeenAt: Date.now() }, { uid: 'e1', name: 'Editor Example', email: 'editor@example.com', role: 'editor', active: true, lastSeenAt: Date.now() - 864e5 }], invites: [], roles: { owner: 'Owner', manager: 'Manager', editor: 'Editor', support: 'Support', analyst: 'Analyst' } });
  if (p === '/keys') {
    const f = (label, secret, placeholder) => ({ set: false, last4: '', label, secret, placeholder, multiline: label.includes('PEM') });
    return json(res, { providers: {
      paystack: { label: 'Paystack', complete: false, mode: null, fields: { publicKey: f('Public key', false, 'pk_test_xxxxxxxxxxxxxxxx'), secretKey: f('Secret key', true, 'sk_test_xxxxxxxxxxxxxxxx') } },
      aws: { label: 'AWS storage', complete: false, fields: { accessKeyId: f('Access key ID', true, 'AKIAXXXXXXXXXXXXXXXX'), secretAccessKey: f('Secret access key', true, 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY'), bucket: f('Bucket name', false, 'lumendeo-media'), region: { ...f('Region', false, 'eu-north-1'), set: true, plain: 'eu-north-1' } } },
      cloudfront: { label: 'CloudFront', complete: false, fields: { domain: f('Domain', false, 'd1234abcd.cloudfront.net'), keyPairId: f('Key pair ID', false, 'K2JCJMDEHXQW5F'), privateKey: f('Private key (PEM)', true, '-----BEGIN PRIVATE KEY-----\n…\n-----END PRIVATE KEY-----') } },
    } });
  }
  if (p === '/health') return json(res, { payments: { configured: false, stuckPending: 0 }, webhook: { url: `http://localhost:${PORT}/api/paystack/webhook`, lastAt: null, rejected: 0 }, storage: { configured: false }, database: { ok: true }, reconcile: null, usage: null, errors: [] });
  if (p.startsWith('/audit')) return json(res, { entries: [{ id: '1', at: Date.now() - 3600e3, action: 'site.publish', target: 'site/published', actor: 'Sample Owner', role: 'owner', before: { theme: 'changed' }, after: null, note: 'Sample entry' }], next: null });
  if (p.startsWith('/search')) return json(res, { results: [{ type: 'film', id: 'x', label: 'War Room', sub: 'published', href: '#/films/warroom0000000000001' }] });
  return json(res, { ok: true, sample: true });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const path = url.pathname;
  try {
    if (path.startsWith('/api/admin')) return await admin(path, req, res, url);
    if (path === '/api/catalog') return json(res, { films: FILMS });
    if (path === '/api/track' || path.startsWith('/api/referrals/click')) { res.writeHead(204); return res.end(); }
    if (path === '/api/setup/status') return json(res, { open: !SEC.setupDisabled && !SEC.ownerExists, disabled: SEC.setupDisabled, ownerExists: SEC.ownerExists, configured: true });
    if (path === '/api/setup' && req.method === 'POST') {
      // Sample only: the secret is "sample-secret". Nothing is created.
      let b = ''; for await (const c of req) b += c; b = JSON.parse(b || '{}');
      await new Promise((r) => setTimeout(r, 900));
      if (b.secret !== 'sample-secret') return json(res, { error: 'bad-secret', message: 'The setup secret is incorrect. (Sample: use sample-secret)' }, 403);
      SEC.ownerExists = true; SEC.setupDisabled = true;
      return json(res, { ok: true, email: b.email });
    }
    if (path.startsWith('/api/')) return json(res, { error: 'sample', message: 'This needs the real Worker (sample preview).' }, 503);
    const common = { cfg, url, copy: copy(), payments: { mpesa: true, card: true } };
    let html;
    if (path === '/') html = render.renderHome(await tpl('index.html'), { ...common, films: FILMS });
    else if (path === '/setup') { res.writeHead(301, { location: '/setup/' }); return res.end(); }
    else if (path.startsWith('/setup/') && SEC.setupDisabled) { res.writeHead(302, { location: '/admin/' }); return res.end(); }
    else if (/^\/(film|watch)\//.test(path)) { res.writeHead(301, { location: path.startsWith('/watch/') ? '/#play' : '/' }); return res.end(); }
    else if (path === '/account') html = render.renderAccount(await tpl('account.html'), { ...common, films: FILMS });
    else if (/^\/p\/(terms|privacy|about|help)$/.test(path)) html = render.renderPage(await tpl('page.html'), { ...common, key: path.split('/')[2] });
    if (html) { res.writeHead(200, { 'content-type': TYPES['.html'] }); return res.end(html); }
    let file = path.startsWith('/sample-media/') ? join(root, 'scripts', '.work', path) : join(root, 'public', path.endsWith('/') ? `${path}index.html` : path);
    if (!file.startsWith(root) || !existsSync(file)) {
      const h = render.renderMessage(await tpl('404.html'), { ...common, title: copy()['notfound.title'], body: copy()['notfound.body'], action: { href: '/', label: copy()['notfound.home'] }, status: 404 });
      res.writeHead(404, { 'content-type': TYPES['.html'] });
      return res.end(h);
    }
    const body = await readFile(file); // read before sending headers, so a failed read can still answer 500
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch (e) {
    if (res.headersSent) return res.destroy(); // never crash the preview over one bad request
    res.writeHead(500, { 'content-type': 'text/plain' });
    res.end(String(e.stack || e));
  }
});
server.listen(PORT, () => console.log(`LumenDeo.TV local preview (sample data) on http://localhost:${PORT}  ·  admin: http://localhost:${PORT}/admin/?mock`));
