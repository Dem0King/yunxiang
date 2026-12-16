// 云祥家具城 Service Worker v4.0.1
const CACHE_VERSION = 'v4.0.1';
const STATIC_CACHE = `yunxiang-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `yunxiang-runtime-${CACHE_VERSION}`;
const MAX_RUNTIME_ENTRIES = 60;

const PRECACHE_URLS = [
  './',
  './index.html',
  './admin.html',
  './category.html',
  './manifest.json',
  './css/tokens.css',
  './css/store.css',
  './css/admin.css',
  './js/config.js',
  './js/storage.js',
  './js/qrcode.js',
  './js/pwa.js',
  './js/store.js',
  './js/admin.js',
  './images/icon-192.png',
  './images/icon-512.png',
  './images/apple-touch-icon.png',
  './images/grain.webp',
  './images/hero-ambience.webp',
  './images/hero-ambience-sm.webp'
];

async function trimCache(cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxItems) {
    await Promise.all(keys.slice(0, keys.length - maxItems).map(k => cache.delete(k)));
  }
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(cache => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(names => {
      return Promise.all(
        names
          .filter(name => name !== STATIC_CACHE && name !== RUNTIME_CACHE)
          .map(name => caches.delete(name))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.hostname === 'api.github.com') return;
  if (url.origin !== self.location.origin) return;

  // HTML、JSON、CSS、JS：网络优先，更新同步写入当前缓存，断网回退缓存
  if (
    request.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.json') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.js')
  ) {
    event.respondWith(
      fetch(request)
        .then(res => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(STATIC_CACHE).then(c => c.put(request, clone));
          }
          return res;
        })
        .catch(() =>
          caches.match(request).then(cached => cached || caches.match('./index.html'))
        )
    );
    return;
  }

  // 图片与图标资源：缓存优先并后台刷新，同时控制缓存条目上限
  event.respondWith(
    caches.open(RUNTIME_CACHE).then(cache =>
      cache.match(request).then(cached => {
        const networkFetch = fetch(request)
          .then(res => {
            if (res && res.ok) {
              cache.put(request, res.clone()).then(() => trimCache(RUNTIME_CACHE, MAX_RUNTIME_ENTRIES));
            }
            return res;
          })
          .catch(() => cached || caches.match(request));
        return cached || networkFetch || caches.match(request);
      })
    )
  );
});
