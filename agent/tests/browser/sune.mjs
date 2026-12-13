// v73: Playwright — asli Chromium mein Naina ka asli page, nakli mic (bolne jaisi WAV) ke saath.
// Har build par: kya laptop ka sunna (mic -> chuppi pakadna -> recording -> server -> Gemini) poora chalta hai?
// Jaanch:
//  A. recording ka raasta: browser ka likha nahi -> 🎤 -> poori awaaz (pehla/aakhri shabd kata nahi) Gemini tak -> sawal -> jawab
//  B. Jarvis wala raasta: browser ka likha (nakli pehchaan) + "Naina" naam -> seedha likha jaata hai, recording Gemini ko NAHI
// Asli shabdon ki sahi pehchaan yahan nahi naapi jaati (asli Gemini key chahiye) — ye jaanch raasta aur poori awaaz pakki karti hai.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { bolneJaisi, wav16, jhonkeGino, pehchano, SAWAL } from "./awaaz.mjs";

const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT, HUB = "TESTHUB_BROWSER73";
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };

// ---- nakli Gemini (8797): suni hui WAV ke jhonke gin kar pehchaanta hai kaunsa sawal tha ----
const HEAR = []; const LOG = [];
const fake = http.createServer((req, res) => {
  let body = ""; req.on("data", (d) => (body += d)); req.on("end", async () => {
    let j = {}; try { j = JSON.parse(body); } catch { /* */ }
    const audio = (j.contents || []).flatMap((c) => c.parts || []).find((p) => p.inlineData);
    if (audio) {
      const g = jhonkeGino(Buffer.from(audio.inlineData.data, "base64"));
      HEAR.push(g);
      const s = pehchano(g); g.pehchan = s ? s.k : 0;
      console.log("JHONKE:", g.count, "lambai", g.lambai, JSON.stringify(g.seg));
      const out = s ? { text: s.text, lang: "hi" } : { text: `galat suna ${g.lambai} sec`, lang: "hi" };
      res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] })); return;
    }
    const stream = /streamGenerateContent/.test(req.url || "");
    LOG.push({ stream });
    const parts = [{ text: "Gold wala EA aaj theek chala." }];
    if (!stream) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ candidates: [{ content: { role: "model", parts } }] })); return; }
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write("data: " + JSON.stringify({ candidates: [{ content: { role: "model", parts } }] }) + "\r\n\r\n"); res.end();
  });
});
await new Promise((r) => fake.listen(8797, "127.0.0.1", r));

// ---- nakli client (wahi jaisa e2e mein) ----
const term = { account: { login: 1065, server: "S" }, terminal: { id: "t1", path: "p", running: true, connected: true, trade_allowed: true }, live: { balance: 10000, equity: 10100, profit: 100, margin: 100, margin_level: 9000, orders_count: 0, positions: [{ ticket: 1, symbol: "GBPUSD", type: 0, volume: 0.1, price_open: 1.25, price_current: 1.26, profit: 100, swap: 0, magic: 7, comment: "" }] }, deals: [] };
await post("/api/ingest/" + HUB, { v: 1, batch: "b1", reporter: { id: "v1", host: "V", version: 32 }, terminals: [term] });
const a = await post("/api/admin", { op: "setup", hub: HUB, email: "b73@test.com", password: "password123" });
const c = await post("/api/admin", { op: "create", name: "B", email: "bb73@test.com", hub: HUB }, a.token);
const rl = await post("/api/login", { email: "bb73@test.com", password: c.password, kind: "reporter" });
await post("/api/ingest", { v: 1, batch: "b2", reporter: { id: "v1", host: "V", version: 32 }, bound: [1065], terminals: [term] }, rl.token);

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "naina-awaaz-"));
const files = {};
for (const k of Object.keys(SAWAL)) { const w = bolneJaisi(SAWAL[k].jhonke); files[k] = { file: path.join(DIR, `sawal${k}.wav`), speech: w.speech, aage: w.aage }; fs.writeFileSync(files[k].file, wav16(w.samples)); }

