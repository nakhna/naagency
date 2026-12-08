// v61: ek engine, kai roop — yahi server NAINA_SKIN=jarvis par (run.sh ye var lagata hai)
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_SKINJ61";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const term = () => ({ account: { login: 1004, server: "S" }, terminal: { id: "t1", path: "p", running: true, connected: true, trade_allowed: true },
  live: { balance: 10000, equity: 9900, profit: -100, margin: 0, margin_level: 0, orders_count: 0, positions: [] }, deals: [] });
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 34 }, terminals: [term()] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "j@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "J", email: "jj@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "jj@test.com", password: c.password, kind: "app" });
const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push(JSON.parse(e.data)); await new Promise((r) => (ws.onopen = r)); await sleep(1500);
const snap = am.find((m) => m.t === "snapshot");
ok(snap && snap.skin && snap.skin.key === "jarvis" && snap.skin.name === "Jarvis" && snap.skin.wake.includes("jarvis"), "app ko roop mila: Jarvis, jagane ka shabd 'jarvis'");
ok(snap && snap.features.live === false && snap.features.a_open === false && snap.accounts.length === 0, "Jarvis mein trading screen/alert band, account data nahi bheja");
ok(snap && snap.features.n_text === true && snap.features.n_notes === true, "baat aur yaad rakhna chalu");
const say = async (text) => { const n = am.length; ws.send(JSON.stringify({ t: "chat", text })); for (let i = 0; i < 40; i++) { await sleep(100); const m = am.slice(n).find((x) => x.t === "chat" && x.role === "assistant"); if (m) return m.text; } return ""; };
let t = await say("abhi kya ho raha hai"); console.log("   >", t.slice(0, 120));
ok(!/floating|trade khuli|1004/.test(t), "Jarvis trading ka saar nahi deta");
t = await say("yaad rakhna ki kal doodh lana hai"); console.log("   >", t.slice(0, 120));
ok(!/Naina/.test(t), "jawab mein 'Naina' naam nahi");
ws.close(); console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
