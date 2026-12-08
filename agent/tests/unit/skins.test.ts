// v61: ek engine, kai roop
import { getSkin, skinFeatures, skinPrompt, skinText, SKINS } from "../../src/skins";
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
ok(getSkin(undefined).key === "naina" && getSkin("").key === "naina" && getSkin("galat").key === "naina", "khaali / galat roop -> Naina (live jaisa tha waisa)");
ok(getSkin("JARVIS").key === "jarvis", "roop ka naam bade-chhote akshar se farq nahi");
// registry.ts Cloudflare ke bina nahi chalta — wahi chaabiyan yahan
const KEYS = "live alertlist report trades s_stopout s_health r_setdiff a_open a_close a_cycle a_error a_float a_keyword a_stopout a_news a_eaunusual a_setdiff a_health a_voice n_voice n_text n_wake n_welcome n_voiceid n_faceid n_notes k_allnews n_auto n_gemini n_autovoice n_morning k_brief k_breaking k_calendar k_search h_setfile h_setcheck h_docs h_doctor h_events h_csv h_story k_newshist".split(" ");
const all: Record<string, boolean> = Object.fromEntries(KEYS.map((k) => [k, k !== "n_autovoice"]));
const n = skinFeatures(getSkin("naina"), all);
ok(JSON.stringify(n) === JSON.stringify(all), "Naina: admin ke tick bilkul waise hi (kuch nahi badla)");
const j = skinFeatures(getSkin("jarvis"), all);
ok(!j.live && !j.report && !j.trades && !j.a_open && !j.h_doctor && !j.h_events && !j.s_stopout, "Jarvis: trading ke screens/alerts/tools band");
ok(j.n_voice && j.n_text && j.n_notes && j.k_allnews, "Jarvis: baat, awaaz, yaad, khabrein chalu");
const off = { ...all, n_notes: false };
ok(!skinFeatures(getSkin("jarvis"), off).n_notes, "Jarvis: admin ne band kiya to band hi rahe");
ok(skinText(getSkin("jarvis"), "Main Naina hoon, नैना") === "Main Jarvis hoon, जार्विस", "naam badla (Latin + Devanagari)");
ok(skinText(getSkin("naina"), "Main Naina hoon") === "Main Naina hoon", "Naina mein text waisa hi");
ok(skinText(getSkin("jarvis"), "Nainaji") === "Nainaji", "sirf poora shabd badla");
const p = skinPrompt(getSkin("dukaan"), "Tum Naina ho.");
ok(p.startsWith("TUMHARA ROOP") && /Dukaan Sahayak ho\./.test(p), "Dukaan: pehchaan upar, naam badla");
ok(skinPrompt(getSkin("naina"), "X Naina") === "X Naina", "Naina ka prompt bilkul waisa hi");
for (const s of Object.values(SKINS)) ok(s.wake.length > 0 && !!s.voice && !!s.greeting, `${s.name}: jagane ka shabd, awaaz, swagat`);
console.log(fails ? `${fails} FAIL` : "SAB PASS");
process.exit(fails ? 1 : 0);
