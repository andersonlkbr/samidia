const SHELL_CACHE = 'samidia-shell-v3-2-4';
const SHELL_ASSETS = [
  '/player.html',
  '/player.css?v=3.2.4',
  '/dynamic-renderer.js?v=3.2.0',
  '/player-modern.js?v=3.2.4',
  '/player-legacy.js?v=3.2.4',
  '/img/fallback.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== 'samidia-media-cache-v3')
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = req.url;

  // Nunca interceptar Range requests de vídeo nem APIs dinâmicas de controle
  if (req.headers.get('range') || url.includes('/api/')) {
    return;
  }

  // Network-first para shell do player com fallback offline
  if (url.includes('/player.html') || url.includes('/player.css') || url.includes('/player-modern.js') || url.includes('/player-legacy.js')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
  }
});
