// Ceda funciona sin conexión: guarda la app al instalarla y actualiza el banco de preguntas cuando hay red.
const VERSION = 'ceda-v10';
const BASE = ['./', 'index.html', 'app.js', 'fsrs.js', 'textos.js', 'premium.js', 'estilo.css', 'banco.json', 'manifest.webmanifest',
  'fuentes/overpass-latin-400-normal.woff2', 'fuentes/overpass-latin-600-normal.woff2', 'fuentes/overpass-latin-800-normal.woff2', 'fuentes/overpass-mono-latin-400-normal.woff2', 'fuentes/overpass-mono-latin-600-normal.woff2',
  'iconos/icono-192.png', 'iconos/icono-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Banco y página: primero la red (preguntas al día), y si no hay conexión, la copia guardada.
  if (url.pathname.endsWith('banco.json') || e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSION).then(k => k.put(e.request, c)); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
    return;
  }
  // Imágenes: se guardan la primera vez que se ven, para repasar sin conexión.
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
    if (res.ok && url.pathname.includes('/img/')) { const c = res.clone(); caches.open(VERSION).then(k => k.put(e.request, c)); }
    return res;
  })));
});
