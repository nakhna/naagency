// v74: har client ki apni Groq chaabi (admin panel: "Naya client" aur client ke page par), Gemini key jaisi.
//  1. naya client apni chaabi ke saath / galat chaabi mana / list mein sirf aakhri 4 akshar (poori chaabi kabhi wapas nahi)
//  2. client ki apni chaabi pehle, warna Backup AI (Groq) wali (sab ki)
//  3. purane client mein chaabi daalo / badlo / bina chhede save = jaisi thi / hatao = phir sab wali
//  4. sab wali hatai: apni chaabi wala client chalta rahe, baaki ko Groq nahi; band-chalu karne par apni chaabi bani rahe
import http from "node:http";
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_GROQ74";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const KG = "gsk_sabki_" + "x".repeat(30) + "GG11", KA = "gsk_raju_" + "y".repeat(30) + "AA22", KA2 = "gsk_raju2_" + "z".repeat(30) + "AA33", KB = "gsk_sonu_" + "w".repeat(30) + "BB44";

const GROQ = [];
const fake = http.createServer((req, res) => {
  let body = ""; req.on("data", (d) => (body += d)); req.on("end", () => {
    let j = {}; try { j = JSON.parse(body); } catch { /* */ }
    if (/\/openai\/v1\/chat\/completions/.test(req.url || "")) {
      GROQ.push({ auth: req.headers.authorization || "", ...j });
      res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Groq se jawab." } }] })); return;
    }
    res.writeHead(429, { "content-type": "application/json" }); res.end('{"error":{"status":"RESOURCE_EXHAUSTED","message":"quota"}}'); // Gemini: free khatam
  });
});
await new Promise((r) => fake.listen(8797, "127.0.0.1", r));

const term = (login) => ({ account: { login, server: "S" }, terminal: { id: "t" + login, path: "p", running: true, connected: true, trade_allowed: true }, live: { balance: 10000, equity: 10100, profit: 100, margin: 100, margin_level: 9000, orders_count: 0, positions: [] }, deals: [] });
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 32 }, terminals: [term(1074)] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "g74@test.com", password: "password123" });
const has = (o, k) => JSON.stringify(o).includes(k);

// 1. naya client
let r = await post("/api/admin", { op: "create", name: "Galat", email: "galat74@test.com", qkey: "chhota" }, a.token);
ok(!r.ok && /sahi nahi/.test(r.error), "naya client: galat (chhoti) Groq chaabi mana");
const ca = await post("/api/admin", { op: "create", name: "Raju", email: "raju74@test.com", hub: HUB, qkey: KA }, a.token);
ok(ca.ok && ca.client.qset === true && ca.client.qtail === "AA22" && !has(ca, KA), "naya client apni Groq chaabi ke saath bana, jawab mein sirf aakhri 4 akshar (…AA22)");
const cb = await post("/api/admin", { op: "create", name: "Sonu", email: "sonu74@test.com" }, a.token);
ok(cb.ok && cb.client.qset === false && cb.client.qtail === "", "bina Groq chaabi wala client bhi pehle jaisa banta hai");
let list = await post("/api/admin", { op: "list" }, a.token);
ok(list.ok && !has(list, KA) && list.clients.find((x) => x.id === ca.client.id).qtail === "AA22", "clients ki list mein bhi poori chaabi nahi");

