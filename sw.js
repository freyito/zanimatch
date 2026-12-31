'use strict';
// Garde tout le jeu sur le téléphone pour y jouer hors ligne. VERSION est remplie par mobile/build.sh.
const VERSION = '96f2637cfd2a', CACHE = 'zanimatch-' + VERSION;
const FILES = ['./', 'index.html', 'data.js', 'rules.js', 'sound.js', 'game.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));

// D'autres sites peuvent partager le même domaine : ne supprimer que nos anciennes versions.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('zanimatch-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});
