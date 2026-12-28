/* Mukin tunnistus: vertaa kuvan piirroskohtia (ORB) mukien tunnistetietoihin. Ei tekoälyä, ei verkkoa. */
(function (g) {
  const SUHDE = 0.8;
  function piirteet(cv, harmaa, n) {
    const orb = new cv.ORB(n); orb.setFastThreshold(8);
    const k = new cv.KeyPointVector(), d = new cv.Mat(), m = new cv.Mat();
    orb.detectAndCompute(harmaa, m, k, d);
    const c = k.size(), jarj = [];
    for (let i = 0; i < c; i++) { const a = k.get(i); jarj.push([a.response, i, a.pt.x, a.pt.y]); }
    jarj.sort((a, b) => b[0] - a[0]);
    const p = new Float32Array(2 * c), b = new Uint8Array(32 * c);
    jarj.forEach(([, i, x, y], j) => { p[2 * j] = x; p[2 * j + 1] = y; b.set(d.data.subarray(32 * i, 32 * i + 32), 32 * j); });
    [orb, k, d, m].forEach(x => x.delete());
    return { n: c, p, d: new Uint32Array(b.buffer) };
  }
  function pop(v) { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; }
  function parit(q, nq, r, nr) {
    const Q = q.d, R = r.d, ulos = [];
    nq = Math.min(nq, q.n); nr = Math.min(nr, r.n);
    if (nr < 2) return ulos;
    for (let i = 0; i < nq; i++) {
      const o = i * 8, a = Q[o], b = Q[o + 1], c = Q[o + 2], d = Q[o + 3], e = Q[o + 4], f = Q[o + 5], h = Q[o + 6], l = Q[o + 7];
      let x = 999, y = 999, z = -1;
      for (let j = 0, t = 0; j < nr; j++, t += 8) {
        let s = pop(a ^ R[t]) + pop(b ^ R[t + 1]) + pop(c ^ R[t + 2]);
        if (s >= y) continue;
        s += pop(d ^ R[t + 3]) + pop(e ^ R[t + 4]);
        if (s >= y) continue;
        s += pop(f ^ R[t + 5]) + pop(h ^ R[t + 6]) + pop(l ^ R[t + 7]);
        if (s < x) { y = x; x = s; z = j; } else if (s < y) y = s;
      }
      if (x < SUHDE * y) ulos.push(i, z);
    }
    return ulos;
  }
  /* Nopea sijaintitarkistus: kolmen pisteen asento (affiini), satunnaisotanta. Palauttaa eri osumakohdat ja lähellä olevat parit. */
  function sijainti(qp, rp, m, kierrokset = 700, raja = 14) {
    const n = m.length / 2, tyhja = { s: 0, l: [] }; if (n < 5) return tyhja;
    const X = new Float32Array(n), Y = new Float32Array(n), U = new Float32Array(n), V = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = m[2 * i], b = m[2 * i + 1]; X[i] = qp[2 * a]; Y[i] = qp[2 * a + 1]; U[i] = rp[2 * b]; V[i] = rp[2 * b + 1]; }
    let siemen = 12345; const arpa = () => { siemen ^= siemen << 13; siemen ^= siemen >>> 17; siemen ^= siemen << 5; return (siemen >>> 0) % n; };
    let paras = 0, P = null; const r2 = raja * raja;
    for (let k = 0; k < kierrokset; k++) {
      const i = arpa(), j = arpa(), h = arpa(); if (i === j || j === h || i === h) continue;
      const x1 = X[j] - X[i], y1 = Y[j] - Y[i], x2 = X[h] - X[i], y2 = Y[h] - Y[i], D = x1 * y2 - x2 * y1; if (Math.abs(D) < 150) continue;
      const u1 = U[j] - U[i], v1 = V[j] - V[i], u2 = U[h] - U[i], v2 = V[h] - V[i];
      const a = (u1 * y2 - u2 * y1) / D, b = (x1 * u2 - x2 * u1) / D, c = (v1 * y2 - v2 * y1) / D, d = (x1 * v2 - x2 * v1) / D, det = a * d - b * c;
      if (det < 0.15 || det > 12) continue;
      const e = a * a + b * b + c * c + d * d; if (e > 6 * det) continue;
      const tx = U[i] - a * X[i] - b * Y[i], ty = V[i] - c * X[i] - d * Y[i]; let s = 0;
      for (let t = 0; t < n; t++) { const ex = a * X[t] + b * Y[t] + tx - U[t], ey = c * X[t] + d * Y[t] + ty - V[t]; if (ex * ex + ey * ey < r2) s++; }
      if (s > paras) { paras = s; P = [a, b, tx, c, d, ty]; }
    }
    if (!P) return tyhja;
    const l = [], er = new Set(), eq = new Set();
    for (let t = 0; t < n; t++) { const ex = P[0] * X[t] + P[1] * Y[t] + P[2] - U[t], ey = P[3] * X[t] + P[4] * Y[t] + P[5] - V[t], e = ex * ex + ey * ey; if (e < 9 * r2) l.push(m[2 * t], m[2 * t + 1]); if (e < r2) { er.add(Math.round(U[t] / 6) * 1000 + Math.round(V[t] / 6)); eq.add(Math.round(X[t] / 6) * 1000 + Math.round(Y[t] / 6)); } }
    return { s: Math.min(er.size, eq.size), l };
  }
  /* Opetettu muki: vain kuvan keskiosan kohdat, ettei tausta tule mukaan. Koordinaatit mallikuvien kokoon. */
  function keskiosa(q, lev, kork, osuus = 0.6) {
    const p = [], d = [], f = 480 / Math.max(lev, kork);
    for (let i = 0; i < q.n; i++) { const x = q.p[2 * i], y = q.p[2 * i + 1]; if (Math.abs(x / lev - 0.5) < osuus / 2 && Math.abs(y / kork - 0.5) < osuus / 2) { p.push(x * f, y * f); for (let k = 0; k < 8; k++) d.push(q.d[8 * i + k]); } }
    return { n: p.length / 2, p: Float32Array.from(p), d: Uint32Array.from(d) };
  }
  g.Tunnistin = { piirteet, parit, sijainti, keskiosa };
})(typeof self !== 'undefined' ? self : globalThis);
if (typeof module !== 'undefined') module.exports = globalThis.Tunnistin || self.Tunnistin;
