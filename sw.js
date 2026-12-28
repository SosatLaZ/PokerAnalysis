// Seule l’interface est mise en cache. Les mains et les images restent hors du cache.
const cle = 'poker-interface-v1';
const fichiers = [
  './', './app.webmanifest', './web/icon-192.png', './web/icon-512.png',
  './web/app.js',
  './web/ecran.js',
  './web/sessions.js',
  './src/analyse/styles.js',
  './src/analyse/twister.js',
  './web/twister-direct.js',
  './web/eventail.js',
  './web/calibrage.js',
  './web/indices.js',
  './web/lecture-v1.css',
  './web/lecture-v1.js',
  './web/apprentissage.js',
  './web/journal.js',
  './src/analyse/tendances.js',
  './web/poker-master.js',
  './web/hybride.js',
  './web/installation.js',
  './web/memoire.js',
  './web/ui.js',
  './src/index.js',
  './src/analyse/adversaires.js',
  './src/analyse/ecran.js',
  './src/analyse/memoire.js',
  './src/analyse/rythme.js',
  './src/jeu/bots.js',
  './src/moteur/aleatoire.js',
  './src/moteur/cartes.js',
  './src/moteur/classement.js',
  './src/moteur/classes.js',
  './src/moteur/equite.js',
  './src/moteur/evaluateur.js',
  './src/moteur/format.js',
  './src/moteur/ranges.js',
  './src/strategie/bot.js',
  './src/strategie/decision.js',
  './src/strategie/lecture.js',
  './src/strategie/profils.js',
  './src/strategie/ranges-adverses.js',
].map(f => new URL(f, self.location).href);

self.addEventListener('install', e => e.waitUntil(caches.open(cle).then(c => c.addAll(fichiers))));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  url.hash = '';
  if (e.request.method !== 'GET' || !fichiers.includes(url.href)) return;
  e.respondWith((async () => {
    const cache = await caches.open(cle);
    try {
      const r = await fetch(e.request);
      if (r.ok) await cache.put(url.href, r.clone());
      return r;
    } catch {
      return (await cache.match(url.href)) || Response.error();
    }
  })());
});
