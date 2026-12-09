/* English A1 service worker — scope /english-a1/
   Pages and the app shell: network-first, so a new build appears on the first
   open; the cache is the offline fallback. Audio: cache-first. Icons and the
   manifest: served from cache and refreshed in the background. */
var VERSION = 'a1-v5';
var SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
var NET_TIMEOUT = 3000;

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

function fromCache(request) {
  return caches.open(VERSION).then(function (cache) {
    return cache.match(request, { ignoreSearch: true }).then(function (hit) {
      return hit || null;
    });
  });
}

function store(request, response) {
  if (!response || response.status !== 200 || response.type !== 'basic') return response;
  var copy = response.clone();
  caches.open(VERSION).then(function (cache) { cache.put(request, copy); }).catch(function () {});
  return response;
}

/* network first, with the cached copy as the fallback when the network is slow or gone */
function networkFirst(request, fallbackKey) {
  var timer = null;
  var slow = new Promise(function (resolve) { timer = setTimeout(function () { resolve(null); }, NET_TIMEOUT); });
  var live = fetch(request).then(function (r) {
    clearTimeout(timer);
    return store(request, r);
  }).catch(function () { clearTimeout(timer); return null; });
  return Promise.race([live, slow]).then(function (res) {
    if (res && res.status === 200) return res;
    return fromCache(fallbackKey || request).then(function (hit) {
      if (hit) return withHitHeader(hit);
      return live.then(function (r2) {
        return r2 || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      });
    });
  });
}

/* cache first, then network (audio: big files that never change) */
function cacheFirst(request) {
  return fromCache(request).then(function (hit) {
    if (hit) return withHitHeader(hit);
    return fetch(request).then(function (r) { return store(request, r); }).catch(function () {
      return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    });
  });
}

/* cache first, refresh in the background (icons, manifest) */
function staleWhileRevalidate(request) {
  return fromCache(request).then(function (hit) {
    fetch(request).then(function (r) { store(request, r); }).catch(function () {});
    if (hit) return withHitHeader(hit);
    return fetch(request).then(function (r) { return store(request, r); }).catch(function () {
      return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/english-a1/') !== 0) return;

  if (request.mode === 'navigate' || /\.html?$/i.test(url.pathname) || url.pathname === '/english-a1/') {
    event.respondWith(networkFirst(request, './index.html'));
    return;
  }
  if (/\.mp3$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  event.respondWith(staleWhileRevalidate(request));
});
