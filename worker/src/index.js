// LumenDeo.TV Worker: serves the site and the /api routes.
// It exists only because payment checks, film links and secret keys cannot be trusted to a browser.
import { authenticate, verifyIdToken } from './auth.js';
import { Firestore, q, where } from './firestore.js';
import { publishedSite, publicSettings, catalog, allCopy, filmPublic } from './site.js';
import * as render from './render.js';
import * as checkout from './checkout.js';
import { redeem, createReferral, referralClick } from './credits.js';
import { play, beatFromRequest } from './sessions.js';
import { track } from './stats.js';
import { getMe, patchMe, exportMe, deleteMe, merge, suggest } from './me.js';
import { handleAdmin, bypassSig } from './admin.js';
import { nightly } from './cron.js';
import { setupStatus, bootstrap, setupState } from './setup.js';
import { HttpError, json, errorResponse, readJson, rateLimit, clientKey, dayKey, sha256hex, b64 } from './util.js';

const TEMPLATE_TTL = 5 * 60e3;
const templates = new Map();
let themeHash = null;

async function template(env, origin, name) {
  const hit = templates.get(name);
  if (hit && Date.now() - hit.at < TEMPLATE_TTL) return hit.html;
  const res = await env.ASSETS.fetch(new Request(`${origin}/${name}`));
  const html = await res.text();
  templates.set(name, { at: Date.now(), html });
  if (!themeHash) {
    const m = html.match(/<script>([\s\S]*?)<\/script>/);
    if (m) themeHash = `'sha256-${b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(m[1])))}'`;
  }
  return html;
}

function csp(media, admin) {
  const m = media ? ` https://${media}` : '';
  return [
    "default-src 'self'",
    `script-src 'self' ${themeHash || ''} https://www.gstatic.com https://apis.google.com`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:${m} https://*.googleusercontent.com`,
    `media-src 'self' blob:${m}`,
    `font-src 'self'${m}`,
    `connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com${admin ? ' https://*.amazonaws.com' : ''}${m}`,
    'frame-src https://lumendeo-tv.firebaseapp.com https://accounts.google.com https://checkout.paystack.com',
    "object-src 'none'",
    "base-uri 'none'",
    admin ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ');
}

function htmlResponse(html, status, media, extra = {}) {
  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': csp(media, false),
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'geolocation=(), camera=(), microphone=(), payment=(), usb=()',
      'cache-control': 'no-cache',
      ...extra,
    },
  });
}

async function staffCookie(env, req) {
  const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)ld_staff=([A-Za-z0-9_-]+)\.(\d+)\.([a-f0-9]{32})/);
  if (!m || Number(m[2]) < Date.now()) return false;
  return (await bypassSig(env, `${m[1]}.${m[2]}`)) === m[3];
}

// ---------------- pages ----------------
async function page(env, req, url, ctx) {
  const path = url.pathname;
  // The home page is the same for everyone: serve it from the edge cache for 30 seconds.
  const homeKey = path === '/' && req.method === 'GET' ? new Request(`${url.origin}/__home`) : null;
  if (homeKey) { const hit = await caches.default.match(homeKey); if (hit) return hit; }
  const [cfg, settings, films] = await Promise.all([publishedSite(env), publicSettings(env), path === '/' || path.startsWith('/account') ? catalog(env) : null]);
  const payments = { mpesa: settings.payments && cfg.rules.mpesa, card: settings.payments && cfg.rules.card };
  const copy = allCopy(cfg);
  const common = { cfg, url, copy, payments };
  const media = settings.mediaDomain;
  const t = (name) => template(env, url.origin, name);
  const notFoundPage = async () => htmlResponse(render.renderMessage(await t('404.html'), { ...common, title: copy['notfound.title'], body: copy['notfound.body'], action: { href: '/', label: copy['notfound.home'] }, status: 404 }), 404, media);

  if (cfg.rules.maintenance && !(await staffCookie(env, req))) {
    return htmlResponse(render.renderMessage(await t('404.html'), { ...common, title: copy['maintenance.title'], body: copy['maintenance.body'], status: 503 }), 503, media, { 'retry-after': '600' });
  }
  if (path === '/' || path === '/index.html') {
    if (path === '/index.html') return Response.redirect(`${url.origin}/`, 301);
    const res = htmlResponse(render.renderHome(await t('index.html'), { ...common, films }), 200, media);
    if (homeKey && !cfg.rules.maintenance) {
      const edge = res.clone();
      const h = new Headers(edge.headers); h.set('cache-control', 'public, max-age=30');
      ctx.waitUntil(caches.default.put(homeKey, new Response(edge.body, { status: 200, headers: h })));
    }
    return res;
  }
  // One page only: old film and watch links land on it.
  let m = path.match(/^\/(film|watch)\/[a-z0-9-]{1,80}\/?$/);
  if (m) return Response.redirect(`${url.origin}/${m[1] === 'watch' ? '#play' : ''}`, 301);
  if (path === '/account' || path === '/account/') {
    return htmlResponse(render.renderAccount(await t('account.html'), { ...common, films }), 200, media);
  }
  m = path.match(/^\/p\/(terms|privacy|about|help)\/?$/);
  if (m) return htmlResponse(render.renderPage(await t('page.html'), { ...common, key: m[1] }), 200, media);
  return null;
}

