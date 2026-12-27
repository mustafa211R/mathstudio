// Generated into dist/sw.js at build time (see pwa/plugin.ts).
const CORE_CACHE = 'ms-core-__VERSION__';
const PACK_CACHE = 'ms-packs';
const CORE = __CORE__;
const PACK_KEYS = __PACK_KEYS__; // path -> path?v=hash

const abs = p => new URL(p, self.registration.scope).href;
const packs = new Map(Object.entries(PACK_KEYS).map(([p, k]) => [abs(p), abs(k)]));

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CORE_CACHE).then(c => c.addAll(CORE.map(p => new Request(abs(p), { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('ms-core-') && name !== CORE_CACHE) await caches.delete(name);
    // Drop model files that a newer version replaced.
    const wanted = new Set(packs.values());
    const pack = await caches.open(PACK_CACHE);
    for (const req of await pack.keys()) if (!wanted.has(req.url)) await pack.delete(req);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  url.search = '';
  url.hash = '';
  e.respondWith((async () => {
    const key = packs.get(url.href);
    if (key) {
      const pack = await caches.open(PACK_CACHE);
      const hit = await pack.match(key);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.status === 200) e.waitUntil(pack.put(key, res.clone()).catch(() => undefined));
      return res;
    }
    const core = await caches.open(CORE_CACHE);
    const href = url.href === self.registration.scope ? abs('index.html') : url.href;
    const hit = await core.match(href, { ignoreVary: true });
    if (hit) return hit;
    try {
      return await fetch(e.request);
    } catch (err) {
      if (e.request.mode === 'navigate') return (await core.match(abs('index.html'))) ?? Response.error();
      throw err;
    }
  })());
});
