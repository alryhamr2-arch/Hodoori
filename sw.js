const CACHE_NAME = 'hodoori-shell-v87';
const RUNTIME_CACHE = 'hodoori-runtime-assets-v1';
const APP_FILES = ['./', './index.html', './manifest.webmanifest', './icon.svg', './privacy.html', './firebase-applet-config.json'];
const FIREBASE_MODULES = [
  'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js',
  'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js',
  'https://www.gstatic.com/firebasejs/11.4.0/firebase-functions.js'
];
const TRUSTED_STATIC_HOSTS = new Set([
  'www.gstatic.com',
  'gstatic.com',
  'cdnjs.cloudflare.com',
  'unpkg.com',
  'cdn.jsdelivr.net'
]);

async function cacheFirebaseModuleGraph(moduleUrl, cache, visited = new Set()) {
  if (visited.has(moduleUrl)) return;
  visited.add(moduleUrl);
  try {
    const response = await fetch(moduleUrl, { mode: 'cors' });
    if (!response.ok) return;
    await cache.put(moduleUrl, response.clone());
    const source = await response.text();
    const imports = source.matchAll(/(?:\\bfrom\\s*|\\bimport\\s*)["']([^"']+)["']/g);
    for (const match of imports) {
      const dependency = new URL(match[1], moduleUrl);
      if (dependency.hostname === 'www.gstatic.com' && dependency.pathname.endsWith('.js')) {
        await cacheFirebaseModuleGraph(dependency.href, cache, visited);
      }
    }
  } catch (error) {
    // A failed optional dependency must not prevent the app shell from installing.
  }
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_FILES))
      .then(async () => {
        const runtime = await caches.open(RUNTIME_CACHE);
        await Promise.allSettled(FIREBASE_MODULES.map(url => cacheFirebaseModuleGraph(url, runtime)));
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== CACHE_NAME && key !== RUNTIME_CACHE).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Cache only the static libraries needed to open the previously saved student
  // card and QR while offline. Firestore/Auth API traffic is deliberately excluded.
  if (url.origin !== self.location.origin && TRUSTED_STATIC_HOSTS.has(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open(RUNTIME_CACHE);
      try {
        const response = await fetch(request);
        if (response && (response.ok || response.type === 'opaque')) {
          await cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        const cached = await cache.match(request);
        if (cached) return cached;
        throw error;
      }
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    const isPrivacyPage = url.pathname.endsWith('/privacy.html');
    const fallbackFile = isPrivacyPage ? './privacy.html' : './index.html';
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(fallbackFile, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then(cached => cached || caches.match(fallbackFile)))
    );
    return;
  }

  event.respondWith(
    fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    }).catch(() => caches.match(request).then(cached => cached || caches.match(request)))
  );
});