/** Ek nayi browser, nakli mic par ek sawal. jarvis = nakli browser-pehchaan (Chrome jaisa bolte-bolte likha) */
async function chalao(k, { jarvis }) {
  const f = files[k];
  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${f.file}%noloop`, "--autoplay-policy=no-user-gesture-required"] });
  const ctx = await browser.newContext({ permissions: ["microphone"], viewport: { width: 1280, height: 860 }, serviceWorkers: "block" });
  const l = await post("/api/login", { email: "bb73@test.com", password: c.password, kind: "app" });
  await post("/api/terms", { v: 1, at: Date.now(), device: "windows" }, l.token);
  await ctx.addInitScript(({ tok, who, jarvis, text, aage, speech }) => {
    localStorage.setItem("tok", tok); localStorage.setItem("who", who); localStorage.setItem("termsOk:" + who, String(Date.now()));
    localStorage.setItem("mode", "voice"); localStorage.setItem("listen", "1");
    window.__out = []; window.__in = []; window.__mic = { calls: 0, live: 0, maxLive: 0 };
    // Kitni baar mic khula, aur ek saath kitne chalu (do mic wali galti seedhe pakadne ke liye)
    const md = navigator.mediaDevices, gum = md.getUserMedia.bind(md);
    md.getUserMedia = async (c) => {
      // Sirf jaanch mein: Chrome ka shor-hatana/awaaz-level nakli (ek jaisi pitch wali) awaaz ko shor samajh kar dabata hai
      // (CI mein beech ke shabd gayab, kabhi baat 2 shabd par hi khatam) — asli boli par aisa nahi hota. App ki apni settings nahi badli.
      if (c && c.audio && typeof c.audio === "object") c = { ...c, audio: { ...c.audio, noiseSuppression: false, autoGainControl: false, echoCancellation: false } };
      const st = await gum(c);
      if (c && c.audio) {
        window.__mic.calls++;
        st.getAudioTracks().forEach((t) => {
          window.__mic.live++; window.__mic.maxLive = Math.max(window.__mic.maxLive, window.__mic.live);
          const stop = t.stop.bind(t); let done = false; const off = () => { if (!done) { done = true; window.__mic.live--; } };
          t.stop = () => { off(); stop(); }; t.addEventListener("ended", off);
        });
      }
      return st;
    };
    const WS = window.WebSocket;
    window.WebSocket = class extends WS {
      constructor(...x) {
        super(...x); this.addEventListener("open", () => { window.__wsOpen = true; });
        this.addEventListener("message", (e) => { try { window.__in.push({ ...JSON.parse(e.data), at: performance.now() }); } catch { /* */ } });
      }
      send(d) {
        let m = null; try { m = JSON.parse(d); window.__out.push({ ...m, at: performance.now() }); } catch { /* */ }
        // Gemini Live (seedhi baat) ki had khatam jaisa: saadha raasta chalega — wahi raasta jahan sunne ki galti thi
        if (m && m.t === "live_token") { setTimeout(() => this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ t: "live_token", id: m.id, error: "quota" }) })), 20); return; }
        return super.send(d);
      }
    };
    if (!jarvis) { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined; return; }
    // Chrome ki apni pehchaan jaisi: mic khulne ke saath shuru, bolte waqt adhoora likha, chup hote hi pakka likha
    class FakeRec {
      start() {
        if (this._on) return; this._on = true; const t0 = performance.now();
        const fire = (txt, final, at) => setTimeout(() => {
          if (!this._on || !this.onresult) return;
          const alt = { transcript: txt, confidence: 0.9 }; const r = [alt]; r.isFinal = final; r.length = 1;
          const results = [r]; results.length = 1;
          this.onresult({ resultIndex: 0, results });
        }, Math.max(0, at - (performance.now() - t0)));
        const words = text.split(" ");
        fire(words.slice(0, 2).join(" "), false, (aage + 0.7) * 1000);
        fire(text, true, (aage + speech + 0.15) * 1000);
      }
      stop() { this._on = false; if (this.onend) setTimeout(() => this.onend(), 10); }
      abort() { this.stop(); }
    }
    window.SpeechRecognition = FakeRec; window.webkitSpeechRecognition = FakeRec;
  }, { tok: l.token, who: "bb73@test.com", jarvis, text: SAWAL[k].text, aage: f.aage, speech: f.speech });
  const page = await ctx.newPage();
  const errs = [], logs = []; page.on("pageerror", (e) => errs.push(String(e))); page.on("console", (m) => logs.push(m.type() + ": " + m.text()));
  await page.goto(B + "/", { waitUntil: "domcontentloaded" });
  try { await page.waitForFunction(() => window.__wsOpen && window.__in.length > 0, null, { timeout: 20000 }); }
  catch (e) {
    const st = await page.evaluate(() => ({ url: location.href, open: !!window.__wsOpen, app: !document.getElementById("app")?.hidden, terms: !document.getElementById("terms")?.hidden, inn: window.__in && window.__in.length, out: window.__out && window.__out.length })).catch((x) => String(x));
    console.log("FAIL page taiyaar nahi hua: " + JSON.stringify(st) + " | " + errs.concat(logs).slice(0, 8).join(" | "));
    await browser.close(); throw e;
  }
  await sleep(800);
  const k0 = HEAR.length;
  // Jarvis: page par pehla click hi awaaz chalu karta hai (mic + pehchaan shuru), phir "Naina" bolne par baat.
  // ("Awaaz chalu karo" button nahi — woh khud ek line bolta hai aur us waqt Naina sunti nahi.)
  // (page ke button jaise "Naina se baat karo" bhi andar se 🎤 hi dabate hain — isliye seedha 🎤, chahe kisi tab mein ho)
  if (jarvis) await page.evaluate(() => document.body.click());
  else await page.evaluate(() => document.getElementById("micBtn").click()); // 🎤 -> mic khula, bina naam baat
  const end = (f.aage + f.speech + 6) * 1000;
  await page.waitForFunction(() => window.__in.some((m) => m.t === "chat" && m.role === "assistant"), null, { timeout: end + 8000 }).catch(() => {});
  await sleep(1500);
  const out = await page.evaluate(() => window.__out), inn = await page.evaluate(() => window.__in), mic = await page.evaluate(() => window.__mic);
  if (!inn.some((m) => m.t === "chat" && m.role === "assistant")) console.log("  (jaankari) bheja: " + out.map((m) => m.t).join(",") + " | aaya: " + inn.map((m) => m.t).slice(-15).join(",") + " | " + logs.slice(-6).join(" | "));
  await browser.close();
  return { out, inn, mic, hear: HEAR.slice(k0), errs };
}

// A. recording ka raasta (browser ka likha nahi)
{
  const r = await chalao(9, { jarvis: false });
  const v = r.out.find((m) => m.t === "voice"), h = r.inn.find((m) => m.t === "heard"), u = r.inn.find((m) => m.t === "chat" && m.role === "user"), ans = r.inn.find((m) => m.t === "chat" && m.role === "assistant");
  ok(!!v && !r.out.some((m) => m.t === "voice_text"), "A: 🎤 ke baad awaaz recording ban kar server ko gayi");
  ok(r.hear.length === 1 && r.hear[0].rate === 16000 && r.hear[0].ch === 1 && r.hear[0].bits === 16, `A: Gemini ko 16 kHz mono WAV (${JSON.stringify(r.hear[0] && { rate: r.hear[0].rate, ch: r.hear[0].ch })})`);
  ok(r.mic && r.mic.maxLive === 1, `A: ek hi mic khula, do nahi (ek saath chalu: ${r.mic && r.mic.maxLive}, kul baar: ${r.mic && r.mic.calls})`);
  ok(r.hear[0] && r.hear[0].pehchan === 9, `A: poori awaaz pahunchi — ${r.hear[0] && r.hear[0].count} mein se 9 shabd, ${r.hear[0] && r.hear[0].lambai} s (pehla/aakhri kata nahi)`);
  ok(r.hear[0] && r.hear[0].aage >= 0.05 && r.hear[0].aage <= 0.9 && r.hear[0].peeche <= 1.3, `A: shuru se pehle ${r.hear[0] && r.hear[0].aage.toFixed(2)} s, baad mein ${r.hear[0] && r.hear[0].peeche.toFixed(2)} s chuppi (pehla shabd bacha, jaldi bheja)`);
  ok(h && h.via === "gemini", `A: server: Gemini ne suna (${h && h.via})`);
  ok(u && u.text === "abhi kitni trade khuli hain", `A: suna hua sawal chat mein: "${u && u.text}"`);
  ok(ans && /1 trade khuli/.test(ans.text), `A: data se jawab: "${ans && ans.text}"`);
  const tt = r.out.find((m) => m.t === "ttfw");
  ok(!tt || /\|suna:gemini/.test(tt.path), `A: samay ke log mein "suna:gemini" (${tt ? tt.path + " " + tt.ms + " ms" : "log nahi"})`);
  ok(r.errs.length === 0, "A: page par koi JS galti nahi " + r.errs.slice(0, 2).join(" | "));
}

// B. Jarvis wala raasta: browser ka likha + "Naina" naam
{
  const r = await chalao(6, { jarvis: true });
  const vt = r.out.find((m) => m.t === "voice_text"), h = r.inn.find((m) => m.t === "heard"), u = r.inn.find((m) => m.t === "chat" && m.role === "user"), ans = r.inn.find((m) => m.t === "chat" && m.role === "assistant");
  ok(vt && /naina/i.test(vt.text), `B: "Naina" wali baat browser ke likhe se gayi: "${vt && vt.text}" (naam se shuru: ${vt && vt.wake})`);
  ok(vt && vt.ms >= 0 && vt.ms < 1200, `B: chup hone ke ${vt && vt.ms} ms baad bheja (Jarvis jaisa turant)`);
  ok(r.hear.length === 0 && !r.out.some((m) => m.t === "voice"), "B: recording Gemini/Whisper ko nahi gayi (zaroorat nahi)");
  ok(h && h.via === "browser", `B: server: browser ka likha (${h && h.via})`);
  ok(u && u.text === "abhi kitni trade khuli hain", `B: naam hata kar sawal: "${u && u.text}"`);
  ok(ans && /1 trade khuli/.test(ans.text), `B: data se jawab: "${ans && ans.text}"`);
  ok(r.errs.length === 0, "B: page par koi JS galti nahi " + r.errs.slice(0, 2).join(" | "));
}

fs.rmSync(DIR, { recursive: true, force: true });
fake.close();
process.exit(process.exitCode || 0);
