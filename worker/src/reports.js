// Reports. Each takes a date range and compares it with the previous period of the same length.
// Session-based figures come from daily cubes (filterable by film, county, country, device, source);
// visit and funnel steps from sharded counters; money from the payments collection itself.
import { Firestore, q, where } from './firestore.js';
import { dayTotals, getCube, filmTotals, parseRange, CUBE_DIMS, CUBE_MEASURES } from './stats.js';
import { publishedSite } from './site.js';
import { can } from './roles.js';
import { HttpError, bad, EAT } from './util.js';

const DIM = Object.fromEntries(CUBE_DIMS.map((d, i) => [d, i]));
const M = Object.fromEntries(CUBE_MEASURES.map((m, i) => [m, CUBE_DIMS.length + i]));
const SMALL = 5; // groups smaller than this are hidden from place-based exports

function rowMatches(r, f) {
  if (f.film && r[DIM.film] !== f.film) return false;
  if (f.country && r[DIM.country] !== f.country) return false;
  if (f.county && r[DIM.county] !== f.county && r[DIM.told] !== f.county) return false;
  if (f.device && r[DIM.device] !== f.device) return false;
  if (f.src && r[DIM.src] !== f.src) return false;
  return true;
}

async function cubes(env, days) {
  const out = [];
  for (const d of days) { const c = await getCube(env, d); if (c) out.push(c); }
  return out;
}

function sumRows(cs, f) {
  const t = Object.fromEntries(CUBE_MEASURES.map((m) => [m, 0]));
  for (const c of cs) for (const r of c.rows) if (rowMatches(r, f)) for (const m of CUBE_MEASURES) t[m] += r[M[m]];
  return t;
}

function groupBy(cs, f, dim, measures = ['viewers', 'plays', 'finishes', 'seconds']) {
  const g = {};
  for (const c of cs) for (const r of c.rows) {
    if (!rowMatches(r, f)) continue;
    const k = r[DIM[dim]] || '';
    const o = (g[k] ||= Object.fromEntries(measures.map((m) => [m, 0])));
    for (const m of measures) o[m] += r[M[m]];
  }
  return g;
}

function perDay(cs, f, measure) {
  return cs.map((c) => ({ date: c.date, value: c.rows.reduce((s, r) => s + (rowMatches(r, f) ? r[M[measure]] : 0), 0) }));
}

async function counters(db, days) {
  const out = [];
  for (const d of days) out.push({ date: d, t: await dayTotals(db, d) });
  return out;
}

// One-dimension filter on counters (funnel steps are counted per dimension, not per combination).
function stepCount(t, step, f) {
  const s = t.f?.[step];
  if (!s) return 0;
  if (f.film) return s.film?.[f.film] || 0;
  if (f.county) return s.cnt?.[f.county] || 0;
  if (f.country) return s.cty?.[f.country] || 0;
  if (f.device) return s.dev?.[f.device] || 0;
  if (f.src) return s.src?.[f.src] || 0;
  return s.n || 0;
}

const change = (now, prev) => ({ now, prev, pct: prev ? Math.round(((now - prev) / prev) * 1000) / 10 : null });

