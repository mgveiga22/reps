// Offline support. Bump CACHE when the app files change.
const CACHE = 'reps-cache-v3';
const ASSETS = [
  './',
  './index.html',
  './css/styles.css',
  './manifest.json',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './js/app.js',
  './js/actions.js',
  './js/date.js',
  './js/heatmap.js',
  './js/icons.js',
  './js/reminders.js',
  './js/router.js',
  './js/selectors.js',
  './js/store.js',
  './js/theme.js',
  './js/ui.js',
  './js/views/habits.js',
  './js/views/home.js',
  './js/views/profile.js',
  './js/views/shared.js',
  './js/views/workouts.js',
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
