/* Muumimukit: kokoelman selaus, haku, mukin tunnistus kameralla ja lisääminen.
   Tiedot tulevat rajapinnasta (apps-script/) linkin henkilökohtaisella koodilla. Puhelimessa on kopio, joten appi toimii myös ilman verkkoa. */
'use strict';
{
const RAJAPINTA = 'https://script.google.com/macros/s/AKfycbwuGqH3fh10W-zE6UZ5Gg3LaFWKgqeVlFarC2QT-hLVn4gNkYf3AAprS4A_XeYEZEdujw/exec';   // Apps Scriptin käyttöönotto "Muumimukit"
const API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? '/mock-api' : RAJAPINTA;
const LUETTELO = 'https://www.muumimukit.com/', KAUPPA = 'https://muumimukitrahaksi.fi/?post_type=product&s=', TORI = 'https://www.tori.fi/recommerce/forsale/search?q=';
const KUNNOT = ['', 'Uusi', 'Erinomainen', 'Hyvä', 'Käytetty', 'Viallinen'], TYYPIT = { muki: 'Muki', kulho: 'Kulho', lautanen: 'Lautanen', purkki: 'Purkki', muu: 'Muu astia' };
/* Kokoelman sivut. Haku, kamera ja lisääminen koskevat aina avoinna olevaa sivua. */
const OSASTOT = {
  muki: { nimi: 'Mukit', muki: 'muki', mukia: 'mukia', mukin: 'mukin', mukiin: 'mukiin', mukeista: 'mukeista', mukeissa: 'Mukeissa', tori: 'muumimuki', uusi: 'muki' },
  kulho: { nimi: 'Kulhot', muki: 'kulho', mukia: 'kulhoa', mukin: 'kulhon', mukiin: 'kulhoon', mukeista: 'kulhoista', mukeissa: 'Kulhoissa', tori: 'muumikulho', uusi: 'kulho' },
  muu: { nimi: 'Muut astiat', muki: 'astia', mukia: 'astiaa', mukin: 'astian', mukiin: 'astiaan', mukeista: 'muista astioista', mukeissa: 'Muissa astioissa', tori: 'muumi', uusi: 'purkki' }
};
const osasto = e => e.tyyppi === 'muki' || e.tyyppi === 'kulho' ? e.tyyppi : 'muu', isoksi = s => s.charAt(0).toUpperCase() + s.slice(1);
/* Saman piirroksen versiot: mistä oikean erottaa */
const VIHJEET = { 'merituuli-platina-2023': 'Hevosenkengässä ja airossa on platinaa' };
const $ = id => document.getElementById(id);

/* ---------- Pienet apurit ---------- */
function h(tagi, o = {}, ...sisalto) {
  const e = document.createElement(tagi);
  for (const [k, v] of Object.entries(o)) {
    if (v === null || v === undefined || v === false || k === 'value' || k === 'checked') continue;
    if (typeof v === 'function') e.addEventListener(k.slice(2), v); else e.setAttribute(k === 'luokka' ? 'class' : k, v === true ? '' : v);
  }
  e.append(...sisalto.flat(3).filter(x => x !== null && x !== undefined && x !== false));
  if ('value' in o) e.value = o.value ?? ''; if ('checked' in o) e.checked = !!o.checked;
  return e;
}
function kuvake(n, luokka = 'i') { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); s.setAttribute('class', luokka); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + n); s.append(u); return s; }
const muisti = { lue(k) { try { return JSON.parse(localStorage.getItem('muumimukit-' + k)); } catch { return null; } }, kirjoita(k, v) { try { localStorage.setItem('muumimukit-' + k, JSON.stringify(v)); } catch {} } };
const nro = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0').replace('.', ',');
const vali = (a, b) => { [a, b] = [Math.round(a), Math.round(b)]; return (a && a !== b ? nro(a) + '\u2060–\u2060' : '') + nro(b) + '\u00a0€'; };
const hintaTeksti = e => e.arvioMax ? vali(e.arvioMin, e.arvioMax) : '';
const paiva = s => { const [v, k, p] = String(s).slice(0, 10).split('-'); return `${+p}.${+k}.${v}`; };
const lukuna = s => { const n = parseFloat(String(s).replace(/\s/g, '').replace(',', '.')); return n > 0 ? n : 0; };
const puhdas = s => String(s || '').normalize('NFC').toLowerCase().replace(/[^a-zåäö0-9,]+/g, ' ').trim();
const vert = new Intl.Collator('fi', { numeric: true }).compare;
let ilmoitusAika = 0;
function ilmoita(t) { const i = $('ilmoitus'); i.textContent = t; i.classList.add('nakyy'); clearTimeout(ilmoitusAika); ilmoitusAika = setTimeout(() => i.classList.remove('nakyy'), 3500); }

/* ---------- Puhelimen oma tallennus (kuvat, opetukset, haetut tiedot) ---------- */
const kanta = (() => {
  let db = null;
  const auki = () => db ||= new Promise((ok, ei) => { const r = indexedDB.open('muumimukit', 1); r.onupgradeneeded = () => ['kuvat', 'opetetut', 'tiedot'].forEach(n => r.result.createObjectStore(n)); r.onsuccess = () => ok(r.result); r.onerror = () => ei(r.error); });
  const tee = (nimi, tila, f) => auki().then(d => new Promise((ok, ei) => { const t = d.transaction(nimi, tila), r = f(t.objectStore(nimi)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => ei(t.error); }));
  return {
    kaikki: async n => { try { const [k, v] = await Promise.all([tee(n, 'readonly', s => s.getAllKeys()), tee(n, 'readonly', s => s.getAll())]); return new Map(k.map((x, i) => [x, v[i]])); } catch { return new Map(); } },
    vie: (n, parit) => tee(n, 'readwrite', s => { parit.forEach(([k, v]) => s.put(v, k)); }).catch(() => {}),
    poista: (n, avaimet) => tee(n, 'readwrite', s => { avaimet.forEach(k => s.delete(k)); }).catch(() => {})
  };
})();

/* ---------- Tila ja rajapinta ---------- */
const hashKoodi = () => (/^#([\w-]{4,80})$/.exec(location.hash) || [])[1];
const koodi = hashKoodi() || muisti.lue('koodi') || '';
if (koodi) muisti.kirjoita('koodi', koodi);
let data = null, luettelo = { versio: '', mukit: [] }, tunnuksella = new Map(), kuvat = new Map(), opetetut = new Map(), tiedot = new Map(), haettu = 0, yhteys = true;

async function kutsu(toiminto, p = {}, aikaraja = 45000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), aikaraja); let v;
  try { v = await (await fetch(API, { method: 'POST', body: JSON.stringify({ toiminto, koodi, ...p }), signal: c.signal })).json(); }
  catch { throw Object.assign(new Error('Ei yhteyttä. Yritä uudelleen, kun verkko toimii.'), { yhteys: true }); } finally { clearTimeout(t); }
  if (!v.ok) throw Object.assign(new Error(v.virhe || 'Toiminto ei onnistunut.'), { koodi: v.koodi });
  if (v.esineet) otaData(v);
  return v;
}
function otaData(v) {
  data = { kuka: v.kuka, toinen: v.toinen, esineet: v.esineet, opetetut: v.opetetut, arvo: v.arvo, google: v.google }; haettu = Date.now(); yhteys = true; myynnitMukeittain = null;
  muisti.kirjoita('data', { koodi, data }); taydenna();
}
/* Hakee puuttuvat kuvat ja opetukset taustalla. */
let taydennys = null, uudestaan = false;
function taydenna() {
  if (taydennys) { uudestaan = true; return taydennys; }
  return taydennys = (async () => {
    const puuttuu = [...new Set(data.esineet.map(e => e.kuva).filter(k => k && !kuvat.has(k)))];
    for (let i = 0; i < puuttuu.length; i += 40) {
      const v = await kutsu('kuvat', { avaimet: puuttuu.slice(i, i + 40) }), parit = Object.entries(v.kuvat); if (!parit.length) break;
      parit.forEach(([k, d]) => { kuvat.set(k, d); document.querySelectorAll(`[data-kuva="${CSS.escape(k)}"]`).forEach(x => x.replaceWith(kuvaElementti({ kuva: k }))); }); await kanta.vie('kuvat', parit);
    }
    const idt = new Set(data.opetetut.map(o => o.id)), vanhat = [...opetetut.keys()].filter(k => !idt.has(k)), uudet = [...idt].filter(k => !opetetut.has(k));
    if (vanhat.length) { vanhat.forEach(k => opetetut.delete(k)); await kanta.poista('opetetut', vanhat); }
    for (let i = 0; i < uudet.length; i += 40) { const v = await kutsu('opetetut', { idt: uudet.slice(i, i + 40) }); v.opetetut.forEach(o => opetetut.set(o.id, o)); await kanta.vie('opetetut', v.opetetut.map(o => [o.id, o])); }
    asetaOpetukset();
  })().catch(() => {}).finally(() => { taydennys = null; if (uudestaan) { uudestaan = false; taydenna(); } });
}
/* Huuto.netissä myydyt mukit: rajapinta kerää ne kerran viikossa, puhelimessa on kopio. */
let myynnit = muisti.lue('myydyt') || { haettu: '', l: [] }, myynnitMukeittain = null, piirraHinnat = null;
async function haeMyynnit() {
  if (myynnit.haettu && Date.now() - new Date(myynnit.haettu.replace(' ', 'T')) < 7 * 864e5) return;
  try { const v = await kutsu('myydyt', {}, 120000); myynnit = { haettu: v.haettu, l: v.myydyt }; } catch { return; }
  muisti.kirjoita('myydyt', myynnit); myynnitMukeittain = null;
  if (piirraHinnat?.elossa() && !document.activeElement?.matches('input')) piirraHinnat.piirra();
}
/* k = luettelon tunnus tai tunnuksettoman esineen id */
function myydyt(k) {
  myynnitMukeittain ||= Myynnit.ryhmittele(myynnit.l, [...luettelo.mukit.map(m => ({ k: m.t, tunnus: m.t, nimet: [m.n], vuodet: m.v })), ...data.esineet.filter(e => !e.tunnus && e.tyyppi === 'muki').map(e => ({ k: e.id, tunnus: '', nimet: [e.nimi], vuodet: e.vuodet }))]);
  return myynnitMukeittain.get(k) || [];
}
async function paivita() {
  try { await kutsu('lataa'); } catch (e) { if (e.koodi) return vaaraKoodi(); yhteys = false; if (!data) return eiYhteytta(); }
  if (nyt().n === 'kokoelma') piirraKokoelma();
}

