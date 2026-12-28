/* Taustasäie: etsii kuvasta piirroskohdat (OpenCV). */
importScripts('opencv.js' + self.location.search, 'tunnistin.js');
const valmis = (async () => {
  let c = self.cv;
  if (c instanceof Promise) c = await c;
  if (!c.Mat) await new Promise(r => { c.onRuntimeInitialized = r; });
  self.cv = c;
})();
valmis.then(() => postMessage({ tyyppi: 'valmis' }), e => postMessage({ tyyppi: 'virhe', viesti: String(e) }));
onmessage = async ({ data: v }) => {
  await valmis;
  const cv = self.cv;
  try {
    const a = cv.matFromImageData(v.kuva), h = new cv.Mat(), k = new cv.Mat();
    cv.cvtColor(a, h, cv.COLOR_RGBA2GRAY);
    const f = 480 / Math.max(h.rows, h.cols);
    cv.resize(h, k, new cv.Size(Math.round(h.cols * f), Math.round(h.rows * f)), 0, 0, f < 1 ? cv.INTER_AREA : cv.INTER_CUBIC);
    const q = Tunnistin.piirteet(cv, k, 1200), w = k.cols, t = k.rows;
    [a, h, k].forEach(x => x.delete());
    postMessage({ tyyppi: 'piirteet', n: q.n, d: q.d, p: q.p, w, h: t });
  } catch (e) { postMessage({ tyyppi: 'virhe', viesti: typeof e === 'number' ? 'Kuvan käsittely ei onnistunut.' : String(e) }); }
};
