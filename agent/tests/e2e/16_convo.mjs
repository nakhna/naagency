// v62: naam ke bina baat kitni der — setting (pehle se 20 sec, client badal sake, had 5–120)
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_CONVO62";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const term = { account: { login: 1004, server: "S" }, terminal: { id: "t1", path: "p", running: true, connected: true, trade_allowed: true }, live: { balance: 1, equity: 1, profit: 0, margin: 0, margin_level: 0, orders_count: 0, positions: [] }, deals: [] };
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 34 }, terminals: [term] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "cv@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "CV", email: "cvv@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "cvv@test.com", password: c.password, kind: "app" });
const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push(JSON.parse(e.data)); await new Promise((r) => (ws.onopen = r)); await sleep(800);
const snap = am.find((m) => m.t === "snapshot");
ok(snap && snap.settings.convoSec === 20, "pehle se 20 second (v65; pehle 30, usse pehle 10)");
const setS = async (v) => { const n = am.length; ws.send(JSON.stringify({ t: "set_settings", settings: { convoSec: v } })); await sleep(400); const m = am.slice(n).find((x) => x.t === "settings"); return m && m.settings.convoSec; };
ok((await setS(30)) === 30, "30 second chuna to 30");
ok((await setS(500)) === 120 && (await setS(1)) === 5, "had: 5 se 120 second");
ok((await setS("galat")) === 20, "galat value -> pehle jaisa 20");
ws.close(); console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