/* ---------- Mukien tiedot ---------- */
const esine = id => data.esineet.find(e => e.id === id);
/* Kamera etsii vain avoinna olevan sivun astioita: samaa piirrosta on sekä mukeissa että kulhoissa. */
const asetaOpetukset = () => {
  Tunnistus.asetaOpetetut([...opetetut.values()].filter(o => { const e = o.kohde[0] === 'e' ? esine(o.kohde.slice(2)) : { tyyppi: 'muki' }; return e && osasto(e) === valinnat.osasto; }));
  Tunnistus.asetaKuvat(data.esineet.filter(e => osasto(e) === valinnat.osasto && !(e.tyyppi === 'muki' && e.tunnus) && kuvat.has(e.kuva)).map(e => ({ kohde: 'e:' + e.id, kuva: kuvat.get(e.kuva) })));   // luettelon mukeista on jo tunnisteet
};
/* Onko samanniminen astia jo kokoelmassa? */
const tiivis = s => puhdas(s).replace(/[ ,]/g, ''), samannimiset = (nimi, tyyppi) => tiivis(nimi) ? data.esineet.filter(e => e.tyyppi === tyyppi && tiivis(e.nimi) === tiivis(nimi)) : [];
/* Kulhon ja muun astian vuodet samannimisistä mukeista: [{ n, v }], eri vuodet kerran. */
const perusnimi = s => s.replace(/ 0,4 ?l\b|\s*\(.*?\)/g, ''), samaVersio = (e, vuodet) => Tunnistus.samatVuodet(e.vuodet, vuodet);
function mukitNimella(nimi) { const a = puhdas(nimi); return a.length < 3 ? [] : luettelo.mukit.filter(m => { const b = puhdas(perusnimi(m.n)); return m.v && (b === a || b.startsWith(a + ' ')); }); }
const vuodetMukeista = nimi => [...new Map(mukitNimella(nimi).map(m => [m.v, m])).values()];
/* Samalla nimellä on tehty eri kuvioita eri vuosina (Muumipappa 2014–2022 ja 2023–). Vuosista tiedetään, mikä luettelon mukeista vastaa astiaa. */
function versio(nimi, vuodet) {
  const l = mukitNimella(nimi), monta = new Set(l.map(m => m.v)).size > 1, alku = v => /\d{4}/.exec(v)?.[0], o = vuodet ? l.filter(m => Tunnistus.samatVuodet(m.v, vuodet)) : monta ? [] : l;
  return { monta, malli: o.find(m => alku(m.v) === alku(vuodet)) || o[0] };
}
/* Sarja luettelosta. Muumin päivän mukit nimestä, jotta seuraavien vuosien mukit menevät oikeaan paikkaan. */
const sarja = e => /muumin ?päivä/i.test(e.nimi) ? 'paiva' : tunnuksella.get(e.tunnus)?.s || 'muu';
/* Tunnistuksen kohde ('t:<luettelon tunnus>' tai 'e:<esineen id>') → nimi, vuodet ja onko se omassa kokoelmassa. */
function kohde(k) {
  if (k[0] === 'e') { const e = esine(k.slice(2)); return e && { k, nimi: e.nimi, vuodet: e.vuodet, tunnus: e.tunnus, oma: e }; }
  const t = k.slice(2), m = tunnuksella.get(t), omat = data.esineet.filter(e => e.tunnus === t), oma = omat.find(e => !e.lahja) || omat[0];
  if (!m && !oma) return null;
  return { k, tunnus: t, nimi: oma?.nimi || m.n, vuodet: oma?.vuodet || m.v, oma };
}
function kuvaElementti(e, luokka) {
  const d = e.data || kuvat.get(e.kuva);
  if (d) return h('img', { src: d, alt: '', decoding: 'async', luokka });
  const s = kuvake(e.tyyppi && e.tyyppi !== 'muki' ? 'astia' : 'muki', 'tyhja'); if (e.kuva) s.dataset.kuva = e.kuva; return s;
}
/* Viralliset tiedot yhdestä luettelon mukista: hinta-arvio ja kuva. Muistetaan puhelimessa kuukauden. */
const haut = new Map();
function haeTiedot(tunnus) {
  const v = tiedot.get(tunnus); if (v && Date.now() - v.aika < 30 * 864e5) return Promise.resolve(v);
  if (!haut.has(tunnus)) haut.set(tunnus, (async () => {
    const { tiedot: t } = await kutsu('tiedot', { tunnus }); t.kuva = t.kuvadata ? await pienenna(t.kuvadata).catch(() => '') : ''; delete t.kuvadata; t.aika = Date.now();
    tiedot.set(tunnus, t); await kanta.vie('tiedot', [[tunnus, t]]); return t;
  })().finally(() => haut.delete(tunnus)));
  return haut.get(tunnus);
}
/* Astian kuvan valinta Googlen kuvahausta. Samalla nimellä haetaan vain kerran. alku = valmis kuva, heti = hae heti, valittu = kutsutaan käyttäjän valinnasta.
   Ilmoituksen otsikko ei kerro, mitä kuvassa on: siinä voi olla kulhon pohja, sisäpuoli tai muki. Siksi kuva on varma vain, jos siinä on oikean mukin piirros
   tai se on tuotekuva sivulta. Jos nimellä on monta versiota, haetaan luettelon tarkemmalla nimellä. */
const kuvahaut = new Map();
function haeKuvat({ nimi, vuodet, tyyppi }) {
  const { monta, malli } = tyyppi === 'muki' ? {} : versio(nimi, vuodet), haku = monta && malli && !/muki/i.test(perusnimi(malli.n)) ? perusnimi(malli.n) : nimi, tarkka = puhdas(haku) !== puhdas(nimi), k = tyyppi + '|' + puhdas(haku) + '|' + (malli?.t || '');
  if (!kuvahaut.has(k)) kuvahaut.set(k, (async () => {
    const v = await kutsu('haeKuvat', { nimi: haku, tyyppi }, 90000), l = []; data.google = v.google;
    const vertaa = !!malli && await Tunnistus.kaynnista(luettelo).then(() => true, () => false), samaPiirros = malli?.r?.map(i => 't:' + luettelo.mukit[i].t) || [];
    for (const o of v.osumat) {
      const kuva = o.kuva && await pienenna(o.kuva).catch(() => ''); if (!kuva) continue;
      const osumat = vertaa ? await Tunnistus.kuviot(o.kuva).catch(() => []) : [], muki = osumat.find(x => x[0] === 't'), oikea = muki === 't:' + malli?.t && !samaPiirros.length;
      const vaara = !oikea && (muki ? muki !== 't:' + malli.t && !samaPiirros.includes(muki) : osumat.some(x => x[0] === 'e' && esine(x.slice(2)) && !samaVersio(esine(x.slice(2)), vuodet)));
      const tuote = await valkotausta(o.kuva).catch(() => false), sivulta = tyyppi !== 'kulho' || await kuvasuhde(kuva) > 1.5, otsikosta = o.varma;
      const varma = !vaara && (oikea ? o.pisteet % 2 === 1 : otsikosta && (!monta || tarkka) && tuote && sivulta), pohja = tuote && !sivulta && !oikea;
      l.push({ ...o, kuva, varma, otsikosta, taso: vaara || pohja ? 0 : varma ? (tuote && sivulta ? 4 : 3) : tuote ? 2 : 1 });
    }
    return l.sort((a, b) => b.taso - a.taso).slice(0, 12);   // tuotekuva ennen ilmoitusten ja kattausten kuvia, pohja ja väärä kuvio viimeiseksi
  })().catch(e => { kuvahaut.delete(k); throw e; }));
  return kuvahaut.get(k);
}
async function vieKuva(id, kuva) { await kutsu('muokkaa', { id, muutokset: {}, kuva, vaihda: !!esine(id)?.kuva }); const k = esine(id)?.kuva; if (k) { kuvat.set(k, kuva); kanta.vie('kuvat', [[k, kuva]]); } }
/* Tallennus ei odota Googlea: kuva haetaan loppuun taustalla ja lisätään astialle. Kesken jäänyt haku jatkuu kerran, kun appi avataan uudelleen. */
const kuvaaOdottavat = () => muisti.lue('kuvaaOdottavat') || [], eiOdota = id => muisti.kirjoita('kuvaaOdottavat', kuvaaOdottavat().filter(x => x.id !== id));
async function taustakuva({ id, nimi, vuodet, tyyppi, kerta = 1 }) {
  muisti.kirjoita('kuvaaOdottavat', [...kuvaaOdottavat().filter(x => x.id !== id), { id, nimi, vuodet, tyyppi, kerta }]);
  try {
    const kuva = (await haeKuvat({ nimi, vuodet, tyyppi })).find(x => x.varma)?.kuva, e = esine(id); if (!e || e.kuva) return eiOdota(id);
    if (kuva) await vieKuva(id, kuva);
    eiOdota(id); const s = nyt(); if (s.n === 'kokoelma' && $('hylly')) piirraKokoelma(); else if (s.n === 'muki' && s.d?.id === id) piirra();
    ilmoita(kuva ? `${e.nimi} sai kuvan` : `${e.nimi}: en ole varma kuvasta. Valitse se astian tiedoista.`);
  } catch (x) { if (!x.yhteys) eiOdota(id); ilmoita(`${nimi}: kuvan haku ei onnistunut. Voit hakea sen astian tiedoista.`); }
}
async function kuvasuhde(osoite) { const i = new Image(); i.src = osoite; await i.decode(); return i.naturalWidth / i.naturalHeight; }
/* Tuotekuvassa on valkoinen tausta: ylä- ja alareunan kulmat ovat valkoisia (rajatussa kuvassa riittää kolme). */
async function valkotausta(osoite) {
  const i = new Image(); i.src = osoite; await i.decode(); const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = 40; x.fillStyle = '#fff'; x.fillRect(0, 0, 40, 40); x.drawImage(i, 0, 0, 40, 40);
  return [[1, 1], [38, 1], [1, 38], [38, 38]].filter(([a, b]) => Math.min(...x.getImageData(a, b, 1, 1).data.slice(0, 3)) > 238).length >= 3;
}
function kuvanvalinta({ alku = '', heti = false, nimi, vuodet, tyyppi, valittu, loytyi }) {
  const o = { kuva: alku, kesken: null }, iso = h('div', { luokka: 'esilla' }), rivi = h('div', { luokka: 'kuvavalinta', role: 'group', 'aria-label': 'Kuvat' }), teksti = h('p', { luokka: 'pieni vaimea', 'aria-live': 'polite' });
  const aseta = (k, b = [...rivi.children].find(x => x.osuma === k)) => { o.kuva = k; iso.hidden = !k; iso.replaceChildren(kuvaElementti({ data: k, tyyppi: tyyppi() })); [...rivi.children].forEach(x => x.setAttribute('aria-pressed', x === b)); };
  const nappiKuvalle = (kuva, nimi, ...sisalto) => { const b = h('button', { 'aria-label': nimi, title: nimi, onclick: () => { aseta(kuva, b); valittu?.(kuva); } }, ...sisalto); b.osuma = kuva; return b; };
  const kerro = t => { teksti.textContent = t; }, jaljella = () => data.google?.jaljella || 0;
  const hae = () => {
    if (!nimi()) { kerro('Kirjoita ensin nimi.'); return; }
    nappi.hidden = true; iso.hidden = false; kerro(valittu ? 'Haen kuvaa Googlesta…' : 'Haen kuvaa Googlesta. Voit tallentaa jo nyt, kuva tulee perässä.'); o.kesken = { nimi: nimi(), vuodet: vuodet(), tyyppi: tyyppi() };
    haeKuvat(o.kesken).then(l => {
      o.kesken = null;
      const varma = l.find(x => x.varma); rivi.replaceChildren(...l.map(x => nappiKuvalle(x.kuva, x.otsikko, kuvaElementti({ data: x.kuva }))), ...(l.length && !valittu ? [nappiKuvalle('', 'Ei kuvaa', 'Ei kuvaa')] : []));
      if (!valittu) aseta(varma?.kuva || ''); loytyi?.(l);
      kerro(!l.length ? 'Kuvaa ei löytynyt. Voit tallentaa ilman sitä.' : valittu ? 'Valitse oikea kuva, niin tallennan sen.' : varma ? 'Väärä kuva? Valitse oikea.' : 'En ole varma kuvasta. Valitse oikea.');
    }).catch(e => { o.kesken = null; aseta(o.kuva); kerro(e.message); nappi.hidden = !jaljella(); });
  };
  const nappi = h('button', { luokka: 'toinen', hidden: heti || !!alku || !jaljella(), onclick: hae }, 'Hae kuva Googlesta');
  aseta(alku); if (heti && jaljella()) hae(); else if (heti) kerro('Kuvaa ei voi hakea, koska tämän kuun haut on käytetty.');
  return Object.assign(o, { iso, osa: h('div', { luokka: 'napit kuvahaku' }, rivi, teksti, nappi) });
}
/* Kuvasta valkoiset reunat pois ja enintään 400 px, jotta se mahtuu Sheetin soluun. */
async function pienenna(osoite) {
  const i = new Image(); i.src = osoite; await i.decode();
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = i.naturalWidth; c.height = i.naturalHeight; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0, p = 0; y < c.height; y++) for (let a = 0; a < c.width; a++, p += 4) if (Math.min(d[p], d[p + 1], d[p + 2]) < 238) { if (a < x0) x0 = a; if (a > x1) x1 = a; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0) { x0 = y0 = 0; x1 = c.width - 1; y1 = c.height - 1; }
  const l = x1 - x0 + 1, k = y1 - y0 + 1, f = Math.min(1, 400 / Math.max(l, k)), u = document.createElement('canvas'); u.width = Math.round(l * f); u.height = Math.round(k * f); u.getContext('2d').drawImage(c, x0, y0, l, k, 0, 0, u.width, u.height);
  for (const q of [0.82, 0.7, 0.55, 0.4]) { const s = u.toDataURL('image/webp', q); if (s.length < 49000) return s; }
  return '';
}

