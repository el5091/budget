// Keeps the app working offline. Your budget data is never cached here:
// it lives encrypted in the app's own on-device storage.
const VERSION = 'bt-v7';
const SHELL = [
  './',
  'index.html',
  'privacy.html',
  'guide.html',
  'app.css',
  'app.js',
  'look.js',
  'config.js',
  'supabase.js',
  'manifest.webmanifest',
  'fonts/instrument-sans.woff2',
  'fonts/sofia-sans-condensed.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const timeout = (p, ms) =>
  Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);

self.addEventListener('fetch', (e) => {
  const req = e.request,
    url = new URL(req.url);
  if (req.method !== 'GET') return;
  const same = url.origin === self.location.origin;
  if (!same) return; // sync traffic always goes to the network
  const fresh =
    same &&
    (req.mode === 'navigate' ||
      /\/(index\.html|privacy\.html|guide\.html|app\.css|app\.js|look\.js|config\.js)?$/.test(url.pathname));
  if (fresh) {
    // Page, app code and config: newest when online (so updates arrive), cached copy when offline.
    e.respondWith(
      timeout(fetch(req, { cache: 'no-cache' }), 4000) // skip the browser's own cache so page and code never mismatch
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))),
    );
    return;
  }
  if (/\/pdf-[^/]*\.js$/.test(url.pathname)) {
    // The PDF reader: never changes under the same name, and works offline once it was used. It opens files
    // from elsewhere, and the page's load rules do not reach a worker, so it gets its own: no connections.
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((net) => {
            if (!net.ok) return net;
            const headers = new Headers(net.headers);
            headers.set('Content-Security-Policy', "default-src 'none'; script-src 'self'");
            const res = new Response(net.body, { status: net.status, headers });
            const copy = res.clone();
            e.waitUntil(caches.open(VERSION).then((c) => c.put(req, copy)));
            return res;
          }),
      ),
    );
    return;
  }
  // Everything else (library, icons, fonts): cached first, refreshed in the background.
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || net;
    }),
  );
});
