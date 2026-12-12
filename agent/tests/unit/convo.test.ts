// v65: baat-cheet ki khamoshi ki ghadi — Naina bol rahi ho to standby nahi; dono taraf 20 sec chup = baat khatam
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const app = readFileSync(join(root, "agent/public/app.js"), "utf8");
const html = readFileSync(join(root, "agent/public/index.html"), "utf8");
const srv = readFileSync(join(root, "agent/src/server.ts"), "utf8");
const ve = readFileSync(join(root, "android/app/src/main/java/com/naagency/naina/VoiceEngine.kt"), "utf8");
const ma = readFileSync(join(root, "android/app/src/main/java/com/naagency/naina/MainActivity.kt"), "utf8");

const fn = (name: string) => { const i = app.indexOf("function " + name + "("); let d = 0, j = app.indexOf("{", i); for (; j < app.length; j++) { if (app[j] === "{") d++; else if (app[j] === "}" && --d === 0) break; } return app.slice(i, j + 1); };

// ---- nakli duniya: app.js ke asli functions chala kar ----
type W = Record<string, any>;
const w: W = { S: { settings: {} }, HUD: { speaking: false }, LS: { speaking: false, speakTail: 0, convo: true, awaiting: false, convoUntil: 0, inSpeech: false },
  GEM: { busy: 0 }, LIVE: { s: null }, window: {}, ui: "convo" };
const run = new Function("w", `with (w) { ${fn("convoMs")}\n${fn("nainaBolRahi")}\n w.convoMs = convoMs; w.nainaBolRahi = nainaBolRahi; }`);
run(w);
w.setListenUi = (x: string) => { w.ui = x; };
// desktop ka purana raasta: mic ke har tukde par chalne wali do lines (asli source se)
const lines = app.split("\n").filter((l) => /^\s*if \(LS\.convo && !LS\.awaiting && (\(nainaBolRahi|now > LS\.convoUntil)/.test(l));
ok(lines.length === 2, "desktop wali ghadi ki dono lines mili");
const tick = new Function("w", "now", `with (w) { ${lines.join("\n")} }`);

ok(w.convoMs() === 20000, "setting na ho to 20 second");
w.S.settings.convoSec = 30; ok(w.convoMs() === 30000, "client ki setting maani jaati hai"); w.S.settings.convoSec = undefined;

let t = 1_000_000; w.LS.convoUntil = t + 20000;
w.HUD.speaking = true; // Naina 45 sec lamba jawab bol rahi hai
for (let k = 0; k <= 45; k++) tick(w, t + k * 1000);
ok(w.LS.convo === true, "Naina 45 sec boli — beech mein standby nahi");
w.HUD.speaking = false; const end = t + 45000;
tick(w, end + 19000); ok(w.LS.convo === true, "bolna khatam + 19 sec: baat abhi chalu");
tick(w, end + 21000); ok(w.LS.convo === false && w.ui === "idle", "bolna khatam + 21 sec dono taraf chup: standby");

w.LS.convo = true; w.ui = "convo"; t = 2_000_000; w.LS.convoUntil = t + 20000;
w.GEM.busy = 1; for (let k = 0; k <= 30; k++) tick(w, t + k * 1000); // Gemini ki awaaz line mein / bol rahi
ok(w.LS.convo === true, "Gemini ki awaaz (alert/jawab) chal rahi — standby nahi"); w.GEM.busy = 0;
w.LS.inSpeech = true; for (let k = 31; k <= 60; k++) tick(w, t + k * 1000);
ok(w.LS.convo === true, "user bol raha ho tab bhi standby nahi"); w.LS.inSpeech = false;
tick(w, t + 60000 + 21000); ok(w.LS.convo === false, "phir 21 sec chup: standby");

// ---- seedhi baat (Gemini Live) wala raasta ----
const lt = fn("liveTick");
ok(/if \(s\.generating \|\| nainaBolRahi\(now\)\) \{ s\.lastActivity = now; return; \}/.test(lt), "Live: Naina soch/bol rahi ho to ghadi ruki");
ok(/now - s\.lastActivity > convoMs\(\)\) liveEndConvo\(s\)/.test(lt), "Live: khamoshi ke baad hi baat khatam");
ok(/LIVE\.s\.lastActivity = now; \/\/ aap bol rahe ho/.test(app), "Live: user ki awaaz ghadi ko taaza karti hai");
const nb = fn("nainaBolRahi");
ok(["HUD.speaking", "LS.speaking", "LS.speakTail", "GEM.busy", "LIVE.s.speaking", "speechSynthesis.speaking"].every((x) => nb.includes(x)), "Naina ke bolne ke saare raaste gine");

// ---- setting aur phone ----
ok(/<option value="20" selected>20 second<\/option>/.test(html) && !/value="30" selected/.test(html), "settings mein pehle se 20 second");
ok(/convoSec: 20,/.test(srv), "server: pehle se 20 second");
ok(/bridge\.setConvoSec\(Math\.round\(convoMs\(\) \/ 1000\)\)/.test(app) && /typeof bridge\.setConvoSec === "function"/.test(app), "page phone ko setting bhejta hai (purane APK par nahi tootta)");
ok(!/CONVO_MS/.test(ve) && /@Volatile var convoMs = 20_000L/.test(ve), "phone: 10 sec pakka hata, ab setting (pehle se 20)");
ok(/\(now < speakingUntil \|\| now < alertSpeakingUntil \|\| inSpeech\)\) convoUntil = now \+ convoMs/.test(ve), "phone: Naina/alert/user bol rahe hon to ghadi ruki");
const iExt = ve.indexOf("|| inSpeech)) convoUntil"), iEnd = ve.indexOf("!awaitingReply && now > convoUntil");
ok(iExt > 0 && iExt < iEnd, "phone: ghadi rokna khatam ki jaanch se pehle");
ok(/@JavascriptInterface fun setConvoSec\(sec: Int\) \{ VoiceEngine\.setConvoSec\(sec\) \}/.test(ma), "phone: page se setting lene ka raasta");
console.log(fails ? `${fails} FAIL` : "SAB PASS");
process.exit(fails ? 1 : 0);
