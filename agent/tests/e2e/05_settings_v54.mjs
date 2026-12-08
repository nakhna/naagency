const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_SET54R2";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const term = (login) => ({ account: { login, server: "S" }, terminal: { id: "t" + login, path: "p", running: true, connected: true, trade_allowed: true }, live: { balance: 100, equity: 100, profit: 0, margin: 0, margin_level: 0, positions: [], orders_count: 0 }, deals: [] });
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 30 }, terminals: [term(1004)] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "s2@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "S", email: "ss2@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "ss2@test.com", password: c.password, kind: "app" });
const am = []; const ws = new WebSocket(`${W}/ws?token=${l.token}`); ws.onmessage = (e) => am.push(JSON.parse(e.data)); await new Promise((r) => (ws.onopen = r)); await sleep(400);
let id = 0;
const cmd = async (key, value, account, who) => { const n = am.length; ws.send(JSON.stringify({ t: "setting_cmd", id: ++id, key, value, account, who })); await sleep(350); return am.slice(n); };
const say = async (text) => { const n = am.length; ws.send(JSON.stringify({ t: "chat", text })); await sleep(900); return am.slice(n); };
const txt = (ms) => { const d = ms.find((m) => m.t === "setting_done"); return d ? d.text : JSON.stringify(ms.filter((m) => /chat|answer|reply|msg/.test(m.t)).map((m) => m.text || (m.msg && m.msg.text) || m)).slice(0, 300); };
// show
let r = await cmd("show", "all"); console.log("   " + txt(r)); ok(/Saare \d+ alert chalu/.test(txt(r)) && /Floating ki had/.test(txt(r)), "settings batana");
// float limit + reset
await cmd("floatLimit", "500", "1004");
r = await cmd("floatLimitReset", "", "1004"); console.log("   " + txt(r)); ok(/alag had.*hata di/.test(txt(r)), "account ki alag had hatana");
// names
await cmd("accountName", "Raju", "1004"); r = await cmd("accountNameRemove", "", "1004"); ok(/naam "Raju" hata diya/.test(txt(r)), "account naam hatana");
r = await cmd("magicNameRemove", "", "778101"); ok(/"PPLE" hata diya/.test(txt(r)), "magic naam hatana");
// alert voice: device bataya av=0 (Android)
ws.send(JSON.stringify({ t: "dev", av: 0 })); await sleep(200);
r = await cmd("alertVoice", "next"); console.log("   " + txt(r)); ok(/doosri awaaz nahi/.test(txt(r)) && !r.some((m) => m.t === "client_setting"), "Android: doosri awaaz nahi — galat 'ho gaya' nahi");
ws.send(JSON.stringify({ t: "dev", av: 4 })); await sleep(200);
r = await cmd("alertVoice", "next"); ok(r.find((m) => m.t === "setting_done")?.client?.alertVoice === "next", "Windows: agli awaaz device ko gayi");
// listen
r = await cmd("listen", "off"); ok(r.find((m) => m.t === "setting_done")?.client?.listen === false, "mic band device ko gaya");
// speakers
const emb = "A".repeat(1200);
ws.send(JSON.stringify({ t: "voices_save", voices: [{ id: "m1", name: "Noor", role: "malik", emb }, { id: "g1", name: "Rahul", role: "mehmaan", emb }] })); await sleep(300);
r = await cmd("speakerRemove", "Rahul", undefined, { name: "Rahul", role: "mehmaan" }); ok(/sirf malik/.test(txt(r)), "mehmaan kisi ko nahi hata sakta");
r = await cmd("speakerRemove", "Noor", undefined, { name: "Noor", role: "malik" }); ok(/akele malik/.test(txt(r)), "akela malik bolkar nahi hatta");
r = await cmd("speakerRemove", "Rahul", undefined, { name: "Noor", role: "malik" }); console.log("   " + txt(r));
const vm = r.find((m) => m.t === "voices");
ok(/Rahul.*hata di/.test(txt(r)) && vm && vm.removed[0] === "g1" && vm.voices.length === 1, "malik ne Rahul hataya -> sab devices ko 'removed'");
// local (bina Gemini) chat path
r = await say("ek saath 5 trade par ek alert do"); console.log("   chat:", txt(r));
const st = r.find((m) => m.t === "settings"); ok(st && st.settings.burstGroup === 5, "chat se burstGroup 5");
r = await say("meri settings kya hain"); ok(!r.some((m) => m.t === "settings"), "sawal par setting nahi badli");
r = await say("NEW CYCLE shabd hatao"); const s2 = r.find((m) => m.t === "settings"); ok(s2 && !s2.settings.logKeywords.includes("NEW CYCLE"), "chat se khaas shabd hataya");
ws.close(); console.log(process.exitCode ? "\nKUCH FAIL" : "\nSAB PASS"); process.exit();
