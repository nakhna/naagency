// Naina — chehre se pehchaan (Version 1). Phone/laptop par hi chalta hai.
// Camera se chehra dekh kar uska "face-print" (128 ankon ki list) banata hai.
// Do face-print jitne paas (euclidean doori jitni kam), utni hi ek hi insaan hone ki sambhavna.
// Chehre ki photo kahin save nahi hoti — sirf yeh 128  anke, aur woh bhi device ke andar.
(function () {
  const FA_SRC = "/faceapi.js";
  const MODEL_URI = "/models/face";
  // Doori (euclidean) — jitni kam utna pakka ek hi insaan:
  //   <= MATCH : pakka wahi insaan
  //   <= NEAR  : shayad wahi (par pakka nahi -> naam poochho)
  //   >  NEAR  : alag/naya chehra
  const MATCH = 0.50, NEAR = 0.58;
  let faceapi = null, initP = null, ready = false;

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = () => rej(new Error("load " + src));
      document.head.appendChild(s);
    });
  }

  async function init() {
    if (initP) return initP;
    initP = (async () => {
      if (!window.faceapi) await loadScript(FA_SRC);
      faceapi = window.faceapi;
      if (!faceapi) throw new Error("faceapi load nahi hua");
      // Backend: pehle webgl (tez), na chale to cpu
      try { await faceapi.tf.setBackend("webgl"); await faceapi.tf.ready(); }
      catch { try { await faceapi.tf.setBackend("cpu"); await faceapi.tf.ready(); } catch { /* */ } }
      // Teen model: chehra dhoondhne wala + landmarks (seedha karne) + pehchaan (128 anke)
      await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URI);
      await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URI);
      await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URI);
      ready = true;
      return true;
    })();
    initP.catch(() => { initP = null; });
    return initP;
  }

  const OPTS = () => new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });

  /** src: <video>/<canvas>/<img> -> { descriptor:Float32Array(128), score, box } ya null (chehra nahi mila) */
  async function embed(src) {
    await init();
    const r = await faceapi.detectSingleFace(src, OPTS()).withFaceLandmarks().withFaceDescriptor();
    if (!r || !r.descriptor) return null;
    const d = r.descriptor;
    const v = new Float32Array(d.length);
    for (let i = 0; i < d.length; i++) v[i] = d[i];
    return { descriptor: v, score: r.detection ? r.detection.score : 0, box: r.detection ? r.detection.box : null };
  }

  /** do face-print ke beech euclidean doori (jitni kam utna ek jaisa) */
  function dist(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; }
    return Math.sqrt(s);
  }

  /** enrolled list [{id,name,face}] mein se sabse paas wala dhoondho.
   *  lautata hai { id, name, d, verdict } — verdict: "match" | "near" | "none" */
  function best(descriptor, enrolled) {
    let bId = null, bName = null, bD = Infinity;
    for (const e of (enrolled || [])) {
      if (!e || !e.face) continue;
      const d = dist(descriptor, e.face);
      if (d < bD) { bD = d; bId = e.id; bName = e.name; }
    }
    const verdict = bD <= MATCH ? "match" : (bD <= NEAR ? "near" : "none");
    return { id: bId, name: bName, d: bD === Infinity ? null : bD, verdict };
  }

  window.FaceID = {
    init, embed, dist, best,
    get ready() { return ready; },
    MATCH, NEAR,
  };
})();
