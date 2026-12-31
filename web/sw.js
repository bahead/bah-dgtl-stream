// Приложение открывается без сети: оболочка из памяти, сведения — свежие, а без связи последние виденные.
const SHELL = 'shell-0e4c64d422be', DATA = 'data-1', PICS = 'pics-1', FILES = ["./","index.html","app.css","core.js","ui.js","watch.js","tv-ui.js","files.js","stream-sync.js","Manrope.ttf","wordmark.js","equalizer.js","fx.js","liquid.js","coral.js","tv.js","tv-live.js","tv-solo.js","people-live.js","people-live.css","hls.light.min.js","tv-logos/1tv.svg","tv-logos/2x2.svg","tv-logos/5tv.svg","tv-logos/ctc.webp","tv-logos/dom.svg","tv-logos/friday.svg","tv-logos/iz.svg","tv-logos/karusel.webp","tv-logos/m24.svg","tv-logos/match.svg","tv-logos/mir.webp","tv-logos/muz.webp","tv-logos/ntv.svg","tv-logos/otr.svg","tv-logos/r1.svg","tv-logos/r24.svg","tv-logos/ren.svg","tv-logos/rk.svg","tv-logos/spas.webp","tv-logos/subbota.webp","tv-logos/tnt.webp","tv-logos/tnt4.webp","tv-logos/tv3.svg","tv-logos/tvc.svg","tv-logos/zvezda.svg","icon-180.png","icon-192.png","icon-512.png","icon-mask.png","config.js","icons.js","manifest.webmanifest"];
self.addEventListener('install', (e) => e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('shell-') && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
const trim = async (name, max) => { const c = await caches.open(name), ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - max))) await c.delete(k); };
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.includes('/sync/')) return;
  if (u.href.startsWith(self.registration.scope)) { e.respondWith(caches.match(e.request, { ignoreSearch: true, cacheName: SHELL }).then((r) => r || fetch(e.request))); return; }
  if (u.hostname === 'image.tmdb.org') {
    e.respondWith(caches.open(PICS).then(async (c) => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok || r.type === 'opaque') { c.put(e.request, r.clone()); if (Math.random() < 0.05) void trim(PICS, 500); } return r; }));
    return;
  }
  if (u.pathname.includes('/tmdb/') || u.hostname === 'www.wikidata.org') {
    e.respondWith(caches.open(DATA).then(async (c) => { try { const r = await fetch(e.request); if (r.ok) { c.put(e.request, r.clone()); if (Math.random() < 0.05) void trim(DATA, 300); } return r; } catch (x) { const hit = await c.match(e.request); if (hit) return hit; throw x; } }));
  }
});
