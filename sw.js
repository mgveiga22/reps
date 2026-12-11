// Offline support. Bump CACHE when the app files change.
const CACHE = 'reps-cache-v9';
const ASSETS = [
  './',
  './index.html',
  './css/styles.css?v=4',
  './manifest.json',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './js/app.js?v=4',
  './js/actions.js?v=4',
  './js/chart.js?v=4',
  './js/date.js?v=4',
  './js/icons.js?v=4',
  './js/reminders.js?v=4',
  './js/rest.js?v=4',
  './js/router.js?v=4',
  './js/selectors.js?v=4',
  './js/store.js?v=4',
  './js/theme.js?v=4',
  './js/ui.js?v=4',
  './js/views/home.js?v=4',
  './js/views/progress.js?v=4',
  './js/views/session.js?v=4',
  './js/views/settings.js?v=4',
  './js/views/shared.js?v=4',
  './js/views/workouts.js?v=4',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const client = list[0];
      if (client) return client.focus();
      return self.clients.openWindow('./');
    })
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Network first: a fresh app online, the cached copy when offline.
  // (No hashed filenames, so mixing old and new files would be unsafe.)
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      } catch {
        const cached = await cache.match(request);
        return cached || new Response('', { status: 504 });
      }
    })()
  );
});
