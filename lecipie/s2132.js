/* eslint-disable no-restricted-globals */

const APP_PREFIX = 'lecipie-cache';
const CACHE_VERSION = 's4312z32x453sx';
const CACHE_NAME = `${APP_PREFIX}.${CACHE_VERSION}`;
const RUNTIME_CACHE_NAME = `${APP_PREFIX}.runtime.${CACHE_VERSION}`;
const IMAGE_CACHE_NAME = `${APP_PREFIX}.images.${CACHE_VERSION}`;

const FALLBACK_PAGE_URL = '404.html';
const FALLBACK_IMAGE_URL = 'static/images/icon.svg';

const MAX_RUNTIME_ENTRIES = 80;
const MAX_IMAGE_ENTRIES = 120;
const NETWORK_TIMEOUT_MS = 4500;

const ASSETS = [
  'lecipies/reader/viewer.html',
  '404.html',
  'lecipies/reader/manifest.json',
  'w2132.js',
  'lecipies/reader/viewer.html',
  'static/chunks/ss2_chunks-2026.js',
  'static/chunks/sw2_chunks-2026.css',
  'static/chunks/sw3_chunks-fonts.css',
  'static/images/icon.svg'
];

const CACHEABLE_DESTINATIONS = new Set([
  'style',
  'script',
  'worker',
  'font',
  'manifest'
]);

const IMAGE_DESTINATIONS = new Set(['image']);

const IGNORED_PATH_PREFIXES = [
  '/api/',
  '/functions/api/',
  '/sockjs-node',
  '/__webpack_hmr'
];

function isSameOrigin(request) {
  try {
    const url = new URL(request.url);
    return url.origin === self.location.origin;
  } catch {
    return false;
  }
}

function isIgnoredRequest(request) {
  const url = new URL(request.url);
  return IGNORED_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

function normalizeCacheKey(request) {
  const url = new URL(request.url);
  if (url.pathname.match(/\.(png|jpg|jpeg|webp|gif|svg|woff2?|css|js)$/i)) {
    url.search = '';
    return new Request(url.toString(), {
      method: request.method,
      headers: request.headers,
      mode: request.mode,
      credentials: request.credentials,
      redirect: request.redirect
    });
  }
  return request;
}

function fetchWithTimeout(request, timeoutMs = NETWORK_TIMEOUT_MS) {
  if (typeof AbortController === 'undefined') {
    return fetch(request);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  return fetch(request, { signal: controller.signal }).finally(() => {
    clearTimeout(timer);
  });
}

async function precacheAssetsIndividually(cache, assets) {
  const uniqueAssets = [...new Set(assets)];
  const results = await Promise.allSettled(
    uniqueAssets.map(async (asset) => {
      const response = await fetch(asset, { cache: 'no-cache' });
      if (!response.ok) {
        throw new Error(`Failed to fetch ${asset}: ${response.status}`);
      }
      await cache.put(asset, response);
    })
  );

  const failed = results.filter((r) => r.status === 'rejected');
  if (failed.length > 0) {
    console.warn(`[SW] ${failed.length} precache asset(s) failed`, failed);
  }
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) {
    return;
  }
  const excess = keys.length - maxEntries;
  await Promise.all(keys.slice(0, excess).map((req) => cache.delete(req)));
}

async function cleanupOldCaches() {
  const activeCaches = new Set([
    CACHE_NAME,
    RUNTIME_CACHE_NAME,
    IMAGE_CACHE_NAME
  ]);
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key.startsWith(`${APP_PREFIX}.`) && !activeCaches.has(key))
      .map((key) => caches.delete(key))
  );
}

async function notifyClients(payload) {
  const clients = await self.clients.matchAll({
    includeUncontrolled: true,
    type: 'window'
  });
  for (const client of clients) {
    client.postMessage(payload);
  }
}

function isValidCacheableResponse(response) {
  return (
    response &&
    response.status === 200 &&
    (response.type === 'basic' || response.type === 'cors')
  );
}

