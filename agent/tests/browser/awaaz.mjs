// v73: browser jaanch ke liye nakli "bolne jaisi" awaaz (WAV) — asli shabd nahi, par boli jaisi:
// ladki jaisi pitch (~200 Hz) + harmonics, har "shabd" ek jhonka (180–300 ms), beech mein chhoti chuppi (< 0.8 s, taaki Naina baat poori na maane).
// Har nakli sawal mein jhonkon ki ginti alag hai — nakli Gemini isi ginti se pehchaanta hai ki POORI awaaz pahunchi (pehla/aakhri shabd kata nahi).
export const RATE = 48000;

/** jhonke: [[lambai sec, chuppi sec baad mein], ...] */
export function bolneJaisi(jhonke, { aage = 2.5, peeche = 3.0, rate = RATE } = {}) {
  const speech = jhonke.reduce((a, [d, g]) => a + d + g, 0);
  const n = Math.round((aage + speech + peeche) * rate);
  const out = new Float32Array(n);
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
  for (let i = 0; i < n; i++) out[i] = rnd() * 0.002; // halka kamre ka shor (bilkul sannata nahi)
  let t = aage;
  jhonke.forEach(([d, g], k) => {
    const s0 = Math.round(t * rate), len = Math.round(d * rate);
    const f0 = 190 + (k % 3) * 18; let ph = 0;
    for (let i = 0; i < len; i++) {
      const x = i / len, env = Math.sin(Math.PI * x) ** 0.6; // shabd ka utaar-chadhaav
      const f = f0 * (1 + 0.08 * Math.sin(2 * Math.PI * 3 * x)); ph += (2 * Math.PI * f) / rate;
      let v = 0; for (let h = 1; h <= 14; h++) v += Math.sin(h * ph) / h ** 0.9 * (h === 3 || h === 4 ? 1.4 : 1);
      out[s0 + i] += 0.12 * env * v + rnd() * 0.01 * env;
    }
    t += d + g;
  });
  return { samples: out, speech, aage };
}

export function wav16(samples, rate = RATE) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write("WAVE", 8); b.write("fmt ", 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return b;
}

/** Aayi hui WAV (16-bit mono) mein jhonke gino: 20 ms ke tukde, zor > chotI ka 12% = boli; 120 ms+ chuppi = agla jhonka */
export function jhonkeGino(buf) {
  const rate = buf.readUInt32LE(24), ch = buf.readUInt16LE(22), bits = buf.readUInt16LE(34);
  let off = 12; while (off + 8 <= buf.length && buf.toString("ascii", off, off + 4) !== "data") off += 8 + buf.readUInt32LE(off + 4);
  const data = buf.subarray(off + 8), n = Math.floor(data.length / 2), fl = Math.round(rate * 0.02);
  const rms = [];
  for (let i = 0; i + fl <= n; i += fl) { let s = 0; for (let j = 0; j < fl; j++) { const v = data.readInt16LE((i + j) * 2) / 32768; s += v * v; } rms.push(Math.sqrt(s / fl)); }
  const peak = Math.max(0, ...rms), thr = Math.max(peak * 0.12, 0.004);
  let count = 0, quiet = 99, first = -1, last = -1; const seg = [];
  rms.forEach((r, i) => { if (r > thr) { if (quiet >= 6) { count++; seg.push([i, i]); } seg[seg.length - 1][1] = i; quiet = 0; if (first < 0) first = i; last = i; } else quiet++; });
  // seg: har jhonka [shuru, ant] sec mein — ginti galat ho to log mein dikhe kahan toota/juda
  return { rate, ch, bits, secs: n / rate, count, lambai: first < 0 ? 0 : +((last - first + 1) * 0.02).toFixed(2), aage: first < 0 ? -1 : first * 0.02, peeche: last < 0 ? -1 : (rms.length - 1 - last) * 0.02, peak,
    seg: seg.map(([x, y]) => [+(x * 0.02).toFixed(2), +((y + 1) * 0.02).toFixed(2)]) };
}

// Pehchaan: pehle shabd ki shuruaat se aakhri ke ant tak ki lambai (6 wala 2.6 s, 9 wala 3.8 s).
// Ginti par nahi: CI ke Chrome mein shuru ke shabdon ke beech ki chuppi kabhi bhar jaati hai (2-3 shabd ek gine jaate hain), lambai sahi rehti hai.
// Pehla shabd kata = recording shabd ke beech se shuru (aage ki chuppi ~0, alag jaanch); aakhri kata = lambai chhoti.
export function pehchano(g) {
  let best = null;
  for (const [k, s] of Object.entries(SAWAL)) {
    const want = s.jhonke.reduce((a, [d, gp]) => a + d + gp, 0), diff = g.lambai - want;
    if (diff >= -0.3 && diff <= 0.6 && (!best || Math.abs(diff) < Math.abs(best.diff))) best = { k: +k, want, diff, ...s };
  }
  return best;
}

// Nakli sawal: ginti alag-alag (6 aur 9) — Hinglish sawal jo asli client bolta
export const SAWAL = {
  6: { text: "Naina abhi kitni trade khuli hain", jhonke: [[0.22, 0.2], [0.28, 0.22], [0.2, 0.18], [0.3, 0.25], [0.24, 0.2], [0.3, 0]] },
  9: { text: "abhi kitni trade khuli hain", jhonke: [[0.2, 0.18], [0.26, 0.2], [0.22, 0.24], [0.18, 0.2], [0.3, 0.22], [0.24, 0.18], [0.2, 0.25], [0.28, 0.2], [0.26, 0]] },
};
