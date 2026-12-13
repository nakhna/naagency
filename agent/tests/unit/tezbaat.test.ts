// v65: Tez baat-cheet — sawal ka raasta, jawab bante bante (stream), tez model na mile to aam model, pehla bolne layak tukda
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { askAi, partsOfEvents } from "../../src/ai";
import { isDataQuestion, wantsEaFiles } from "../../src/route";
const require = createRequire(import.meta.url);
const VP = require("../../public/voicepath.js");
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const keep = setInterval(() => {}, 1000);

// ---- 1. Sawal ka raasta ----
for (const q of ["namaste", "kaisi ho", "thank you Naina", "tum kaun ho", "ek sher sunao", "good night", "acha theek hai"]) ok(!isDataQuestion(q), `halki baat: "${q}"`);
for (const q of ["aaj kitna munafa hua", "floating kitni hai", "PPLE ki cycle", "gold ka bhav", "5 December ka hisaab", "account 1234", "set file bana do", "awaaz dheere karo", "kal ki trades", "मुनाफा कितना हुआ", "Raju ka haal"]) {
  ok(isDataQuestion(q, ["raju", "ppl"]), `data wala: "${q}"`);
}
ok(isDataQuestion("mera grider kaisa hai", ["grider"]), "client ka apna EA naam (vocab) = data wala");
ok(!isDataQuestion("  "), "khaali sawal = halka");
ok(wantsEaFiles("set file bana do") && wantsEaFiles("preset dikhao") && wantsEaFiles("EA ke qaide kya hain") && wantsEaFiles("lot ka input kaunsa hai"), "EA files wale sawal pehchane");
ok(!wantsEaFiles("aaj kitna munafa") && !wantsEaFiles("gold wale EA ke drawdown par raay") && !wantsEaFiles("namaste"), "aam sawal par EA files nahi");

// ---- 2. Stream ke hisse padhna ----
const ev = (parts: unknown[]) => "data: " + JSON.stringify({ candidates: [{ content: { role: "model", parts } }] });
ok(partsOfEvents(ev([{ text: "Na" }]) + "\r\n\r\n" + ev([{ text: "ina" }])).map((p) => p.text).join("") === "Naina", "SSE ki do lines se text joda");
ok(partsOfEvents("data: {adhoori").length === 0, "adhoori line chhodi (toota nahi)");
let threw = false; try { partsOfEvents('data: {"error":{"message":"quota"}}'); } catch { threw = true; }
ok(threw, "stream mein Gemini ki galti pakdi");

// ---- 3. askAi stream ----
const realFetch = globalThis.fetch;
const env = { GEMINI_API_KEY: "x", GEMINI_MODEL: "main-model", AI: { run: async () => ({ response: "Workers AI ka jawab" }) } };
const sse = (chunks: unknown[][], gap = 50) => new Response(new ReadableStream({
  async start(c) { const enc = new TextEncoder(); for (const p of chunks) { c.enqueue(enc.encode(ev(p) + "\r\n\r\n")); await new Promise((r) => setTimeout(r, gap)); } c.close(); },
}), { status: 200, headers: { "content-type": "text/event-stream" } });
let urls: string[] = [], bodies: Record<string, unknown>[] = [];
globalThis.fetch = (async (u: unknown, init?: RequestInit) => { urls.push(String(u)); bodies.push(JSON.parse(String(init?.body || "{}")));
  return sse([[{ text: "Main theek hoon. " }], [{ text: "Aap batayein?" }]]); }) as typeof fetch;
const seen: string[] = [];
const a = await askAi(env, "sys", [{ role: "user", text: "hi" }], [], "low", { onText: (t) => seen.push(t) });
ok(a.text === "Main theek hoon. Aap batayein?", "stream ka poora jawab joda");
ok(seen.length === 2 && seen[0] === "Main theek hoon. " && seen[1] === a.text, "onText ko bante bante mila (pehle aadha, phir poora)");
ok(/streamGenerateContent\?alt=sse/.test(urls[0]) && /main-model/.test(urls[0]), "stream wala raasta, aam model");

// tool: pehle functionCall (signature ke saath), phir text — signature wapas jaaye, tool se pehle ka text mita do
urls = []; bodies = []; let round = 0; const resets: number[] = [];
globalThis.fetch = (async (u: unknown, init?: RequestInit) => { urls.push(String(u)); bodies.push(JSON.parse(String(init?.body || "{}"))); round++;
  return round === 1 ? sse([[{ text: "Dekhti hoon… " }], [{ functionCall: { name: "cycle_data", args: { account: "Raju" } }, thoughtSignature: "SIG" }]])
    : sse([[{ text: "Raju ki 3 cycle." }]]); }) as typeof fetch;
let toolArgs: unknown = null; const seen2: string[] = [];
const b = await askAi(env, "sys", [{ role: "user", text: "Raju ki cycles" }], [{ decl: { name: "cycle_data", description: "", parameters: {} }, run: async (x) => { toolArgs = x; return { n: 3 }; } }], "low",
  { onText: (t) => seen2.push(t), onReset: () => resets.push(1) });
