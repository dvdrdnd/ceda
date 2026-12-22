// Ceda funciona sin conexión: guarda la app al instalarla y actualiza el banco de preguntas cuando hay red.
const VERSION = 'ceda-v14' + new URL(self.registration.scope).pathname;
// Varias apps comparten dominio y, con él, el almacén de cachés: cada una borra solo las suyas.
const PREFIJO = 'ceda-v', AMBITO = new URL(self.registration.scope).pathname;   // cada país es una app en su carpeta
const BASE = ['./', 'index.html', 'app.js', 'fsrs.js', 'textos.js', 'premium.js', 'estilo.css', 'banco.json', 'manifest.webmanifest',
  'fuentes/overpass-latin-400-normal.woff2', 'fuentes/overpass-latin-600-normal.woff2', 'fuentes/overpass-latin-800-normal.woff2', 'fuentes/overpass-mono-latin-400-normal.woff2', 'fuentes/overpass-mono-latin-600-normal.woff2',
  'iconos/icono-192.png', 'iconos/icono-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIJO) && k !== VERSION && (k.endsWith(AMBITO) || !k.includes('/'))).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Solo archivos de la app: las respuestas de cuentas (/cuentas-api/) son personales y no se guardan nunca.
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  // Banco y página: primero la red (preguntas al día), y si no hay conexión, la copia guardada.
  if (url.pathname.endsWith('banco.json') || e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(k => k.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
    return;
  }
  // Imágenes: se guardan la primera vez que se ven, para repasar sin conexión.
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
    if (res.ok && url.pathname.includes('/img/')) { const c = res.clone(); caches.open(VERSION).then(k => k.put(e.request, c)); }
    return res;
  })));
});
