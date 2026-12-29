/* Mukin tunnistus puhelimessa: lataa tunnistetiedot, pitää taustasäikeet ja vertaa kuvaa kaikkiin mukeihin.
   Kuvaa ei lähetetä mihinkään eikä tallenneta. */
(function (g) {
  const RAJA = 14, OPENCV = '4.12.0';
  const tavut = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const base64 = a => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
  const osoitteet = versio => ['tunnisteet.bin?v=' + versio, 'opencv.js?v=' + OPENCV];
  let kaynnistys = null, tyo = null, vertailijat = [], odottaa = null, jono = Promise.resolve();
  const opitut = new Map(), viralliset = new Map();   // opetuksen id → kohde; kohde → sen kuva, joka on jo vertailussa

  async function hae(osoite, edistyy) {
    const r = await fetch(osoite); if (!r.ok) throw new Error('Tunnistustietoja ei saatu ladattua.');
    if (!r.body) return r.arrayBuffer();
    const lukija = r.body.getReader(), palat = [];
    for (;;) { const { done, value } = await lukija.read(); if (done) break; palat.push(value); edistyy?.(value.length); }
    return new Blob(palat).arrayBuffer();
  }
  /* Isot tiedostot valmiiksi välimuistiin (service worker), jotta kamera aukeaa nopeasti ja toimii ilman verkkoa. */
  async function esilataa(versio) {
    if (kaynnistys || !('caches' in g) || !navigator.serviceWorker?.controller) return;
    for (const o of osoitteet(versio)) if (!await caches.match(o)) await fetch(o).then(r => r.blob());
  }

  function kaynnista(luettelo, edistyy) {
    return kaynnistys ||= (async () => {
      let ladattu = 0; const lisaa = n => { ladattu += n; edistyy?.(ladattu / 1e6); };
      const [bin] = await Promise.all(osoitteet(luettelo.versio).map(o => hae(o, lisaa)));
      const maara = Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)), osat = Array.from({ length: maara }, () => []);
      let a = 0;
      luettelo.mukit.forEach((m, j) => {
        const d = new Uint32Array(bin.slice(a, a + 32 * m.k)), p = Float32Array.from(new Uint16Array(bin.slice(a + 32 * m.k, a + 36 * m.k)), x => x / 10);
        a += 36 * m.k; osat[j % maara].push({ i: 't:' + m.t, n: m.k, d, p });
      });
      if (a !== bin.byteLength) throw new Error('Tunnistustiedot ovat eri versiota kuin luettelo. Päivitä sivu.');
      vertailijat = osat.map(mukit => { const w = new Worker('vertailija.js'); w.postMessage({ mukit }); return w; });
      tyo = new Worker('tyolainen.js?v=' + OPENCV);
      await new Promise((ok, ei) => {
        tyo.onerror = () => { const e = new Error('Tunnistus ei käynnistynyt.'); ei(e); odottaa?.ei(e); };
        tyo.onmessage = ({ data: v }) => {
          if (v.tyyppi === 'valmis') return ok();
          if (v.tyyppi === 'virhe') { const e = new Error(v.viesti); ei(e); odottaa?.ei(e); } else odottaa?.ok(v);
        };
      });
    })().catch(e => { tyo?.terminate(); vertailijat.forEach(w => w.terminate()); tyo = null; vertailijat = []; opitut.clear(); viralliset.clear(); kaynnistys = null; throw e; });
  }

  /* Opetetut tunnisteet: [{id, kohde, p, d}] base64-muodossa. Vain muutokset siirretään säikeille. */
  function asetaOpetetut(lista) {
    if (!vertailijat.length) return;
    const uudet = new Set(lista.map(o => o.id));
    for (const id of [...opitut.keys()]) if (!uudet.has(id)) { vertailijat.forEach(w => w.postMessage({ unohda: 'o:' + id })); opitut.delete(id); }
    for (const o of lista) {
      if (opitut.has(o.id)) continue;
      const d = new Uint32Array(tavut(o.d).buffer), p = Float32Array.from(new Uint16Array(tavut(o.p).buffer), x => x / 10);
      vertailijat[opitut.size % vertailijat.length].postMessage({ mukit: [{ i: 'o:' + o.id, n: d.length / 8, d, p }] }); opitut.set(o.id, o.kohde);
    }
  }

  /* Omien astioiden viralliset kuvat tunnisteiksi: [{kohde, kuva}]. Näin myös listalta tuotu kulho tunnistuu, vaikka sitä ei ole koskaan kuvattu. */
  function asetaKuvat(lista) {
    if (!vertailijat.length) return;
    jono = jono.catch(() => {}).then(async () => {
      const uudet = new Map(lista.map(x => [x.kohde, x.kuva]));
      for (const [k, kuva] of [...viralliset]) if (uudet.get(k) !== kuva) {   // poistettu tai kuva vaihdettu
        vertailijat.forEach(w => w.postMessage({ unohda: 'k:' + k })); viralliset.delete(k); }
      for (const { kohde, kuva } of lista) {
        if (viralliset.has(kohde)) continue;
        const q = await kuvadata(kuva).then(piirteet).catch(() => null); if (!q || q.n < 60) continue;
        vertailijat[viralliset.size % vertailijat.length].postMessage({ mukit: [{ i: 'k:' + kohde, n: q.n, d: q.d, p: q.p }] }); viralliset.set(kohde, kuva);
      }
    });
  }
  async function kuvadata(osoite) {
    const i = new Image(); i.src = osoite; await i.decode(); const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = i.naturalWidth; c.height = i.naturalHeight;
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height);
  }
  const piirteet = kuva => new Promise((ok, ei) => { odottaa = { ok, ei }; tyo.postMessage({ kuva }, [kuva.data.buffer]); });

  /* Minkä mukien ja omien astioiden piirros valmiissa kuvassa on? Kaikki rajan ylittävät: opetettu oma kulho saa niin paljon pisteitä, että muki jäisi muuten pois. */
  const kuviot = osoite => jono = jono.catch(() => {}).then(async () => (await tunnistaYksi(await kuvadata(osoite))).rajanYli);

  const kysy = (w, v) => new Promise((ok, ei) => { w.onmessage = e => ok(e.data); w.onerror = ei; w.postMessage(v); });
  async function tunnistaYksi(kuva) {
    const q = await piirteet(kuva);
    const osat = (await Promise.all(vertailijat.map(w => kysy(w, { n: q.n, d: q.d, p: q.p })))).flat(), kohteet = new Map();
    for (const x of osat) {
      const opetus = x.i[0] === 'o' ? x.i.slice(2) : '', kohde = opetus ? opitut.get(opetus) : x.i[0] === 'k' ? x.i.slice(2) : x.i, v = kohteet.get(kohde);
      if (kohde && (!v || x.p > v.p)) kohteet.set(kohde, { kohde, p: x.p, opetus });
    }
    const tulos = [...kohteet.values()].sort((a, b) => b.p - a.p), paras = tulos[0]?.p || 0;
    return { osumat: tulos.filter(x => x.p >= Math.max(RAJA, paras * 0.3)).slice(0, 4), rajanYli: tulos.filter(x => x.p >= RAJA).map(x => x.kohde), paras, q };
  }
  /* Yrittää kolmella rajauksella. teeKuva(osuus) palauttaa ImageDatan. */
  function tunnista(teeKuva) {
    return jono = jono.catch(() => {}).then(async () => {
      let eka = null, t = null;
      for (const osuus of [1, 0.65, 0.9]) { t = await tunnistaYksi(await teeKuva(osuus)); eka ||= t; if (t.osumat.length) break; }
      const k = Tunnistin.keskiosa(eka.q, eka.q.w, eka.q.h), n = Math.min(k.n, 1100);
      const opetus = n < 150 ? null : { p: base64(Uint16Array.from(k.p.subarray(0, 2 * n), x => Math.round(x * 10))), d: base64(k.d.subarray(0, 8 * n)) };
      return { osumat: t.osumat, paras: t.paras, opetus };
    });
  }

  /* Mukin nimi Google-haun otsikoista: otsikossa pitää olla kaikki nimen sanat; harvinaisemmat sanat ja oikea vuosi painavat enemmän. */
  function nimeaOtsikoista(otsikot, mukit) {
    const sanat = s => (s.normalize('NFC').toLowerCase().match(/[a-zåäö]+|(?:19|20)\d\d/g) || []).map(w => w.replace('liila', 'lila'));
    const n = mukit.map(m => ({ kohde: m.kohde, q: new Set(sanat(m.nimi)), v: new Set(String(m.vuodet).match(/(?:19|20)\d\d/g) || []) })), pisteet = new Map();
    otsikot.forEach((t, r) => {
      const w = new Set(sanat(t));
      for (const m of n) if (m.q.size && [...m.q].every(a => w.has(a))) pisteet.set(m.kohde, (pisteet.get(m.kohde) || 0) + (1 + 0.4 * m.q.size + ([...m.v].some(a => w.has(a)) ? 0.7 : 0)) / (1 + r * 0.08));
    });
    return [...pisteet].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);
  }
  /* Voivatko samannimiset astiat olla sama versio? "2014–2022" ja "2023–" eivät, tuntematon vuosi voi olla mikä vain. Pieni ero on kirjaustavasta. */
  function samatVuodet(x, y) {
    const [p, q] = [x, y].map(v => { const n = (String(v || '').match(/(?:19|20)\d\d/g) || []).map(Number); return n.length ? { a: Math.min(...n), b: /\d\s*[-–]\s*$/.test(v) ? Infinity : Math.max(...n) } : null; });
    if (!p || !q) return true;
    if (p.b === Infinity && q.b === Infinity) return Math.abs(p.a - q.a) <= 1;
    const yhteisia = Math.min(p.b, q.b) - Math.max(p.a, q.a) + 1; return yhteisia > 0 && 2 * yhteisia >= Math.min(p.b - p.a, q.b - q.a) + 1;
  }
  /* Ilmoituksen otsikosta ehdotus nimeksi: "Moomin Arabia Rakkaus kulho 15 cm 2020-2022 | Sokos" → { nimi: 'Rakkaus', vuodet: '2020–2022' } */
  const TURHAT = new Set('moomin moomins muumi muumit arabia arabian finland iittala muki mukit mug muumimuki kulho kulhot kulhoa muumikulho bowl lautanen muumilautanen plate purkki purnukka muumipurkki jar cm l dl ml kpl uusi käytetty tarralla tarra muumimukit rahaksi mukify verkkokauppa verkkokauppa.com'.split(' '));
  /* muut = saman haun muiden osumien otsikot: viivalla erotettu osa, jota ei ole missään muussa otsikossa, on kaupan nimi. */
  function nimiOtsikosta(otsikko, muut = []) {
    const t = String(otsikko).normalize('NFC').split(/ [|·] /)[0].replace(/\.{3}|…/g, ' '), v = /(?<!\d)((?:19|20)\d\d)(?:\s*([-–])\s*((?:19|20)\d\d)?)?(?!\d)/.exec(t);
    const paljas = x => x.toLowerCase().replace(/^-+|-+$/g, ''), toiset = muut.filter(x => x !== otsikko).map(x => String(x).normalize('NFC').toLowerCase());
    let osat = t.replace(v ? v[0] : '', ' ').split(/ [-–—+] /).map(o => o.replace(/[()[\],;:"”*]/g, ' ').split(/\s+/).filter(x => /[a-zåäö0-9]/i.test(x) && !TURHAT.has(paljas(x)) && !/^\d+([.,x]\d+)*(cm|l|dl|ml)?$/i.test(x))).filter(o => o.length);
    const tutut = osat.filter(o => o.some(x => toiset.some(y => y.includes(paljas(x))))); if (tutut.length) osat = tutut;
    const nimi = osat.flat().join(' ').replace(/^x | x$/gi, '').slice(0, 80);   // "Fazer x Moomin" → "Fazer"
    return { nimi: nimi.charAt(0).toUpperCase() + nimi.slice(1), vuodet: v ? v[1] + (v[2] ? '–' + (v[3] || '') : '') : '' };
  }
  g.Tunnistus = { esilataa, kaynnista, asetaOpetetut, asetaKuvat, tunnista, kuviot, nimeaOtsikoista, nimiOtsikosta, samatVuodet };
})(typeof self !== 'undefined' ? self : globalThis);
if (typeof module !== 'undefined') module.exports = globalThis.Tunnistus;