export async function report(env, kind, url, staff) {
  let r;
  try { r = parseRange(url); } catch { throw bad('range', 'Choose a range of up to a year'); }
  const db = new Firestore(env);
  const f = r.filters;
  const names = can(staff.role, 'people');
  switch (kind) {
    case 'audience': {
      const [cs, ps, cn, pcn] = await Promise.all([cubes(env, r.days), cubes(env, r.prevDays), counters(db, r.days), counters(db, r.prevDays)]);
      const now = sumRows(cs, f), prev = sumRows(ps, f);
      const visits = cn.reduce((s, d) => s + stepCount(d.t, 'visit', f), 0);
      const pvisits = pcn.reduce((s, d) => s + stepCount(d.t, 'visit', f), 0);
      const sum = (k) => { const o = {}; for (const d of cn) for (const [a, b] of Object.entries(k(d.t) || {})) o[a] = (o[a] || 0) + b; return o; };
      const hours = Array(24).fill(0);
      for (const c of cs) (c.hours || []).forEach((v, i) => { hours[i] += v; });
      const weekdays = Array(7).fill(0);
      for (const c of cs) weekdays[new Date(`${c.date}T12:00:00Z`).getUTCDay()] += c.rows.reduce((s, x) => s + (rowMatches(x, f) ? x[M.sessions] : 0), 0);
      return {
        kind, range: r,
        viewers: change(now.viewers, prev.viewers),
        sessions: change(now.sessions, prev.sessions),
        visits: change(visits, pvisits),
        newVsReturning: sum((t) => t.v?.ret),
        perDay: perDay(cs, f, 'viewers'),
        hoursNairobi: hours, weekdays,
        devices: groupBy(cs, f, 'device', ['viewers', 'sessions']),
        os: groupBy(cs, f, 'os', ['viewers', 'sessions']),
        browsers: groupBy(cs, f, 'browser', ['viewers', 'sessions']),
        networks: groupBy(cs, f, 'network', ['viewers', 'sessions']),
        sources: groupBy(cs, f, 'src', ['viewers', 'sessions']),
        installed: sum((t) => t.v?.app),
        notes: { viewers: 'A viewer is one person on one day: signed-in viewers by account, private viewers by a random ID that changes daily.', visits: 'Page visits by people, not bots or staff. Visit counts use one filter at a time.' },
      };
    }
    case 'films': {
      const [cs, ps] = await Promise.all([cubes(env, r.days), cubes(env, r.prevDays)]);
      const g = groupBy(cs, f, 'film', ['viewers', 'sessions', 'plays', 'finishes', 'seconds']);
      const pg = groupBy(ps, f, 'film', ['plays']);
      const ids = Object.keys(g);
      const films = ids.length ? await db.getAll(ids.map((id) => `films/${id}`)) : [];
      const retention = {};
      for (const id of (f.film ? [f.film] : ids.slice(0, 6))) retention[id] = await filmTotals(db, id);
      return {
        kind, range: r,
        films: ids.map((id, i) => ({
          id, title: films[i]?.title || '(deleted film)', ...g[id], prevPlays: pg[id]?.plays || 0,
          finishRate: g[id].plays ? Math.round((g[id].finishes / g[id].plays) * 1000) / 10 : null,
          avgMinutes: g[id].plays ? Math.round(g[id].seconds / g[id].plays / 6) / 10 : null,
          runtimeMinutes: films[i]?.runtimeMinutes || null,
        })).sort((a, b) => b.plays - a.plays),
        retention,
        notes: { play: 'A play counts once someone has watched 30 seconds.', finish: 'A finish counts when someone reaches 90% of the running time.', retention: 'Retention is for all time: the share of plays that reached each 5% of the film.' },
      };
    }
    case 'money': {
      const cfg = await publishedSite(env);
      const load = async (from, to) => {
        const start = Date.parse(`${from}T00:00:00Z`) - EAT, end = Date.parse(`${to}T00:00:00Z`) - EAT + 864e5;
        const out = [];
        let cursor = null;
        for (let i = 0; i < 20; i++) {
          const page = await db.query(q('payments', { filters: [where('createdAt', '>=', start), where('createdAt', '<', end)], order: [['createdAt']], limit: 500, startAfter: cursor ? [cursor] : undefined }));
          out.push(...page);
          if (page.length < 500) break;
          cursor = page[page.length - 1].createdAt;
        }
        return out.filter((p) => (!f.film || p.filmId === f.film) && (!f.country || p.loc?.country === f.country) && (!f.county || p.loc?.county === f.county) && (!f.device || p.dev === f.device) && (!f.src || p.src === f.src));
      };
      const [pays, prev, cs] = await Promise.all([load(r.from, r.to), load(r.prevFrom, r.prevTo), cubes(env, r.days)]);
      const paid = pays.filter((p) => p.status === 'paid' || p.status === 'refunded');
      const ppaid = prev.filter((p) => p.status === 'paid' || p.status === 'refunded');
      const revenue = paid.reduce((s, p) => s + p.amountCents, 0);
      const fees = paid.reduce((s, p) => s + (p.feesCents || 0), 0);
      const refunds = pays.filter((p) => p.status === 'refunded').reduce((s, p) => s + p.amountCents, 0);
      const byMethod = {}, byDay = {}, failures = {}, byFilm = {};
      for (const p of paid) {
        (byMethod[p.method] ||= { n: 0, cents: 0 }); byMethod[p.method].n++; byMethod[p.method].cents += p.amountCents;
        const d = new Date(p.paidAt + EAT).toISOString().slice(0, 10); byDay[d] = (byDay[d] || 0) + p.amountCents;
        (byFilm[p.filmId] ||= { title: p.filmTitle, cents: 0, fees: 0, n: 0 }); byFilm[p.filmId].cents += p.amountCents; byFilm[p.filmId].fees += p.feesCents || 0; byFilm[p.filmId].n++;
      }
      for (const p of pays) if (p.status === 'failed') failures[p.failureReason || 'other'] = (failures[p.failureReason || 'other'] || 0) + 1;
      // Bandwidth estimate: seconds watched × average bitrate × CloudFront price.
      const secs = groupBy(cs, f, 'film', ['seconds']);
      const gb = (s) => (s * cfg.rules.bitrateKbps * 1000) / 8 / 1024 ** 3;
      for (const [id, o] of Object.entries(secs)) {
        (byFilm[id] ||= { title: id, cents: 0, fees: 0, n: 0 });
        byFilm[id].gb = Math.round(gb(o.seconds) * 10) / 10;
        byFilm[id].bandwidthCents = Math.round(gb(o.seconds) * cfg.rules.bandwidthCentsPerGb);
      }
      for (const o of Object.values(byFilm)) o.profitCents = o.cents - o.fees - (o.bandwidthCents || 0);
      const payers = new Set(paid.map((p) => p.uid)).size;
      return {
        kind, range: r,
        revenue: change(revenue, ppaid.reduce((s, p) => s + p.amountCents, 0)),
        payments: change(paid.length, ppaid.length),
        fees, refunds,
        avgPerViewer: payers ? Math.round(revenue / payers) : 0,
        byMethod, byDay: r.days.map((d) => ({ date: d, value: byDay[d] || 0 })), failures,
        attempts: pays.length,
        byFilm: Object.entries(byFilm).map(([id, o]) => ({ id, ...o })).sort((a, b) => b.cents - a.cents),
        notes: { source: 'Money figures come straight from payment records, the source of truth.', bandwidth: `Bandwidth is estimated from minutes watched at ${cfg.rules.bitrateKbps} kbps and ${(cfg.rules.bandwidthCentsPerGb / 100).toFixed(2)} KES per GB. Check it against your AWS bill.` },
      };
    }
    case 'funnel': {
      const [cn, pcn] = await Promise.all([counters(db, r.days), counters(db, r.prevDays)]);
      const steps = [['visit', 'Visited'], ['trailer', 'Watched trailer'], ['checkout_open', 'Opened checkout'], ['prompt_sent', 'Payment started'], ['paid', 'Paid'], ['played', 'Played 30 s'], ['finished', 'Finished']];
      return {
        kind, range: r,
        steps: steps.map(([k, label]) => ({ key: k, label, now: cn.reduce((s, d) => s + stepCount(d.t, k, f), 0), prev: pcn.reduce((s, d) => s + stepCount(d.t, k, f), 0) })),
        notes: { filter: 'The funnel counts each step separately, so it applies one filter at a time (the first one chosen).' },
      };
    }
    case 'referrals': {
      const cn = await counters(db, r.days);
      const clicks = cn.reduce((s, d) => s + (d.t.ref?.clicks || 0), 0);
      const conversions = cn.reduce((s, d) => s + (d.t.ref?.conversions || 0), 0);
      const credits = cn.reduce((s, d) => s + (d.t.ref?.credits || 0), 0);
      const used = cn.reduce((s, d) => s + (d.t.credit?.used || 0), 0);
      const cfg = await publishedSite(env);
      const top = await db.query(q('referrals', { order: [['conversions', 'desc']], limit: 15 }));
      const users = names && top.length ? await db.getAll(top.filter((x) => x.uid).map((x) => `users/${x.uid}`)) : [];
      const nm = Object.fromEntries(top.filter((x) => x.uid).map((x, i) => [x.uid, users[i]?.name || users[i]?.email || 'Viewer']));
      return {
        kind, range: r, clicks, conversions, creditsGiven: credits, creditsUsed: used,
        valueGivenCents: credits * cfg.rules.priceCents, valueUsedCents: used * cfg.rules.priceCents,
        top: top.map((x) => ({ code: x.id, name: names ? nm[x.uid] || 'Viewer' : `Referrer ${x.id}`, clicks: x.clicks || 0, conversions: x.conversions || 0, credits: x.creditsEarned || 0 })),
        notes: { value: 'Value is credits × the default price. A credit only costs you if it is used.' },
      };
    }
    case 'health': {
      const cs = await cubes(env, r.days);
      const by = (dim) => {
        const g = groupBy(cs, f, dim, ['sessions', 'slow', 'stalls', 'errors', 'ttffSum', 'ttffN']);
        return Object.fromEntries(Object.entries(g).map(([k, o]) => [k, { sessions: o.sessions, slowPct: o.sessions ? Math.round((o.slow / o.sessions) * 1000) / 10 : 0, stallsPerSession: o.sessions ? Math.round((o.stalls / o.sessions) * 10) / 10 : 0, errors: o.errors, avgStartMs: o.ttffN ? Math.round(o.ttffSum / o.ttffN) : null }]));
      };
      const t = sumRows(cs, f);
      return {
        kind, range: r,
        totals: { sessions: t.sessions, slowStarts: t.slow, stalls: t.stalls, errors: t.errors, avgStartMs: t.ttffN ? Math.round(t.ttffSum / t.ttffN) : null },
        byNetwork: by('network'), byCounty: by('county'), byDevice: by('device'), byOs: by('os'),
        notes: { slow: 'A slow start is more than 4 seconds from pressing play to the first frame.' },
      };
    }
    case 'map': {
      const cs = await cubes(env, r.days);
      const measures = ['viewers', 'plays', 'seconds', 'sessions'];
      const est = groupBy(cs.map((c) => ({ ...c, rows: c.rows.filter((x) => x[DIM.country] === 'KE') })), f, 'county', measures);
      const told = groupBy(cs.map((c) => ({ ...c, rows: c.rows.filter((x) => x[DIM.told] && x[DIM.told] !== 'OUT') })), f, 'told', measures);
      const countries = groupBy(cs, f, 'country', measures);
      const ke = countries.KE || { viewers: 0, plays: 0, seconds: 0, sessions: 0 };
      const keTold = Object.values(told).reduce((s, o) => s + o.sessions, 0);
      const keEst = Object.entries(est).filter(([k]) => k && k !== 'unknown').reduce((s, [, o]) => s + o.sessions, 0);
      // Revenue by place from payments.
      const start = Date.parse(`${r.from}T00:00:00Z`) - EAT, end = Date.parse(`${r.to}T00:00:00Z`) - EAT + 864e5;
      const pays = can(staff.role, 'reports') ? await db.query(q('payments', { filters: [where('status', '==', 'paid'), where('paidAt', '>=', start), where('paidAt', '<', end)], limit: 5000, select: ['amountCents', 'loc', 'filmId', 'dev', 'src'] })) : [];
      const revCounty = {}, revCountry = {};
      for (const p of pays) {
        if (f.film && p.filmId !== f.film) continue;
        const c = p.loc?.country || 'XX';
        revCountry[c] = (revCountry[c] || 0) + p.amountCents;
        if (c === 'KE') { const k = p.loc?.county || 'unknown'; revCounty[k] = (revCounty[k] || 0) + p.amountCents; }
      }
      return {
        kind, range: r,
        estimated: est, told, countries, revenueByCounty: revCounty, revenueByCountry: revCountry,
        coverage: { kenyaSessions: ke.sessions, toldPct: ke.sessions ? Math.round((keTold / ke.sessions) * 1000) / 10 : 0, estimatedPct: ke.sessions ? Math.round((keEst / ke.sessions) * 1000) / 10 : 0 },
        notes: { estimated: 'Estimated from the network: Kenyan mobile data often appears as Nairobi wherever the viewer is. Unknown is shown separately, never added to Nairobi.', told: 'Told us: the county viewers chose after paying. Never blended with the estimate.' },
      };
    }
    default:
      throw new HttpError(404, 'not-found', 'Unknown report');
  }
}

