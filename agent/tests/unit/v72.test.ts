// v72: Naina sahi sune — (1) laptop: browser ka bolte-bolte likha (Jarvis wala tareeqa), (2) recording: Gemini sunta hai
// (sandarbh + client ke naam ke saath), Whisper sirf peechhe. Yahan: faisle ka code (hearpick.js) aur Gemini se baat (hear.ts).
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hearGemini, hearPrompt, parseHeard } from "../../src/hear";
import { stripWake } from "../../src/lang";
const require = createRequire(import.meta.url);
const HP = require("../../public/hearpick.js");
const here = dirname(fileURLToPath(import.meta.url));
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const R = (txt: string, fin: boolean) => Object.assign([{ transcript: txt }], { isFinal: fin });

// ---- 1. hearpick: browser ke likhe ko baat (utterance) se jodna ----
HP.reset();
HP.onResult([R("नैना आज का", false)], 0, 1000);
ok(HP.pending(900) && HP.textFor(900, 0) === "नैना आज का", "kachche shabd: abhi ban rahe (pending), likha mein shaamil");
HP.onResult([R("नैना आज का मुनाफा कितना है", true)], 0, 1600);
ok(!HP.pending(900) && HP.textFor(900, 0) === "नैना आज का मुनाफा कितना है", "pakka hote hi wahi likha, pending khatam");
HP.onResult([R("नैना आज का मुनाफा कितना है", true), R("और floating", true)], 1, 4200);
ok(HP.textFor(4000, 0) === "और floating", "nayi baat ke liye sirf uske baad ke tukde (purani baat nahi)");
ok(HP.textFor(900, 0) === "नैना आज का मुनाफा कितना है और floating", "lambi baat: saare tukde jude");
ok(HP.textFor(900, 3000) === "और floating", "Naina ki apni awaaz ke waqt ke tukde (after) chhode");
ok(HP.trust("aaj ka munafa kitna hai", 2), "2 sec, 5 shabd = bharosa");
ok(!HP.trust("aaj", 3.5), "3.5 sec bole, 1 shabd likha = bharosa nahi (recording Gemini ko)");
ok(!HP.trust("", 1), "kuch nahi likha = recording Gemini ko");
ok(HP.trust("haan", 0.6), "chhota 'haan' = bharosa");
HP.onResult([R("x", true)], 0, 100000);
ok(HP.finals.length === 1, "30 sec se purane tukde yaad nahi");

// ---- 2. Gemini ki hidayat ----
const p = hearPrompt(["GBPUSD", "XAUUSD.m"], ["Gold Grid"], [{ role: "user", text: "Raju ka account" }, { role: "assistant", text: "Raju ka floating -120 hai." }]);
ok(/jawab kabhi mat do/i.test(p) && /wahi poora likho/.test(p), "hidayat: sirf likhna, jawab nahi");
ok(/GBPUSD/.test(p) && /Gold Grid/.test(p) && /Raju ka floating -120/.test(p), "client ke pair, EA aur pichhli baat sandarbh ke liye");
ok(/Roman akshar/.test(p) && /Hinglish = hi/.test(p), "Hinglish Roman mein, lang = hi");
ok(/text khaali do/.test(p), "shor/khamoshi = khaali (Whisper jaise 'thank you for watching' nahi)");

// ---- 3. Gemini ka jawab padhna ----
ok(JSON.stringify(parseHeard('{"text":"  aaj ka   munafa ","lang":"HI"}')) === '{"text":"aaj ka munafa","lang":"hi"}', "JSON padha, khaali jagah saaf, lang chhota");
ok(parseHeard('```json\n{"text":"hello","lang":"en"}\n```')?.text === "hello", "```json``` ke andar bhi");
ok(parseHeard("aaj ka munafa") === null && parseHeard('{"lang":"hi"}') === null, "bigda jawab = null (tab Whisper)");
ok(parseHeard('{"text":"","lang":"xx1"}')?.text === "" && parseHeard('{"text":"","lang":"xx1"}')?.lang === null, "khaali text chalega (koi boli nahi), galat lang = null");

