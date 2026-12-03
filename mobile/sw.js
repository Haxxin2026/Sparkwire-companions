/* Offline cache so Gloo's room opens without a connection once installed. */
const CACHE = 'goo-room-v11';
const FILES = [
  './',
  './index.html',
  './room.js',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  '../core/util.js',
  '../core/icons.js',
  '../core/stats.js',
  './apple-touch-icon.png',
  '../core/store.js',
  '../core/sound.js',
  '../core/analytics.js',
  '../core/progression.js',
  '../core/goo.js',
  '../core/brain.js',
  '../core/focus.js',
  '../core/tasks.js',
  '../core/ui.js',
  '../core/interact.js',
  '../core/plans.js',
  '../core/context.js',
  '../core/proof.js',
  '../core/helper.js',
  '../core/coach.js',
  '../core/cards.js',
  '../core/ui.css',
  '../core/art/goo_body.png',
  '../core/art/goo_lounge.png',
  '../core/art/goo_arm.png',
  '../core/art/goo_puddle.png',
];
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FILES))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);
// Network first (so testers always get the newest build), cache as the offline fallback.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});
