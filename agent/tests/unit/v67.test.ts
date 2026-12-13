// v67: text aate hi bolna (vakya poora hone ka intezaar nahi), phone par phone ki ladki wali awaaz pehle, mard ki awaaz kahin nahi
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SKINS, femaleVoice, FEMALE_GEMINI_VOICES } from "../../src/skins";
const require = createRequire(import.meta.url);
const VP = require("../../public/voicepath.js");
const here = dirname(fileURLToPath(import.meta.url));
const read = (p: string) => readFileSync(join(here, "../..", p), "utf8");
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

// ---- 1. Tukde: vakya poora hone ka intezaar nahi ----
const nc = (t: string, f = 0) => VP.nextChunk(t, f);
ok(nc("Aaj aapka munafa") === -1, "3 shabd — abhi nahi");
ok("Aaj aapka munafa 200 dollar raha aur".slice(0, nc("Aaj aapka munafa 200 dollar raha aur")) === "Aaj aapka munafa 200 dollar raha", "~5 shabd aate hi aakhri poore shabd tak (vakya ka ant nahi chahiye)");
ok("Gold mein abhi teen trade khuli, aur".slice(0, nc("Gold mein abhi teen trade khuli, aur")) === "Gold mein abhi teen trade khuli,", "comma par pehla tukda");
ok("Aaj aapka munafa 1.5 lot par 200 dollar raha. Baaki".slice(0, nc("Aaj aapka munafa 1.5 lot par 200 dollar raha. Baaki")) === "Aaj aapka munafa 1.5 lot par 200 dollar raha.", "1.5 beech se nahi katta, vakya par");
ok(nc("Kul 1,234 dollar") === -1, "1,234 comma par nahi katta");
ok(nc("आज का मुनाफा 200 डॉलर रहा। बाकी") > 0, "Hindi purn viram (।)");
ok(nc("Set file:\n```set\nLot=1\n```") === -1, ".set file tukdon mein nahi");
const s = "Aaj aapka munafa 200 dollar raha. Floating abhi minus 50 hai, aur gold wale EA ne teen trade band kiye. Baaki";
const parts: string[] = []; let from = 0;
for (let k = 0; k < 10; k++) { const c = nc(s, from); if (c <= from) break; parts.push(s.slice(from, c).trim()); from = c; }
ok(parts.length === 2 && parts[0] === "Aaj aapka munafa 200 dollar raha." && parts[1].startsWith("Floating") && parts[1].endsWith("band kiye."), "baad ke tukde bhi jawab poora hone se pehle (har vakya aate hi)");
ok(nc("x", 5) === -1 && VP.firstChunk("Haan") === -1, "khaali / chhota");

// ---- 2. App: har tukda aate hi bolti hai ----
const app = read("public/app.js");
ok(/window\.VoicePath\.nextChunk\(STREAM\.text, from\)/.test(app) && /speak\(piece, LANG_BCP/.test(app), "chat_part: har naya tukda turant speak()");
ok(!/VoicePath\.firstChunk/.test(app), "purana 'sirf pehla vakya' wala raasta hata");
ok(/if \(isAndroid && phoneVoiceOk\(bcp47\)\) \{ deviceSpeak\(clean, bcp47\); return; \}/.test(app), "phone: ladki ki awaaz ho to phone khud turant bole (Kore ka intezaar nahi)");
ok(/typeof bridge\.hasVoice === "function"/.test(app), "purane APK par (hasVoice nahi) pehle jaisa");

// ---- 3. Android: hasVoice ----
const main = read("../android/app/src/main/java/com/naagency/naina/MainActivity.kt");
const vpk = read("../android/app/src/main/java/com/naagency/naina/VoicePick.kt");
ok(/@JavascriptInterface fun hasVoice\(bcp47: String\): Boolean/.test(main) && /VoicePick\.has\(t, bcp47\)/.test(main), "APK: hasVoice page ko batata hai");
ok(/fun has\(tts: TextToSpeech, bcp47: String\): Boolean = pick\(/.test(vpk) && /score\(best\) <= -10\) return false to null/.test(vpk), "APK: sirf mard ki awaaz = 'awaaz nahi'");
ok(/if \(!VoicePick\.apply\(t, bcp47\)\)[\s\S]{0,300}return@runOnUiThread/.test(main), "APK: ladki ki awaaz na ho to bolta hi nahi (mard se nahi)");

// ---- 4. Mard ki awaaz kahin nahi ----
const MALE_GEM = ["Puck", "Charon", "Fenrir", "Orus", "Enceladus", "Iapetus", "Umbriel", "Algieba", "Algenib", "Rasalgethi", "Alnilam", "Schedar", "Achird", "Zubenelgenubi", "Sadachbia", "Sadaltager"];
for (const sk of Object.values(SKINS)) ok(FEMALE_GEMINI_VOICES.includes(sk.voice), `${sk.name}: Gemini ki ladki wali awaaz (${sk.voice})`);
ok(SKINS.jarvis.voice !== "Charon", "Jarvis ab Charon (mard) nahi");
ok(MALE_GEM.every((m) => femaleVoice(m) === "Kore") && femaleVoice("") === "Kore" && femaleVoice("aoede") === "Aoede", "koi mard ka naam aaye (admin ki galti bhi) to Kore");
ok(MALE_GEM.every((m) => !FEMALE_GEMINI_VOICES.includes(m)), "ladki wali list mein koi mard ka naam nahi");
const srv = read("src/server.ts");
ok(/voice: femaleVoice\(/.test(srv), "server: Gemini ki awaaz femaleVoice se hi");
ok((app.match(/voiceName: gemFemale\(tk\.voice\)/g) || []).length === 2 && !/voiceName: tk\.voice/.test(app), "browser: Live aur Gemini awaaz dono gemFemale se");
const all = [app, srv, read("src/skins.ts"), read("public/piper.js"), read("src/piper.ts"), main, vpk];
ok(all.every((t) => !new RegExp(`["'](${MALE_GEM.join("|")})["']`).test(t)), "code mein kahin mard ki Gemini awaaz ka naam nahi");
ok(/const isFemaleVoice = /.test(app) && /voicesFor\(bcp47\)\.filter\(isFemaleVoice\)/.test(app), "computer ki awaaz: sirf ladki wali");

console.log(fails ? `${fails} FAIL` : "SAB PASS");
process.exit(fails ? 1 : 0);
