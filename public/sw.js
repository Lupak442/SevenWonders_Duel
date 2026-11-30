self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Network-first passthrough (enables PWA installability without stale caches)
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request));
});
