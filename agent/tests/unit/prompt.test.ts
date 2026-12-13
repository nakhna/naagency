// v63: Prompt chhota karte waqt koi zaroori niyam gir na jaaye — yeh test har niyam ka nishaan dhoondhta hai.
// Har shabd ek alag niyam ka saboot hai. Prompt badlo to bhi yeh sab rehne chahiye.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../../src/server.ts"), "utf8");
// Sirf prompt banane wala hissa (bahar ke shabd galti se pass na karein)
const a = src.indexOf("private buildSystemPromptRaw(");
const b = src.indexOf("// ---------- Settings ki jaanch", a);
ok(a > 0 && b > a, "prompt banane wala hissa mila");
const P = src.slice(a, b);

// [shabd, kaunsa niyam]
const must: [string, string][] = [
  ["GOPNIYATA", "gopniyata ka niyam maujood"],
  ["hamari agency ka apna tareeqa", "'aapko kaise pata' ka jawab"],
  ["kis file", "kis file se pata chala — mat batao"],
  ["source code", "source code mat batao"],
  ["MT5 ke folder", "MT5 ka folder mat batao"],
  ["SSD", "SSD ka zikr mat karo"],
  ["CSV", "diary/CSV ka zikr mat karo"],
  ["coding", "coding mat batao"],
  ["file/folder ka path", "file/folder ka path mat batao"],
  ["server", "server mat batao"],
  ["cloud", "cloud mat batao"],
  ["database", "database mat batao"],
  ["AI model", "AI model ka naam mat batao"],
  ["key/password", "key/password mat batao"],
  ["Yeh mera kaam nahi", "andar ki baat par vinamra jawab"],
  ["kisi aur client", "doosre client ki setting ka zikr nahi"],
  ["salahTayyar", "salah sirf jab salahTayyar"],
  ["salahNahiTo", "warna salahNahiTo wala jawab"],
  ["pakki bhavishyavani nahi", "salah pakki bhavishyavani nahi"],
  ["ea_samajh", "EA samajh tool"],
  ["kyaDaalein", "kaunsi file daalein — pyaar se batao"],
  ["ea_ghatna", "EA ghatna tool"],
  ["andaza mat lagao", "ghatna par andaza mat lagao"],
  ["ea_diary", "EA diary tool"],
  ["ea_jaanch", "EA jaanch tool"],
  ["AGENCY/COMPANY KA NAAM MAT LO", "kisi agency/company ka naam nahi"],
  ["MT5 mein kuch nahi badal", "MT5 mein kuch nahi badalti"],
  ["DATA KA KYA HOTA HAI", "data kahan jaata hai — jawab nahi"],
  ["PAIR/SYMBOL", "pair ka naam data jaisa hi"],
  ["TUM KAUN HO", "tum kaun ho ka jawab"],
  ["APP KE ANDAR KA KAAM", "andar ke formula/had mat batao"],
  ["BHASHA", "bhasha ka niyam"],
];
for (const [w, why] of must) ok(P.includes(w), `niyam bacha: ${why} ("${w}")`);

// v63: prompt mein saar sirf 7 din ka (pehle 60 — poore prompt ka ~65%); purana din_saar tool se
ok(/WHERE day >= \$\{weekAgo\}/.test(P) && /nowSec - 6 \* 86400/.test(P), "saar sirf pichhle 7 din ka");
ok(P.includes("din_saar tool se"), "Naina ko bataya: purana hisaab din_saar se");
ok(!/summaries ORDER BY day DESC LIMIT 60`/.test(P), "60 din wala purana saar wapas nahi aaya");

// v65: tez baat-cheet — sthir qaide pehle (Gemini cache), halki baat mein data padha hi nahi jaata, EA files zaroorat par
ok(P.indexOf("const rules = [") > 0 && P.indexOf("const rules = [") < P.indexOf("const data = [") && P.indexOf("GOPNIYATA") < P.indexOf("const data = ["), "sthir qaide data se pehle");
ok(P.lastIndexOf("whoLine,") > P.indexOf("const data = [") && P.indexOf("[whoLine, dateLine, this.promptSaar") > P.indexOf("LAMBAI:"), "kaun bol raha hai (badalta) qaidon ke baad");
ok(/const sums = light \|\| lean \? \[\]/.test(P) && /light \|\| lean \? \[\] : this\.sql<Row>`SELECT ts, account, kind, text FROM alerts/.test(P) && /const trades = light \|\| lean \? \[\]/.test(P), "halki baat / likh kar sawal: kachche saar/alerts/trades padhe hi nahi (Cloudflare rows bhi bache)");
ok(/eaFiles = !light && \(q === null \|\| wantsEaFiles\(q\)\)/.test(P), "EA files sirf jab sawal unka ho (ya poori hidayat)");
ok(P.includes("ea_files tool bulao"), "Naina ko bataya: EA files ea_files tool se");
ok(P.includes("LAMBAI: aam jawab 2–4 chhote vakya"), "chhota jawab ka qaida (detail maange to lamba)");
ok(/const tradeCap = q === null \? 150 : 40/.test(P), "likh kar sawal mein aaj ki 40 trades (poori hidayat mein 150)");
ok(/buildSystemPrompt\(L\.code, ""\)/.test(src), "Live ki hidayat bhi halki (EA files tool se)");
ok(/tool === "ea_files"/.test(src), "Live ka ea_files server jaanta hai");

// v66: chhota saar + 5 tools + 2 chakkar
ok(/const lean = q !== null;/.test(P) && /this\.promptSaar\(light\)/.test(P), "likh kar sawal: Gemini ko chhota saar (poora kachcha data nahi)");
const ps = src.slice(src.indexOf("private promptSaar("), src.indexOf("private calPrompt("));
ok(ps.length > 500 && ps.includes("## Accounts abhi") && ps.includes("## Aaj ab tak ka hisaab") && ps.includes("psCache"), "saar mein 'Accounts abhi' + 'Aaj ab tak ka hisaab' (AAJ KA HISAAB qaide wale naam), aur cache");
ok(/LIMIT 5`/.test(ps) && !/LIMIT 60`/.test(ps) && !/FROM trades/.test(ps), "saar: 5 alert, ek-ek trade nahi");
const ct = src.slice(src.indexOf("private chatTools(): ToolSpec[]"), src.indexOf("/** v65: ea_files tool"));
const nDecl = (ct.match(/decl: /g) || []).length;
ok(nDecl >= 4 && nDecl <= 6, `likh kar baat ke tools: ${nDecl} (pehle 17)`);
ok(/naayeToolNaam\(this\.buildSystemPrompt\(d\.lang, d\.question, light\)\)/.test(src), "qaidon mein purane tool naam naye naam se badle (sirf likh kar)");
const ai = readFileSync(join(here, "../../src/ai.ts"), "utf8");
ok(/MAX_ROUNDS = 2/.test(ai) && /round < MAX_ROUNDS/.test(ai) && /mode: "NONE"/.test(ai), "zyada se zyada 2 chakkar, doosre mein tool band");

if (fails) { console.log(`\n${fails} FAIL`); process.exit(1); }
