const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_TAAZA58";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const now = Math.floor(Date.now() / 1000);
let fl = 2100;
const term = (deals = []) => ({ account: { login: 1004, server: "S" }, terminal: { id: "t1", path: "p", running: true, connected: true, trade_allowed: true },
  live: { balance: 10000, equity: 10000 + fl, profit: fl, margin: 100, margin_level: 9000, orders_count: 0, positions: [{ ticket: 5, symbol: "XAUUSD", type: 0, volume: 1, price_open: 2000, profit: fl, magic: 7, comment: "", time: now - 3000 }] }, deals });
const deals = [{ ticket: 1, time: now - 600, symbol: "XAUUSD", type: 1, entry: 0, volume: 1, price: 2000, profit: 0, swap: 0, commission: 0, magic: 7, comment: "", position_id: 9 },
  { ticket: 2, time: now - 300, symbol: "XAUUSD", type: 0, entry: 1, volume: 1, price: 2014, profit: -1400, swap: 0, commission: 0, magic: 7, comment: "", position_id: 9 }];
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 32 }, terminals: [term()] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "t@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "T", email: "tt@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "tt@test.com", password: c.password, kind: "app" });
const rl = await post("/api/login", { email: "tt@test.com", password: c.password, kind: "reporter" });
await post("/api/ingest", { v: 1, batch: "b2", reporter: { id: "v1", host: "V", version: 32 }, bound: [1004], terminals: [term(deals)] }, rl.token);
// nakli Reporter line: "send_now" aaye to naya data bheje
const rws = new WebSocket(`${W}/rws?token=${rl.token}`); let asked = 0; let bn = 3;
rws.onmessage = async (e) => { const m = JSON.parse(e.data); if (m.t === "send_now") { asked++; await sleep(1500); fl = 2500; await post("/api/ingest", { v: 1, batch: "b" + (bn++), reporter: { id: "v1", host: "V", version: 32 }, bound: [1004], terminals: [term()] }, rl.token); } };
await new Promise((r) => (rws.onopen = r)); await sleep(500);
const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push(JSON.parse(e.data)); await new Promise((r) => (ws.onopen = r)); await sleep(2500);
const say = async (text) => { const n = am.length; ws.send(JSON.stringify({ t: "chat", text })); await sleep(2500); const m = am.slice(n).filter((x) => x.t === "chat" && x.role === "assistant").pop(); return m ? m.text : JSON.stringify(am.slice(n).map((x) => x.t)); };
let t = await say("aaj kitna munafa hua"); console.log("   >", t);
ok(/band hui trades se minus 1400/.test(t) && /khuli trades abhi plus 2[15]00/.test(t) && /dono milakar plus (700|1100)/.test(t), "aaj: band, khuli aur jod alag");
await fetch(B + "/api/__t_age?sec=120", { headers: { authorization: "Bearer " + l.token } }); // data purana -> taaza maangna chahiye
const a0 = asked; const n0 = am.length; ws.send(JSON.stringify({ t: "data_query", id: "q1", tool: "data_taaza", args: {} })); await sleep(5000);
const dq = am.slice(n0).find((m) => m.t === "data_query"); console.log("   ", JSON.stringify(dq && dq.result).slice(0, 300));
ok(asked > a0 && dq && dq.result.taaza === true, "Naina ne Reporter se taaza data maanga aur aaya");
ok(dq && dq.result.accounts[0].khuliTradesAbhi === 2500 && dq.result.accounts[0].aajBandTradesSe === -1400 && dq.result.accounts[0].aajDononMilakar === 1100, "taaza hisaab: −1400 + 2500 = 1100");
rws.close(); await sleep(500);
await fetch(B + "/api/__t_age?sec=120", { headers: { authorization: "Bearer " + l.token } });
const n1 = am.length; ws.send(JSON.stringify({ t: "data_query", id: "q2", tool: "data_taaza", args: {} })); await sleep(1500);
const d2 = am.slice(n1).find((m) => m.t === "data_query"); ok(d2 && d2.result.taaza === false && /juda nahi/.test(d2.result.note), "Reporter na ho to saaf bataya (aakhri data)");
ws.close(); console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
