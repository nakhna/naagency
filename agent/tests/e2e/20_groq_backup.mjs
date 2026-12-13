// v73: Groq backup — Gemini ki limit khatam (nakli 429) to Naina ka server Groq se jawab le (admin panel ki chaabi), tools ke saath.
//  1. admin: chaabi lagao / dekho (poori chaabi kabhi wapas nahi) / galat chaabi mana / client token se nahi
//  2. Gemini 429 -> Groq: wahi data tool chala (trade), jawab Groq ka, note mein wajah; chaabi Bearer mein, schema chhote akshar
//  3. Groq bhi fail -> Groq ke baad Workers AI (purana raasta), sawal bina jawab nahi
//  4. chaabi hatai -> Groq nahi bulaya; admin ne Gemini band kiya -> koi bahar ka AI (Groq) nahi
import http from "node:http";
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_GROQ73";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const KEY = "gsk_jaanch_" + "x".repeat(30) + "AB12";

const GEM = []; const GROQ = []; let groqFail = false;
const fake = http.createServer((req, res) => {
  let body = ""; req.on("data", (d) => (body += d)); req.on("end", async () => {
    let j = {}; try { j = JSON.parse(body); } catch { /* */ }
    if (/\/openai\/v1\/chat\/completions/.test(req.url || "")) {
      GROQ.push({ auth: req.headers.authorization || "", ...j });
      if (groqFail) { res.writeHead(500); res.end('{"error":{"message":"nakli groq band"}}'); return; }
      const hasTool = (j.messages || []).some((m) => m.role === "tool");
      const msg = !hasTool && j.tool_choice === "auto"
        ? { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "data", arguments: JSON.stringify({ kaam: "trades" }) } }] }
        : { role: "assistant", content: "Groq se: abhi 1 trade khuli hai, GBPUSD par." };
      res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ choices: [{ message: msg }] })); return;
    }
    GEM.push(req.url); // Gemini: free khatam
    res.writeHead(429, { "content-type": "application/json" }); res.end('{"error":{"status":"RESOURCE_EXHAUSTED","message":"quota"}}');
  });
});
await new Promise((r) => fake.listen(8797, "127.0.0.1", r));

const term = { account: { login: 1065, server: "S" }, terminal: { id: "t1", path: "p", running: true, connected: true, trade_allowed: true }, live: { balance: 10000, equity: 10100, profit: 100, margin: 100, margin_level: 9000, orders_count: 0, positions: [{ ticket: 1, symbol: "GBPUSD", type: 0, volume: 0.1, price_open: 1.25, price_current: 1.26, profit: 100, swap: 0, magic: 7, comment: "" }] }, deals: [] };
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 32 }, terminals: [term] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "g73@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "T", email: "gg73@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "gg73@test.com", password: c.password, kind: "app" });
const rl = await post("/api/login", { email: "gg73@test.com", password: c.password, kind: "reporter" });
await post("/api/ingest", { v: 1, batch: "b2", reporter: { id: "v1", host: "V", version: 32 }, bound: [1065], terminals: [term] }, rl.token);

// 1. admin
let g = await post("/api/admin", { op: "groq_get" }, a.token);
ok(g.ok && g.set === false, "shuru mein koi Groq chaabi nahi");
g = await post("/api/admin", { op: "groq_set", key: "chhota" }, a.token);
ok(!g.ok && /sahi nahi/.test(g.error), "galat (chhoti) chaabi mana");
g = await post("/api/admin", { op: "groq_get" }, l.token);
ok(!g.ok, "client ke token se chaabi nahi dikhti");
g = await post("/api/admin", { op: "groq_set", key: KEY, model: "" }, a.token);
ok(g.ok && g.set && g.tail === "AB12" && g.pushed === 1 && !JSON.stringify(g).includes(KEY), `chaabi lagi, sirf aakhri 4 akshar wapas (…${g.tail}), ${g.pushed} client tak`);
g = await post("/api/admin", { op: "groq_get" }, a.token);
ok(g.ok && g.set && !JSON.stringify(g).includes(KEY), "dobara dekhne par bhi poori chaabi nahi");

