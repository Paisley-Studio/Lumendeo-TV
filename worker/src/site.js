// Published site configuration and the film catalogue, cached in memory for up to
// 60 seconds so a publish goes live within a minute.
import { Firestore, q, where } from './firestore.js';
import { validateSite, DEFAULTS, COPY, copyText } from '../../public/js/site-schema.js';

let siteCache = { at: 0, cfg: null };
let catCache = { at: 0, films: null, all: null };
let pubCache = { at: 0, v: null };

export async function publishedSite(env) {
  if (siteCache.cfg && Date.now() - siteCache.at < 60000) return siteCache.cfg;
  try {
    const doc = await new Firestore(env).get('site/published');
    siteCache = { at: Date.now(), cfg: validateSite(doc?.config || {}).value };
  } catch (e) {
    // The site must still render if the database is unreachable or not configured.
    if (!siteCache.cfg) siteCache = { at: Date.now() - 50000, cfg: structuredClone(DEFAULTS) };
  }
  return siteCache.cfg;
}
export const clearSiteCache = () => { siteCache = { at: 0, cfg: null }; catCache = { at: 0, films: null, all: null }; pubCache = { at: 0, v: null }; };

// Non-secret public settings (media domain, which payment methods have keys).
export async function publicSettings(env) {
  if (pubCache.v && Date.now() - pubCache.at < 60000) return pubCache.v;
  try {
    const db = new Firestore(env);
    const [pub, paystack, aws, cf] = await db.getAll(['settings/public', 'vault/paystack', 'vault/aws', 'vault/cloudfront']);
    pubCache = {
      at: Date.now(),
      v: {
        mediaDomain: pub?.mediaDomain || '',
        payments: !!(paystack?.fields?.secretKey),
        storage: !!(aws?.fields?.secretAccessKey && cf?.fields?.privateKey),
      },
    };
  } catch {
    pubCache = { at: Date.now() - 50000, v: { mediaDomain: '', payments: false, storage: false } };
  }
  return pubCache.v;
}

export function allCopy(cfg) {
  const out = {};
  for (const k of Object.keys(COPY)) out[k] = copyText(cfg, k);
  return out;
}

export function filmPublic(f, cfg, domain) {
  const img = (key) => (key && domain ? { 480: `https://${domain}/${key}-480.webp`, 960: `https://${domain}/${key}-960.webp`, 1600: `https://${domain}/${key}-1600.webp` } : null);
  return {
    id: f.id,
    slug: f.slug,
    title: f.title,
    tagline: f.tagline || '',
    year: f.year || null,
    runtimeMinutes: f.runtimeMinutes || null,
    genre: f.genre || '',
    synopsis: f.synopsis || '',
    cast: Array.isArray(f.cast) ? f.cast : [],
    theme: f.theme || '',
    priceCents: Number.isInteger(f.priceCents) ? f.priceCents : cfg.rules.priceCents,
    featured: !!f.featured,
    poster: img(f.posterKey),
    trailerUrl: f.trailerKey && domain ? `https://${domain}/${f.trailerKey}` : null,
    expiresAt: f.expiresAt || null,
  };
}

export const isLive = (f, now = Date.now()) => f.status === 'published' && (!f.publishedAt || f.publishedAt <= now) && (!f.expiresAt || f.expiresAt > now);

// Published, unexpired films, featured first, then by the admin's order.
export async function catalog(env) {
  if (catCache.films && Date.now() - catCache.at < 60000) return catCache.films;
  const cfg = await publishedSite(env);
  const { mediaDomain } = await publicSettings(env);
  let docs = [];
  try {
    docs = await new Firestore(env).query(q('films', { filters: [where('status', '==', 'published')], limit: 200 }));
  } catch {
    if (catCache.films) return catCache.films;
  }
  const films = docs.filter((f) => isLive(f))
    .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (a.order ?? 999) - (b.order ?? 999) || (b.publishedAt || 0) - (a.publishedAt || 0))
    .map((f) => filmPublic(f, cfg, mediaDomain));
  catCache = { at: Date.now(), films };
  return films;
}