/* ---------- Näkymien vaihto: puhelimen takaisin-nappi toimii ---------- */
const NAKYMAT = {};
const nyt = () => history.state?.n ? history.state : { n: 'kokoelma', syv: 0 };
let siivous = null, odottaaPaluu = null;
let viimeKuva = null, opetus = null;   // viimeksi kuvattu muki: vain muistissa, kunnes kuvataan seuraava tai kamera suljetaan
function avaa(n, d = {}, korvaa = false) {
  const s = nyt(), syv = s.syv + (korvaa ? 0 : 1); if (!korvaa) history.replaceState({ ...s, y: scrollY }, '');
  history[korvaa ? 'replaceState' : 'pushState']({ n, d, syv, kamera: n === 'kamera' ? syv : s.kamera }, ''); piirra();   // kamera = askel, jolla kamera on auki
}
const kameraan = () => takaisin(nyt().syv - nyt().kamera);
/* Palaa n askelta (oletus: kokoelmaan asti). */
function takaisin(n = nyt().syv) { if (!n) { piirra(); return Promise.resolve(); } return new Promise(ok => { odottaaPaluu = ok; history.go(-n); }); }
addEventListener('popstate', () => { if (koodi) piirra(); odottaaPaluu?.(); odottaaPaluu = null; });
addEventListener('hashchange', () => { if (hashKoodi() && hashKoodi() !== koodi) location.reload(); });
function piirra() {
  siivous?.(); siivous = null;
  const s = nyt(); if (!s.kamera) viimeKuva = opetus = null;
  $('ilmoitus').classList.remove('nakyy');
  const v = NAKYMAT[s.n](s.d || {}); if (!v) return;
  $('nakyma').replaceChildren(...[v].flat()); if (s.n === 'kokoelma') piirraKokoelma(); scrollTo(0, s.y || 0);
  if (s.n !== 'kokoelma') $('nakyma').querySelector('h1')?.focus({ preventScroll: true });
}
const ylapalkki = (otsikko, ...lisat) => h('header', { luokka: 'ylapalkki' }, h('button', { luokka: 'kuvake', 'aria-label': 'Takaisin', onclick: () => history.back() }, kuvake('takaisin')), h('h1', { tabindex: -1 }, otsikko), lisat);

/* ---------- Asennus puhelimeen ---------- */
/* Chrome antaa asennuskehotteen vasta, kun appi ei ole jo asennettu. Muissa Androidin selaimissa neuvotaan valikkoon. */
let asennus = null;
const asennettuna = () => matchMedia('(display-mode: standalone)').matches;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); asennus = e; naytaAsennus(); });
addEventListener('appinstalled', () => { asennus = null; muisti.kirjoita('asennus', 'valmis'); naytaAsennus(); ilmoita('Appi on asennettu. Löydät sen aloitusnäytöltä.'); navigator.storage?.persist?.().catch(() => {}); });
function naytaAsennus() { const a = $('asennus'), m = muisti.lue('asennus'); if (a) a.hidden = !koodi || asennettuna() || m === 'ei' || !(asennus || (/Android/i.test(navigator.userAgent) && m !== 'valmis')); }
function asennuspalkki() {
  const ohje = h('p', { luokka: 'pieni', hidden: true, 'aria-live': 'polite' }, 'Avaa selaimen valikko (⋮) ja valitse Asenna sovellus tai Lisää aloitusnäytölle.');
  return h('div', { id: 'asennus', luokka: 'leveys asennus', hidden: true }, h('button', { luokka: 'toinen', onclick: async () => { const a = asennus; if (!a) { ohje.hidden = false; return; } asennus = null; a.prompt(); await a.userChoice.catch(() => {}); naytaAsennus(); } }, kuvake('asenna'), 'Asenna appi'),
    h('button', { luokka: 'kuvake', 'aria-label': 'Piilota asennus', onclick: () => { muisti.kirjoita('asennus', 'ei'); naytaAsennus(); } }, kuvake('sulje')), ohje);
}

/* ---------- 1–2 Kokoelma ja haku ---------- */
const SARJAT = [['', 'Kaikki'], ['talvi', 'Talvi'], ['kesa', 'Kesä'], ['hahmo', 'Hahmo'], ['paiva', 'Muumin päivä'], ['laakso', 'Moominvalley'], ['muu', 'Muut']];
const JARJESTYKSET = { nimi: 'Aakkoset', vuosi: 'Vanhin ensin', arvo: 'Arvokkain ensin', uusin: 'Viimeksi lisätty' };
let valinnat = { osasto: 'muki', q: '', sarja: '', jarj: muisti.lue('jarjestys') || 'nimi' };
const vuosi = e => +(/\d{4}/.exec(e.vuodet) || [9999])[0];
const VERTAA = { nimi: () => 0, vuosi: (a, b) => vuosi(a) - vuosi(b), arvo: (a, b) => (b.arvioMax || 0) - (a.arvioMax || 0), uusin: (a, b) => String(b.aika).localeCompare(String(a.aika)) };
const summa = l => l.reduce((s, e) => [s[0] + e.kpl * (e.arvioMin || 0), s[1] + e.kpl * (e.arvioMax || 0)], [0, 0]);

/* Muut astiat kuin mukit puuttuvat luettelosta, joten niiden tiedot kirjoitetaan itse. */
const lisaaNimella = (q = '') => valinnat.osasto === 'muki' ? avaa('etsi', { q }) : avaa('lisaa', { nimi: isoksi(q) });
function vaihdaOsasto(k) { valinnat.osasto = k; history.replaceState({ ...nyt(), y: 0 }, ''); piirra(); document.querySelector('.osastot [aria-current]').focus({ preventScroll: true }); }
NAKYMAT.kokoelma = () => {
  const S = OSASTOT[valinnat.osasto], haku = h('input', { type: 'search', placeholder: 'Hae omista ' + S.mukeista.replace('muista ', ''), 'aria-label': 'Hae omista ' + S.mukeista.replace('muista ', ''), autocomplete: 'off', enterkeyhint: 'search', value: valinnat.q, oninput: e => { valinnat.q = e.target.value; piirraKokoelma(); } });
  const jarj = h('select', { 'aria-label': 'Järjestys', value: valinnat.jarj, onchange: e => { valinnat.jarj = e.target.value; muisti.kirjoita('jarjestys', valinnat.jarj); piirraKokoelma(); } }, Object.entries(JARJESTYKSET).map(([k, n]) => h('option', { value: k }, n)));
  jarj.querySelectorAll('option').forEach((o, i) => { o.value = Object.keys(JARJESTYKSET)[i]; }); jarj.value = valinnat.jarj;
  return [
    h('header', { luokka: 'kansi' }, h('div', { luokka: 'leveys' }, h('div', {}, h('h1', {}, 'Muumimukit'), h('button', { luokka: 'arvo', id: 'arvo', onclick: () => avaa('arvo') })), h('nav', { luokka: 'osastot', 'aria-label': 'Kokoelman sivut' }, Object.entries(OSASTOT).map(([k, o]) => h('button', { 'aria-current': k === valinnat.osasto ? 'page' : null, onclick: () => vaihdaOsasto(k) }, o.nimi))), h('div', { luokka: 'kentta' }, kuvake('haku'), haku))),
    asennuspalkki(), valinnat.osasto !== 'muki' ? null : h('div', { luokka: 'suodin', role: 'group', 'aria-label': 'Sarja' }, SARJAT.map(([k, n]) => h('button', { 'aria-pressed': String(valinnat.sarja === k), onclick: e => { valinnat.sarja = k; e.target.parentNode.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.target))); piirraKokoelma(); } }, n))),
    h('div', { luokka: 'leveys jarjestys' }, h('span', { luokka: 'vaimea', id: 'maara', 'aria-live': 'polite' }), jarj),
    h('div', { id: 'hylly' }),
    h('div', { luokka: 'alapalkki' }, h('div', {}, h('button', { luokka: 'paa', onclick: () => avaa('kamera') }, kuvake('kamera'), 'Tunnista ' + S.muki), h('button', { luokka: 'lisaa', 'aria-label': `Lisää ${S.muki} nimellä`, onclick: () => lisaaNimella() }, kuvake('lisaa'))))
  ].filter(Boolean);
};
function piirraKokoelma() {
  if (!$('hylly') || !data) return;
  naytaAsennus();
  const S = OSASTOT[valinnat.osasto], omat = data.esineet.filter(e => osasto(e) === valinnat.osasto), [a, b] = summa(omat), suodatin = valinnat.osasto === 'muki' && valinnat.sarja;
  $('arvo').textContent = `${omat.length} ${omat.length === 1 ? S.muki : S.mukia}${b ? `, arvio ${vali(a, b)}` : omat.length ? ', ei hinta-arviota' : ''}`;
  const q = puhdas(valinnat.q).split(' ').filter(Boolean);
  const osuu = e => q.every(s => puhdas([e.nimi, e.vuodet, e.hahmot, e.huom, e.tyyppi].join(' ')).includes(s));
  const l = omat.filter(e => (!suodatin || sarja(e) === suodatin) && osuu(e))
    .sort((x, y) => VERTAA[valinnat.jarj](x, y) || vert(x.nimi, y.nimi) || vuosi(x) - vuosi(y));
  $('maara').textContent = (yhteys ? '' : 'Ei yhteyttä. ') + (q.length || suodatin ? `${l.length} ${l.length === 1 ? 'osuma' : 'osumaa'}` : yhteys ? '' : 'Näkyvissä viimeksi haetut tiedot.');
  const muualla = q.length ? Object.keys(OSASTOT).filter(k => k !== valinnat.osasto).map(k => [k, data.esineet.filter(e => osasto(e) === k && osuu(e)).length]).filter(x => x[1]) : [];
  const lisaa = q.length ? [muualla.map(([k, n]) => h('button', { luokka: 'linkki', onclick: () => vaihdaOsasto(k) }, `${OSASTOT[k].mukeissa} ${n} ${n === 1 ? 'osuma' : 'osumaa'}`)), h('button', { luokka: 'toinen', onclick: () => lisaaNimella(valinnat.q.trim()) }, `Lisää uusi ${S.muki} nimellä`)] : null;
  $('hylly').replaceChildren(...(l.length ? [h('div', { luokka: 'hylly', style: lisaa && 'padding-bottom:8px' }, l.map(e => h('button', { luokka: 'muki', onclick: () => avaa('muki', { id: e.id }) },
    h('span', { luokka: 'kuva' }, kuvaElementti(e), e.lahja ? h('span', { luokka: 'merkki' }, kuvake('piilo'), 'Lahja') : e.kpl > 1 ? h('span', { luokka: 'merkki' }, e.kpl + ' kpl') : null),
    h('span', { luokka: 'nimi' }, e.nimi.replace(/muikkunen/g, '\u00admuikkunen'), h('small', {}, valinnat.jarj === 'arvo' ? hintaTeksti(e) || 'ei hinta-arviota' : [valinnat.osasto === 'muu' && TYYPIT[e.tyyppi], e.vuodet].filter(Boolean).join(' ')))))), lisaa && h('div', { luokka: 'tyhjaa' }, lisaa)].filter(Boolean)
    : [h('div', { luokka: 'tyhjaa' }, h('p', {}, omat.length ? `Teillä ei ole tällaista ${S.mukia}.` : `Täällä ei ole vielä yhtään ${S.mukia}.`), lisaa)]));
}

