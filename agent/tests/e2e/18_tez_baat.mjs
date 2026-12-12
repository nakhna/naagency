// v65: Tez baat-cheet — nakli Gemini (is test ka apna chhota server) se jaanch:
//  1. halki baat (namaste / kaisi ho) = tez model + chhoti hidayat (aaj ki trades / alerts nahi), jawab bante bante (chat_part) aata hai
//  2. data wala sawal = aam model + poori hidayat (sthir qaide pehle, data baad mein); tool ke chakkar mein Gemini ki "signature" wapas jaati hai
//  3. tez model na mile (404) = turant aam model se jawab (Workers AI tak nahi)
import http from "node:http";
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_TEZ65";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };

// ---- Nakli Gemini (8797) ----
const LOG = []; let lite404 = false;
const fake = http.createServer((req, res) => {
  let body = ""; req.on("data", (d) => (body += d)); req.on("end", async () => {
    const m = /\/models\/([^:]+):(\w+)/.exec(req.url || "") || [];
    const model = decodeURIComponent(m[1] || ""), stream = m[2] === "streamGenerateContent";
    let j = {}; try { j = JSON.parse(body); } catch { /* */ }
    const sys = String(j.systemInstruction?.parts?.[0]?.text || "");
    const contents = j.contents || [];
    const lastUser = [...contents].reverse().find((c) => c.role === "user")?.parts?.map((p) => p.text || "").join("") || "";
    const firstUser = [...contents].reverse().find((c) => c.role === "user" && (c.parts || []).some((p) => p.text))?.parts?.map((p) => p.text || "").join("") || ""; // aakhri likha sawal
    const hadFnResp = contents.some((c) => (c.parts || []).some((p) => p.functionResponse));
    const sigBack = contents.some((c) => c.role === "model" && (c.parts || []).some((p) => p.functionCall && p.thoughtSignature === "sig-65"));
    if (process.env.NAINA_DUMP) (await import("node:fs")).writeFileSync(`${process.env.NAINA_DUMP}/sys_${LOG.length}.txt`, sys);
    LOG.push({ model, stream, sysLen: sys.length, sys, lastUser, hadFnResp, sigBack, tools: (j.tools?.[0]?.functionDeclarations || []).map((d) => d.name) });
    if (lite404 && model.includes("lite")) { res.writeHead(404, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { code: 404, message: "model not found" } })); return; }
    const parts = /TOOLTEST/.test(firstUser) && !hadFnResp ? [[{ functionCall: { name: "cycle_data", args: {} }, thoughtSignature: "sig-65" }]]
      : /TOOLTEST/.test(firstUser) ? [[{ text: "Gold wala EA theek chal raha hai. " }], [{ text: "Aaj koi gehra drawdown nahi hua." }]]
      : [[{ text: "Main bilkul theek hoon, shukriya poochhne ke liye. " }], [{ text: "Aap batayein, aaj " }], [{ text: "main kya madad karun?" }]];
    if (!stream) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ candidates: [{ content: { role: "model", parts: parts.flat() } }] })); return; }
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const p of parts) { res.write("data: " + JSON.stringify({ candidates: [{ content: { role: "model", parts: p } }] }) + "\r\n\r\n"); await sleep(400); }
    res.end();
  });
});
await new Promise((r) => fake.listen(8797, "127.0.0.1", r));

const term = { account: { login: 1065, server: "S" }, terminal: { id: "t1", path: "p", running: true, connected: true, trade_allowed: true }, live: { balance: 10000, equity: 10100, profit: 100, margin: 100, margin_level: 9000, orders_count: 0, positions: [] }, deals: [] };
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 32 }, terminals: [term] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "t65@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "T", email: "tt65@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "tt65@test.com", password: c.password, kind: "app" });
const rl = await post("/api/login", { email: "tt65@test.com", password: c.password, kind: "reporter" });
await post("/api/ingest", { v: 1, batch: "b2", reporter: { id: "v1", host: "V", version: 32 }, bound: [1065], terminals: [term] }, rl.token);
const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push({ ...JSON.parse(e.data), at: Date.now() }); await new Promise((r) => (ws.onopen = r)); await sleep(800);

