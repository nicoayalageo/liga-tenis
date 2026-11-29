// Service worker de la aplicación instalable.
// Estrategia "red primero": cada archivo propio se pide siempre al servidor (revalidando, sin fiarse de
// la copia del navegador) y se guarda; la copia guardada solo se usa si no hay conexión. Así una
// publicación nueva se ve de inmediato y la app abre aunque el teléfono esté sin señal.
// Los datos de la liga (Firebase) y las fuentes no pasan por aquí.

const CACHE = 'liga-tenis-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const claves = await caches.keys();
    await Promise.all(claves.filter((c) => c !== CACHE).map((c) => caches.delete(c)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const resp = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
      if (resp.redirected) return fetch(req);
      if (resp.ok) {
        const copia = resp.clone();
        event.waitUntil(caches.open(CACHE).then((c) => c.put(url.origin + url.pathname, copia)));
      }
      return resp;
    } catch (e) {
      const guardada = await caches.match(url.origin + url.pathname);
      if (guardada) return guardada;
      throw e;
    }
  })());
});
