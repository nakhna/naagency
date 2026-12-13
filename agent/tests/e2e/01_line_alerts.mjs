// End-to-end test: v51 server + nakli Reporter (khuli line) + app
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT;
const HUB = "TESTHUB_ABCDEF12";
const post = async (path, body, tok) => (await fetch(B + path, { method: "POST", headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: JSON.stringify(body) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (cond, msg) => { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) process.exitCode = 1; };
const now = () => Math.floor(Date.now() / 1000);
const DAY = 86400;
const acc = { login: 5550001, server: "Demo-Server", name: "Test", currency: "USD", company: "DemoBroker", so_mode: 0, so_level: 50 };
const term = (live, deals = [], extra = {}) => ({ account: acc, terminal: { id: "T1", path: "C:/mt5", running: true, connected: true, trade_allowed: true }, live, deals, ...extra });
const live = (positions, profit = 0, fmin) => ({ balance: 1000, equity: 1000 + profit, profit, margin: 10, margin_level: 9000, positions, orders_count: 0, ...(fmin !== undefined ? { float_min: fmin, float_min_ts: now() - 30 } : {}) });
const deal = (ticket, t, type, entry, vol, price, profit, pos, magic = 111, symbol = "XAUUSD") => ({ ticket, time: t, symbol, type, entry, volume: vol, price, profit, swap: 0, commission: 0, magic, comment: "", position_id: pos });
const body = (terminals, ver = 29) => ({ v: 1, batch: Math.random().toString(36).slice(2), reporter: { id: "rep1", host: "VPS", version: ver }, terminals });

// 1) purana Hub Code par pehla data (admin setup ke liye)
const yest = now() - DAY;
const r0 = await post("/api/ingest/" + HUB, body([term(live([]), [
  deal(1, yest - 600, 0, 0, 0.1, 2000, 0, 1001), deal(2, yest - 500, 0, 0, 0.2, 1995, 0, 1002),
  deal(3, yest - 100, 1, 1, 0.1, 2010, 10, 1001), deal(4, yest - 90, 1, 1, 0.2, 2010, 30, 1002),
  deal(5, yest - 80, 0, 0, 0.05, 1.27, 0, 2001, 222, "GBPUSD"), deal(6, yest - 70, 1, 1, 0.05, 1.26, -5, 2001, 222, "GBPUSD"),
])], 28));
ok(r0.ok, "purana HTTP ingest (Reporter v28) chalta hai");

// 2) admin + client
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "admin@test.com", password: "password123" });
ok(a.ok, "admin setup");
const c = await post("/api/admin", { op: "create", name: "Ravi", email: "ravi@test.com", hub: HUB }, a.token);
ok(c.ok, "client bana");
const pw = c.password;
const rl = await post("/api/login", { email: "ravi@test.com", password: pw, kind: "reporter" });
const al = await post("/api/login", { email: "ravi@test.com", password: pw, kind: "app" });
ok(rl.ok && al.ok, "reporter + app login");

// 3) Reporter ki khuli line
const repMsgs = [];
const rws = new WebSocket(`${W}/rws?token=${rl.token}&rid=rep1`);
rws.onmessage = (e) => repMsgs.push(JSON.parse(e.data));
await new Promise((r) => (rws.onopen = r));
await sleep(500);
const cfg = repMsgs.find((m) => m.t === "cfg");
ok(cfg && cfg.live === false, "line judi: cfg aaya, app band (live=false)");
ok(cfg && cfg.cfg && Array.isArray(cfg.cfg.marginBands) && cfg.cfg.liveSec === 300, "hadein aayin (margin bands, 5 min)");
const sendLine = async (b) => { const n = repMsgs.length; rws.send(JSON.stringify({ t: "ingest", body: b })); for (let i = 0; i < 40; i++) { await sleep(100); const ack = repMsgs.slice(n).find((m) => m.t === "ack" && m.batch === b.batch); if (ack) return ack; } return null; };

// 4) cycle shuru: 2 trade lagi (line se)
const t0 = now() - 300;
const ack1 = await sendLine(body([term(live([{ ticket: 3001, symbol: "XAUUSD", type: 0, volume: 0.1, price_open: 2000, profit: -5, magic: 111, comment: "", time: t0 }, { ticket: 3002, symbol: "XAUUSD", type: 0, volume: 0.2, price_open: 1995, profit: -8, magic: 111, comment: "", time: t0 + 60 }], -13, -40),
  [deal(11, t0, 0, 0, 0.1, 2000, 0, 3001), deal(12, t0 + 60, 0, 0, 0.2, 1995, 0, 3002)])]));
ok(ack1 && ack1.ok && ack1.accepted === 1, "line par data gaya, ack mila");

// 5) app khula -> Reporter ko send_now + live
const appMsgs = [];
const aws = new WebSocket(`${W}/ws?token=${al.token}`);
aws.onmessage = (e) => appMsgs.push(JSON.parse(e.data));
await new Promise((r) => (aws.onopen = r));
await sleep(700);
ok(repMsgs.some((m) => m.t === "send_now"), "app khulte hi Reporter ko 'abhi bhejo'");
ok(repMsgs.some((m) => m.t === "mode" && m.live === true), "app khuli: Reporter live mode");
const snap = appMsgs.find((m) => m.t === "snapshot");
ok(snap && snap.accounts.length === 1 && snap.accounts[0].positions.length === 2, "app ko account + 2 khuli trade dikhi");
ok(!appMsgs.some((m) => m.t === "ack" || m.t === "cfg"), "Reporter ke sandesh app tak nahi gaye");
const before = repMsgs.length;

