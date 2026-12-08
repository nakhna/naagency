// v61: EA khud bataye — NainaEvents ki ghatnayein Naina tak, "kyun" ka seedha jawab
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_EVENTS61";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const now = Math.floor(Date.now() / 1000);
const term = (events) => ({ account: { login: 1004, server: "S" }, terminal: { id: "t1", path: "p", running: true, connected: true, trade_allowed: true },
  live: { balance: 10000, equity: 10000, profit: 0, margin: 0, margin_level: 0, orders_count: 0, positions: [] }, deals: [], ...(events ? { events } : {}) });
const EV = [
  { ts: now - 3600, ea: "Ladder", magic: 2258, sym: "XAUUSD", kind: "open", cycle: 49, text: "Sell S3 khola, lot 0.04", f: "" },
  { ts: now - 1800, ea: "Ladder", magic: 2258, sym: "XAUUSD", kind: "skip", cycle: 49, text: "Partial nahi chala kyunki Cross aur Solo OFF the", f: "Partial=ON;Cross=OFF;Solo=OFF" },
  { ts: now - 1700, ea: "Ladder", magic: 2258, sym: "XAUUSD", kind: "close", cycle: 49, text: "Chakki ne Buy 30 kaati — cycle target poora", f: "" },
  { ts: now - 600, ea: "Ladder", magic: 2258, sym: "XAUUSD", kind: "open", cycle: 149, text: "Buy B1 khola", f: "" },
  { ts: now - 40 * 86400, ea: "Ladder", magic: 2258, sym: "XAUUSD", kind: "info", cycle: 7, text: "bahut purani", f: "" },
];
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 34 }, terminals: [term()] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "e@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "E", email: "ee@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "ee@test.com", password: c.password, kind: "app" });
const rl = await post("/api/login", { email: "ee@test.com", password: c.password, kind: "reporter" });
const r1 = await post("/api/ingest", { v: 1, batch: "b2", reporter: { id: "v1", host: "V", version: 34 }, bound: [1004], terminals: [term(EV)] }, rl.token);
ok(r1.ok, "ghatnayein ke saath data gaya");
await post("/api/ingest", { v: 1, batch: "b3", reporter: { id: "v1", host: "V", version: 34 }, bound: [1004], terminals: [term(EV.slice(0, 3))] }, rl.token); // dobara wahi
const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push(JSON.parse(e.data)); await new Promise((r) => (ws.onopen = r)); await sleep(1500);
const dq = async (args) => { const n = am.length; ws.send(JSON.stringify({ t: "data_query", id: "q" + n, tool: "ea_ghatna", args })); for (let i = 0; i < 30; i++) { await sleep(100); const m = am.slice(n).find((x) => x.t === "data_query"); if (m) return m.result; } return null; };
let r = await dq({ cycle: 49 });
ok(r && r.mili === 3, `cycle 49 ki 3 ghatnayein — dobara aayi ginti nahi badhi (${r && r.mili})`);
ok(r && r.ghatnayein.some((x) => /Partial nahi chala/.test(x) && /Cross OFF/.test(x)), "ghatna mein us waqt ki setting bhi");
r = await dq({ khoj: "Partial" }); ok(r && r.mili === 1, "shabd se khoj");
r = await dq({ khoj: "49" }); ok(r && r.mili === 0, "'49' khoj par 149 wali nahi (cycle number text mein nahi)");
r = await dq({}); ok(r && !r.ghatnayein.some((x) => /purani/.test(x)), "14 din se purani ghatna nahi rakhi");
const say = async (text) => { const n = am.length, t0 = Date.now(); ws.send(JSON.stringify({ t: "chat", text })); for (let i = 0; i < 40; i++) { await sleep(100); const m = am.slice(n).find((x) => x.t === "chat" && x.role === "assistant"); if (m) return [m.text, Date.now() - t0]; } return ["", 9999]; };
let [t, ms] = await say("cycle 49 mein partial kyun nahi chala?"); console.log("   >", t, ms + "ms");
ok(/Partial nahi chala kyunki Cross aur Solo OFF the/.test(t) && ms < 2000, "Naina ne EA ki apni wajah turant batayi (bina Gemini)");
ok(!/ghatna|file|library|csv|diary/i.test(t), "jawab mein kahan se pata chala ka zikr nahi");
[t] = await say("cycle 49 mein kya hua"); console.log("   >", t);
ok(/Sell S3/.test(t) && /Chakki/.test(t), "cycle mein kya hua — ghatnayein kram se");
[t] = await say("cycle 77 mein partial kyun nahi chala"); console.log("   >", t.slice(0, 120));
ok(!/Partial nahi chala kyunki/.test(t), "jis cycle ki ghatna nahi, uska galat jawab nahi");
ws.close(); console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
