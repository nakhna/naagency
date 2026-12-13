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
    const parts = /TOOLTEST/.test(firstUser) && !hadFnResp ? [[{ functionCall: { name: "data", args: { kaam: "cycles" } }, thoughtSignature: "sig-65" }]]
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
ok(s2.includes("## Accounts abhi") && s2.includes("## Aaj ab tak ka hisaab") && !s2.includes("## Aaj ki trades") && !s2.includes('"openPositions"'), "v66: data wale sawal mein chhota saar (kachcha data nahi; byora tool se)");
ok(s2.indexOf("GOPNIYATA") > 0 && s2.indexOf("GOPNIYATA") < s2.indexOf("## Accounts abhi") && s2.indexOf("PAIR/SYMBOL") < s2.indexOf("Aaj ki taareekh"), "sthir qaide pehle, badalta data baad mein (Gemini cache)");
ok(s2.includes("LAMBAI: aam jawab 2–4 chhote vakya"), "chhota jawab ka qaida");
ok(r2.reqs[1] && r2.reqs[1].hadFnResp && r2.reqs[1].sigBack, "tool ke baad Gemini ki signature wapas gayi (Gemini 3 ki shart)");
ok(r2.reqs[0] && r2.reqs[0].tools.includes("data") && r2.reqs[0].tools.length <= 6, `v66: 5-6 tools saath gaye (${r2.reqs[0] && r2.reqs[0].tools.join(", ")})`);
ok(r2.reqs.length === 2, "v66: tool ke saath bhi 2 chakkar");
ok(!am.some((x) => x.t === "chat_part" && x.sid === (r2.parts[0] || {}).sid && /kaam|cycles/.test(x.text)), "tool bulane wala hissa client ko nahi dikha");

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
ok(r4.reqs[0] && r4.reqs[0].tools.includes("ea") && r4.reqs[0].sys.includes("ea (kaam: files)") && !r4.reqs[0].sys.includes("ea_files"), "ea tool (kaam: files) diya gaya, qaidon mein naya naam");
ok(r6.reqs[0] && r6.reqs[0].sys.includes("Input10=value10") && r6.reqs[0].sys.includes("Qaida: grid"), ".set / EA wala sawal: files hidayat mein (pehle jaisa)");
ok(len(r5) > 0 && len(r5) < len(r4) && !r5.reqs[0].sys.includes("## Aaj ki trades") && !r5.reqs[0].sys.includes("Qaida: grid"), "halki baat ki hidayat data wale se chhoti (sirf qaide + abhi ka haal)");
const nTr = (r) => (((r.reqs[0] || {}).sys || "").match(/"entry":/g) || []).length;
ok(nTr(r4) === 0 && ((r4.reqs[0] || {}).sys || "").includes("Aaj ab tak ka hisaab"), `v66: aaj ki ek-ek trade hidayat mein nahi (${nTr(r4)}); saar hai, byora trade_data tool se`);
const n7 = am.length; ws.send(JSON.stringify({ t: "data_query", id: "ef", tool: "ea_files", args: { khoj: "set" } }));
let ef; for (let i = 0; i < 50 && !ef; i++) { await sleep(100); ef = am.slice(n7).find((x) => x.t === "data_query" && x.id === "ef"); }
ok(ef && ef.result && Array.isArray(ef.result.setFiles) && ef.result.setFiles[0] && /Input10=value10/.test(ef.result.setFiles[0].inputs) && !ef.result.jaankari, "Live / tool: ea_files se .set file mili (sirf set maanga to sirf set)");

// 5. v66: taiyar jawab — Gemini bulaye bina; "namaste, kaisi ho" par trades nahi
for (const [q, re, why] of [["namaste, kaisi ho?", /theek|badhiya/i, "namaste, kaisi ho -> haal-chaal"], ["shukriya", /swagat|koi baat nahi/i, "shukriya"], ["tum kaun ho", /Naina/, "parichay"]]) {
  const r = await ask(q);
  ok(r.fin && re.test(r.fin.text) && !/trade|floating|balance/i.test(r.fin.text) && r.reqs.length === 0, `taiyar jawab (Gemini nahi): ${why}`);
}
const rs = await ask("sab theek hai?");
ok(rs.fin && rs.reqs.length === 0 && /account|balance|floating|trade/i.test(rs.fin.text), "'sab theek hai?' -> abhi ka haal (pehle jaisa)");
const rx = await ask("XAUUSD mein kitni trade khuli hain");
ok(rx.fin && rx.reqs.length === 0 && /Abhi.* kul 0 trade khuli hain/.test(rx.fin.text), "'XAUUSD mein kitni trade khuli hain' = abhi khuli (aaj ki ginti nahi)");
const rp = await ask("aaj kis pair se sabse zyada kamaya");
ok(rp.fin && !/dono milakar/.test(rp.fin.text), "'kis pair se sabse zyada' par kul P&L ka galat taiyar jawab nahi");
const rm = await ask("margin kitna hai");
ok(rm.fin && rm.reqs.length === 0 && /margin/i.test(rm.fin.text), "margin -> taiyar jawab");
const ra = await ask("kitne account jude hain");
ok(ra.fin && ra.reqs.length === 0 && /1 account juda hai/.test(ra.fin.text), "kitne account -> taiyar jawab");

