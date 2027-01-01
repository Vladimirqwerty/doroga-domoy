/* Офлайн-обвязка PWA: кэшируем оболочку игры.
   Стратегия — network-first: онлайн всегда свежая версия, офлайн работает из кэша. */
const CACHE = 'zs-v53';
const ASSETS = [
  './',
  './index.html',
  './game.js',
  './art.js',
  './story.js',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/gold.png',   // Э5: монета (иконка золота) в HUD/торговле
  './img/px/props.png', './img/px/walls.png', './img/px/furnace.png', './img/px/bench.png', './img/px/hero_walk.png',   // ГФ1: пиксельная хижина (Anokolisa/CraftPix free)
  './img/px/world/floors.png', './img/px/world/water.png', './img/px/world/rocks.png', './img/px/world/veg.png',   // ГФ2: пиксельный мир
  './img/px/world/tree02.png', './img/px/world/tree03.png', './img/px/world/burned1.png', './img/px/world/burned2.png',
  './img/px/world/broken1.png', './img/px/world/broken2.png', './img/px/world/moss1.png', './img/px/world/moss2.png',
  './img/px/car_red.png', './img/px/car_wreck_red.png', './img/px/hit_tree.png',   // ГФ7/ГФ8: машина, остов, дерево удара (TopDown Vehicles, CC BY 4.0 @MinZiin_)
  './img/px/world/trees.png', './img/px/lazarus_walk.png', './img/px/lazarus_sit.png', './img/px/lazarus_down.png',   // ГФ8: деревья и Лазарев (CraftPix base, перекраска)
  './img/px/lamp.png', './img/px/pack.png', './img/px/boots.png', './img/px/rug.png',   // ГФ8.10/.11: декор хижины (наши попиксельные спрайты)
  './img/px/krosh.png', './img/px/zombie_walker.png', './img/px/zombie_runner.png', './img/px/zombie_brute.png',   // ГФ8.14: Крош и заражённые (наши листы формата героя)
  './img/px/zombie_spitter.png', './img/px/zombie_tank.png', './img/px/zombie_raider.png',
  './img/px/world/crate.png', './img/px/world/medbox.png', './img/px/world/rubble.png', './img/px/world/wreckpile.png',   // ГФ8.15: ресурсы (наши попиксельные спрайты)
  './img/px/world/rock1.png', './img/px/world/rock2.png', './img/px/world/rock3.png',
  './img/px/world/rock4.png', './img/px/world/rock5.png',   // ГФ11: +2 валуна
  './img/px/world/machine-forge.png', './img/px/world/machine-recycler.png', './img/px/world/machine-power_st.png', './img/px/world/machine-battery.png', './img/px/world/machine-turret.png',   // ГФ11: станки
  './img/px/world/hut.png', './img/px/world/medpost.png',   // ГФ9: пиксельные дома
  './img/px/world/lab.png', './img/px/zombie_walker2.png', './img/px/zombie_walker3.png', './img/px/zombie_runner2.png', './img/px/zombie_runner3.png',   // GF10
  './img/px/loot_axe.png', './img/px/loot_club.png', './img/px/loot_machete.png', './img/px/loot_medkit.png',   // ГФ8.17: спрайты лута (craftpix даунскейл)
  './img/px/loot_pistol.png', './img/px/loot_rifle.png', './img/px/loot_vest.png', './img/px/loot_trinket.png',
  './img/px/survivor.png', './img/px/trader.png',   // ГФ12: пиксельные дикие/спасённые/торговец
  './sfx/engine.mp3',
  './sfx/rain.mp3',
  './sfx/crash.mp3',
  './sfx/LICENSE.txt'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(ASSETS.map(u => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(e.request).then(hit => hit || caches.match('./index.html')))
  );
});
