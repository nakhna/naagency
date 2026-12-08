const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_FAST59";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const now = Math.floor(Date.now() / 1000);
const term = { account: { login: 1004, server: "S" }, terminal: { id: "t1", path: "p", running: true, connected: true, trade_allowed: true }, live: { balance: 10000, equity: 10500, profit: 500, margin: 100, margin_level: 9000, orders_count: 0, positions: [] }, deals: [] };
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 32 }, terminals: [term] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "f@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "F", email: "ff@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "ff@test.com", password: c.password, kind: "app" });
const rl = await post("/api/login", { email: "ff@test.com", password: c.password, kind: "reporter" });
await post("/api/ingest", { v: 1, batch: "b2", reporter: { id: "v1", host: "V", version: 32 }, bound: [1004], terminals: [term] }, rl.token);
await fetch(B + "/api/__t_age?sec=200", { headers: { authorization: "Bearer " + l.token } }); // data 200 sec purana (sirf jaanch ka raasta)
const rws = new WebSocket(`${W}/rws?token=${rl.token}`); let asked = 0; rws.onmessage = (e) => { if (JSON.parse(e.data).t === "send_now") asked++; }; // jawab nahi deta
await new Promise((r) => (rws.onopen = r)); await sleep(300);
const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push(JSON.parse(e.data)); await new Promise((r) => (ws.onopen = r)); await sleep(800);
const a0 = asked;
for (const q of ["aaj kitna munafa hua", "floating kitni hai"]) {
  const n = am.length, t0 = Date.now(); ws.send(JSON.stringify({ t: "chat", text: q }));
  let m; for (let i = 0; i < 60 && !m; i++) { await sleep(100); m = am.slice(n).find((x) => x.t === "chat" && x.role === "assistant"); }
  const ms = Date.now() - t0; console.log(`   "${q}" -> ${ms} ms: ${m && m.text}`);
  ok(m && ms < 3000, `turant jawab (${ms} ms)`);
}
ok(asked >= 1, "peeche se VPS se data maanga (jawab roke bina)");
const n2 = am.length, t2 = Date.now(); ws.send(JSON.stringify({ t: "data_query", id: "q", tool: "data_taaza", args: {} }));
let d; for (let i = 0; i < 120 && !d; i++) { await sleep(100); d = am.slice(n2).find((x) => x.t === "data_query"); }
ok(d && Date.now() - t2 < 10000 && d.result.taaza === false, `"taaza karo" par max ~8 sec ruki (${Date.now() - t2} ms), phir aakhri data bataya`);
rws.close(); ws.close(); console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