// ---- 4. hearGemini: nakli fetch ----
const realFetch = globalThis.fetch;
type Call = { url: string; body: any };
const calls: Call[] = [];
let mode = "ok";
globalThis.fetch = (async (url: string, init: any) => {
  const body = JSON.parse(init.body); calls.push({ url, body });
  if (mode === "think400" && body.generationConfig.thinkingConfig) return new Response('{"error":"thinking not supported"}', { status: 400 });
  if (mode === "500") return new Response("boom", { status: 500 });
  if (mode === "slow") { await new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted")))); }
  const txt = mode === "bad" ? "sorry" : '{"text":"Raju ka floating kitna hai","lang":"hi"}';
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "soch", thought: true }, { text: txt }] } }] }), { status: 200 });
}) as typeof fetch;
const env = { GEMINI_API_KEY: "k", GEMINI_BASE: "http://nakli" };
const h = await hearGemini(env, "QUJD", "hidayat", "gemini-3.5-flash-lite");
const b = calls[0].body;
ok(h.text === "Raju ka floating kitna hai" && h.lang === "hi", "Gemini ne suna: likha + bhasha (soch wala hissa chhoda)");
ok(/gemini-3\.5-flash-lite:generateContent$/.test(calls[0].url), "tez model, ek hi call");
ok(b.contents[0].parts[0].inlineData.mimeType === "audio/wav" && b.contents[0].parts[0].inlineData.data === "QUJD", "asli awaaz (WAV) seedhe Gemini ko");
ok(b.generationConfig.responseMimeType === "application/json" && b.generationConfig.temperature === 0, "JSON jawab, temperature 0 (jo bola wahi)");
ok(b.systemInstruction.parts[0].text === "hidayat", "hidayat saath gayi");
mode = "think400"; calls.length = 0;
const h2 = await hearGemini(env, "QUJD", "x", "m-nothink");
ok(h2.text.length > 0 && calls.length === 2 && !calls[1].body.generationConfig.thinkingConfig, "model 'soch' setting na maane to bina setting dobara");
mode = "500"; let e1 = ""; try { await hearGemini(env, "QUJD", "x", "m"); } catch (e) { e1 = String(e); }
ok(/500/.test(e1), "Gemini 500 = galti (server tab Whisper ka nateeja leta hai)");
mode = "bad"; let e2 = ""; try { await hearGemini(env, "QUJD", "x", "m"); } catch (e) { e2 = String(e); }
ok(/samajh nahi/.test(e2), "bigda jawab = galti (Whisper)");
mode = "slow"; const t0 = Date.now(); let e3 = ""; try { await hearGemini(env, "QUJD", "x", "m", 600); } catch (e) { e3 = String(e); }
ok(/600 ms/.test(e3) && Date.now() - t0 < 1500, `Gemini der kare to samay par chhod do (${Date.now() - t0} ms)`);
let e4 = ""; try { await hearGemini({}, "QUJD", "x", "m"); } catch (e) { e4 = String(e); }
ok(/key nahi/.test(e4), "key na ho to seedha Whisper");
globalThis.fetch = realFetch;

// ---- 5. naam ("Naina") ke naye roop: browser ka likha "नीना" / "नैनां" bhi naam ----
for (const t of ["नीना आज का मुनाफा", "नैनां आज का मुनाफा", "Neena aaj ka munafa", "नैना आज का मुनाफा"]) {
  const r = stripWake(t); ok(r.hadName && r.rest === (/^[A-Z]/.test(t) ? "aaj ka munafa" : "आज का मुनाफा"), `naam hata: "${t}" -> "${r.rest}"`);
}

// ---- 6. app ke andar jod (source) ----
const app = readFileSync(join(here, "../../public/app.js"), "utf8");
const srv = readFileSync(join(here, "../../src/server.ts"), "utf8");
const idx = readFileSync(join(here, "../../public/index.html"), "utf8");
ok((app.match(/autoGainControl: true/g) || []).length === 2, "laptop mic phone call jaisa: goonj + shor hatao + awaaz ka level apne aap (dono jagah)");
ok(/HearPick\.onResult\(ev\.results, ev\.resultIndex/.test(app), "browser ki pehchaan ka likha jama hota hai");
ok(/t: "voice_text"/.test(app) && /case "voice_text"/.test(srv), "browser ka likha seedhe server ko (recording nahi)");
ok(/\(S\.chatLang \|\| "hi"\) === "hi"/.test(app) && /!isAndroid/.test(app.match(/function browserHearOk[^\n]*/)?.[0] || ""), "browser wala likha sirf laptop + Hindi/Hinglish par (baaki Gemini sunta hai)");
ok(/<script src="\/hearpick\.js\?v=1"><\/script>/.test(idx) && idx.indexOf("hearpick.js") < idx.indexOf("app.js?v="), "hearpick.js app.js se pehle");
ok(/\|suna:/.test(app) && /slice\(0, 40\)/.test(srv), "pehle shabd ke samay mein 'kisne suna' bhi jama");
ok(/hearGemini\(this\.aiEnv\(\)/.test(srv) && /const wP = this\.env\.AI \? whisper\(\) : null/.test(srv), "server: Gemini sunta hai, Whisper saath-saath (fail par intezaar nahi)");
console.log(fails ? `${fails} FAIL` : "SAB PASS");
process.exit(fails ? 1 : 0);
