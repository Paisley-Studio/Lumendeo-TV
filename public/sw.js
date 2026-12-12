// Caches the app shell only. Never films, API responses, signed links or admin.
const VERSION = 'ld-shell-v6';
const SHELL = [
  '/css/tokens.css', '/css/base.css', '/css/components.css', '/css/home.css', '/css/film.css', '/css/checkout.css', '/css/watch.css', '/css/account.css',
  '/js/common.js', '/js/bubble.js', '/js/theme.js', '/js/api.js', '/js/track.js', '/js/hero.js', '/js/home.js', '/js/player.js', '/js/film.js', '/js/page.js',
  '/fonts/quicksand.woff2', '/img/icons.svg', '/img/logo-mark.svg', '/img/favicon.svg', '/offline.html',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // films, CloudFront, Firebase: straight to network
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) return;
  if (req.mode === 'navigate') {
    // Pages are always fresh from the network; the offline page is the only fallback.
    e.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
    return;
  }
  if (SHELL.includes(url.pathname)) {
    // Stale-while-revalidate for shell files.
    e.respondWith(caches.open(VERSION).then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});
