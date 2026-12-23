/* ConteniOS: la app abre aunque no haya conexión. Siempre intenta la red primero (así cada versión nueva llega sola).
   Caché propia («estudio-app-…»), distinta de la de la app Panel. Solo guarda lo de la propia app, nunca datos de Supabase. */
const C = 'estudio-app-0.19.1';
const ASSETS = ['./', 'index.html', 'estilos.css', 'app.js', 'datos.js', 'iconos.js', 'borradores.js', 'config.js', 'tema.js', 'sw-registro.js', 'manifest.webmanifest', 'vendor/supabase-2.45.4.min.js', 'icon-192.png', 'icon.svg', 'favicon-32.png', 'marca/logotipo-claro.svg', 'marca/logotipo-oscuro.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(ASSETS)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('estudio-app-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || caches.match('index.html'))));
});
