// v61: Paanch mukhya cheezein — har ek turant aur sahi: trade alert, abhi ka saar, EA kyun, khatre ki chetavni, roz ki report
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_CORE61";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const now = () => Math.floor(Date.now() / 1000);
const acc = { login: 7001, server: "Demo", name: "T", currency: "USD", company: "B", so_mode: 0, so_level: 50 };
const term = (lv, deals = [], extra = {}) => ({ account: acc, terminal: { id: "T1", path: "C:/mt5", running: true, connected: true, trade_allowed: true }, live: lv, deals, ...extra });
const live = (positions, profit = 0, ml = 9000) => ({ balance: 10000, equity: 10000 + profit, profit, margin: 100, margin_level: ml, positions, orders_count: 0 });
const pos = (ticket, vol, profit) => ({ ticket, symbol: "XAUUSD", type: 0, volume: vol, price_open: 2000, profit, magic: 111, comment: "", time: now() - 100 });
const deal = (ticket, t, type, entry, vol, price, profit, p) => ({ ticket, time: t, symbol: "XAUUSD", type, entry, volume: vol, price, profit, swap: 0, commission: 0, magic: 111, comment: "", position_id: p });
let bn = 0; const body = (terms) => ({ v: 1, batch: "c" + (bn++) + Math.random().toString(36).slice(2, 6), reporter: { id: "rep1", host: "VPS", version: 34 }, terminals: terms });
await post("/api/ingest/" + HUB, body([term(live([]))]));
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "c@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "C", email: "cc@test.com", hub: HUB }, a.token);
const rl = await post("/api/login", { email: "cc@test.com", password: c.password, kind: "reporter" });
const al = await post("/api/login", { email: "cc@test.com", password: c.password, kind: "app" });
const rm = []; const rws = new WebSocket(`${W}/rws?token=${rl.token}&rid=rep1`); rws.onmessage = (e) => rm.push(JSON.parse(e.data)); await new Promise((r) => (rws.onopen = r)); await sleep(400);
const sendLine = async (b) => { const n = rm.length; rws.send(JSON.stringify({ t: "ingest", body: b })); for (let i = 0; i < 40; i++) { await sleep(50); const k = rm.slice(n).find((m) => m.t === "ack" && m.batch === b.batch); if (k) return k; } return null; };
await sendLine({ ...body([term(live([]))]), bound: [7001] });
const am = []; const ws = new WebSocket(`${W}/ws?token=${al.token}`); ws.onmessage = (e) => am.push({ ...JSON.parse(e.data), _at: Date.now() }); await new Promise((r) => (ws.onopen = r)); await sleep(1200);
const say = async (text) => { const n = am.length, t0 = Date.now(); ws.send(JSON.stringify({ t: "chat", text })); for (let i = 0; i < 60; i++) { await sleep(50); const m = am.slice(n).find((x) => x.t === "chat" && x.role === "assistant"); if (m) return [m.text, Date.now() - t0]; } return ["", 9999]; };
const waitAlert = async (n, t0, kind) => { for (let i = 0; i < 60; i++) { const x = am.slice(n).find((m) => m.t === "alert" && (!kind || m.alert.kind === kind)); if (x) return [x.alert, x._at - t0]; await sleep(50); } return [null, 9999]; };

// 1) Turant trade alert
let n = am.length, t0 = Date.now();
await sendLine(body([term(live([pos(901, 0.1, -5)], -5), [deal(51, now() - 5, 0, 0, 0.1, 2000, 0, 901)])]));
let [al1, ms] = await waitAlert(n, t0, "open"); console.log("   alert:", al1 && al1.text, ms + "ms");
ok(al1 && /XAUUSD/i.test(al1.text) && /0\.1/.test(al1.text) && ms < 1500, `1. trade khulte hi alert (${ms} ms), pair + lot ke saath`);

// 2) Abhi ka saar
let [t, sm] = await say("abhi kya ho raha hai"); console.log("   >", t, sm + "ms");
ok(/1 trade khuli/.test(t) && /floating minus 5/.test(t) && sm < 1500, `2. abhi ka saar turant (${sm} ms): khuli trades + floating`);
ok(t.split(/\s+/).length <= 40, `2. saar chhota — bolne mein ~10 sec (${t.split(/\s+/).length} shabd)`);

// 3) EA kyun (EA ki apni ghatna)
await sendLine(body([term(live([pos(901, 0.1, -5)], -5), [], { events: [{ ts: now() - 30, ea: "L", magic: 111, sym: "XAUUSD", kind: "skip", cycle: 3, text: "Partial nahi chala kyunki Cross OFF tha", f: "Cross=OFF" }] })]));
[t, sm] = await say("cycle 3 mein partial kyun nahi chala"); console.log("   >", t, sm + "ms");
ok(/Cross OFF tha/.test(t) && sm < 1500, `3. EA ne kyun kiya — EA ki apni wajah turant (${sm} ms)`);

// 4) Khatre ki pehle chetavni
[t] = await say("floating ki had 100 karo"); console.log("   >", t);
n = am.length; t0 = Date.now();
await sendLine(body([term(live([pos(901, 0.1, -150)], -150, 150))]));
let [al2, ms2] = await waitAlert(n, t0, "float"); console.log("   alert:", al2 && al2.text, ms2 + "ms");
ok(al2 && ms2 < 1500, `4. floating had paar hote hi chetavni (${ms2} ms)`);
[t] = await say("sab theek hai?"); console.log("   >", t);
ok(/margin 150% — kam hai/.test(t) && !/^Sab theek/.test(t), "4. saar mein khatra (kam margin) saaf bataya, 'sab theek' nahi kaha");

// 5) Roz ki report
await sendLine(body([term(live([], 25), [deal(52, now() - 3, 1, 1, 0.1, 2025, 25, 901)])]));
n = am.length; t0 = Date.now();
const day = new Date((now() + 330 * 60) * 1000).toISOString().slice(0, 10);
ws.send(JSON.stringify({ t: "get_report", day }));
let rep; for (let i = 0; i < 40 && !rep; i++) { await sleep(50); rep = am.slice(n).find((m) => m.t === "report"); }
console.log("   report:", rep && JSON.stringify(rep.items.map((x) => ({ name: x.name, realized: x.realized, opens: x.opens, closes: x.closes }))), rep && rep._at - t0 + "ms");
ok(rep && rep.items.length === 1 && rep.items[0].realized === 25 && rep._at - t0 < 1500, "5. aaj ki report turant aur sahi (+25)");
[t] = await say("aaj kitna munafa hua"); console.log("   >", t);
ok(/band hui trades se plus 25/.test(t), "5. Naina ka aaj ka hisaab report se mel khata hai");
rws.close(); ws.close(); console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