const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push({ ...JSON.parse(e.data), at: Date.now() }); await new Promise((r) => (ws.onopen = r)); await sleep(800);
const wait = async (n, f, ms = 8000) => { let x; for (let i = 0; i < ms / 25 && !x; i++) { await sleep(25); x = am.slice(n).find(f); } return x; };
async function ask(q) {
  const n = am.length, k = GROQ.length, gm = GEM.length; ws.send(JSON.stringify({ t: "chat", text: q }));
  const ans = await wait(n, (x) => x.t === "chat" && x.role === "assistant");
  return { ans, groq: GROQ.slice(k), gem: GEM.slice(gm) };
}

// 2. Gemini 429 -> Groq (tool ke saath)
const q = "pichhle hafte trade kaisi rahi aur kyun, vistaar se samjhao";
const r1 = await ask(q);
ok(r1.gem.length >= 1, "pehle Gemini se poochha (nakli 429 = free khatam)");
ok(r1.groq.length === 2 && r1.groq[0].auth === "Bearer " + KEY, `phir Groq: 2 chakkar (tool + jawab), chaabi Bearer mein (${r1.groq.length})`);
ok(r1.groq[0] && r1.groq[0].model === "openai/gpt-oss-120b" && r1.groq[0].reasoning_effort === "low", "default model openai/gpt-oss-120b, kam sochna (tez)");
const tl = r1.groq[0] && (r1.groq[0].tools || []).find((t) => t.function.name === "data");
ok(tl && tl.function.parameters.type === "object" && !JSON.stringify(tl.function.parameters).includes('"OBJECT"'), "tool ka schema Groq ke layak (chhote akshar)");
const toolMsg = r1.groq[1] && (r1.groq[1].messages || []).find((m) => m.role === "tool");
ok(toolMsg && /GBPUSD|1065|trade/i.test(toolMsg.content), "data tool server par chala, nateeja Groq ko gaya");
ok(r1.groq[1] && r1.groq[1].tool_choice === "none", "doosre chakkar mein sirf jawab (tool band)");
ok(r1.ans && /Groq se: abhi 1 trade khuli/.test(r1.ans.text) && /Groq/.test(r1.ans.model || ""), `jawab Groq ka: "${r1.ans && r1.ans.text}" (${r1.ans && r1.ans.model})`);
ok(r1.ans && /limit/.test(r1.ans.note || "") && /Groq se jawab aaya/.test(r1.ans.note || ""), "note mein wajah: Gemini limit, Groq se jawab");

// 3. Groq bhi fail -> Workers AI ki taraf (local mein Workers AI nahi, par Groq ke baad hi)
groqFail = true;
const r2 = await ask(q + " dobara");
ok(r2.groq.length === 1, "Groq fail: ek koshish, phir aage (atka nahi)");
ok(r2.ans && r2.ans.text, `phir bhi jawab aaya (bina jawab nahi): "${r2.ans && String(r2.ans.text).slice(0, 60)}"`);
groqFail = false;

// 4a. chaabi hatai -> Groq nahi
g = await post("/api/admin", { op: "groq_set", key: "" }, a.token);
ok(g.ok && !g.set, "chaabi hatai (backup band)");
await sleep(300);
const r3 = await ask(q + " teesri baar");
ok(r3.groq.length === 0, "chaabi nahi to Groq ko kuch nahi gaya");

// 4b. Gemini band (admin) -> Groq bhi nahi
await post("/api/admin", { op: "groq_set", key: KEY }, a.token);
const list = await post("/api/admin", { op: "list" }, a.token);
const cl = list.clients.find((x) => x.email === "gg73@test.com");
await post("/api/admin", { op: "update", id: cl.id, features: { ...cl.features, n_gemini: false } }, a.token);
await sleep(500);
const r4 = await ask(q + " chauthi baar");
ok(r4.groq.length === 0 && r4.gem.length === 0, "admin ne Gemini band kiya: Groq bhi nahi (koi bahar ka AI nahi)");

ws.close(); fake.close(); process.exit(process.exitCode || 0);