async function ask(q) {
  const n = am.length, k = LOG.length, t0 = Date.now(); ws.send(JSON.stringify({ t: "chat", text: q }));
  let fin; for (let i = 0; i < 200 && !fin; i++) { await sleep(100); fin = am.slice(n).find((x) => x.t === "chat" && x.role === "assistant"); }
  const parts = am.slice(n).filter((x) => x.t === "chat_part");
  console.log(`   "${q}" -> ${fin ? fin.at - t0 : "?"} ms, ${parts.length} hisse: ${fin && fin.text}`);
  return { fin, parts, reqs: LOG.slice(k), t0 };
}

// 1. halki baat
const r1 = await ask("namaste, mujhe ek achha sa sher sunao");
ok(r1.fin && /madad karun/.test(r1.fin.text), "halki baat ka poora jawab aaya");
ok(r1.reqs[0] && r1.reqs[0].model === "gemini-3.5-flash-lite" && r1.reqs[0].stream, "halki baat: tez model, bante-bante (stream)");
ok(r1.reqs[0] && !r1.reqs[0].sys.includes("## Aaj ki trades") && !r1.reqs[0].sys.includes("## Haal ke alerts"), "halki baat: hidayat mein trades/alerts ka bojh nahi");
ok(r1.reqs[0] && r1.reqs[0].sys.includes("GOPNIYATA") && r1.reqs[0].sys.includes("BHASHA"), "halki baat mein bhi saare zaroori qaide");
ok(r1.parts.length >= 2 && r1.parts[0].at < r1.fin.at - 300, `jawab bante bante dikha (${r1.parts.length} hisse, pehla ${r1.parts[0] ? r1.fin.at - r1.parts[0].at : "?"} ms pehle)`);
ok(r1.parts.length && r1.fin.sid === r1.parts[0].sid && r1.parts.every((p) => r1.fin.text.startsWith(p.text)), "aakhri jawab usi bulbule ka (sid), har hissa usi ki shuruaat");

// 2. data wala sawal + tool + signature
const r2 = await ask("TOOLTEST gold wale EA mein drawdown kitna gaya?");
ok(r2.fin && /drawdown nahi hua/.test(r2.fin.text), "data wale sawal ka jawab (tool ke baad)");
ok(r2.reqs.length >= 2 && r2.reqs.every((x) => x.model === "gemini-3.6-flash"), "data wala sawal: aam (poora) model");
const s2 = r2.reqs[0] ? r2.reqs[0].sys : "";
ok(s2.includes("## Aaj ki trades") && s2.includes("## Haal ke alerts"), "data wale sawal mein poora data");
ok(s2.indexOf("GOPNIYATA") > 0 && s2.indexOf("GOPNIYATA") < s2.indexOf("## Accounts abhi") && s2.indexOf("PAIR/SYMBOL") < s2.indexOf("Aaj ki taareekh"), "sthir qaide pehle, badalta data baad mein (Gemini cache)");
ok(s2.includes("LAMBAI: aam jawab 2–4 chhote vakya"), "chhota jawab ka qaida");
ok(r2.reqs[1] && r2.reqs[1].hadFnResp && r2.reqs[1].sigBack, "tool ke baad Gemini ki signature wapas gayi (Gemini 3 ki shart)");
ok(r2.reqs[0] && r2.reqs[0].tools.includes("cycle_data"), "tools saath gaye");
ok(!am.some((x) => x.t === "chat_part" && x.sid === (r2.parts[0] || {}).sid && /cycle_data/.test(x.text)), "tool bulane wala hissa client ko nahi dikha");