ok(b.text === "Raju ki 3 cycle." && b.rounds === 2 && JSON.stringify(toolArgs) === '{"account":"Raju"}', "stream mein tool chala, phir jawab");
const back = JSON.stringify(bodies[1] && bodies[1].contents);
ok(back.includes('"thoughtSignature":"SIG"') && back.includes("functionResponse"), "Gemini ki signature aur tool ka jawab wapas gaye");
ok(resets.length >= 1 && seen2[seen2.length - 1] === "Raju ki 3 cycle.", "tool se pehle wala text mitaya (reset), aakhir mein asli jawab");

// tez model 404 -> aam model (Workers AI nahi)
urls = [];
globalThis.fetch = (async (u: unknown) => { urls.push(String(u));
  return /fast-model/.test(String(u)) ? new Response('{"error":{"code":404,"message":"not found"}}', { status: 404 }) : sse([[{ text: "aam model ka jawab" }]]); }) as typeof fetch;
const c = await askAi(env, "sys", [{ role: "user", text: "hi" }], [], "low", { model: "fast-model", onText: () => {} });
ok(c.text === "aam model ka jawab" && urls.length === 2 && /fast-model/.test(urls[0]) && /main-model/.test(urls[1]), "tez model na mila -> turant aam model");

// tez model par "thinking" mana -> sirf us model par band, aam model par chalu rahe
urls = []; bodies = [];
globalThis.fetch = (async (u: unknown, init?: RequestInit) => { urls.push(String(u)); const body = String(init?.body || ""); bodies.push(JSON.parse(body));
  return /lite-x/.test(String(u)) && body.includes("thinkingLevel") ? new Response('{"error":{"message":"thinking_level not supported"}}', { status: 400 }) : sse([[{ text: "ok" }]]); }) as typeof fetch;
await askAi(env, "sys", [{ role: "user", text: "hi" }], [], "low", { model: "lite-x", onText: () => {} });
await askAi(env, "sys", [{ role: "user", text: "hi" }], [], "low", { onText: () => {} });
ok(!JSON.stringify(bodies[1]).includes("thinkingLevel") && JSON.stringify(bodies[2]).includes("thinkingLevel"), "sochne ki setting sirf mana karne wale model par band");

// stream beech mein toote -> Workers AI, aur jo aadha dikha tha woh mita do
globalThis.fetch = (async () => new Response(new ReadableStream({ start(cc) { cc.enqueue(new TextEncoder().encode(ev([{ text: "Aadha " }]) + "\n")); cc.error(new Error("judaav toota")); } }), { status: 200 })) as typeof fetch;
const resets2: number[] = [];
const d = await askAi(env, "sys", [{ role: "user", text: "hi" }], [], "low", { onText: () => {}, onReset: () => resets2.push(1) });
ok(d.text === "Workers AI ka jawab" && resets2.length >= 1, "stream toota -> Workers AI ka jawab, aadha text mitaya");
globalThis.fetch = realFetch;

// ---- 4. Pehla bolne layak tukda ----
ok(VP.firstChunk("Haan") === -1, "chhota text — abhi nahi bolna");
ok(VP.firstChunk("Aaj aapka munafa 1.5 lot par 200 dollar raha. Baaki") === "Aaj aapka munafa 1.5 lot par 200 dollar raha.".length, "pehla poora vakya (1.5 ka bindu vakya ka ant nahi)");
ok(VP.firstChunk("Ji. Aaj aapka munafa achha raha. Aur") === "Ji. Aaj aapka munafa achha raha.".length, "20 akshar se chhota vakya agle ke saath");
ok(VP.firstChunk("आज का मुनाफा 200 डॉलर रहा। बाकी") > 0, "Hindi purn viram (।) par");
ok(VP.firstChunk("Set file:\n```set\nLot=1\n```") === -1, ".set file wala jawab tukdon mein nahi");
ok(VP.firstChunk("a ".repeat(150)) > 60, "bina viram lamba text — ~180 par space se");

// ---- 5. App: bante-bante bulbula, jo bola woh dobara nahi ----
const app = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../public/app.js"), "utf8");
ok(app.includes('case "chat_part"') && /STREAM\.spoken/.test(app), "app chat_part sambhalti hai");
ok(/full\.startsWith\(spoken\) \? full\.slice\(spoken\.length\)/.test(app), "aakhri jawab mein sirf bacha hissa bola jaata hai");
ok(/S\.mode === "voice" && !liveConvo\(\) && window\.VoicePath && window\.VoicePath\.nextChunk/.test(app) && !/isAndroid[^\n]*nextChunk/.test(app) && /if \(STREAM\.sid && STREAM\.spoken\) return; \/\/ v65: jawab ka pehla hissa bola/.test(app), "Android par bhi tukde pehle (v67: text aate hi); beech mein mic band hi rehta hai");
ok(/function newQuestion\(\) \{[^}]*STREAM\.sid = null/.test(app), "naya sawal = purana bante-bante jawab chhodo");

clearInterval(keep);
console.log(fails ? `${fails} FAIL` : "SAB PASS");
process.exit(fails ? 1 : 0);
