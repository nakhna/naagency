const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_DIARY57";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const term = (csv) => ({ account: { login: 1004, server: "S" }, terminal: { id: "t1", path: "p", running: true, connected: true, trade_allowed: true }, live: { balance: 100, equity: 100, profit: 0, margin: 0, margin_level: 0, positions: [], orders_count: 0 }, deals: [], ...(csv ? { csv } : {}) });
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 32 }, terminals: [term()] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "x@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "X", email: "xx@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "xx@test.com", password: c.password, kind: "app" });
const rl = await post("/api/login", { email: "xx@test.com", password: c.password, kind: "reporter" });
const hdr = "Time;Cycle;Trade;Profit;ClosedBy;Build;Partial;Cross;Solo";
await post("/api/ingest", { v: 1, batch: "b2", reporter: { id: "v1", host: "V", version: 32 }, bound: [1004], terminals: [term([{ file: "PPLE/cycle_log.csv", header: hdr, lines: [
  "2026.12.04 17:53;49;Buy 30;2160;Chakki;135;OFF;OFF;OFF", "2026.12.07 10:25;49;Buy 30;2118;Chakki;141;ON;OFF;OFF",
  "2026.12.07 10:44;49;Buy 30;2310;Chakki;141;ON;OFF;OFF", "2026.12.07 11:00;149;Sell 2;5;Adla-badli;141;ON;OFF;OFF"] }])] }, rl.token);
const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push(JSON.parse(e.data)); await new Promise((r) => (ws.onopen = r)); await sleep(400);
ok(!JSON.stringify(am.find((m) => m.t === "snapshot")).includes("Chakki"), "diary app ke snapshot mein nahi");
const q = async (args) => { const n = am.length; ws.send(JSON.stringify({ t: "data_query", id: "q" + n, tool: "ea_diary", args })); await sleep(600); return am.slice(n).find((m) => m.t === "data_query").result; };
let r = await q({ khoj: "49" }); console.log("   ", JSON.stringify(r).slice(0, 250));
ok(r.mili === 3 && r.columns[0].columns === hdr, "cycle 49: 3 lines (149 nahi), columns saath");
r = await q({ khoj: "49 ON" }); ok(r.mili === 2, "49 + ON: 2 lines");
r = await q({}); ok(r.lines.length === 4, "khaali khoj: aakhri lines");
r = await q({ account: "9999" }); ok(r.error, "galat account");
ws.close(); console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