async function handleNavigationRequest(event) {
  const request = event.request;
  const url = new URL(request.url);
  const isReader = url.pathname.includes('/lecipies/reader/');

  try {
    const networkResponse = await fetchWithTimeout(request, NETWORK_TIMEOUT_MS);
    if (isValidCacheableResponse(networkResponse)) {
      const cache = await caches.open(CACHE_NAME);
      event.waitUntil(cache.put(request, networkResponse.clone()));
    }
    return networkResponse;
  } catch {
    const cachedPage =
      (await caches.match(request)) ||
      (isReader
        ? await caches.match('lecipies/reader/viewer.html')
        : await caches.match('index.html'));
    if (cachedPage) {
      return cachedPage;
    }
    const fallbackPage = await caches.match(FALLBACK_PAGE_URL);
    if (fallbackPage) {
      return fallbackPage;
    }
    return new Response('Offline', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

async function handleStaticAssetRequest(event) {
  const cacheKey = normalizeCacheKey(event.request);
  const cached = await caches.match(cacheKey);

  const networkPromise = fetch(event.request)
    .then(async (response) => {
      if (isValidCacheableResponse(response)) {
        const cache = await caches.open(RUNTIME_CACHE_NAME);
        await cache.put(cacheKey, response.clone());
        await trimCache(RUNTIME_CACHE_NAME, MAX_RUNTIME_ENTRIES);
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(networkPromise);
    return cached;
  }

  const networkResponse = await networkPromise;
  return (
    networkResponse ||
    new Response('Asset unavailable offline', { status: 504 })
  );
}

async function handleImageRequest(event) {
  const cacheKey = normalizeCacheKey(event.request);
  const cached = await caches.match(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(event.request);
    if (isValidCacheableResponse(response)) {
      const cache = await caches.open(IMAGE_CACHE_NAME);
      await cache.put(cacheKey, response.clone());
      await trimCache(IMAGE_CACHE_NAME, MAX_IMAGE_ENTRIES);
    }
    return response;
  } catch {
    return (
      (await caches.match(FALLBACK_IMAGE_URL)) ||
      new Response('', { status: 504 })
    );
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await precacheAssetsIndividually(cache, ASSETS);
      await self.skipWaiting();
      await notifyClients({ type: 'SW_INSTALLED', version: CACHE_VERSION });
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await cleanupOldCaches();
      await self.clients.claim();
      await notifyClients({ type: 'SW_ACTIVATED', version: CACHE_VERSION });
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') {
    return;
  }

  if (!isSameOrigin(request) || isIgnoredRequest(request)) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigationRequest(event));
    return;
  }

  if (IMAGE_DESTINATIONS.has(request.destination)) {
    event.respondWith(handleImageRequest(event));
    return;
  }

  if (CACHEABLE_DESTINATIONS.has(request.destination)) {
    event.respondWith(handleStaticAssetRequest(event));
    return;
  }

  event.respondWith(
    caches.match(request).then(async (cached) => {
      if (cached) {
        return cached;
      }
      const response = await fetch(request);
      if (isValidCacheableResponse(response)) {
        const cache = await caches.open(RUNTIME_CACHE_NAME);
        await cache.put(request, response.clone());
        await trimCache(RUNTIME_CACHE_NAME, MAX_RUNTIME_ENTRIES);
      }
      return response;
    })
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data.type !== 'string') {
    return;
  }

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CLEAR_ALL_CACHES') {
    event.waitUntil(
      (async () => {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
        await notifyClients({ type: 'CACHES_CLEARED' });
      })()
    );
    return;
  }

  if (data.type === 'GET_CACHE_STATS') {
    event.waitUntil(
      (async () => {
        const keys = await caches.keys();
        const stats = await Promise.all(
          keys.map(async (key) => {
            const cache = await caches.open(key);
            const requests = await cache.keys();
            return { name: key, count: requests.length };
          })
        );
        event.ports?.[0]?.postMessage({ stats });
      })()
    );
  }
});