async function client(email, password, login) {
  const l = await post("/api/login", { email, password, kind: "app" });
  const rl = await post("/api/login", { email, password, kind: "reporter" });
  await post("/api/ingest", { v: 1, batch: "b" + login, reporter: { id: "v" + login, host: "V", version: 32 }, bound: [login], terminals: [term(login)] }, rl.token);
  const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push(JSON.parse(e.data)); await new Promise((res) => (ws.onopen = res)); await sleep(800);
  let n0 = 0;
  return { ws, async ask(q) {
    const n = am.length, k = GROQ.length; ws.send(JSON.stringify({ t: "chat", text: q + " " + (++n0) }));
    let x; for (let i = 0; i < 320 && !x; i++) { await sleep(25); x = am.slice(n).find((m) => m.t === "chat" && m.role === "assistant"); }
    return { ans: x, groq: GROQ.slice(k) };
  } };
}
const A = await client("raju74@test.com", ca.password, 1074), Bc = await client("sonu74@test.com", cb.password, 1075);
const Q = "pichhle hafte trade kaisi rahi aur kyun, vistaar se samjhao";
const bearer = (x) => (x.groq[0] ? x.groq[0].auth.replace("Bearer ", "") : "");

// 2. apni pehle, warna sab wali
await post("/api/admin", { op: "groq_set", key: KG }, a.token); await sleep(300);
let x = await A.ask(Q);
ok(bearer(x) === KA && /Groq se jawab/.test(x.ans && x.ans.text || ""), "Raju (apni chaabi): Groq ko Raju ki chaabi gayi, sab wali nahi");
x = await Bc.ask(Q);
ok(bearer(x) === KG, "Sonu (apni chaabi nahi): Backup AI (Groq) wali sab ki chaabi gayi");

// 3. purane client mein daalo / badlo / jaisi thi / hatao
r = await post("/api/admin", { op: "update", id: cb.client.id, qkey: KB }, a.token); await sleep(300);
ok(r.ok && r.client.qset && r.client.qtail === "BB44" && !has(r, KB), "purane client (Sonu) mein Groq chaabi daali (…BB44)");
x = await Bc.ask(Q);
ok(bearer(x) === KB, "turant lagu: Sonu ke agle sawal par Sonu ki chaabi");
r = await post("/api/admin", { op: "update", id: ca.client.id, name: "Raju Bhai" }, a.token); await sleep(300);
ok(r.ok && r.client.qtail === "AA22", "naam badal ke save (Groq box khaali) = chaabi jaisi thi waisi");
r = await post("/api/admin", { op: "update", id: ca.client.id, qkey: "galat chaabi" }, a.token);
ok(!r.ok && /sahi nahi/.test(r.error), "galat chaabi se badalna mana");
list = await post("/api/admin", { op: "list" }, a.token);
ok(list.clients.find((c) => c.id === ca.client.id).qtail === "AA22", "galat chaabi ke baad purani chaabi bachi rahi");
r = await post("/api/admin", { op: "update", id: ca.client.id, qkey: KA2 }, a.token); await sleep(300);
x = await A.ask(Q);
ok(r.ok && r.client.qtail === "AA33" && bearer(x) === KA2, "Raju ki chaabi badli (…AA33), agla sawal nayi chaabi se");
r = await post("/api/admin", { op: "update", id: cb.client.id, qkey: "" }, a.token); await sleep(300);
x = await Bc.ask(Q);
ok(r.ok && r.client.qset === false && bearer(x) === KG, "Sonu ki apni chaabi hatai: phir sab wali chaabi chali");

// 4. sab wali hatai; band-chalu
r = await post("/api/admin", { op: "groq_set", key: "" }, a.token); await sleep(300);
x = await A.ask(Q);
ok(bearer(x) === KA2, "sab wali chaabi hatai: Raju apni chaabi se chalta raha");
x = await Bc.ask(Q);
ok(x.groq.length === 0, "Sonu (koi chaabi nahi): Groq ko kuch nahi gaya");
await post("/api/admin", { op: "active", id: ca.client.id, active: false }, a.token);
await post("/api/admin", { op: "active", id: ca.client.id, active: true }, a.token);
list = await post("/api/admin", { op: "list" }, a.token);
ok(list.clients.find((c) => c.id === ca.client.id).qtail === "AA33", "band-chalu karne par bhi Raju ki chaabi bani rahi");

A.ws.close(); Bc.ws.close(); fake.close(); process.exit(process.exitCode || 0);