/* ---------- Kokoelman arvo ---------- */
/* Maksettu hinta suhteessa saman kunnon pyyntihintaan (mediaani omista mukeista). Alle 10 myyntiä ei riitä. */
function maksettuOsuus() {
  const l = data.esineet.filter(e => e.tyyppi === 'muki' && e.hinnat).flatMap(e => myydyt(e.tunnus || e.id).filter(m => e.hinnat[m.luokka]).map(m => m.hinta * 2 / (e.hinnat[m.luokka][0] + e.hinnat[m.luokka][1]))).sort((a, b) => a - b);
  return l.length < 10 ? null : { kpl: l.length, osuus: l[l.length >> 1] };
}
NAKYMAT.arvo = () => {
  const l = data.esineet, arvioidut = l.filter(e => e.arvioMax), [a, b] = summa(l), kpl = l.reduce((s, e) => s + e.kpl, 0);
  const kunnosta = l.filter(e => e.luokka), sivulta = arvioidut.filter(e => !e.luokka && e.hintaMax), vuodet = sivulta.map(e => e.hintaVuosi).sort(), uusin = kunnosta.map(e => e.hinnat.aika).sort().at(-1);
  const maksettu = l.filter(e => e.ostohinta !== ''), kalleimmat = [...arvioidut].sort(VERTAA.arvo).slice(0, 5), kk = ['tammi', 'helmi', 'maalis', 'huhti', 'touko', 'kesä', 'heinä', 'elo', 'syys', 'loka', 'marras', 'joulu'];
  const maksetut = maksettuOsuus();
  const tila = h('p', { luokka: 'pieni vaimea', 'aria-live': 'polite' }), nappi = h('button', { luokka: 'toinen', onclick: async () => {
    nappi.disabled = true; const idt = l.filter(e => e.tunnus).map(e => e.id); let muuttui = 0;
    try { for (let i = 0; i < idt.length; i += 15) { tila.textContent = `Haetaan ${i + 1}–${Math.min(i + 15, idt.length)} / ${idt.length}…`; muuttui += (await kutsu('paivitaHinnat', { idt: idt.slice(i, i + 15) }, 90000)).muuttui; } ilmoita(muuttui ? `${muuttui} hinta-arviota muuttui` : 'Hinta-arviot olivat jo ajan tasalla'); if (nyt().n === 'arvo') piirra(); }
    catch (e) { tila.textContent = e.message; nappi.disabled = false; }
  } }, 'Päivitä muumimukit.com-arviot');
  return [ylapalkki('Kokoelman arvo'), h('div', { luokka: 'sisus' },
    h('div', { luokka: 'hintalaatikko' }, h('p', { luokka: 'hinta' }, vali(a, b)), h('p', { luokka: 'pieni vaimea' }, `${kpl} astiaa. Hinta-arvio puuttuu ${l.length - arvioidut.length} astialta.`)),
    h('div', { luokka: 'taulukko' }, Object.entries(OSASTOT).map(([k, o]) => [o.nimi, l.filter(e => osasto(e) === k)]).filter(x => x[1].length).map(([n, m]) => h('div', {}, h('span', {}, `${n}, ${m.reduce((s, e) => s + e.kpl, 0)} kpl`), h('span', {}, summa(m)[1] ? vali(...summa(m)) : 'ei hinta-arviota')))),
    kunnosta.length ? h('p', {}, `${kunnosta.length} astian arvio on laskettu myynti-ilmoitusten hinnoista kunnon ja tarran mukaan. Uusimmat hinnat on haettu ${paiva(uusin)}. Jos kuntoa ei ole merkitty, käytän hyväkuntoisen tarrattoman hintaa.`) : null,
    sivulta.length ? h('p', {}, `${sivulta.length} astian arvio on muumimukit.com-sivulta${vuodet[0] === vuodet.at(-1) ? '' : `, vanhin vuodelta ${vuodet[0]} ja uusin`} vuodelta ${vuodet.at(-1)}.`) : null,
    maksetut ? h('p', {}, `Hinnat ovat pyyntejä. Huuto.netissä ${maksetut.kpl} samanlaista mukia on myyty tyypillisesti noin ${Math.round(maksetut.osuus * 20) * 5} prosentilla pyyntihinnasta. Sen mukaan kokoelmasta saisi noin `, h('b', {}, vali(0, Math.round((a + b) / 2 * maksetut.osuus / 100) * 100)), '.')
      : h('p', { luokka: 'pieni vaimea' }, 'Hinnat ovat pyyntejä. Mukit myydään usein halvemmalla.'),
    h('div', { luokka: 'napit' }, nappi, tila),
    maksettu.length ? h('p', {}, `Ostohinta on kirjattu ${maksettu.length} astialle, yhteensä ${nro(Math.round(maksettu.reduce((s, e) => s + e.ostohinta, 0) * 100) / 100)} €.`) : null,
    h('section', {}, h('h2', {}, 'Arvokkaimmat'), h('div', { luokka: 'lista' }, kalleimmat.map(e => h('button', { onclick: () => avaa('muki', { id: e.id }) }, h('span', {}, e.nimi, h('small', {}, e.vuodet)), h('span', {}, hintaTeksti(e)))))),
    h('section', {}, h('h2', {}, 'Arvo kuukausittain'), h('div', { luokka: 'taulukko' }, [...data.arvo].reverse().map(r => h('div', {}, h('span', {}, `${kk[+r.kk.slice(5) - 1]}kuu ${r.kk.slice(0, 4)}, ${r.kpl} astiaa`), h('span', {}, vali(r.min, r.max))))), h('p', { luokka: 'pieni vaimea' }, 'Piilotetut lahjat eivät ole mukana kuukausittaisissa luvuissa.')))];
};

/* ---------- 3 ja 9 Mukin tiedot, piilotettu lahja ---------- */
const linkit = (m, o = 'muki') => h('div', { luokka: 'napit vierekkain' }, m.tunnus ? h('a', { luokka: 'nappi toinen', href: LUETTELO + m.tunnus + '/', target: '_blank', rel: 'noopener' }, 'Tiedot', kuvake('ulos')) : null, o !== 'muki' ? null : h('a', { luokka: 'nappi toinen', href: KAUPPA + encodeURIComponent(m.nimi.replace(/\s*\(.*?\)/g, '')), target: '_blank', rel: 'noopener' }, 'Kaupassa nyt', kuvake('ulos')), h('a', { luokka: 'nappi toinen leveana', href: TORI + encodeURIComponent(OSASTOT[o].tori + ' ' + m.nimi.replace(/\s*\(.*?\)/g, '')), target: '_blank', rel: 'noopener' }, 'Torin ilmoitukset', kuvake('ulos')));
const LUOKAT = { k: ['Käytetty tai kulunut', 'Käytetystä'], h: ['Hyvä, ei tarraa', 'Hyväkuntoisesta'], t: ['Tarrallinen', 'Tarrallisesta'] };
const luettele = s => s.replace(/, ([^,]+)$/, ' ja $1');
/* e = esine tai luettelon mukin tiedot: hinnat kunnon mukaan (Google tai Gemini) ja muumimukit.comin arvio. */
function hintalaatikko(e, k, ...lisat) {
  const v = e.hinnat, sivu = e.hintaMax ? `${vali(e.hintaMin, e.hintaMax)}` : '';
  return h('div', { luokka: 'hintalaatikko' }, v ? [h('p', { luokka: 'pieni vaimea' }, 'Pyyntihinnat kunnon mukaan'),
    h('dl', { luokka: 'hinnat' }, Object.entries(LUOKAT).map(([l, [n]]) => h('div', { luokka: e.luokka === l ? 'oma' : null }, h('dt', {}, n), h('dd', {}, v[l] ? vali(...v[l]) : h('span', { luokka: 'vaimea' }, 'ei tiedossa'))))),
    h('p', { luokka: 'pieni vaimea' }, `${v.lahteet ? luettele(v.lahteet) + '. ' : ''}Haettu ${paiva(v.aika)}${v.haku ? ` (${v.haku})` : ''}.`),
    sivu ? h('p', { luokka: 'pieni vaimea' }, `muumimukit.com arvioi ${sivu} (${e.hintaVuosi}).`) : null]
    : [h('p', { luokka: 'pieni vaimea' }, 'Hinta-arvio'), sivu ? [h('p', { luokka: 'hinta' }, sivu), h('p', { luokka: 'pieni vaimea' }, `muumimukit.com, ${e.hintaVuosi}`)] : h('p', {}, 'Ei hinta-arviota')], k ? myyntilista(k) : null, lisat);
}
/* Toteutuneet hinnat Huuto.netistä, uusimmat ensin */
function myyntilista(k) {
  if (!myynnit.l.length) return null;
  const l = myydyt(k), loput = l.slice(3).map(m => m.hinta);
  if (!l.length) return h('p', { luokka: 'pieni vaimea myydyt' }, `Huuto.netissä ei ole näkynyt tämän mukin myyntejä ${paiva(myynnit.l.map(m => m.pvm).sort()[0])} jälkeen.`);
  return h('div', { luokka: 'myydyt' }, h('p', { luokka: 'pieni vaimea' }, 'Myyty Huuto.netissä'),
    h('dl', { luokka: 'hinnat' }, l.slice(0, 3).map(m => h('div', {}, h('dt', {}, paiva(m.pvm), h('small', {}, { k: 'Käytetty tai kulunut', h: 'Ei tarraa', t: 'Tarrallinen' }[m.luokka])), h('dd', {}, vali(0, m.hinta))))),
    loput.length ? h('p', { luokka: 'pieni vaimea' }, `Lisäksi ${loput.length} aiempaa, ${vali(Math.min(...loput), Math.max(...loput))}.`) : null);
}
/* Nappi, joka hakee hinnat Googlesta. pyynto = { id } tai { tunnus, nimi, vuodet }; valmis(vastaus) piirtää hinnat. */
function hintahaku(pyynto, teksti, valmis, luokka = 'toinen') {
  const jaljella = () => data.google?.jaljella || 0, ohje = h('p', { luokka: 'pieni vaimea', 'aria-live': 'polite' }, jaljella() ? `Käyttää yhden ilmaisen haun. Jäljellä ${jaljella()} tässä kuussa.` : 'Tämän kuun ilmaiset Google-haut on käytetty.');
  const nappi = h('button', { luokka, disabled: !jaljella(), onclick: async () => {
    nappi.disabled = true; nappi.textContent = 'Haetaan hintoja…'; ohje.textContent = 'Tämä kestää noin 10 sekuntia.';
    try {
      const v = await kutsu('haeHinnat', pyynto, 90000); data.google = v.google;
      if (v.hinnat) return valmis(v);
      ohje.textContent = `Google ei löytänyt hintoja. Hakuja jäljellä ${jaljella()}.`;
    } catch (e) { ohje.textContent = e.message; }
    nappi.disabled = !jaljella(); nappi.textContent = teksti;
  } }, teksti);
  return h('div', { luokka: 'napit' }, nappi, ohje);
}

