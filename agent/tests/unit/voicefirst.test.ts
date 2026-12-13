// v65: awaaz pehle, likha saath mein (Jarvis jaisa) — app.js ka asli onMsg nakli duniya mein chala kar
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const pub = join(dirname(fileURLToPath(import.meta.url)), "../../public");
const app = readFileSync(join(pub, "app.js"), "utf8");
const fn = (name: string) => { const i = app.indexOf("function " + name + "("); if (i < 0) throw new Error(name); let d = 0, j = app.indexOf("{", app.indexOf(")", i)); for (; j < app.length; j++) { if (app[j] === "{") d++; else if (app[j] === "}" && --d === 0) break; } return app.slice(i, j + 1); };
const line = (re: RegExp) => { const l = app.split("\n").find((x) => re.test(x)); if (!l) throw new Error(String(re)); return l; };

// VoicePath (asli)
const vpw: Record<string, any> = {};
new Function("window", readFileSync(join(pub, "voicepath.js"), "utf8"))(vpw);

function world(android = false) {
  let clock = 0; const timers: { at: number; f: () => void; id: number }[] = []; let tid = 1;
  const w: Record<string, any> = {
    S: { chat: [], mode: "voice" }, HUD: { speaking: false }, LIVE: { s: null, draft: null }, isAndroid: android,
    LANG_BCP: {}, window: { VoicePath: vpw.VoicePath }, said: [] as string[], bridgeCalls: [] as string[], replyDone: 0,
    setTimeout: (f: () => void, ms: number) => { timers.push({ at: clock + (ms || 0), f, id: tid }); return tid++; },
    clearTimeout: (id: number) => { const k = timers.findIndex((t) => t.id === id); if (k >= 0) timers.splice(k, 1); },
    advance(ms: number) { clock += ms; for (;;) { timers.sort((a, b) => a.at - b.at); const t = timers[0]; if (!t || t.at > clock) break; timers.shift(); t.f(); } },
    visible: [] as string[],
  };
  w.renderChat = () => { w.visible = w.S.chat.filter((m: any) => !m._hold).map((m: any) => m.text); if (w.STREAM.sid && w.STREAM.text && !w.STREAM.hold) w.visible.push("~" + w.STREAM.text); };
  w.speak = (t: string) => { w.said.push(t); };
  w.vpSpeakOk = () => true; w.liveConvo = () => false; w.listenReplyDone = () => { w.replyDone++; };
  w.bridge = { setSpeaking: (on: boolean) => w.bridgeCalls.push("setSpeaking:" + on) };
  w.safe = (f: () => void) => f();
  w.GEM = { ctx: null };
  const proxy = new Proxy(w, { has: (_t, k) => k !== Symbol.unscopables && k !== "__w", get: (t, k) => (k in t ? t[k as string] : k in globalThis ? (globalThis as any)[k] : () => {}), set: (t, k, v) => { t[k as string] = v; return true; } });
  const src = [line(/^const STREAM = /), line(/^const VF = /), fn("vfHold"), fn("vfShow"), fn("streamDrop"), fn("vfAudioAt"), "let spkOffT = 0;", fn("androidSpeaking"), fn("onMsg"),
    "Object.assign(__w, { STREAM, VF, vfShow, vfAudioAt, androidSpeaking, onMsg });"].join("\n");
  new Function("__p", "__w", `with (__p) { ${src} }`)(proxy, w);
  return w;
}

// 1. Seedha jawab (bina stream): likha tab dikhe jab awaaz shuru
let w = world();
w.onMsg({ t: "chat", role: "assistant", text: "Aaj ka munafa 200 dollar raha.", speak: true, lang: "hi" });
ok(w.said.length === 1 && w.visible.length === 0, "jawab bola ja raha hai, likha abhi chhupa (awaaz se pehle nahi)");
w.vfAudioAt(0);
ok(w.visible.includes("Aaj ka munafa 200 dollar raha."), "awaaz shuru hote hi likha dikha");

// 2. Awaaz shuru hi na ho: 6 sec baad likha waise hi
w = world();
w.onMsg({ t: "chat", role: "assistant", text: "Floating abhi minus 50 dollar hai.", speak: true });
w.advance(5900); ok(w.visible.length === 0, "6 sec tak awaaz ka intezaar");
w.advance(200); ok(w.visible.length === 1, "awaaz na aayi to 6 sec par likha dikh gaya (jawab kabhi chhupa nahi rehta)");

