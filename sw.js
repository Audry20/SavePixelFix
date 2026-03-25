/* ============================================================
   sw.js — SafePixelFix v1.1
   Service Worker PWA — Mode hors ligne complet
   Stratégie : Cache First pour les assets statiques,
               Network First pour les ressources dynamiques.
   Auteur : Audry Blaise | Licence : MIT
   ============================================================ */

'use strict';

/* ── Version du cache  ── */
const CACHE_VERSION = 'spf-v1.1';
const CACHE_STATIC  = `${CACHE_VERSION}-static`;
const CACHE_CDN     = `${CACHE_VERSION}-cdn`;

/* ── Assets à pré-cacher (shell de l'app) ── */
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './script.js',
  './i18n.js',
  './manifest.json',
  // Icons (à créer si pas encore présents)
  './icons/icon-192.png',
  './icons/icon-512.png',
];

/* ── Assets CDN à cacher à la demande ── */
const CDN_ORIGINS = [
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com',
  'https://cdn.jsdelivr.net',
];


/* ════════════════════════════════════════════════════════════
   INSTALLATION — Pré-cacher les assets statiques
   ════════════════════════════════════════════════════════════ */
self.addEventListener('install', event => {
  console.info('[SafePixelFix SW] Installation…');

  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_STATIC);

      // Cacher chaque asset séparément pour éviter qu'un
      // seul échec bloque toute l'installation
      await Promise.allSettled(
        PRECACHE_ASSETS.map(url =>
          cache.add(url).catch(err =>
            console.warn(`[SW] Échec mise en cache de ${url}:`, err)
          )
        )
      );

      console.info('[SafePixelFix SW] Assets pré-cachés.');

      // Activation immédiate sans attendre les onglets existants
      self.skipWaiting();
    })()
  );
});


/* ════════════════════════════════════════════════════════════
   ACTIVATION — Nettoyer les anciens caches
   ════════════════════════════════════════════════════════════ */
self.addEventListener('activate', event => {
  console.info('[SafePixelFix SW] Activation…');

  event.waitUntil(
    (async () => {
      // Supprimer les caches obsolètes
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter(name => name.startsWith('spf-') && name !== CACHE_STATIC && name !== CACHE_CDN)
          .map(name => {
            console.info(`[SW] Suppression ancien cache : ${name}`);
            return caches.delete(name);
          })
      );

      // Prendre le contrôle de toutes les pages immédiatement
      await clients.claim();

      console.info('[SafePixelFix SW] Activé et en contrôle.');
    })()
  );
});


/* ════════════════════════════════════════════════════════════
   FETCH — Interception des requêtes réseau
   ════════════════════════════════════════════════════════════ */
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Ignorer les requêtes non-GET et les requêtes Chrome extensions
  if (request.method !== 'GET') return;
  if (!request.url.startsWith('http')) return;
  if (url.pathname.startsWith('/pagead/')) return; // AdSense — jamais cacher

  /* ── Ressources CDN : Cache First ── */
  if (CDN_ORIGINS.some(origin => url.origin === origin || request.url.startsWith(origin))) {
    event.respondWith(cacheFirstStrategy(request, CACHE_CDN));
    return;
  }

  /* ── Assets du même domaine : Stale-While-Revalidate ── */
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(request, CACHE_STATIC));
    return;
  }
});


/* ════════════════════════════════════════════════════════════
   STRATÉGIES DE CACHE
   ════════════════════════════════════════════════════════════ */

/**
 * Cache First : Retourne le cache si disponible, sinon réseau.
 * Idéal pour les polices et librairies CDN immuables.
 * @param {Request} request
 * @param {string} cacheName
 * @returns {Promise<Response>}
 */
async function cacheFirstStrategy(request, cacheName) {
  const cache    = await caches.open(cacheName);
  const cached   = await cache.match(request);

  if (cached) return cached;

  try {
    const response = await fetch(request);
    // Ne cacher que les réponses valides
    if (response && response.status === 200 && response.type !== 'error') {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    console.warn('[SW] Réseau indisponible pour :', request.url);
    return new Response('Ressource non disponible hors ligne.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain' },
    });
  }
}

/**
 * Stale-While-Revalidate : Retourne le cache immédiatement,
 * met à jour le cache en arrière-plan.
 * Idéal pour les assets de l'application.
 * @param {Request} request
 * @param {string} cacheName
 * @returns {Promise<Response>}
 */
async function staleWhileRevalidate(request, cacheName) {
  const cache  = await caches.open(cacheName);
  const cached = await cache.match(request);

  // Lancer la mise à jour réseau en parallèle (sans bloquer)
  const networkFetch = fetch(request).then(response => {
    if (response && response.status === 200) {
      cache.put(request, response.clone());
    }
    return response;
  }).catch(() => null);

  // Retourner immédiatement le cache si disponible
  if (cached) return cached;

  // Sinon attendre la réponse réseau
  const networkResponse = await networkFetch;
  if (networkResponse) return networkResponse;

  // Fallback ultime : page hors ligne
  return offlineFallback(request);
}

/**
 * Retourne une réponse de secours quand tout échoue.
 * @param {Request} request
 * @returns {Response}
 */
async function offlineFallback(request) {
  const url = new URL(request.url);

  // Si c'est une page HTML, retourner index.html depuis le cache
  if (request.headers.get('Accept') && request.headers.get('Accept').includes('text/html')) {
    const cache    = await caches.open(CACHE_STATIC);
    const fallback = await cache.match('./index.html');
    if (fallback) return fallback;
  }

  return new Response(
    JSON.stringify({ error: 'offline', url: url.pathname }),
    {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}


/* ════════════════════════════════════════════════════════════
   MESSAGE — Communication avec le client
   ════════════════════════════════════════════════════════════ */
self.addEventListener('message', event => {
  if (!event.data) return;

  switch (event.data.type) {

    /* Forcer la mise à jour immédiate */
    case 'SKIP_WAITING':
      self.skipWaiting();
      break;

    /* Version du SW demandée par le client */
    case 'GET_VERSION':
      event.source && event.source.postMessage({
        type: 'VERSION',
        version: CACHE_VERSION,
      });
      break;

    /* Vider le cache (utile pour le debug) */
    case 'CLEAR_CACHE':
      caches.keys().then(keys =>
        Promise.all(keys.map(k => caches.delete(k)))
      ).then(() => {
        event.source && event.source.postMessage({ type: 'CACHE_CLEARED' });
      });
      break;

    default:
      break;
  }
});
