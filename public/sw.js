/* Service worker shell Navi — P0.1
   - Precache guna cache:'reload' supaya index.html lama (GitHub Pages max-age=600)
     tidak mengisi cache baharu dengan nama aset ber-hash yang salah.
   - Install atomik: jika satu aset gagal, cache baharu dipadam dan install gagal.
   - Activate: cache lama dipadam hanya selepas cache baharu lengkap.
   - Navigasi: network-first dengan timeout 3 s, fallback cache.
   - Aset ber-hash: cache-first (immutable); aset lain: network-first. */
const CACHE = 'navi-shell-v1';
const PRECACHE = ['./', './manifest.webmanifest'];
const NAV_TIMEOUT_MS = 3000;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        await cache.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })));
      } catch (err) {
        await caches.delete(CACHE);
        throw err;
      }
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key === CACHE || !key.startsWith('navi-shell-')) continue;
        await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NAV_TIMEOUT_MS)),
    ]);
    if (res.ok) void cache.put('./', res.clone());
    return res;
  } catch {
    const hit = await cache.match('./');
    if (hit) return hit;
    const fallback = await caches.match(req);
    if (fallback) return fallback;
    throw new Error('offline dan tiada shell dalam cache');
  }
}

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;

  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  // PMTiles dibaca terus dari OPFS; manifest/region tidak melalui SW.
  if (u.pathname.includes('/regions/')) return;

  const isHashed = /\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|png|jpg|svg)$/.test(u.pathname);
  if (isHashed) {
    e.respondWith(
      caches.match(r).then(
        (hit) =>
          hit ||
          fetch(r).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(r, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  if (r.mode === 'navigate') {
    e.respondWith(networkFirst(r));
    return;
  }

  e.respondWith(
    fetch(r)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(r, copy));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(r);
        if (hit) return hit;
        throw new Error('offline');
      }),
  );
});