// 3. Do sawal-jawab: dono ka likha awaaz se pehle nahi
w = world();
w.onMsg({ t: "chat", role: "user", text: "aaj kitna munafa" });
w.onMsg({ t: "chat", role: "assistant", text: "Aaj 200 dollar ka munafa.", speak: true });
w.onMsg({ t: "chat", role: "user", text: "aur floating" });
w.onMsg({ t: "chat", role: "assistant", text: "Floating minus 50 dollar.", speak: true });
ok(w.visible.join("|") === "aaj kitna munafa|aur floating", "do jawab aaye, awaaz abhi nahi — Naina ka likha ek bhi nahi dikha");
w.vfAudioAt(0); ok(w.visible.length === 4, "awaaz shuru: likha dikha");

// 4. Bante-bante jawab: pehla vakya turant bola, bulbula awaaz ke saath
w = world();
w.onMsg({ t: "chat_part", sid: "s1", text: "Namaste ji, aaj ka bazaar kaafi shaant raha. Aur", lang: "hi" });
ok(w.said[0] === "Namaste ji, aaj ka bazaar kaafi shaant raha." && w.visible.length === 0, "pehla vakya turant bolna shuru, bulbula abhi chhupa");
w.vfAudioAt(0); ok(w.visible[0]?.startsWith("~Namaste"), "awaaz shuru: bulbula dikha (likhta jaata hai)");
w.onMsg({ t: "chat_part", sid: "s1", text: "Namaste ji, aaj ka bazaar kaafi shaant raha. Aur gold upar gaya.", lang: "hi" });
w.onMsg({ t: "chat", role: "assistant", sid: "s1", text: "Namaste ji, aaj ka bazaar kaafi shaant raha. Aur gold upar gaya.", speak: true });
ok(w.said[1] === "Aur gold upar gaya." && w.said.length === 2, "baaki hissa bola, pehla dobara nahi");
ok(w.visible.length === 1 && !w.visible[0].startsWith("~"), "poora jawab dikha, adhoora bulbula hata");

// 5. Likh kar baat (awaaz mode nahi): turant dikhe
w = world(); w.S.mode = "text";
w.onMsg({ t: "chat_part", sid: "s2", text: "Ek pal, hisaab dekh rahi hoon. Aaj" });
ok(w.visible.length === 1 && w.said.length === 0, "likh kar baat: bulbula turant, bolna nahi");

// 6. Phone: pehla vakya bola, baaki aana hai — mic band hi rahe
w = world(true);
w.onMsg({ t: "chat_part", sid: "s3", text: "Ji haan, aaj teen trade band hui hain. Aur", lang: "hi" });
ok(w.said.length === 1, "phone par bhi pehla vakya pehle (v65)");
w.androidSpeaking(false);
ok(!w.bridgeCalls.includes("setSpeaking:false"), "pehla hissa khatam, baaki aana hai — mic nahi khula");
w.onMsg({ t: "chat", role: "assistant", sid: "s3", text: "Ji haan, aaj teen trade band hui hain.", speak: true });
w.advance(1000);
ok(w.bridgeCalls.includes("setSpeaking:false") && w.replyDone >= 1, "baaki kuch bolna nahi tha — ab mic khula");

// 7. Toota jawab: adhoora bulbula hata, sunna band na atke
w = world(true);
w.onMsg({ t: "chat_part", sid: "s4", text: "Ji, aaj ka hisaab yeh raha bilkul theek. Aur", lang: "hi" });
w.onMsg({ t: "voice_error", text: "x", quiet: true });
w.advance(1000);
ok(w.STREAM.sid === null && w.bridgeCalls.includes("setSpeaking:false"), "galti par adhoora jawab hata, mic phir khula");

// ---- awaaz shuru hone ke asli jagah (source) ----
ok(/if \(!played\) vfAudioAt\(\(at - ctx\.currentTime\) \* 1000, "kore"\)/.test(app), "Gemini ki awaaz: pehla tukda bajte hi likha");
ok(/u\.onstart = \(\) => \{[^}]*vfShow\(\)/.test(app), "PC ki apni awaaz: shuru par likha");
ok(/bridge\.speak\(clean, bcp47\)\); vfShow\(\)/.test(app), "phone ki apni awaaz: turant likha");
ok(/!s\.audioOn; \/\/ awaaz-lock/.test(app) && /if \(!s\.audioOn\) \{ s\.audioOn = true;/.test(app), "Live: Naina ka likha uski awaaz ke saath");
ok(/const TTS_FIRST_MS = 5000/.test(app) && /finish\(false, new Error\("tts slow"\)\)/.test(app), "Gemini ki awaaz 5 sec mein shuru na ho to apni awaaz (90 sec ka intezaar nahi)");
console.log(fails ? `${fails} FAIL` : "SAB PASS");
process.exit(fails ? 1 : 0);
