// v72: Naina sahi sune — nakli Gemini (8797) ke saath jaanch:
//  1. recording (phone / laptop jab browser ka likha na ho) = Gemini sunta hai: asli awaaz + client ke pair + pichhli baat jaati hai,
//     jo suna wahi sawal banta hai aur jawab ka raasta pehle jaisa (taiyar jawab / Gemini likha)
//  2. laptop ka browser ka likha (voice_text) = seedhe, bina recording / Whisper
//  3. naam ("Naina"), shor (khaali) aur Gemini fail (Whisper ke peechhe) — sab pehle jaise surakshit
//  4. Naap: sawal bhejne se "suna" aur pehle jawab tak server ka samay (nakli Gemini bina deri)
import http from "node:http";
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, W = "ws://127.0.0.1:" + PORT, HUB = "TESTHUB_SUNE72";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };

// nakli "recording": WAV header + "SAY:<jo bola>" (nakli Gemini isi se 'sunta' hai)
const wav = (say) => { const h = Buffer.alloc(44); h.write("RIFF", 0); h.write("WAVE", 8); return Buffer.concat([h, Buffer.from("SAY:" + say)]).toString("base64"); };
const HEAR = []; const LOG = []; let hearDelay = 0;
const fake = http.createServer((req, res) => {
  let body = ""; req.on("data", (d) => (body += d)); req.on("end", async () => {
    const m = /\/models\/([^:]+):(\w+)/.exec(req.url || "") || [];
    const model = decodeURIComponent(m[1] || ""), stream = m[2] === "streamGenerateContent";
    let j = {}; try { j = JSON.parse(body); } catch { /* */ }
    const audio = (j.contents || []).flatMap((c) => c.parts || []).find((p) => p.inlineData);
    if (audio) { // sunne wali call
      const said = Buffer.from(audio.inlineData.data, "base64").subarray(44).toString().replace(/^SAY:/, "");
      HEAR.push({ model, mime: audio.inlineData.mimeType, sys: String(j.systemInstruction?.parts?.[0]?.text || ""), json: j.generationConfig?.responseMimeType, said });
      if (hearDelay) await sleep(hearDelay);
      if (said === "FAIL") { res.writeHead(500); res.end("boom"); return; }
      const out = said === "SHOR" ? { text: "", lang: "" } : { text: said, lang: /[a-z]/i.test(said) && !/[ऀ-ॿ]/.test(said) && /^(what|how|is)\b/i.test(said) ? "en" : "hi" };
      res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] })); return;
    }
    const contents = j.contents || [];
    const lastUser = [...contents].reverse().find((c) => c.role === "user")?.parts?.map((p) => p.text || "").join("") || "";
    LOG.push({ model, stream, lastUser });
    const parts = [[{ text: "Gold wala EA aaj theek chala. " }], [{ text: "Koi bada nuksan nahi." }]];
    if (!stream) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ candidates: [{ content: { role: "model", parts: parts.flat() } }] })); return; }
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const p of parts) { res.write("data: " + JSON.stringify({ candidates: [{ content: { role: "model", parts: p } }] }) + "\r\n\r\n"); await sleep(50); }
    res.end();
  });
});
await new Promise((r) => fake.listen(8797, "127.0.0.1", r));

const term = { account: { login: 1065, server: "S" }, terminal: { id: "t1", path: "p", running: true, connected: true, trade_allowed: true }, live: { balance: 10000, equity: 10100, profit: 100, margin: 100, margin_level: 9000, orders_count: 0, positions: [{ ticket: 1, symbol: "GBPUSD", type: 0, volume: 0.1, price_open: 1.25, price_current: 1.26, profit: 100, swap: 0, magic: 7, comment: "" }] }, deals: [] };
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 32 }, terminals: [term] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "t72@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "T", email: "tt72@test.com", hub: HUB }, a.token);
const l = await post("/api/login", { email: "tt72@test.com", password: c.password, kind: "app" });
const rl = await post("/api/login", { email: "tt72@test.com", password: c.password, kind: "reporter" });
await post("/api/ingest", { v: 1, batch: "b2", reporter: { id: "v1", host: "V", version: 32 }, bound: [1065], terminals: [term] }, rl.token);
const ws = new WebSocket(`${W}/ws?token=${l.token}`); const am = []; ws.onmessage = (e) => am.push({ ...JSON.parse(e.data), at: Date.now() }); await new Promise((r) => (ws.onopen = r)); await sleep(800);
const wait = async (n, f, ms = 4000) => { let x; for (let i = 0; i < ms / 25 && !x; i++) { await sleep(25); x = am.slice(n).find(f); } return x; };
async function say(msg) {
  const n = am.length, k = HEAR.length, g = LOG.length, t0 = Date.now(); ws.send(JSON.stringify(msg));
  const heard = await wait(n, (x) => x.t === "heard");
  const end = await wait(n, (x) => (x.t === "chat" && x.role === "assistant") || x.t === "voice_ignored" || x.t === "voice_error" || x.t === "listen_prompt", 8000);
  const user = am.slice(n).find((x) => x.t === "chat" && x.role === "user");
  const first = am.slice(n).find((x) => x.t === "chat_part" || (x.t === "chat" && x.role === "assistant"));
  return { heard, end, user, hear: HEAR.slice(k), gem: LOG.slice(g), tHeard: heard ? heard.at - t0 : -1, tFirst: first ? first.at - t0 : -1 };
}