/* ---------- Kannattaako ostaa ---------- */
/* Hyvä hinta on haitarin alimmassa neljänneksessä. Jos haitari on kapea, hinnan pitää alittaa alin pyynti. Muutaman prosentin ylitys on vielä tavallinen.
   Kallein vastaavasta maksettu hinta laskee hyvän hinnan rajaa. Yksi myynti voi olla sattumaa, joten silloin raja on puolitoistakertainen. */
function arvioiPyynti(p, [a, b], maksetut) {
  const hyva = Math.min(Math.floor(b - a < b * 0.2 ? a * 0.95 : a + (b - a) / 4), maksetut.length ? Math.ceil(Math.max(...maksetut) * (maksetut.length > 1 ? 1 : 1.5)) : Infinity);
  return { hyva, tulos: p <= hyva ? 'hyva' : p <= b * 1.05 ? 'tavallinen' : 'kallis' };
}
let osto = { k: '', hinta: '', luokka: '' };   // pyydetty hinta säilyy, kun hinnat haetaan tai muki lisätään
function ostovertailu(k, t, myyntiavain) {
  const v = t.hinnat, luokat = v ? Object.keys(LUOKAT).filter(l => v[l]) : []; if (!luokat.length && !t.hintaMax) return null;
  if (osto.k !== k) osto = { k, hinta: '', luokka: '' };
  if (!luokat.includes(osto.luokka)) osto.luokka = luokat.includes('h') ? 'h' : luokat[0] || '';
  const tulos = h('div', { luokka: 'napit', role: 'status' });
  const laske = () => {
    const p = lukuna(osto.hinta); if (!p) return tulos.replaceChildren();
    // Tarratonta verrataan myös tarrallisiin, käytettyä kaikkiin: parempikuntoinen samalla hinnalla kertoo, ettei pyynti ole halpa
    const vastaavat = { k: 'kht', t: 't' }[osto.luokka] || 'ht', maksetut = myydyt(myyntiavain).filter(m => vastaavat.includes(m.luokka)).map(m => m.hinta);
    const r = luokat.length ? v[osto.luokka] : [t.hintaMin || t.hintaMax, t.hintaMax], o = arvioiPyynti(p, r, maksetut), mista = luokat.length ? `${LUOKAT[osto.luokka][1]} pyydetään ${vali(...r)}.` : `muumimukit.com arvioi hinnaksi ${vali(...r)}.`;
    tulos.replaceChildren(h('p', { luokka: 'tulos arvio ' + { hyva: 'on', tavallinen: 'ei', kallis: 'kallis' }[o.tulos] }, { hyva: 'Hyvä hinta', tavallinen: 'Tavallinen hinta', kallis: 'Liian kallis' }[o.tulos]),
      h('p', {}, mista, o.tulos === 'kallis' ? ` Pyynti on ${vali(0, Math.max(1, p - r[1]))} yli.` : '', o.tulos !== 'hyva' && o.hyva > 0 ? ` Hyvä hinta olisi enintään ${vali(0, o.hyva)}.` : ''),
      ...(maksetut.length ? [h('p', {}, `Huuto.netissä ${maksetut.length > 1 ? 'vastaavia on myyty hintaan' : 'vastaava on myyty hintaan'} ${vali(Math.min(...maksetut), Math.max(...maksetut))}.`)] : []),
      ...(r[1] / r[0] > 3 ? [h('p', { luokka: 'pieni vaimea' }, 'Hinnat vaihtelevat paljon, joten arvio on epävarma.')] : []));
  };
  const kentta = h('input', { type: 'text', inputmode: 'decimal', luokka: 'hintakentta', maxlength: 8, value: osto.hinta, oninput: e => { osto.hinta = e.target.value; laske(); } });
  const valinta = luokat.length > 1 ? h('div', { luokka: 'kunnot', role: 'group', 'aria-label': 'Mukin kunto' }, luokat.map(l => h('button', { 'aria-pressed': String(l === osto.luokka), onclick: e => { osto.luokka = l; e.target.parentNode.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.target))); laske(); } }, { k: 'Käytetty', h: 'Hyvä', t: 'Tarrallinen' }[l]))) : null;
  laske();
  return h('div', { luokka: 'osto' }, h('label', {}, h('span', {}, 'Pyydetty hinta (€)'), kentta), valinta, tulos);
}

NAKYMAT.muki = ({ id }) => {
  const e = esine(id); if (!e) { setTimeout(() => history.back()); return h('p', { luokka: 'odota' }, 'Astiaa ei löytynyt.'); }
  const S = OSASTOT[osasto(e)], virhe = h('p', { luokka: 'virhe', 'aria-live': 'polite' });
  const tallenna = async (m, viesti = 'Tallennettu') => { virhe.textContent = ''; try { await kutsu('muokkaa', { id, muutokset: m }); ilmoita(viesti); return true; } catch (x) { virhe.textContent = x.message; ilmoita(x.message); return false; } };
  /* Kenttä palautetaan entiselleen, jos tallennus ei onnistu */
  const kentta = (avain, o = {}, tagi = 'input') => h(tagi, { type: tagi === 'input' ? 'text' : null, value: String(e[avain] ?? '').replace('.', avain === 'ostohinta' ? ',' : '.'), onchange: async x => { if (!await tallenna({ [avain]: x.target.value })) return; const v = esine(id); if (v) x.target.value = String(v[avain] ?? '').replace('.', avain === 'ostohinta' ? ',' : '.'); }, ...o });
  const hinta = h('div', {}), piirraHinta = () => { const v = esine(id); if (v) hinta.replaceChildren(hintalaatikko(v, v.tyyppi === 'muki' && (v.tunnus || v.id), hintahaku({ id, uusi: !!v.hinnat }, v.hinnat ? 'Hae uudet hinnat Googlesta' : 'Hae hinnat Googlesta', () => { piirraHinta(); ilmoita('Hinnat haettu'); }, v.hinnat ? 'linkki alkuun' : 'toinen'))); }; piirraHinta(); piirraHinnat = { elossa: () => hinta.isConnected, piirra: piirraHinta };
  const maara = h('output', {}, e.kpl), muuta = async d => { const n = +maara.textContent + d; if (n < 1) return; maara.textContent = n; if (!await tallenna({ kpl: n })) maara.textContent = n - d; };
  const tarra = h('input', { type: 'checkbox', checked: e.tarra, onchange: async x => { if (!await tallenna({ tarra: x.target.checked })) x.target.checked = !x.target.checked; else piirraHinta(); } });
  const kunto = h('select', { onchange: async x => { if (await tallenna({ kunto: x.target.value })) piirraHinta(); } }, KUNNOT.map(k => h('option', { value: k }, k || 'Ei merkitty'))); [...kunto.options].forEach((o, i) => { o.value = KUNNOT[i]; }); kunto.value = e.kunto;
  let varma = 0; const poista = h('button', { luokka: 'linkki', onclick: async () => {
    if (Date.now() - varma > 5000) { varma = Date.now(); poista.textContent = `Paina uudelleen, niin poistan ${S.mukin}`; setTimeout(() => { poista.textContent = 'Poista kokoelmasta'; }, 5000); return; }
    poista.disabled = true; try { await kutsu('poista', { id }); await takaisin(); ilmoita(`${e.nimi} poistettu`); } catch (x) { virhe.textContent = x.message; poista.disabled = false; }
  } }, 'Poista kokoelmasta');
  if (e.tunnus && !e.kuva) haeTiedot(e.tunnus).then(t => t.kuva && kutsu('muokkaa', { id, muutokset: {}, kuva: t.kuva })).then(v => { if (v && nyt().d?.id === id) piirra(); }).catch(() => {});
  const kuvahaku = heti => kuvanvalinta({ heti, nimi: () => esine(id)?.nimi, vuodet: () => esine(id)?.vuodet, tyyppi: () => e.tyyppi, valittu: async kuva => {
    try { await vieKuva(id, kuva); ilmoita('Kuva tallennettu'); if (nyt().d?.id === id) piirra(); } catch (x) { virhe.textContent = x.message; }
  } }), kuvaton = !e.tunnus && !e.kuva && kuvahaku(kuvaaOdottavat().some(x => x.id === id));
  const kuvanVaihto = e.tunnus || !e.kuva ? null : h('div', {}, h('span', {}, 'Kuva', h('small', {}, 'Vaihto käyttää yhden ilmaisen haun')), h('button', { luokka: 'toinen', style: 'width:auto', disabled: !data.google?.jaljella, onclick: () => { kuvanVaihto.className = 'pysty'; kuvanVaihto.replaceChildren(h('span', {}, 'Kuva'), kuvahaku(true).osa); } }, 'Vaihda'));
  return [ylapalkki(e.nimi), h('div', { luokka: 'esilla' }, kuvaElementti(e)), h('div', { luokka: 'sisus', style: 'padding-top:14px' }, kuvaton ? kuvaton.osa : null,
    h('p', { luokka: 'vaimea' }, [e.tyyppi !== 'muki' && TYYPIT[e.tyyppi], e.vuodet, e.hahmot].filter(Boolean).join(' · ')),
    e.lahja ? h('div', { luokka: 'napit' }, h('p', { luokka: 'tulos lahja', style: 'font-size:20px' }, kuvake('piilo'), 'Näkyy vain sinulle'), h('p', { luokka: 'pieni vaimea keski' }, `${data.toinen || 'Puoliso'} ei näe tätä kokoelmassa, haussa eikä arvossa.`), h('button', { luokka: 'paa', onclick: async x => { x.target.disabled = true; if (await tallenna({ lahja: false }, 'Lahja näkyy nyt molemmille')) piirra(); else x.target.disabled = false; } }, 'Merkitse annetuksi')) : null,
    hinta, linkit(e, osasto(e)), virhe,
    h('div', { luokka: 'rivit' },
      h('div', {}, h('span', {}, 'Kappaleita'), h('span', { luokka: 'maara' }, h('button', { 'aria-label': 'Vähennä', onclick: () => muuta(-1) }, '–'), maara, h('button', { 'aria-label': 'Lisää', onclick: () => muuta(1) }, '+'))),
      h('label', {}, h('span', {}, 'Tarra tallella'), tarra), h('label', {}, h('span', {}, 'Kunto'), kunto),
      h('label', {}, h('span', {}, 'Ostohinta (€)'), kentta('ostohinta', { inputmode: 'decimal', luokka: 'hintakentta' })),
      h('label', { luokka: 'pysty' }, h('span', {}, 'Muistiinpano'), kentta('huom', { rows: 2, maxlength: 300 }, 'textarea')),
      e.tunnus ? null : [h('label', {}, h('span', {}, 'Nimi'), kentta('nimi', { maxlength: 80 })), h('label', {}, h('span', {}, 'Vuodet'), kentta('vuodet', { maxlength: 40 })), kuvanVaihto]),
    h('div', { luokka: 'keski' }, poista))];
};

