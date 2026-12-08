// Doosra test: der se aayi trade, log filter, purana Reporter, timers, purane din ka jawab
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT;
const HUB = "TESTHUB_ZZZZZZ99";
const post = async (path, body, tok) => (await fetch(B + path, { method: "POST", headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: JSON.stringify(body) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const now = () => Math.floor(Date.now() / 1000), DAY = 86400;
const acc = { login: 7770001, server: "Demo2", name: "T2", currency: "USD", company: "B" };
const term = (live, deals = [], logs = []) => ({ account: acc, terminal: { id: "T9", path: "C:/m", running: true, connected: true, trade_allowed: true }, live, deals, logs });
const live = (profit = 0) => ({ balance: 500, equity: 500 + profit, profit, margin: 0, margin_level: 0, positions: [], orders_count: 0 });
const deal = (ticket, t, type, entry, vol, profit, pos) => ({ ticket, time: t, symbol: "XAUUSD", type, entry, volume: vol, price: 2000, profit, swap: 0, commission: 0, magic: 5, comment: "", position_id: pos });
const body = (terminals, ver) => ({ v: 1, batch: Math.random().toString(36).slice(2), reporter: { id: "rep9", host: "VPS", version: ver }, terminals });

// purana Reporter (v28) data + logs (sirf error line jama honi chahiye)
const r1 = await post("/api/ingest/" + HUB, body([term(live(-3), [], [
  { src: "experts", ts: now(), line: "PPLE: tick processed, nothing to do" },
  { src: "experts", ts: now(), line: "PPLE: order send failed, retcode=10019 not enough money" },
  { src: "journal", ts: now(), line: "Expert PPLE loaded successfully" },
])], 28));
ok(r1.ok, "purana Reporter v28 HTTP chalta hai");
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "a2@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "Z", email: "z@test.com", hub: HUB }, a.token);
const al = await post("/api/login", { email: "z@test.com", password: c.password, kind: "app" });
const T = async () => (await fetch(B + "/api/__t_daily", { headers: { authorization: "Bearer " + al.token } })).json();

let d = await T(); console.log("   DEBUG logs:", JSON.stringify(d.logs), "alerts:", JSON.stringify(d.alerts), "err:", d.error);
ok(d.logs.length === 1 && /failed/.test(d.logs[0].line), "log mein sirf error wali line jama (3 mein se 1)");
ok(d.alerts.some((x) => x.kind === "error"), "error ka alert bana");
ok(d.acc[0].rver === 28, "Reporter version yaad (28)");
const cbs = d.schedules.map((s) => `${s.callback}:${s.intervalSeconds}`).sort();
console.log("   timers:", cbs.join(", "));
ok(JSON.stringify(cbs) === JSON.stringify(["calCheck:300", "dailyCheck:3600", "minuteCheck:300", "newsCheck:900"]), "timer naye (5 min / 1 ghanta / 15 min), purane nahi");
const sd = d.kv.find((x) => x.k === "sum_day");
ok(sd, "din ka kaam ho gaya (sum_day)");

// der se aayi kal ki trade -> kal ka saar dobara
const y = now() - DAY;
await post("/api/ingest/" + HUB, body([term(live(), [deal(901, y - 50, 0, 0, 0.1, 0, 9001), deal(902, y - 40, 1, 1, 0.1, 25, 9001)])], 28));
d = await T();
const ys = d.summaries.map((x) => JSON.parse(x.data)).find((x) => x.realized === 25);
ok(!!ys, "der se aayi kal ki trade: kal ka saar dobara bana (+25)");
ok(!d.kv.find((x) => x.k === "sum_redo") || d.kv.find((x) => x.k === "sum_redo").v === "[]", "redo list khaali ho gayi");

// purana Reporter har 5 sec: account 1 min mein ek baar database mein (memory se taaza dikhta hai)
const aws = new WebSocket(`${W}/ws?token=${al.token}`); const am = [];
aws.onmessage = (e) => am.push(JSON.parse(e.data)); await new Promise((r) => (aws.onopen = r)); await sleep(400);
await post("/api/ingest/" + HUB, body([term(live(-77))], 28));
await sleep(300);
const lastAcc = am.filter((m) => m.t === "account").pop();
ok(lastAcc && lastAcc.account.floating === -77, "app ko taaza floating (-77) memory se dikha");

// purane din ka sawal (data nahi)
const ask = async (text) => { const n = am.length; aws.send(JSON.stringify({ t: "chat", text })); for (let i = 0; i < 50; i++) { await sleep(100); const r = am.slice(n).find((m) => m.t === "chat" && m.role === "assistant"); if (r) return r.text; } return "(jawab nahi)"; };
let ans = await ask("pichhle saal ka profit");
console.log("   Naina:", ans);
ok(/Itne purane din ka hisaab mere paas nahi/.test(ans) && !/plus 0/.test(ans), "purane din: saaf 'hisaab nahi', 0 nahi bolti");
ans = await ask("kal ka profit");
console.log("   Naina:", ans);
ok(/plus 25 dollar/.test(ans), "kal ka profit saar se (+25)");
aws.close();
console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS");
process.exit();