// 6. v66: teesra raasta — laptop ka Ollama (data ka seedha sawal laptop par; gehra sawal Gemini; Ollama na chale to Gemini)
const wait = async (n, f, ms = 3000) => { let x; for (let i = 0; i < ms / 50 && !x; i++) { await sleep(50); x = am.slice(n).find(f); } return x; };
let n6 = am.length; ws.send(JSON.stringify({ t: "local_ai", ok: true, model: "qwen2.5:3b" }));
const lc0 = await wait(n6, (x) => x.t === "local_ctx");
ok(!!lc0, "v68: laptop ka raasta pehle se chalu (admin tick ke bina saar bheja)");
await post("/api/admin", { op: "update", id: c.client.id, features: { n_laptop: false } }, a.token); await sleep(500);
n6 = am.length; ws.send(JSON.stringify({ t: "local_ai", ok: true, model: "qwen2.5:3b" }));
ok(!(await wait(n6, (x) => x.t === "local_ctx", 700)), "admin tick hataye to laptop ka raasta band");
await post("/api/admin", { op: "update", id: c.client.id, features: { n_laptop: true } }, a.token); await sleep(500);
n6 = am.length; ws.send(JSON.stringify({ t: "local_ai", ok: true, model: "qwen2.5:3b" }));
const lc = (await wait(n6, (x) => x.t === "local_ctx")) || lc0;
ok(lc && /DATA:/.test(lc.system) && /Accounts abhi/.test(lc.system) && /GEMINI/.test(lc.system) && lc.system.length < 6100 && lc.v, `laptop ko chhota saar + qaide mile (${lc ? lc.system.length : 0} akshar)`);
ok(lc && !/Input10=value10|Qaida: grid|"entry":/.test(lc.system), "laptop ke saar mein .set / EA files / kachchi trades nahi");
const LQ = "balance aur equity mein kitna fark hai";
n6 = am.length; let k6 = LOG.length; ws.send(JSON.stringify({ t: "chat", text: LQ }));
const cl = await wait(n6, (x) => x.t === "chat_local");
ok(cl && cl.q === LQ && /^l\d+$/.test(cl.sid) && !cl.system && cl.v === lc.v, "data ka sawal laptop ko gaya (saar pehle se laptop par, dobara nahi bheja)");
await sleep(300); ok(LOG.length === k6, "laptop wale sawal par Gemini nahi bulaya");
n6 = am.length; ws.send(JSON.stringify({ t: "chat_local_done", sid: cl && cl.sid, text: "Aaj GoldGrid sabse achha chala.", ms: 900, first: 300 }));
const cf = await wait(n6, (x) => x.t === "chat" && x.role === "assistant");
ok(cf && cf.sid === (cl && cl.sid) && /Laptop/.test(cf.model) && cf.speak && /GoldGrid/.test(cf.text), "laptop ka jawab sabko dikha + history mein (usi bulbule ka sid, bolna hai)");
n6 = am.length; ws.send(JSON.stringify({ t: "chat_local_done", sid: cl && cl.sid, text: "dobara" }));
await sleep(400); ok(!am.slice(n6).some((x) => x.t === "chat" && x.text === "dobara"), "ek jawab ek hi baar (naqli/dobara 'done' nahi maana)");
const rg = await ask("GoldGrid ki setting behtar kaise karun?");
ok(rg.fin && rg.reqs.length >= 1 && !am.slice(-20).some((x) => x.t === "chat_local" && x.q.includes("behtar")), "salah wala sawal Gemini ko (laptop ko nahi)");
const LQ2 = "555 magic wale EA ki kitni trades khuli hain";
n6 = am.length; k6 = LOG.length; ws.send(JSON.stringify({ t: "chat", text: LQ2 }));
const cl2 = await wait(n6, (x) => x.t === "chat_local");
ok(!!cl2, "doosra data sawal bhi laptop ko");
ws.send(JSON.stringify({ t: "chat", text: LQ2, noLocal: true })); // laptop ka Ollama na chala -> app wahi sawal Gemini ko
const cg = await wait(n6, (x) => x.t === "chat" && x.role === "assistant", 8000);
ok(cg && LOG.length > k6, "Ollama na chala -> wahi sawal Gemini se jawab");
ok(am.slice(n6).filter((x) => x.t === "chat" && x.role === "user" && x.text === LQ2).length === 1, "dobara bhejne par sawal do baar nahi likha");
ws.send(JSON.stringify({ t: "local_ai", ok: false, model: "" })); await sleep(200);
n6 = am.length; k6 = LOG.length; ws.send(JSON.stringify({ t: "chat", text: LQ }));
const cg2 = await wait(n6, (x) => x.t === "chat" && x.role === "assistant", 8000);
ok(cg2 && !am.slice(n6).some((x) => x.t === "chat_local"), "laptop par Ollama nahi -> seedha Gemini");
ws.send(JSON.stringify({ t: "ttfw", ms: 1234, path: "ollama" })); ws.send(JSON.stringify({ t: "ttfw", ms: -5, path: "x" })); await sleep(200);
ok(ws.readyState === 1, "pehle shabd ka samay (ttfw) server ne liya");

