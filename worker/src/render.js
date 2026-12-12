// Server-side page rendering. Pure functions (no Workers APIs), so the local dev server
// and tests use exactly the same code as production.
//
// Templates in public/*.html contain slots: <!--@meta-->, <!--@theme--> and <!--@body-->.
// Every value written into HTML goes through esc(); the boot JSON is escaped so it
// cannot close its <script> element.
import { copyText, themeCss, preloadFonts, announcementActive, formatPrice, SOCIALS } from '../../public/js/site-schema.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const icon = (name, cls = '') => `<svg class="icon ${cls}" aria-hidden="true"><use href="/img/icons.svg#${name}"/></svg>`;

function slot(html, name, content) {
  const re = new RegExp(`<!--@${name}-->[\\s\\S]*?<!--/@${name}-->`);
  return html.replace(re, () => content);
}

export function runtimeText(mins) {
  if (!mins) return '';
  const h = Math.floor(mins / 60), m = mins % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
}

// Public copy sent to the browser (all keys, merged with edits).
export function publicCopy(cfg) {
  const out = {};
  for (const k of Object.keys(cfg.__copyKeys || {})) out[k] = copyText(cfg, k);
  return out;
}

// Search and sharing tags. The brand share image (the logo on navy) is used unless a page has its own.
const SHARE = { src: '/img/og-image.jpg', w: 1200, h: 630, alt: 'LumenDeo.TV — Christian films to watch tonight, on your phone, paid with M-PESA' };
function head({ cfg, title, description, image, url, preloadImage, noindex, themeColor, ld = [] }) {
  const fonts = preloadFonts(cfg).map((f) => `<link rel="preload" href="${esc(f)}" as="font" type="font/woff2" crossorigin>`).join('');
  const own = image || cfg.look.shareImage;
  const img = own || SHARE.src;
  const abs = (u) => (u.startsWith('http') ? u : `${url.origin}${u}`);
  const page = url.origin + (url.pathname === '/index.html' ? '/' : url.pathname);
  const brandImg = own ? '' : `<meta property="og:image:width" content="${SHARE.w}">
<meta property="og:image:height" content="${SHARE.h}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image" content="${esc(abs('/img/og-square.jpg'))}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="1200">`;
  const alt = own ? title : SHARE.alt;
  const graph = [
    { '@type': 'Organization', '@id': `${url.origin}/#org`, name: 'LumenDeo.TV', alternateName: ['LumenDeo', 'Lumen Deo TV'], url: `${url.origin}/`,
      logo: { '@type': 'ImageObject', url: abs('/img/logo.png'), width: 500, height: 500 }, image: abs(SHARE.src),
      description: 'Christian faith, scriptures, saints and more. A new Christian film every month, watched on your phone and paid with M-PESA.',
      areaServed: { '@type': 'Country', name: 'Kenya' },
      sameAs: SOCIALS.map((k) => cfg.social?.[k]).filter((h) => /^https:\/\//.test(h || '')) },
    { '@type': 'WebSite', '@id': `${url.origin}/#site`, name: 'LumenDeo.TV', url: `${url.origin}/`, inLanguage: 'en-KE', publisher: { '@id': `${url.origin}/#org` } },
    ...ld,
  ];
  return `<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'}">
<meta name="theme-color" content="${esc(themeColor)}">
<meta name="application-name" content="LumenDeo.TV">
<meta name="apple-mobile-web-app-title" content="LumenDeo.TV">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="format-detection" content="telephone=no">
<meta name="author" content="LumenDeo.TV">
<meta name="geo.region" content="KE">
<meta name="geo.placename" content="Kenya">
${noindex ? '' : `<link rel="canonical" href="${esc(page)}">
<link rel="alternate" hreflang="en-KE" href="${esc(page)}">
<link rel="alternate" hreflang="x-default" href="${esc(page)}">`}
<meta property="og:site_name" content="LumenDeo.TV">
<meta property="og:type" content="website">
<meta property="og:locale" content="en_KE">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(page)}">
<meta property="og:image" content="${esc(abs(img))}">
<meta property="og:image:secure_url" content="${esc(abs(img))}">
<meta property="og:image:alt" content="${esc(alt)}">
${brandImg}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(abs(img))}">
<meta name="twitter:image:alt" content="${esc(alt)}">
${/^https:\/\/(www\.)?(x|twitter)\.com\/(\w{1,15})/.test(cfg.social?.x || '') ? `<meta name="twitter:site" content="@${esc(cfg.social.x.match(/\.com\/(\w{1,15})/)[1])}">` : ''}
<link rel="icon" href="${esc(cfg.look.favicon || '/img/favicon.svg')}"${cfg.look.favicon ? '' : ' type="image/svg+xml"'}>
<link rel="icon" href="/img/icon-192.png" sizes="192x192" type="image/png">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png" sizes="180x180">
${noindex ? '' : `<script type="application/ld+json">${json({ '@context': 'https://schema.org', '@graph': graph })}</script>`}
${fonts}${preloadImage || ''}`;
}

function logo(cfg) {
  if (cfg.look.logoLight || cfg.look.logoDark) {
    const l = cfg.look.logoLight || cfg.look.logoDark, d = cfg.look.logoDark || cfg.look.logoLight;
    return `<img class="brand-mark brand-mark--custom logo-light" src="${esc(l)}" alt="" width="34" height="42"><img class="brand-mark brand-mark--custom logo-dark" src="${esc(d)}" alt="" width="34" height="42">`;
  }
  return '<span class="brand-mark" aria-hidden="true"></span>';
}

function header(cfg, active) {
  const c = (k, v) => esc(copyText(cfg, k, v));
  const links = cfg.menus.header.map((m) => `<a href="${esc(m.href)}">${esc(m.label)}</a>`).join('');
  const account = `<a href="/account"${active === 'account' ? ' aria-current="page"' : ''}>${c('nav.account')}</a>`;
  const ann = announcementActive(cfg) ? `<div class="announce"><div class="wrap">${cfg.announcement.href ? `<a href="${esc(cfg.announcement.href)}">${esc(cfg.announcement.text)}</a>` : `<span>${esc(cfg.announcement.text)}</span>`}</div></div>` : '';
  const radio = (attr, val, label) => `<button class="row" type="button" role="menuitemradio" aria-checked="false" ${attr}="${val}">${esc(label)}${icon('check', 'check-mark')}</button>`;
  return `<a class="skip-link" href="#main">Skip to content</a>${ann}
<header class="site-header"><div class="wrap">
<a class="brand" href="/" aria-label="LumenDeo.TV home">${logo(cfg)}<span class="brand-name">LumenDeo.TV</span></a>
<nav class="nav" aria-label="Main">${links}${account}</nav>
<div class="header-tools">
<button class="icon-btn" type="button" data-theme-button popovertarget="prefs" aria-haspopup="menu" aria-expanded="false" aria-label="${c('theme.label')} and ${c('textsize.label').toLowerCase()}"><svg class="icon" aria-hidden="true"><use href="/img/icons.svg#sun"/></svg></button>
<button class="icon-btn menu-btn" type="button" popovertarget="site-menu" aria-haspopup="menu" aria-expanded="false" aria-label="${c('menu.label')}">${icon('menu')}</button>
</div></div>
<div id="prefs" popover class="popover" role="menu" aria-label="${c('theme.label')}">
<span class="group-label" aria-hidden="true">${c('theme.label')}</span>
${radio('data-set-theme', 'light', copyText(cfg, 'theme.light'))}${radio('data-set-theme', 'dark', copyText(cfg, 'theme.dark'))}${radio('data-set-theme', 'system', copyText(cfg, 'theme.system'))}
<hr><span class="group-label" aria-hidden="true">${c('textsize.label')}</span>
${radio('data-set-text', '1', copyText(cfg, 'textsize.normal'))}${radio('data-set-text', '1.15', copyText(cfg, 'textsize.large'))}${radio('data-set-text', '1.3', copyText(cfg, 'textsize.xlarge'))}
</div>
<div id="site-menu" popover class="popover" aria-label="${c('menu.label')}">${links}${account}</div>
</header>`;
}

function footer(cfg) {
  const c = (k, v) => esc(copyText(cfg, k, v));
  const links = cfg.menus.footer.map((m) => `<a href="${esc(m.href)}">${esc(m.label)}</a>`).join('');
  const socials = SOCIALS.filter((k) => cfg.social[k]).map((k) => `<a class="icon-btn" href="${esc(cfg.social[k])}" rel="noopener" target="_blank" aria-label="${k === 'x' ? 'X' : k[0].toUpperCase() + k.slice(1)}">${icon(k)}</a>`).join('');
  const contact = [
    cfg.contact.email && `<a href="mailto:${esc(cfg.contact.email)}">${icon('mail')}&nbsp;${esc(cfg.contact.email)}</a>`,
    cfg.contact.phone && `<a href="tel:${esc(cfg.contact.phone.replace(/\s/g, ''))}">${icon('phone')}&nbsp;${esc(cfg.contact.phone)}</a>`,
  ].filter(Boolean).join('');
  return `<footer class="site-footer"><div class="wrap"><div class="footer-grid">
<div style="display:grid;gap:var(--sp-4);align-content:start"><a class="brand" href="/">${logo(cfg)}<span class="brand-name">LumenDeo.TV</span></a>
<p class="soft">${c('footer.tagline')}</p>${socials ? `<div class="social">${socials}</div>` : ''}</div>
<nav class="footer-links" aria-label="Footer">${links}</nav>
<div class="footer-links">${contact}${cfg.contact.address ? `<p class="soft small">${esc(cfg.contact.address)}</p>` : ''}</div>
</div><p class="footer-bottom">${c('footer.copyright', { year: new Date().getFullYear() })}</p></div></footer>`;
}

function srcset(p) {
  return p ? `${esc(p['480'])} 480w, ${esc(p['960'])} 960w, ${esc(p['1600'])} 1600w` : '';
}
const HERO_SIZES = '(min-width: 900px) 26rem, 38vw';

function heroCopy(cfg, film, { eyebrow, owned, dup }) {
  const c = (k, v) => esc(copyText(cfg, k, v));
  const id = dup ? '' : ' id="hero-title"';
  const tab = dup ? ' tabindex="-1"' : '';
  const meta = [film.year, runtimeText(film.runtimeMinutes), film.genre].filter(Boolean).map((m) => `<span>${esc(m)}</span>`).join('');
  const watchLabel = film.priceCents === 0 ? c('hero.free') : c('hero.watch', { price: formatPrice(film.priceCents, cfg.rules.currency) });
  return `<div class="hero-copy">
<p class="eyebrow">${esc(eyebrow)}</p>
<h1 class="hero-title"${id}>${esc(film.title)}</h1>
${film.tagline ? `<p class="hero-hook">${esc(film.tagline)}</p>` : ''}
<div class="hero-actions"><a class="btn" href="/watch/${esc(encodeURIComponent(film.slug))}" data-watch${tab}>${icon('play', 'icon--fill')}${owned ? c('hero.watchOwned') : watchLabel}</a>
${film.trailerUrl ? `<button class="btn btn--quiet" type="button" data-trailer${tab}>${c('hero.trailer')}</button>` : ''}</div>
${meta ? `<p class="hero-meta">${meta}</p>` : ''}
</div>`;
}

function hero(cfg, film, eyebrow) {
  if (!film) {
    const c = (k) => esc(copyText(cfg, k));
    const body = `<div class="hero-copy"><p class="eyebrow">LumenDeo.TV</p><h1 class="hero-title" id="hero-title">${c('hero.empty.title')}</h1>
<p class="hero-hook">${c('hero.empty.body')}</p>${cfg.rules.suggestions ? `<div class="hero-actions"><button class="btn" type="button" data-suggest>${c('suggest.button')}</button></div>` : ''}</div>`;
    const longest = Math.max(...copyText(cfg, 'hero.empty.title').split(/\s+/).map((w) => w.length));
    return `<section class="hero" data-section="hero" aria-labelledby="hero-title" style="--longest:${longest}">
<div class="hero-disc" aria-hidden="true"></div><div class="hero-art"><div class="hero-art-empty"><span class="brand-mark"></span></div></div>
<div class="wrap">${body}</div><div class="hero-copy--on-disc" aria-hidden="true" inert><div class="wrap">${body.replace(' id="hero-title"', '').replace(/<button /g, '<button tabindex="-1" ')}</div></div></section>`;
  }
  const longest = Math.max(4, ...film.title.split(/\s+/).map((w) => w.length));
  const p = film.poster;
  const img = p
    ? `<img src="${esc(p['960'])}" srcset="${srcset(p)}" sizes="${HERO_SIZES}" width="960" height="1440" alt="Poster for ${esc(film.title)}" fetchpriority="high" decoding="async">`
    : '<div class="hero-art-empty"><span class="brand-mark"></span></div>';
  return `<section class="hero" data-section="hero" aria-labelledby="hero-title" style="--longest:${longest}">
<div class="hero-disc" aria-hidden="true"></div><div class="hero-art">${img}</div>
<div class="wrap">${heroCopy(cfg, film, { eyebrow })}</div>
<div class="hero-copy--on-disc" aria-hidden="true" inert><div class="wrap">${heroCopy(cfg, film, { eyebrow, dup: true })}</div></div>
</section>`;
}

function story(cfg, film) {
  if (!film) return '';
  const c = (k) => esc(copyText(cfg, k));
  const paras = String(film.synopsis || '').split(/\n{2,}|\r\n\r\n/).map((s) => s.trim()).filter(Boolean);
  const facts = [
    film.cast?.length && [c('story.cast'), film.cast.join(', ')],
    film.theme && [c('story.theme'), film.theme],
    film.runtimeMinutes && [c('story.runtime'), runtimeText(film.runtimeMinutes)],
    film.year && [c('story.year'), film.year],
    film.genre && [c('story.genre'), film.genre],
  ].filter(Boolean);
  return `<section class="section" id="story" data-section="story" aria-labelledby="story-h"><div class="wrap story-grid">
<div><h2 id="story-h">${c('story.heading')}</h2>${paras[0] ? `<p class="story-lede">${esc(paras[0])}</p>` : ''}
${paras.length > 1 ? `<div class="story-body">${paras.slice(1).map((p) => `<p>${esc(p)}</p>`).join('')}</div>` : ''}</div>
${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
</div></section>`;
}

function shelf(cfg, films, exclude) {
  const list = films.filter((f) => f.id !== exclude);
  if (!list.length || films.length < 2) return '';
  const items = list.map((f) => `<li class="shelf-item"><a href="/film/${esc(encodeURIComponent(f.slug))}">
${f.poster ? `<img class="poster" src="${esc(f.poster['480'])}" srcset="${esc(f.poster['480'])} 480w, ${esc(f.poster['960'])} 960w" sizes="(min-width: 900px) 15rem, 38vw" width="480" height="720" alt="" loading="lazy" decoding="async">` : '<span class="poster" aria-hidden="true"></span>'}
<span><span class="shelf-title">${esc(f.title)}</span><br><span class="shelf-meta">${esc([f.year, runtimeText(f.runtimeMinutes)].filter(Boolean).join(' · '))}</span></span></a></li>`).join('');
  return `<section class="section" id="films" data-section="shelf" aria-labelledby="shelf-h"><div class="wrap">
<div class="section-head"><h2 id="shelf-h">${esc(copyText(cfg, 'shelf.heading'))}</h2></div>
<ul class="shelf" role="list">${items}</ul></div></section>`;
}

function invite(cfg) {
  if (!cfg.rules.referrals) return '';
  const c = (k, v) => esc(copyText(cfg, k, v));
  return `<section class="section section--feature on-feature" id="invite" data-section="invite" aria-labelledby="invite-h"><div class="wrap invite-grid">
<div style="display:grid;gap:var(--sp-4)"><h2 id="invite-h">${c('invite.heading')}</h2>
<p class="soft measure">${c('invite.body', { credits: cfg.rules.creditsPerReferral, days: cfg.rules.creditExpiryDays })}</p></div>
<div class="invite-actions"><a class="btn" href="https://wa.me/" data-share-wa>${icon('whatsapp')}${c('invite.whatsapp')}</a>
<button class="btn btn--quiet" type="button" data-share-copy>${icon('link')}${c('invite.copy')}</button></div>
</div></section>`;
}

function suggest(cfg) {
  if (!cfg.rules.suggestions) return '';
  const c = (k) => esc(copyText(cfg, k));
  return `<section class="section" id="suggest" data-section="suggest" aria-labelledby="suggest-h"><div class="wrap suggest">
<h2 id="suggest-h">${c('suggest.heading')}</h2><p class="soft measure">${c('suggest.body')}</p>
<button class="btn btn--quiet" type="button" data-suggest>${icon('message')}${c('suggest.button')}</button></div></section>`;
}

function themeTags(cfg) {
  return `<style id="site-theme">${themeCss(cfg)}</style>`;
}

function htmlTag(html, cfg, lock) {
  const preview = cfg.__preview === 'dark' || cfg.__preview === 'light' ? ` data-theme="${lock || cfg.__preview}"` : '';
  return html.replace(/<html[^>]*>/, `<html lang="en" data-default="${esc(cfg.theme.default)}" data-bubble="${esc(cfg.look.bubble)}"${lock ? ` data-lock="${lock}"` : ''}${preview}>`);
}

// Public subset of the rules and copy, for the page scripts.
export function bootFor(cfg, extra) {
  const r = cfg.rules;
  return {
    rules: { priceCents: r.priceCents, currency: r.currency, mpesa: r.mpesa, card: r.card, credits: r.credits, referrals: r.referrals, suggestions: r.suggestions, signups: r.signups, creditsPerReferral: r.creditsPerReferral, creditExpiryDays: r.creditExpiryDays },
    copy: extra.copy,
    ...extra,
  };
}

function preloadHero(film) {
  const p = film?.poster;
  return p ? `<link rel="preload" as="image" imagesrcset="${srcset(p)}" imagesizes="${HERO_SIZES}" fetchpriority="high">` : '';
}

function seo(cfg, key, vars = {}) {
  const s = cfg.seo[key] || cfg.seo.home;
  const fill = (x) => String(x || '').replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  return { title: fill(s.title), description: fill(s.description).slice(0, 300), image: s.image };
}

function finish(template, cfg, { meta, body, boot, lock }) {
  let html = htmlTag(template, cfg, lock);
  html = slot(html, 'meta', head({ ...meta, cfg }));
  html = slot(html, 'theme', themeTags(cfg));
  html = slot(html, 'body', `${body}<script id="boot" type="application/json">${json(boot)}</script>`);
  return html;
}

const themeColor = (cfg, lock) => (lock === 'dark' || cfg.theme.default === 'dark' ? cfg.theme.dark.bg : cfg.theme.light.bg);

// ---------------- pages ----------------
// The site is one page: the poster fills the screen and everything sits on it.
// Trailer, pay card and the film open in the [data-screen] layer on top. Nothing scrolls.
function onePage(cfg, film) {
  const c = (k, v) => esc(copyText(cfg, k, v));
  const logoSrc = cfg.look.logoDark || cfg.look.logoLight || '/img/logo.webp';
  const top = `<header class="stage-top"><img class="stage-logo" src="${esc(logoSrc)}" alt="LumenDeo.TV" width="500" height="500">
</header>`;
  const suggestBtn = cfg.rules.suggestions ? `<button class="stage-link" type="button" data-suggest>${icon('message')}Suggestion box</button>` : '';
  if (!film) {
    // No film of the month yet: same player, a default poster, and Play says "stay tuned".
    return `<main id="main" class="stage stage--card stage--soon"><img class="stage-fill" src="/img/default-poster-480.webp" alt="" aria-hidden="true" decoding="async"><div class="stage-shade" aria-hidden="true"></div>${top}
<figure class="stage-card"><div class="stage-frame" data-frame><p class="stage-badge stage-tab">${icon('film')}Coming soon</p><img class="frame-img" width="1600" height="900" src="/img/default-poster.webp" alt="" fetchpriority="high" decoding="async"><button class="frame-play" type="button" data-play-main aria-label="Play the War Room trailer">${icon('play', 'icon--fill')}</button></div></figure>
<section class="stage-info" aria-labelledby="hero-title">
<h1 class="stage-title" id="hero-title">${c('hero.empty.title')}</h1>
<p class="stage-text">${c('hero.empty.body')}</p>
<p class="stage-price">Film of the month: <strong>coming soon</strong></p>
${suggestBtn}
</section>
<div class="stage-screen" data-screen hidden></div>
</main>`;
  }
  const p = film.poster;
  const bg = p ? `<img class="stage-fill" src="${esc(p['480'])}" alt="" aria-hidden="true" decoding="async">` : '';
  const meta = [film.year, runtimeText(film.runtimeMinutes), film.genre].filter(Boolean).map((m) => `<span>${esc(m)}</span>`).join('');
  const first = String(film.synopsis || film.tagline || '').split(/\n{2,}|\r\n\r\n/)[0].trim();
  const priceLabel = film.priceCents === 0 ? 'Free' : formatPrice(film.priceCents, cfg.rules.currency);
  const playBtn = (cls) => `<button class="${cls}" type="button" data-play-main aria-label="Play ${esc(film.title)}">${icon('play', 'icon--fill')}</button>`;
  const card = p ? `<figure class="stage-card"><div class="stage-frame" data-frame><p class="stage-badge stage-tab">${icon('film')}${c('hero.eyebrow')}</p><img class="frame-img" width="1600" height="900" src="${esc(p['1600'])}" srcset="${srcset(p)}" sizes="(min-width: 900px) 60vw, 100vw" alt="Poster for ${esc(film.title)}" fetchpriority="high" decoding="async">${playBtn('frame-play')}</div></figure>` : '';
  return `<main id="main" class="stage${p ? ' stage--card' : ''}">${bg}<div class="stage-shade" aria-hidden="true"></div>${top}${card}
<section class="stage-info" aria-labelledby="hero-title">
<h1 class="stage-title" id="hero-title">${esc(film.title)}</h1>
${meta ? `<p class="stage-meta">${meta}</p>` : ''}
${first ? `<p class="stage-text">${esc(first)}</p><button class="stage-more" type="button" data-more>Read more</button>` : ''}
${p ? '' : `<div class="stage-actions"><button class="sbtn sbtn--play" type="button" data-play-main>${icon('play', 'icon--fill')}Play</button></div>`}
<p class="stage-price">Full movie: <strong>${esc(priceLabel)}</strong> · M-PESA or card</p>
${suggestBtn}
</section>
<div class="stage-screen" data-screen hidden></div>
</main>`;
}

// The film of the month for Google: a Movie with its price in shillings.
function movieLd(cfg, film, url) {
  const m = { '@type': 'Movie', name: film.title, url: `${url.origin}/`, inLanguage: 'en' };
  const d = String(film.synopsis || film.tagline || '').split(/\n{2,}/)[0].trim();
  if (d) m.description = d.slice(0, 300);
  if (film.poster?.['1600']) m.image = film.poster['1600'].startsWith('http') ? film.poster['1600'] : `${url.origin}${film.poster['1600']}`;
  if (film.year) m.dateCreated = String(film.year);
  if (film.genre) m.genre = film.genre;
  if (film.runtimeMinutes) m.duration = `PT${Math.floor(film.runtimeMinutes / 60)}H${film.runtimeMinutes % 60}M`;
  if (film.cast?.length) m.actor = film.cast.slice(0, 6).map((name) => ({ '@type': 'Person', name }));
  if (film.priceCents != null) m.offers = { '@type': 'Offer', price: (film.priceCents / 100).toFixed(2), priceCurrency: cfg.rules.currency || 'KES', availability: 'https://schema.org/InStock', url: `${url.origin}/` };
  return m;
}

export function renderHome(template, { cfg, films, url, payments, copy }) {
  const featured = films.find((f) => f.featured) || films[0] || null;
  const s = seo(cfg, 'home');
  return finish(template, cfg, {
    lock: 'dark',
    meta: { title: s.title, description: s.description, image: s.image, url, themeColor: cfg.theme.dark.bg, ld: featured ? [movieLd(cfg, featured, url)] : [] },
    body: onePage(cfg, featured),
    boot: bootFor(cfg, { film: featured, films: featured ? [featured] : [], payments, copy }),
  });
}

export function renderFilm(template, { cfg, films, film, url, payments, copy }) {
  const s = seo(cfg, 'film', { film: film.title, synopsis: (film.tagline || film.synopsis || '').slice(0, 200) });
  const show = (id) => cfg.sections.find((x) => x.id === id)?.show !== false;
  const eyebrow = [film.genre, film.year].filter(Boolean).join(' · ') || copyText(cfg, 'hero.eyebrow');
  const main = [
    `<div class="wrap crumbs"><a href="/">${icon('arrow-left')}LumenDeo.TV</a></div>`,
    hero(cfg, film, eyebrow),
    story(cfg, film),
    show('shelf') ? shelf(cfg, films, film.id) : '',
    show('invite') ? invite(cfg) : '',
    show('suggest') ? suggest(cfg) : '',
  ].join('\n');
  return finish(template, cfg, {
    meta: { title: s.title, description: s.description, image: s.image || film.poster?.['1600'], url, preloadImage: preloadHero(film), themeColor: themeColor(cfg) },
    body: `${header(cfg)}<main id="main">${main}</main>${footer(cfg)}`,
    boot: bootFor(cfg, { film, films, payments, copy }),
  });
}

export function renderWatch(template, { cfg, film, url, copy }) {
  return finish(template, cfg, {
    lock: 'dark',
    meta: { title: `${film.title} — LumenDeo.TV`, description: film.tagline || '', image: film.poster?.['1600'], url, noindex: true, themeColor: cfg.theme.dark.bg },
    body: `<main id="main"><div class="player" data-player><div class="player-message"><div><h1>${esc(film.title)}</h1><span class="btn btn--quiet" aria-busy="true" style="min-width:8rem">Loading</span></div></div></div></main>`,
    boot: bootFor(cfg, { film, copy }),
  });
}

export function renderAccount(template, { cfg, films, url, payments, copy }) {
  const s = seo(cfg, 'account');
  return finish(template, cfg, {
    meta: { title: s.title, description: s.description, url, noindex: true, themeColor: themeColor(cfg) },
    body: `${header(cfg, 'account')}<main id="main" class="wrap"><div class="page-head"><h1>${esc(copyText(cfg, 'account.title'))}</h1></div><div class="acct" data-account><span class="btn btn--quiet" aria-busy="true" style="min-width:8rem;justify-self:start">Loading</span></div></main>${footer(cfg)}`,
    boot: bootFor(cfg, { films, payments, copy }),
  });
}

// Pages are stored as plain text with a tiny, safe markup: "## heading", "- list item",
// blank-line paragraphs and [label](https://link). Everything is escaped first.
export function renderProse(body) {
  const inline = (s) => esc(s).replace(/\[([^\]]{1,120})\]\(((?:https:\/\/|\/|mailto:)[^)\s"'<>]{1,400})\)/g, (_, l, h) => `<a href="${h}">${l}</a>`).replace(/\*\*([^*]{1,200})\*\*/g, '<strong>$1</strong>');
  const blocks = String(body || '').replace(/\r\n/g, '\n').split(/\n{2,}/);
  return blocks.map((b) => {
    const lines = b.split('\n').filter((l) => l.trim());
    if (!lines.length) return '';
    if (lines[0].startsWith('## ')) {
      const rest = lines.slice(1);
      return `<h2>${inline(lines[0].slice(3))}</h2>${rest.length ? renderProse(rest.join('\n')) : ''}`;
    }
    if (lines.every((l) => /^\s*-\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*-\s+/, ''))}</li>`).join('')}</ul>`;
    if (/^DRAFT\b/.test(lines[0])) return `<p class="draft-flag">${icon('alert')}${inline(lines.join(' '))}</p>`;
    return `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join('\n');
}

export function renderPage(template, { cfg, key, url, copy }) {
  const page = cfg.pages[key];
  const s = seo(cfg, key);
  return finish(template, cfg, {
    meta: { title: s.title, description: s.description, image: s.image, url, themeColor: themeColor(cfg) },
    body: `${header(cfg)}<main id="main" class="wrap"><div class="page-head"><h1>${esc(page.title)}</h1></div><article class="prose" style="padding-bottom:var(--sp-8)">${renderProse(page.body)}</article></main>${footer(cfg)}`,
    boot: bootFor(cfg, { copy }),
  });
}

export function renderMessage(template, { cfg, url, title, body, action, status = 404, copy }) {
  return finish(template, cfg, {
    meta: { title: `${title} — LumenDeo.TV`, description: body, url, noindex: true, themeColor: themeColor(cfg) },
    body: `${header(cfg)}<main id="main"><section class="hero" aria-labelledby="hero-title" style="--longest:${Math.max(...title.split(/\s+/).map((w) => w.length))}">
<div class="hero-disc" aria-hidden="true"></div><div class="hero-art"><div class="hero-art-empty"><span class="brand-mark"></span></div></div>
<div class="wrap"><div class="hero-copy"><p class="eyebrow">${status === 503 ? 'LumenDeo.TV' : String(status)}</p><h1 class="hero-title" id="hero-title">${esc(title)}</h1><p class="hero-hook">${esc(body)}</p>
${action ? `<div class="hero-actions"><a class="btn" href="${esc(action.href)}">${esc(action.label)}</a></div>` : ''}</div></div>
<div class="hero-copy--on-disc" aria-hidden="true" inert><div class="wrap"><div class="hero-copy"><p class="eyebrow">&nbsp;</p><h1 class="hero-title">${esc(title)}</h1><p class="hero-hook">${esc(body)}</p>${action ? '<div class="hero-actions"><span class="btn">&nbsp;</span></div>' : ''}</div></div></div>
</section></main>${footer(cfg)}`,
    boot: bootFor(cfg, { copy }),
  });
}
