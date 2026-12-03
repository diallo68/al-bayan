/* Al-Bayān service worker — generated at build time by vite.config.ts (do not edit dist/sw.js).
 *
 * - App shell (HTML, JS, CSS, icons): precached, so the app opens without a connection.
 * - Quran texts (alquran.cloud, QuranEnc): network first, cached copy when offline.
 * - Fonts (Google Fonts): served from cache, refreshed in the background.
 * - Recitations (EveryAyah): cached the first time they are played (or prepared on demand),
 *   and served with HTTP range support so that <audio> works offline, Safari included.
 */
const VERSION = 'b91c791b93';
const BASE = '/al-bayan/'; // '/' or '/al-bayan/' when served from a sub-folder
const PRECACHE = ["/al-bayan/","/al-bayan/index.html","/al-bayan/manifest.webmanifest","/al-bayan/icon.svg","/al-bayan/icon-192.png","/al-bayan/icon-512.png","/al-bayan/icon-maskable-512.png","/al-bayan/apple-touch-icon.png","/al-bayan/assets/index-DwBydRz0.css","/al-bayan/assets/index-Dl42yUjH.js"];
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Amiri+Quran&family=Amiri:ital,wght@0,400;0,700;1,400&family=Cormorant+Garamond:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Scheherazade+New:wght@400;700&display=swap";
const SHELL = `albayan-shell-${VERSION}`;
const RUNTIME = 'albayan-runtime-v1';
const AUDIO = 'albayan-audio-v1';
const AUDIO_MAX_ENTRIES = 1500;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(PRECACHE))
      .then(() => cacheFonts().catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

/** The Arabic fonts are what make the Quran readable: store the stylesheet and its font files. */
async function cacheFonts() {
  if (!FONT_CSS) return;
  const cache = await caches.open(RUNTIME);
  const res = await fetch(FONT_CSS);
  if (!res.ok) return;
  const css = await res.clone().text();
  await cache.put(FONT_CSS, res);
  const urls = Array.from(new Set(css.match(/https:\/\/fonts\.gstatic\.com\/[^)'"]+/g) || []));
  await Promise.all(
    urls.map((u) =>
      fetch(u)
        .then((r) => (r.ok ? cache.put(u, r) : undefined))
        .catch(() => undefined)
    )
  );
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('albayan-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') {
      event.respondWith(networkFirst(req, SHELL, `${BASE}index.html`));
    } else if (PRECACHE.includes(url.pathname) || url.pathname.startsWith(`${BASE}assets/`)) {
      // Only the built files: anything else (e.g. a dev server on the same port) goes to the network.
      event.respondWith(cacheFirst(req, SHELL));
    }
    return;
  }
  if (url.hostname === 'everyayah.com') {
    event.respondWith(audio(req));
    return;
  }
  if (url.hostname === 'api.alquran.cloud' || url.hostname === 'quranenc.com') {
    event.respondWith(networkFirst(req, RUNTIME));
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(req, RUNTIME));
  }
});

async function networkFirst(req, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(fallbackUrl && req.mode === 'navigate' ? fallbackUrl : req, res.clone());
    return res;
  } catch (e) {
    const hit = (await cache.match(req)) || (fallbackUrl && (await caches.match(fallbackUrl)));
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(req, cacheName) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) (await caches.open(cacheName)).put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  const update = fetch(req)
    .then((res) => {
      if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
      return res;
    })
    .catch(() => hit);
  return hit || update;
}

async function audio(req) {
  const key = req.url.split('?')[0];
  const cache = await caches.open(AUDIO);
  let res = await cache.match(key);
  if (!res) {
    try {
      // Always fetch the whole file (no Range) so it can be stored and sliced later.
      res = await fetch(key, { mode: 'cors', credentials: 'omit' });
    } catch {
      return new Response('', { status: 503, statusText: 'Hors ligne' });
    }
    if (res.ok) {
      await cache.put(key, res.clone());
      trimAudio(cache);
    }
  }
  const range = req.headers.get('range');
  if (!range || !res.ok) return res;
  const buf = await res.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range);
  let start = m && m[1] ? Number(m[1]) : 0;
  let end = m && m[2] ? Number(m[2]) : buf.byteLength - 1;
  if (m && !m[1] && m[2]) {
    start = Math.max(0, buf.byteLength - Number(m[2]));
    end = buf.byteLength - 1;
  }
  end = Math.min(end, buf.byteLength - 1);
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

async function trimAudio(cache) {
  const keys = await cache.keys();
  if (keys.length <= AUDIO_MAX_ENTRIES) return;
  for (const k of keys.slice(0, keys.length - AUDIO_MAX_ENTRIES)) await cache.delete(k);
}
