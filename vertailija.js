/* Taustasäie: vertaa kuvan kohtia yhden osan mukeihin. Nopea SIMD-versio (vertaa.wat), varalla tavallinen JS. */
importScripts('tunnistin.js');
const WASM = 'AGFzbQEAAAABCgFgBX9/f39/AX8CCAEBZQFtAgABAwIBAAcJAQVwYXJpdAAACoACAf0BAgh/A3sCQANAIAUgAU8NASAA/QAEACENIAD9AAQQIQ5B5wchCUHnByEKQX8hC0EAIQYgAiEHAkADQCAGIANPDQEgDSAH/QAEAP1R/WIgDiAH/QAEEP1R/WL9bv19/X8hDyAPIA8gD/0NCAkKCwwNDg8AAQIDBAUGB/2uASEPIA/9GwAgD/0bAWohCCAIIApJBEAgCCAJSQRAIAkhCiAIIQkgBiELBSAIIQoLCyAHQSBqIQcgBkEBaiEGDAALCyAJQQVsIApBBGxJBEAgBCAFNgIAIAQgCzYCBCAEQQhqIQQgDEEBaiEMCyAAQSBqIQAgBUEBaiEFDAALCyAMCw==';
const ULOS = 40000, ALKU = 65536;
let mukit = [], muisti = null, parit = null, loppu = ALKU;
try {
  muisti = new WebAssembly.Memory({ initial: 2 });
  parit = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob(WASM), c => c.charCodeAt(0))), { e: { m: muisti } }).exports.parit;
} catch { parit = null; }
function lisaa(m) {
  if (parit) {
    const t = m.n * 32, puuttuu = loppu + t - muisti.buffer.byteLength;
    if (puuttuu > 0) muisti.grow(Math.ceil(puuttuu / 65536) + 8);
    new Uint32Array(muisti.buffer, loppu, m.n * 8).set(m.d); m.a = loppu; loppu += t; m.d = null;
  }
  mukit.push(m);
}
onmessage = ({ data: v }) => {
  if (v.mukit) { v.mukit.forEach(lisaa); return; }
  if (v.unohda) { mukit = mukit.filter(m => m.i !== v.unohda); return; }
  if (parit) new Uint32Array(muisti.buffer, 0, v.n * 8).set(v.d);
  const ulos = [];
  for (const m of mukit) {
    let o;
    if (parit) { const c = parit(0, v.n, m.a, m.n, ULOS); o = new Uint32Array(muisti.buffer, ULOS, 2 * c); } else o = Tunnistin.parit(v, v.n, m, m.n);
    if (o.length < 10) continue;
    const { s } = Tunnistin.sijainti(v.p, m.p, o);
    if (s > 4) ulos.push({ i: m.i, p: s });
  }
  postMessage(ulos);
};
