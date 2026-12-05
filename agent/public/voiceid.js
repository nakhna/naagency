// Naina — awaaz pehchaan (Version 18). Phone/laptop par hi chalta hai: awaaz ka "fingerprint" (512 ankon ki list) banata hai.
// Do fingerprint jitne mile-julte (cosine 1 ke paas), utni hi ek hi insaan ki awaaz hone ki sambhavna.
(function () {
  const ORT_VER = "1.20.1";
  const ORT_BASE = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VER}/dist/`;
  let session = null, initP = null;
  // Kaldi-jaisa 80-bin log-mel fbank (16 kHz) — povey window, DC hatao, pre-emphasis 0.97, snip_edges=false
  function makeFbank() {
    const SR = 16000, L = 400, SHIFT = 160, NFFT = 512, NB = 80, LOW = 20, HIGH = SR / 2 - 400;
    const win = new Float32Array(L);
    for (let i = 0; i < L; i++) win[i] = Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (L - 1)), 0.85);
    const mel = (f) => 1127 * Math.log(1 + f / 700);
    const mlo = mel(LOW), mhi = mel(HIGH), d = (mhi - mlo) / (NB + 1), nbin = NFFT / 2;
    const banks = [];
    for (let b = 0; b < NB; b++) {
      const l = mlo + b * d, c = mlo + (b + 1) * d, r = mlo + (b + 2) * d;
      const w = new Float32Array(nbin); let first = -1, last = -1;
      for (let i = 0; i < nbin; i++) {
        const m = mel((SR / NFFT) * i);
        if (m > l && m < r) { w[i] = m <= c ? (m - l) / (c - l) : (r - m) / (r - c); if (first < 0) first = i; last = i; }
      }
      banks.push({ w, first, last });
    }
    // FFT (radix-2)
    const cosT = new Float32Array(NFFT / 2), sinT = new Float32Array(NFFT / 2);
    for (let i = 0; i < NFFT / 2; i++) { cosT[i] = Math.cos((2 * Math.PI * i) / NFFT); sinT[i] = -Math.sin((2 * Math.PI * i) / NFFT); }
    const rev = new Uint16Array(NFFT); for (let i = 0, j = 0; i < NFFT; i++) { rev[i] = j; let bit = NFFT >> 1; while (j & bit) { j ^= bit; bit >>= 1; } j |= bit; }
    function fft(re, im) {
      for (let i = 0; i < NFFT; i++) { const j = rev[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let size = 2; size <= NFFT; size <<= 1) {
        const half = size >> 1, step = NFFT / size;
        for (let s = 0; s < NFFT; s += size) for (let k = 0; k < half; k++) {
          const c = cosT[k * step], sn = sinT[k * step], a = s + k, b = a + half;
          const tr = re[b] * c - im[b] * sn, ti = re[b] * sn + im[b] * c;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
    const EPS = 1.1920928955078125e-7;
    return function fbank(x) { // x: Float32Array 16 kHz -> Float32Array [T*80], T
      const N = x.length, T = Math.floor((N + SHIFT / 2) / SHIFT);
      const out = new Float32Array(T * NB), re = new Float32Array(NFFT), im = new Float32Array(NFFT), fr = new Float32Array(L);
      for (let t = 0; t < T; t++) {
        const start = t * SHIFT + SHIFT / 2 - L / 2;
        let mean = 0;
        for (let i = 0; i < L; i++) { let s = start + i; if (s < 0) s = -s - 1; else if (s >= N) s = 2 * N - 1 - s; fr[i] = x[Math.max(0, Math.min(N - 1, s))]; mean += fr[i]; }
        mean /= L;
        for (let i = 0; i < L; i++) fr[i] -= mean;
        for (let i = L - 1; i > 0; i--) fr[i] -= 0.97 * fr[i - 1];
        fr[0] -= 0.97 * fr[0];
        re.fill(0); im.fill(0);
        for (let i = 0; i < L; i++) re[i] = fr[i] * win[i];
        fft(re, im);
        for (let b = 0; b < NB; b++) {
          const { w, first, last } = banks[b]; let e = 0;
          for (let i = first; i <= last; i++) e += w[i] * (re[i] * re[i] + im[i] * im[i]);
          out[t * NB + b] = Math.log(Math.max(e, EPS));
        }
      }
      return { feats: out, T };
    };
  }
  const fbank = makeFbank();
  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("load " + src)); document.head.appendChild(s); });
  }
  /** Model (~30 MB, do hisse) — pehli baar download, phir phone/laptop mein hi rakha (Cache) */
  async function loadModel() {
    const parts = ["/models/campplus.part1?v=1", "/models/campplus.part2?v=1"];
    let cache = null;
    try { cache = await caches.open("naina-voiceid-v1"); } catch { /* cache na ho to seedha */ }
    const bufs = [];
    for (const u of parts) {
      let r = cache ? await cache.match(u) : null;
      if (!r) { r = await fetch(u); if (!r.ok) throw new Error("model " + r.status); if (cache) { try { await cache.put(u, r.clone()); } catch { /* */ } } }
      bufs.push(new Uint8Array(await r.arrayBuffer()));
    }
    const all = new Uint8Array(bufs[0].length + bufs[1].length);
    all.set(bufs[0], 0); all.set(bufs[1], bufs[0].length);
    return all;
  }
  async function init() {
    if (initP) return initP;
    initP = (async () => {
      if (!window.ort) await loadScript(ORT_BASE + "ort.wasm.min.js");
      window.ort.env.wasm.wasmPaths = ORT_BASE;
      window.ort.env.wasm.numThreads = 1;
      session = await window.ort.InferenceSession.create(await loadModel(), { executionProviders: ["wasm"] });
      return true;
    })();
    initP.catch(() => { initP = null; });
    return initP;
  }
  /** x: Float32Array (16 kHz, -1..1) -> L2-normalized Float32Array(512) */
  async function embed(x) {
    await init();
    const { feats, T } = fbank(x);
    if (T < 50) return null; // 0.5 sec se kam — bharosa nahi
    const mean = new Float32Array(80);
    for (let t = 0; t < T; t++) for (let b = 0; b < 80; b++) mean[b] += feats[t * 80 + b];
    for (let b = 0; b < 80; b++) mean[b] /= T;
    for (let t = 0; t < T; t++) for (let b = 0; b < 80; b++) feats[t * 80 + b] -= mean[b];
    const out = await session.run({ x: new window.ort.Tensor("float32", feats, [1, T, 80]) });
    const e = out.embedding.data; let n = 0;
    for (let i = 0; i < e.length; i++) n += e[i] * e[i];
    n = Math.sqrt(n) || 1;
    const v = new Float32Array(e.length); for (let i = 0; i < e.length; i++) v[i] = e[i] / n;
    return v;
  }
  function cos(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  window.VoiceID = { init, embed, cos };
})();
