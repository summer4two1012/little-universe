// Little Universe · Service Worker
// 缓存应用外壳，让 PWA 在离线时至少能打开基础界面（数据仍在本机 localStorage / 内存中）。

const CACHE_NAME = 'little-universe-shell-v1.7.0';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/store.js',
  './js/ui.js',
  './js/views.js',
  './js/data/presets.js',
  './js/pages/home.js',
  './js/pages/library.js',
  './js/pages/journal.js',
  './js/pages/discover.js',
  './js/pages/ai.js',
  './js/pages/yearbook.js',
  './js/pages/insights.js',
  './js/pages/pick.js',
  './js/features/content.js',
  './js/features/importer.js',
  './js/features/settings.js',
  './js/features/cloud.js',
  './js/features/local-search.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './posters/BladeRunner.jpg',
  './posters/Cube.jpg',
  './posters/GrandBudapest.jpg',
  './posters/LustCaution.jpg',
  './posters/Memento.jpg',
  './posters/RedLantern.jpg',
  './posters/Requiem.jpg',
  './posters/SomeLikeItHot.jpg',
  './posters/Whiplash.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
      .catch((err) => {
        console.warn('[LU sw] install cache failed:', err);
      })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 第三方请求（例如用户自配的大模型接口）不缓存

  // 云端数据快照：永远走网络（不缓存，避免读到旧数据）；离线时才回退到已有缓存
  if (url.pathname.endsWith('/data/live.json')) {
    event.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }

  // 页面导航：网络优先，离线时回退到缓存的 index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./')))
    );
    return;
  }

  // 静态资源：缓存优先，未命中再走网络并回填
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => hit);
    })
  );
});