// ---------------- API ----------------
async function api(env, req, url, ctx) {
  const p = url.pathname;
  const M = req.method;
  if (p.startsWith('/api/admin/')) return handleAdmin(env, req, ctx, p, url);

  if (p === '/api/catalog' && M === 'GET') {
    const cache = caches.default;
    const key = new Request(`${url.origin}/api/catalog`);
    const hit = await cache.match(key);
    if (hit) return hit;
    const res = json({ films: await catalog(env) }, 200, { 'cache-control': 'public, max-age=60' });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  }
  if (p === '/api/track' && M === 'POST') {
    await rateLimit(env, 'RL_TRACK', await clientKey(req, env), { limit: 60, period: 60 }).catch(() => { throw new HttpError(204, 'ok', ''); });
    const body = await readJson(req, 2048).catch(() => ({}));
    ctx.waitUntil(track(env, req, body).catch(() => {}));
    return new Response(null, { status: 204 });
  }
  if (p === '/api/setup/status' && M === 'GET') return setupStatus(env);
  if (p === '/api/setup' && M === 'POST') return bootstrap(env, req);
  if (p === '/api/paystack/webhook' && M === 'POST') return checkout.webhook(env, req, ctx);
  if (p === '/api/referrals/click' && M === 'POST') return referralClick(env, req);
  let m = p.match(/^\/api\/sessions\/([A-Za-z0-9]{20})\/beat$/);
  if (m && M === 'POST') return beatFromRequest(env, req, m[1], verifyIdToken);

  // Everything below needs a signed-in viewer.
  const user = await authenticate(env, req);
  if (p === '/api/checkout/quote' && M === 'POST') return checkout.quote(env, req, user);
  if (p === '/api/checkout/mpesa' && M === 'POST') return checkout.mpesa(env, req, user);
  if (p === '/api/checkout/card' && M === 'POST') return checkout.card(env, req, user, url.origin);
  m = p.match(/^\/api\/payments\/([A-Za-z0-9_-]{6,64})$/);
  if (m && M === 'GET') return checkout.status(env, req, user, m[1]);
  if (p === '/api/credits/redeem' && M === 'POST') return redeem(env, req, user);
  if (p === '/api/referrals' && M === 'POST') return createReferral(env, req, user);
  if (p === '/api/account/merge' && M === 'POST') return merge(env, req, user);
  m = p.match(/^\/api\/play\/([A-Za-z0-9_-]{1,64})$/);
  if (m && M === 'GET') return play(env, req, user, m[1]);
  if (p === '/api/me' && M === 'GET') return getMe(env, req, user);
  if (p === '/api/me' && M === 'PATCH') return patchMe(env, req, user);
  if (p === '/api/me' && M === 'DELETE') return deleteMe(env, req, user);
  if (p === '/api/me/export' && M === 'GET') return exportMe(env, req, user);
  if (p === '/api/suggestions' && M === 'POST') return suggest(env, req, user);
  throw new HttpError(404, 'not-found', 'Not found');
}

async function logError(env, ctx, route, e) {
  if (e instanceof HttpError && e.status < 500) return;
  console.error(route, e?.code || '', String(e?.message || e).slice(0, 200));
  ctx.waitUntil((async () => {
    const db = new Firestore(env);
    const id = `${dayKey()}-${(await sha256hex(`${route}:${e?.message}`)).slice(0, 12)}`;
    await db.commit([db.merge(`errors/${id}`, { at: Date.now(), route: route.slice(0, 80), message: String(e?.message || 'error').slice(0, 200) }, { transforms: [{ fieldPath: 'count', increment: { integerValue: '1' } }] })]);
  })().catch(() => {}));
}

// Approximate daily request count (sampled 1 in 20) for the Worker-limit alert.
function countRequest(env, ctx, kind) {
  if (Math.random() >= 0.05) return;
  ctx.waitUntil((async () => {
    const db = new Firestore(env);
    await db.commit([db.inc(`usage/${dayKey()}`, { requests: 20, [kind]: 20 })]);
  })().catch(() => {}));
}

