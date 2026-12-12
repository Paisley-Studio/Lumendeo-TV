// Analytics without third parties.
//  - Location comes from Cloudflare's request.cf (country, region, city, network). No GPS, no IP stored.
//  - Daily counters use atomic increments spread over 10 shards: stats/{date}/shards/{0-9}.
//  - Daily "cubes" (cubes/{date}) summarise sessions by film, place, device, network and source,
//    so reports read small summary documents and never scan raw sessions.
import { Firestore, q, where, key } from './firestore.js';
import { dayKey, eatHour, str, device, ID, EAT } from './util.js';

const SHARDS = 10;
export const shard = (date = dayKey()) => `stats/${date}/shards/${Math.floor(Math.random() * SHARDS)}`;
export const filmShard = (filmId) => `filmStats/${filmId}/shards/${Math.floor(Math.random() * SHARDS)}`;

// ---------- location ----------
const COUNTY_NAMES = {
  baringo: 'KE-01', bomet: 'KE-02', bungoma: 'KE-03', busia: 'KE-04', elgeyomarakwet: 'KE-05', elgeyo: 'KE-05', embu: 'KE-06', garissa: 'KE-07',
  homabay: 'KE-08', isiolo: 'KE-09', kajiado: 'KE-10', kakamega: 'KE-11', kericho: 'KE-12', kiambu: 'KE-13', kilifi: 'KE-14', kirinyaga: 'KE-15',
  kisii: 'KE-16', kisumu: 'KE-17', kitui: 'KE-18', kwale: 'KE-19', laikipia: 'KE-20', lamu: 'KE-21', machakos: 'KE-22', makueni: 'KE-23',
  mandera: 'KE-24', marsabit: 'KE-25', meru: 'KE-26', migori: 'KE-27', mombasa: 'KE-28', muranga: 'KE-29', nairobi: 'KE-30', nairobicity: 'KE-30',
  nakuru: 'KE-31', nandi: 'KE-32', narok: 'KE-33', nyamira: 'KE-34', nyandarua: 'KE-35', nyeri: 'KE-36', samburu: 'KE-37', siaya: 'KE-38',
  taitataveta: 'KE-39', tanariver: 'KE-40', tharakanithi: 'KE-41', tharaka: 'KE-41', transnzoia: 'KE-42', turkana: 'KE-43', uasingishu: 'KE-44',
  vihiga: 'KE-45', wajir: 'KE-46', westpokot: 'KE-47',
};
export function countyFromCf(cf) {
  if (!cf || cf.country !== 'KE') return null;
  const code = String(cf.regionCode || '');
  if (/^\d{2}$/.test(code) && Number(code) >= 1 && Number(code) <= 47) return `KE-${code}`;
  const n = String(cf.region || '').toLowerCase().replace(/county|city/g, '').replace(/[^a-z]/g, '');
  return COUNTY_NAMES[n] || 'unknown';
}
const NETWORKS = [
  [/safaricom/i, 'Safaricom'], [/airtel/i, 'Airtel'], [/telkom/i, 'Telkom'], [/zuku|wananchi/i, 'Zuku'],
  [/jamii|faiba|jtl/i, 'Faiba'], [/liquid/i, 'Liquid'], [/poa/i, 'Poa'], [/mawingu/i, 'Mawingu'], [/starlink|spacex/i, 'Starlink'],
  [/mtn/i, 'MTN'], [/vodafone/i, 'Vodafone'], [/google|amazon|microsoft|digitalocean|ovh|hetzner|cloudflare/i, 'Data centre'],
];
export function network(cf) {
  const org = String(cf?.asOrganization || '');
  for (const [re, name] of NETWORKS) if (re.test(org)) return name;
  return org ? org.slice(0, 40) : 'Unknown';
}
export function geo(req) {
  const cf = req.cf || {};
  return {
    country: /^[A-Z]{2}$/.test(cf.country || '') ? cf.country : 'XX',
    region: String(cf.region || '').slice(0, 60),
    city: String(cf.city || '').slice(0, 60),
    county: countyFromCf(cf),
    network: network(cf),
  };
}

