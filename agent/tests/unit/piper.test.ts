// v66: laptop ki ladki wali awaaz (Piper) — hukm pehchaan, jawab, sirf ladki ki awaazein, likhe ko bolne layak banana
import fs from "fs";
import vm from "vm";
import { piperAsk, piperAck, piperDone, piperOffer, piperKore, PIPER_LANGS, KORE_LANGS } from "../../src/piper";
import { localKind } from "../../src/route";
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const now = 1_000_000;

// ---- 1. Download ka hukm ----
ok(piperAsk("Tamil awaaz download kar lo")?.lang === "ta", "Tamil awaaz download kar lo -> ta");
ok(piperAsk("तमिल डाउनलोड करो")?.lang === "ta", "Devanagari: तमिल डाउनलोड करो -> ta");
ok(piperAsk("தமிழ் download செய்")?.lang === "ta", "Tamil lipi + download -> ta");
ok(piperAsk("telugu voice install karo")?.lang === "te", "telugu install -> te");
ok(piperAsk("punjabi download karo")?.lang === "pa", "punjabi -> pa (Kore wali bhasha, jawab alag)");
ok(piperAsk("hindi mein report download karo") === null, "report download -> awaaz ka hukm nahi");
ok(piperAsk("aaj ki report download karo") === null && piperAsk("set file download karo") === null, "report/.set download -> nahi");
ok(piperAsk("download kar lo") === null, "sirf 'download kar lo' bina poochhe -> nahi");
ok(piperAsk("download kar lo", { lang: "ta", ts: now - 30000 }, now)?.lang === "ta", "Naina ke poochhne ke baad 'download kar lo' -> ta");
ok(piperAsk("haan kar lo", { lang: "ml", ts: now - 30000 }, now)?.lang === "ml", "'haan kar lo' -> ml");
ok(piperAsk("tum khud kar lo", { lang: "kn", ts: now - 30000 }, now)?.lang === "kn", "'tum khud kar lo' -> kn");
ok(piperAsk("haan kar lo", { lang: "ml", ts: now - 600000 }, now) === null, "10 min purana sawal -> nahi");
ok(piperAsk("gold mein kitni trade khuli hain", { lang: "ta", ts: now - 1000 }, now) === null, "beech mein data ka sawal -> awaaz ka hukm nahi");
ok(piperAsk("haan kar lo", { lang: "pa", ts: now - 1000 }, now) === null, "Kore wali bhasha ka offer hota hi nahi");

// ---- 2. Jawab ----
ok(/Tamil/.test(piperAck("ta", "hi").text) && piperAck("ta", "hi").lang === "hi", "Hindi mein hukm -> Hindi mein jawab (Tamil naam)");
ok(/தமிழ்/.test(piperAck("ta", "ta").text) && piperAck("ta", "ta").lang === "ta", "Tamil mein hukm -> Tamil mein jawab");
const done = piperDone("ta", ["hi", "en", "ta"]);
ok(done.lang === "ta" && /हिन्दी/.test(done.text) && /English/.test(done.text) && /தமிழ்/.test(done.text) && !/తెలుగు/.test(done.text), "download ke baad nayi bhasha mein: kin bhashaon mein bol sakti hai");
for (const l of ["ta", "te", "ml", "gu", "kn"]) ok(!!piperOffer(l) && piperOffer(l)!.lang === l && /Settings/.test(piperOffer(l)!.text), `offer apni bhasha mein + settings ka zikr (${l})`);
ok(/Gemini/.test(piperKore("pa", "hi").text) && /Punjabi/.test(piperKore("pa", "hi").text), "Punjabi: online awaaz se bolti hoon");
ok(!PIPER_LANGS.some((l) => (KORE_LANGS as readonly string[]).includes(l)), "Piper aur Kore bhashayein alag");

// ---- 3. Browser wali file: sirf ladki ki awaazein, likha bolne layak ----
const win: Record<string, unknown> = {};
vm.runInContext(fs.readFileSync(new URL("../../public/piper.js", import.meta.url), "utf8"), vm.createContext({ window: win, navigator: { userAgent: "x" }, localStorage: { getItem: () => null, setItem() {} }, TextDecoder, performance }));
const P = win.Piper as { voices: Record<string, { name: string; path: string }>; _normalize: (t: string, l: string) => string; voiceLang: (t: string, l: string) => string };
const MALE = /pratham|rohan|arjun|venkatesh|alan|ryan|joe|john|bryce|danny|kusal|mike|norman|sam|male/i;
ok(Object.values(P.voices).every((v) => !MALE.test(v.path)), "list mein koi mard ki awaaz nahi");
ok(Object.keys(P.voices).sort().join() === [...PIPER_LANGS].sort().join(), "server aur browser ki bhasha-list ek jaisi");
const n1 = P._normalize("Abhi 1065 ka floating -315.3 hai aur XAUUSD mein 3 trade khuli hain.", "hi");
ok(/^[^A-Za-z]*$/.test(n1) && n1.includes("माइनस 315.3") && n1.includes("गोल्ड"), "Hinglish -> Devanagari, minus aur Gold: " + n1);
ok(P._normalize("EURUSD +$120 (12%)", "en") === "Euro Dollar plus 120 dollar (12 percent)", "English: pair, dollar, percent");
ok(P.voiceLang("வணக்கம்", "hi") === "ta" && P.voiceLang("नमस्ते", "en") === "hi" && P.voiceLang("hello", "en") === "en", "lipi se bhasha");

// ---- 4. Laptop ke Ollama wale sawal (localKind) ----
ok(localKind("balance aur equity mein kitna fark hai") === true, "data ka seedha sawal -> laptop");
ok(localKind("is EA ki setting kaise behtar karun") === false, "salah -> Gemini");
ok(localKind("pichhle hafte kitna munafa hua") === false, "purane din -> Gemini/code");
ok(localKind("gold ka bhav kya hai") === false, "bhav/khabar -> Gemini");
ok(localKind("कितनी ट्रेड खुली हैं") === false, "doosri lipi -> Gemini");
ok(localKind("") === false && localKind("x".repeat(200)) === false, "khaali / bahut lamba -> nahi");

if (fails) { console.log(`FAIL ${fails} jaanch`); process.exit(1); }
