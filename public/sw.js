// Service worker: офлайн-доступ до вже відкритих презентацій.
// HTML, Markdown і JSON — спочатку мережа (щоб бачити свіжі зміни), решта — спочатку кеш.
const CACHE = 'univer-slides-v1';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './decks/index.json'])));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const fresh = request.mode === 'navigate' || /\.(md|json)$/.test(new URL(request.url).pathname);

  const fromNetwork = () =>
    fetch(request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(request, copy));
      }
      return res;
    });

  e.respondWith(
    fresh
      ? fromNetwork().catch(() => caches.match(request, { ignoreSearch: request.mode === 'navigate' }))
      : caches.match(request).then((hit) => hit || fromNetwork())
  );
});