/* ---------- 4 Kamera ---------- */
let virta = null;
function sammuta() { virta?.getTracks().forEach(t => t.stop()); virta = null; }
function piirraKuva(lahde, sx, sy, sw, sh) {
  const f = Math.min(1, 960 / Math.max(sw, sh)), c = document.createElement('canvas'); c.width = Math.round(sw * f); c.height = Math.round(sh * f);
  c.getContext('2d', { willReadFrequently: true }).drawImage(lahde, sx, sy, sw, sh, 0, 0, c.width, c.height); return c;
}
const pikselit = c => c.getContext('2d').getImageData(0, 0, c.width, c.height);

NAKYMAT.kamera = () => {
  viimeKuva = null; opetus = null; let suljettu = false, kesken = false;
  const video = h('video', { playsinline: true, muted: true, hidden: true }), kehys = h('div', { luokka: 'kehys', hidden: true }), viesti = h('div', { luokka: 'kameraviesti' }, h('p', {}, 'Avataan kameraa…'));
  video.muted = true;
  const lamppu = h('button', { luokka: 'kuvake', 'aria-label': 'Lamppu', 'aria-pressed': 'false', style: 'visibility:hidden', onclick: async () => { const p = lamppu.getAttribute('aria-pressed') !== 'true'; try { await virta.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: p }] }); lamppu.setAttribute('aria-pressed', String(p)); lamppu.style.color = p ? '#ffd84a' : ''; } catch { ilmoita('Lamppu ei syttynyt.'); } } }, kuvake('lamppu'));
  const nappi = h('button', { luokka: 'paa', hidden: true, onclick: () => aja(async osuus => {
    const a = video.getBoundingClientRect(), b = kehys.getBoundingClientRect(), s = Math.max(a.width / video.videoWidth, a.height / video.videoHeight), w = b.width / s * osuus;
    const x0 = (video.videoWidth - a.width / s) / 2, y0 = (video.videoHeight - a.height / s) / 2;
    return piirraKuva(video, x0 + ((b.left + b.right) / 2 - a.left) / s - w / 2, y0 + ((b.top + b.bottom) / 2 - a.top) / s - w / 2, w, w);
  }) }, 'Tunnista');
  const tiedosto = h('label', { luokka: 'nappi toinen', hidden: true }, kuvake('kamera'), 'Ota kuva puhelimen kameralla', h('input', { type: 'file', accept: 'image/*', capture: 'environment', onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return; const b = await createImageBitmap(f).catch(() => null); if (!b) return ilmoita('Kuvaa ei saatu avattua.');
    aja(async o => piirraKuva(b, b.width * (1 - o) / 2, b.height * (1 - o) / 2, b.width * o, b.height * o));
  } }));
  const tila = h('p', { luokka: 'pieni', 'aria-live': 'polite' }, 'Kuvaa ei tallenneta'), palkki = h('progress', { max: 19.4, value: 0, 'aria-label': 'Tunnistuksen lataus', hidden: true });
  const lataus = Tunnistus.kaynnista(luettelo, mt => { if (mt > 0.3) { palkki.hidden = false; palkki.value = mt; tila.textContent = `Ladataan tunnistusta ${mt.toFixed(1).replace('.', ',')} / 19 Mt (vain ensimmäisellä kerralla)`; } })
    .then(() => { asetaOpetukset(); palkki.hidden = true; tila.textContent = 'Kuvaa ei tallenneta'; });
  lataus.catch(e => { palkki.hidden = true; tila.textContent = e.message + ' Tunnistus latautuu, kun verkko toimii.'; });

  async function aja(teeKuva) {
    if (kesken) return; kesken = true; nappi.disabled = true; nappi.textContent = 'Tunnistetaan…';
    try {
      const eka = await teeKuva(1); let kaytetty = false; video.pause(); viimeKuva = eka; await lataus;
      const t = await Tunnistus.tunnista(async o => { if (!kaytetty) { kaytetty = true; return pikselit(eka); } if (!video.hidden && video.paused) await video.play().catch(() => {}); return pikselit(await teeKuva(o)); });
      if (suljettu) return;
      opetus = t.opetus; naytaTulos(t);
    } catch (e) { if (!suljettu) { ilmoita(e.message || 'Tunnistus ei onnistunut.'); video.play().catch(() => {}); } }
    finally { kesken = false; nappi.disabled = false; nappi.textContent = 'Tunnista'; }
  }
  async function kaynnistaKamera() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError');
      if (!virta?.active) { const v = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } }); if (suljettu) { v.getTracks().forEach(t => t.stop()); return; } virta = v; }
      video.srcObject = virta; video.hidden = kehys.hidden = nappi.hidden = false; viesti.hidden = true; tiedosto.hidden = true; await video.play();
      if (virta.getVideoTracks()[0].getCapabilities?.().torch) lamppu.style.visibility = '';
    } catch (e) {
      if (suljettu) return; video.hidden = kehys.hidden = nappi.hidden = true; viesti.hidden = tiedosto.hidden = false;
      viesti.replaceChildren(h('p', {}, e.name === 'NotAllowedError' ? 'Kameralle ei ole lupaa. Salli kamera selaimen asetuksista tai ota kuva alla olevalla napilla.' : 'Kamera ei auennut. Ota kuva alla olevalla napilla.'), h('button', { luokka: 'toinen', onclick: kaynnistaKamera }, 'Yritä uudelleen'));
    }
  }
  const nakyvyys = () => { if (document.hidden) sammuta(); else kaynnistaKamera(); };
  document.addEventListener('visibilitychange', nakyvyys); kaynnistaKamera();
  siivous = () => { suljettu = true; document.removeEventListener('visibilitychange', nakyvyys); sammuta(); };
  return h('div', { luokka: 'kamera' }, h('header', { luokka: 'ylapalkki' }, h('button', { luokka: 'kuvake', 'aria-label': 'Sulje kamera', onclick: () => history.back() }, kuvake('sulje')), h('h1', { tabindex: -1 }, valinnat.osasto === 'muki' ? 'Kahva oikealle' : 'Kuvio keskelle'), lamppu), h('div', { luokka: 'etsin' }, video, kehys, viesti), h('div', { luokka: 'ala' }, nappi, tiedosto, palkki, tila));
};

/* Samaa piirrosta käyttävät versiot näytetään aina yhdessä: tunnistus ei erota väriä eikä kokoa. Omat ensin. */
function naytaTulos(t) {
  if (valinnat.osasto !== 'muki') {   // luettelossa on vain mukeja: niistä saa nimen, jos kulhossa on sama kuvio
    const l = t.osumat.filter(x => x.kohde[0] === 'e' && kohde(x.kohde)), o = l[0]?.opetus || '';
    if (l.length) return l.length === 1 ? avaa('tulos', { k: l[0].kohde, opetus: o }) : avaa('kumpi', { l: l.map(x => x.kohde), opetus: o });
    return avaa('tuntematon', { sama: t.osumat.map(x => x.kohde).find(k => k[0] === 't') });
  }
  const l = t.osumat.map(x => x.kohde), eka = l[0]?.[0] === 't' && tunnuksella.get(l[0].slice(2));
  if (eka?.r) eka.r.forEach(i => { const k = 't:' + luettelo.mukit[i].t; if (!l.includes(k)) l.push(k); });
  const m = l.map(kohde).filter(Boolean), oma = t.osumat[0]?.opetus || '';
  if (!m.length) return avaa('tuntematon', {});
  if (m.length === 1) return avaa('tulos', { k: m[0].k, opetus: oma });
  avaa('kumpi', { l: m.sort((a, b) => !!b.oma - !!a.oma).map(x => x.k), opetus: oma });
}
async function vaaraMuki(d) {
  if (d.opetus) kutsu('unohda', { id: d.opetus }).catch(() => {});
  avaa('tuntematon', { vaara: true }, true);
}

/* ---------- 5–6 Tulos ---------- */
NAKYMAT.tulos = d => {
  const m = kohde(d.k), S = OSASTOT[valinnat.osasto]; if (!m) { setTimeout(() => history.back()); return h('p', { luokka: 'odota' }, 'Astiaa ei löytynyt.'); }
  const seuraava = l => nyt().kamera ? h('button', { luokka: l, onclick: kameraan }, 'Kuvaa seuraava') : null, vaara = viimeKuva && !d.valittu ? h('div', { luokka: 'keski' }, h('button', { luokka: 'linkki', onclick: () => vaaraMuki(d) }, `${isoksi(S.muki)} on väärä`)) : null;
  const esilla = h('div', { luokka: 'esilla' }), nimi = h('div', { luokka: 'keski' }, h('p', { luokka: 'iso' }, m.nimi), h('p', { luokka: 'vaimea' }, m.vuodet));
  if (m.oma) {
    esilla.append(kuvaElementti(m.oma));
    return [ylapalkki(nyt().kamera ? 'Tunnistettu ' + S.muki : 'Luettelon muki'), esilla, h('div', { luokka: 'sisus', style: 'padding-top:14px' }, h('p', { luokka: 'tulos on', role: 'status' }, kuvake('ok'), 'On jo'), nimi,
      m.oma.lahja ? h('p', { luokka: 'keski' }, `Lahja, jota ${data.toinen || 'puoliso'} ei näe`) : null, m.oma.kpl > 1 ? h('p', { luokka: 'keski' }, `Teillä on ${m.oma.kpl} kappaletta`) : null,
      viimeKuva ? h('p', { luokka: 'vaimea keski' }, 'Vertaa kuvaa ' + S.mukiin) : null, h('div', { luokka: 'napit' }, seuraava('paa'), h('button', { luokka: 'toinen', onclick: () => avaa('muki', { id: m.oma.id }) }, 'Avaa tiedot')), vaara)];
  }
  const hinta = h('div', {});
  const piirraHinta = t => hinta.replaceChildren(hintalaatikko(t, m.tunnus, ostovertailu(m.k, t, m.tunnus), hintahaku({ tunnus: m.tunnus, nimi: m.nimi, vuodet: m.vuodet, uusi: !!t.hinnat }, t.hinnat ? 'Hae uudet hinnat Googlesta' : 'Hae hinnat Googlesta', v => {
    t.hinnat = v.hinnat; tiedot.set(m.tunnus, t); kanta.vie('tiedot', [[m.tunnus, t]]); piirraHinta(t);
  }, t.hinnat ? 'linkki alkuun' : 'toinen')));
  const hae = () => {
    esilla.replaceChildren(kuvake('muki', 'tyhja')); hinta.replaceChildren(h('div', { luokka: 'hintalaatikko' }, h('p', { luokka: 'vaimea' }, 'Haetaan kuvaa ja hinta-arviota…')));
    haeTiedot(m.tunnus).then(t => { if (t.kuva) esilla.replaceChildren(kuvaElementti({ data: t.kuva })); piirraHinta(t); piirraHinnat = { elossa: () => hinta.isConnected, piirra: () => piirraHinta(t) }; },
      () => hinta.replaceChildren(h('div', { luokka: 'hintalaatikko' }, h('p', {}, 'Kuvaa ja hinta-arviota ei saatu haettua.'), h('button', { luokka: 'linkki', style: 'justify-self:start;padding-inline:0', onclick: hae }, 'Hae uudelleen'))));
  }; hae();
  return [ylapalkki(nyt().kamera ? 'Tunnistettu ' + S.muki : 'Luettelon muki'), esilla, h('div', { luokka: 'sisus', style: 'padding-top:14px' }, h('p', { luokka: 'tulos ei', role: 'status' }, 'Ei ole teillä'), nimi, hinta,
    h('div', { luokka: 'napit' }, h('button', { luokka: 'paa', onclick: () => avaa('lisaa', { k: m.k }) }, 'Lisää kokoelmaan'), seuraava('toinen')), linkit(m), vaara)];
};