// 3. tez model na mile -> aam model
lite404 = true;
const r3 = await ask("shukriya, bahut achha laga");
ok(r3.fin && /madad karun/.test(r3.fin.text) && /gemini-3\.6-flash/.test(r3.fin.model || ""), "tez model 404 -> aam model ne jawab diya (Workers AI nahi)");
ok(r3.reqs.length === 2 && r3.reqs[0].model === "gemini-3.5-flash-lite" && r3.reqs[1].model === "gemini-3.6-flash", "pehle tez, phir turant aam model");

// 4. Naap: asli jaisa bojh (150 trades aaj, 1 .set file 12k akshar, EA ki jaankari 30k akshar) — hidayat kitni chhoti hui
const deal = (k) => ({ ticket: 9000 + k, time: Math.floor(Date.now() / 1000) - 3000 + k * 10, symbol: "XAUUSD", type: k % 2, entry: k % 2, volume: 0.01, price: 2300 + k, profit: k % 2 ? 1.5 : 0, swap: 0, commission: 0, magic: 555, comment: "grid step " + k, position_id: 5000 + Math.floor(k / 2) });
const term2 = { ...term, deals: Array.from({ length: 150 }, (_, k) => deal(k)), presets: [{ name: "GoldGrid.set", content: Array.from({ length: 600 }, (_, k) => `Input${k}=value${k}`).join("\n").slice(0, 12000) }] };
await post("/api/ingest", { v: 1, batch: "b3", reporter: { id: "v1", host: "V", version: 32 }, bound: [1065], terminals: [term2] }, rl.token);
ws.send(JSON.stringify({ t: "add_doc", name: "EA ke qaide.txt", text: "Qaida: grid har 250 point par. ".repeat(1000) })); await sleep(800);
lite404 = false;
const r4 = await ask("gold wale EA ke drawdown par aapki kya raay hai");
const r5 = await ask("namaste, ek sher sunao");
const r6 = await ask("GoldGrid set file mein lot ka input kaunsa hai");
const len = (r) => (r.reqs[0] ? r.reqs[0].sysLen : 0);
console.log(`   NAAP hidayat: data wala sawal ${len(r4)} akshar, halki baat ${len(r5)} akshar, .set wala sawal ${len(r6)} akshar`);
ok(len(r4) > 0 && !r4.reqs[0].sys.includes("Qaida: grid") && !r4.reqs[0].sys.includes("Input599="), "aam data sawal: EA ki files hidayat mein nahi (ea_files tool se)");
ok(r4.reqs[0] && r4.reqs[0].tools.includes("ea_files"), "ea_files tool diya gaya");
ok(r6.reqs[0] && r6.reqs[0].sys.includes("Input10=value10") && r6.reqs[0].sys.includes("Qaida: grid"), ".set / EA wala sawal: files hidayat mein (pehle jaisa)");
ok(len(r5) > 0 && len(r5) < len(r4) && !r5.reqs[0].sys.includes("## Aaj ki trades") && !r5.reqs[0].sys.includes("Qaida: grid"), "halki baat ki hidayat data wale se chhoti (sirf qaide + abhi ka haal)");
const nTr = (r) => (((r.reqs[0] || {}).sys || "").match(/"entry":/g) || []).length;
ok(nTr(r4) > 0 && nTr(r4) <= 40, `aaj ki trades hidayat mein ${nTr(r4)} (40 tak; baaki trade_data tool se)`);
const n7 = am.length; ws.send(JSON.stringify({ t: "data_query", id: "ef", tool: "ea_files", args: { khoj: "set" } }));
let ef; for (let i = 0; i < 50 && !ef; i++) { await sleep(100); ef = am.slice(n7).find((x) => x.t === "data_query" && x.id === "ef"); }
ok(ef && ef.result && Array.isArray(ef.result.setFiles) && ef.result.setFiles[0] && /Input10=value10/.test(ef.result.setFiles[0].inputs) && !ef.result.jaankari, "Live / tool: ea_files se .set file mili (sirf set maanga to sirf set)");

ws.close(); fake.close(); console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
