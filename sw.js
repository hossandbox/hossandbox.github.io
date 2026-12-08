const CACHE = 'clock14-' + ("2026-12-08 15:40");
const OCR_CACHE = 'clock14-ocr-v1';
const PDF_CACHE = 'clock14-pdf-v1';
const FETCH_TIMEOUT_MS = 5000;
const ASSETS = ['./', './index.html', './app.js', './styles.css', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png',
  './splash-1080x1920.webp', './splash-1179x2556.webp', './intro-3s.mp4',
  './fonts/atkinson-next-400.woff2', './fonts/atkinson-next-600.woff2', './fonts/atkinson-next-700.woff2', './fonts/atkinson-next-800.woff2',
  './fonts/atkinson-mono-500.woff2', './fonts/atkinson-mono-700.woff2', ...["./chunk-JRU6VK6V.js","./chunk-SNL2RHOA.js","./chunk-DG2IS4BQ.js"]];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== OCR_CACHE && k !== PDF_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
function fetchWithTimeout(request) {
  if (typeof AbortController === 'undefined') {
    return Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error('fetch timeout')), FETCH_TIMEOUT_MS)),
    ]);
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  return fetch(request, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
}
function contentTypeMatches(req, url, res) {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct) return true;
  const path = url.pathname.toLowerCase();
  if (req.mode === 'navigate' || path.endsWith('/') || path.endsWith('.html')) return ct.includes('text/html');
  if (path.endsWith('.js') || path.endsWith('.mjs')) return ct.includes('javascript') || ct.includes('ecmascript');
  if (path.endsWith('.css')) return ct.includes('text/css');
  if (path.endsWith('.webmanifest') || path.endsWith('.json')) return ct.includes('json') || ct.includes('manifest');
  if (path.endsWith('.woff2')) return ct.includes('font') || ct.includes('woff') || ct.includes('octet-stream');
  if (path.endsWith('.png') || path.endsWith('.webp') || path.endsWith('.jpg')) return ct.startsWith('image/');
  if (path.endsWith('.mp4')) return ct.startsWith('video/') || ct.includes('octet-stream');
  if (path.endsWith('.wasm')) return ct.includes('wasm') || ct.includes('octet-stream');
  if (path.endsWith('.gz')) return !ct.includes('text/html');
  return true;
}
// network-first with timeout, fall back to cache (so fixes ship instantly but hung truck-stop connections still open offline)
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const reqUrl = new URL(e.request.url);
  const sameOrigin = reqUrl.origin === self.location.origin;
  const isOcr = sameOrigin && /(?:^|\/)ocr\//.test(reqUrl.pathname);
  const isPdf = sameOrigin && /(?:^|\/)pdf\//.test(reqUrl.pathname);
  e.respondWith(
    fetchWithTimeout(e.request)
      .then((r) => {
        const resSameOrigin = !r.url || new URL(r.url).origin === self.location.origin;
        if (r.ok && sameOrigin && resSameOrigin && !r.redirected && contentTypeMatches(e.request, reqUrl, r)) {
          const copy = r.clone();
          caches.open(isOcr ? OCR_CACHE : isPdf ? PDF_CACHE : CACHE).then((c) => c.put(e.request, copy));
        }
        return r;
      })
      .catch((err) => caches.match(e.request).then((r) => {
        if (r) return r;
        if (e.request.mode === 'navigate') return caches.match('./index.html').then((idx) => idx || Promise.reject(err));
        return Promise.reject(err);
      }))
  );
});
// A driving-alert notification (alerts.ts): tapping it brings the app back to the front.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => (cs.length ? cs[0].focus() : self.clients.openWindow('./'))));
});