/* ---------- 7 Kumpi näistä ---------- */
NAKYMAT.kumpi = d => {
  const l = d.l.map(kohde).filter(Boolean);
  return [ylapalkki(l.length > 2 ? 'Mikä näistä?' : 'Kumpi näistä?'), h('div', { luokka: 'sisus' }, h('p', { luokka: 'vaimea' }, 'Samannäköisiä on useampi. Katso väri, koko ja pohjan teksti.'),
    h('div', { luokka: 'vaihto' }, l.map(m => {
      const k = h('span', { luokka: 'kuva' }, kuvaElementti(m.oma || {})); if (!m.oma) haeTiedot(m.tunnus).then(t => t.kuva && k.replaceChildren(kuvaElementti({ data: t.kuva })), () => {});
      const vihje = VIHJEET[m.tunnus] || (/0,4 l/.test(m.nimi) ? 'Isompi, 0,4 litran muki' : '');
      return h('button', { onclick: () => avaa('tulos', { k: m.k, valittu: true }) }, k, h('span', {}, h('b', {}, m.nimi), h('span', {}, m.vuodet, vihje && h('br'), vihje), h('i', { luokka: 'tila ' + (m.oma ? 'on' : 'ei'), style: 'font-style:normal' }, m.oma ? 'On jo' : 'Ei ole teillä')));
    })), h('button', { luokka: 'toinen', onclick: () => vaaraMuki(d) }, l.length > 2 ? 'Ei mikään näistä' : 'Ei kumpikaan'))];
};

/* ---------- 10 En tunnistanut ---------- */
NAKYMAT.tuntematon = d => {
  const S = OSASTOT[valinnat.osasto], mukit = valinnat.osasto === 'muki', google = h('div', { luokka: 'napit' }), jaljella = data.google?.jaljella || 0;
  const omat = data.esineet.filter(e => !e.tunnus && osasto(e) === valinnat.osasto).map(e => ({ kohde: 'e:' + e.id, nimi: e.nimi, vuodet: e.vuodet }));
  /* Googlen osumat: ensin tutut nimet, sitten ilmoitukset kuvineen. Valitusta ilmoituksesta tulee uuden astian nimi ja kuva. */
  const naytaGoogle = v => {
    const tutut = Tunnistus.nimeaOtsikoista(mukit ? v.otsikot : [...new Set([...(v.osumat || []).map(o => o.otsikko), ...v.otsikot])], mukit ? [...luettelo.mukit.map(m => ({ kohde: 't:' + m.t, nimi: m.n, vuodet: m.v })), ...omat] : omat).map(kohde).filter(Boolean), muut = mukit && tutut.length ? [] : v.osumat || [];
    google.replaceChildren(...[tutut.length ? [h('h2', {}, mukit ? 'Googlen mukaan' : 'Onko se jokin näistä?'), h('div', { luokka: 'lista' }, tutut.map(m => mukiRivi(m, () => valitse(m.k)))), h('p', { luokka: 'pieni vaimea' }, `Valitse oikea ${S.muki}. Ensi kerralla tunnistan sen ilman Googlea.`)] : [],
      muut.length ? [h('h2', {}, 'Google löysi nämä'), h('p', { luokka: 'pieni vaimea' }, 'Valitse kuva, jossa on sama kuvio. Voit korjata nimen ennen tallennusta.'), h('div', { luokka: 'lista' }, muut.map(o => h('button', { luokka: 'kuvarivi', onclick: async () => avaa('lisaa', { ...Tunnistus.nimiOtsikosta(o.otsikko, [...muut.map(x => x.otsikko), ...v.otsikot]), kuva: o.kuva ? await pienenna(o.kuva).catch(() => '') : '', opeta: true }) }, h('span', { luokka: 'kuva' }, kuvaElementti({ data: o.kuva, tyyppi: S.uusi })), h('span', {}, o.otsikko))))] : [],
      tutut.length || muut.length ? [] : h('h2', {}, 'Google ei löytänyt mitään')].flat());
  };
  const hae = h('button', { luokka: 'toinen', onclick: async () => {
    hae.disabled = true; hae.textContent = 'Haetaan Googlesta…';
    try { const v = await kutsu('google', { kuva: viimeKuva.toDataURL('image/jpeg', 0.82), osasto: valinnat.osasto }, 60000); data.google = v.google; if (viimeKuva) viimeKuva.google = v; naytaGoogle(v); }
    catch (e) { hae.disabled = false; hae.textContent = 'Hae Googlesta'; ohje.textContent = e.message; }
  } }, 'Hae Googlesta'), ohje = h('p', { luokka: 'pieni vaimea' }, `Kuva lähetetään Googlelle SerpApi-palvelun kautta. Hakuja on jäljellä ${jaljella} tässä kuussa.`);
  if (viimeKuva?.google) naytaGoogle(viimeKuva.google); else if (viimeKuva && jaljella) google.append(hae, ohje);   // takaisin palattaessa ei uutta hakua
  /* Kulhossa on usein sama kuvio kuin mukissa: nimi saadaan mukista ilman Googlea. */
  const sama = d.sama && kohde(d.sama), nimi = sama && perusnimi(sama.nimi), kaimat = sama ? omat.filter(e => puhdas(e.nimi) === puhdas(nimi)).map(e => kohde(e.kohde)) : [];
  const piirros = sama ? [sama.vuodet, ...(tunnuksella.get(sama.tunnus)?.r || []).map(i => luettelo.mukit[i].v)] : [], samat = kaimat.filter(e => piirros.some(v => samaVersio(e, v))), erit = kaimat.filter(e => !samat.includes(e));   // saman piirroksen mukeilla voi olla eri vuodet
  const lisaaSama = () => avaa('lisaa', { nimi, vuodet: sama.vuodet, mukista: true, haeKuva: true, opeta: true });
  return [ylapalkki(sama ? 'Tunnistin kuvion' : d.vaara ? `Mikä ${S.muki} tämä on?` : `En tunnistanut ${S.mukia}`), h('div', { luokka: 'sisus' },
    sama ? h('section', { luokka: 'napit' }, h('h2', {}, `${nimi} ${sama.vuodet}`.trim()), h('p', {}, samat.length ? 'Sama kuvio on mukissa. Onko tämä jo kokoelmassa?' : `Sama kuvio on mukissa. ${isoksi(S.muki)} saa nimen, vuodet ja kuvan valmiiksi.`),
      samat.length ? h('div', { luokka: 'lista' }, samat.map(m => mukiRivi(m, () => valitse(m.k)))) : null, erit.length ? h('p', {}, `Kokoelmassa on myös ${nimineen(erit)}. Se on eri ${S.muki}, koska vuodet ovat eri.`) : null, h('button', { luokka: 'paa', onclick: lisaaSama }, `Lisää uusi ${S.muki}`)) : null,
    sama ? h('p', { luokka: 'pieni vaimea' }, 'Jos kuvio on väärä, kuvaa uudelleen tai valitse nimellä.') : h('p', {}, mukit ? 'Käännä kahva oikealle ja kuvaa lähempää. Voit myös valita mukin nimellä, niin tunnistan sen ensi kerralla.' : `Kuvaa kuvio suoraan edestä ja läheltä. Kokeile myös toista puolta. Kun kerrot kerran, mikä ${S.muki} kuvassa on, tunnistan sen ensi kerralla.`),
    h('div', { luokka: 'napit' }, h('button', { luokka: sama ? 'toinen' : 'paa', onclick: kameraan }, 'Kuvaa uudelleen'), h('button', { luokka: 'toinen', onclick: () => mukit || omat.length ? avaa('etsi', { q: '', opeta: true }) : avaa('lisaa', { opeta: true }) }, mukit ? 'Etsi nimellä' : 'Valitse tai lisää nimellä')), google)];
};
const nimineen = l => l.map(e => `${e.nimi} ${e.vuodet}`.trim()).join(' ja ');
const mukiRivi = (m, onclick) => h('button', { onclick }, h('span', {}, m.nimi, h('small', {}, m.vuodet)), m.oma ? h('span', { luokka: 'tila on' }, 'On jo') : null);
/* Käyttäjä kertoi, mikä muki kuvassa on: opetetaan se ja näytetään tulos. */
function valitse(k) { opetaKuvasta(k); avaa('tulos', { k, valittu: true }); }
function opetaKuvasta(k) {
  if (!opetus) return; const o = opetus; opetus = null;
  kutsu('opeta', { kohde: k, ...o }).then(v => { opetetut.set(v.opetettu, { id: v.opetettu, kohde: k, ...o }); kanta.vie('opetetut', [[v.opetettu, opetetut.get(v.opetettu)]]); asetaOpetukset(); }, () => ilmoita('Mukin opetus ei tallentunut.'));
}

/* ---------- 11 Etsi luettelosta nimellä ---------- */
NAKYMAT.etsi = d => {
  const lista = h('div', { luokka: 'lista' });
  const kenttä = h('input', { type: 'search', placeholder: `Kirjoita ${OSASTOT[valinnat.osasto].mukin} nimi`, 'aria-label': 'Nimi', autocomplete: 'off', value: d.q || '', oninput: () => { history.replaceState({ ...nyt(), d: { ...d, q: kenttä.value } }, ''); tee(); } });
  const S = OSASTOT[valinnat.osasto], muut = data.esineet.filter(e => !e.tunnus && osasto(e) === valinnat.osasto).map(e => 'e:' + e.id), kaikki = [...(valinnat.osasto === 'muki' ? luettelo.mukit.map(m => 't:' + m.t) : []), ...muut].map(kohde).filter(Boolean).sort((a, b) => vert(a.nimi, b.nimi) || vert(a.vuodet, b.vuodet));
  const tee = () => { const q = puhdas(kenttä.value).split(' ').filter(Boolean), l = kaikki.filter(m => q.every(s => puhdas(m.nimi + ' ' + m.vuodet).includes(s)));
    lista.replaceChildren(...l.map(m => mukiRivi(m, () => d.opeta ? valitse(m.k) : m.oma ? avaa('muki', { id: m.oma.id }) : avaa('tulos', { k: m.k, valittu: true }))), h('button', { onclick: () => avaa('lisaa', { nimi: kenttä.value.trim(), opeta: d.opeta }) }, h('span', {}, `${isoksi(S.mukia)} ei löydy listasta`, h('small', {}, 'Kirjoita tiedot itse')), kuvake('lisaa'))); };
  tee(); setTimeout(() => { if (!d.q) kenttä.focus(); });
  return [ylapalkki(d.opeta ? `Mikä ${S.muki} tämä on?` : 'Lisää muki nimellä'), h('div', { luokka: 'sisus' }, h('div', { luokka: 'kentta', style: 'border:2px solid var(--viiva);border-radius:16px' }, kuvake('haku'), kenttä), lista)];
};

