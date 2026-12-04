/* sw.js — service worker template (references/pwa.md → "Service worker").
 * Serve it from the site ROOT (/sw.js) so it controls every page.
 * Edit the CONFIG block only; the strategies below follow the table in pwa.md:
 *   navigations  → network first (timeout) → cached page → offline page
 *   static files → cache first (precached shell)
 *   images       → stale-while-revalidate, capped
 *   API GET      → network first → cached copy (header X-From-Cache: 1)
 *   non-GET      → never touched (always the network)
 *   NEVER_CACHE  → always the network (login, logout, payment, exports…)
 */

/* ============ CONFIG ============ */
const VERSION = 'v1';                       // bump on every deploy that changes PRECACHE
const OFFLINE_URL = '/offline.html';
const PRECACHE = [                          // the app shell only, not every page
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  // '/css/app.css', '/js/app.js', '/fonts/brand.woff2',
];
const NAV_TIMEOUT_MS = 4000;                // slow network → show the cached page instead of waiting
const IMAGE_MAX_ENTRIES = 60;
const API_MATCH = /\/api\//;                // JSON endpoints that may be shown offline (GET only)
const NEVER_CACHE = [/\/(login|logout|masuk|keluar|signin|signout|auth)\b/i, /\/(checkout|payment|bayar)\b/i, /\/export\b/i];
/* ================================ */

const SHELL = `shell-${VERSION}`;
const PAGES = `pages-${VERSION}`;
const IMAGES = `images-${VERSION}`;
const API = `api-${VERSION}`;
const OURS = [SHELL, PAGES, IMAGES, API];

self.addEventListener('install', (event) => {
  // Precache one by one so a single missing file doesn't break installation.
  event.waitUntil(caches.open(SHELL).then((c) => Promise.all(PRECACHE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => null)))));
  // No skipWaiting() here: the page asks the user first (pwa.js → "Versi baru tersedia").
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => /^(shell|pages|images|api)-/.test(k) && !OURS.includes(k)).map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') self.skipWaiting();
  if (type === 'CLEAR_CACHES') {
    // Logout on a shared device: drop pages and API data, keep the shell.
    event.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(API), caches.delete(IMAGES)]));
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;                                   // writes always go to the network
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                    // third parties: browser default
  if (NEVER_CACHE.some((re) => re.test(url.pathname))) return;

  if (req.mode === 'navigate') return event.respondWith(navigation(event));
  if (API_MATCH.test(url.pathname)) return event.respondWith(networkFirst(req, API));
  if (req.destination === 'image') return event.respondWith(staleWhileRevalidate(req, IMAGES, IMAGE_MAX_ENTRIES));
  if (['style', 'script', 'font', 'manifest'].includes(req.destination)) return event.respondWith(cacheFirst(req, SHELL));
});

async function navigation(event) {
  const req = event.request;
  try {
    const preload = event.preloadResponse ? await event.preloadResponse : null;
    const res = preload || await withTimeout(fetch(req), NAV_TIMEOUT_MS);
    if (res && res.ok && !res.redirected) (await caches.open(PAGES)).put(req, res.clone());
    return res;
  } catch (e) {
    const cached = await caches.match(req, { ignoreSearch: true });
    return cached || (await caches.match(OFFLINE_URL)) || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

async function networkFirst(req, cacheName) {
  try {
    const res = await fetch(req);
    if (res.ok) (await caches.open(cacheName)).put(req, res.clone());
    return res;
  } catch (e) {
    const cached = await caches.match(req);
    if (!cached) throw e;
    // Mark old data so the page can say "Data terakhir …".
    const headers = new Headers(cached.headers);
    headers.set('X-From-Cache', '1');
    return new Response(await cached.blob(), { status: cached.status, statusText: cached.statusText, headers });
  }
}

async function cacheFirst(req, cacheName) {
  const cached = await caches.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok) (await caches.open(cacheName)).put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req, cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  const update = fetch(req).then(async (res) => {
    if (res.ok) { await cache.put(req, res.clone()); trim(cache, maxEntries); }
    return res;
  }).catch(() => cached);
  return cached || update;
}

async function trim(cache, maxEntries) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - maxEntries; i++) await cache.delete(keys[i]);
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then((r) => { clearTimeout(t); resolve(r); }, (e) => { clearTimeout(t); reject(e); });
  });
}
