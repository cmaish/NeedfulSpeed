// Offline support: precache the whole game, then serve cache-first.
const VERSION = 'needful-speed-v18';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './vendor/three.module.min.js',
  './js/main.js',
  './js/world.js',
  './js/garage.js', './js/gfx.js', './js/options.js',
  './js/nature.js',
  './js/ambient.js',
  './js/themes.js', './js/themes2.js', './js/themes3.js', './js/courses.js',
  './js/props.js', './js/modes.js',
  './js/post.js',
  './js/vehicles.js', './js/vehicles2.js', './js/rears.js', './js/drawn.js', './js/drawpad.js', './js/cups.js', './js/silly.js', './js/dressup.js', './js/stunts.js', './js/crazy.js', './js/podium.js', './js/polish.js',
  './js/particles.js',
  './js/audio.js',
  './js/textures.js',
  './js/geo.js',
  './js/util.js',
  './img/meadow.jpg', './img/beach.jpg', './img/dino.jpg', './img/candy.jpg',
  './img/toys.jpg', './img/sea.jpg', './img/snow.jpg', './img/space.jpg', './img/city.jpg', './img/canyon.jpg', './img/spooky.jpg', './img/clouds.jpg',
  './fonts/fredoka-600.woff2',
  './fonts/fredoka-700.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    })
  );
});