// CSV export, generated here so small place-based groups can be hidden reliably.
const cell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  // Neutralise spreadsheet formulas.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const toCsv = (rows) => rows.map((r) => r.map(cell).join(',')).join('\r\n');

export async function reportCsv(env, kind, url, staff) {
  const data = await report(env, kind, url, staff);
  const head = [['LumenDeo.TV report', kind, `${data.range.from} to ${data.range.to}`], []];
  const hideSmall = (n) => (n < SMALL ? `<${SMALL}` : n);
  switch (kind) {
    case 'audience':
      return toCsv([...head, ['Group', 'Value', 'Viewers', 'Sessions'],
        ...['devices', 'os', 'browsers', 'networks', 'sources'].flatMap((g) => Object.entries(data[g]).map(([k, o]) => [g, k, o.viewers, o.sessions])),
        ...data.perDay.map((d) => ['day', d.date, d.value, '']),
        ...data.hoursNairobi.map((v, h) => ['hour (Nairobi)', `${String(h).padStart(2, '0')}:00`, '', v])]);
    case 'films':
      return toCsv([...head, ['Film', 'Viewers', 'Plays', 'Finishes', 'Finish rate %', 'Average minutes', 'Hours watched'],
        ...data.films.map((x) => [x.title, x.viewers, x.plays, x.finishes, x.finishRate, x.avgMinutes, Math.round(x.seconds / 360) / 10])]);
    case 'money':
      return toCsv([...head, ['Film', 'Payments', 'Revenue KES', 'Paystack fees KES', 'Bandwidth GB', 'Bandwidth cost KES', 'Profit KES'],
        ...data.byFilm.map((x) => [x.title, x.n, x.cents / 100, x.fees / 100, x.gb ?? '', (x.bandwidthCents || 0) / 100, x.profitCents / 100]),
        [], ['Day', 'Revenue KES'], ...data.byDay.map((d) => [d.date, d.value / 100]),
        [], ['Failure reason', 'Count'], ...Object.entries(data.failures)]);
    case 'funnel':
      return toCsv([...head, ['Step', 'This period', 'Previous period'], ...data.steps.map((s) => [s.label, s.now, s.prev])]);
    case 'referrals':
      return toCsv([...head, ['Referrer', 'Clicks', 'Friends who paid', 'Credits earned'], ...data.top.map((x) => [x.name, x.clicks, x.conversions, x.credits])]);
    case 'health':
      return toCsv([...head, ['Group', 'Value', 'Sessions', 'Slow starts %', 'Stalls per session', 'Errors', 'Average start ms'],
        ...['byNetwork', 'byDevice', 'byOs'].flatMap((g) => Object.entries(data[g]).map(([k, o]) => [g.slice(2), k, o.sessions, o.slowPct, o.stallsPerSession, o.errors, o.avgStartMs])),
        ...Object.entries(data.byCounty).filter(([, o]) => o.sessions >= SMALL).map(([k, o]) => ['county', k || 'outside Kenya', o.sessions, o.slowPct, o.stallsPerSession, o.errors, o.avgStartMs])]);
    case 'map':
      return toCsv([...head, ['Place', 'Source', 'Viewers', 'Plays', 'Hours'],
        ...Object.entries(data.estimated).map(([k, o]) => [k || 'unknown', 'estimated from network', hideSmall(o.viewers), o.viewers < SMALL ? '' : o.plays, o.viewers < SMALL ? '' : Math.round(o.seconds / 360) / 10]),
        ...Object.entries(data.told).map(([k, o]) => [k, 'told us', hideSmall(o.viewers), o.viewers < SMALL ? '' : o.plays, o.viewers < SMALL ? '' : Math.round(o.seconds / 360) / 10]),
        ...Object.entries(data.countries).map(([k, o]) => [k, 'country', hideSmall(o.viewers), o.viewers < SMALL ? '' : o.plays, o.viewers < SMALL ? '' : Math.round(o.seconds / 360) / 10])]);
    default:
      throw new HttpError(404, 'not-found', 'Unknown report');
  }
}