// Media files (the default trailer). The static file server ignores Range, and iPhones will not play
// a video without it (nor can anyone skip ahead), so ranges are answered here.
async function media(env, req) {
  const res = await env.ASSETS.fetch(new Request(req.url));
  if (!res.ok) return res;
  const buf = await res.arrayBuffer();
  const size = buf.byteLength;
  const h = new Headers(res.headers);
  h.set('accept-ranges', 'bytes');
  h.set('cache-control', 'public, max-age=604800');
  h.delete('content-encoding');
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!m || (m[1] === '' && m[2] === '')) {
    h.set('content-length', String(size));
    return new Response(req.method === 'HEAD' ? null : buf, { status: 200, headers: h });
  }
  const start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  const end = m[1] !== '' && m[2] !== '' ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  h.set('content-range', `bytes ${start}-${end}/${size}`);
  h.set('content-length', String(end - start + 1));
  return new Response(req.method === 'HEAD' ? null : buf.slice(start, end + 1), { status: 206, headers: h });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const path = url.pathname;
    try {
      if (path.startsWith('/api/')) {
        countRequest(env, ctx, path.includes('/beat') ? 'beats' : path.startsWith('/api/play') ? 'plays' : 'api');
        return await api(env, req, url, ctx);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
      if (path.startsWith('/media/')) return await media(env, req);
      if (path === '/robots.txt') {
        return new Response(`User-agent: *
Allow: /
Disallow: /admin/
Disallow: /setup/
Disallow: /api/
Disallow: /account
Disallow: /watch/

Sitemap: ${url.origin}/sitemap.xml
`,
          { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
      }
      if (path === '/sitemap.xml') {
        const day = new Date().toISOString().slice(0, 10);
        const urls = [['/', 'daily', '1.0'], ['/p/about', 'monthly', '0.6'], ['/p/help', 'monthly', '0.5'], ['/p/terms', 'yearly', '0.3'], ['/p/privacy', 'yearly', '0.3']];
        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, f, p]) => `  <url><loc>${url.origin}${u}</loc><lastmod>${day}</lastmod><changefreq>${f}</changefreq><priority>${p}</priority></url>`).join('\n')}
</urlset>
`;
        return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
      }
      countRequest(env, ctx, 'pages');
      if (path === '/admin' ) return Response.redirect(`${url.origin}/admin/`, 301);
      if (path === '/setup') return Response.redirect(`${url.origin}/setup/`, 301);
      if (path.startsWith('/setup/')) {
        // Switched off in Admin > Security: the page does not exist.
        if ((await setupState(env)).disabled) return Response.redirect(`${url.origin}/admin/`, 302);
        const res = await env.ASSETS.fetch(req);
        const h = new Headers(res.headers);
        h.set('content-security-policy', csp('', true));
        h.set('x-frame-options', 'DENY');
        h.set('x-content-type-options', 'nosniff');
        h.set('referrer-policy', 'no-referrer');
        h.set('x-robots-tag', 'noindex');
        h.set('cache-control', 'no-store');
        return new Response(res.body, { status: res.status, headers: h });
      }
      if (path.startsWith('/admin/')) {
        const res = await env.ASSETS.fetch(req);
        const settings = await publicSettings(env);
        const h = new Headers(res.headers);
        h.set('content-security-policy', csp(settings.mediaDomain, true));
        h.set('x-frame-options', 'SAMEORIGIN');
        h.set('x-content-type-options', 'nosniff');
        h.set('referrer-policy', 'same-origin');
        h.set('x-robots-tag', 'noindex');
        if ((h.get('content-type') || '').includes('text/html')) h.set('cache-control', 'no-cache');
        return new Response(res.body, { status: res.status, headers: h });
      }
      const pg = await page(env, req, url, ctx);
      if (pg) return pg;
      if (/^\/(film|watch|index|account|page|404)\.html$/.test(path)) return Response.redirect(`${url.origin}/`, 301);
      const res = await env.ASSETS.fetch(req);
      if (res.status === 404) {
        const cfg = await publishedSite(env);
        const copy = allCopy(cfg);
        const settings = await publicSettings(env);
        return htmlResponse(render.renderMessage(await template(env, url.origin, '404.html'), { cfg, url, copy, title: copy['notfound.title'], body: copy['notfound.body'], action: { href: '/', label: copy['notfound.home'] }, status: 404 }), 404, settings.mediaDomain);
      }
      return res;
    } catch (e) {
      await logError(env, ctx, path, e);
      if (e instanceof HttpError && e.status === 204) return new Response(null, { status: 204 });
      return errorResponse(e);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(nightly(env).catch((e) => console.error('nightly', e?.message)));
  },
};
