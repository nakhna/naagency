// Nakli: gold M15 bhav 150 din + seedhi EA (step 3.00 = 300 points, lot x1.5, TP: ausat + 1.00)
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const now = Math.floor(Date.now() / 1000), start = now - 150 * 86400, T = [], H = [], L = [];
let p = 2000;
for (let t = start; t < now - 3600; t += 900) { const o = p; p += (2000 - p) * 0.003 + (rnd() - 0.5) * 4 + (rnd() < 0.01 ? (rnd() - 0.5) * 40 : 0); T.push(t); H.push(Math.round(Math.max(o, p) * 100 + rnd() * 50)); L.push(Math.round(Math.min(o, p) * 100 - rnd() * 50)); }
const rows = []; let pos = 1; let cyc = null;
for (let i = 0; i < T.length; i++) {
  const lo = L[i] / 100, hi = H[i] / 100, t = T[i];
  if (!cyc) { const pr = (H[i] + L[i]) / 200; cyc = { e: [{ p: pr, v: 0.01, pos: pos++, t }] }; rows.push([t, 0, 0, 0, 0.01, pr, 0, 2258, cyc.e[0].pos]); continue; }
  const last = cyc.e[cyc.e.length - 1];
  if (lo <= last.p - 3 && cyc.e.length < 14) { const v = Math.round(last.v * 1.5 * 100) / 100; const pr = last.p - 3; cyc.e.push({ p: pr, v, pos: pos++, t }); rows.push([t + 60, 0, 0, 0, v, pr, 0, 2258, pos - 1]); }
  const tot = cyc.e.reduce((a, e) => a + e.v, 0), avg = cyc.e.reduce((a, e) => a + e.v * e.p, 0) / tot;
  if (hi >= avg + 1) { const ex = avg + 1; for (const e of cyc.e) rows.push([t + 120, 0, 1, 1, e.v, ex, Math.round((ex - e.p) * e.v * 100 * 100) / 100, 2258, e.pos]); cyc = null; }
}
const days = {};
for (const r of rows) { const d = new Date((r[0] + 19800) * 1000).toISOString().slice(0, 10); const g = days[d] ||= { o: 0, ob: 0, os: 0, c: 0, r: 0, w: 0, l: 0, lots: 0, m: {}, s: {} };
  const m = g.m["2258"] ||= [0, 0, 0]; const s = g.s["XAUUSD"] ||= [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  if (r[3] === 0) { g.o++; g.ob++; m[0]++; s[0]++; s[2]++; g.lots += r[4]; s[9] += r[4]; } else { g.c++; g.r += r[6]; m[1]++; m[2] += r[6]; s[1]++; s[6] += r[6]; if (r[6] > 0) { g.w++; s[4]++; } else if (r[6] < 0) { g.l++; s[5]++; } } }
const ops = [[start - 86400, 2, 1000, "Deposit"], [start + 60 * 86400, 2, 500, "Deposit"], [start + 100 * 86400, 2, -200, "Withdrawal"]];
const body = { v: 1, account: { login: 1004, server: "S" }, hist: { days, ops, deals: { syms: ["XAUUSD"], rows }, first: start - 86400 }, px: { XAUUSD: { digits: 2, point: 0.01, t: T, h: H, l: L } },
  eafiles: { sig: "x", items: [{ name: "LadderEA.mq5", kind: "code", text: "input int MagicNumber = 2258; // EA ki pehchaan\ninput int Step = 300; // do trades ke beech points\ninput double LotMultiplier = 1.5; // har nayi trade ka lot kitna guna\ninput double Lot = 0.01; // pehli trade\n" }] } };
console.log(JSON.stringify(body));
console.error("trades:", rows.length, "days:", Object.keys(days).length);