// 1. recording -> Gemini sunta hai; taiyar jawab wala sawal (code) — Gemini likha nahi bulaya
const r1 = await say({ t: "voice", audio: wav("Naina abhi kitni trade khuli hain"), wake: true });
ok(r1.heard && r1.heard.via === "gemini", "recording: Gemini ne suna (Whisper nahi)");
ok(r1.hear[0] && r1.hear[0].mime === "audio/wav" && r1.hear[0].json === "application/json" && r1.hear[0].model === "gemini-3.5-flash-lite", "asli awaaz WAV mein, tez model, JSON jawab");
ok(r1.hear[0] && /GBPUSD/.test(r1.hear[0].sys) && /jawab kabhi mat do/.test(r1.hear[0].sys), "Gemini ko client ka pair (GBPUSD) aur 'sirf likho' ki hidayat");
ok(r1.user && r1.user.text === "abhi kitni trade khuli hain" && r1.user.model === "voice", `naam hata kar sawal: "${r1.user && r1.user.text}"`);
ok(r1.end && r1.end.t === "chat" && /1 trade khuli/.test(r1.end.text) && r1.gem.length === 0, `data ka taiyar jawab (code, Gemini likha nahi): "${r1.end && r1.end.text}"`);

// 2. agli baat (bina naam): pichhli baat Gemini ki hidayat mein (sandarbh se sahi shabd)
const r2 = await say({ t: "voice", audio: wav("aaj market itna kyun gira samjhao"), wake: false });
ok(r2.hear[0] && /Pichhli baat/.test(r2.hear[0].sys) && /abhi kitni trade khuli hain/.test(r2.hear[0].sys) && /1 trade khuli/.test(r2.hear[0].sys), "pichhli baat (client + Naina) sandarbh ke liye gayi");
ok(r2.end && r2.end.t === "chat" && /Gold wala EA/.test(r2.end.text) && r2.gem.length >= 1 && /aaj market itna kyun gira samjhao/.test(r2.gem[0].lastUser), "gehra sawal: suna hua text Gemini (likha) ko, jawab aaya");

// 3. laptop browser ka likha (Jarvis wala tareeqa): recording nahi, Gemini sunne wali call nahi
const r3 = await say({ t: "voice_text", text: "नीना अभी कितनी trade खुली हैं", wake: true, ms: 120 });
ok(r3.heard && r3.heard.via === "browser" && r3.heard.ms === 120 && r3.hear.length === 0, "browser ka likha: seedhe, Gemini/Whisper ko recording nahi");
ok(r3.user && r3.user.text === "अभी कितनी trade खुली हैं" && r3.end && r3.end.t === "chat", `browser ke "नीना" ko naam samjha: "${r3.user && r3.user.text}" -> "${r3.end && r3.end.text}"`);

// 4. surakshit: shor / sirf naam / naam nahi / Gemini fail
const r4 = await say({ t: "voice", audio: wav("SHOR"), wake: true });
ok(r4.end && r4.end.t === "voice_ignored" && !r4.user, "shor (Gemini: koi boli nahi) = chup, kuch nahi likha");
const r5 = await say({ t: "voice", audio: wav("Naina"), wake: true });
ok(r5.end && r5.end.t === "listen_prompt", "sirf 'Naina' = 'Ji, boliye'");
const r6 = await say({ t: "voice", audio: wav("chai bana do zara"), wake: true });
ok(r6.end && r6.end.t === "voice_ignored" && !r6.user, "naam wali baat mein naam nahi mila (kisi aur se baat) = chup");
const r7 = await say({ t: "voice", audio: wav("FAIL"), wake: false });
ok(!!r7.end && (r7.end.t === "voice_error" || (!!r7.heard && r7.heard.via === "whisper")), `Gemini 500 -> Whisper ke peechhe (yahan Workers AI nahi: ${r7.end && r7.end.t}${r7.end && r7.end.text ? " — " + r7.end.text.slice(0, 60) : ""})`);
const r8 = await say({ t: "voice_text", text: "", wake: false, ms: 0 });
ok(r8.end && r8.end.t === "voice_error" && r8.end.quiet, "khaali likha = 'kuch sunai nahi diya' (chupke se)");

// 5. Naap (nakli Gemini: sunne mein 0 / 700 ms deri) — server ka apna samay
const T = [];
for (const d of [0, 700]) {
  hearDelay = d;
  const r = await say({ t: "voice", audio: wav("abhi kitni trade khuli hain"), wake: false });
  T.push(`Gemini sunne mein ${d} ms deri: suna ${r.tHeard} ms, jawab ${r.tFirst} ms`);
  ok(r.tHeard >= d && r.tHeard < d + 400 && r.tFirst - r.tHeard < 300, `server ka apna samay kam (deri ${d}: suna ${r.tHeard} ms, jawab ${r.tFirst} ms)`);
}
hearDelay = 0;
const rb = await say({ t: "voice_text", text: "abhi kitni trade khuli hain", wake: false, ms: 0 });
T.push(`browser ka likha: suna ${rb.tHeard} ms, jawab ${rb.tFirst} ms`);
console.log("   NAAP " + T.join(" | "));
ok(rb.tFirst >= 0 && rb.tFirst < 300, `browser ke likhe par taiyar jawab ${rb.tFirst} ms mein (server)`);
hearDelay = 6000;
const ts0 = Date.now(); const rs = await say({ t: "voice", audio: wav("abhi kitni trade khuli hain"), wake: false });
const tsEnd = rs.end ? rs.end.at - ts0 : -1;
ok(rs.end && tsEnd >= 4900 && tsEnd < 5800, `Gemini 5 sec mein na sune to chhod kar Whisper (${tsEnd} ms, ${rs.end && rs.end.t}; yahan Workers AI nahi isliye galti)`);
hearDelay = 0;
ws.close(); fake.close();
process.exit();
