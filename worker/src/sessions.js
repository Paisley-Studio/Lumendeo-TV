// Playback: entitlement check, stream limit, signed link, viewing sessions and heartbeats.
//
// Privacy: a session stores the viewer's uid only if they said yes to linking what they watch.
// Otherwise it is a "Private viewer" with a random visitor ID that changes daily.
// The simultaneous-stream limit uses streams/{uid}, which no client or staff member can read.
// Resume positions live in progress/{uid_filmId}, apart from analytics.
import { Firestore, whole } from './firestore.js';
import { publishedSite, isLive } from './site.js';
import { entitlementActive } from './checkout.js';
import { signedUrl } from './media.js';
import { geo, shard, filmShard } from './stats.js';
import { HttpError, json, readJson, rateLimit, randomId, device, ID, dayKey } from './util.js';
import { can } from './roles.js';

const LIVE_MS = 2 * 60e3;
const LINK_SECONDS = 6 * 3600;

const activeStreams = (streams, now, except) => Object.entries(streams?.a || {}).filter(([sid, t]) => sid !== except && now - t < LIVE_MS).length;
function pruned(map, now, maxAge) {
  const out = {};
  for (const [k, t] of Object.entries(map || {})) if (now - t < maxAge) out[k] = t;
  return out;
}

export async function play(env, req, user, filmId) {
  if (!ID.test(filmId)) throw new HttpError(404, 'film-unavailable', 'This film is not available right now.');
  await rateLimit(env, 'RL_MEDIA', `p:${user.uid}`, { limit: 12, period: 60 });
  const url = new URL(req.url);
  const db = new Firestore(env);
  const cfg = await publishedSite(env);
  const now = Date.now();
  const staffPreview = !!user.role && can(user.role, 'films');
  const [film, files, u, ent, progress] = await db.getAll([
    `films/${filmId}`, `filmFiles/${filmId}`, `users/${user.uid}`, `entitlements/${user.uid}_${filmId}`, `progress/${user.uid}_${filmId}`,
  ]);
  if (!film || film.status === 'archived') throw new HttpError(404, 'film-unavailable', 'This film is not available right now.');
  if (u?.blocked) throw new HttpError(403, 'blocked', 'This account cannot watch films. Please contact us.');
  // Access that lasts "until the film leaves" ends when the film does; fixed-term access runs its course.
  if (!entitlementActive(ent, film, now) && !staffPreview) {
    if (!isLive(film, now)) throw new HttpError(404, 'film-unavailable', 'This film is not available right now.');
    if (ent && !ent.revoked) throw new HttpError(403, 'expired', 'Your access to this film has ended.');
    throw new HttpError(403, 'not-entitled', 'Unlock this film to watch it.');
  }
  if (!files?.videoKey) throw new HttpError(503, 'film-unavailable', 'This film is not ready to play yet.');

  // Reuse the viewer's own session when a link is refreshed mid-film.
  const wanted = url.searchParams.get('session');
  const limit = cfg.rules.streamLimit;
  const consent = u?.analyticsConsent === true;
  const vid = /^[0-9]{6,24}$/.test(url.searchParams.get('vid') || '') ? url.searchParams.get('vid') : randomId(12);
  const sessionId = await db.transaction(async (tx) => {
    const streams = await tx.get(`streams/${user.uid}`);
    const own = streams?.own || {};
    const reuse = wanted && /^[A-Za-z0-9]{20}$/.test(wanted) && own[wanted] ? wanted : null;
    if (!user.role && activeStreams(streams, now, reuse) >= limit) {
      throw new HttpError(409, 'stream-limit', `This account is already watching on ${limit} devices.`, { limit });
    }
    const sid = reuse || randomId(20);
    tx.write(db.set(`streams/${user.uid}`, {
      a: { ...pruned(streams?.a, now, LIVE_MS), [sid]: now },
      own: { ...pruned(own, now, 12 * 3600e3), [sid]: own[sid] || now },
    }));
    if (!reuse) {
      const g = geo(req);
      const d = device(req, Object.fromEntries(url.searchParams));
      tx.write(db.create(`sessions/${sid}`, {
        filmId, uid: consent ? user.uid : null, private: !consent, visitorId: consent ? null : vid,
        staff: !!user.role, bot: d.bot,
        dev: { type: d.type, os: d.os, browser: d.browser, model: d.model, app: d.app },
        loc: { country: g.country, region: g.region, city: g.city, county: g.county, told: u?.county || null, network: g.network },
        src: url.searchParams.get('src')?.slice(0, 20) || 'direct',
        quality: 'mp4',
        position: 0, maxPosition: 0, watchedSeconds: 0, pauses: 0, stalls: 0, errors: 0, ttffMs: null,
        counted: false, finished: false, retStep: -1, durationSeconds: (film.runtimeMinutes || 0) * 60,
        startedAt: now, lastSeenAt: now, day: dayKey(now),
      }));
    }
    return sid;
  });
  const link = await signedUrl(env, files.videoKey, LINK_SECONDS);
  return json({ url: link.url, expiresAt: link.expiresAt, sessionId, resumeAt: progress?.pos || 0, type: files.type || 'video/mp4' });
}

