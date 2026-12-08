// v62: EA Card — Naina EA ko khud samajhti hai; file daalne ka option; "ek pal" wala turant jawab
import { readFileSync } from "fs";
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_EACARD62", HUB2 = "TESTHUB_EACARD62B";
const post = async (p, b, t) => { const r = await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) }); try { return await r.json(); } catch { return { status: r.status }; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const sym = { name: "XAUUSD", bid: 1995, ask: 1995.3, spread: 30, tick_time: Math.floor(Date.now() / 1000), point: 0.01, digits: 2, contract: 100, tick_value: 1, tick_size: 0.01, swap_long: 0, swap_short: 0, atr_d1: 25, margin_buy: 400, margin_sell: 400, trade_mode: 4 };
const term = (charts) => ({ account: { login: 1004, server: "S", so_level: 50, so_mode: 0, so_call: 100, leverage: 500, currency: "USD" },
  terminal: { id: "t1", path: "p", running: true, connected: true, trade_allowed: true },
  live: { balance: 1500, equity: 1500, profit: 0, margin: 0, margin_level: 0, orders_count: 0, orders: [], symbols: [sym], positions: [] }, deals: [],
  ...(charts ? { charts: { profile: "Default", list: charts } } : {}) });
const chart = { file: "chart01.chr", mtime: 1, symbol: "XAUUSD", expert: "LadderEA", period: "1:15", inputs: { MagicNumber: "2258", Step: "300", LotMultiplier: "1.5", Lot: "0.01", MaxTrades: "2", UseTrailing: "false" } };
// --- client 1: chart + code (Reporter) + purana hisaab
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 34 }, terminals: [term([chart])] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "k@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "K", email: "kk@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "kk@test.com", password: c.password, kind: "app" });
const rl = await post("/api/login", { email: "kk@test.com", password: c.password, kind: "reporter" });
const h = await post("/api/history", JSON.parse(readFileSync(new URL("../fixtures/ladder.json", import.meta.url), "utf8")), rl.token);
ok(h.ok, "purana hisaab + EA code pahuncha");
const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push({ ...JSON.parse(e.data), _at: Date.now() }); await new Promise((r) => (ws.onopen = r)); await sleep(800);
const dq = async (args) => { const n = am.length; ws.send(JSON.stringify({ t: "data_query", id: "q" + n, tool: "ea_samajh", args })); for (let i = 0; i < 60; i++) { await sleep(100); const m = am.slice(n).find((x) => x.t === "data_query"); if (m) return m.result; } return null; };
const say = async (text) => { const n = am.length, t0 = Date.now(); ws.send(JSON.stringify({ t: "chat", text })); for (let i = 0; i < 80; i++) { await sleep(50); const m = am.slice(n).find((x) => x.t === "chat" && x.role === "assistant"); if (m) return [m.text, Date.now() - t0, am.slice(n)]; } return ["", 9999, am.slice(n)]; };
let r = await dq({}); const it = r && r.items && r.items[0];
console.log("   card:", it && JSON.stringify({ ea: it.ea, jaat: it.jaat, gadbad: it.gadbad, kyaMila: it.kyaMila, kyaDaalein: it.kyaDaalein }));
ok(it && it.ea === "LadderEA" && /grid|martingale/.test(it.jaat.jaat), "EA ki jaat pehchaani (trades se)");
const lm = it && it.setting.find((x) => x.naam === "LotMultiplier");
ok(lm && lm.kism === "mult" && lm.pakka && /kitna guna/.test(lm.matlab), "setting ka matlab code ke comment se (pakka)");
const mt = it && it.setting.find((x) => x.naam === "MaxTrades");
ok(mt && mt.kism === "maxtrades" && !mt.pakka, "code mein na ho to aam bhasha se matlab (pakka nahi)");
ok(it && it.gadbad.some((x) => /MaxTrades = 2/.test(x)), "gadbad pakdi: MaxTrades 2 par usse zyada trade khuli");
ok(it && it.kyaMila.includes("code ke inputs") && it.kyaMila.some((x) => /bartaav/.test(x)) && !it.kyaDaalein, "code mila — file maangne ki zaroorat nahi");
let [t, ms] = await say("mera EA kya karta hai"); console.log("   >", t, ms + "ms");
ok(/^LadderEA: /.test(t) && /Gadbad dikhi/.test(t) && ms < 1500, `Naina ka apna turant jawab (${ms} ms)`);
ok(t.split(/\s+/).length <= 75 && !/UseTrailing/.test(t), `jawab chhota, sirf zaroori setting (${t.split(/\s+/).length} shabd)`);
ok(!/mq5|code|file|ea_files|comment/i.test(t), "jawab mein file/code ka zikr nahi");
[t] = await say("2258 ki setting ka matlab samjhao"); console.log("   >", t.slice(0, 140));
ok(/^LadderEA: /.test(t), "'setting ka matlab' -> samajh (sirf list nahi)");
[t] = await say("2258 ki setting kya hai"); ok(/Step = 300/.test(t), "'setting kya hai' pehle jaisa (list) — purana bartaav nahi toota");
[t] = await say("EA ki file kahan daalun"); console.log("   >", t.slice(0, 120));
ok(/Apne EA ki files/.test(t), "Naina khud batati hai file kahan daalein");
// turant "ek pal"
let [t2, ms2, msgs] = await say("__dheema__ mere account ke baare mein kuch anokha batao");
const ack = msgs.find((x) => x.t === "chat_ack"), rep = msgs.find((x) => x.t === "chat" && x.role === "assistant");
console.log("   ack:", ack && ack.text, ack && rep ? rep._at - ack._at + "ms pehle" : "");
ok(ack && /Ek pal/.test(ack.text) && rep && ack._at < rep._at, "der wale sawal par turant 'Ek pal, dekh rahi hoon…'");
// v62: naya sawal aaye to purane (der wale) ka jawab chhodo
{ const n = am.length; ws.send(JSON.stringify({ t: "chat", text: "__dheema__ purana sawal kuch bhi" })); await sleep(300);
  const [tn] = await say("aaj kitna munafa hua"); await sleep(4000);
  const after = am.slice(n).filter((x) => x.t === "chat" && x.role === "assistant");
  console.log("   jawab:", after.map((x) => x.text.slice(0, 50)));
  ok(after.length === 1 && /munafa|band hui|trades/i.test(after[0].text), "naya sawal aate hi purana jawab chhoda, sirf naye ka jawab");
  ok(!am.slice(n).some((x) => x.t === "chat_ack"), "purane sawal ka 'ek pal' bhi nahi aaya"); }
