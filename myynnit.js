/* Huuto.netissä myydyt mukit: päättelee myynti-ilmoituksen otsikosta, mistä mukista on kyse. Epäselvä otsikko jätetään pois,
   koska väärän version hinta olisi pahempi kuin puuttuva. Ei selaimen palveluja, joten sama koodi toimii testeissä. */
'use strict';
const Myynnit = (() => {
  /* Muut astiat, erät ja kortit eivät kerro yhden mukin hintaa */
  const EI_MUKI = /kulho|lauta[ns]|kannu|kaadin|purkki|purnukka|tarjotin|minimuk|mini muk|emali|termos|pullo\b|kortti|kortit|kulkematon|lusik|aterim|juliste|pussuk|yamaka|servie|pannu|figuur|combo|setti|\berä\b|kokoelma|kansi\b|kannet|laatikko|muke(ja|ihin)|mukia\b|mukit\b|muumi 80|\b([2-9]|\d\d+) ?(kpl|kappal|mukia|x\b)/;
  const VARIT = { violetti: /violet|lila\b|liila/, keltainen: /keltai/, vihrea: /vihre/, turkoosi: /turkoo/, sininen: /sini[ns]/, punainen: /(?<!vaalean ?)punai/, vaaleanpunainen: /vaalean ?punai|pinkki/, lila: /lila\b|liila|violet/,
    aprikoosi: /aprikoo/, marmeladi: /marmela/, harmaa: /harma/, puuteri: /puuteri/, fuksia: /fuksia/, roosa: /roosa/ };
  const VARISANA = { violetti: 'violetti', keltainen: 'keltainen', vihreä: 'vihrea', nurmenvihreä: 'vihrea', turkoosi: 'turkoosi', sininen: 'sininen', punainen: 'punainen', vaaleanpunainen: 'vaaleanpunainen', lila: 'lila', liila: 'lila', aprikoosi: 'aprikoosi', marmeladi: 'marmeladi', harmaa: 'harmaa', puuteri: 'puuteri', fuksia: 'fuksia' };
  const HAHMOT = new Set('muumipeikko muumimamma muumipappa niiskuneiti niisku pikku myy nuuskamuikkunen nipsu haisuli hemuli mymmeli tuutikki tiuhti viuhti mörkö vilijonkka hattivatit hosuli sosuli ninni miisa taikuri ja'.split(' '));
  /* Mukit, joista käytetään ilmoituksissa muuta nimeä kuin luettelossa, ja hahmomukit, joiden nimestä puuttuu väri */
  const NIMET = { 'tumma-roosa-muumimamma': ['tumma roosa'], 'tumma-keltainen-pikku-myy': ['tumma keltainen'], 'tummanvihrea-ongella': ['tumma vihreä', 'ongella'], 'tummansininen-pullopostia': ['pullopostia', 'tumma sininen'],
    'sininen-maalaavat-muumit': ['maalaavat muumit'], vihrea: ['vihreä sarjakuva'], roosa: ['roosa sarjakuva'], keltainen: ['keltainen sarjakuva'], 'stockmann-150v': ['stockmann'], 'moominvalley-park-japan-2019': ['moominvalley park japan'],
    'pida-ruotsi-siistina-itameri': ['pidä ruotsi siistinä', 'håll sverige rent', 'pidä vedet puhtaina'], 'matkalla-finnair-100-vuotta-2023': ['finnair'], 'purjehtien-tahmatassun-tuutikin-kanssa': ['purjehtien tahmatassun'],
    'rakkaus-30-juhlavuoden-erikoismuki-2026': ['rakkaus 30'], 'hento-lumisade': ['hento lumisade'], 'esi-isa': ['esi isä'], millenium: ['millenium', 'millennium'],
    // Pelkkä hahmon nimi voi tarkoittaa näitäkin, jolloin vuosi tai väri ratkaisee
    'muumipappa-purjehtii': ['muumipappa purjehtii', 'muumipappa'], 'muumipappa-tuumiskelee': ['muumipappa tuumiskelee', 'muumipappa'], 'muumimamma-ja-marjat': ['muumimamma ja marjat', 'muumimamma'],
    'muumipeikko-jaalla': ['muumipeikko jäällä', 'muumipeikko'], 'pikku-myy-liukumaessa': ['pikku myy liukumäessä', 'pikku myy'], 'pikku-myy-niitylla': ['pikku myy niityllä', 'pikku myy'] };
  const VARI = { hemuli: 'violetti', 'niiskuneiti-vaaleanpunainen': 'vaaleanpunainen', 'muumipappa-purjehtii': 'sininen' };

  const siisti = s => String(s || '').toLowerCase().replace(/pikkumyy/g, 'pikku myy').replace(/muuminpäivä/g, 'muumin päivä').replace(/tulen ?he(nki|ng)/g, 'tulenhe$1').replace(/tuu-tikki/g, 'tuutikki').replace(/viljonkka/g, 'vilijonkka').replace(/kesätanssi\b/g, 'kesätanssit')
    .replace(/\bhra\b/g, 'herra').replace(/tumman?[ -]?(roosa|keltainen|vihreä|sininen)/g, 'tumma $1').replace(/muumi[ -]?(peikko|mamma|pappa)/g, 'muumi$1').replace(/niisku neiti/g, 'niiskuneiti').replace(/nuuska muikkunen/g, 'nuuskamuikkunen');
  const sanat = s => siisti(s).replace(/\([^)]*\)|0[,.]\d ?l\b/g, ' ').replace(/[^a-zåäö0-9]+/g, ' ').trim().split(' ').filter(x => x && !/^(muumimuki|muki|arabia|\d{4})$/.test(x));
  const vuodet = s => (String(s).match(/(?<!\d)(199\d|20[0-4]\d)(?!\d)/g) || []).map(Number);

  /* ehdokkaat: [{ k, tunnus, nimet: [...], vuodet: '2002–2008' }] → valmiit vertailutiedot */
  function valmistele(ehdokkaat) {
    return ehdokkaat.flatMap(e => {
      const v = vuodet(e.vuodet), loppu = /[–-]\s*$/.test(e.vuodet) ? 9999 : v[v.length - 1] || 9999, iso = /abc [a-z] /i.test(e.nimet[0] + ' ') ? null : /0,4/.test(e.nimet.join(' '));   // ABC-kirjainmukeista ei ole kuin iso koko
      return [...new Set((NIMET[e.tunnus] || e.nimet).map(n => sanat(n).join(' ')))].filter(Boolean).map(n => {
        const s = n.split(' '), oma = NIMET[e.tunnus] ? null : s.map(x => VARISANA[x]).find(Boolean), ydin = oma && s.length > 1 ? s.filter(x => !VARISANA[x]) : s;
        return { k: e.k, ydin, vari: oma || VARI[e.tunnus] || '', hahmo: ydin.every(x => HAHMOT.has(x)), alku: v[0] || 0, loppu, iso };
      });
    });
  }

  function kohde(otsikko, valmiit) {
    const t = siisti(otsikko), lasten = /lasten/.test(t);
    if (EI_MUKI.test(t) || (lasten && !/muumityttö|muumipoika/.test(t))) return null;
    const on = new Set(t.replace(/0[,.]\d+ ?l?\b/g, ' ').replace(/[^a-zåäö0-9]+/g, ' ').trim().split(' ')), v = vuodet(t), iso = /0[,.]4|4 ?dl/.test(t), varit = Object.keys(VARIT).filter(x => VARIT[x].test(t));
    let l = valmiit.filter(e => (e.iso === null || e.iso === iso) && e.ydin.every(s => on.has(s)) && (!v.length || !e.alku || v.some(y => y >= e.alku && y <= e.loppu)));
    if (l.some(e => !e.hahmo)) l = l.filter(e => !e.hahmo);                                    // "Rakkaus, Muumipeikko ja Niiskuneiti" on Rakkaus
    const pisin = [...l].sort((a, b) => b.ydin.join('').length - a.ydin.join('').length)[0]; if (!pisin) return null;
    if (l.some(e => e.ydin.some(s => !pisin.ydin.includes(s)))) return null;                    // kaksi eri mukia samassa otsikossa
    l = l.filter(e => e.ydin.length === pisin.ydin.length);
    if (v.length && l.some(e => e.alku === v[0])) l = l.filter(e => e.alku === v[0]);
    if (varit.length && l.some(e => e.vari)) { const s = l.filter(e => varit.includes(e.vari)); l = s.length ? s : l.filter(e => !e.vari); }
    if (!varit.length && l.some(e => !e.vari && !e.hahmo)) l = l.filter(e => !e.vari);          // pelkkä "Rakkaus" ei ole sininen Rakkaus
    const k = new Set(l.map(e => e.k)); return k.size === 1 ? l[0].k : null;
  }

  /* rivit: [{ otsikko, hinta, pvm, luokka, id }] → Map(k → myynnit, uusin ensin) */
  function ryhmittele(rivit, ehdokkaat) {
    const valmiit = valmistele(ehdokkaat), m = new Map();
    for (const r of rivit) { const k = kohde(r.otsikko, valmiit); if (k) m.set(k, [...(m.get(k) || []), r]); }
    m.forEach(l => l.sort((a, b) => b.pvm.localeCompare(a.pvm))); return m;
  }
  return { valmistele, kohde, ryhmittele };
})();
if (typeof module !== 'undefined') module.exports = Myynnit;