// ---------- page beacons ----------
const STEPS = new Set(['visit', 'trailer', 'checkout_open', 'prompt_sent']);
const SOURCES = new Set(['direct', 'whatsapp', 'facebook', 'instagram', 'search', 'referral', 'x', 'tiktok', 'email', 'sms', 'other', 'app']);

export async function track(env, req, body) {
  const step = String(body.step || '');
  if (!STEPS.has(step)) return;
  const film = typeof body.film === 'string' && ID.test(body.film) ? body.film : '';
  const src = SOURCES.has(body.src) ? body.src : 'other';
  const dev = device(req, body);
  if (dev.bot) return;
  const g = geo(req);
  const f = `f.${step}`;
  const inc = { [`${f}.n`]: 1, [`${f}.src.${src}`]: 1, [`${f}.cty.${g.country}`]: 1, [`${f}.dev.${dev.type}`]: 1 };
  if (film) inc[`${f}.film.${film}`] = 1;
  if (g.county) inc[`${f}.cnt.${g.county}`] = 1;
  if (step === 'visit') {
    inc[`v.hour.h${eatHour()}`] = 1;
    inc[`v.br.${key(dev.browser)}`] = 1;
    inc[`v.os.${key(dev.os)}`] = 1;
    inc[`v.net.${key(g.network)}`] = 1;
    inc[`v.app.${dev.app ? 'yes' : 'no'}`] = 1;
    if (body.first === true) {
      inc['v.uniq'] = 1;
      inc[`v.ret.${body.ret ? 'returning' : 'new'}`] = 1;
      inc[`v.uniqcty.${g.country}`] = 1;
      if (g.county) inc[`v.uniqcnt.${g.county}`] = 1;
    }
  }
  const db = new Firestore(env);
  await db.commit([db.inc(shard(), inc)]);
}

// Sum the shards of one day into a single object.
export async function dayTotals(db, date) {
  const docs = await db.getAll(Array.from({ length: SHARDS }, (_, i) => `stats/${date}/shards/${i}`));
  const out = {};
  const add = (target, src) => {
    for (const [k, v] of Object.entries(src)) {
      if (k.startsWith('__') || k === 'id') continue;
      if (typeof v === 'number') target[k] = (target[k] || 0) + v;
      else if (v && typeof v === 'object') add((target[k] ||= {}), v);
    }
  };
  for (const d of docs) if (d) add(out, d);
  return out;
}

export async function filmTotals(db, filmId) {
  const docs = await db.getAll(Array.from({ length: SHARDS }, (_, i) => `filmStats/${filmId}/shards/${i}`));
  const out = { plays: 0, finishes: 0, seconds: 0, ret: Array(20).fill(0) };
  for (const d of docs) {
    if (!d) continue;
    out.plays += d.plays || 0;
    out.finishes += d.finishes || 0;
    out.seconds += d.seconds || 0;
    for (let i = 0; i < 20; i++) out.ret[i] += d.ret?.[`b${i}`] || 0;
  }
  return out;
}

// ---------- daily cubes ----------
// One row per combination of film × country × estimated county × told county × device × browser × network × source.
// Measures: sessions, viewers (distinct viewer-days), plays (30 s+), finishes (90%), seconds, stalls, errors, slow starts.
export const CUBE_DIMS = ['film', 'country', 'county', 'told', 'device', 'os', 'browser', 'network', 'src'];
export const CUBE_MEASURES = ['sessions', 'viewers', 'plays', 'finishes', 'seconds', 'stalls', 'errors', 'slow', 'ttffSum', 'ttffN'];

