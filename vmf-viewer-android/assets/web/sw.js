// Offline cache for the web version. Network first (so fixes arrive at once), cache when offline.
const VERSION = 'v1.19.7-1';
const FILES = ['./index.html', './about.html', './about-en.html', './app.js', './vmf.js', './bsp.js', './terrain.js', './mdl.js', './anim.js', './phy.js', './movement.js', './viewmodel.js', './support.js', './fog.js', './rope.js', './lights.js', './ambient.js', './colorcorrect.js', './crosshair.js', './pushaway.js', './envmap.js', './games.js', './propphysics.js', './hits.js', './marks.js', './exposure.js', './sunshadow.js', './cannon.min.js', './weapons.js', './guns.js', './projectiles.js', './tumble.js', './flame.js', './pcf.js', './particles.js', './impacts.js', './fxdraw.js', './gunhud.js', './csguns.js', './cshud.js', './csfloor.js', './csgrenades.js', './standin.js', './ragdoll.js', './goguns.js', './goui.js', './godata.js', './csdata.js', './goweapons.js', './footsteps.js', './music.js', './changelog.js', './changelog-en.js', './i18n.js', './lzma.js', './flac.js', './bloom.js', './gputime.js', './fastdraw.js', './arrange.js', './vpk.js', './entities.js', './worker.js', './steamfs.js', './steam.js', './steamproto.js', './fzstd.js', './hosted.js',
  './three.module.min.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png', './title/bg_jump_destination_v2.webp', './title/bg_sp_a1_intro1.webp', './title/bg_c1a0.webp', './title/bg_jump_inimica.webp', './title/bg_pl_badwater.webp', './title/bg_cs_office.webp', './title/bg_cs_office_near.webp', './title/oswald-300.woff2', './title/oswald-700.woff2', './title/jbmono-600.woff2', './title/music.m4a'];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the HTTP cache, so a new version never precaches stale files
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(FILES.map((f) =>
    fetch(new Request(f, { cache: 'reload' })).then((r) => (r.ok ? c.put(f, r) : null))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const nav = req.mode === 'navigate';
  const fromCache = () => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (nav ? caches.match('./index.html') : undefined));
  const net = fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return res;
  });
  // fall back to the cache when offline, or when the network is slower than 4 s
  const slow = new Promise((r) => setTimeout(r, 4000)).then(fromCache);
  e.respondWith(Promise.race([net.catch(fromCache), slow.then((hit) => hit || net)])
    .then((res) => res || net));
});
