const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_REMOVE0R2";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const now = () => Math.floor(Date.now() / 1000);
const term = (login, deals = []) => ({ account: { login, server: "S" }, terminal: { id: "t" + login, path: "p" + login, running: true, connected: true, trade_allowed: true }, live: { balance: 100, equity: 100, profit: 0, margin: 0, margin_level: 0, positions: [], orders_count: 0 }, deals });
const body = (terminals, bound, ver = 30) => ({ v: 1, batch: Math.random().toString(36).slice(2), reporter: { id: "vps1", host: "VPS", version: ver }, terminals, ...(bound ? { bound } : {}) });
const y = now() - 86400;
const d = (t, ty, en, pr, pos) => ({ ticket: t, time: y - 100 + t, symbol: "XAUUSD", type: ty, entry: en, volume: 0.1, price: 2000, profit: pr, swap: 0, commission: 0, magic: 1, comment: "", position_id: pos });
await post("/api/ingest/" + HUB, body([term(1001), term(1002), term(1003), term(1004, [d(1, 0, 0, 0, 9), d(2, 1, 1, 7, 9)])], [1001, 1002, 1003, 1004]));
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "r2@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "R", email: "rr2@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "rr2@test.com", password: c.password, kind: "app" });
const rl = await post("/api/login", { email: "rr2@test.com", password: c.password, kind: "reporter" });
const am = []; const ws = new WebSocket(`${W}/ws?token=${l.token}`); ws.onmessage = (e) => am.push(JSON.parse(e.data)); await new Promise((r) => (ws.onopen = r)); await sleep(400);
ok(am.find((m) => m.t === "snapshot").accounts.length === 4, "shuru: 4 account dikhe");
await (await fetch(B + "/api/__t_daily", { headers: { authorization: "Bearer " + l.token } })).json(); // kal ka saar (1004 ka +7)
// 1004 hataya (Reporter v30 ki list mein nahi)
let r = await post("/api/ingest", body([term(1001), term(1002), term(1003)], [1001, 1002, 1003]), rl.token);
await sleep(400);
ok(r.removed === 1, "server ne 1 account hataya (removed=1)");
ok(am.some((m) => m.t === "account_removed" && m.id === "1004@S"), "app ko turant 'account_removed 1004' gaya");
// MT5 band (1003 terminal nahi aaya) par list mein hai -> nahi hatna chahiye
r = await post("/api/ingest", body([term(1001), term(1002)], [1001, 1002, 1003]), rl.token);
ok(r.removed === 0, "MT5 band (1003 list mein) -> nahi hata");
// dobara joda -> wapas aaya
r = await post("/api/ingest", body([term(1001), term(1002), term(1003), term(1004)], [1001, 1002, 1003, 1004]), rl.token);
await sleep(300);
ok(am.filter((m) => m.t === "account" && m.account.id === "1004@S").length >= 1, "1004 dobara joda -> app mein wapas aaya");
// purana Reporter (bina list) -> kuch nahi hatta
r = await post("/api/ingest", body([term(1001)], undefined, 28), rl.token);
ok(!r.removed, "purana Reporter (list nahi) -> kuch nahi hata");
// 1004 phir hataya, kal ki report mein uska hisaab rahe
await post("/api/ingest", body([term(1001), term(1002), term(1003)], [1001, 1002, 1003]), rl.token);
const n0 = am.length;
const yday = new Date((y + 19800) * 1000).toISOString().slice(0, 10);
ws.send(JSON.stringify({ t: "get_report", day: yday })); await sleep(600);
const rep = am.slice(n0).find((m) => m.t === "report");
const gone = rep && rep.items.find((x) => /hataya gaya/.test(x.name));
console.log("   report:", rep && rep.items.map((x) => x.name + " " + x.realized).join(" | "));
ok(gone && gone.realized === 7, "kal ki report mein hataya gaya 1004 (+7) dikh raha hai");
// saare hataye (login khaali) -> sab hate
r = await post("/api/ingest", { ...body([], []), terminals: [] }, rl.token);
ok(r.removed === 3, "login ke saare account hataye -> 3 hate");
ws.close(); console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