// 6) partial close (0.1 of 0.2), phir poora band -> partial + close + cycle alert
const ack2 = await sendLine(body([term(live([{ ticket: 3001, symbol: "XAUUSD", type: 0, volume: 0.1, price_open: 2000, profit: 2, magic: 111, comment: "", time: t0 }, { ticket: 3002, symbol: "XAUUSD", type: 0, volume: 0.1, price_open: 1995, profit: 3, magic: 111, comment: "", time: t0 + 60 }], 5, -60),
  [deal(13, now() - 60, 1, 1, 0.1, 2001, 6, 3002)])]));
ok(ack2 && ack2.ok, "partial close bheja");
await sleep(300);
const ack3 = await sendLine(body([term(live([], 0, -10), [deal(14, now() - 20, 1, 1, 0.1, 2003, 3, 3001), deal(15, now() - 19, 1, 1, 0.1, 2004, 9, 3002)])]));
ok(ack3 && ack3.ok, "baaki band bheja");
await sleep(500);
const alerts = appMsgs.filter((m) => m.t === "alert").map((m) => m.alert);
for (const x of alerts) console.log("   alert:", x.kind, "|", x.text);
ok(alerts.some((x) => /partially closed, lot 0\.1 \(0\.1 of 0\.2 still open\)/.test(x.text)), "partial close alert sahi");
ok(alerts.some((x) => x.kind === "cycle" && /cycle finished, plus 18 dollars\. 2 steps in \d+ minutes?/.test(x.text)), "cycle band alert: 2 step, +18 munafa");
ok(repMsgs.slice(before).every((m) => m.t === "ack"), "Reporter ko app ke sandesh (alert/account) nahi gaye");

// 7) Naina se sawal (text chat) — aaj ka (trades se)
const ask = async (text) => { const n = appMsgs.length; aws.send(JSON.stringify({ t: "chat", text })); for (let i = 0; i < 50; i++) { await sleep(100); const r = appMsgs.slice(n).find((m) => m.t === "chat" && m.role === "assistant"); if (r) return r.text; } return "(jawab nahi)"; };
let ans = await ask("aaj ka profit kitna hai");
console.log("   Naina:", ans);
ok(/plus 18 dollar/.test(ans), "Naina: aaj ka profit (trades se) = +18");

// 8) din ka kaam (saar) -> kal ka saar pair-wise
const d = await (await fetch(B + "/api/__t_daily", { headers: { authorization: "Bearer " + al.token } })).json();
const ys = d.summaries.find((x) => x.data && JSON.parse(x.data).bySymbol);
const yd = ys ? JSON.parse(ys.data) : null;
console.log("   kal ka saar:", yd && JSON.stringify({ realized: yd.realized, opens: yd.opens, closes: yd.closes, wins: yd.wins, losses: yd.losses, bySymbol: yd.bySymbol }));
ok(yd && yd.realized === 35 && yd.bySymbol.XAUUSD.realized === 40 && yd.bySymbol.GBPUSD.realized === -5 && yd.wins === 2 && yd.losses === 1, "kal ka saar pair-wise sahi (XAU +40, GBP -5, kul +35, 2 jeet 1 haar)");
ok(d.floats.some((f) => f.floating === -60), "Reporter ka sabse kam floating (-60) itihaas mein jama");
ans = await ask("kal ka profit");
console.log("   Naina:", ans);
ok(/plus 35 dollar/.test(ans), "Naina: kal ka profit (saar se) = +35");
ans = await ask("kal GBPUSD ka profit");
console.log("   Naina:", ans);
ok(/minus 5 dollar/.test(ans), "Naina: kal GBPUSD (saar ke pair-wise se) = -5");
ans = await ask("pichhle 2 din ka profit");
console.log("   Naina:", ans);
ok(/plus 53 dollar/.test(ans), "Naina: pichhle 2 din = kal (saar) + aaj (trades) = +53");
ans = await ask("kal sabse achha EA kaun sa raha");
console.log("   Naina:", ans);
ok(/magic 111/.test(ans), "Naina: kal sabse achha EA (saar se)");
ans = await ask("pichhle saal ka profit");
console.log("   Naina:", ans);

// 9) dobara din ka kaam -> kuch nahi badla (din mein ek baar)
const d2 = await (await fetch(B + "/api/__t_daily", { headers: { authorization: "Bearer " + al.token } })).json();
ok(d2.summaries.length === d.summaries.length, "din ka kaam dobara chalane par kuch dobara nahi bana");

// 10) app band -> Reporter chup mode; line kati
aws.close(); await sleep(500);
ok(repMsgs.some((m) => m.t === "mode" && m.live === false), "app band: Reporter chup mode");
rws.close(); await sleep(300);
console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS");
process.exit();