const n0 = am.length; await say("aaj kitna munafa hua"); await sleep(1500);
{ const [tc] = await say("stop loss aur take profit mein kya farq hai"); console.log("   >", tc.slice(0, 80));
  ok(!/band hui trades/.test(tc), "samajhne wala sawal ('kya farq') hisaab wala jawab nahi deta"); }
{ const [tk] = await say("gold mein grid EA chalane ka sabse bada khatra kya hai"); ok(!/band trade nahi|sabse achha|sabse kam/.test(tk), "'sabse bada khatra' par EA ranking wala galat jawab nahi"); }
{ const [tp] = await say("aaj ka profit kya hai"); ok(/band hui trades/.test(tp), "'aaj ka profit kya hai' pehle jaisa hisaab"); }
ok(!am.slice(n0).some((x) => x.t === "chat_ack"), "turant wale jawab par 'ek pal' nahi aaya");
ws.close();
// --- client 2: koi chart setting nahi — sirf daali hui .set file
await post("/api/ingest/" + HUB2, { v: 1, batch: "c1", reporter: { id: "v2", host: "V", version: 34 }, terminals: [term(null)] });
const c2 = await post("/api/admin", { op: "create", name: "K2", email: "kk2@test.com", hub: HUB2 }, a.token);
const l2 = await post("/api/login", { email: "kk2@test.com", password: c2.password, kind: "app" });
const ws2 = new WebSocket(`${W}/ws?token=${l2.token}`); const bm = []; ws2.onmessage = (e) => bm.push(JSON.parse(e.data)); await new Promise((r) => (ws2.onopen = r)); await sleep(800);
ws2.send(JSON.stringify({ t: "add_doc", name: "GoldGrid.set", text: "; GoldGrid\nInpLotSize=0.02||0.01||0.01||0.1||N\nInpGridStep=250\nInpLotMultiplier=1.4\nInpMaxTrades=10\nInpMagicNumber=555\n" })); await sleep(500);
const n2 = bm.length; ws2.send(JSON.stringify({ t: "chat", text: "mera EA kaisa hai" }));
let t3 = ""; for (let i = 0; i < 40 && !t3; i++) { await sleep(100); const m = bm.slice(n2).find((x) => x.t === "chat" && x.role === "assistant"); if (m) t3 = m.text; }
console.log("   >", t3);
ok(/^GoldGrid: /.test(t3) && /InpLotMultiplier 1.4 \(har nayi trade ka lot/.test(t3), "sirf set file se bhi samjha (naam se matlab)");
ok(/source code \(\.mq5\) ya guide/.test(t3), "code/guide na ho to khud kehti hai kaunsi file daalein");
ws2.close();
console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
