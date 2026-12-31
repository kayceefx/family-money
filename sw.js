// Keeps the app itself on the phone so it opens without a connection. Raise VERSION with each release.
const VERSION = 'fm-17', SHELL = ['./', 'config.js', 'store.js', 'tools.js', 'firebase.js', 'manifest.webmanifest', 'planner-192.png', 'fonts/figtree-400.woff2', 'fonts/figtree-600.woff2', 'fonts/figtree-800.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('fm-') && n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !font)) return;
  // Newest first, saved copy when offline. 'no-cache' asks the site for changes instead of trusting the browser's 10-minute copy.
  e.respondWith((font ? fetch(e.request) : fetch(e.request.url, {cache: 'no-cache', credentials: 'same-origin'})).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(VERSION).then(c => c.put(e.request, copy))); } return r; })
    .catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || (e.request.mode === 'navigate' ? caches.match('./') : Response.error()))));
});