// Heartbeat once a minute while playing, plus start, pause, finish, leave and error.
export async function beat(env, req, user, sessionId, body) {
  if (!/^[A-Za-z0-9]{20}$/.test(sessionId)) return json({ ok: false });
  await rateLimit(env, 'RL_MEDIA', `b:${user.uid}`, { limit: 30, period: 60 });
  const db = new Firestore(env);
  const now = Date.now();
  const [s, streams] = await db.getAll([`sessions/${sessionId}`, `streams/${user.uid}`]);
  // Ownership is proven by the viewer's private stream record, never by a uid on the session.
  if (!s || !streams?.own?.[sessionId]) return json({ ok: false });
  const cfg = await publishedSite(env);
  const ev = ['beat', 'start', 'pause', 'resume', 'finish', 'leave', 'error', 'stall'].includes(body.event) ? body.event : 'beat';
  const pos = Math.max(0, Math.min(10 * 3600, Math.floor(Number(body.pos) || 0)));
  const watched = Math.max(0, Math.min(150, Number(body.watched) || 0));
  const dur = Math.max(0, Math.min(10 * 3600, Math.floor(Number(body.dur) || s.durationSeconds || 0)));
  const stalls = Math.max(0, Math.min(100, Math.floor(Number(body.stalls) || 0)));
  const ttff = Number.isFinite(body.ttff) && body.ttff > 0 ? Math.min(120000, Math.round(body.ttff)) : null;

  // Stream limit: a session that went quiet must not take a slot someone else now holds.
  const active = streams.a || {};
  if (!user.role && !active[sessionId] && !['leave', 'finish'].includes(ev) && activeStreams(streams, now, sessionId) >= cfg.rules.streamLimit) {
    return json({ ok: true, stop: 'stream-limit', limit: cfg.rules.streamLimit });
  }

  const writes = [];
  const total = (s.watchedSeconds || 0) + watched;
  const maxPos = Math.max(s.maxPosition || 0, pos);
  const update = {
    lastSeenAt: now, position: pos, maxPosition: maxPos, watchedSeconds: Math.round(total), durationSeconds: dur || s.durationSeconds || 0,
  };
  const incs = {};
  if (ev === 'pause') incs.pauses = 1;
  if (ev === 'error') incs.errors = 1;
  if (stalls) incs.stalls = stalls;
  if (ttff && !s.ttffMs) update.ttffMs = ttff;

  const stat = {};
  const film = {};
  const counts = !s.staff && !s.bot;
  // A play counts after 30 seconds watched; a finish at 90% of the running time.
  if (!s.counted && total >= 30) {
    update.counted = true;
    if (counts) {
      Object.assign(stat, { 'f.played.n': 1, [`f.played.film.${s.filmId}`]: 1, [`f.played.cty.${s.loc?.country || 'XX'}`]: 1, [`f.played.dev.${s.dev?.type || 'other'}`]: 1, [`f.played.src.${s.src || 'direct'}`]: 1 });
      if (s.loc?.county) stat[`f.played.cnt.${s.loc.county}`] = 1;
      film.plays = 1;
    }
  }
  const finishedNow = !s.finished && dur > 0 && (maxPos >= dur * 0.9 || ev === 'finish');
  if (finishedNow) {
    update.finished = true;
    if (counts) {
      Object.assign(stat, { 'f.finished.n': 1, [`f.finished.film.${s.filmId}`]: 1, [`f.finished.cty.${s.loc?.country || 'XX'}`]: 1, [`f.finished.dev.${s.dev?.type || 'other'}`]: 1, [`f.finished.src.${s.src || 'direct'}`]: 1 });
      if (s.loc?.county) stat[`f.finished.cnt.${s.loc.county}`] = 1;
      film.finishes = 1;
    }
  }
  // 20-step retention: count each 5% step the first time this session reaches it.
  if (dur > 0) {
    const step = Math.min(19, Math.floor((maxPos / dur) * 20));
    if (step > (s.retStep ?? -1)) {
      if (counts) for (let b = (s.retStep ?? -1) + 1; b <= step; b++) film[`ret.b${b}`] = 1;
      update.retStep = step;
    }
  }
  if (counts && watched) film.seconds = Math.round(watched);

  // Resume position (owner-readable, never in analytics). Written on pause, leave, finish or every 5 minutes.
  if (['pause', 'leave', 'finish', 'start'].includes(ev) || !s.progressAt || now - s.progressAt > 5 * 60e3) {
    writes.push(db.set(`progress/${user.uid}_${s.filmId}`, { uid: user.uid, filmId: s.filmId, pos: ev === 'finish' ? 0 : pos, updatedAt: now }));
    update.progressAt = now;
  }
  writes.push(db.merge(`sessions/${sessionId}`, update, { transforms: Object.entries(incs).map(([k, v]) => ({ fieldPath: k, increment: { integerValue: String(v) } })) }));
  const a = pruned(active, now, LIVE_MS);
  if (ev === 'leave' || ev === 'finish' || ev === 'pause') delete a[sessionId]; else a[sessionId] = now;
  writes.push(db.merge(`streams/${user.uid}`, { a: whole(a) }));
  if (Object.keys(stat).length) writes.push(db.inc(shard(), stat));
  if (Object.keys(film).length) writes.push(db.inc(filmShard(s.filmId), film));
  await db.commit(writes);
  return json({ ok: true });
}

// Beacons sent on page close carry the token in the body (sendBeacon cannot set headers).
export async function beatFromRequest(env, req, sessionId, verify) {
  const body = await readJson(req, 4096);
  let user;
  const h = req.headers.get('authorization');
  if (h) user = await verify(env, h.replace(/^Bearer /, ''));
  else if (typeof body.token === 'string') user = await verify(env, body.token);
  else throw new HttpError(401, 'unauthenticated', 'Please sign in');
  return beat(env, req, user, sessionId, body);
}
