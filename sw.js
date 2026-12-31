/* Service worker: cache the app shell so the home-screen app opens instantly. */
'use strict';

var VERSION = '1.0.0';
var CACHE_NAME = 'gptlang-shell-v' + VERSION;
var SHELL = [
  './',
  './index.html',
  './styles.css',
  './core.js',
  './app.js',
  './prompts.js',
  './vendor/marked.min.js',
  './vendor/purify.min.js',
  './manifest.webmanifest',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(SHELL);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf('gptlang-shell-') === 0 && key !== CACHE_NAME) {
          return caches.delete(key);
        }
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (cached) {
      if (cached) return cached;

      return fetch(req).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy);
          }).catch(function () {});
        }
        return response;
      }).catch(function () {
        if (req.mode === 'navigate') {
          return caches.match('./index.html', { ignoreSearch: true }).then(function (fallback) {
            if (fallback) return fallback;
            throw new Error('offline');
          });
        }
        throw new Error('offline');
      });
    })
  );
});
