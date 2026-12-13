/* Naina v66 — Piper awaaz ka ONNX hissa (laptop par, bina internet).
 * Main page phoneme ids bhejta hai, yeh worker awaaz (PCM) bana kar lautata hai.
 * Sandesh:
 *   {t:"load", key, buf}                      -> {t:"loaded", key} | {t:"err", key, error}
 *   {t:"run", id, key, ids, sid, scales}      -> {t:"pcm", id, pcm(Float32Array), ms} | {t:"err", id, error}
 */
/* global ort */
importScripts("/piper/ort.wasm.min.js");
ort.env.wasm.wasmPaths = "/piper/";
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1;
ort.env.wasm.proxy = false;

const sessions = new Map(); // key -> InferenceSession

self.onmessage = async ({ data: m }) => {
  if (!m || typeof m !== "object") return;
  if (m.t === "load") {
    try {
      if (!sessions.has(m.key)) {
        const s = await ort.InferenceSession.create(new Uint8Array(m.buf), { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
        sessions.set(m.key, s);
      }
      self.postMessage({ t: "loaded", key: m.key });
    } catch (e) { self.postMessage({ t: "err", key: m.key, error: String((e && e.message) || e) }); }
    return;
  }
  if (m.t === "run") {
    const t0 = performance.now();
    try {
      const s = sessions.get(m.key);
      if (!s) throw new Error("voice not loaded");
      const ids = m.ids;
      const feeds = {
        input: new ort.Tensor("int64", BigInt64Array.from(ids, (x) => BigInt(x)), [1, ids.length]),
        input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
        scales: new ort.Tensor("float32", Float32Array.from(m.scales), [3]),
      };
      if (s.inputNames.includes("sid")) feeds.sid = new ort.Tensor("int64", BigInt64Array.from([BigInt(m.sid || 0)]), [1]);
      const out = await s.run(feeds);
      const pcm = Float32Array.from(out[s.outputNames[0]].data);
      self.postMessage({ t: "pcm", id: m.id, pcm, ms: Math.round(performance.now() - t0) }, [pcm.buffer]);
    } catch (e) { self.postMessage({ t: "err", id: m.id, error: String((e && e.message) || e) }); }
  }
};
