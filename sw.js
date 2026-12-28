// Muumimukit: appi aukeaa ja tunnistaa mukit myös ilman verkkoa.
// Sivun tiedostot haetaan verkosta ensin (uusi versio heti käyttöön), isot tunnistustiedostot (?v=) välimuistista ensin.
// Sama osoite on yhteinen muiden sivujen kanssa, joten vain omat välimuistit (muumimukit-) siivotaan.
const KUORI = 'muumimukit-kuori-1', ISOT = 'muumimukit-isot';
const TIEDOSTOT = ['./', 'index.html', 'tyyli.css', 'sovellus.js', 'myynnit.js', 'tunnistus.js', 'tunnistin.js', 'tyolainen.js', 'vertailija.js', 'luettelo.json', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(KUORI).then(c => c.addAll(TIEDOSTOT)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n.startsWith('muumimukit-') && n !== KUORI && n !== ISOT).map(n => caches.delete(n))))
  .then(() => self.clients.claim())));

async function isoTiedosto(e, u) {
  const c = await caches.open(ISOT), osuma = await c.match(e.request.url);
  if (osuma) return osuma;
  const r = await fetch(e.request.url);
  if (r.ok) {
    const kopio = r.clone();   // tallennus taustalla, jotta sivu näkee latauksen etenevän
    e.waitUntil(c.keys().then(k => Promise.all(k.filter(x => new URL(x.url).pathname === u.pathname).map(x => c.delete(x)))).then(() => c.put(e.request.url, kopio)).catch(() => {}));
  }
  return r;
}
async function verkkoEnsin(req) {
  try {
    const r = await fetch(req);
    if (r.ok) { const k = r.clone(); caches.open(KUORI).then(c => c.put(req, k)).catch(() => {}); }
    return r;
  } catch (e) {
    const v = await caches.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' && await caches.match('./'));
    if (v) return v; throw e;
  }
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    return e.respondWith(caches.open(KUORI).then(async c => await c.match(e.request) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  }
  if (u.origin !== self.location.origin) return;
  e.respondWith(/\/(opencv\.js|tunnisteet\.bin)$/.test(u.pathname) && u.search ? isoTiedosto(e, u) : verkkoEnsin(e.request));
});
