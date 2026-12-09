/* English A1 service worker — scope /english-a1/
   Cache-first for the app shell, icons and audio; network refresh in the
   background for the shell so a new build lands on the next visit. */
var VERSION = 'a1-v4';
var SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) {
      return cache.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function withHitHeader(res) {
  var headers = new Headers(res.headers);
  headers.set('X-A1-Cache', 'hit');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: headers });
}

function cached(request) {
  return caches.open(VERSION).then(function (cache) {
    return cache.match(request, { ignoreSearch: true }).then(function (hit) {
      return hit ? withHitHeader(hit) : null;
    });
  });
}

function store(request, response) {
  if (!response || response.status !== 200 || response.type !== 'basic') return response;
  var copy = response.clone();
  caches.open(VERSION).then(function (cache) { cache.put(request, copy); }).catch(function () {});
  return response;
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/english-a1/') !== 0) return;

  event.respondWith(
    cached(request).then(function (hit) {
      if (hit) {
        /* refresh the shell in the background; audio and icons stay as cached */
        if (!/\.(mp3|png)$/i.test(url.pathname)) {
          fetch(request).then(function (r) { store(request, r); }).catch(function () {});
        }
        return hit;
      }
      return fetch(request).then(function (r) { return store(request, r); }).catch(function () {
        if (request.mode === 'navigate') {
          return caches.open(VERSION).then(function (cache) {
            return cache.match('./index.html').then(function (shell) {
              if (shell) return withHitHeader(shell);
              return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
            });
          });
        }
        return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      });
    })
  );
});