/* ---------- 8 Lisää kokoelmaan ---------- */
NAKYMAT.lisaa = d => {
  const m = d.k ? kohde(d.k) : null, haku = m ? haeTiedot(m.tunnus).catch(() => null) : Promise.resolve(null), kuva = h('span', { luokka: 'kuva' }, kuvake('muki', 'tyhja'));
  haku.then(t => { if (t?.kuva) kuva.replaceChildren(kuvaElementti({ data: t.kuva })); });
  const nimi = h('input', { type: 'text', maxlength: 80, value: d.nimi || '' }), vuodet = h('input', { type: 'text', maxlength: 40, placeholder: 'esim. 2010–2012', value: d.vuodet || '' }), tyyppi = h('select', {}, Object.values(TYYPIT).map(n => h('option', {}, n)));
  tyyppi.selectedIndex = Object.keys(TYYPIT).indexOf(OSASTOT[valinnat.osasto].uusi);
  const valittuTyyppi = () => Object.keys(TYYPIT)[tyyppi.selectedIndex], kuvaosa = m ? null : kuvanvalinta({ alku: d.kuva, heti: !!d.haeKuva && !d.kuva && !samannimiset(d.nimi, valittuTyyppi()).some(e => samaVersio(e, d.vuodet)), nimi: () => nimi.value.trim(), vuodet: () => vuodet.value.trim(), tyyppi: valittuTyyppi,
    loytyi: l => { const v = l.filter(x => x.otsikosta).map(x => Tunnistus.nimiOtsikosta(x.otsikko).vuodet).find(Boolean); if (v && !vuodet.value.trim()) { vuodet.value = v; tarkistaJo(); } } });
  /* Nimestä ja vuosista nähdään, onko astia jo kokoelmassa. Vuodet saadaan samannimisestä mukista, mutta käyttäjän kirjoittamiin vuosiin ei kosketa. */
  const jo = h('section', { luokka: 'napit jo', role: 'status', hidden: true }), toinen = h('p', { luokka: 'pieni vaimea', role: 'status', hidden: true }), mukista = h('small', { hidden: !d.mukista }, 'Mukin vuodet, tarkista'), vuosiehdot = h('div', { luokka: 'ehdot', role: 'group', 'aria-label': 'Vuodet samannimisistä mukeista', hidden: true }); let arvattu = d.mukista ? d.vuodet : '';
  const arvaa = v => { vuodet.value = arvattu = v; mukista.hidden = !v; };
  const tarkistaJo = () => {
    const t = valittuTyyppi(), kaikki = samannimiset(nimi.value, t), samat = kaikki.filter(e => samaVersio(e, vuodet.value)), S = OSASTOT[osasto({ tyyppi: t })]; nappi.textContent = samat.length ? 'Lisää silti' : 'Tallenna'; jo.hidden = !samat.length;
    jo.replaceChildren(...samat.length ? [h('h2', {}, 'On jo kokoelmassa'), h('div', { luokka: 'lista' }, samat.map(e => h('button', { luokka: 'kuvarivi', onclick: () => valitse(e.tunnus && t === 'muki' ? 't:' + e.tunnus : 'e:' + e.id) }, h('span', { luokka: 'kuva' }, kuvaElementti(e)), h('span', {}, e.nimi, h('small', {}, e.vuodet))))),
      h('p', { luokka: 'pieni vaimea' }, `Paina kuvaa, jos tämä on sama ${S.muki}. Silloin sitä ei lisätä toista kertaa.`)] : []);
    toinen.hidden = !kaikki.length || !!samat.length; toinen.textContent = toinen.hidden ? '' : `Kokoelmassa on myös ${nimineen(kaikki)}. Vuodet ovat eri, joten tämä on eri ${S.muki}.`;
  };
  const tarkistaNimi = () => { ehdotaVuodet(); tarkistaJo(); };
  const ehdotaVuodet = () => {
    if (valittuTyyppi() === 'muki' || (d.mukista && nimi.value === d.nimi) || (vuodet.value.trim() && vuodet.value !== arvattu)) { vuosiehdot.hidden = true; return; }
    const l = vuodetMukeista(nimi.value); arvaa(l.length === 1 ? l[0].v : ''); vuosiehdot.hidden = l.length < 2 || l.length > 4;
    vuosiehdot.replaceChildren(...vuosiehdot.hidden ? [] : l.map(x => h('button', { luokka: 'toinen', onclick: e => { e.preventDefault(); arvaa(x.v); vuosiehdot.hidden = true; tarkistaJo(); } }, `${x.n} ${x.v}`)));
  };
  const tarra = h('input', { type: 'checkbox' }), kunto = h('select', {}, KUNNOT.map(k => h('option', {}, k || 'Ei merkitty'))), hinta = h('input', { type: 'text', inputmode: 'decimal', luokka: 'hintakentta' }), lahja = h('input', { type: 'checkbox' }), huom = h('textarea', { rows: 2, maxlength: 300 });
  if (m && osto.k === m.k && lukuna(osto.hinta)) { hinta.value = osto.hinta; tarra.checked = osto.luokka === 't'; if (osto.luokka === 'k') kunto.selectedIndex = KUNNOT.indexOf('Käytetty'); else if (osto.luokka === 'h') kunto.selectedIndex = KUNNOT.indexOf('Hyvä'); }
  const virhe = h('p', { luokka: 'virhe', 'aria-live': 'assertive' }), nappi = h('button', { luokka: 'paa', onclick: async () => {
    virhe.textContent = ''; if (!m && !nimi.value.trim()) { virhe.textContent = 'Kirjoita nimi.'; nimi.focus(); return; }
    nappi.disabled = true; nappi.textContent = 'Tallennetaan…';
    try {
      const t = await haku || {}, tieto = { tarra: tarra.checked, kunto: KUNNOT[kunto.selectedIndex], ostohinta: hinta.value, lahja: lahja.checked, huom: huom.value };
      const v = await kutsu('lisaa', { esine: m ? { ...tieto, nimi: m.nimi, vuodet: m.vuodet, tunnus: m.tunnus, hintaMin: t.hintaMin, hintaMax: t.hintaMax, hintaVuosi: t.hintaVuosi, hahmot: t.hahmot } : { ...tieto, nimi: nimi.value, vuodet: vuodet.value, tyyppi: valittuTyyppi() }, kuva: t.kuva || kuvaosa?.kuva || '' });
      if (t.kuva && m) { kuvat.set(m.tunnus, t.kuva); kanta.vie('kuvat', [[m.tunnus, t.kuva]]); }
      if (!m && d.opeta) opetaKuvasta('e:' + v.lisatty);
      valinnat.osasto = osasto(esine(v.lisatty));
      const kesken = kuvaosa?.kuva ? null : kuvaosa?.kesken; valinnat.q = ''; valinnat.sarja = ''; await takaisin(); ilmoita(`${m ? m.nimi : nimi.value.trim()} lisätty kokoelmaan${kesken ? '. Kuva tulee hetken päästä.' : ''}`);
      if (kesken) taustakuva({ id: v.lisatty, ...kesken });
    } catch (e) { virhe.textContent = e.message; nappi.disabled = false; nappi.textContent = 'Tallenna'; if (!m) tarkistaJo(); }
  } }, 'Tallenna');
  if (!m) { nimi.addEventListener('input', tarkistaNimi); tyyppi.addEventListener('change', tarkistaNimi); vuodet.addEventListener('input', tarkistaJo); tarkistaNimi(); }
  return [ylapalkki('Lisää kokoelmaan'), kuvaosa && kuvaosa.iso, h('div', { luokka: 'sisus' }, m ? null : jo, kuvaosa && kuvaosa.osa,
    m ? h('div', { luokka: 'vaihto' }, h('div', { style: 'display:grid;grid-template-columns:112px 1fr;gap:14px;align-items:center' }, kuva, h('span', {}, h('b', {}, m.nimi), h('span', {}, m.vuodet))))
      : h('div', { luokka: 'rivit' }, h('label', {}, h('span', {}, 'Nimi'), nimi), h('label', {}, h('span', {}, 'Vuodet', mukista), vuodet), vuosiehdot, h('label', {}, h('span', {}, 'Astia'), tyyppi)), m ? null : toinen,
    h('div', {}, h('p', { luokka: 'vaimea', style: 'padding-bottom:8px' }, 'Nämä voi jättää tyhjäksi'), h('div', { luokka: 'rivit' }, h('label', {}, h('span', {}, 'Tarra tallella'), tarra), h('label', {}, h('span', {}, 'Kunto'), kunto), h('label', {}, h('span', {}, 'Ostohinta (€)'), hinta),
      h('label', {}, h('span', {}, 'Lahja', h('small', {}, `Piilota: ${data.toinen || 'puoliso'} ei näe tätä`)), lahja), h('label', { luokka: 'pysty' }, h('span', {}, 'Muistiinpano'), huom))),
    virhe, nappi)].filter(Boolean);
};

/* ---------- Käynnistys ---------- */
const viesti = (otsikko, teksti, nappi) => { $('nakyma').replaceChildren(h('div', { luokka: 'tyhjaa', style: 'padding-top:20vh' }, kuvake('muki', 'tyhja'), h('h1', {}, otsikko), h('p', {}, teksti), nappi)); $('nakyma').querySelector('svg').style.cssText = 'width:110px;height:88px'; };
const vaaraKoodi = () => { muisti.kirjoita('koodi', ''); muisti.kirjoita('data', null); viesti('Avaa appi omasta linkistäsi', 'Linkissä pitää olla oma koodisi. Avaa se kerran, niin appi muistaa koodin.'); };
const eiYhteytta = () => viesti('Ei yhteyttä', 'Mukeja ei saatu haettua.', h('button', { luokka: 'paa', onclick: () => location.reload() }, 'Yritä uudelleen'));

(async () => {
  history.scrollRestoration = 'manual'; history.replaceState({ n: 'kokoelma', d: {}, syv: 0 }, '');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!koodi) return vaaraKoodi();
  const v = muisti.lue('data'); if (v?.koodi === koodi) data = v.data;
  try { luettelo = await (await fetch('luettelo.json')).json(); } catch { if (!data) return eiYhteytta(); }
  luettelo.mukit.forEach(m => tunnuksella.set(m.t, m));
  [kuvat, opetetut, tiedot] = await Promise.all(['kuvat', 'opetetut', 'tiedot'].map(kanta.kaikki));
  if (data) piirra();
  await paivita(); if (!data) return;
  haeMyynnit();
  for (const t of kuvaaOdottavat()) if (t.kerta < 2 && esine(t.id) && !esine(t.id).kuva) taustakuva({ ...t, kerta: t.kerta + 1 }); else eiOdota(t.id);
  if (!$('hylly') && nyt().n === 'kokoelma' && yhteys) piirra();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - haettu > 60000) paivita(); });
  addEventListener('online', paivita);
  if (!navigator.connection?.saveData) setTimeout(() => Tunnistus.esilataa(luettelo.versio).catch(() => {}), 4000);
})();
}
