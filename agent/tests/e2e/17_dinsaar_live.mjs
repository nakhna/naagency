// v63: Live awaaz ke raaste se din_saar — purane din (7 din se pehle) ka hisaab (pehle Live ke paas yeh tool nahi tha)
import { readFileSync } from "fs";
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_DINSAAR63";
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
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "ds@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "D", email: "dds@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "dds@test.com", password: c.password, kind: "app" });
const rl = await post("/api/login", { email: "dds@test.com", password: c.password, kind: "reporter" });
const h = await post("/api/history", JSON.parse(readFileSync(new URL("../fixtures/ladder.json", import.meta.url), "utf8")), rl.token);
console.log("   history:", JSON.stringify(h));
ok(h.ok && h.days > 100 && h.px === 1 && h.files === 1, "purana hisaab, bhav aur EA file pahunche");
const bad = await post("/api/history", { account: { login: 1004 } }, l.token); ok(!bad.ok, "app ka token history nahi bhej sakta");
const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push(JSON.parse(e.data)); await new Promise((r) => (ws.onopen = r)); await sleep(500);
const q = async (tool, args) => { const id = "t" + Math.random(); const n = am.length; ws.send(JSON.stringify({ t: "data_query", id, tool, args })); for (let i = 0; i < 60; i++) { await sleep(50); const m = am.slice(n).find((x) => x.t === "data_query" && x.id === id); if (m) return m.result; } return null; };
const ymd = (d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
let r = await q("din_saar", { from: ymd(60), to: ymd(30) });
console.log("   din_saar:", JSON.stringify(r).slice(0, 300));
ok(r && r.daayra && r.daayra.from === ymd(60) && r.daayra.to === ymd(30) && !r.error, "Live: 30-60 din purana hisaab mila (din_saar)");
r = await q("din_saar", { from: ymd(10) });
ok(r && r.daayra && r.daayra.from === ymd(10) && r.daayra.to === ymd(10), "Live: ek din (to khaali = wahi din)");
r = await q("din_saar", { from: ymd(20), to: ymd(40) });
ok(r && r.daayra && r.daayra.from === ymd(40) && r.daayra.to === ymd(20), "Live: ulte din seedhe kiye");
r = await q("trade_data", {});
ok(r && !r.error, "purane tool (trade_data) pehle jaise chalte hain");
r = await q("koi_anjaan_tool", {});
ok(r && r.error === "unknown", "anjaan tool par saaf error");
ws.close();
process.exit(process.exitCode || 0);