// 7. v66: laptop ki ladki wali awaaz (Piper) — "Tamil awaaz download kar lo", Naina ka poochhna, download ke baad kin bhashaon mein
let n7b = am.length, k7 = LOG.length; ws.send(JSON.stringify({ t: "chat", text: "Tamil awaaz download kar lo" }));
const pg0 = await wait(n7b, (x) => x.t === "chat" && x.role === "assistant", 6000);
ok(!am.slice(n7b).some((x) => x.t === "piper_get"), "jis laptop ne Piper nahi bataya use download ka hukm nahi bheja");
ws.send(JSON.stringify({ t: "piper", ok: true, have: ["hi", "en", "xx"] })); await sleep(200);
n7b = am.length; k7 = LOG.length; ws.send(JSON.stringify({ t: "chat", text: "Tamil awaaz download kar lo" }));
const pg = await wait(n7b, (x) => x.t === "piper_get");
const pa = am.slice(n7b).find((x) => x.t === "chat" && x.role === "assistant");
ok(pg && pg.lang === "ta" && pa && /Tamil/.test(pa.text) && /download/i.test(pa.text) && pa.speak, "Tamil download ka hukm -> Naina haan kehti hai + laptop ko download ka sandesh");
await sleep(300); ok(LOG.length === k7, "download ke hukm par Gemini nahi bulaya");
n7b = am.length; ws.send(JSON.stringify({ t: "piper_done", lang: "ta", have: ["hi", "en", "ta"] }));
const pd = await wait(n7b, (x) => x.t === "chat" && x.role === "assistant");
ok(pd && pd.lang === "ta" && /தமிழ்/.test(pd.text) && /हिन्दी/.test(pd.text) && /English/.test(pd.text), "download ke baad Tamil mein: ab in bhashaon mein bol sakti hoon");
n7b = am.length; ws.send(JSON.stringify({ t: "piper_done", lang: "ta", have: ["hi", "en", "ta"] })); await sleep(300);
ok(!am.slice(n7b).some((x) => x.t === "chat"), "bina hukm ka 'done' nahi maana");
n7b = am.length; ws.send(JSON.stringify({ t: "piper_offer", lang: "te" }));
const po = await wait(n7b, (x) => x.t === "chat" && x.role === "assistant");
ok(po && po.lang === "te" && /Settings/.test(po.text) && /తెలుగు/.test(po.text), "Telugu ki laptop awaaz nahi -> Telugu mein batana: settings se ya 'download karo'");
n7b = am.length; ws.send(JSON.stringify({ t: "piper_offer", lang: "te" })); await sleep(300);
ok(!am.slice(n7b).some((x) => x.t === "chat"), "wahi baat 10 min mein dobara nahi");
n7b = am.length; ws.send(JSON.stringify({ t: "piper_offer", lang: "ta" })); await sleep(300);
ok(!am.slice(n7b).some((x) => x.t === "chat"), "jo bhasha download ho chuki uska offer nahi");
n7b = am.length; ws.send(JSON.stringify({ t: "chat", text: "haan tum khud kar lo" }));
const pg2 = await wait(n7b, (x) => x.t === "piper_get");
ok(pg2 && pg2.lang === "te", "Naina ke poochhne par 'haan tum khud kar lo' -> Telugu download");
n7b = am.length; ws.send(JSON.stringify({ t: "piper_fail", lang: "te" }));
const pf = await wait(n7b, (x) => x.t === "chat" && x.role === "assistant");
ok(pf && /nahi ho paayi/.test(pf.text), "download na ho paaya -> saaf bataya");
n7b = am.length; ws.send(JSON.stringify({ t: "chat", text: "Punjabi awaaz download karo" }));
const pk = await wait(n7b, (x) => x.t === "chat" && x.role === "assistant");
ok(pk && /Gemini/.test(pk.text) && !am.slice(n7b).some((x) => x.t === "piper_get"), "Punjabi: laptop par ladki ki awaaz nahi -> online (Kore) awaaz, download nahi");
n7b = am.length; ws.send(JSON.stringify({ t: "chat", text: "aaj ki report download karo" }));
await wait(n7b, (x) => x.t === "chat" && x.role === "assistant", 8000);
ok(!am.slice(n7b).some((x) => x.t === "piper_get"), "report download -> awaaz ka hukm nahi");

ws.close(); fake.close(); console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
