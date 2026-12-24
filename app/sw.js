/* ConteniOS: la app abre al instante con lo guardado y se pone al día detrás (0.20.0).
   Cada versión se guarda ENTERA y aparte («estudio-app-X.Y.Z»): si falta un archivo o alguno no es exactamente el suyo (su
   huella), no se instala y se reintenta más tarde. La nueva espera; la página avisa («Hay una versión nueva · Actualizar») y entonces se cambia todo de golpe.
   Cualquier cambio en app/ pide subir la versión y lanzar herramientas/version.mjs (lo mira pruebas/version_prueba.mjs): si no, no llegaría a nadie.
   Solo guarda lo de la propia app, nunca datos de Supabase. Caché distinta de la de la app Panel. */
const V = '0.22.1', C = 'estudio-app-' + V;
// La huella de cada archivo (la pone herramientas/version.mjs): solo se guarda si es exactamente el de esta versión
const HUELLAS = {
  'index.html': 'a144fc8cb3b3ce7c22c3b575f0cbcd2e',
  'estilos.css': 'c2a01434ca2a40aea2f283f75fe7aecb',
  'app.js': 'f2c064b410e9cfa4dea313a971707191',
  'datos.js': '920a39ef069654474b097038387b095d',
  'borradores.js': '100721c33c2eadb523f513861347a137',
  'memoria.js': '2be49a20ae370b7a3dcf56c2de9edbdb',
  'repintar.js': '79c0051660c41e8056380bd85cfb452b',
  'iconos.js': '99c244e6789ebefc414e11a34fc39e29',
  'config.js': '912bf3b2cbbd5b3359292eda1f94794e',
  'rescate.js': 'e3e886e9c9a3f9f26b0af4bc0728884b',
  'tema.js': '502f0fced504907b74d51bfb7498f5a8',
  'sw-registro.js': 'd0ced73af96540002c62a15fd9be4ebf',
  'conectar.html': '14ff0fd3c938f4c0afd2f67981918972',
  'conectar.js': '157fdc6148f1e6942ca5413f0a498e49',
  'manifest.webmanifest': '656d01917a106ce52e02855e53f35e51',
  'vendor/supabase-2.45.4.min.js': '96277ec00e19df476d7396a8a2586b41',
  'vendor/fuentes/inter-latin.woff2': 'c940764593d0fe5d596be327ca755885',
  'vendor/fuentes/inter-latin-ext.woff2': 'a28eb6d3ccb534ae0c94ca999371df02',
  'icon-192.png': '78c291297660ff7252c97f4f8ad21d8f',
  'icon-512.png': '7c450106f125c5b111a25c8f0361850b',
  'apple-touch-icon.png': '9d1c943fb9270970c9786741b78303d5',
  'icon.svg': '4de24d02fdf304d8bfc867f6df148f96',
  'favicon-32.png': '61f7c5388d6bce70a3ff64907048694d',
  'marca/logotipo-claro.svg': '94161ca081ac9ec7687a7975f4c71afd',
  'marca/logotipo-oscuro.svg': '9b57cbac714cfabffcd493679a9c1c04',
};
const ASSETS = Object.keys(HUELLAS);
const huella = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 16).map(x => x.toString(16).padStart(2, '0')).join('');
self.addEventListener('install', e => e.waitUntil((async () => {
  const todo = await Promise.all(ASSETS.map(async a => {
    const r = await fetch(new Request(`${a}?v=${V}`, { cache: 'reload' })); if (!r.ok) throw new Error(`${a}: ${r.status}`);
    if (await huella(await r.clone().arrayBuffer()) !== HUELLAS[a]) throw new Error(`${a} no es el de la ${V}`);
    return [a, r];
  }));
  const c = await caches.open(C); await Promise.all(todo.map(([a, r]) => c.put(a, r)));
})()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('estudio-app-') && k !== C) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', e => { if (e.data === 'activar') self.skipWaiting(); if (e.data === 'version' && e.ports[0]) e.ports[0].postMessage(V); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), base = new URL(self.registration.scope).pathname;
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(base)) return;
  const a = decodeURIComponent(u.pathname.slice(base.length)) || 'index.html'; if (!ASSETS.includes(a)) return;   // lo demás (la demo, el instalador), de la red
  e.respondWith(caches.open(C).then(c => c.match(a)).then(m => m || fetch(e.request)));
});
