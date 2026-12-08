import { readFileSync } from "fs";
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_DOCTOR56";
const post = async (p, b, t) => { const r = await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) }); try { return await r.json(); } catch { return { status: r.status }; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const sym = { name: "XAUUSD", bid: 1995, ask: 1995.3, spread: 30, tick_time: Math.floor(Date.now() / 1000), point: 0.01, digits: 2, contract: 100, tick_value: 1, tick_size: 0.01, swap_long: 0, swap_short: 0, atr_d1: 25, margin_buy: 400, margin_sell: 400, trade_mode: 4 };
const term = { account: { login: 1004, server: "S", so_level: 50, so_mode: 0, so_call: 100, leverage: 500, currency: "USD" },
  terminal: { id: "t1", path: "p", running: true, connected: true, trade_allowed: true },
  live: { balance: 1500, equity: 1450, profit: -50, margin: 40, margin_level: 3600, orders_count: 0, orders: [], symbols: [sym],
    positions: [{ ticket: 9, symbol: "XAUUSD", type: 0, volume: 0.01, price_open: 2000, profit: -5, magic: 2258, comment: "", time: Math.floor(Date.now() / 1000) - 600 },
                { ticket: 10, symbol: "XAUUSD", type: 0, volume: 0.02, price_open: 1997, profit: -4, magic: 2258, comment: "", time: Math.floor(Date.now() / 1000) - 300 }] },
  deals: [], charts: { profile: "Default", list: [{ file: "chart01.chr", mtime: 1, symbol: "XAUUSD", expert: "LadderEA", period: "1:15", inputs: { MagicNumber: "2258", Step: "300", LotMultiplier: "1.5", Lot: "0.01", TP: "100" } }] } };
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 31 }, terminals: [term] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "d@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "D", email: "dd@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "dd@test.com", password: c.password, kind: "app" });
const rl = await post("/api/login", { email: "dd@test.com", password: c.password, kind: "reporter" });
const h = await post("/api/history", JSON.parse(readFileSync(new URL("../fixtures/ladder.json", import.meta.url), "utf8")), rl.token);
console.log("   history:", JSON.stringify(h));
ok(h.ok && h.days > 100 && h.px === 1 && h.files === 1, "purana hisaab, bhav aur EA file pahunche");
const bad = await post("/api/history", { account: { login: 1004 } }, l.token); ok(!bad.ok, "app ka token history nahi bhej sakta");
const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push(JSON.parse(e.data)); await new Promise((r) => (ws.onopen = r)); await sleep(500);
const snap = am.find((m) => m.t === "snapshot");
ok(snap.days.length > 100, `report mein purane din (${snap.days.length})`);
ok(!JSON.stringify(snap).includes("LotMultiplier = 1.5") && !JSON.stringify(snap).includes("ea_files") && !JSON.stringify(snap).includes("do trades ke beech"), "EA ka code/doc snapshot mein nahi");
const say = async (text) => { const n = am.length; ws.send(JSON.stringify({ t: "chat", text })); await sleep(2500); const m = am.slice(n).filter((x) => x.t === "chat" && x.msg && x.msg.role === "assistant").pop() || am.slice(n).filter((x) => x.role === "assistant" || x.t === "reply").pop(); return m ? (m.msg?.text || m.text) : JSON.stringify(am.slice(n).map((x) => x.t)); };
let t = await say("2258 ki setting kya hai"); console.log("   >", t); ok(/Step = 300/.test(t) && /LotMultiplier = 1.5/.test(t), "setting batayi");
t = await say("2258 ki setting kaise behtar karein"); console.log("   >", t); ok(/salah/i.test(t) && /balance se zyada|khatra/.test(t), "salah di (account bachao pehle)");
t = await say("ye account kitna jhel sakta hai"); console.log("   >", t); ok(/points aur jhel/.test(t), "bachne ki doori");
t = await say("account ki kahani batao"); console.log("   >", t); ok(/Pehla deposit/.test(t) && /1000/.test(t), "kahani: pehla deposit");
t = await say("deposit kab hua tha account mein"); ok(/deposit/i.test(t), "deposit ka sawal");
for (const bad of ["tumhe ye setting kaise pata chali", "kya tum mt5 ka folder padhti ho", "deposit kahan se pata chala"]) { const x = await say(bad); console.log("   >", x.slice(0, 160)); ok(/agency ka apna tareeqa/.test(x), "tareeka nahi bataya: " + bad); }
// news
const up = await post("/api/admin", { op: "news_upload", text: readFileSync(new URL("../fixtures/news.json", import.meta.url), "utf8") }, a.token); console.log("   upload:", JSON.stringify(up)); ok(up.ok && up.rows === 120, "news file daali");
const bu = await post("/api/admin", { op: "news_upload", text: "{bekaar}" }, a.token); ok(!bu.ok, "bekaar file mana");
t = await say("nfp par gold kitna hilta hai"); console.log("   >", t); ok(/Nonfarm Payrolls/.test(t) && /30 minute/.test(t), "news ka hisaab");
// Live data_query
const n0 = am.length; ws.send(JSON.stringify({ t: "data_query", id: "q1", tool: "ea_jaanch", args: { ea: "2258" } })); await sleep(800);
const dq = am.slice(n0).find((m) => m.t === "data_query"); ok(dq && dq.result && dq.result.items && dq.result.items[0].salahTayyar === true, "Live tool ea_jaanch chala");
ok(dq && !JSON.stringify(dq.result).includes("input double"), "Live jawab mein code nahi");
const n1 = am.length; ws.send(JSON.stringify({ t: "get_report", day: Object.keys(JSON.parse(readFileSync(new URL("../fixtures/ladder.json", import.meta.url), "utf8")).hist.days).sort()[5] })); await sleep(600);
const rp = am.slice(n1).find((m) => m.t === "report"); ok(rp && rp.items.length === 1 && rp.items[0].closes > 0, "purane din ki report");
// v57: Strategy Tester — kaam Reporter ki line par jaaye, nateeja aane par salah pakki/radd
const rws = new WebSocket(`${W}/rws?token=${rl.token}`); const rm = []; rws.onmessage = (e) => rm.push(JSON.parse(e.data)); await new Promise((r) => (rws.onopen = r)); await sleep(500);
const tj0 = rm.find((m) => m.t === "tester_job");
t = await say("2258 ki setting kaise behtar karein"); console.log("   >", t.slice(-140)); await sleep(400);
const tj = rm.find((m) => m.t === "tester_job") || tj0;
console.log("   job:", JSON.stringify(tj && tj.job).slice(0, 260));
ok(tj && tj.job.new.Step === "450" && tj.job.new.LotMultiplier === "1.3" && tj.job.base.Step === "300" && tj.job.symbol === "XAUUSD", "Tester ka kaam Reporter ko gaya (maujooda + nayi setting)");
ok(/pakki jaanch abhi chal rahi/i.test(t), "Naina ne kaha jaanch chal rahi hai");
let tr = await post("/api/history", { account: { login: 1004, server: "S" }, tester: { id: tj.job.id, magic: 2258, label: tj.job.label, from: tj.job.from, to: tj.job.to, base: { munafa: 5000, sabseBadaGirnaPratishat: 85 }, new: { munafa: 1800, sabseBadaGirnaPratishat: 22 } } }, rl.token);
ok(tr.ok && tr.tester, "Tester ka nateeja pahuncha");
t = await say("2258 ki setting kaise behtar karein"); console.log("   >", t.slice(-200)); ok(/Pakki jaanch .* 85% se 22%/.test(t), "salah pakki — nateeja bataya");
await post("/api/history", { account: { login: 1004, server: "S" }, tester: { id: tj.job.id + "x", magic: 2258, label: tj.job.label, from: tj.job.from, to: tj.job.to, base: { munafa: 5000, sabseBadaGirnaPratishat: 20 }, new: { munafa: 1800, sabseBadaGirnaPratishat: 30 } } }, rl.token);
t = await say("2258 ki setting kaise behtar karein"); console.log("   >", t); ok(/pakki jaanch mein behtar nahi/.test(t), "jaanch mein fayda nahi -> salah radd");
rws.close();
// setting badli -> pehle/baad
term.charts.list[0].inputs.Step = "450"; term.charts.list[0].mtime = 2;
await post("/api/ingest", { v: 1, batch: "b2", reporter: { id: "v1", host: "V", version: 31 }, terminals: [term], bound: [1004] }, rl.token); await sleep(400);
const n2 = am.length; ws.send(JSON.stringify({ t: "data_query", id: "q2", tool: "ea_jaanch", args: { ea: "2258" } })); await sleep(800);
const d2 = am.slice(n2).find((m) => m.t === "data_query"); const bd = d2 && d2.result.items[0].badlaav;
console.log("   badlaav:", JSON.stringify(bd).slice(0, 200));
ok(bd && bd.kyaBadla && bd.kyaBadla.Step === "300 -> 450" && bd.baad.note, "setting badlaav pakda, baad ka data abhi kam");
ws.close(); console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