export async function buildCube(env, date) {
  const db = new Firestore(env);
  const start = Date.parse(`${date}T00:00:00Z`) - EAT;
  const end = start + 864e5;
  const rows = new Map();
  const viewers = new Map();
  const hours = Array(24).fill(0);
  let cursor = null;
  for (let page = 0; page < 40; page++) {
    const docs = await db.query(q('sessions', {
      filters: [where('startedAt', '>=', start), where('startedAt', '<', end)],
      order: [['startedAt']],
      limit: 300,
      startAfter: cursor ? [cursor] : undefined,
      select: ['filmId', 'loc', 'dev', 'src', 'watchedSeconds', 'counted', 'finished', 'stalls', 'errors', 'ttffMs', 'visitorId', 'uid', 'staff', 'startedAt'],
    }));
    for (const s of docs) {
      if (s.staff) continue;
      const dims = [s.filmId, s.loc?.country || 'XX', s.loc?.county || (s.loc?.country === 'KE' ? 'unknown' : ''), s.loc?.told || '', s.dev?.type || 'other', s.dev?.os || 'Other', s.dev?.browser || 'Other', s.loc?.network || 'Unknown', s.src || 'direct'];
      const k = dims.join('|');
      let r = rows.get(k);
      if (!r) { r = [...dims, ...CUBE_MEASURES.map(() => 0)]; rows.set(k, r); }
      const o = CUBE_DIMS.length;
      const vid = s.uid || s.visitorId || s.id;
      const vk = `${k}#${vid}`;
      if (!viewers.has(vk)) { viewers.set(vk, 1); r[o + 1]++; }
      r[o]++;
      if (s.counted) r[o + 2]++;
      if (s.finished) r[o + 3]++;
      r[o + 4] += Math.round(s.watchedSeconds || 0);
      r[o + 5] += s.stalls || 0;
      r[o + 6] += s.errors || 0;
      if (s.ttffMs > 4000) r[o + 7]++;
      if (s.ttffMs) { r[o + 8] += s.ttffMs; r[o + 9]++; }
      hours[Math.floor(((s.startedAt + EAT) % 864e5) / 3600e3)]++;
    }
    if (docs.length < 300) break;
    cursor = docs[docs.length - 1].startedAt;
  }
  const cube = { date, dims: CUBE_DIMS, measures: CUBE_MEASURES, rows: [...rows.values()], hours, builtAt: Date.now() };
  await db.commit([db.set(`cubes/${date}`, cube)]);
  return cube;
}

// Today's cube is rebuilt at most every 10 minutes; older days are built nightly.
export async function getCube(env, date) {
  const db = new Firestore(env);
  const doc = await db.get(`cubes/${date}`);
  const today = dayKey();
  if (doc && (date !== today || Date.now() - doc.builtAt < 10 * 60e3)) return doc;
  if (date > today) return null;
  if (!doc || date === today || Date.now() - (doc.builtAt || 0) > 864e5) return buildCube(env, date);
  return doc;
}

export const dateRange = (from, to) => {
  const out = [];
  let d = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  while (d <= end && out.length < 400) { out.push(new Date(d).toISOString().slice(0, 10)); d += 864e5; }
  return out;
};

export function parseRange(url) {
  const today = dayKey();
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  let to = url.searchParams.get('to');
  let from = url.searchParams.get('from');
  if (!iso.test(to || '')) to = today;
  if (!iso.test(from || '')) from = dayKey(Date.parse(`${to}T12:00:00Z`) - 6 * 864e5);
  if (from > to) [from, to] = [to, from];
  const days = dateRange(from, to);
  if (days.length > 366) throw Object.assign(new Error('range'), { status: 400 });
  const len = days.length;
  const prevTo = dayKey(Date.parse(`${from}T12:00:00Z`) - 864e5);
  const prevFrom = dayKey(Date.parse(`${prevTo}T12:00:00Z`) - (len - 1) * 864e5);
  const f = {};
  for (const k of ['film', 'county', 'country', 'device', 'src']) {
    const v = url.searchParams.get(k);
    if (v && /^[A-Za-z0-9_-]{1,40}$/.test(v)) f[k] = v;
  }
  return { from, to, days, prevFrom, prevTo, prevDays: dateRange(prevFrom, prevTo), filters: f };
}
export { str };
