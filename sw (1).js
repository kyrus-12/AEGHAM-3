// Service worker: lets the lessons open with little or no internet.
// Every time you upload new files, change the number in CACHE (v6 -> v7 -> v8 ...).
const CACHE = 'fme-app-v6';
const CORE = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'fme-media-v1' && k !== 'fme-runtime').map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) return;                      // PINs and class data are always live from the server
  if (/youtube|youtu\.be|googlevideo/.test(url.hostname)) return;     // videos need internet
  if (url.origin !== location.origin && req.destination !== 'image') return;

  // The page: newest copy when online, saved copy when offline
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); }
        return res;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Everything else (pictures, icons): saved copy first, then the network (and save it)
  e.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open('fme-runtime').then(c => c.put(req, copy)); }
      return res;
    }).catch(() => hit))
  );
});
