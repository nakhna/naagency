// v66 naap (suite ka hissa nahi): ASLI laptop Ollama ke saath poora raasta — server -> app (localai.js) -> Ollama -> server.
// Chalane ke liye is computer par Ollama + qwen2.5:3b chahiye. Har sawal: sawal bhejne se pehle shabd tak ka samay (ms) + jawab.
import fs from "node:fs"; import vm from "node:vm"; import http from "node:http";
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_LAPTOP66";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fake = http.createServer((q, r) => { q.resume(); q.on("end", async () => { const j = JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: "GEMINI-JAWAB (nakli)." }] } }] }); await sleep(900); // asli Gemini ~1 sec
  if (/stream/.test(q.url)) { r.writeHead(200, { "content-type": "text/event-stream" }); r.end("data: " + j + "\r\n\r\n"); } else { r.writeHead(200, { "content-type": "application/json" }); r.end(j); } }); });
await new Promise((r) => fake.listen(8797, "127.0.0.1", r));
const now = Math.floor(Date.now() / 1000);
const pos = (k, sym, side, lot, pr, mg) => ({ ticket: 7000 + k, symbol: sym, type: side, volume: lot, price_open: 2300, price_current: 2301, profit: pr, swap: 0, magic: mg, comment: "", time: now - 3600 });
const deal = (k, sym, pr, mg) => ({ ticket: 9000 + k, time: now - 5000 + k * 30, symbol: sym, type: k % 2, entry: 1, volume: 0.02, price: 2300, profit: pr, swap: 0, commission: -0.1, magic: mg, comment: "", position_id: 5000 + k });
const mk = (login, positions, deals) => ({ account: { login, server: "S" }, terminal: { id: "t" + login, path: "p", running: true, connected: true, trade_allowed: true }, live: { balance: 10000, equity: 10000 + positions.reduce((x, p) => x + p.profit, 0), profit: positions.reduce((x, p) => x + p.profit, 0), margin: 300, margin_level: 3200, orders_count: 0, positions }, deals });
const t1 = mk(1065, [pos(1, "XAUUSD", 0, 0.02, -120.5, 555), pos(2, "XAUUSD", 0, 0.03, -210, 555), pos(3, "EURUSD", 1, 0.1, 15.2, 777)], [deal(1, "XAUUSD", 12.5, 555), deal(2, "XAUUSD", 8.2, 555), deal(3, "EURUSD", -4.1, 777), deal(4, "GBPUSD", 22, 888)]);
const t2 = mk(2077, [pos(4, "XAGUSD", 1, 0.05, 44, 999)], [deal(5, "XAGUSD", 31.4, 999), deal(6, "XAGUSD", 9.6, 999)]);
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 32 }, terminals: [t1, t2] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "l66@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "L", email: "ll66@test.com", hub: HUB }, a.token);
await post("/api/admin", { op: "update", id: c.client.id, features: { n_laptop: true } }, a.token);
const l = await post("/api/login", { email: "ll66@test.com", password: c.password, kind: "app" });
const rl = await post("/api/login", { email: "ll66@test.com", password: c.password, kind: "reporter" });
await post("/api/ingest", { v: 1, batch: "b2", reporter: { id: "v1", host: "V", version: 32 }, bound: [1065, 2077], terminals: [t1, t2] }, rl.token);
const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push({ ...JSON.parse(e.data), at: performance.now() }); await new Promise((r) => (ws.onopen = r)); await sleep(800);
// app ka localai.js (browser wala) yahan chalao
const ctxv = { fetch, AbortController, TextDecoder, performance, setTimeout, clearTimeout, console }; ctxv.window = ctxv; if (process.env.LOCAL_MODEL) ctxv.NAINA_LOCAL_MODEL = process.env.LOCAL_MODEL; vm.createContext(ctxv);
vm.runInContext(fs.readFileSync(new URL("../../public/localai.js", import.meta.url), "utf8"), ctxv);
const LocalAI = ctxv.LocalAI;
await LocalAI.detect((o) => ws.send(JSON.stringify(o)));
console.log("laptop model:", LocalAI.model);
let lc; for (let i = 0; i < 60 && !lc; i++) { await sleep(100); lc = am.find((x) => x.t === "local_ctx"); }
console.log("saar:", lc ? lc.system.length : 0, "akshar"); if (process.env.SAAR_DUMP) fs.writeFileSync(process.env.SAAR_DUMP, lc.system);
const tw = performance.now(); LocalAI.ctx(lc); await sleep(200);
// garam hone tak ruko (pehli baar poora saar padhna)
const coldMs = await (async () => { const t = performance.now(); if (LocalAI.warming) await LocalAI.warming; return Math.round(performance.now() - t); })();
console.log("naya saar garam karne mein (thanda, ek baar):", coldMs, "ms");
const qs = process.argv.slice(2).length ? process.argv.slice(2) : ["balance aur equity mein kitna fark hai", "555 magic wale EA ki kitni trades khuli hain", "2077 account mein abhi kitna floating hai", "aaj kis pair se sabse zyada kamaya", "1065 mein XAUUSD ki khuli trades ka kul loss kitna hai", "kitni trades minus mein hain", "how many trades are open in 2077"];
const out = [];
for (const q of qs) {
  const n = am.length, t0 = performance.now(); let first = 0, path = "", fin = null;
  ws.send(JSON.stringify({ t: "chat", text: q }));
  for (let i = 0; i < 600 && !fin; i++) {
    await sleep(20);
    for (const m of am.slice(n)) {
      if (m.t === "chat_local" && !m._done) { m._done = 1; path = "laptop"; LocalAI.ask(m, { part: (t) => { if (!first) first = performance.now() - t0; }, done: (t, ms, f) => ws.send(JSON.stringify({ t: "chat_local_done", sid: m.sid, text: t, ms, first: f })), fallback: (why) => { path = "laptop->gemini (" + why + ")"; ws.send(JSON.stringify({ t: "chat", text: m.q, noLocal: true })); } }); }
      if (m.t === "chat_part" && !first) first = m.at - t0;
      if (m.t === "chat" && m.role === "assistant") { fin = m; if (!path) path = /Naina/.test(m.model) ? "code" : "gemini"; if (!first) first = m.at - t0; }
    }
  }
  out.push({ q, path, first: Math.round(first), all: fin ? Math.round(fin.at - t0) : -1, text: fin ? fin.text : "?" });
  console.log(`${path.padEnd(10)} pehla shabd ${Math.round(first)} ms, poora ${fin ? Math.round(fin.at - t0) : "?"} ms | ${q} -> ${fin ? fin.text : "?"}`);
}
fs.writeFileSync(process.env.NAAP_OUT || "/tmp/laptop_naap.json", JSON.stringify(out, null, 1));
ws.close(); fake.close(); process.exit();
