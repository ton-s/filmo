// Service worker Filmo : application disponible hors ligne + cache des données TMDB.
const VERSION = 'filmo-v1.0.0';
const SHELL_CACHE = `${VERSION}-shell`;
const API_CACHE = `${VERSION}-api`;
const RUNTIME_CACHE = `${VERSION}-runtime`;

const SHELL = [
  './',
  'index.html',
  'config.js',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/archive.js',
  'js/dom.js',
  'js/icons.js',
  'js/iptv.js',
  'js/overlay.js',
  'js/player.js',
  'js/spatial.js',
  'js/store.js',
  'js/tmdb.js',
  'js/ui.js',
  'js/views/browse.js',
  'js/views/detail.js',
  'js/views/free-detail.js',
  'js/views/free.js',
  'js/views/home.js',
  'js/views/live.js',
  'js/views/mylist.js',
  'js/views/search.js',
  'js/views/settings.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const c = await caches.open(cacheName);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Pages : réseau d'abord, puis l'application en cache (hors ligne).
  if (req.mode === 'navigate' && url.origin === location.origin) {
    e.respondWith(fetch(req).catch(() => caches.match('index.html', { ignoreSearch: true })));
    return;
  }

  // Fichiers de l'application : cache puis mise à jour en arrière-plan.
  if (url.origin === location.origin) {
    if (req.headers.has('range')) return;
    e.respondWith(
      caches.match(req, { ignoreSearch: true }).then((hit) => {
        const net = fetch(req)
          .then((res) => {
            if (res.ok && res.type === 'basic') {
              const copy = res.clone();
              const name = SHELL.some((p) => url.pathname.endsWith(p.replace('./', '/'))) ? SHELL_CACHE : RUNTIME_CACHE;
              caches.open(name).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(() => hit);
        return hit || net;
      }),
    );
    return;
  }

  // API TMDB : réseau d'abord, cache en secours (navigation hors ligne).
  if (url.hostname === 'api.themoviedb.org') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(API_CACHE).then((c) => c.put(req, copy).then(() => trim(API_CACHE, 300)));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || Response.error())),
    );
  }
  // Tout le reste (images, flux vidéo, playlists) passe directement au réseau
  // et profite du cache HTTP du navigateur.
});
