// Naina Agent — Cloudflare Agents SDK
// Version 42
//
// Ek "Hub" = ek client ka poora system (us ke saare VPS, accounts, apps). Har hub ka apna alag database hota hai.
// v19: client email + password se login karta hai (admin panel se bana). Hub ka naam andar hi rehta hai —
// apps/Reporter token se aate hain, worker token dekh kar sahi hub tak bhejta hai. Admin ke tick (features) har hub ko milte hain.
//
// Yeh agent SIRF dekhta aur batata hai. MT5 mein kuch nahi badalta.

import { Agent, routeAgentRequest, type Connection, type ConnectionContext, type WSMessage } from "agents";
import { askAi, type ToolSpec, type ChatTurn } from "./ai";
import { hearGemini, hearPrompt, HEAR_MAX_MS } from "./hear"; // v72: Gemini sunti hai
import { detectError } from "./errors";
import { DEFAULT_LANG, LANGS, decide, detectTextLang, isJunkTranscript, normalizeSpeechLang, stripWake, type LangState } from "./lang";
import { Registry, FEATURES, fullFeatures, hubPath, hubOpts } from "./registry";
import { classifyChat, countSecret, type ChatRow } from "./qa";
import { snapText, symBase, whisperHint } from "./vocab";
import { parseRange } from "./dates";
import { getSkin, skinFeatures, skinPrompt, skinText, femaleVoice, type Skin } from "./skins";
import { parseSetFile, parseCodeInputs, meaningOf, eaKind, mismatches, overlap, cardText, type InputMeaning } from "./eacard";
import { histToSummary, accountStory, storyText, type HistDay, type BalOp } from "./history";
import { cyclesOf, patternOf, valuePerLotOf, whatIf, matchInputs, readinessOf, bestOption, inputMeanings, virtualLadder, type CDeal, type PxPath } from "./doctor";
import { eventStats, numOf, type NewsHist } from "./newshist";
import { SETTING_DEFS, parseSettingCmd, fmt, rateWord, type SetCmd } from "./settingcmd";
import { isDataQuestion, wantsEaFiles, smallTalk, localKind } from "./route"; // v65: tez baat-cheet ke raaste
import { piperAsk, piperAck, piperDone, piperOffer, piperFail, piperKore, piperLangOk, KORE_LANGS } from "./piper"; // v66: laptop ki ladki wali awaaz
import { computeCycles, cycleStats, cycleGroups, examineCycles, tradeStats, type Cycle, type DealRow } from "./analysis";
import {
  stopoutDistances, soNextStage, healthScore, eaBaselines, eaCheck, settingsDiff, currencyOfTitle, symbolCurrencies, slipPoints,
  normSym, isCrypto, activeMinutes, normTitle, pct, fmtMinHi, type SymInfo, type SoSym, type EaBase, type ChartIn, type HealthOut,
} from "./insights";
export { Registry };

const VERSION = 68;
/** v51: kachcha data (trades, floating, log, alerts) kitne din — din ka saar hamesha rehta hai */
const KEEP_DAYS = 7;
/** v66: laptop ke Ollama ka saar kitni der mein naya (ms) — har 2 min; zyada baar = Cloudflare ki zyada padhai */
const LOCAL_EVERY_MS = 120000;
const OLD_NONE = "Itne purane din ka hisaab mere paas nahi hai — roz ka saar jis din se ban raha hai, usse pehle ka data nahi.";

// ---------- Naina ke tools (chat aur awaaz dono mein ek jaise) ----------
const DATA_FILTERS = {
  account: { type: "STRING", description: "Account ka naam ya login number (ya uska hissa). Khaali = saare accounts" },
  ea: { type: "STRING", description: "EA ka naam (jaise 'PPLE') ya magic number. Khaali = saare EA" },
  pair: { type: "STRING", description: "Pair / symbol, jaise 'XAUUSD', 'EURUSD', 'gold', 'silver'. Khaali = saare pair" },
  from: { type: "STRING", description: "Shuru ka din: YYYY-MM-DD, ya 'aaj' / 'kal' / 'parson'. Khaali = aaj" },
  to: { type: "STRING", description: "Aakhri din: YYYY-MM-DD ya 'aaj' / 'kal'. Khaali = from wala din" },
};
// v52: client bolkar apni settings badalwaye
const SETTING_TOOL = {
  name: "setting_badlo",
  description: "Client ki apni setting badlo jab woh saaf kahe (jaise 'floating ki had 300 kar do', 'trade lagne ka alert band karo', 'dheere bolo', 'account 123 ka naam Raju rakho', 'alert ki awaaz badlo', 'mic band karo', 'Rahul ki awaaz bhool jao'). Setting POOCHHE (jaise 'meri settings kya hain', 'kaun se alert chalu hain') to key 'show' — kuch nahi badalta. Badalne ke baad jo 'text' mile WAHI bolo — usme likha hai kya badla aur iska asar. Khud se koi setting mat badlo.",
  parameters: { type: "OBJECT", properties: {
    key: { type: "STRING", description: "Setting: alertTradeOpen, alertTradeClose, alertCycle, alertError, alertFloat, alertMt5, alertKeyword, alertStopout, alertNewsRisk, alertEaUnusual, alertSetDiff, alertHealth, allAlerts, voiceLock, floatLimit, silentMin, logSilenceMin, errRepeatSec, burstGroup, voiceRate, accountName, magicName, keywordAdd, keywordRemove, mode, floatLimitReset (ek account ki alag had hatao — account do), accountNameRemove, magicNameRemove, alertVoice (is device ki alert awaaz: next / auto), listen (is device ka mic sunna: on / off), speakerRemove (awaaz-pehchaan list se kisi ko hatao — value mein naam), show (sirf batana — sawal par; value: all ya vishay jaise alert / had / raftaar)" },
    value: { type: "STRING", description: "Naya: alert/lock ke liye 'on' ya 'off'; number wali ke liye number; voiceRate ke liye 'dheere' / 'tez' / 'normal'; naam ke liye naya naam; mode ke liye 'voice' ya 'notify'" },
    account: { type: "STRING", description: "Sirf floatLimit (ek account ki alag had), accountName (account number) ya magicName (magic number) ke liye" },
  }, required: ["key", "value"] },
};
// v66: likh kar baat mein 16 ki jagah 5 tools (chhoti jaankari = Gemini jaldi tay karta hai). Live (awaaz) ke tools app.js mein, pehle jaise.
const KAAM = (vals: string[], about: string) => ({ type: "STRING", enum: vals, description: about });
const dataTool = (kaam: string[]) => ({
  name: "data",
  description: "Account ka byora jo saar mein nahi: cycles (har cycle, ladder, drawdown), trades (kisi din/daayre ki trades, munafa, lot), purane_din (7 din se purana hisaab), kahani (account shuru se: deposit, nikasi, mahine-wise), taaza (sirf jab client 'taaza karo' kahe ya hisaab galat bataye). Filter zaroor lagao.",
  parameters: { type: "OBJECT", properties: { kaam: KAAM(kaam, "Kya chahiye"), ...DATA_FILTERS, sirf: { type: "STRING", description: "cycles ke liye: 'munafa' / 'nuksaan' / 'chal rahi' (khaali = sab)" } }, required: ["kaam"] },
});
const eaTool = (kaam: string[]) => ({
  name: "ea",
  description: "EA ke baare mein: jaanch (setting, bachne ki doori, salah — salahTayyar false ho to salahNahiTo bolo), samajh (EA kis jaat ka, setting ka matlab, gadbad; kyaDaalein ho to pyaar se file maango), ghatna ('kyun kaati / kyun nahi chala' — sabse pehle yahi, EA ki apni pakki baat), diary (ghatna mein na mile to; khoj mein cycle number ya shabd), files (.set ke inputs ya EA ke qaide).",
  parameters: { type: "OBJECT", properties: {
    kaam: KAAM(kaam, "Kya chahiye"), ea: { type: "STRING", description: "EA ka naam ya magic (khaali = sab)" }, account: { type: "STRING", description: "Account (khaali = sab)" },
    cycle: { type: "NUMBER", description: "ghatna: cycle number" }, khoj: { type: "STRING", description: "ghatna/diary: shabd ya number; files: 'set' ya 'qaide' (khaali = dono)" },
    kind: { type: "STRING", description: "ghatna: open / close / skip / decision / warn" }, from: DATA_FILTERS.from, to: DATA_FILTERS.to,
  }, required: ["kaam"] },
});
const khabarTool = (kaam: string[]) => ({
  name: "khabar",
  description: "Trading ki khabar: dhundo (taaza khabar ya bhav — query English mein, jaise 'gold price today'), sunao (aam news, har baar nayi), itihaas (badi news par bhav pehle kitna hila). Jo mile sirf wahi batao.",
  parameters: { type: "OBJECT", properties: { kaam: KAAM(kaam, "Kya chahiye"), query: { type: "STRING", description: "dhundo: English search shabd" }, news: { type: "STRING", description: "itihaas: news ka naam (khaali = agli badi)" }, pair: { type: "STRING", description: "itihaas: pair (khaali = gold)" } }, required: ["kaam"] },
});
const YAAD_TOOL = {
  name: "yaad",
  description: "Owner ki baatein (1 hafte tak): rakho (jab saaf kahe 'yaad rakhna'), dekho (sirf jab khud poochhe), hatao (jab kahe bhool jao).",
  parameters: { type: "OBJECT", properties: { kaam: KAAM(["rakho", "dekho", "hatao"], "Kya karna hai"), baat: { type: "STRING", description: "rakho: jo yaad rakhni hai" } }, required: ["kaam"] },
};
// v66: hidayat ke qaidon mein purane tool naam — likh kar wale raaste par naye naam (Live mein purane hi)
const TOOL_NAAM: Array<[RegExp, string]> = [
  [/\bcycle_data\b/g, "data (kaam: cycles)"], [/\btrade_data\b/g, "data (kaam: trades)"], [/\bdin_saar\b/g, "data (kaam: purane_din)"],
  [/\bdata_taaza\b/g, "data (kaam: taaza)"], [/\baccount_kahani\b/g, "data (kaam: kahani)"],
  [/\bea_jaanch\b/g, "ea (kaam: jaanch)"], [/\bea_samajh\b/g, "ea (kaam: samajh)"], [/\bea_ghatna\b/g, "ea (kaam: ghatna)"],
  [/\bea_diary\b/g, "ea (kaam: diary)"], [/\bea_files\b/g, "ea (kaam: files)"],
  [/\bkhabar_dhundo\b/g, "khabar (kaam: dhundo)"], [/\bkhabar_sunao\b/g, "khabar (kaam: sunao)"], [/\bnews_itihaas\b/g, "khabar (kaam: itihaas)"],
];
function naayeToolNaam(t: string): string { for (const [r, n] of TOOL_NAAM) t = t.replace(r, n); return t; }

interface Env {
  MonitorHub: DurableObjectNamespace<MonitorHub>;
  Registry: DurableObjectNamespace<Registry>;
  AI?: { run(model: string, input: unknown): Promise<unknown> };
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_FAST_MODEL?: string; // v65
  GEMINI_BASE?: string; // v65: sirf jaanch (NAINA_TEST=1) mein maana jaata hai — nakli Gemini
  GROQ_BASE?: string; // v73: sirf jaanch (NAINA_TEST=1) — nakli Groq
  WORKERS_AI_MODEL?: string;
  GEMINI_LIVE_MODEL?: string; // saaf awaaz ke liye (Jarvis jaisa), jaise "gemini-3.8-live"
  GEMINI_VOICE?: string; // Gemini ki ladki ki awaaz, jaise "Kore"
  ASSETS?: Fetcher;
  NAINA_STAGE?: string; // v60: "test" = test Naina (naina-test)
  NAINA_SKIN?: string; // v61: roop — naina (khaali) / jarvis / dukaan
  NAINA_TEST?: string; // v60: sirf jaanch mein "1" (wrangler dev --var NAINA_TEST:1) — live mein kabhi nahi
}

interface NewsItem {
  topic: string; // india | gold | usd | gbp | eur | data  (purani "current" bhi ho sakti hai)
  headline: string; // Hindi, ek line
  figure?: string; // aankda (jaise "US CPI 3.1%, anumaan 3.0%")
  time?: string; // IST
  source?: string;
}
interface CalEvent {
  title: string; // jaise "United States Nonfarm Payrolls"
  ts: number; // unix sec
  impact: string; // low | medium | high
  previous: string;
  consensus: string; // anumaan
  actual: string; // asli (aane ke baad)
}
interface RssItem {
  title: string;
  source: string;
  ts: number; // unix sec
}

// ---------- Settings ----------
interface Settings {
  floatLimit: number; // sab accounts ki floating had (minus mein), jaise -200
  floatLimits: Record<string, number>; // kisi account ki alag had (khaali = upar wali)
  alertTradeOpen: boolean;
  alertTradeClose: boolean;
  alertError: boolean;
  alertFloat: boolean;
  alertMt5: boolean; // MT5 band / data ruka / connection
  alertKeyword: boolean;
  logKeywords: string[]; // log mein yeh shabd aaye to alert (jaise PPLE ka "NEW CYCLE")
  errRepeatSec: number; // ek hi error baar baar aaye to kitne second mein ek baar bole
  burstGroup: number; // ek saath itni se zyada trades kati/lagi to ek hi alert
  silentMin: number; // itne minute data na aaye to "data ruka" alert
  logSilenceMin: number; // itne minute log mein nayi line na aaye to alert (0 = band)
  rawKeepDays: number; // kachcha data (floating har 5 sec, logs) kitne din rakhna
  dbSoftLimitMB: number; // database is size se upar jaaye to purana kachcha data pehle hatao
  tzOffsetMin: number; // din ka hisaab kis time zone se (IST = 330)
  accountNames: Record<string, string>; // account ka apna naam, jaise "Client Raju"
  magicNames: Record<string, string>; // magic number ka naam, jaise 778101 = "PPLE"
  voiceLock: boolean; // awaaz-lock: Naina sirf malik (aur jinse malik baat karne kahe) se baat kare
  // v30: naye alert (client khud chalu/band kar sake)
  alertStopout: boolean; // stop-out tak doori ghati
  alertNewsRisk: boolean; // badi news se pehle khuli trades ka khatra
  alertEaUnusual: boolean; // EA ka anokha bartaav
  alertSetDiff: boolean; // ek hi EA ki setting alag-alag
  alertHealth: boolean; // account ki sehat laal
  alertCycle: boolean; // v52: cycle band hone ka alert
  voiceRate: number; // v52: Naina ke bolne ki raftaar (0.6 dheere – 1.4 tez; har device + Live awaaz)
  convoSec: number; // v62: dono taraf itne second khamoshi par baat khatam, phir "Naina" bolna hoga (v65: pehle se 20; Naina ke bolte waqt ghadi nahi chalti)
}

const DEFAULT_SETTINGS: Settings = {
  floatLimit: -200,
  floatLimits: {},
  alertTradeOpen: true,
  alertTradeClose: true,
  alertError: true,
  alertFloat: true,
  alertMt5: true,
  alertKeyword: true,
  logKeywords: ["NEW CYCLE"],
  errRepeatSec: 120,
  burstGroup: 3,
  silentMin: 3,
  logSilenceMin: 60,
  rawKeepDays: 7,
  dbSoftLimitMB: 800,
  tzOffsetMin: 330,
  accountNames: {},
  magicNames: { "778101": "PPLE" },
  voiceLock: false,
  alertStopout: true,
  alertNewsRisk: true,
  alertEaUnusual: true,
  alertSetDiff: true,
  alertHealth: true,
  alertCycle: true,
  voiceRate: 0.85,
  convoSec: 20, // v65: pehle 30
};

// ---------- Reporter se aane wala data ----------
interface InDeal {
  ticket: number;
  time: number; // unix sec (broker server time ko reporter UTC mein badal kar bhejta hai)
  symbol: string;
  type: number; // 0 buy, 1 sell, baaki balance waghera
  entry: number; // 0 in, 1 out, 2 inout, 3 out_by
  volume: number;
  price: number;
  profit: number;
  swap: number;
  commission: number;
  magic: number;
  comment: string;
  position_id: number;
  req_price?: number; // v26 Reporter: order ka maanga hua bhav (slippage)
  order_type?: number;
}
interface InOrder { ticket: number; symbol: string; type: number; volume: number; price: number; stoplimit?: number; sl?: number; tp?: number; magic: number; comment?: string }
interface InChart { file: string; mtime: number; symbol: string; expert: string; period?: string; inputs: Record<string, string> }
/** accounts.ext: stop-out ki had, pending orders, har pair ki jaankari (v26 Reporter se) */
interface AccExt { so_mode?: number; so_level?: number; so_call?: number; leverage?: number; margin_mode?: number; orders?: InOrder[]; symbols?: SymInfo[]; ts?: number }
interface EaWatch { start: number | null; active: number; idle: number; flags: string[]; at?: number }
interface BrokerRepSym { symbol: string; avgSpread: number | null; maxSpread: number | null; spikes: number; maxSpike: number | null; slipN: number; slipAvg: number | null; slipWorst: number | null; slipBadPct: number | null }
interface BrokerRep { days: number; brokers: Array<{ company: string; accounts: string[]; disconnects: number; swaps: Array<{ symbol: string; ts: number; detail: string }>; symbols: BrokerRepSym[] }> }
interface InPosition {
  ticket: number;
  symbol: string;
  type: number;
  volume: number;
  price_open: number;
  profit: number;
  magic: number;
  comment: string;
  time: number;
}
interface InTerminal {
  account: { login: number; server: string; name?: string; currency?: string; company?: string;
    leverage?: number; so_mode?: number; so_level?: number; so_call?: number; margin_mode?: number } | null;
  terminal: { id: string; path: string; running: boolean; connected: boolean; trade_allowed: boolean };
  live?: {
    balance: number;
    equity: number;
    profit: number;
    margin: number;
    margin_level: number;
    positions: InPosition[];
    orders_count: number;
    orders?: InOrder[];
    symbols?: SymInfo[];
  };
  charts?: { profile?: string; list: InChart[] };
  csv?: Array<{ file: string; header: string; lines: string[] }>; // v57 (Reporter 32): EA ki apni CSV ki nayi lines
  events?: Array<{ ts: number; ea?: string; magic?: number; sym?: string; kind?: string; cycle?: number; text: string; f?: string }>; // v61 (Reporter 34): EA ki ghatnayein (NainaEvents.mqh)
  deals?: InDeal[];
  logs?: Array<{ src: "experts" | "journal"; ts: number; line: string }>;
  presets?: Array<{ name: string; content: string }>;
}
interface IngestBody {
  v: number;
  batch?: string; // har bheje gaye batch ki pehchaan — retry mein dobara aaye to dobara na gina jaaye
  reporter: { id: string; host: string; version: number };
  terminals: InTerminal[];
  bound?: number[]; // v53 (Reporter 30): is login mein chune hue MT5 account — jo isme nahi, wo app se hat jaayenge
}

interface Alert {
  id: number;
  ts: number;
  account: string;
  kind: string;
  text: string; // bolne aur notification ke liye
  detail?: string;
}

type Row = Record<string, string | number | null>;

// Likhit (text) Gemini models — ek ki muft had khatam ho to agla (har model ki had alag)
const TEXT_LADDER = ["gemini-flash-latest", "gemini-flash-lite-latest", "gemini-3.5-flash", "gemini-3.5-flash-lite"]; // v62: 3.6-flash-lite hata (404)
const LIVE_MODELS = ["gemini-3.8-live", "gemini-3.1-flash-live-preview", "gemini-2.5-flash-native-audio-preview-12-2025"];

// Naina ka apna "istemaal guide" — sirf client ke kaam ki baatein (andar ki banawat bilkul nahi)
const APP_HELP = [
  "## APNE APP KI JAANKARI (client ko istemaal aur settings samjhane ke liye — sirf yahi batao)",
  "Tabs: Live (har account ki floating, equity, balance, khuli trades, MT5/Broker/AutoTrading ka haal), Alerts (saare alert aur khabrein; upar filter), Report (din chun kar saar; 'Trades ki list'), Baat-cheet (likh kar ya 🎤 se baat), Settings, Jodna (naya VPS/account jodna). Windows par baayein Naina ka gola, daayein upar baat-cheet aur neeche report (Live accounts, Aaj ka saar, Alerts) — baaki tabs neeche ki patti se, '✕ Wapas' se band.",
  "Baat karna: 'Naina' bol kar sawal poochho; baat chalti rahe to naam ki zaroorat nahi; Naina ke jawab ke baad kuch der (Settings → 'Naam ke bina baat kitni der': 20 sec / 30 sec / 1 min / 2 min, pehle se 30 sec). Naina bol rahi ho to mic ke daayein chhota '■ STOP' — dabaate hi chup ho kar 'Ji, boliye' kehti hai aur bina naam sunti hai chup rahe to phir 'Naina' bolna hoga. 🎤 dabakar bhi seedhi baat. Naina bol rahi ho aur aap bol do to woh chup hokar sunti hai. '✋ Chup karo' (Esc) se rok sakte ho. Browser mein pehli baar page par ek click se awaaz chalu hoti hai.",
  "Upar ke button: 👂 = 'Naina' naam se sunna chalu / 🔇 Mute = mic band, sirf alert (F4 bhi). 🔊 Awaaz / 🔕 Meeting = alert bol kar ya sirf notification.",
  "Settings → 'Is device par alert': Awaaz + notification ya Sirf notification (meeting); alert ki awaaz chunna, raftaar, '▶ Awaaz suno'. 'Floating ki had': sab accounts ki had (minus mein, jaise -200) aur har account ka naam aur alag had. 'Kis par alert aaye': trade lagi, trade kati, error, floating had paar, MT5 band/data ruka/connection/AutoTrading, log mein khaas shabd (jaise NEW CYCLE); ek hi error kitne second mein ek baar, ek saath kitni trades = ek alert, kitne minute data na aaye to alert, log khamosh. 'Strategy ke naam': magic=naam (jaise 778101=PPLE). 'Data': kachcha data kitne din rakhna (saar aur trades hamesha rehte hain). Badalne ke baad 'Settings save karo'. 'Strategy ki jaankari': EA ki SSD/guide/.set file daalo — Naina padh kar jawab deti hai.",
  "Jodna: VPS par MT5 chalu rakho, Naina Reporter app chalao, usme apna wahi username (email) aur password daal kar Login — ghadi ke paas hara icon, kuch second mein account Live mein. Doosre phone/computer par bhi yahi username-password. Username-password jinhone aapko yeh app diya unse milta hai; password bhool jaayein to wahi naya denge.",
  "Settings → 'Awaaz pehchaan': Naina baat-cheet se khud awaaz pehchaanti hai — sabse pehli awaaz malik (kul 3 malik tak), malik jinse baat karne kahe woh mehmaan; kisi ko naam se bulati hai. '🔒 Awaaz-lock' chalu = Naina sirf malik se aur jinse malik ne 'inse baat karo' kaha unse baat karti hai (mehmaan ki ijazat 30 minute tak), baaki awaaz par chup; band = sabse baat. Galat pehchaan ho to list mein 'Hatao' dabao, Naina phir se seekh legi. Alerts har haal mein bole jaate hain.",
  "Khabrein: din mein pehli baar app khulne par aaj ki trading wali headlines (Bharat ka bazaar, sona, dollar, pound, euro, aaj ke aankde samay ke saath — idhar-udhar ki khabar nahi); din bhar nayi badi khabar ya aankda aaye to Naina batati hai; kisi khabar ka detail ya koi bhi taaza baat poochh sakte ho.",
  "Settings → 'Apne EA ki files': apne EA ki .set file, source code (.mq5/.mqh) ya guide/SSD (.txt/.md) daal sakte hain — Naina inse EA ko aur bariki se samajhti hai (har setting ka matlab, EA kis tarah ka hai, kahan gadbad hai). Kuch na daalein tab bhi Naina chart ki setting aur trades se samajhti hai. .ex5 (compile ki hui file) nahi padhi ja sakti; PDF/Word ho to .txt mein save karke daalein. Ye files sirf isi client ke liye hain, kisi aur ko nahi dikhti.",
  ".set file: 'set file bana do' kaho — Naina chat mein file deti hai ('Copy' / '.set file save karo'); user khud MT5 mein lagata hai. Alerts English mein bole jaate hain, baat-cheet usi bhasha mein jo chal rahi ho.",
].join("\n");

/** Awaaz se ".set file" maangna (Hindi/English/Hinglish) */
const SETFILE_RE = /(set\s*-?\s*file|सेट\s*फ\u093C?ाइल|\.set\b)/i;
const HUB_RE = /^[A-Za-z0-9_-]{12,64}$/;

export class MonitorHub extends Agent<Env> {
  // Hum Agents SDK ka apna state-sync use nahi karte; apni JSON messages bhejte hain.
  shouldSendProtocolMessages(_c: Connection, _ctx: ConnectionContext): boolean {
    return false;
  }

  async onStart() {
    this.sql`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)`;
    this.sql`CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, login INTEGER, server TEXT, name TEXT, currency TEXT, company TEXT,
      terminal_id TEXT, reporter TEXT, host TEXT, last_seen INTEGER, last_log INTEGER,
      running INTEGER, connected INTEGER, trade_allowed INTEGER,
      balance REAL, equity REAL, floating REAL, margin REAL, margin_level REAL,
      positions TEXT, orders_count INTEGER, float_alerted INTEGER DEFAULT 0, down_alerted INTEGER DEFAULT 0,
      silence_alerted INTEGER DEFAULT 0, conn_alerted INTEGER DEFAULT 0, algo_alerted INTEGER DEFAULT 0)`;
    this.sql`CREATE TABLE IF NOT EXISTS trades (
      account TEXT, ticket INTEGER, ts INTEGER, day TEXT, symbol TEXT, side TEXT, entry TEXT,
      volume REAL, price REAL, profit REAL, swap REAL, commission REAL, magic INTEGER, comment TEXT,
      position_id INTEGER, PRIMARY KEY (account, ticket))`;
    this.sql`CREATE INDEX IF NOT EXISTS trades_day ON trades(day)`;
    // v51: samay / position / EA ke index — poori table padhe bina sahi lines (Cloudflare "rows read" bachat)
    this.sql`CREATE INDEX IF NOT EXISTS trades_ts ON trades(ts)`;
    this.sql`CREATE INDEX IF NOT EXISTS trades_pos ON trades(account, position_id)`;
    this.sql`CREATE INDEX IF NOT EXISTS trades_ems ON trades(account, magic, symbol, ts)`;
    this.sql`CREATE INDEX IF NOT EXISTS trades_acc_day ON trades(account, day, ts)`; // v64: ek account ki ek din ki trades (Aaj ka saar) — poori 7 din ki nahi
    this.sql`CREATE TABLE IF NOT EXISTS floats (account TEXT, ts INTEGER, day TEXT, floating REAL, equity REAL, balance REAL)`;
    // v64: floats ka ek hi index (account, din, samay) — "Aaj ka saar" sirf us account ke aaj ke floats padhe (pehle poore 7 din padhta tha).
    // Purane do index hataye taaki har nayi float line par likhna (rows written) utna hi rahe. Din ki safai (din mein ek baar) bina index ke.
    this.sql`CREATE INDEX IF NOT EXISTS floats_ad_ts ON floats(account, day, ts)`;
    this.sql`DROP INDEX IF EXISTS floats_acc_ts`;
    this.sql`DROP INDEX IF EXISTS floats_day`;
    this.sql`CREATE TABLE IF NOT EXISTS logs (id INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT, ts INTEGER, day TEXT, src TEXT, line TEXT)`;
    this.sql`CREATE INDEX IF NOT EXISTS logs_day ON logs(day)`;
    this.sql`CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, day TEXT, account TEXT, kind TEXT, akey TEXT, text TEXT, detail TEXT)`;
    this.sql`CREATE INDEX IF NOT EXISTS alerts_day ON alerts(day)`;
    this.sql`CREATE TABLE IF NOT EXISTS summaries (day TEXT, account TEXT, data TEXT, PRIMARY KEY (day, account))`;
    this.sql`CREATE TABLE IF NOT EXISTS presets (account TEXT, name TEXT, content TEXT, ts INTEGER, PRIMARY KEY (account, name))`;
    this.sql`CREATE TABLE IF NOT EXISTS docs (name TEXT PRIMARY KEY, text TEXT, ts INTEGER)`;
    this.sql`CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, role TEXT, text TEXT, model TEXT, lang TEXT)`;
    try {
      this.sql`ALTER TABLE chat ADD COLUMN lang TEXT`; // v2 se aaye database ke liye
    } catch {
      /* column pehle se hai */
    }

    // v30: stop-out/sehat/broker/EA ki jaanch ke liye
    for (const q of [
      "ALTER TABLE accounts ADD COLUMN ext TEXT",
      "ALTER TABLE accounts ADD COLUMN so_stage INTEGER DEFAULT 0",
      "ALTER TABLE accounts ADD COLUMN health_alerted INTEGER DEFAULT 0",
      "ALTER TABLE trades ADD COLUMN req_price REAL",
      "ALTER TABLE trades ADD COLUMN order_type INTEGER",
      "ALTER TABLE accounts ADD COLUMN rver INTEGER DEFAULT 0", // v51: Reporter ka version (29+ = khuli line wala)
    ]) { try { this.ctx.storage.sql.exec(q); } catch { /* column pehle se hai */ } }
    this.sql`CREATE TABLE IF NOT EXISTS charts (account TEXT, file TEXT, symbol TEXT, expert TEXT, period TEXT, inputs TEXT, mtime INTEGER, ts INTEGER, PRIMARY KEY (account, file))`;
    this.sql`CREATE TABLE IF NOT EXISTS spread_hour (account TEXT, symbol TEXT, hour INTEGER, n INTEGER, sum REAL, max INTEGER, PRIMARY KEY (account, symbol, hour))`;
    this.sql`CREATE TABLE IF NOT EXISTS broker_events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, account TEXT, symbol TEXT, kind TEXT, value REAL, detail TEXT)`;
    this.sql`CREATE INDEX IF NOT EXISTS broker_events_ts ON broker_events(ts)`;
    this.sql`CREATE TABLE IF NOT EXISTS prices (sym TEXT, minute INTEGER, bid REAL, PRIMARY KEY (sym, minute))`;
    this.sql`CREATE TABLE IF NOT EXISTS econ_moves (title TEXT, ts INTEGER, sym TEXT, points REAL, PRIMARY KEY (title, ts, sym))`;
    this.sql`CREATE TABLE IF NOT EXISTS csv_chunks (id INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT, file TEXT, ts INTEGER, header TEXT, lines TEXT)`; // v57: ek bhejne ki saari lines ek row mein (Cloudflare bachat)
    this.sql`CREATE INDEX IF NOT EXISTS csv_ts ON csv_chunks(ts)`;
    // v61: EA ki apni ghatnayein (EA khud batata hai kya kiya aur kyun) — dobara aaye to ek hi baar
    this.sql`CREATE TABLE IF NOT EXISTS ea_events (id INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT, ts INTEGER, ea TEXT, magic INTEGER, sym TEXT, kind TEXT, cycle INTEGER, text TEXT, f TEXT, UNIQUE (account, ts, magic, kind, text))`;
    this.sql`CREATE INDEX IF NOT EXISTS ea_events_ts ON ea_events(ts)`;
    this.sql`CREATE INDEX IF NOT EXISTS ea_events_cyc ON ea_events(cycle)`;
    this.sql`CREATE TABLE IF NOT EXISTS ea_files (account TEXT, name TEXT, kind TEXT, text TEXT, ts INTEGER, PRIMARY KEY (account, name))`; // v56: sirf andar ke kaam ke liye — kabhi dikhaya nahi jaata

    // v51: timer kam (har timer bhi Cloudflare request ginta hai). Trade/khatra ke alert Reporter se turant aate hain.
    const want: Record<string, number> = { minuteCheck: 300, dailyCheck: 3600, newsCheck: 900, calCheck: 300 };
    try {
      for (const sc of (await this.listSchedules()) as Array<{ id: string; callback: string; type: string; intervalSeconds?: number }>) {
        if (sc.type === "interval" && want[sc.callback] && sc.intervalSeconds !== want[sc.callback]) await this.cancelSchedule(sc.id); // purana (60/120/600/900 sec) hatao
      }
    } catch (e) { console.log("schedule cleanup", String(e)); }
    // Har 5 min: data ruka / MT5 band / EA ki nigrani. Har ghante: din badla ho to saar + safai.
    await this.scheduleEvery(want.minuteCheck, "minuteCheck");
    await this.scheduleEvery(want.dailyCheck, "dailyCheck");
    // Har 15 min: nayi badi khabar / aankda (sirf jab koi app khuli ho)
    await this.scheduleEvery(want.newsCheck, "newsCheck");
    // Har 5 min: aankde (CPI, NFP…) ka asli number aaya to
    await this.scheduleEvery(want.calCheck, "calCheck");
  }

  // ---------- Chhote madadgar ----------
  private settings(): Settings {
    const r = this.sql<{ v: string }>`SELECT v FROM kv WHERE k = 'settings'`;
    if (!r.length) return { ...DEFAULT_SETTINGS };
    try {
      return { ...DEFAULT_SETTINGS, ...(JSON.parse(r[0].v) as Partial<Settings>) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }
  private kvGet(k: string): string | null {
    const r = this.sql<{ v: string }>`SELECT v FROM kv WHERE k = ${k}`;
    return r.length ? r[0].v : null;
  }
  private kvSet(k: string, v: string) {
    this.sql`INSERT INTO kv (k, v) VALUES (${k}, ${v}) ON CONFLICT(k) DO UPDATE SET v = excluded.v`;
  }
  private dayOf(tsSec: number, s = this.settings()): string {
    return new Date((tsSec + s.tzOffsetMin * 60) * 1000).toISOString().slice(0, 10);
  }
  private accName(id: string, s = this.settings()): string {
    if (s.accountNames[id]) return s.accountNames[id];
    return id.split("@")[0];
  }
  // ---------- Admin ke tick (features) — is hub (client) ke liye ----------
  private planCache: { features: Record<string, boolean>; active: boolean; name: string; gkey: string; qkey: string; qmodel: string } | null = null; // v73: qkey = Groq backup ki chaabi (admin, sab clients ki ek)
  /** v62 (sirf test): DO kis Cloudflare data-center mein hai */
  private coloCache = "";
  private async coloCheck() {
    if (this.env.NAINA_STAGE !== "test" || this.coloCache) return;
    try { const t = await (await fetch("https://www.cloudflare.com/cdn-cgi/trace")).text(); this.coloCache = (t.match(/colo=(\w+)/) || [])[1] || "?"; } catch { this.coloCache = "?"; }
  }
  /** v61: kaunsa roop (Naina / Jarvis / Dukaan) */
  private skin(): Skin { return getSkin(this.env.NAINA_SKIN); }
  private plan() {
    if (!this.planCache) {
      let p: { features?: Record<string, unknown>; active?: boolean; name?: string; gkey?: string; qkey?: string; qmodel?: string } | null = null;
      try { p = JSON.parse(this.kvGet("plan") || "null"); } catch { /* */ }
      this.planCache = { features: skinFeatures(this.skin(), fullFeatures(p?.features)), active: p?.active !== false, name: String(p?.name || ""), gkey: String(p?.gkey || ""), qkey: String(p?.qkey || ""), qmodel: String(p?.qmodel || "") }; // v61: roop ke hisaab se
    }
    return this.planCache;
  }
  private setPlan(p: { features?: Record<string, unknown>; active?: boolean; name?: string; gkey?: string; qkey?: string; qmodel?: string }) {
    const next = { features: fullFeatures(p.features), active: p.active !== false, name: String(p.name || ""), gkey: String(p.gkey || ""), qkey: String(p.qkey || "").slice(0, 200), qmodel: String(p.qmodel || "").slice(0, 80) };
    this.kvSet("plan", JSON.stringify(next));
    this.planCache = { ...next, features: skinFeatures(this.skin(), next.features) }; // v61
    return this.planCache;
  }
  /** Feature chalu hai? (tick laga ho; purane / bina admin wale hub mein sab chalu) */
  private feat(k: string): boolean { return this.plan().features[k] !== false; }
  /** Is client ki apni Gemini key (admin ne di ho) — warna owner ki default key */
  private gkey(): string { if (!this.gemOn()) return ""; return this.plan().gkey || this.env.GEMINI_API_KEY || ""; }
  /** v49: admin ne "Gemini istemaal" band kiya ho to is client ka koi kaam Gemini tak nahi jaata */
  private gemOn(): boolean { return this.plan().features.n_gemini !== false; }
  /** Naina ka apna dimaag chale? (Auto mode chalu, ya Gemini band — tab to sirf yahi) */
  private autoOn(): boolean { return this.plan().features.n_auto !== false || !this.gemOn(); }
  /** askAi/geminiJson ke liye env jisme is client ki apni key lagi ho */
  private aiEnv(): Env {
    const test = this.env.NAINA_TEST === "1";
    // v73: Groq backup sirf jab Gemini chalu ho (admin ne "Gemini istemaal" band kiya to koi bahar ka AI nahi) aur chaabi lagi ho
    return { ...this.env, GEMINI_API_KEY: this.gkey(), GEMINI_BASE: test ? this.env.GEMINI_BASE : undefined,
      GROQ_API_KEY: this.gemOn() ? this.plan().qkey || "" : "", GROQ_MODEL: this.plan().qmodel || undefined, GROQ_BASE: test ? this.env.GROQ_BASE : undefined } as Env;
  } // v65: nakli Gemini/Groq sirf jaanch mein

  private send(c: Connection, msg: unknown) {
    try {
      c.send(JSON.stringify(msg));
    } catch {
      /* connection band ho gaya */
    }
  }
  private all(msg: unknown) {
    const j = JSON.stringify(msg);
    for (const c of this.getConnections()) if (!this.isRep(c)) { try { c.send(j); } catch { /* */ } } // v51: Reporter ki line par app ke sandesh nahi
  }
  // ---------- v51: Reporter ki khuli line (WebSocket) ----------
  getConnectionTags(_c: Connection, ctx: ConnectionContext): string[] {
    return ctx.request.headers.get("x-naina-role") === "reporter" ? ["reporter"] : ["app"];
  }
  private isRep(c: Connection): boolean { return (c.state as { role?: string } | null)?.role === "reporter"; }
  private appCount(exceptId = ""): number { let n = 0; for (const c of this.getConnections()) if (!this.isRep(c) && c.id !== exceptId) n++; return n; }
  private toReporters(msg: unknown) { const j = JSON.stringify(msg); for (const c of this.getConnections()) if (this.isRep(c)) { try { c.send(j); } catch { /* */ } } }
  /** Reporter ko hadein: inke paar hote hi woh turant bheje (margin, floating, log ke shabd, log khamoshi) */
  private reporterCfg() {
    const s = this.settings();
    const fl: Record<string, number> = {};
    for (const r of this.accountRows()) fl[String(r.id)] = Number(s.floatLimits[String(r.id)] ?? s.floatLimit) || 0;
    return { liveSec: 300, floatLimit: Number(s.floatLimit) || 0, floatLimits: fl, keywords: s.logKeywords, logSilenceMin: s.logSilenceMin,
      marginBands: [1000, 500, 300, 200, 150, 120, 100, 80, 60, 50], floatStepPct: 5, tzMin: Number(s.tzOffsetMin) || 330,
      moveSec: 15, movePct: 0.25, moveMin: 2 }; // v61: app khuli ho to floating itni hile (balance ka 0.25% ya $2) to 15 sec mein taaza
  }
  /** v61: Reporter: "kuch nahi badla" — sirf memory mein samay aage (database mein kuch nahi likha) */
  private still(accs: unknown): number {
    if (!Array.isArray(accs)) return 0;
    const now = Math.floor(Date.now() / 1000);
    let n = 0;
    for (const a of accs.slice(0, 50)) {
      const id = String(a || "");
      const mem = this.accMem.get(id);
      const r = mem ? null : this.sql<Row>`SELECT * FROM accounts WHERE id = ${id}`[0];
      if (!mem && !r) continue;
      this.accMem.set(id, { ...(mem || r), last_seen: now });
      n++;
    }
    if (n) this.ingestCount++;
    return n;
  }
  private repState(rid: string): { up: boolean; ts: number } {
    try { return JSON.parse(this.kvGet("rws:" + rid) || "null") || { up: false, ts: 0 }; } catch { return { up: false, ts: 0 }; }
  }
  /** Reporter 29+: data band tabhi jab line kati ho (app band ho to baar-baar data aata hi nahi — wo theek hai) */
  private repSilent(r: Row, now: number, minSec: number): boolean {
    if (Number(r.rver || 0) < 29) return now - Number(r.last_seen || 0) > minSec;
    const st = this.repState(String(r.reporter || ""));
    return !st.up && now - st.ts > minSec;
  }

  private addAlert(account: string, kind: string, akey: string, text: string, detail = ""): Alert {
    const ts = Math.floor(Date.now() / 1000);
    // Admin ne is tarah ke alert ka tick hataya ho to alert banta hi nahi
    const fk = ({ open: "a_open", close: "a_close", error: "a_error", float: "a_float", mt5: "a_mt5", keyword: "a_keyword",
      stopout: "a_stopout", news_risk: "a_news", ea: "a_eaunusual", setdiff: "a_setdiff", health: "a_health", cycle: "a_cycle" } as Record<string, string>)[kind];
    if (fk && !this.feat(fk)) return { id: 0, ts, account, kind, text, detail };
    const day = this.dayOf(ts);
    this.sql`INSERT INTO alerts (ts, day, account, kind, akey, text, detail) VALUES (${ts}, ${day}, ${account}, ${kind}, ${akey}, ${text}, ${detail})`;
    this.sumTouch(account); // v64
    const id = this.sql<{ id: number }>`SELECT last_insert_rowid() AS id`[0].id;
    const a: Alert = { id, ts, account, kind, text, detail };
    this.all({ t: "alert", alert: a, quiet: !this.feat("a_voice") }); // quiet = sirf notification, bolna nahi
    return a;
  }

  /** v53: account app se hatao (live hissa). Purane dinon ka saar (report) rehta hai; trades 7 din mein apne aap mitengi */
  private removeAccount(id: string) {
    this.sql`DELETE FROM accounts WHERE id = ${id}`;
    this.accMem.delete(id); this.accSaved.delete(id); this.fWin.delete(id); this.vocCache = null;
    this.cycCache = null; this.cycBase = null; // EA ki nigrani se bhi bahar
    this.cycBaseDrop(); this.sumReset(); // v64
    this.all({ t: "account_removed", id });
  }
  // v51: account ki live halat har 10 sec MEMORY mein; database mein 5 min mein ek baar (ya badi badli par) — likhna kam
  private accMem = new Map<string, Row>();
  private accSaved = new Map<string, number>();
  private withMem(r: Row): Row { const m = this.accMem.get(String(r.id)); return m ? { ...r, ...m } : r; }
  private accRow(id: string): Row | undefined { const r = this.sql<Row>`SELECT * FROM accounts WHERE id = ${id}`[0]; return r ? this.withMem(r) : undefined; }
  private accountRows(): Row[] {
    return this.sql<Row>`SELECT * FROM accounts ORDER BY id`.map((r) => this.withMem(r));
  }
  private accountView(r: Row) {
    const s = this.settings();
    const id = String(r.id);
    return {
      id,
      name: this.accName(id, s),
      login: r.login,
      server: r.server,
      company: r.company,
      currency: r.currency,
      host: r.host,
      lastSeen: r.last_seen,
      running: !!r.running,
      connected: !!r.connected,
      tradeAllowed: !!r.trade_allowed,
      balance: r.balance,
      equity: r.equity,
      floating: r.floating,
      margin: r.margin,
      marginLevel: r.margin_level,
      ordersCount: r.orders_count,
      positions: r.positions ? JSON.parse(String(r.positions)) : [],
      floatLimit: s.floatLimits[id] ?? s.floatLimit,
      ...this.riskView(r, s),
    };
  }

  // ---------- HTTP: reporter ka data ----------
  async onRequest(request: Request): Promise<Response> {
    const url = new URL(request.url);
    // Admin panel ne tick badle / client band-chalu kiya (sirf andar se aata hai — bahar se /agents/ band hai)
    if (request.method === "POST" && url.pathname.endsWith("/plan")) {
      let p: { features?: Record<string, unknown>; active?: boolean; name?: string };
      try { p = (await request.json()) as typeof p; } catch { return Response.json({ ok: false }, { status: 400 }); }
      const next = this.setPlan(p);
      for (const c of this.getConnections()) {
        if (!next.active) { this.send(c, { t: "blocked" }); try { c.close(4003, "band"); } catch { /* */ } }
        else this.sendSnapshot(c); // naye tick ke hisaab se app turant badle
      }
      return Response.json({ ok: true });
    }
    // Admin panel: is client ke sawal-jawab ki jaanch (30 din) — sirf andar se
    // v50: Terms & Conditions ki sehmati (sirf worker se aata hai — /api/terms)
    if (url.pathname.endsWith("/terms")) {
      let log: Array<{ v: number; at: number; ts: number; device: string }>;
      try { log = JSON.parse(this.kvGet("terms_log") || "[]"); } catch { log = []; }
      if (request.method === "POST") {
        let b: { v?: unknown; at?: unknown; device?: unknown } = {};
        try { b = (await request.json()) as typeof b; } catch { /* */ }
        log.push({ v: Math.floor(Number(b.v) || 0), at: Math.floor(Number(b.at) || 0), ts: Date.now(), device: String(b.device || "").slice(0, 20) });
        this.kvSet("terms_log", JSON.stringify(log.slice(-200)));
        return Response.json({ ok: true });
      }
      return Response.json({ ok: true, agreed: log.length > 0, at: log.length ? log[0].ts : 0 });
    }
    // v60: sirf jaanch ke raaste (live mein NAINA_TEST hota hi nahi — band)
    if (this.env.NAINA_TEST === "1" && url.pathname.endsWith("/__t_daily")) {
      await this.dailyCheck();
      return Response.json({ ok: true, summaries: this.sql<Row>`SELECT day, account, data FROM summaries ORDER BY day`, trades: this.sql<Row>`SELECT COUNT(*) AS n FROM trades`[0],
        alerts: this.sql<Row>`SELECT kind, akey, text FROM alerts ORDER BY id`, acc: this.sql<Row>`SELECT id, rver, last_seen, balance FROM accounts`,
        floats: this.sql<Row>`SELECT * FROM floats`, logs: this.sql<Row>`SELECT line FROM logs`, schedules: await this.listSchedules(),
        kv: this.sql<Row>`SELECT k, v FROM kv WHERE k IN ('sum_day','sum_redo') OR k LIKE 'rws:%'` });
    }
    if (this.env.NAINA_TEST === "1" && url.pathname.endsWith("/__t_age")) { // data ko N second purana dikhao
      const sec = Number(url.searchParams.get("sec") || 0);
      this.sql`UPDATE accounts SET last_seen = last_seen - ${sec}`;
      for (const [k, v] of this.accMem) this.accMem.set(k, { ...v, last_seen: Number(v.last_seen || 0) - sec });
      return Response.json({ ok: true });
    }
    if (request.method === "POST" && url.pathname.endsWith("/qa")) {
      const since = Date.now() - 30 * 86400 * 1000; // chat.ts milli-second mein
      const rows = this.sql<Row>`SELECT id, ts, role, text, model FROM chat WHERE ts >= ${since} ORDER BY id`.map((r) => ({
        id: Number(r.id), ts: Math.floor(Number(r.ts) / 1000), role: String(r.role), text: String(r.text || ""), model: r.model === null ? null : String(r.model),
      })) as ChatRow[];
      // v55: admin ne jo sawal hataye wo list mein nahi (client ki baat-cheet jaisi thi waisi rehti hai)
      const hid = this.qaHidden();
      const hset = new Set(hid.ids);
      const msOf = new Map(this.sql<Row>`SELECT id, ts FROM chat WHERE ts >= ${since}`.map((r) => [Number(r.id), Number(r.ts)])); // asli milli-second (second mein gol karne se usi second ka naya sawal chhup jaata tha)
      const vis = rows.filter((r) => !(r.role === "user" && (hset.has(r.id) || (msOf.get(r.id) ?? r.ts * 1000) <= hid.before)));
      const items = classifyChat(vis);
      rows.length = 0; rows.push(...vis);
      return Response.json({ items, total: rows.filter((r) => r.role === "user").length, secret: countSecret(rows) });
    }
    if (request.method === "POST" && url.pathname.endsWith("/history")) { // v56: Reporter v31 — purana hisaab / EA jaankari / bhav
      let b: Record<string, unknown> = {};
      try { b = (await request.json()) as Record<string, unknown>; } catch { return Response.json({ ok: false, error: "json" }, { status: 400 }); }
      return Response.json(this.importHistory(b as Parameters<MonitorHub["importHistory"]>[0]));
    }
    if (request.method === "POST" && url.pathname.endsWith("/qa-hide")) { // v55: admin panel se sawal hatao
      let b: { ids?: unknown; all?: unknown } = {};
      try { b = (await request.json()) as typeof b; } catch { /* */ }
      const hid = this.qaHidden();
      const cut = Date.now() - 31 * 86400 * 1000;
      if (b.all) { hid.before = Date.now(); hid.ids = []; }
      else if (Array.isArray(b.ids)) {
        const add = b.ids.map((x) => Math.trunc(Number(x))).filter((x) => x > 0);
        const keep = new Set<number>(hid.ids); for (const x of add) keep.add(x);
        // 30 din se purane sawal waise bhi list mein nahi aate — unki pehchaan rakhne ki zaroorat nahi
        const old = new Set(this.sql<{ id: number }>`SELECT id FROM chat WHERE ts < ${cut}`.map((r) => Number(r.id)));
        hid.ids = [...keep].filter((x) => !old.has(x)).slice(-20000);
      }
      if (hid.before && hid.before < cut) hid.before = 0;
      this.kvSet("qa_hidden", JSON.stringify(hid));
      return Response.json({ ok: true });
    }
    // Pehli baar admin banate waqt pehchaan: is hub par asli data hai? (sirf andar se)
    if (request.method === "POST" && url.pathname.endsWith("/owner-check")) {
      // Asli istemaal ka koi bhi nishaan: account, trade, baat-cheet, alert, file ya saar (Reporter na laga ho tab bhi baat-cheet hoti hai)
      const n = Number(this.sql<{ n: number }>`SELECT (SELECT COUNT(*) FROM accounts) + (SELECT COUNT(*) FROM trades) + (SELECT COUNT(*) FROM chat)
        + (SELECT COUNT(*) FROM alerts) + (SELECT COUNT(*) FROM docs) + (SELECT COUNT(*) FROM summaries) + (SELECT COUNT(*) FROM presets) AS n`[0]?.n || 0);
      return Response.json({ has: n > 0 });
    }
    if (request.method === "POST" && url.pathname.endsWith("/ingest")) {
      let body: IngestBody;
      try {
        body = (await request.json()) as IngestBody;
      } catch {
        return Response.json({ ok: false, error: "galat JSON" }, { status: 400 });
      }
      if (!body || !Array.isArray(body.terminals)) return Response.json({ ok: false, error: "terminals nahi mile" }, { status: 400 });
      const res = this.acceptIngest(body);
      return Response.json(res, { status: res.ok ? 200 : 400 });
    }
    return new Response("Not found", { status: 404 });
  }

  /** HTTP ya Reporter ki line — dono ka ek hi rasta (batch dobara aaye to dobara na gino) */
  private acceptIngest(body: IngestBody): Record<string, unknown> & { ok: boolean } {
    if (!body || !Array.isArray(body.terminals)) return { ok: false, error: "terminals nahi mile" };
    if (body.batch) {
      const key = `batches:${body.reporter?.id || ""}`;
      const seen = JSON.parse(this.kvGet(key) || "[]") as string[];
      if (seen.includes(body.batch)) return { ok: true, version: VERSION, duplicate: true, accepted: 0 };
      seen.push(body.batch);
      this.kvSet(key, JSON.stringify(seen.slice(-50)));
    }
    const res = this.ingest(body);
    this.ingestCount++; // v58: Naina ne taaza data maanga tha — pahuncha?
    return { ok: true, version: VERSION, ...res };
  }

  // ---------- v58: Naina khud Reporter se taaza data maange ----------
  private ingestCount = 0;
  private lastAskAt = 0; // v59: peeche se data maangne ka aakhri samay (minute mein ek baar)
  private repLineUp(): boolean { for (const c of this.getConnections()) if (this.isRep(c)) return true; return false; }
  /** Sabse purana account-data kitne second pehle ka (MT5 band wale chhod kar) */
  private dataAgeSec(): number | null {
    const now = Math.floor(Date.now() / 1000);
    const rows = this.accountRows().filter((r) => Number(r.running) === 1);
    if (!rows.length) return null;
    return Math.max(0, now - Math.min(...rows.map((r) => Number(r.last_seen) || 0)));
  }
  /** Data purana ho aur Reporter juda ho to "abhi bhejo" — aane tak (waitMs tak) ruko */
  private async freshen(maxAgeSec: number, waitMs: number): Promise<{ taaza: boolean; umrSecond: number | null; reporterJuda: boolean; maanga: boolean }> {
    const line = this.repLineUp();
    let age = this.dataAgeSec();
    if (age !== null && age <= maxAgeSec) return { taaza: true, umrSecond: age, reporterJuda: line, maanga: false };
    if (!line) return { taaza: false, umrSecond: age, reporterJuda: false, maanga: false };
    const before = this.ingestCount;
    this.toReporters({ t: "send_now" });
    for (let t = 0; t < waitMs; t += 400) {
      await new Promise((r) => setTimeout(r, 400));
      if (this.ingestCount > before) break;
    }
    age = this.dataAgeSec();
    return { taaza: this.ingestCount > before, umrSecond: age, reporterJuda: true, maanga: true };
  }

  private ingest(body: IngestBody) {
    const s = this.settings();
    const now = Math.floor(Date.now() / 1000);
    let accepted = 0;
    for (const t of body.terminals) {
      if (!t.account || !t.account.login) {
        // MT5 band hai ya account nahi mila — sirf terminal ki haalat yaad rakho
        this.terminalDown(t, body, now, s);
        continue;
      }
      const id = `${t.account.login}@${t.account.server}`;
      const prev = this.accRow(id);
      const live = t.live;
      const positions = live ? JSON.stringify(live.positions || []) : prev?.positions ?? "[]";
      // v51: database mein tabhi likho jab naya account ho, 1 min ho gaya ho, ya kuch bada badla (purana Reporter har 5 sec bhejta hai) (MT5 chalu/band, judaav, AutoTrading, khuli trades ki ginti)
      const dbHas = !!this.sql<{ x: number }>`SELECT 1 AS x FROM accounts WHERE id = ${id}`.length;
      const posCount = (v: unknown) => { try { return (JSON.parse(String(v || "[]")) as unknown[]).length; } catch { return -1; } };
      const bigChange = !prev || Number(prev.running) !== (t.terminal.running ? 1 : 0) || Number(prev.connected) !== (t.terminal.connected ? 1 : 0)
        || Number(prev.trade_allowed) !== (t.terminal.trade_allowed ? 1 : 0) || posCount(prev.positions) !== posCount(positions);
      const persist = !dbHas || bigChange || now - (this.accSaved.get(id) || 0) >= 60;
      const memRow: Row = {
        name: t.account.name ?? "", currency: t.account.currency ?? "", company: t.account.company ?? "", terminal_id: t.terminal.id,
        reporter: body.reporter.id, host: body.reporter.host, last_seen: now,
        running: t.terminal.running ? 1 : 0, connected: t.terminal.connected ? 1 : 0, trade_allowed: t.terminal.trade_allowed ? 1 : 0,
        balance: live?.balance ?? prev?.balance ?? 0, equity: live?.equity ?? prev?.equity ?? 0, floating: live?.profit ?? prev?.floating ?? 0,
        margin: live?.margin ?? prev?.margin ?? 0, margin_level: live?.margin_level ?? prev?.margin_level ?? 0, positions,
        orders_count: live?.orders_count ?? prev?.orders_count ?? 0, last_log: prev?.last_log ?? now,
      } as Row;
      if (persist) this.sql`INSERT INTO accounts (id, login, server, name, currency, company, terminal_id, reporter, host, last_seen, last_log,
          running, connected, trade_allowed, balance, equity, floating, margin, margin_level, positions, orders_count)
        VALUES (${id}, ${t.account.login}, ${t.account.server}, ${t.account.name ?? ""}, ${t.account.currency ?? ""}, ${t.account.company ?? ""},
          ${t.terminal.id}, ${body.reporter.id}, ${body.reporter.host}, ${now}, ${prev?.last_log ?? now},
          ${t.terminal.running ? 1 : 0}, ${t.terminal.connected ? 1 : 0}, ${t.terminal.trade_allowed ? 1 : 0},
          ${live?.balance ?? prev?.balance ?? 0}, ${live?.equity ?? prev?.equity ?? 0}, ${live?.profit ?? prev?.floating ?? 0},
          ${live?.margin ?? prev?.margin ?? 0}, ${live?.margin_level ?? prev?.margin_level ?? 0}, ${positions}, ${live?.orders_count ?? prev?.orders_count ?? 0})
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, currency = excluded.currency, company = excluded.company,
          terminal_id = excluded.terminal_id, reporter = excluded.reporter, host = excluded.host, last_seen = excluded.last_seen,
          running = excluded.running, connected = excluded.connected, trade_allowed = excluded.trade_allowed,
          balance = excluded.balance, equity = excluded.equity, floating = excluded.floating, margin = excluded.margin,
          margin_level = excluded.margin_level, positions = excluded.positions, orders_count = excluded.orders_count`;
      memRow.rver = Number(body.reporter?.version) || 0;
      if (persist) { this.sql`UPDATE accounts SET last_log = ${Number(memRow.last_log) || now}, rver = ${Number(memRow.rver)} WHERE id = ${id}`; this.accSaved.set(id, now); }
      this.accMem.set(id, memRow);

      // v30: stop-out ki had, pending orders, har pair (v26 Reporter) — purana Reporter ho to pehle wala rehta hai
      const prevExt = this.extOf(prev);
      if (live) {
        const ext: AccExt = {
          so_mode: Number(t.account.so_mode ?? prevExt.so_mode ?? 0), so_level: Number(t.account.so_level ?? prevExt.so_level ?? 0),
          so_call: Number(t.account.so_call ?? prevExt.so_call ?? 0), leverage: Number(t.account.leverage ?? prevExt.leverage ?? 0),
          margin_mode: Number(t.account.margin_mode ?? prevExt.margin_mode ?? -1),
          orders: Array.isArray(live.orders) ? live.orders.slice(0, 500) : prevExt.orders || [],
          symbols: Array.isArray(live.symbols) ? live.symbols.slice(0, 20) : prevExt.symbols || [],
          ts: now,
        };
        const extJ = JSON.stringify(ext);
        if (persist) this.sql`UPDATE accounts SET ext = ${extJ} WHERE id = ${id}`;
        memRow.ext = extJ; this.accMem.set(id, memRow);
        if (Array.isArray(live.symbols) && live.symbols.length) this.symbolTrack(id, live.symbols, prevExt, now);
      }
      if (t.charts && Array.isArray(t.charts.list)) this.chartsSave(id, t.charts.list, now);
      if (Array.isArray(t.csv) && this.feat("h_csv")) for (const c of t.csv.slice(0, 10)) { // v57: EA ki diary
        if (!c || !Array.isArray(c.lines) || !c.lines.length) continue;
        this.sql`INSERT INTO csv_chunks (account, file, ts, header, lines) VALUES (${id}, ${String(c.file || "").slice(0, 120)}, ${now}, ${String(c.header || "").slice(0, 2000)}, ${c.lines.slice(-4000).map((x) => String(x).slice(0, 800)).join("\n")})`;
      }

      if (Array.isArray(t.events) && t.events.length && this.feat("h_events")) this.eventsSave(id, t.events, now); // v61

      // Data wapas aaya to "data ruka" waala nishaan hatao
      if (prev && Number(prev.down_alerted)) {
        this.sql`UPDATE accounts SET down_alerted = 0 WHERE id = ${id}`;
        if (s.alertMt5) this.addAlert(id, "mt5", "back", `${this.accName(id, s)}: data is coming in again.`);
      }
      this.connectionChecks(id, t, prev, s);

      if (live) this.floatCheck(id, live.profit, s);
      const newDeals = t.deals?.length ? this.handleDeals(id, t.deals, s, live?.positions) : 0;
      const fm = (live as { float_min?: number; float_min_ts?: number } | undefined);
      if (live && fm && typeof fm.float_min === "number") { // Reporter 29: pichhle bhejne se ab tak ka SABSE KAM floating (Reporter ne har 2 sec dekha)
        const ft = Math.min(now, Math.floor(Number(fm.float_min_ts) || now));
        this.sql`INSERT INTO floats (account, ts, day, floating, equity, balance) VALUES (${id}, ${ft}, ${this.dayOf(ft, s)}, ${fm.float_min}, ${live.equity}, ${live.balance})`;
        this.fStatAdd(id, this.dayOf(ft, s), ft, Number(fm.float_min), Number(live.equity), Number(live.balance)); // v64
      } else if (live) this.floatTick(id, live, now, newDeals > 0, s);
      if (t.logs?.length) this.handleLogs(id, t.logs, s);
      // Reporter 29: log khamosh (Reporter ne computer par dekha) — purana minute wala tareeqa iske liye nahi chalta
      if ((t as { log_silent?: boolean }).log_silent && s.logSilenceMin > 0) {
        const r = this.sql<Row>`SELECT silence_alerted AS sa FROM accounts WHERE id = ${id}`[0];
        if (r && !Number(r.sa)) { this.sql`UPDATE accounts SET silence_alerted = 1 WHERE id = ${id}`; this.addAlert(id, "mt5", "log_silence", `${this.accName(id, s)}: the log has been quiet for ${s.logSilenceMin} minutes.`); }
      }
      try { this.riskCheck(id, s); } catch (e) { console.log("riskCheck", String(e)); }
      if (t.presets?.length) {
        for (const p of t.presets) {
          this.sql`INSERT INTO presets (account, name, content, ts) VALUES (${id}, ${p.name}, ${p.content}, ${now})
            ON CONFLICT(account, name) DO UPDATE SET content = excluded.content, ts = excluded.ts`;
        }
      }
      accepted++;
      const row = this.accRow(id);
      if (row && this.feat("live")) this.all({ t: "account", account: this.accountView(row) });
    }
    // v53: VPS ke Reporter se account hataya -> yahan se bhi hatao (sirf isi Reporter ke account; MT5 band hone par list mein rehta hai, nahi hatta)
    let removed = 0;
    const rid = String(body.reporter?.id || "");
    if (Array.isArray(body.bound) && rid) {
      const keep = new Set(body.bound.map((n) => String(Math.trunc(Number(n)))));
      for (const r of this.sql<{ id: string }>`SELECT id FROM accounts WHERE reporter = ${rid}`) {
        if (!keep.has(String(r.id).split("@")[0])) { this.removeAccount(String(r.id)); removed++; }
      }
    }
    this.localPushMaybe(); // v66: laptop ke Ollama ko taaza saar (2 min mein ek baar)
    return { accepted, removed };
  }

  /** MT5 band ho to: jis account ka yeh terminal tha, us par alert */
  private terminalDown(t: InTerminal, body: IngestBody, now: number, s: Settings) {
    const r = this.sql<Row>`SELECT * FROM accounts WHERE terminal_id = ${t.terminal.id} AND reporter = ${body.reporter.id}`[0];
    if (!r) return;
    const id = String(r.id);
    this.sql`UPDATE accounts SET running = ${t.terminal.running ? 1 : 0}, connected = 0, last_seen = ${now} WHERE id = ${id}`;
    const mem = this.accMem.get(id); // v51: memory wali halat bhi (warna purana "chalu" database ko dhak deta)
    if (mem) { mem.running = t.terminal.running ? 1 : 0; mem.connected = 0; mem.last_seen = now; }
    if (!t.terminal.running && !Number(r.down_alerted)) {
      this.sql`UPDATE accounts SET down_alerted = 1 WHERE id = ${id}`;
      if (s.alertMt5) this.addAlert(id, "mt5", "down", `Warning! ${this.accName(id, s)}: MT5 has stopped.`, t.terminal.path);
    }
    const row = this.accRow(id);
    if (row && this.feat("live")) this.all({ t: "account", account: this.accountView(row) });
  }

  /** Broker connection aur AutoTrading ki haalat badle to alert (har badlav par ek baar) */
  private connectionChecks(id: string, t: InTerminal, prev: Row | undefined, s: Settings) {
    if (!s.alertMt5) return;
    const name = this.accName(id, s);
    const connAlerted = Number(prev?.conn_alerted || 0);
    if (!t.terminal.connected && !connAlerted) {
      this.sql`UPDATE accounts SET conn_alerted = 1 WHERE id = ${id}`;
      this.addAlert(id, "mt5", "conn", `Warning! ${name}: MT5 lost its connection to the broker.`);
    } else if (t.terminal.connected && connAlerted) {
      this.sql`UPDATE accounts SET conn_alerted = 0 WHERE id = ${id}`;
      this.addAlert(id, "mt5", "conn_back", `${name}: the broker connection is back.`);
    }
    const algoAlerted = Number(prev?.algo_alerted || 0);
    if (!t.terminal.trade_allowed && !algoAlerted) {
      this.sql`UPDATE accounts SET algo_alerted = 1 WHERE id = ${id}`;
      this.addAlert(id, "mt5", "algo_off", `Warning! ${name}: AutoTrading is off in MT5, so the EAs can't place trades.`);
    } else if (t.terminal.trade_allowed && algoAlerted) {
      this.sql`UPDATE accounts SET algo_alerted = 0 WHERE id = ${id}`;
      this.addAlert(id, "mt5", "algo_on", `${name}: AutoTrading is on again.`);
    }
  }

  /** Floating had paar kare to ek baar alert; wapas had ke andar aaye tabhi dobara tayyar */
  private floatCheck(id: string, floating: number, s: Settings) {
    if (!s.alertFloat) return;
    const limit = s.floatLimits[id] ?? s.floatLimit;
    if (!limit) return;
    const r = this.sql<{ float_alerted: number }>`SELECT float_alerted FROM accounts WHERE id = ${id}`[0];
    const alerted = Number(r?.float_alerted || 0);
    if (floating <= limit && !alerted) {
      this.sql`UPDATE accounts SET float_alerted = 1 WHERE id = ${id}`;
      this.addAlert(id, "float", "limit", `Warning! ${this.accName(id, s)}: floating is ${fmtMoney(floating)}, past the limit of ${fmtMoney(limit)}.`);
    } else if (floating > limit && alerted) {
      this.sql`UPDATE accounts SET float_alerted = 0 WHERE id = ${id}`;
    }
  }

  private magicName(magic: number, s: Settings): string {
    return s.magicNames[String(magic)] || (magic ? `magic ${magic}` : "haath se");
  }

  /** v51: floating ka itihaas — har 10 sec nahi; 30 min (ya nayi trade aane par) ek line, us samay ka SABSE KAM floating (drawdown sahi rahe) */
  private fWin = new Map<string, { start: number; min: number; minTs: number; eq: number; bal: number }>();
  private floatTick(id: string, live: { profit: number; equity: number; balance: number }, now: number, flushNow: boolean, s: Settings) {
    let w = this.fWin.get(id);
    if (w && (flushNow || now - w.start >= 1800)) {
      this.sql`INSERT INTO floats (account, ts, day, floating, equity, balance) VALUES (${id}, ${w.minTs}, ${this.dayOf(w.minTs, s)}, ${w.min}, ${w.eq}, ${w.bal})`;
      this.fStatAdd(id, this.dayOf(w.minTs, s), w.minTs, Number(w.min), Number(w.eq), Number(w.bal)); // v64
      w = undefined;
    }
    const f = Number(live.profit) || 0;
    if (!w) w = { start: now, min: f, minTs: now, eq: Number(live.equity) || 0, bal: Number(live.balance) || 0 };
    else if (f < w.min) { w.min = f; w.minTs = now; w.eq = Number(live.equity) || 0; w.bal = Number(live.balance) || 0; }
    this.fWin.set(id, w);
  }
  private handleDeals(id: string, deals: InDeal[], s: Settings, livePos?: Array<{ ticket?: number; symbol?: string; magic?: number; volume?: number }>): number {
    const name = this.accName(id, s);
    const opens: InDeal[] = [];
    const closes: InDeal[] = [];
    const lateDays = new Set<string>();
    for (const d of deals) {
      if (d.type !== 0 && d.type !== 1) { // balance/credit — v56: kahani ke liye len-den yaad rakho
        if (d.type >= 2 && d.type <= 6) this.bopsAdd(id, [[d.time, d.type, Math.round(Number(d.profit) * 100) / 100, String(d.comment || "").slice(0, 40)]]);
        continue;
      }
      const exists = this.sql`SELECT 1 FROM trades WHERE account = ${id} AND ticket = ${d.ticket}`;
      if (exists.length) continue; // dobara aaya hua deal
      const side = d.type === 0 ? "Buy" : "Sell";
      const entry = d.entry === 0 ? "in" : d.entry === 1 ? "out" : d.entry === 2 ? "inout" : "out_by";
      this.sql`INSERT INTO trades (account, ticket, ts, day, symbol, side, entry, volume, price, profit, swap, commission, magic, comment, position_id, req_price, order_type)
        VALUES (${id}, ${d.ticket}, ${d.time}, ${this.dayOf(d.time, s)}, ${d.symbol}, ${side}, ${entry}, ${d.volume}, ${d.price},
          ${d.profit}, ${d.swap}, ${d.commission}, ${d.magic}, ${d.comment || ""}, ${d.position_id}, ${Number(d.req_price) || 0}, ${d.order_type ?? -1})`;
      this.dealsDirty = true;
      this.sumTouch(id); // v64
      const dday = this.dayOf(d.time, s);
      if (dday < this.dayOf(Math.floor(Date.now() / 1000), s)) lateDays.add(dday); // pichhle din ki der se aayi trade -> us din ka saar dobara
      if (entry === "in") opens.push(d);
      else closes.push(d);
    }
    if (lateDays.size) {
      this.cycBase = null; this.cycBaseDrop(); // v64: purane din ki trade aayi — cycles ka aadhar dobara banao
      let redo: string[] = []; try { redo = JSON.parse(this.kvGet("sum_redo") || "[]"); } catch { /* */ }
      this.kvSet("sum_redo", JSON.stringify([...new Set([...redo, ...lateDays])].slice(-20)));
    }
    // Lagi hui trades
    if (s.alertTradeOpen && opens.length) {
      if (opens.length > s.burstGroup) {
        const lots = opens.reduce((a, d) => a + d.volume, 0);
        this.addAlert(id, "open", "burst", `${name}: ${opens.length} new trades opened, ${round2(lots)} lot in total.`);
      } else {
        for (const d of opens) {
          // Deal mein side us order ki hai jisse trade khuli (Buy deal = Buy trade)
          const side = d.type === 0 ? "Buy" : "Sell";
          const tag = d.comment ? ` (${d.comment})` : "";
          this.addAlert(id, "open", "open", `${name}: new ${side} trade${tag} on ${d.symbol} at ${d.price}, lot ${d.volume}.`, this.magicName(d.magic, s));
        }
      }
    }
    // Kati hui trades
    if (s.alertTradeClose && closes.length) {
      const pl = (d: InDeal) => d.profit + d.swap + d.commission;
      if (closes.length > s.burstGroup) {
        const total = closes.reduce((a, d) => a + pl(d), 0);
        this.addAlert(id, "close", "burst", `${name}: ${closes.length} trades closed, ${fmtMoney(total)} in total.`);
      } else {
        for (const d of closes) {
          // Band karne wala deal ulta hota hai: Sell deal = Buy trade band hui
          const side = d.type === 1 ? "Buy" : "Sell";
          const tag = d.comment ? ` (${d.comment})` : "";
          // v51: partial close — position ka kuch lot abhi bhi khula
          const pv = this.sql<Row>`SELECT SUM(CASE WHEN entry = 'in' THEN volume ELSE 0 END) AS vin, SUM(CASE WHEN entry != 'in' THEN volume ELSE 0 END) AS vout FROM trades WHERE account = ${id} AND position_id = ${d.position_id}`[0];
          const vin = Number(pv?.vin) || 0, vout = Number(pv?.vout) || 0;
          const stillOpen = vin > 0 ? vout + 1e-9 < vin : !!(livePos || []).some((p) => Number(p.ticket) === Number(d.position_id));
          if (stillOpen) {
            const left = vin > 0 ? ` (${round2(vin - vout)} of ${round2(vin)} still open)` : " (rest still open)";
            this.addAlert(id, "close", "partial", `${name}: ${side} trade${tag} partially closed, lot ${d.volume}${left}, ${fmtMoney(pl(d))}.`, this.magicName(d.magic, s));
          } else this.addAlert(id, "close", "close", `${name}: ${side} trade${tag} closed, ${fmtMoney(pl(d))}, lot ${d.volume}.`, this.magicName(d.magic, s));
        }
      }
    }
    // v51: cycle band — is EA (magic) + pair ki koi trade khuli nahi bachi
    if (closes.length && Array.isArray(livePos) && this.feat("a_cycle") && s.alertCycle !== false) {
      const keys = new Map<string, InDeal>();
      for (const d of closes) keys.set(`${d.magic}|${d.symbol}`, d);
      for (const d of keys.values()) {
        if (livePos.some((p) => Number(p.magic) === Number(d.magic) && String(p.symbol) === String(d.symbol))) continue; // abhi bhi khuli — cycle chal rahi
        try {
          const nowS = Math.floor(Date.now() / 1000);
          const rows = this.sql<Row>`SELECT * FROM trades WHERE account = ${id} AND magic = ${d.magic} AND symbol = ${d.symbol} AND ts >= ${nowS - KEEP_DAYS * 86400} ORDER BY ts` as unknown as DealRow[];
          const cs = computeCycles(rows, (t) => this.dayOf(t, s), (m) => this.magicName(m, s), nowS).filter((c) => c.end !== null);
          const c = cs[cs.length - 1];
          if (!c || nowS - (c.end as number) > 3600) continue;
          const mins = Math.max(1, Math.round(c.minutes));
          const dur = durWords(mins); // v73: "2 hours 5 minutes" (awaaz mein "2h 5m" ajeeb lagta tha)
          this.addAlert(id, "cycle", `${d.magic}|${d.symbol}`, `${name}: ${c.ea} ${c.symbol} cycle finished, ${fmtMoney(c.pnl)}. ${c.entries} step${c.entries === 1 ? "" : "s"} in ${dur}, biggest lot ${c.biggestLot}${c.partial ? " (start data missing)" : ""}.`, c.ea);
        } catch (e) { console.log("cycleAlert", String(e)); }
      }
    }
    return opens.length + closes.length;
  }

  private handleLogs(id: string, logs: NonNullable<InTerminal["logs"]>, s: Settings) {
    const name = this.accName(id, s);
    let last = 0;
    const now = Math.floor(Date.now() / 1000);
    for (const l of logs) {
      const ts = l.ts || now;
      last = Math.max(last, ts);
      const err = detectError(l.line);
      const kw = s.logKeywords.length ? s.logKeywords.find((k) => k && l.line.toUpperCase().includes(k.toUpperCase())) : undefined;
      // v51: sirf kaam ki lines jama (error / khaas shabd) — baaki log MT5 mein hai hi
      if (err || kw) { this.sql`INSERT INTO logs (account, ts, day, src, line) VALUES (${id}, ${ts}, ${this.dayOf(ts, s)}, ${l.src}, ${l.line})`; this.sumTouch(id); } // v64
      if (err) this.errorAlert(id, name, err.key, err.meaning, l.line, s);
      if (kw && s.alertKeyword) this.addAlert(id, "keyword", kw, `${name}: the log says "${kw}".`, l.line.slice(0, 300));
    }
    if (last) {
      const m = this.accMem.get(id); if (m) m.last_log = last; // v51: memory mein (har baar database nahi)
      const r = this.sql<Row>`SELECT silence_alerted AS sa FROM accounts WHERE id = ${id}`[0];
      if (r && Number(r.sa)) this.sql`UPDATE accounts SET last_log = ${last}, silence_alerted = 0 WHERE id = ${id}`;
    }
  }

  /** Ek hi error baar baar aaye to errRepeatSec mein ek baar bolo, ginti ke saath */
  private errorAlert(id: string, name: string, key: string, meaning: string, line: string, s: Settings) {
    if (!s.alertError) return;
    const now = Math.floor(Date.now() / 1000);
    const k = `err:${id}:${key}`;
    const st = JSON.parse(this.kvGet(k) || '{"last":0,"skipped":0}') as { last: number; skipped: number };
    if (now - st.last < s.errRepeatSec) {
      st.skipped++;
      this.kvSet(k, JSON.stringify(st));
      return;
    }
    const extra = st.skipped > 0 ? ` (${st.skipped + 1} times in the last ${Math.max(1, Math.round((now - st.last) / 60))} minutes)` : "";
    const code = /^\d{5}$/.test(key) ? ` ${key}` : "";
    this.addAlert(id, "error", key, `Warning! ${name}: error${code}, ${meaning}${extra}`, line.slice(0, 400));
    this.kvSet(k, JSON.stringify({ last: now, skipped: 0 }));
  }

  // ---------- Har minute: data ruka / log khamosh ----------
  async minuteCheck() {
    const s = this.settings();
    const now = Math.floor(Date.now() / 1000);
    if (s.alertMt5) for (const r of this.accountRows()) {
      const id = String(r.id);
      const name = this.accName(id, s);
      if (!Number(r.down_alerted) && this.repSilent(r, now, s.silentMin * 60)) {
        this.sql`UPDATE accounts SET down_alerted = 1 WHERE id = ${id}`;
        this.addAlert(id, "mt5", "silent", `Warning! ${name}: no data for ${s.silentMin} minutes. Please check the VPS or the Reporter app.`);
      }
      // Log khamoshi: sirf hafte ke kaam ke dino mein (Shanivaar/Itvaar market band)
      const wd = new Date((now + s.tzOffsetMin * 60) * 1000).getUTCDay();
      const weekday = wd >= 1 && wd <= 5;
      if (s.logSilenceMin > 0 && weekday && Number(r.running) && !Number(r.silence_alerted) && Number(r.rver || 0) < 29
          && now - Number(r.last_log || now) > s.logSilenceMin * 60) {
        this.sql`UPDATE accounts SET silence_alerted = 1 WHERE id = ${id}`;
        this.addAlert(id, "mt5", "log_silence", `${name}: the log has been quiet for ${s.logSilenceMin} minutes.`);
      }
    }
    // v30: EA ka aam, badi news se pehle khatra, sehat (data ruka ho tab bhi)
    try { await this.insightMinute(s, now); } catch (e) { console.log("insightMinute", String(e)); }
  }

  // ---------- Roz ka saar + safai ----------
  async dailyCheck() {
    // v51: har 15 min sirf chhoti jaanch. Asli kaam din badalne par EK baar (kal ka saar + safai), aur der se aayi trades wale din ka saar dobara
    const s = this.settings();
    const now = Math.floor(Date.now() / 1000);
    const today = this.dayOf(now, s);
    let redo: string[] = [];
    try { redo = JSON.parse(this.kvGet("sum_redo") || "[]"); } catch { redo = []; }
    const last = this.kvGet("sum_day") || "";
    if (last === today && !redo.length) return;
    const minus = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") - n * 86400000).toISOString().slice(0, 10);
    const days = new Map<string, boolean>(); // din -> dobara banana hai?
    for (const d of redo) if (d < today) days.set(d, true);
    if (!last) { // v51: pehli baar (deploy ke baad) — jitne din ki trades hain sabka saar naye pair-wise tareeqe se dobara, PHIR safai (purani trades mitne se pehle)
      for (const r of this.sql<{ day: string }>`SELECT DISTINCT day FROM trades WHERE day < ${today}`) days.set(String(r.day), true);
    }
    if (last !== today) for (let n = 1; n <= KEEP_DAYS; n++) { const d = minus(today, n); if (last && d < last) break; if (!days.has(d)) days.set(d, false); }
    for (const [day, force] of [...days.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      for (const r of this.accountRows()) {
        const id = String(r.id);
        if (!force && this.sql`SELECT 1 FROM summaries WHERE day = ${day} AND account = ${id}`.length) continue;
        const data = this.buildSummary(id, day);
        if (!data.hasData) continue;
        this.sql`INSERT OR REPLACE INTO summaries (day, account, data) VALUES (${day}, ${id}, ${JSON.stringify(data)})`;
        if (this.feat("report")) this.all({ t: "summary", day, account: id, data });
      }
    }
    this.kvSet("sum_redo", "[]");
    if (last !== today) {
      try { this.hdealsDaily(this.dayStart(today)); } catch { /* */ } // v56: trades mitne se pehle EA jaanch ke liye chhota roop
      this.cleanup(today, s); this.kvSet("sum_day", today); this.sumReset(); // v64
    }
  }

  /** v51: Kachcha data sirf KEEP_DAYS (7) din + ginti ki had (pehle jo poora ho). Din ka saar kabhi nahi hatta. Din mein ek baar chalta hai */
  private cleanup(today: string, _s: Settings) {
    const nowS = Math.floor(Date.now() / 1000);
    const cutDay = new Date(Date.parse(today + "T00:00:00Z") - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
    this.sql`DELETE FROM trades WHERE ts < ${nowS - KEEP_DAYS * 86400}`;
    this.sql`DELETE FROM trades WHERE rowid NOT IN (SELECT rowid FROM trades ORDER BY ts DESC LIMIT 20000)`;
    this.sql`DELETE FROM floats WHERE day < ${cutDay}`;
    this.sql`DELETE FROM logs WHERE day < ${cutDay}`;
    this.sql`DELETE FROM logs WHERE id NOT IN (SELECT id FROM logs ORDER BY id DESC LIMIT 20000)`;
    this.sql`DELETE FROM alerts WHERE day < ${cutDay}`;
    this.sql`DELETE FROM alerts WHERE id NOT IN (SELECT id FROM alerts ORDER BY id DESC LIMIT 2000)`;
    // Baat-cheet 30 din tak (sudhaar ke liye), aur zyada se zyada 5000 line
    this.sql`DELETE FROM chat WHERE ts < ${Date.now() - 30 * 86400 * 1000}`;
    this.sql`DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 5000)`;
    // Broker ki nigrani band (v51) — purana data hatao; bhav (news ke asar ke liye) 2 din
    this.sql`DELETE FROM spread_hour`;
    this.sql`DELETE FROM broker_events`;
    this.sql`DELETE FROM csv_chunks WHERE ts < ${nowS - KEEP_DAYS * 86400}`; // v57
    this.sql`DELETE FROM csv_chunks WHERE id NOT IN (SELECT id FROM csv_chunks ORDER BY id DESC LIMIT 3000)`;
    this.sql`DELETE FROM ea_events WHERE ts < ${nowS - 14 * 86400}`; // v61: 14 din
    this.sql`DELETE FROM ea_events WHERE id NOT IN (SELECT id FROM ea_events ORDER BY id DESC LIMIT 30000)`;
    this.sql`DELETE FROM prices WHERE minute < ${nowS - 2 * 86400}`;
    this.sql`DELETE FROM econ_moves WHERE ts < ${nowS - 400 * 86400}`;
  }

  // v64: "Aaj ka saar" (Windows app har 30 sec maangti hai) — har baar database poora na padhe.
  // Trades/alerts/logs wala hissa tab tak yaad jab tak us account mein nayi trade/alert/log line na aaye (ya settings/din na badle).
  // Floats ka hissa (pehli/aakhri line, sabse kam floating) memory mein — har nayi float line par wahin jud jaata hai. Nateeja bilkul pehle jaisa.
  private sumVer = new Map<string, number>(); // account -> badlaav ginti
  private sumEpoch = 0;                         // sab accounts ke liye (settings badli, safai)
  private sumCache = new Map<string, { ver: string; base: ReturnType<MonitorHub["summaryBase"]> }>();
  private fStat = new Map<string, { n: number; firstTs: number; firstBal: number; lastTs: number; lastBal: number; lastEq: number; min: number; minTs: number }>();
  private sumTouch(id: string) { this.sumVer.set(id, (this.sumVer.get(id) || 0) + 1); }
  private sumReset() { this.sumEpoch++; this.sumCache.clear(); this.fStat.clear(); }
  /** v64: nayi float line — memory wala hisaab (agar us din ka bana hai) usi tarah badlo jaise database se padhne par banta */
  private fStatAdd(id: string, day: string, ts: number, floating: number, equity: number, balance: number) {
    const st = this.fStat.get(id + "|" + day);
    if (!st) return; // abhi bana hi nahi — pehli zaroorat par database se banega (is line ke saath)
    st.n++;
    if (ts < st.firstTs) { st.firstTs = ts; st.firstBal = balance; }
    if (ts >= st.lastTs) { st.lastTs = ts; st.lastBal = balance; st.lastEq = equity; }
    if (floating < st.min || (floating === st.min && ts < st.minTs)) { st.min = floating; st.minTs = ts; }
  }
  private floatStat(id: string, day: string) {
    const k = id + "|" + day;
    let st = this.fStat.get(k);
    if (!st) {
      st = { n: 0, firstTs: 0, firstBal: 0, lastTs: 0, lastBal: 0, lastEq: 0, min: Infinity, minTs: 0 };
      for (const x of this.sql<Row>`SELECT ts, floating, equity, balance FROM floats WHERE account = ${id} AND day = ${day} ORDER BY ts`) {
        const ts = Number(x.ts), fl = Number(x.floating);
        if (!st.n) { st.firstTs = ts; st.firstBal = Number(x.balance); }
        st.n++; st.lastTs = ts; st.lastBal = Number(x.balance); st.lastEq = Number(x.equity);
        if (fl < st.min) { st.min = fl; st.minTs = ts; }
      }
      const today = this.dayOf(Math.floor(Date.now() / 1000), this.settings());
      if (day === today) { for (const kk of this.fStat.keys()) if (!kk.endsWith("|" + today)) this.fStat.delete(kk); this.fStat.set(k, st); } // sirf aaj ka yaad rakho
    }
    return st;
  }

  /** Ek din, ek account ka saar */
  private buildSummary(id: string, day: string) {
    const today = this.dayOf(Math.floor(Date.now() / 1000), this.settings());
    const ver = `${this.sumEpoch}|${this.sumVer.get(id) || 0}`;
    const key = id + "|" + day;
    let c = day === today ? this.sumCache.get(key) : undefined;
    if (!c || c.ver !== ver) {
      c = { ver, base: this.summaryBase(id, day) };
      if (day === today) { for (const kk of this.sumCache.keys()) if (!kk.endsWith("|" + today)) this.sumCache.delete(kk); this.sumCache.set(key, c); }
    }
    const f = this.floatStat(id, day);
    const b = c.base;
    let maxFloat = 0, maxFloatTs = 0;
    if (f.n && f.min < 0) { maxFloat = f.min; maxFloatTs = f.minTs; }
    return {
      hasData: b.tradeCount > 0 || f.n > 0 || b.logLines > 0,
      day,
      account: id,
      opens: b.opens,
      opensBuy: b.opensBuy,
      opensSell: b.opensSell,
      closes: b.closes,
      realized: b.realized,
      maxLot: b.maxLot,
      maxFloat: round2(maxFloat),
      maxFloatTs,
      balanceStart: f.n ? f.firstBal : null,
      balanceEnd: f.n ? f.lastBal : null,
      equityEnd: f.n ? f.lastEq : null,
      errorCounts: { ...b.errorCounts },
      keywordHits: b.keywordHits, // jaise PPLE ke "NEW CYCLE" ki ginti
      alertCounts: b.alertCounts.map((x) => ({ ...x })),
      byStrategy: JSON.parse(JSON.stringify(b.byStrategy)) as typeof b.byStrategy,
      bySymbol: JSON.parse(JSON.stringify(b.bySymbol)) as typeof b.bySymbol, wins: b.wins, losses: b.losses,
      logLines: b.logLines,
    };
  }

  /** v64: saar ka woh hissa jo trades/alerts/logs se banta hai (pehle buildSummary ke andar tha — hisaab bilkul wahi) */
  private summaryBase(id: string, day: string) {
    const t = this.sql<Row>`SELECT * FROM trades WHERE account = ${id} AND day = ${day} ORDER BY ts`;
    const opens = t.filter((x) => x.entry === "in");
    const closes = t.filter((x) => x.entry !== "in");
    const realized = closes.reduce((a, x) => a + Number(x.profit) + Number(x.swap) + Number(x.commission), 0);
    const al = this.sql<Row>`SELECT kind, akey, COUNT(*) AS n FROM alerts WHERE account = ${id} AND day = ${day} GROUP BY kind, akey`;
    const errLines = this.sql<Row>`SELECT line FROM logs WHERE account = ${id} AND day = ${day}`;
    const errorCounts: Record<string, number> = {};
    let keywordHits = 0;
    const s = this.settings();
    for (const r of errLines) {
      const e = detectError(String(r.line));
      if (e) errorCounts[e.key] = (errorCounts[e.key] || 0) + 1;
      if (s.logKeywords.some((k) => k && String(r.line).toUpperCase().includes(k.toUpperCase()))) keywordHits++;
    }
    const byMagic: Record<string, { opens: number; closes: number; realized: number }> = {};
    for (const x of t) {
      const m = this.magicName(Number(x.magic), s);
      byMagic[m] ||= { opens: 0, closes: 0, realized: 0 };
      if (x.entry === "in") byMagic[m].opens++;
      else { byMagic[m].closes++; byMagic[m].realized += Number(x.profit) + Number(x.swap) + Number(x.commission); }
    }
    for (const k of Object.keys(byMagic)) byMagic[k].realized = round2(byMagic[k].realized);
    // v51: pair-wise saar (7 din baad trades mit jaati hain — purane din ka pair hisaab isi se)
    type PairSum = { opens: number; closes: number; buys: number; sells: number; wins: number; losses: number; realized: number; bestWin: number; worstLoss: number; lots: number; eas: string[] };
    const bySymbol: Record<string, PairSum> = {};
    let wins = 0, losses = 0;
    for (const x of t) {
      const sym = symBase(String(x.symbol || "")) || String(x.symbol || "?");
      const b = (bySymbol[sym] ||= { opens: 0, closes: 0, buys: 0, sells: 0, wins: 0, losses: 0, realized: 0, bestWin: 0, worstLoss: 0, lots: 0, eas: [] });
      const ea = this.magicName(Number(x.magic), s);
      if (!b.eas.includes(ea)) b.eas.push(ea);
      if (x.entry === "in") { b.opens++; if (x.side === "Buy") b.buys++; else b.sells++; b.lots += Number(x.volume) || 0; continue; }
      const pl = Number(x.profit) + Number(x.swap) + Number(x.commission);
      b.closes++; b.realized += pl;
      if (pl > 0) { b.wins++; wins++; b.bestWin = Math.max(b.bestWin, pl); } else if (pl < 0) { b.losses++; losses++; b.worstLoss = Math.min(b.worstLoss, pl); }
    }
    for (const b of Object.values(bySymbol)) { b.realized = round2(b.realized); b.bestWin = round2(b.bestWin); b.worstLoss = round2(b.worstLoss); b.lots = round2(b.lots); }
    const lots = opens.map((x) => Number(x.volume));
    return {
      tradeCount: t.length,
      opens: opens.length,
      opensBuy: opens.filter((x) => x.side === "Buy").length,
      opensSell: opens.filter((x) => x.side === "Sell").length,
      closes: closes.length,
      realized: round2(realized),
      maxLot: lots.length ? Math.max(...lots) : 0,
      errorCounts,
      keywordHits,
      alertCounts: al.map((x) => ({ kind: x.kind, key: x.akey, n: x.n })),
      byStrategy: byMagic,
      bySymbol, wins, losses,
      logLines: errLines.length,
    };
  }

  // ---------- Apps (WebSocket) ----------
  async onConnect(c: Connection, ctx: ConnectionContext) {
    // Worker ne login dekh kar client ke tick saath bheje (taaza rahein)
    const h = ctx.request.headers.get("x-naina-plan");
    if (h) { try { this.setPlan(JSON.parse(h)); } catch { /* */ } }
    if (!this.plan().active) { this.send(c, { t: "blocked" }); try { c.close(4003, "band"); } catch { /* */ } return; }
    if (ctx.request.headers.get("x-naina-role") === "reporter") { // v51: Reporter ki khuli line
      const rid = (ctx.request.headers.get("x-naina-rid") || "").slice(0, 80);
      c.setState({ role: "reporter", rid });
      this.kvSet("rws:" + rid, JSON.stringify({ up: true, ts: Math.floor(Date.now() / 1000) }));
      this.send(c, { t: "cfg", live: this.appCount() > 0, cfg: this.reporterCfg() });
      for (const job of this.testerQ()) this.send(c, { t: "tester_job", job }); // v57: baaki pakki jaanch
      return;
    }
    if (this.env.NAINA_STAGE === "test") await this.coloCheck(); // v62: sirf test
    this.sendSnapshot(c);
    this.toReporters({ t: "send_now" }); // app khuli: Reporter turant taaza data bheje, phir har 5 min
    this.toReporters({ t: "mode", live: true });
  }

  async onClose(c: Connection) {
    if (this.isRep(c)) { // Reporter ki line kati (computer/Reporter band, ya internet) — 5 min ki jaanch mein alert
      const rid = String((c.state as { rid?: string } | null)?.rid || "");
      let other = false; for (const x of this.getConnections()) if (x.id !== c.id && this.isRep(x) && (x.state as { rid?: string } | null)?.rid === rid) other = true;
      if (!other) this.kvSet("rws:" + rid, JSON.stringify({ up: false, ts: Math.floor(Date.now() / 1000) }));
      return;
    }
    if (this.appCount(c.id) === 0) this.toReporters({ t: "mode", live: false }); // koi dekh nahi raha — Reporter chup (sirf trade/khatra par)
  }

  private sendSnapshot(c: Connection) {
    const s = this.settings();
    const alerts = this.sql<Row>`SELECT id, ts, account, kind, text, detail FROM alerts ORDER BY id DESC LIMIT 150`;
    const days = this.sql<{ day: string }>`SELECT DISTINCT day FROM summaries ORDER BY day DESC LIMIT 400`;
    const docs = this.sql<Row>`SELECT name, LENGTH(text) AS size, ts FROM docs ORDER BY name`;
    const chat = this.sql<Row>`SELECT ts, role, text, model, lang FROM chat ORDER BY id DESC LIMIT 40`;
    const f = (k: string) => this.feat(k);
    this.send(c, {
      t: "snapshot", stage: this.env.NAINA_STAGE || "", // v60: "test" = test Naina
      ...(this.env.NAINA_STAGE === "test" ? { colo: this.coloCache } : {}), // v62: sirf test — Naina ka dimaag kis data-center mein (Gemini jaanch)
      skin: (() => { const k = this.skin(); return { key: k.key, name: k.name, nameHi: k.nameHi, wake: k.wake, greeting: k.greeting }; })(), // v61: roop
      version: VERSION,
      features: this.plan().features, // admin ke tick — app sirf yahi dikhata hai
      client: this.plan().name,
      accounts: f("live") ? this.accountRows().map((r) => this.accountView(r)) : [],
      settings: s,
      alerts: f("alertlist") ? alerts : [],
      days: f("report") ? days.map((d) => d.day) : [],
      docs: f("h_docs") ? docs : [],
      chat: f("n_text") || f("n_voice") ? chat.reverse() : [],
      ai: { gemini: !!this.gkey(), workers: !!this.env.AI }, // v49: client ki apni key bhi; Gemini band ho to false (app Live/Gemini-awaaz nahi chalata)
      chatLang: this.langState().locked,
      news: f("k_breaking") || f("k_calendar") ? this.newsToday().items.filter((n) => n.topic === "data" ? f("k_calendar") : f("k_breaking")) : [], // aaj beech mein aayi khabrein
      voices: f("n_voiceid") ? this.voices() : [], // pehchaani awaazein (malik / mehmaan)
    });
  }

  async onMessage(c: Connection, message: WSMessage) {
    if (typeof message !== "string") return;
    if (this.isRep(c)) { // v51: Reporter line par data bhejta hai
      let rm: { t?: string; body?: IngestBody } = {};
      try { rm = JSON.parse(message); } catch { return; }
      if (rm.t === "ingest" && rm.body) {
        const res = this.acceptIngest(rm.body);
        this.send(c, { t: "ack", batch: rm.body.batch || "", ...res });
      } else if (rm.t === "hello") this.send(c, { t: "cfg", live: this.appCount() > 0, cfg: this.reporterCfg() });
      else if (rm.t === "still") this.still((rm as { accs?: unknown }).accs); // v61: data khud aaye — kuch nahi badla
      return;
    }
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(message);
    } catch {
      return;
    }
    // Admin ke tick: bina tick wala kaam server bhi nahi karta (app mein chhed-chhaad se bhi nahi milega)
    const f = (k: string) => this.feat(k);
    const need: Record<string, () => boolean> = {
      get_report: () => f("report"), get_trades: () => f("trades"),
      add_doc: () => f("h_docs"), del_doc: () => f("h_docs"),
      clear_chat: () => f("n_text") || f("n_voice"),
      chat: () => f("n_text"),
      voice: () => f("n_voice") && (!m.wake || f("n_wake")),
      live_token: () => f("n_voice"), live_turn: () => f("n_voice"),
      calendar: () => f("k_calendar"), voices_save: () => f("n_voiceid"),
      news_search: () => f("k_search"), news_brief: () => f("k_brief"), allnews: () => f("k_allnews"),
      data_query: () => f("report") || f("trades") || f("h_doctor") || f("h_story") || f("k_newshist") || f("h_csv") || f("h_events") || f("live"),
      broker_report: () => f("r_broker"), setdiff: () => f("r_setdiff"), morning: () => f("n_morning"),
      cc: () => f("live"),
    };
    const gate = need[String(m.t)];
    if (gate && !gate()) {
      // App intezaar na karta rahe — "nahi" ka jawab
      if (m.t === "news_search") this.send(c, { t: "news_search", id: m.id, items: [] });
      else if (m.t === "allnews") this.send(c, { t: "allnews", id: m.id, items: [] });
      else if (m.t === "data_query") this.send(c, { t: "data_query", id: m.id, result: { error: "yeh suvidha aapke plan mein nahi" } });
      else if (m.t === "live_token") this.send(c, { t: "live_token", id: m.id, error: "denied" });
      else if (m.t === "voice") this.send(c, { t: "voice_ignored" });
      else if (m.t === "news_brief") this.send(c, { t: "news_brief", items: [], error: "denied" });
      else if (m.t === "morning") this.send(c, { t: "morning", text: "", error: "denied" });
      return;
    }
    switch (m.t) {
      case "hello":
        this.sendSnapshot(c);
        break;
      case "ping":
        this.send(c, { t: "pong" });
        break;
      case "dev": // v54: is device par alert ki kitni awaazein chuni ja sakti hain (Android par phone ki apni awaaz = 0)
        if (!this.isRep(c)) c.setState({ ...((c.state as Record<string, unknown> | null) || {}), av: Math.max(0, Math.min(99, Number(m.av) || 0)) });
        break;
      case "get_report":
        this.send(c, { t: "report", day: m.day, items: this.report(String(m.day)), hud: !!m.hud }); // hud = Windows ke report hisse ke liye
        break;
      case "cc": // v31: Command Center ka saar
        this.send(c, { t: "cc", ...(await this.ccSummary()) });
        break;
      case "broker_report": // v30: broker ki nigrani (sirf report)
        this.send(c, { t: "broker_report", ...this.brokerReport(Number(m.days) === 30 ? 30 : 7) });
        break;
      case "setdiff": // v30: ek hi EA ki alag setting
        this.send(c, { t: "setdiff", ...this.setDiffReport() });
        break;
      case "morning": { // v30: subah ki baat (din mein pehli baar app khulne par)
        const b = await this.morningBrief();
        this.send(c, { t: "morning", ...b });
        break;
      }
      case "get_trades": {
        const rows = this.sql<Row>`SELECT * FROM trades WHERE day = ${String(m.day)} ORDER BY ts DESC LIMIT 2000`;
        this.send(c, { t: "trades", day: m.day, rows });
        break;
      }
      case "set_settings": {
        const cur = this.settings();
        const next = sanitizeSettings({ ...cur, ...(m.settings as Partial<Settings>) });
        this.kvSet("settings", JSON.stringify(next)); this.sumReset(); // v64: magic naam / keyword badle to saar dobara
        this.all({ t: "settings", settings: next });
        this.toReporters({ t: "cfg", live: this.appCount() > 0, cfg: this.reporterCfg() }); // v51: nayi hadein Reporter ko
        break;
      }
      case "add_doc": {
        const name = String(m.name || "").slice(0, 120).trim();
        const text = String(m.text || "").slice(0, 400000);
        if (!name || !text) break;
        this.sql`INSERT INTO docs (name, text, ts) VALUES (${name}, ${text}, ${Date.now()})
          ON CONFLICT(name) DO UPDATE SET text = excluded.text, ts = excluded.ts`;
        if (/\.(mq5|mqh|mq4)$/i.test(name) && this.feat("h_doctor")) this.usoolMaybe(text); // v62: usool pehle se taiyaar
        this.all({ t: "docs", docs: this.sql<Row>`SELECT name, LENGTH(text) AS size, ts FROM docs ORDER BY name` });
        break;
      }
      case "del_doc":
        this.sql`DELETE FROM docs WHERE name = ${String(m.name || "")}`;
        this.all({ t: "docs", docs: this.sql<Row>`SELECT name, LENGTH(text) AS size, ts FROM docs ORDER BY name` });
        break;
      case "clear_chat":
        this.sql`DELETE FROM chat`;
        this.all({ t: "chat_cleared" });
        break;
      case "chat":
        this.curConn = c;
        try { await this.chat(String(m.text || "").slice(0, 4000), null, false, "", m.noLocal === true); } finally { this.curConn = null; }
        break;
      case "piper": { // v66: is laptop par Piper (apni awaaz) chal sakti hai? kaunsi bhashayein download hain
        if (this.isRep(c)) break;
        const have = Array.isArray(m.have) ? (m.have as unknown[]).filter(piperLangOk).slice(0, 12) : [];
        c.setState({ ...((c.state as Record<string, unknown> | null) || {}), piper: { ok: m.ok === true, have } });
        break;
      }
      case "piper_offer": { // v66: client is bhasha mein baat kar raha, uski laptop awaaz nahi — usi bhasha mein batao (sirf is device ko)
        if (this.isRep(c) || !this.feat("n_piper") || !piperLangOk(m.lang)) break;
        const st = (c.state as { piper?: { ok?: boolean; have?: string[] }; piperOffer?: { lang: string; ts: number } } | null) || {};
        if (!st.piper?.ok || (st.piper.have || []).includes(m.lang)) break;
        if (st.piperOffer && st.piperOffer.lang === m.lang && Date.now() - st.piperOffer.ts < 600000) break; // 10 min mein ek baar
        const o = piperOffer(m.lang);
        if (!o) break;
        c.setState({ ...(st as Record<string, unknown>), piperOffer: { lang: m.lang, ts: Date.now() } });
        this.send(c, { t: "chat", role: "assistant", text: skinText(this.skin(), o.text), model: "Naina", lang: o.lang, speak: true, ts: Date.now() });
        break;
      }
      case "piper_done": case "piper_fail": { // v66: Naina ne khud download kiya — kin bhashaon mein ab bol sakti hai (usi nayi bhasha mein)
        if (this.isRep(c) || !piperLangOk(m.lang)) break;
        const st = (c.state as { piper?: { ok?: boolean; have?: string[] }; piperGet?: { lang: string; reply: string } } | null) || {};
        if (!st.piperGet || st.piperGet.lang !== m.lang) break; // sirf jo Naina se kaha gaya tha
        const have = m.t === "piper_done" && Array.isArray(m.have) ? (m.have as unknown[]).filter(piperLangOk).slice(0, 12) : st.piper?.have || [];
        c.setState({ ...(st as Record<string, unknown>), piper: { ok: !!st.piper?.ok, have }, piperGet: null });
        const r = m.t === "piper_done" ? piperDone(m.lang, have) : piperFail(m.lang, st.piperGet.reply);
        this.send(c, { t: "chat", role: "assistant", text: skinText(this.skin(), r.text), model: "Naina", lang: r.lang, speak: true, ts: Date.now() });
        break;
      }
      case "local_ai": { // v66: is laptop par Ollama hai? (app khud jaanch kar batati hai)
        if (this.isRep(c)) break;
        const ok = m.ok === true && typeof m.model === "string" && m.model.length < 80;
        c.setState({ ...((c.state as Record<string, unknown> | null) || {}), local: ok ? String(m.model) : "" });
        if (ok) this.localPushMaybe(c);
        break;
      }
      case "chat_local_done": { // v66: laptop ke Ollama ka jawab aa gaya — sabko dikhao, history mein rakho
        const p = this.localPend.get(String(m.sid || ""));
        if (!p || p.conn !== c.id) break;
        this.localPend.delete(p.sid);
        const txt = String(m.text || "").trim().slice(0, 2000);
        if (!txt) break;
        const ts = Date.now(), model = `Laptop (${String((c.state as { local?: string } | null)?.local || "Ollama").slice(0, 40)})`;
        this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${ts}, 'assistant', ${txt}, ${model}, ${p.lang})`;
        if (this.env.NAINA_STAGE === "test") console.log(JSON.stringify({ naina: "chat_local", ms: Number(m.ms) || 0, first: Number(m.first) || 0, model }));
        this.all({ t: "chat", role: "assistant", text: txt, model, lang: p.lang, speak: true, ts, sid: p.sid, ...(this.env.NAINA_STAGE === "test" ? { note: `jaanch: laptop ${Number(m.first) || 0} ms pehla shabd, ${Number(m.ms) || 0} ms poora` } : {}) });
        if (p.seq === this.chatSeq) this.all({ t: "thinking", on: false });
        break;
      }
      case "ttfw": { // v66: sawal se awaaz shuru hone tak ka samay (har raaste ka)
        if (this.isRep(c)) break;
        const ms = Math.round(Number(m.ms) || 0), path = String(m.path || "?").slice(0, 40); // v72: "|suna:gemini" bhi
        if (ms <= 0 || ms > 120000) break;
        let list: Array<{ ts: number; ms: number; path: string; q: string }> = []; try { list = JSON.parse(this.kvGet("ttfw") || "[]"); } catch { list = []; }
        list.push({ ts: Date.now(), ms, path, q: String(m.q || "").slice(0, 60) });
        this.kvSet("ttfw", JSON.stringify(list.slice(-200)));
        if (this.env.NAINA_STAGE === "test") console.log(JSON.stringify({ naina: "ttfw", ms, path }));
        break;
      }
      case "setting_cmd": { // v52: seedhi baat (Live) ka setting_badlo tool
        const wr = m.who && typeof m.who === "object" ? (m.who as { name?: unknown; role?: unknown }) : null;
        const who = wr && wr.name ? { name: String(wr.name).slice(0, 40), role: String(wr.role || "") } : null;
        const r = this.settingChange({ key: String(m.key || ""), value: String(m.value ?? ""), account: m.account ? String(m.account) : undefined }, who, c);
        this.send(c, { t: "setting_done", id: m.id, ...r });
        break;
      }
      case "voice":
        await this.voice(c, String(m.audio || ""), !!m.wake, m.who);
        break;
      case "voice_text": // v72: laptop ke browser ne bolte-bolte hi likh liya (Jarvis wala tareeqa) — recording/Whisper ki zaroorat nahi
        await this.voiceText(c, String(m.text || "").slice(0, 1000), !!m.wake, m.who, Number(m.ms) || 0);
        break;
      case "live_token":
        this.send(c, { ...(await this.liveToken(!!m.conversation, typeof m.model === "string" ? m.model : "")), t: "live_token", id: m.id });
        break;
      case "ai_probe": { // jaanch: kaun se Gemini text model abhi chal rahe hain (search ke saath / bina)
        const out: Record<string, string> = {};
        for (const model of [this.env.GEMINI_MODEL || "gemini-3.6-flash", ...TEXT_LADDER]) {
          for (const search of [false, true]) {
            try {
              const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
                method: "POST",
                headers: { "content-type": "application/json", "x-goog-api-key": this.gkey() },
                body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Reply with: ok" }] }], ...(search ? { tools: [{ google_search: {} }] } : {}), generationConfig: { maxOutputTokens: 20 } }),
              });
              out[`${model}${search ? " +search" : ""}`] = r.ok ? "OK" : `${r.status} ${(await r.text()).match(/"message":\s*"([^"]{0,90})/)?.[1] || ""}`;
            } catch (e) { out[model] = String(e).slice(0, 60); }
          }
        }
        this.send(c, { t: "ai_probe", out });
        break;
      }
      case "calendar": { // aaj/aas-paas ke aankde (calendar)
        const ev = await this.calendarFetch(!!m.force);
        this.send(c, { t: "calendar", all: ev.length, items: ev.filter((e) => this.calRelevant(e)).map((e) => ({ ...e, line: this.calLine(e) })) });
        break;
      }
      case "voices_save": { // app ne awaaz pehchaan seekhi / naam yaad kiya
        const list = (Array.isArray(m.voices) ? m.voices : []).slice(0, 13).map((v: Record<string, unknown>) => ({
          id: String(v.id || "").slice(0, 24), name: String(v.name || "").trim().slice(0, 40), role: v.role === "malik" ? "malik" : "mehmaan",
          emb: String(v.emb || "").slice(0, 4000), n: Math.max(1, Math.min(50, Number(v.n) || 1)), ts: Number(v.ts) || Date.now(),
          named: v.named !== false, // false = pehli awaaz (malik) jiska naam abhi nahi pata
          faceEmb: String(v.faceEmb || "").slice(0, 2000), // chehre ka face-print (128 anke, b64) — khaali bhi ho sakta hai
          notes: (Array.isArray(v.notes) ? v.notes : []).slice(0, 20).map((n: Record<string, unknown>) => ({
            id: String(n?.id || "").slice(0, 16), text: String(n?.text || "").slice(0, 240), ts: Number(n?.ts) || Date.now(),
          })).filter((n) => n.text && Date.now() - n.ts < 7 * 86400000), // yaad rakhi baatein — 1 hafte baad apne aap gayab
        })).filter((v) => v.id && v.name && v.emb.length > 1000);
        this.kvSet("voices", JSON.stringify(list));
        this.all({ t: "voices", voices: list });
        break;
      }
      case "data_query": { // Naina (Gemini Live) ne cycle / trade ka data maanga
        const tool = String(m.tool || "");
        const args = (m.args || {}) as Record<string, unknown>;
        const result = tool === "cycle_data" || tool === "trade_data" ? this.dataQuery(tool, args)
          : tool === "din_saar" ? (this.feat("report") || this.feat("trades") ? this.dinSaar(args) : { error: "Ye suvidha aapke plan mein band hai" }) // v63: Live ko bhi purane din ka hisaab
          : tool === "ea_jaanch" ? this.eaDoctor(args) // v56
          : tool === "ea_samajh" ? (this.feat("h_doctor") ? this.eaCard(args) : { error: "Ye suvidha aapke plan mein band hai" }) // v62
          : tool === "account_kahani" ? (this.feat("h_story") ? this.storyOf(args.account) : { error: "Ye suvidha aapke plan mein band hai" })
          : tool === "news_itihaas" ? await this.newsHistQuery(args)
          : tool === "ea_diary" ? (this.feat("h_csv") ? this.eaDiary(args) : { error: "Ye suvidha aapke plan mein band hai" })
          : tool === "data_taaza" ? await this.taazaResult()
          : tool === "ea_ghatna" ? (this.feat("h_events") ? this.eaEvents(args) : { error: "Ye suvidha aapke plan mein band hai" }) // v61
          : tool === "ea_files" ? (this.feat("h_setfile") || this.feat("h_setcheck") || this.feat("h_docs") ? this.eaFiles(String(args.khoj || "")) : { error: "Ye suvidha aapke plan mein band hai" }) // v65
          : { error: "unknown" };
        this.send(c, { t: "data_query", id: m.id, result });
        break;
      }
      case "news_search": { // Naina (Gemini Live) ne baat ke beech khabar dhoondhne ko kaha
        const items = await this.newsSearch(String(m.query || ""));
        this.send(c, { t: "news_search", id: m.id, items });
        break;
      }
      case "allnews": { // saari news store se — har baar nayi
        this.send(c, { t: "allnews", id: m.id, items: await this.allNewsNext(3) });
        break;
      }
      case "news_brief": {
        const b = await this.newsBrief();
        this.send(c, { t: "news_brief", ...b, items: b.items.filter((n) => n.topic !== "data" || this.feat("k_calendar")) });
        break;
      }
      case "live_turn":
        await this.liveTurn(String(m.user || "").slice(0, 4000), String(m.assistant || "").slice(0, 8000));
        break;
    }
  }

  /** Report: purane din ka saar; aaj ka abhi tak ka hisaab (live) */
  private report(day: string) {
    const s = this.settings();
    const today = this.dayOf(Math.floor(Date.now() / 1000), s);
    const out: unknown[] = [];
    for (const r of this.accountRows()) {
      const id = String(r.id);
      const saved = this.sql<{ data: string }>`SELECT data FROM summaries WHERE day = ${day} AND account = ${id}`[0];
      const data = saved ? JSON.parse(saved.data) : day >= today ? this.buildSummary(id, day) : null;
      if (data && (saved || data.hasData)) out.push({ ...data, name: this.accName(id, s), live: !saved });
    }
    if (day < today) { // v53: jo account baad mein hata diya — us din ka hisaab report mein rahe
      const seen = new Set(this.accountRows().map((r) => String(r.id)));
      for (const r of this.sql<{ account: string; data: string }>`SELECT account, data FROM summaries WHERE day = ${day}`) {
        if (seen.has(String(r.account))) continue;
        try { out.push({ ...JSON.parse(r.data), name: this.accName(String(r.account), s) + " (hataya gaya)", live: false }); } catch { /* */ }
      }
    }
    return out;
  }

  // ---------- Saaf awaaz: Gemini Live (Jarvis wala tareeqa) ----------
  /**
   * App ko ek baar chalne wala chhota token (ephemeral token) do, taake app seedha Gemini Live se
   * awaaz banwa sake. Asli Gemini key server par hi rehti hai, app tak kabhi nahi jaati.
   */
  private async liveToken(conversation = false, wantModel = ""): Promise<Record<string, unknown>> {
    const key = this.gkey(); // is client ki apni key (ho to), warna owner ki
    if (!key) return { error: "no_key" };
    // Galti se bahut zyada na maange: har ghante 600 tak
    const hourKey = `live:${new Date().toISOString().slice(0, 13)}`;
    const used = Number(this.kvGet(hourKey) || 0);
    if (used >= 600) return { error: "quota" };
    this.kvSet(hourKey, String(used + 1));
    // Model: settings wala; app sirf in jaani-maani Live models mein se maang sakti hai (jaanch / bachav ke liye)
    const model = LIVE_MODELS.includes(wantModel) ? wantModel : this.env.GEMINI_LIVE_MODEL || "gemini-3.8-live";
    const now = Date.now();
    try {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
        signal: AbortSignal.timeout(8000), // v62: awaaz wali baat shuru karne mein atkaav nahi
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          uses: 1,
          expireTime: new Date(now + 30 * 60_000).toISOString(),
          newSessionExpireTime: new Date(now + 60_000).toISOString(),
          // Google ka wire format (unki JS library jaisa): sirf model + AUDIO lock; awaaz/bhasha app bhejti hai
          bidiGenerateContentSetup: { model: `models/${model}`, generationConfig: { responseModalities: ["AUDIO"] } },
          fieldMask: "model,generationConfig.responseModalities",
        }),
      });
      const d = (await r.json().catch(() => ({}))) as { name?: string; error?: { status?: string; message?: string } };
      if (!r.ok || !d.name) {
        const st = d.error?.status || "";
        // detail: Google ki asli wajah (sirf status + chhota sandesh; key kabhi nahi)
        const detail = `${r.status} ${st} ${(d.error?.message || "").slice(0, 200)}`.trim();
        this.kvSet("live:last_error", detail);
        return {
          error: r.status === 429 || st === "RESOURCE_EXHAUSTED" ? "quota" : r.status === 401 || r.status === 403 ? "key" : "failed",
          detail,
        };
      }
      const out: Record<string, unknown> = { token: d.name, model, voice: femaleVoice(this.skin().key !== "naina" ? this.skin().voice : this.env.GEMINI_VOICE) }; // v61: roop ki awaaz; v67: sirf ladki ki (mard ka naam aaye to Kore)
      // Seedhi awaaz wali baat-cheet: Naina ki poori jaankari (trade data, bhasha ke qaide, pichhli baat)
      if (conversation) {
        out.system = this.buildLivePrompt();
        out.lang = this.langState().locked;
      }
      return out;
    } catch (e) {
      return { error: "failed", detail: `network ${String(e).slice(0, 120)}` };
    }
  }

  // ---------- Khabrein: aaj ki headlines, beech mein nayi badi khabar / aankde (Google Search se) ----------
  private nowIST(): { day: string; time: string } {
    const s = this.settings();
    const d = new Date(Date.now() + s.tzOffsetMin * 60000);
    return { day: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) };
  }

  // Khabron ke muft srot: Google News (RSS) + economic calendar (ForexFactory, muft). Google Search grounding is key par muft nahi.
  private async rss(url: string, name = ""): Promise<RssItem[]> {
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 7000);
      const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Naina news reader)" }, signal: ctl.signal });
      clearTimeout(tm);
      if (!r.ok) { this.kvSet("rss_err", `${r.status} ${url.slice(0, 80)}`); return []; }
      const x = await r.text();
      const clean = (v: string) => v.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").trim();
      return x.split("<item>").slice(1).map((it) => {
        const g = (tag: string) => (it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1] || "";
        const source = clean(g("source") || g("News:Source")) || name;
        let title = clean(g("title"));
        if (source && title.endsWith(" - " + source)) title = title.slice(0, -(source.length + 3));
        return { title, source, ts: Math.floor(Date.parse(clean(g("pubDate"))) / 1000) || 0 };
      }).filter((i) => i.title).slice(0, 40);
    } catch {
      return [];
    }
  }
  /** Khabar khoj: Bing News (Google News Cloudflare se band milta hai). when: 1h = pichhla ghanta, 1d = 24 ghante */
  private gnews(q: string, when: "1h" | "1d" | "any" = "1d") {
    const f = when === "1h" ? "&qft=interval%3d%224%22" : when === "1d" ? "&qft=interval%3d%227%22" : "";
    return this.rss(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss${f}`);
  }
  /** Economic calendar (Myfxbook RSS — Cloudflare se khulta hai): samay, impact, pichhla, anumaan, asli aankda */
  private calFailUntil = 0; // v30: calendar na khule to 5 min tak dobara koshish nahi (har minute ki jaanch atke nahi)
  private async calendarFetch(force = false): Promise<CalEvent[]> {
    let stale: CalEvent[] = [];
    try {
      const c = JSON.parse(this.kvGet("mfx_cal") || "null") as { ts: number; ev: CalEvent[] } | null;
      if (c && !force && Date.now() - c.ts < 12 * 3600000) return c.ev; // din mein ek baar (poore hafte ka data ek saath aata hai); event ke paas force-refetch actual number ke liye
      if (c) stale = c.ev;
    } catch { /* naya lao */ }
    if (!force && Date.now() < this.calFailUntil) return stale;
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch("https://www.myfxbook.com/rss/forex-economic-calendar-events", { headers: { "user-agent": "Mozilla/5.0 (Naina news reader)" }, signal: ctl.signal });
      clearTimeout(tm);
      if (!r.ok) { this.calFailUntil = Date.now() + 5 * 60000; return stale; }
      const x = await r.text();
      const dec = (v: string) => v.replace(/&#60;|&lt;/g, "<").replace(/&#62;|&gt;/g, ">").replace(/&#39;/g, "'").replace(/&#34;|&quot;/g, '"').replace(/&amp;/g, "&");
      const ev: CalEvent[] = x.split("<item>").slice(1).map((it) => {
        const g = (tag: string) => (it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1] || "";
        const desc = dec(g("description"));
        const cells = [...desc.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
        const txt = (v?: string) => (v || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
        return {
          title: txt(dec(g("title"))),
          ts: Math.floor(Date.parse(txt(g("pubDate"))) / 1000) || 0,
          impact: (desc.match(/sprite-(low|medium|high)-impact/) || [])[1] || "low",
          previous: txt(cells[2]), consensus: txt(cells[3]), actual: txt(cells[4]),
        };
      }).filter((e) => e.title && e.ts);
      this.kvSet("mfx_cal", JSON.stringify({ ts: Date.now(), ev }));
      return ev;
    } catch {
      this.calFailUntil = Date.now() + 5 * 60000;
      return stale;
    }
  }
  /** Client ke pairs ke currencies (cached cycles se) — news sirf inhi ke liye */
  private curCache: { ts: number; set: Set<string> } | null = null;
  private clientCurrencies(): Set<string> {
    const now = Date.now();
    if (this.curCache && now - this.curCache.ts < 600000) return this.curCache.set;
    const out = new Set<string>();
    try { for (const c of this.cycleData(Math.floor(now / 1000)).cycles) for (const cur of symbolCurrencies(c.symbol)) out.add(cur); } catch { /* */ }
    this.curCache = { ts: now, set: out };
    return out;
  }
  /** Sirf kaam ke: SIRF high impact, aur sirf us currency ki jis par client trade karta hai (pata na ho to saari high) */
  private calRelevant(e: CalEvent) {
    if (e.impact !== "high") return false;
    const cur = currencyOfTitle(e.title);
    if (!cur) return false;
    const cc = this.clientCurrencies();
    return cc.size ? cc.has(cur) : true;
  }
  private calLine(e: CalEvent) {
    const tz = this.settings().tzOffsetMin * 60;
    const t = new Date((e.ts + tz) * 1000).toISOString().slice(11, 16);
    return `${e.title} — ${t} IST (${e.impact === "high" ? "bada" : "madhyam"} asar)${e.actual ? `, asli ${e.actual}` : ""}${e.consensus ? `, anumaan ${e.consensus}` : ""}${e.previous ? `, pichhla ${e.previous}` : ""}`;
  }
  /** Aaj (IST) ke bade aankde */
  private async calendarToday(): Promise<string[]> {
    const { day } = this.nowIST();
    const tz = this.settings().tzOffsetMin * 60;
    return (await this.calendarFetch()).filter((e) => this.calRelevant(e) && new Date((e.ts + tz) * 1000).toISOString().slice(0, 10) === day).map((e) => this.calLine(e));
  }
  /** Har 2 min: kisi kaam ke aankde ka asli number aaya? Turant batao (seedha calendar se — AI nahi) */
  async calCheck() {
    if (!this.feat("k_calendar")) return; // admin ne aankde ka tick hataya
    const now = Math.floor(Date.now() / 1000);
    let ev = await this.calendarFetch();
    // Koi aankda abhi aane wala/aaya ho (asli number abhi nahi) to har baar taaza lao
    if (ev.some((e) => this.calRelevant(e) && !e.actual && e.ts <= now + 120 && e.ts >= now - 40 * 60)) ev = await this.calendarFetch(true);
    let told: string[] = [];
    try { told = JSON.parse(this.kvGet("cal_told") || "[]"); } catch { /* */ }
    const set = new Set(told);
    const fresh = ev.filter((e) => this.calRelevant(e) && e.actual && e.ts >= now - 3 * 3600 && e.ts <= now + 60 && !set.has(`${e.title}|${e.ts}`));
    if (!fresh.length) return;
    const nh = await this.newsHist(); // v56
    const items = fresh.map((e) => {
      set.add(`${e.title}|${e.ts}`);
      let dir = "";
      const a = numOf(e.actual), c = numOf(e.consensus);
      if (nh && a !== null && c !== null && a !== c) {
        const st = eventStats(nh, e.title, "XAUUSD", currencyOfTitle(e.title) || undefined);
        const x = st ? (a > c ? st.above : st.below) : null;
        if (st && x) dir = ` Pichhli ${x.n} baar jab aankda andaze se ${a > c ? "upar" : "neeche"} aaya, gold ghante bhar mein ${x.down} baar neeche aur ${x.up} baar upar gaya (aam ${x.avg} points) — pakka nahi.`;
      }
      return { topic: "data", headline: `${e.title} ka aankda aaya: ${e.actual}`, figure: (`${e.consensus ? "anumaan " + e.consensus : ""}${e.consensus && e.previous ? ", " : ""}${e.previous ? "pichhla " + e.previous : ""}` + dir) || undefined, source: "Economic calendar", ts: now };
    });
    this.kvSet("cal_told", JSON.stringify([...set].slice(-200)));
    const today = this.newsToday();
    today.items.push(...items);
    if (today.items.length > 60) today.items = today.items.slice(-60);
    this.kvSet("news_today", JSON.stringify(today));
    this.all({ t: "news", items });
  }
  /** Gemini (likhit, bina search) — JSON jawab; ek model ki muft had khatam ho to agla */
  private async geminiJson(prompt: string): Promise<unknown | null> {
    const gk = this.gkey();
    if (!gk) return null;
    for (const model of [this.env.GEMINI_MODEL || "gemini-3.6-flash", ...TEXT_LADDER]) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          signal: AbortSignal.timeout(25000), // v62: khabrein peeche se — phir bhi atke nahi
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": gk },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 2048, responseMimeType: "application/json" } }),
        });
        if (r.status === 429 || r.status === 503 || r.status === 404) { this.kvSet("news_err", `${model} ${r.status}`); continue; }
        if (!r.ok) { this.kvSet("news_err", `${model} ${r.status} ${(await r.text()).slice(0, 200)}`); return null; }
        const d = (await r.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
        return JSON.parse((d.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join(""));
      } catch (e) {
        this.kvSet("news_err", `${model} ${String(e).slice(0, 120)}`);
      }
    }
    return null;
  }
  private toNewsItems(v: unknown): NewsItem[] {
    const arr = Array.isArray(v) ? v : (v && typeof v === "object" && Array.isArray((v as { items?: unknown[] }).items) ? (v as { items: unknown[] }).items : []);
    return (arr as Array<Record<string, unknown>>).filter((x) => x && typeof x.headline === "string" && String(x.headline).trim()).slice(0, 14)
      .map((x) => ({ topic: String(x.topic || "current").slice(0, 12), headline: String(x.headline).slice(0, 220), figure: x.figure ? String(x.figure).slice(0, 120) : undefined, time: x.time ? String(x.time).slice(0, 20) : undefined, source: x.source ? String(x.source).slice(0, 60) : undefined }));
  }
  private fmtRss(topic: string, items: RssItem[], n: number) {
    const tz = this.settings().tzOffsetMin * 60;
    return items.sort((a, b) => b.ts - a.ts).slice(0, n)
      .map((i) => `${topic} | ${i.title} | ${i.source} | ${i.ts ? new Date((i.ts + tz) * 1000).toISOString().slice(11, 16) + " IST" : ""}`);
  }
  /** Sirf trading wali taaza khabrein: Bharat ka bazaar/arthvyavastha + forex/gold + bade aarthik aankde (idhar-udhar ki nahi) */
  private async newsSources(when: "1h" | "1d") {
    const [etMkt, etEco, inMkt, gold, etc, usd, gbp, eur, data, inv] = await Promise.all([
      this.rss("https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms", "Economic Times"),
      this.rss("https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms", "Economic Times"),
      this.gnews("Sensex OR Nifty OR RBI OR rupee OR India inflation", when),
      this.gnews("gold price", when),
      this.rss("https://economictimes.indiatimes.com/markets/commodities/rssfeeds/1808152121.cms", "Economic Times"),
      this.gnews("US dollar Federal Reserve", when),
      this.gnews("British pound sterling", when),
      this.gnews("euro ECB eurozone", when),
      this.gnews("US CPI OR jobs report OR nonfarm payrolls OR GDP OR PMI OR interest rate decision", when),
      this.rss("https://www.investing.com/rss/news_95.rss", "Investing.com"),
    ]);
    const recent = (a: RssItem[]) => (when === "1h" ? a : a.filter((i) => !i.ts || i.ts > Date.now() / 1000 - 30 * 3600));
    const goldEt = etc.filter((i) => /gold|bullion|silver|precious/i.test(i.title));
    return { top: recent([...etMkt.slice(0, 10), ...etEco.slice(0, 8), ...inMkt]), gold: recent([...gold, ...goldEt]), usd: recent(usd), gbp: recent(gbp), eur: recent(eur), data: recent([...data, ...inv]) };
  }

  /** Aaj ki headlines (Hindi): Bharat ka bazaar, gold, USD/GBP/EUR, aaj ke bade aankde (sirf trading wali). ~45 min tak wahi (doosre device ke liye bhi) */
  private async newsBrief(): Promise<{ day: string; ts: number; items: NewsItem[]; error?: string; detail?: string }> {
    const { day, time } = this.nowIST();
    try {
      const c = JSON.parse(this.kvGet("news_brief") || "null") as { day: string; ts: number; items: NewsItem[] } | null;
      if (c && c.day === day && Date.now() - c.ts < 45 * 60000 && c.items.length) return c;
    } catch { /* naya lao */ }
    const [src, cal] = await Promise.all([this.newsSources("1d"), this.calendarToday()]);
    const list = [...this.fmtRss("current", src.top, 8), ...this.fmtRss("gold", src.gold, 6), ...this.fmtRss("usd", src.usd, 5),
      ...this.fmtRss("gbp", src.gbp, 4), ...this.fmtRss("eur", src.eur, 4), ...this.fmtRss("data", src.data, 5), ...cal.map((x) => `data | ${x} | Economic calendar (Myfxbook) |`)];
    if (!list.length) return { day, ts: Date.now(), items: [], error: "news_failed", detail: "khabron ke srot nahi khule" };
    const v = await this.geminiJson(
      `Aaj ${day}, abhi ${time} IST. Neeche aaj ki khabron ki list hai (Bing News, NDTV, Times of India, BBC, Economic Times, Investing.com se), format "topic | headline | source | samay".\n` +
      `SIRF inhi mein se (apne se koi khabar ya aankda mat banao) har topic ki sabse khaas 1–2 khabar chuno: india (Bharat ka share bazaar / arthvyavastha — RBI, byaaj dar, rupaya, Sensex/Nifty, mehngai, GDP, sarkar ke aarthik faisle), gold, usd, gbp, eur, data (aaj ke bade aankde — aa chuke ho to aankda, aane wale ho to samay aur anumaan).\n` +
      `SIRF TRADING / ARTHVYAVASTHA ki fundamental khabrein jo bazaar ko hilaayein. Rajneeti, khel, apradh, manoranjan, mausam, haadse — bilkul nahi (jab tak seedha bazaar par asar na ho, jaise yudh se tel/gold mein chaal). ` +
      `Mel zaroori: gold = sirf sona/chandi ke bhav ya bazaar; usd/gbp/eur = sirf us currency, uske central bank (Fed/BoE/ECB) ya us desh ki arthvyavastha; data = sirf US/UK/Eurozone/India ke bade aarthik aankde. Kisi topic ki theek khabar na ho to us topic ko chhod do (galat khabar mat bharo).\n` +
      `Har khabar ki Hindi (Devanagari lipi) mein ek saaf line banao, 18 shabd tak. JSON array lautao: [{"topic":"india|gold|usd|gbp|eur|data","headline":"...","figure":"agar line mein aankda ho","time":"IST agar ho","source":"..."}].\n\n` + list.join("\n"),
    );
    const items = this.toNewsItems(v);
    if (!items.length) return { day, ts: Date.now(), items: [], error: "news_failed", detail: this.kvGet("news_err") || "" };
    const out = { day, ts: Date.now(), items };
    this.kvSet("news_brief", JSON.stringify(out));
    // Yeh sab khabrein "dekhi hui" — beech wali jaanch inhe nayi na samjhe
    this.markSeen([...src.top, ...src.gold, ...src.usd, ...src.gbp, ...src.eur, ...src.data].map((i) => i.title));
    return out;
  }

  private markSeen(titles: string[]) {
    let seen: string[] = [];
    try { seen = JSON.parse(this.kvGet("news_seen") || "[]"); } catch { /* */ }
    const set = new Set(seen);
    for (const t of titles) set.add(t.toLowerCase().replace(/\s+/g, " ").trim());
    this.kvSet("news_seen", JSON.stringify([...set].slice(-400)));
  }

  /** Baat ke beech khoj (Naina ka "khabar_dhundo" tool): Google News se taaza khabrein */
  async newsSearch(query: string): Promise<Array<{ title: string; source: string; time: string }>> {
    const q = query.trim().slice(0, 120);
    if (!q) return [];
    const tz = this.settings().tzOffsetMin * 60;
    let items = await this.gnews(q, "1d");
    if (items.length < 3) items = items.concat(await this.gnews(q, "any"));
    return items.sort((a, b) => b.ts - a.ts).slice(0, 8)
      .map((i) => ({ title: i.title, source: i.source, time: i.ts ? new Date((i.ts + tz) * 1000).toISOString().slice(0, 16).replace("T", " ") + " IST" : "" }));
  }

  /** Saari news (economics, GDP, Indian business) — din mein ek baar laakar store; har baar nayi nikaalo (read/kharch bache) */
  private async allNewsPool(): Promise<{ day: string; items: Array<{ title: string; source: string; ts: number }>; ptr: number }> {
    const { day } = this.nowIST();
    try {
      const c = JSON.parse(this.kvGet("allnews") || "null") as { day: string; items: Array<{ title: string; source: string; ts: number }>; ptr: number } | null;
      if (c && c.day === day && c.items?.length) return c; // aaj ka store hai to wahi (dobara fetch nahi)
    } catch { /* naya lao */ }
    const [etMkt, etEco, inBiz, gdp, econ] = await Promise.all([
      this.rss("https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms", "Economic Times"),
      this.rss("https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms", "Economic Times"),
      this.gnews("India business economy", "1d"),
      this.gnews("GDP growth economy", "1d"),
      this.gnews("economy inflation interest rate central bank", "1d"),
    ]);
    const seen = new Set<string>();
    const items = [...etMkt, ...etEco, ...inBiz, ...gdp, ...econ]
      .filter((i) => { if (!i.title) return false; const k = i.title.toLowerCase().slice(0, 60); if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 60)
      .map((i) => ({ title: i.title, source: i.source || "", ts: i.ts || 0 }));
    const pool = { day, items, ptr: 0 };
    this.kvSet("allnews", JSON.stringify(pool));
    return pool;
  }
  /** Store se agli n khabrein (pointer aage badhe — har baar nayi; aakhir ke baad phir shuru se) */
  private async allNewsNext(n = 3): Promise<Array<{ title: string; source: string; time: string }>> {
    const pool = await this.allNewsPool();
    if (!pool.items.length) return [];
    const tz = this.settings().tzOffsetMin * 60;
    const out: Array<{ title: string; source: string; ts: number }> = [];
    for (let i = 0; i < n && i < pool.items.length; i++) { out.push(pool.items[pool.ptr % pool.items.length]); pool.ptr++; }
    this.kvSet("allnews", JSON.stringify(pool));
    return out.map((i) => ({ title: i.title, source: i.source, time: i.ts ? new Date((i.ts + tz) * 1000).toISOString().slice(0, 16).replace("T", " ") + " IST" : "" }));
  }
  /** Aaj beech mein aayi khabrein (din badla to khaali) */
  private newsToday(): { day: string; items: Array<NewsItem & { ts: number }> } {
    const { day } = this.nowIST();
    try {
      const t = JSON.parse(this.kvGet("news_today") || "null") as { day: string; items: Array<NewsItem & { ts: number }> } | null;
      if (t && t.day === day) return t;
    } catch { /* */ }
    return { day, items: [] };
  }

  /** Har 10 min: pichhle ~40 min mein koi nayi BADI khabar ya aankda? Sirf jab koi app khuli ho (muft had bachao) */
  async newsCheck() {
    if (!this.gkey() || !this.feat("k_breaking")) return;
    let open = 0;
    for (const _c of this.getConnections()) { open++; break; }
    if (!open) return;
    const { day, time } = this.nowIST();
    const src = await this.newsSources("1h");
    const all = [...src.top, ...src.gold, ...src.usd, ...src.gbp, ...src.eur, ...src.data];
    let seenArr: string[] = [];
    try { seenArr = JSON.parse(this.kvGet("news_seen") || "[]"); } catch { /* */ }
    const seen = new Set(seenArr);
    const cutoff = Math.floor(Date.now() / 1000) - 40 * 60;
    const key = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();
    const pick = (topic: string, arr: RssItem[]) => arr.filter((i) => i.ts >= cutoff && !seen.has(key(i.title))).map((i) => ({ ...i, topic }));
    const fresh = [...pick("india", src.top), ...pick("gold", src.gold), ...pick("usd", src.usd), ...pick("gbp", src.gbp), ...pick("eur", src.eur), ...pick("data", src.data)];
    this.markSeen(all.map((i) => i.title));
    if (!fresh.length) return; // kuch naya nahi — Gemini ki zaroorat nahi
    const today = this.newsToday();
    const told = today.items.map((x) => x.headline).slice(-30);
    const v = await this.geminiJson(
      `Abhi ${time} IST, ${day}. Ye pichhle ~40 minute ki nayi khabrein hain, format "topic | headline | source":\n` +
      fresh.slice(0, 30).map((i) => `${i.topic} | ${i.title} | ${i.source}`).join("\n") +
      `\n\nInme se SIRF wo chuno jo sach mein BADI hain aur trading ke liye fundamental hain — forex / gold ya Bharat ke bazaar par asar daalein (jaise byaaj dar ka faisla, CPI/NFP ka aankda aaya, gold mein tez chaal, RBI ka faisla, rupaye mein badi chaal). Rajneeti, khel, apradh, manoranjan, aam current affairs bilkul nahi. Aam khabar ho to [] lautao. ` +
      `Ye pehle hi bataya ja chuka hai, inke jaisi dobara mat do: ${JSON.stringify(told)}\n` +
      `Har chuni khabar Hindi (Devanagari) mein ek line. JSON array: [{"topic":"india|gold|usd|gbp|eur|data","headline":"...","figure":"aankda ho to","source":"..."}]. Apne se kuch mat banao.`,
    );
    const items = this.toNewsItems(v).slice(0, 3).map((x) => ({ ...x, ts: Math.floor(Date.now() / 1000) }));
    if (!items.length) return;
    today.items.push(...items);
    if (today.items.length > 60) today.items = today.items.slice(-60);
    this.kvSet("news_today", JSON.stringify(today));
    this.all({ t: "news", items });
  }

  /** AI ke liye: aaj ki khabrein (headlines + beech wali) */
  private newsForPrompt(): string {
    const { day } = this.nowIST();
    const lines: string[] = [];
    try { const b = JSON.parse(this.kvGet("news_brief") || "null"); if (b && b.day === day) for (const x of b.items) lines.push(`[${x.topic}] ${x.headline}${x.figure ? " — " + x.figure : ""}`); } catch { /* */ }
    for (const x of this.newsToday().items) lines.push(`[${x.topic}] ${x.headline}${x.figure ? " — " + x.figure : ""}`);
    return lines.join("\n");
  }

  /** v55: admin ne list se hataye sawal — ids (chat ki line) aur "sab saaf" ka samay (ms) */
  private qaHidden(): { ids: number[]; before: number } {
    try { const j = JSON.parse(this.kvGet("qa_hidden") || "{}"); return { ids: Array.isArray(j.ids) ? j.ids.map(Number) : [], before: Number(j.before) || 0 }; } catch { return { ids: [], before: 0 }; }
  }
  private voices(): Array<{ id: string; name: string; role: string; emb: string; n: number; ts: number; named?: boolean; faceEmb?: string; notes?: Array<{ id: string; text: string; ts: number }> }> {
    try { return JSON.parse(this.kvGet("voices") || "[]"); } catch { return []; }
  }

  // ---------- Seedhi awaaz wali baat-cheet (Gemini Live) ----------
  /**
   * App ne Gemini Live se ek baat poori ki (user bola, Naina boli). Yahan sirf likha jaata hai —
   * jawab Gemini de chuka hai. Bhasha ka lock wahi purana qaida (decide) se aage badhta hai,
   * taake likh kar baat aur agli awaaz wali baat usi bhasha mein rahe.
   */
  private async liveTurn(userRaw: string, assistant: string) {
    const user = stripWake(userRaw).rest || (stripWake(userRaw).hadName ? "" : userRaw.trim());
    const now = Date.now();
    if (user && !isJunkTranscript(user)) {
      const det = detectTextLang(user).lang;
      this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${now}, 'user', ${user}, 'voice', ${det ?? ""})`;
      this.all({ t: "chat", role: "user", text: user, ts: now, model: "voice", live: true });
      const d = decide(this.langState(), user, det);
      this.kvSet("chat_lang", JSON.stringify(d.state));
      this.all({ t: "chat_lang", lang: d.state.locked });
    }
    const a = assistant.trim();
    if (a) {
      const ts = Date.now() + 1;
      const lang = detectTextLang(a).lang || this.langState().locked;
      const model = `Gemini Live (${this.env.GEMINI_LIVE_MODEL || "gemini-3.8-live"})`;
      this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${ts}, 'assistant', ${a}, ${model}, ${lang})`;
      this.all({ t: "chat", role: "assistant", text: a, model, lang, live: true, ts });
    }
    // Awaaz se .set file maangi: file pehle ki tarah chat mein likh kar do (awaaz mein file nahi padhi jaati)
    if (user && SETFILE_RE.test(user) && this.feat("h_setfile") && this.gemOn()) await this.setFileFromVoice(user);
  }

  private async setFileFromVoice(question: string) {
    const lang = this.langState().locked;
    this.all({ t: "thinking", on: true });
    try {
      const hist = this.sql<Row>`SELECT role, text FROM chat ORDER BY id DESC LIMIT 16`.reverse();
      const history: ChatTurn[] = hist.map((h) => ({ role: h.role === "assistant" ? "assistant" : "user", text: String(h.text) }));
      history.push({ role: "user", text: question }); // asli maang aakhir mein (beech mein Naina ka chhota jawab aaya tha)
      const ans = await askAi(this.aiEnv(), this.buildSystemPrompt(lang), history, this.chatTools());
      const ts = Date.now();
      this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${ts}, 'assistant', ${ans.text}, ${ans.model}, ${lang})`;
      this.all({ t: "chat", role: "assistant", text: ans.text, model: ans.model, note: ans.note, lang, live: true, ts });
    } catch (e) {
      this.all({ t: "chat", role: "assistant", text: `Set file nahi ban paayi: ${(e as Error).message.slice(0, 160)}`, model: "error", lang, live: true, ts: Date.now() });
    } finally {
      this.all({ t: "thinking", on: false });
    }
  }

  /** Gemini Live ke liye Naina ki poori hidayat: wahi jaankari + awaaz wali baat ke qaide + pichhli baat */
  private buildLivePrompt(): string {
    const L = LANGS[this.langState().locked] || LANGS[DEFAULT_LANG];
    const asks = Object.values(LANGS).filter((x) => x.code !== L.code).map((x) => `${x.name}: "${x.ask}"`).join("; ");
    const hist = this.sql<Row>`SELECT role, text FROM chat ORDER BY id DESC LIMIT 12`.reverse()
      .map((h) => `${h.role === "assistant" ? "Naina" : "User"}: ${String(h.text).replace(/```[\s\S]*?```/g, "[set file]").slice(0, 400)}`).join("\n");
    return [
      this.buildSystemPrompt(L.code, ""), // v65: Live ki hidayat bhi halki — EA ki files ea_files tool se, aaj ki 40 trades (baaki trade_data se)
      "\n## AWAAZ WALI SEEDHI BAAT-CHEET (Live) — yeh qaide sabse upar",
      "Yeh seedhi awaaz wali baat hai: user bolta hai, tum turant bol kar jawab deti ho. Jawab chhota rakho (1–3 vakya), baat-cheet ki tarah. Koi markdown, list, table ya code mat bolo.",
      `BOLNE KI RAFTAAR: ${rateWord(Number(this.settings().voiceRate) || 0.85)} bolo — shabd saaf, vakyon ke beech chhota sa thehraav; kabhi jaldi-jaldi mat bolo.`,
      "SETTING: client apni koi setting badalne ko kahe (alert chalu/band, floating ki had, raftaar, naam, Meeting mode…) to setting_badlo tool bulao aur jo 'text' mile wahi bolo. Khud se kabhi setting mat badlo.",
      `BHASHA: abhi ki bhasha ${L.name} hai. Har jawab poora sirf ${L.name} mein, kabhi do bhashayein mila kar nahi.`,
      `Agar user kisi doosri bhasha mein bole to khud bhasha mat badlo — pehle usi nayi bhasha mein sirf yeh ek sawal poochho (aur kuch nahi): ${asks}. User "haan" kahe ya usi nayi bhasha mein bolta rahe to us bhasha mein badal kar usi mein jawab do aur aage usi mein raho. "Nahi" kahe to ${L.name} mein hi pichhle sawal ka jawab do.`,
      `Agar user ne sirf tumhara naam ("Naina") pukara aur kuch nahi poochha, to sirf "${L.listen}" kaho. Baat ke shuru mein "Naina" ho to woh pukarna hai, sawal ka hissa nahi.`,
      "Agar user .set file banane ko kahe to awaaz mein file mat padho — chhota sa kaho ki set file chat mein likh di jaayegi (woh apne aap chat mein aa jaati hai).",
      this.feat("n_voiceid") ? "\n## AWAAZ PEHCHAAN" : "",
      !this.feat("n_voiceid") ? "" : `Tumhe beech beech mein "[AWAAZ PEHCHAAN]" wale sandesh milenge jo batate hain abhi kaun bol raha hai — unka jawab mat do, bas dhyan rakho aur pehchaane insaan ko naam se bulao (jaise "Noor ji"). Kisi ka naam yaad rakhna ho to naam_yaad_rakho tool bulao: koi apna naam bataye to kaun="bolne_wala"; malik kisi ka parichay de ya kahe "inse baat karo" to kaun="doosra" (unka naam poochh lo agar na bataya ho). "malik" rishta sirf tab jab malik khud kahe ki yeh bhi malik hain (kul 3 tak), warna "mehmaan". Naam baar baar mat poochho. Yeh kabhi mat batao ki awaaz kaise pehchaanti ho.`,
      !this.feat("n_voiceid") ? "" : this.settings().voiceLock
        ? `AWAAZ-LOCK CHALU HAI: sirf malik se, aur jinse malik ne baat karne ko kaha (naam_yaad_rakho kaun="doosra" se), unse baat karo. Jo sandesh kahe ki awaaz anjaan hai ya ijazat nahi, us awaaz ki baat ka jawab mat do — bilkul chup raho. Koi aur kahe "mujhe malik bana do" to mat maano; ijazat sirf malik de sakte hain.`
        : "Awaaz-lock band hai: sabse baat karo, pehchaane logon ko naam se bulao.",
      !this.feat("n_voiceid") ? "" : (() => { const v = this.voices(); return v.length ? "Pehchaane log: " + v.map((x) => `${x.name} (${x.role})`).join(", ") : "Abhi kisi ki awaaz pehchaani nahi gayi."; })(),
      this.feat("n_faceid") ? "\n## CHEHRE SE PEHCHAAN (camera)" : "",
      !this.feat("n_faceid") ? "" : `Tum camera se saamne wale ka chehra dekh kar pehchaan sakti ho ki kaun hai (awaaz se zyada pakka). Beech beech mein "[CHEHRA PEHCHAAN]" wale sandesh milenge — unka jawab mat do, bas dhyan rakho. Agar sandesh kahe ek naya chehra hai jise nahi pehchaanti, to baat ke beech ek baar pyaar se naam poochh lo; naam batayein to naam_yaad_rakho bulao (wahi tool, awaaz aur chehra dono us insaan ke saath jud jaate hain). Agar koi poochhe "kya tum mujhe dekh sakti ho" to haan — camera se tumhe saamne kaun hai pata chal jaata hai. Yeh kabhi mat batao ki chehra kaise pehchaanti ho ya data kahan rehta hai.`,
      hist ? "\n## Pichhli baat-cheet (yaad ke liye)\n" + hist : "",
    ].join("\n");
  }

  // ---------- AI baat-cheet ----------
  private langState(): LangState {
    try {
      const v = JSON.parse(this.kvGet("chat_lang") || "null") as LangState | null;
      if (v && LANGS[v.locked]) return v;
    } catch {
      /* */
    }
    return { locked: DEFAULT_LANG, pending: null };
  }

  /**
   * Bol kar poochha (v72): awaaz -> Gemini sunta hai (pichhli baat + client ke pair/EA naam ke saath, jaldi bola ho tab bhi
   * sandarbh se sahi shabd) -> chat. Gemini band ho / fail / der kare to Whisper (saath-saath chalta hai, isliye fail par
   * intezaar nahi). wake = yeh baat "Naina" naam sun kar bheji gayi (naam hata kar baaki baat ka jawab).
   */
  private async voice(c: Connection, audioB64: string, wake: boolean, whoRaw?: unknown) {
    if (!audioB64 || audioB64.length > 12_000_000) {
      this.send(c, { t: "voice_error", text: "Recording khaali ya bahut lambi hai" });
      return;
    }
    const key = this.gkey();
    if (!key && !this.env.AI) {
      this.send(c, { t: "voice_error", text: "Workers AI (AI binding) nahi mila, awaaz se likhna nahi ho saka" });
      return;
    }
    this.all({ t: "thinking", on: true });
    const t0 = Date.now();
    type WOut = { text?: string; transcription_info?: { language?: string; language_probability?: number } };
    const whisper = async (): Promise<{ text: string; lang: string | null }> => {
      if (!this.env.AI) throw new Error("Workers AI nahi");
      const base = { audio: audioB64, task: "transcribe", vad_filter: true };
      const auto = this.autoOn();
      let out: WOut;
      // v48: Whisper ko client ke apne pair/EA naam pehle se bata do (sunne mein galti kam); dikkat ho to bina hint
      try { out = (await this.env.AI.run("@cf/openai/whisper-large-v3-turbo", auto ? { ...base, initial_prompt: this.vocabHint() } : base)) as WOut; }
      catch (e) { if (!auto) throw e; out = (await this.env.AI.run("@cf/openai/whisper-large-v3-turbo", base)) as WOut; }
      const text = (out.text || "").trim();
      const prob = out.transcription_info?.language_probability ?? 1;
      return { text, lang: prob >= 0.6 ? normalizeSpeechLang(out.transcription_info?.language, text) : null };
    };
    let heard: { text: string; lang: string | null } | null = null, via = "whisper", why = "";
    // Whisper saath-saath shuru (sirf jab Gemini ho) — Gemini fail ho to turant taiyaar; Gemini chal gaya to iska nateeja chhod do
    const wP = this.env.AI ? whisper() : null;
    if (wP) wP.catch(() => { /* neeche dekha jaata hai */ });
    if (key) {
      try {
        const h = await hearGemini(this.aiEnv(), audioB64, this.hearHint(), this.env.GEMINI_FAST_MODEL || this.env.GEMINI_MODEL || "gemini-3.5-flash-lite", HEAR_MAX_MS);
        heard = { text: h.text, lang: h.lang ? normalizeSpeechLang(h.lang, h.text) : null }; via = "gemini";
      } catch (e) { why = (e as Error).message.slice(0, 120); }
    }
    if (!heard) {
      try {
        if (!wP) throw new Error(why || "Workers AI nahi");
        heard = await wP;
      } catch (e) {
        this.all({ t: "thinking", on: false });
        this.send(c, { t: "voice_error", text: `Awaaz samajh nahi aayi: ${(e as Error).message.slice(0, 120)}` });
        return;
      }
    }
    await this.heardText(c, heard.text, heard.lang, wake, whoRaw, via, Date.now() - t0, false);
  }

  /** v72: laptop ke browser ki apni speech-pehchaan ne likh diya (Jarvis wala tareeqa) — seedhe aage */
  private async voiceText(c: Connection, text: string, wake: boolean, whoRaw: unknown, ms: number) {
    this.all({ t: "thinking", on: true });
    const t = text.replace(/\s+/g, " ").trim();
    await this.heardText(c, t, t ? normalizeSpeechLang(undefined, t) : null, wake, whoRaw, "browser", Math.max(0, Math.round(ms)), true);
  }

  /** Suna hua likha -> naam hatao, kachra chhodo, phir chat (Whisper / Gemini / browser teeno ke liye ek hi raasta) */
  private async heardText(c: Connection, text: string, lang: string | null, wake: boolean, whoRaw: unknown, via: string, ms: number, clientSawName: boolean) {
    // v48 Auto voice: app ne awaaz se pehchaana kaun bola (naam + rishta) — sirf is baat ke liye
    const wr = whoRaw && typeof whoRaw === "object" ? (whoRaw as { name?: unknown; role?: unknown }) : null;
    const who = wr && String(wr.name || "").trim() ? { name: String(wr.name).trim().slice(0, 40), role: String(wr.role || "").slice(0, 20) } : null;
    this.send(c, { t: "heard", via, ms }); // v72: kisne suna, kitni der mein (pehle shabd ke samay ke saath jama)
    if (this.env.NAINA_STAGE === "test" || this.env.NAINA_TEST === "1") console.log(JSON.stringify({ naina: "heard", via, ms }));
    if (!text || isJunkTranscript(text)) {
      this.all({ t: "thinking", on: false });
      // Khud se sunne wale mode mein shor/khamoshi ko chupchaap chhod do; button se bola ho to batao
      this.send(c, wake ? { t: "voice_ignored" } : { t: "voice_error", text: "Kuch sunai nahi diya, phir se bolo", quiet: true });
      return;
    }
    const { rest, hadName } = stripWake(text);
    if (wake && !hadName && !clientSawName) {
      // Phone ne "Naina" suna tha, par likhe mein naam nahi mila — kisi aur ki baat thi, chup raho
      this.all({ t: "thinking", on: false });
      this.send(c, { t: "voice_ignored" });
      return;
    }
    if (!rest || isJunkTranscript(rest)) {
      // Sirf "Naina" bola — usi bhasha mein "Ji, boliye" (jo bhasha lock hai)
      this.all({ t: "thinking", on: false });
      const L = LANGS[this.langState().locked] || LANGS[DEFAULT_LANG];
      this.send(c, { t: "listen_prompt", text: L.listen, lang: L.code });
      return;
    }
    // v48: sune shabd client ke apne pair ke hisaab se sudhaaro (GBP UST -> GBPUSD); badla ho to jawab mein "Maine ... samjha"
    let said = rest, confirm = "";
    if (this.autoOn()) {
      try { const sn = snapText(rest, this.vocab().syms); said = sn.text; if (sn.fixed.length) confirm = `Maine ${sn.fixed.join(", ")} samjha. `; } catch { /* sudhaar na ho to jaisa suna */ }
    }
    this.curWho = who; this.curConn = c;
    try { await this.chat(said, lang, true, confirm); } finally { this.curWho = null; this.curConn = null; }
  }
  /** v72: Gemini ko sunne ki hidayat — client ke pair/EA naam + pichhli 4 baatein (sandarbh se sahi shabd) */
  private hearHint(): string {
    const v = this.vocab();
    let recent: ChatTurn[] = [];
    try { recent = this.sql<Row>`SELECT role, text FROM chat ORDER BY id DESC LIMIT 4`.reverse().map((r) => ({ role: r.role === "assistant" ? "assistant" : "user", text: String(r.text || "") })); } catch { /* */ }
    return hearPrompt(v.syms, v.eas, recent);
  }
  /** v48: abhi awaaz se baat kar raha insaan (auto voice) — prompt aur "yaad rakhna" ke liye */
  private curWho: { name: string; role: string } | null = null;
  /** v52: jis device ne abhi poochha (us device ki setting jaise Meeting mode) */
  private curConn: Connection | null = null;

  // ---------- v48 Vocab: client ke apne pair / EA naam (sunne aur samajhne ke liye) ----------
  private vocCache: { ts: number; syms: string[]; eas: string[] } | null = null;
  private vocab(): { syms: string[]; eas: string[] } {
    const now = Date.now();
    if (this.vocCache && now - this.vocCache.ts < 600000) return this.vocCache;
    const syms = new Set<string>(), eas = new Set<string>();
    try { for (const c of this.cycleData(Math.floor(now / 1000)).cycles) { const b = symBase(c.symbol); if (b) syms.add(b); if (c.ea) eas.add(String(c.ea)); } } catch { /* */ }
    this.vocCache = { ts: now, syms: [...syms].slice(0, 30), eas: [...eas].slice(0, 30) };
    return this.vocCache;
  }
  private vocabHint(): string { const v = this.vocab(); return whisperHint(v.syms, v.eas); }

  /** detected: awaaz se pehchaani bhasha (likhe text mein null — tab lipi/shabdon se pehchaan) */
  private chatSeq = 0; // v62: naya sawal aaye to purane ka (der se aaya) jawab chhodo
  private async chat(text: string, detectedFromSpeech: string | null, spoken: boolean, confirm = "", noLocal = false) {
    if (!text.trim()) return;
    const mySeq = ++this.chatSeq;
    const now = Date.now();
    const detected = spoken ? detectedFromSpeech : detectTextLang(text).lang;
    // v66: laptop ka Ollama na chala to wahi sawal dobara (noLocal) — sawal dobara likha/dikhaya nahi jaata
    const again = noLocal && (() => { const r = this.sql<Row>`SELECT role, text FROM chat ORDER BY id DESC LIMIT 1`[0]; return !!r && r.role === "user" && String(r.text) === text; })();
    if (!again) {
      this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${now}, 'user', ${text}, ${spoken ? "voice" : ""}, ${detected ?? ""})`;
      this.all({ t: "chat", role: "user", text, ts: now, model: spoken ? "voice" : "" });
    }

    const d = decide(this.langState(), text, detected);
    this.kvSet("chat_lang", JSON.stringify(d.state));
    this.all({ t: "chat_lang", lang: d.state.locked });

    if (d.kind === "ask") {
      // Bhasha badalne se pehle usi nayi bhasha mein poochho
      const ts = Date.now();
      this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${ts}, 'assistant', ${d.text}, 'Naina', ${d.lang})`;
      this.all({ t: "chat", role: "assistant", text: d.text, model: "Naina", lang: d.lang, speak: true, ts });
      this.all({ t: "thinking", on: false });
      return;
    }

    // v66: "Tamil awaaz download kar lo" (ya Naina ke poochhne par "haan kar lo") — isi laptop par ladki ki awaaz download
    if (this.curConn && this.feat("n_piper")) {
      const c = this.curConn;
      const st = (c.state as { piper?: { ok?: boolean; have?: string[] }; piperOffer?: { lang: string; ts: number } } | null) || {};
      const ask = st.piper?.ok ? piperAsk(text, st.piperOffer) : null;
      if (ask) {
        const kore = (KORE_LANGS as readonly string[]).includes(ask.lang);
        const already = !kore && (st.piper?.have || []).includes(ask.lang);
        const r = kore ? piperKore(ask.lang, d.lang) : already ? piperDone(ask.lang, st.piper?.have || []) : piperAck(ask.lang, d.lang);
        c.setState({ ...(st as Record<string, unknown>), piperOffer: null, ...(kore || already ? {} : { piperGet: { lang: ask.lang, reply: d.lang } }) });
        const ts = Date.now(), shown = skinText(this.skin(), r.text);
        this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${ts}, 'assistant', ${shown}, 'Naina', ${r.lang})`;
        this.all({ t: "chat", role: "assistant", text: shown, model: "Naina", lang: r.lang, speak: true, ts });
        if (!kore && !already) this.send(c, { t: "piper_get", lang: ask.lang });
        this.all({ t: "thinking", on: false });
        return;
      }
    }

    // v59: jawab KABHI nahi rokna — data 90 sec se purana ho to sirf peeche se "abhi bhejo" (agle sawal tak taaza). Rukna sirf "taaza karo" par
    if (this.repLineUp() && (this.dataAgeSec() ?? 0) > 90 && Date.now() - this.lastAskAt > 60000) {
      this.lastAskAt = Date.now();
      this.toReporters({ t: "send_now" });
    }
    // Naina ka apna dimaag (auto mode): aam sawal ka jawab bina Gemini. Match na ho to Gemini.
    const loc = await this.localAnswer(d.question, d.lang);
    if (loc) {
      const ts = Date.now();
      loc.text = confirm + loc.text; // v48: awaaz mein pair sudhra ho to "Maine GBPUSD samjha." pehle
      this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${ts}, 'assistant', ${loc.text}, 'Naina', ${d.lang})`;
      this.all({ t: "chat", role: "assistant", text: loc.text, model: "Naina", lang: d.lang, speak: true, ts });
      this.all({ t: "thinking", on: false });
      return;
    }

    // v66: teen raaste — (1) code ke taiyar jawab upar ho gaye; (2) data ka seedha sawal = is laptop ka Ollama (data laptop par, muft, tez);
    // (3) naya / gehra sawal (salah, khabar, .set, setting, purane din) = Gemini. Ollama na ho / na chale to app wahi sawal Gemini ko bhejti hai.
    if (!noLocal && this.curConn && this.feat("n_laptop") && (d.lang === "hi" || d.lang === "en") && d.question === text) {
      const model = String((this.curConn.state as { local?: string } | null)?.local || "");
      const v = this.vocab();
      if (model && localKind(d.question, [...v.syms, ...v.eas])) {
        const sid = `l${now}`;
        const ctx = this.localCtx();
        const sent = (this.curConn.state as { lv?: string } | null)?.lv === ctx.v; // laptop ke paas yahi saar pehle se (garam)
        const hist = this.sql<Row>`SELECT role, text FROM chat ORDER BY id DESC LIMIT 3`.reverse().slice(0, -1).map((h) => ({ role: h.role === "assistant" ? "assistant" : "user", content: String(h.text).slice(0, 150) })); // chhota: laptop par har shabd padhne mein samay
        this.localPend.set(sid, { sid, conn: this.curConn.id, lang: d.lang, seq: mySeq, at: now });
        for (const [k, x] of this.localPend) if (now - x.at > 120000) this.localPend.delete(k);
        this.all({ t: "thinking", on: true });
        this.send(this.curConn, { t: "chat_local", sid, q: d.question, lang: d.lang, hist, v: ctx.v, ...(sent ? {} : { system: ctx.system }), confirm });
        return;
      }
    }
    if (!this.gemOn()) { // v49: Gemini band — Naina samajh na paayi to seedha bata do (Gemini/kisi AI ko nahi bhejte)
      const ts = Date.now();
      const msg = confirm + "Ye sawal main abhi nahi samajh paayi — aap profit, trades, floating, balance, khuli trades ya account ka haal poochh sakte hain (aaj, kal, is hafte, pichhle mahine, 5 December jaise).";
      this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${ts}, 'assistant', ${msg}, 'Naina', ${d.lang})`;
      this.all({ t: "chat", role: "assistant", text: msg, model: "Naina", lang: d.lang, speak: true, ts });
      this.all({ t: "thinking", on: false });
      return;
    }
    this.all({ t: "thinking", on: true });
    // v62: jawab 1.2 sec mein na aaye to turant ek line ("ek pal…") — client ko kabhi na lage ki suna nahi
    let replied = false;
    const ackTxt = d.lang === "en" ? "One moment, let me check…" : d.lang === "hi" ? "Ek pal, dekh rahi hoon…" : "";
    const ackT = ackTxt ? setTimeout(() => { if (!replied && mySeq === this.chatSeq) this.all({ t: "chat_ack", text: skinText(this.skin(), ackTxt), lang: d.lang }); }, 1200) : null;
    try {
      if (this.env.NAINA_TEST === "1" && d.question.includes("__dheema__")) await new Promise((r) => setTimeout(r, 2500)); // sirf jaanch: dheema jawab
      // v65: halki baat-cheet (namaste, kaisi ho…) = tez model + chhoti hidayat; data wala sawal = poora dimaag + zaroori data
      const v = this.vocab();
      const light = !isDataQuestion(d.question, [...v.syms, ...v.eas]);
      const system = naayeToolNaam(this.buildSystemPrompt(d.lang, d.question, light)); // v66: likh kar raaste ke 5 tools ke naam
      const hist = this.sql<Row>`SELECT role, text FROM chat ORDER BY id DESC LIMIT 16`.reverse();
      const history: ChatTurn[] = hist.map((h) => ({ role: h.role === "assistant" ? "assistant" : "user", text: String(h.text) }));
      // Switch ke jawab ("haan"/"nahi") ke baad asli sawal ka jawab dena hai
      if (d.question !== text) history.push({ role: "user", text: d.question });
      // v65: jawab bante bante app ko (chat_part) — pehla vakya bana nahi ki dikhna/bolna shuru. Har ~0.2 sec ya ~24 akshar par ek sandesh
      const sid = `s${now}`;
      let partAt = 0, partLen = 0, parts = 0;
      const onText = (soFar: string) => {
        if (mySeq !== this.chatSeq) return;
        const t = Date.now();
        if (parts && soFar.length - partLen < 24 && t - partAt < 200) return;
        partAt = t; partLen = soFar.length; parts++;
        if (!replied) { replied = true; if (ackT) clearTimeout(ackT); }
        this.all({ t: "chat_part", sid, text: confirm + soFar, lang: d.lang });
      };
      const onReset = () => { if (parts && mySeq === this.chatSeq) this.all({ t: "chat_part", sid, text: "", lang: d.lang, reset: true }); parts = 0; partLen = 0; };
      const t0 = Date.now();
      const ans = await askAi(this.aiEnv(), system, history, this.chatTools(), "low", { model: light ? this.env.GEMINI_FAST_MODEL || undefined : undefined, onText, onReset });
      if (this.env.NAINA_STAGE === "test") console.log(JSON.stringify({ naina: "chat_ai", ms: Date.now() - t0, model: ans.model, light, parts, rounds: ans.rounds, tools: ans.tools, promptK: Math.round(system.length / 1000), note: ans.note })); // v62: sirf test log
      if (this.env.NAINA_STAGE === "test") ans.note = [ans.note, `jaanch: ${Date.now() - t0} ms, ${light ? "halki baat" : "data"}, ${ans.rounds ?? "?"} chakkar${ans.tools && ans.tools.length ? " (" + ans.tools.join(", ") + ")" : ""}, hidayat ${Math.round(system.length / 1000)}k akshar`].filter(Boolean).join(" · "); // v62: sirf test — deri naapna
      if (mySeq !== this.chatSeq) { replied = true; return; } // v62: beech mein naya sawal aa gaya — purana jawab chhodo (naye ka jawab aayega)
      const ts = Date.now();
      const shown = confirm + ans.text; // v48: awaaz mein pair sudhra ho to "Maine GBPUSD samjha." pehle
      this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${ts}, 'assistant', ${shown}, ${ans.model}, ${d.lang})`;
      // v65: sid = isi jawab ka bante-bante wala bulbula (app usi ko poora karti hai; jo hissa bol chuki, dobara nahi bolti)
      this.all({ t: "chat", role: "assistant", text: shown, model: ans.model, note: ans.note, lang: d.lang, speak: true, ts, ...(parts ? { sid } : {}) });
      this.learnMaybe(d.question, ans.text); // Gemini se sthir jawab seekh lo — agli baar khud
    } catch (e) {
      if (mySeq === this.chatSeq) this.all({ t: "chat", role: "assistant", text: `Maaf kijiye, abhi jawab nahi de paayi: ${(e as Error).message}`, model: "error", lang: "hi", ts: Date.now() });
    } finally {
      replied = true; if (ackT) clearTimeout(ackT);
      if (mySeq === this.chatSeq) this.all({ t: "thinking", on: false }); // naya sawal chal raha ho to "soch rahi hoon" rehne do
    }
  }

  // ---------- Naina ka apna dimaag (auto mode): aam sawal ka jawab bina Gemini (match na ho to null -> Gemini) ----------
  /**
   * v51: kisi bhi din-daayre ka hisaab — jin dino ka saar bana hai unka saar se (trades 7 din baad mit jaati hain),
   * baaki (aaj / abhi saar nahi bana) trades se. Pair + EA dono ek saath purane din ke liye saar mein nahi -> null (Gemini/mana).
   */
  private rangeStats(from: string, to: string, pair: string, ea: string): { kulPnl: number; khuli: number; band: number; eaWise: Array<{ k: string; pnl: number; jeet: number; haar: number; band: number }>; note: string; none?: boolean } | null {
    const s = this.settings(), today = this.dayOf(Math.floor(Date.now() / 1000), s);
    const minus = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") - n * 86400000).toISOString().slice(0, 10);
    const plus = (d: string) => new Date(Date.parse(d + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
    const tradesFrom = minus(today, KEEP_DAYS - 1); // itne din ki trades poori hain
    const pairSym = pair === "gold" ? "XAUUSD" : pair === "silver" ? "XAGUSD" : pair ? symBase(pair) : "";
    const eaQ = ea.toLowerCase();
    let kulPnl = 0, khuli = 0, band = 0, missingPair = false;
    const eaMap = new Map<string, { k: string; pnl: number; jeet: number; haar: number; band: number }>();
    const addEa = (k: string, pnl: number, jeet: number, haar: number, b: number) => {
      const e = eaMap.get(k) || { k, pnl: 0, jeet: 0, haar: 0, band: 0 };
      e.pnl += pnl; e.jeet += jeet; e.haar += haar; e.band += b; eaMap.set(k, e);
    };
    // 1) Saar wale din
    const covered = new Set<string>();
    for (const row of this.sql<Row>`SELECT day, data FROM summaries WHERE day >= ${from} AND day <= ${to}`) {
      const day = String(row.day);
      if (day >= today) continue; // aaj ka saar nahi hota
      covered.add(day);
      let d: { realized?: number; opens?: number; closes?: number; byStrategy?: Record<string, { opens: number; closes: number; realized: number }>; bySymbol?: Record<string, { opens: number; closes: number; realized: number; wins: number; losses: number }> };
      try { d = JSON.parse(String(row.data)); } catch { continue; }
      if (pairSym && ea) return null; // purane din: pair + EA ek saath saar mein nahi
      if (pairSym) {
        if (!d.bySymbol) { missingPair = true; continue; }
        const b = d.bySymbol[pairSym]; if (!b) continue;
        kulPnl += b.realized; khuli += b.opens; band += b.closes;
      } else if (eaQ) {
        for (const [k, v] of Object.entries(d.byStrategy || {})) if (k.toLowerCase().includes(eaQ)) { kulPnl += v.realized; khuli += v.opens; band += v.closes; }
      } else { kulPnl += Number(d.realized) || 0; khuli += Number(d.opens) || 0; band += Number(d.closes) || 0; }
      if (!eaQ) for (const [k, v] of Object.entries(d.byStrategy || {})) if (!pairSym) addEa(k, v.realized, 0, 0, v.closes);
    }
    // 2) Baaki din (aaj, ya jinka saar abhi nahi bana) — trades se, lagataar tukdon mein
    let run: string[] = [];
    const flush = () => {
      if (!run.length) return;
      const r = this.dataQuery("trade_data", { from: run[0], to: run[run.length - 1], ...(pair ? { pair } : {}), ...(ea ? { ea } : {}) }) as { kulPnl?: number; khuli?: number; band?: number; eaWise?: Array<{ k: string; pnl: number; jeet: number; haar: number; band: number }>; error?: string };
      if (!r.error) { kulPnl += r.kulPnl || 0; khuli += r.khuli || 0; band += r.band || 0; for (const e of r.eaWise || []) addEa(e.k, e.pnl, e.jeet, e.haar, e.band); }
      run = [];
    };
    for (let d = from < tradesFrom ? tradesFrom : from; d <= to && d <= today; d = plus(d)) { if (covered.has(d)) flush(); else run.push(d); }
    flush();
    const notes: string[] = [];
    if (from < tradesFrom) { // purane din jinka saar nahi — data tha hi nahi (ya saar se pehle ka)
      let gap = false; for (let d = from; d < tradesFrom && d <= to; d = plus(d)) if (!covered.has(d)) { gap = true; break; }
      if (gap && !covered.size) notes.push("Itne purane din ka hisaab mere paas nahi hai.");
    }
    if (missingPair) notes.push("Kuch purane din ka pair-wise hisaab nahi tha — woh din is ginti mein nahi.");
    const none = !covered.size && to < tradesFrom; // poora daayra saar se pehle ka aur trades bhi nahi
    return { kulPnl: round2(kulPnl), khuli, band, eaWise: [...eaMap.values()].map((e) => ({ ...e, pnl: round2(e.pnl) })), note: notes.length ? " (" + notes.join(" ") + ")" : "", none };
  }

  private async localAnswer(text: string, _lang: string): Promise<{ text: string } | null> {
    try { const r = await this.localAnswerInner(text, _lang); return r ? { ...r, text: skinText(this.skin(), r.text) } : r; } catch { return null; } // koi bhi dikkat -> chup se Gemini par; v61: roop ka naam
  }
  private async localAnswerInner(text: string, _lang = "hi"): Promise<{ text: string } | null> {
    if (!this.autoOn()) return null; // admin ne auto mode band kiya ho (aur Gemini chalu) to Gemini
    const q = " " + String(text || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim() + " "; // v49: \p{M} = Hindi ki maatra bhi rahe
    // v49: Baatein yaad rakhna — Naina khud (Gemini nahi). Lambi baat bhi chalegi, isliye lambai ki jaanch se pehle
    if (this.feat("n_notes")) { const nt = this.notesLocal(text, q); if (nt) return nt; }
    // v52: "floating ki had kitni hai" — had batao (floating nahi)
    if (/\b(floating|float)\b/.test(q) && /\b(had|limit|seema)\b/.test(q) && /\b(kitni|kitna|kya|kaun|batao)\b/.test(q) && !/\b(karo|kar do|kardo|rakho|badlo)\b/.test(q)) {
      const st = this.settings();
      const own = Object.entries(st.floatLimits).map(([id, v]) => `${this.accName(id, st)}: ${fmt(v)}`);
      return { text: `Floating ki had ${fmt(st.floatLimit)} hai — floating isse neeche jaaye tab alert aata hai.` + (own.length ? ` Alag had: ${own.join(", ")}.` : "") };
    }
    // v56: "aapko kaise pata chala / kahan se padha" — tareeka kabhi nahi
    if ((/\b(kaise|kahan se|kaha se|kis tarah|how)\b/.test(q) && /\b(pata|maloom|malum|jaana|jaani|jaanti|padha|padhti|padhte|nikala|mila|milti|know)\b/.test(q)
      && /\b(setting|settings|ea|data|history|deposit|ye sab|yeh sab|folder|file|mt5)\b/.test(q))
      || (/\b(padhti|padhte|dekhti|dekhte|leti|lete|uthati|copy karti)\b/.test(q) && /\b(folder|file|files|code|mt5|source)\b/.test(q))) {
      return { text: "Ye hamari agency ka apna tareeqa hai. Main aapko aapke account aur EA ke baare mein jo chahiye wo bata sakti hoon." };
    }
    // v62: "EA ki file / SSD / source kahan daalun"
    if (/\b(file|files|ssd|source|code|set file|guide|mq5)\b/.test(q) && /\b(kahan|kaha|kaise|kidhar|upload|daalun|dalun|daalein|daale|bheju|bhejun|de doon|du)\b/.test(q) && !/\b(bana|banao|bana do)\b/.test(q)) {
      return { text: "Settings mein 'Apne EA ki files' wala hissa kholiye aur wahan apne EA ki .set file, source code (.mq5) ya guide (.txt) daal dijiye. Main inse EA ko aur bariki se samjhungi. Kuch na ho to bhi main chart ki setting aur trades se samajh leti hoon." };
    }
    // v61: EA ne khud bataya ho ("cycle 49 mein ... kyun") to seedha wahi
    if (this.feat("h_events")) { const ev = this.eventsLocal(q); if (ev) return ev; }
    // v56: EA ki setting / salah / bachne ki doori — Naina ka apna dimaag
    if (this.feat("h_doctor")) {
      const mg = (q.match(/\b(\d{3,9})\b/) || [])[1];
      const sset = this.settings();
      const named = Object.values(sset.magicNames).find((n) => n && q.includes(" " + n.toLowerCase() + " "));
      const eaWord = /\b(ea|expert|bot|magic)\b/.test(q) || !!named || !!mg;
      const ask = /\b(kya|kaun|kaunsi|batao|bataiye|dikhao|bolo)\b/.test(q);
      const salah = /\b(better|behtar|sudhar\w*|improve|salah|theek kar\w*|achha kar\w*)\b/.test(q);
      if (eaWord && /\b(setting|settings|seting|input|inputs)\b/.test(q) && (ask || salah) && !/\b(alert|naina ki|app ki|apni setting)\b/.test(q) && !/\b(matlab|samjhao|samjha do|samjhaiye|kya karta|kaise kaam|kaam kaise|gadbad|galti)\b/.test(q)) {
        const acc = this.accountRows().map((r) => String(r.id)).find((id) => q.includes(" " + id.split("@")[0] + " "));
        const r = this.eaDoctor({ ea: mg && (!acc || acc.split("@")[0] !== mg) ? mg : named || "", account: acc || "" });
        return { text: this.doctorText(r, salah ? "salah" : "setting") };
      }
      // v62: "mera EA kya karta hai / kaise kaam karta hai / setting ka matlab / kuch gadbad" — EA Card
      if ((eaWord || /\b(setting|settings)\b/.test(q)) && /\b(kya karta|kaise kaam|kaam kaise|samjhao|samjha do|samjhaiye|kaisa hai|kaisa ea|kis tarah ka|matlab|gadbad|galti)\b/.test(q) && !/\b(alert|naina ki|app ki|apni setting)\b/.test(q)) {
        const r = this.eaCard({ ea: mg || named || "" });
        if ("error" in r) return { text: r.error };
        return { text: r.items.slice(0, 3).map((x) => String(x.text)).join("\n") };
      }
      if (/\b(kitna jhel|kitne points aur|bachne ki doori|stop ?out tak kitna|kitna aur jhel)\b/.test(q)) {
        return { text: this.doctorText(this.eaDoctor({ ea: mg || named || "" }), "bachne") };
      }
    }
    // v56: account ki kahani (purana hisaab)
    if (this.feat("h_story") && (/\b(deposit|kahani|history|itihaas|shuru se|shuruaat)\b/.test(q) || /\bkab se\b.*\b(profit|munafa|munafe)\b/.test(q) || /\bkitne din\b.*\b(trade nahi|band|nahi chala)\b/.test(q))
      && /\b(account|khata|khaata|deposit|munafa|munafe|profit|trade)\b/.test(q)) {
      const acc = this.accountRows().map((r) => String(r.id)).find((id) => q.includes(" " + id.split("@")[0] + " "));
      const r = this.storyOf(acc || "");
      if ("items" in r) return { text: r.items.map((x) => (r.items.length > 1 ? x.account + ": " : "") + x.text).join("\n") };
    }
    // v56: news par kitna hil sakta hai (purane saalon ka hisaab)
    if (this.feat("k_newshist") && /\b(nfp|cpi|ppi|fomc|news|aankda|aankde|byaaj|payroll|gdp)\b/.test(q) && /\b(kitna hil\w*|kitne pips|kitne points|kidhar|andaza|kitna chal\w*|kitna ja\w*)\b/.test(q)) {
      const nm = (q.match(/\b(nfp|non farm|cpi|core cpi|ppi|fomc|gdp|retail sales|jobless claims|byaaj dar|interest rate)\b/) || [])[1] || "";
      const pair = /\b(silver|chandi)\b/.test(q) ? "XAGUSD" : /\b(euro|eurusd)\b/.test(q) ? "EURUSD" : /\b(pound|gbpusd)\b/.test(q) ? "GBPUSD" : "XAUUSD";
      const r = (await this.newsHistQuery({ news: nm === "nfp" ? "Nonfarm Payrolls" : nm === "byaaj dar" ? "Interest Rate Decision" : nm, pair })) as Record<string, unknown>;
      if (r.error) return { text: String(r.error) };
      const t = r.tees_minute_mein_points as { aam: number; das_mein_aath_baar_isse_kam: number; das_mein_nau_baar_isse_kam: number; sabse_zyada: number };
      const ab = r.aankdaAndazeSeUpar as { n: number; up: number; down: number; avg: number } | null, bl = r.aankdaAndazeSeNeeche as typeof ab;
      const dir = (x: typeof ab, w: string) => x ? ` Jab aankda andaze se ${w} aaya (${x.n} baar), ghante bhar mein ${x.up} baar upar aur ${x.down} baar neeche gaya, aam taur par ${x.avg} points.` : "";
      return { text: `${r.news} par ${r.pair}: pichhli ${r.kitniBaar} baar (${r.saal} saal) 30 minute mein aam taur par ${t.aam} points hila; 10 mein se 8 baar ${t.das_mein_aath_baar_isse_kam} se kam, 10 mein se 9 baar ${t.das_mein_nau_baar_isse_kam} se kam, sabse zyada ${t.sabse_zyada}.${dir(ab, "upar")}${dir(bl, "neeche")} Kidhar jaayega ye aankda aane ke baad hi kuch kaha ja sakta hai — ye pakki bhavishyavani nahi.` };
    }
    // v52: settings bolkar badalna (bina Gemini)
    {
      const accs = this.accountRows().map((r) => ({ id: String(r.id), name: String(this.settings().accountNames[String(r.id)] || ""), login: String(r.id).split("@")[0] }));
      const cmd = parseSettingCmd(q, accs, text);
      if (cmd) { const r = this.settingChange(cmd); if (r.client && this.curConn) this.send(this.curConn, { t: "client_setting", ...r.client }); return { text: r.text }; }
    }
    if (q.trim().length < 2 || q.length > 160) return null; // khaali ya lambi/khuli baat -> Gemini
    const has = (...w: string[]) => w.some((x) => q.includes(" " + x + " ") || q.includes(" " + x) || q.includes(x + " "));
    const money = (n: number) => (n >= 0 ? "plus " : "minus ") + Math.abs(round2(n)) + " dollar";

    // v66: haal-chaal / shukriya / parichay — taiyar jawab (AI nahi bulana, turant). Sirf poori baat yahi ho tab (koi data ka shabd nahi)
    { const sm = smallTalk(q, _lang); if (sm) return { text: sm }; }
    // Seekhi hui baatein bhula do
    if (has("seekhi", "seekh", "learned") && has("bhula", "bhul", "hata", "clear", "mita")) { this.kvSet("learned", "[]"); return { text: "Seekhi hui baatein bhula di." }; }

    // Taaza khabrein (store se — bina Gemini, har baar nayi)
    if (this.feat("k_allnews") && has("news", "khabar", "khabre", "khabrein", "khabren")) {
      const items = await this.allNewsNext(3);
      if (!items.length) return { text: "Abhi koi nayi khabar nahi hai." };
      return { text: "Taaza khabrein: " + items.map((i) => i.title).join(" | ") };
    }
    // v48/v49: sawal se din-daayra / pair / EA nikaalo — "kal", "is hafte", "pichhle mahine", "5 December", "pichhle 3 din" sab Naina khud samajhti hai
    const word = (...w: string[]) => w.some((x) => q.includes(" " + x + " ")); // poora shabd hi (kaise/kalpana jaise na mile)
    const today = this.dayOf(Math.floor(Date.now() / 1000), this.settings());
    const pr = parseRange(q, today);
    const wide = pr === "bad"; // samay ki baat hai par samajh nahi aayi ("1 se 5 tak") -> Gemini (ya Gemini band ho to mana)
    const rg = pr && pr !== "bad" ? pr : { from: today, to: today, label: "Aaj", today: true };
    const dayName = rg.label;
    const vo = this.vocab();
    let pair = vo.syms.find((x) => q.includes(" " + x.toLowerCase() + " ")) || "";
    if (!pair && has("gold", "sona", "सोना")) pair = "gold"; else if (!pair && has("silver", "chandi", "चांदी")) pair = "silver";
    const eaName = vo.eas.find((x) => { const n = this.learnNorm(x); return n.trim().length >= 3 && q.includes(n); }) || "";
    const tag = [pair ? (pair === "gold" ? "Gold" : pair === "silver" ? "Silver" : pair) : "", eaName ? eaName + " EA" : ""].filter(Boolean).join(", ");
    const tagS = tag ? ` (${tag})` : "";

    // v62: samajhne wala sawal ("stop loss aur take profit mein kya farq", "drawdown ka matlab") — hisaab wale jawab mein nahi, Gemini samjhaye
    if (/\b(farq|fark|difference|matlab|meaning|kya hota|kise kehte|kisko kehte|kya kehte|samjhao|samjha do|definition)\b/.test(q)
      || /\b(take profit|stop loss|takeprofit|stoploss)\b/.test(q)) return null;
    // Sabse achha / bura EA (aaj / kal)
    if (has("ea", "strategy") && has("achha", "accha", "best", "badhiya", "top", "bura", "kharab", "worst", "ghatiya") && !/\b(khatra|risk|kaise|kyun|kya hota)\b/.test(q)) { // v62: sirf "sabse" se nahi ("sabse bada khatra" galat milta tha)
      if (wide) return null;
      const r = this.rangeStats(rg.from, rg.to, pair, "");
      if (!r) return null;
      if (r.none) return { text: OLD_NONE };
      const ea = r.eaWise.filter((e) => e.band > 0).sort((a, b) => b.pnl - a.pnl);
      if (!ea.length) return { text: `${dayName} kisi EA ki band trade nahi — koi natija nahi.${r.note}` };
      const best = ea[0], worst = ea[ea.length - 1];
      const jh = (e: { jeet: number; haar: number }) => (e.jeet || e.haar ? `, ${e.jeet} jeet ${e.haar} haar` : "");
      if (has("bura", "kharab", "worst", "ghatiya") && ea.length > 1) return { text: `${dayName} sabse kam: ${worst.k} (${money(worst.pnl)}${jh(worst)}).${r.note}` };
      return { text: `${dayName} sabse achha: ${best.k} (${money(best.pnl)}${jh(best)}).` + (ea.length > 1 ? ` Sabse kam: ${worst.k} (${money(worst.pnl)}).` : "") + r.note };
    }
    // v66: "kis pair / kaunse account / sabse zyada" jaisi tulna — kul P&L wala taiyar jawab sawal ka jawab nahi (laptop / Gemini dekhe)
    // "555 magic wale EA ki…" / "1065 ki…" — khaas number jo pair/EA naam nahi: kul wala jawab galat hoga, laptop / Gemini dekhe
    const tulna = (/\b(kis|kaun|kaunsa|kaunse|kaunsi|which|sabse)\b/.test(q) && /\b(pair|pairs|symbol|account|accounts|khata|khate|ea|bot)\b/.test(q))
      || (/\b\d{3,}\b/.test(q.replace(/\d{4}-\d\d-\d\d|\b20\d\d\b/g, " ")) && !pair && !eaName);
    // Aaj ka profit / P&L
    if (!tulna && has("profit", "munafa", "faida", "pnl", "p n l", "kamaya", "kamai", "nuksan", "nuksaan", "loss", "ghata")) {
      if (wide) return null;
      const r = this.rangeStats(rg.from, rg.to, pair, eaName);
      if (!r) return null;
      if (r.none) return { text: OLD_NONE };
      if (rg.today && rg.from === rg.to) { // v58: aaj — band trades + khuli trades dono alag, phir jod
        const want = pair && pair !== "gold" && pair !== "silver" ? pair : pair === "gold" ? "XAUUSD" : pair === "silver" ? "XAGUSD" : "";
        const accs = this.accountRows().map((x) => this.accountView(x));
        const flOf = (a: { floating?: unknown; positions?: Array<{ symbol?: string; profit?: number; magic?: number }> }) => (want || eaName)
          ? (a.positions || []).filter((p) => (!want || symBase(String(p.symbol || "")) === want) && (!eaName || this.magicName(Number(p.magic), this.settings()).toLowerCase() === eaName.toLowerCase())).reduce((x, p) => x + (Number(p.profit) || 0), 0)
          : Number(a.floating) || 0;
        const fl = round2(accs.reduce((x, a) => x + flOf(a), 0));
        const kul = round2(r.kulPnl + fl);
        const age = this.dataAgeSec();
        return { text: `Aaj${tagS}: band hui trades se ${money(r.kulPnl)} (${r.band} band), khuli trades abhi ${money(fl)} — dono milakar ${money(kul)}.${r.note}${age !== null && age > 180 ? ` (Data ${Math.round(age / 60)} minute pehle ka hai.)` : ""}` };
      }
      return { text: `${dayName}${rg.today ? " ab tak" : ""} kul P&L${tagS}: ${money(r.kulPnl)}. ${r.band} trade band, ${r.khuli} khuli.${r.note}` };
    }
    // v48: Abhi khuli trades (positions) — "abhi kitni trade khuli hain"
    const khuliAbhi = /\b(khuli|khule|open) (hain|hai|he)\b/.test(q); // v66: "XAUUSD mein kitni trade khuli hain" = abhi khuli (aaj kitni khuli thi nahi)
    if (!tulna && has("trade", "trades", "sauda", "saude", "position", "positions") && (khuliAbhi || word("abhi", "position", "positions", "running", "chalu", "chal rahi", "chal rahe")) && !word("tak", "hui", "huin", "hue", "band", "lagi", "lagin")) { // "abhi tak kitni hui" = ginti, khuli nahi
      const accs = this.accountRows().map((r) => this.accountView(r));
      if (!accs.length) return { text: "Abhi koi account juda nahi dikh raha." };
      const want = pair && pair !== "gold" && pair !== "silver" ? pair : pair === "gold" ? "XAUUSD" : pair === "silver" ? "XAGUSD" : "";
      const cnt = (a: { positions: Array<{ symbol?: string }> }) => (a.positions || []).filter((p) => !want || symBase(String(p.symbol || "")) === want).length;
      const tot = accs.reduce((x, a) => x + cnt(a), 0);
      return { text: `Abhi${tagS} kul ${tot} trade khuli hain.` + (accs.length > 1 && tot ? " (" + accs.map((a) => `${a.name}: ${cnt(a)}`).slice(0, 5).join(", ") + ")" : "") };
    }
    // Aaj kitni trade
    if (!tulna && has("trade", "trades", "sauda", "saude") && has("kitni", "kitne", "kitna", "count", "ginti", "aaj") && !/\b(minus|plus|loss|profit|nuksan|nuksaan|ghate|ghata|faide|munafe)\b/.test(q)) { // v66: "kitni trades minus mein" = ginti nahi
      if (wide) return null;
      const r = this.rangeStats(rg.from, rg.to, pair, eaName);
      if (!r) return null;
      if (r.none) return { text: OLD_NONE };
      return { text: `${dayName}${tagS} ${r.khuli} trade khuli aur ${r.band} band hui.${r.note}` };
    }
    // Floating
    if (has("float", "floating")) {
      const accs = this.accountRows().map((r) => this.accountView(r));
      if (!accs.length) return { text: "Abhi koi account juda nahi dikh raha." };
      const tot = accs.reduce((x, a) => x + (Number(a.floating) || 0), 0);
      const per = accs.map((a) => `${a.name}: ${money(Number(a.floating) || 0)}`).slice(0, 5).join(", ");
      return { text: `Kul floating: ${money(tot)}.` + (accs.length > 1 ? ` (${per})` : "") };
    }
    // v48: Balance / equity
    if (word("balance", "equity", "baylens", "ikvity", "पूंजी", "बैलेंस")) {
      const accs = this.accountRows().map((r) => this.accountView(r));
      if (!accs.length) return { text: "Abhi koi account juda nahi dikh raha." };
      const n = (v: unknown) => Math.round(Number(v) * 100) / 100 || 0;
      return { text: accs.slice(0, 5).map((a) => `${a.name}: balance ${n(a.balance)}, equity ${n(a.equity)} ${a.currency || ""}`.trim()).join(". ") + "." };
    }
    // v61: "abhi kya ho raha hai" — 10 second ka saar (har account: khuli trades, floating, aaj band, margin, khatra)
    // v66: "haal / theek / kaisa / kaisi" akele = haal-chaal ("namaste, kaisi ho?") — saar tabhi jab account/trade ki baat ho ("account ka kya haal", "sab theek hai?")
    const statusWord = has("health", "sehat", "status", "haalat", "chal raha", "chal rahe", "ho raha", "saar", "update", "situation");
    const vagueWord = word("haal", "theek", "thik", "kaisa", "kaisi", "kaise");
    const aboutAcc = word("account", "accounts", "khata", "khaata", "khate", "trade", "trades", "ea", "bot", "market", "mt5", "sab", "portfolio", "position", "positions");
    if ((statusWord || (vagueWord && aboutAcc)) && this.feat("live")) {
      return { text: this.nowSummary() };
    }
    // v66: margin — har account ka margin level (sabse kam pehle)
    if (word("margin") && !word("call", "matlab", "kya hota", "samjhao")) {
      const accs = this.accountRows().map((r) => this.accountView(r));
      if (!accs.length) return { text: "Abhi koi account juda nahi dikh raha." };
      const ml = accs.map((a) => ({ n: a.name, m: Number(a.marginLevel) || 0, pos: (a.positions || []).length })).sort((x, y) => (x.m || 1e9) - (y.m || 1e9));
      return { text: ml.slice(0, 5).map((x) => x.pos && x.m ? `${x.n}: margin level ${Math.round(x.m)}%${x.m < 200 ? " — kam hai, dhyan dijiye" : ""}` : `${x.n}: koi trade khuli nahi, margin khaali`).join(". ") + "." };
    }
    // v66: kitne account jude hain
    if (word("account", "accounts", "khate", "khata") && word("kitne", "kitna", "kaun", "kaunse", "list", "jude", "juda")) {
      const accs = this.accountRows().map((r) => this.accountView(r));
      if (!accs.length) return { text: "Abhi koi account juda nahi dikh raha." };
      return { text: `${accs.length === 1 ? "1 account juda hai" : accs.length + " account jude hain"}: ${accs.slice(0, 8).map((a) => a.name + (a.running ? "" : " (MT5 band)")).join(", ")}.` };
    }
    // Pehle Gemini se seekhi hui sthir baat (milta-julta sawal) — to khud jawab
    const learned = this.learnedFind(this.learnNorm(text)); // seekhte waqt jaisa hi saaf kiya sawal
    if (learned) return { text: learned };
    return null; // samajh na aaya -> Gemini
  }

  // ---------- Seekhne wala dimaag: Gemini-answered STHIR Q&A yaad, agli baar khud (data/date/number wale kabhi nahi) ----------
  private learnNorm(s: string): string { return " " + String(s || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim() + " "; }
  private learnStable(q: string, a: string): boolean {
    if (/\d/.test(a) || /\d/.test(q)) return false; // koi bhi ank = badalne wala (profit/trade/price/%) -> yaad nahi
    if (/\b(aaj|kal|abhi|parson|today|now|is\s*hafte|this\s*week|tareekh|baje|minute|ghant)\b/i.test(q + " " + a)) return false; // samay-wala -> yaad nahi
    const al = a.trim().length;
    return al >= 12 && al <= 600; // bahut chhota/bada nahi
  }
  private learnMaybe(q: string, a: string) {
    try {
      if (this.plan().features.n_auto === false) return;
      if (!this.learnStable(q, a)) return;
      const qn = this.learnNorm(q), now = Date.now();
      let list: Array<{ qn: string; q: string; a: string; ts: number }>;
      try { list = JSON.parse(this.kvGet("learned") || "[]"); } catch { list = []; }
      list = list.filter((x) => x.qn !== qn && now - x.ts < 30 * 86400000); // same/purana hata
      list.push({ qn, q: q.slice(0, 200), a, ts: now });
      this.kvSet("learned", JSON.stringify(list.slice(-200)));
    } catch { /* seekhna best-effort */ }
  }
  private learnedFind(qSpaced: string): string | null {
    try {
      let list: Array<{ qn: string; a: string; ts: number }>;
      try { list = JSON.parse(this.kvGet("learned") || "[]"); } catch { return null; }
      if (!list.length) return null;
      const now = Date.now();
      const toks = (s: string) => new Set(s.split(" ").filter((w) => w.length > 2));
      const qt = toks(qSpaced);
      if (qt.size < 2) return null;
      let best: { a: string; score: number } | null = null;
      for (const x of list) {
        if (now - x.ts > 30 * 86400000) continue;
        const xt = toks(x.qn);
        let inter = 0; for (const w of qt) if (xt.has(w)) inter++;
        const uni = new Set([...qt, ...xt]).size;
        const score = uni ? inter / uni : 0;
        if (!best || score > best.score) best = { a: x.a, score };
      }
      return best && best.score >= 0.6 ? best.a : null; // pakka match hi, warna Gemini
    } catch { return null; }
  }

  // ---------- Data ki gehri samajh: cycles aur trades (Naina zaroorat par khud maangti hai) ----------
  /** "aaj" / "kal" / "parson" / YYYY-MM-DD -> din */
  private parseDay(v: unknown, fallback: string): string {
    const t = String(v ?? "").trim().toLowerCase();
    const s = this.settings(), now = Math.floor(Date.now() / 1000);
    if (!t || /^(aaj|today|आज)$/.test(t)) return fallback;
    if (/^(kal|yesterday|कल)$/.test(t)) return this.dayOf(now - 86400, s);
    if (/^(parson|परसों)$/.test(t)) return this.dayOf(now - 2 * 86400, s);
    const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? t : fallback;
  }
  /** Din (user ke time zone) ki shuruaat — unix sec */
  private dayStart(day: string): number { return Math.floor(Date.parse(day + "T00:00:00Z") / 1000) - this.settings().tzOffsetMin * 60; }
  /** account filter: naam / login / id ka hissa */
  private matchAccounts(q: unknown): string[] {
    const all = this.accountRows().map((r) => String(r.id));
    const t = String(q ?? "").trim().toLowerCase();
    if (!t) return all;
    const s = this.settings();
    const hit = all.filter((id) => id.toLowerCase().includes(t) || this.accName(id, s).toLowerCase().includes(t));
    return hit.length ? hit : all.filter((id) => this.accName(id, s).toLowerCase().split(/\s+/).some((w) => t.includes(w) && w.length > 2));
  }
  private dataQuery(tool: string, a: Record<string, unknown>): unknown {
    const s = this.settings(), now = Math.floor(Date.now() / 1000), today = this.dayOf(now, s);
    let from = this.parseDay(a.from, today), to = this.parseDay(a.to, a.from ? from : today);
    if (from > to) [from, to] = [to, from];
    const fromTs = this.dayStart(from), toTs = this.dayStart(to) + 86400 - 1;
    const accs = this.matchAccounts(a.account);
    if (!accs.length) return { error: "koi account nahi mila", accounts: this.accountRows().map((r) => this.accName(String(r.id), s)) };
    const eaQ = String(a.ea ?? "").trim().toLowerCase();
    const symQ = String(a.pair ?? a.symbol ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    // pair: "gold" = XAUUSD, "silver" = XAGUSD; broker ke aage-peeche ke akshar (XAUUSDm, XAUUSD.r) bhi chalein
    const symWant = symQ === "gold" || symQ === "sona" ? "xauusd" : symQ === "silver" || symQ === "chandi" ? "xagusd" : symQ;
    const eaOk = (d: { magic: number; symbol: string }) =>
      (!eaQ || String(d.magic) === eaQ || this.magicName(d.magic, s).toLowerCase().includes(eaQ)) &&
      (!symWant || String(d.symbol || "").toLowerCase().replace(/[^a-z0-9]/g, "").includes(symWant));
    const name = (id: string) => this.accName(id, s);
    const ph = accs.map(() => "?").join(",");
    if (tool === "trade_data") {
      const rows = this.ctx.storage.sql.exec(`SELECT * FROM trades WHERE account IN (${ph}) AND ts BETWEEN ? AND ? ORDER BY ts LIMIT 20000`, ...accs, fromTs, toTs).toArray() as unknown as DealRow[];
      const ds = rows.filter((d) => eaOk(d)).map((d) => ({ ...d, account: name(d.account) }));
      const oldNote = from < this.dayOf(now - (KEEP_DAYS - 1) * 86400, s) ? `trades sirf pichhle ${KEEP_DAYS} din ki rehti hain — usse purane din ke liye din_saar tool` : "";
      return { daayra: { from, to }, accounts: accs.map(name), filter: { ea: eaQ || "sab", pair: symWant || "sab" }, ...(oldNote ? { note: oldNote } : {}), ...tradeStats(ds, (m) => this.magicName(m, s)), currency: this.accountRows().find((r) => accs.includes(String(r.id)))?.currency || "" };
    }
    // cycle_data: cycle sahi ginne ke liye pichhli deals bhi (daayre se 7 din pehle tak)
    const rows = this.ctx.storage.sql.exec(`SELECT * FROM trades WHERE account IN (${ph}) AND ts BETWEEN ? AND ? ORDER BY ts LIMIT 50000`, ...accs, fromTs - 7 * 86400, toTs).toArray() as unknown as DealRow[];
    let cs: Cycle[] = computeCycles(rows.filter((d) => eaOk(d)), (t) => this.dayOf(t, s), (m) => this.magicName(m, s), now)
      .filter((c) => c.start <= toTs && (c.end ?? now) >= fromTs);
    const only = String(a.sirf ?? "").toLowerCase();
    if (/munafa|profit/.test(only)) cs = cs.filter((c) => c.status === "munafa");
    else if (/nuksaan|loss/.test(only)) cs = cs.filter((c) => c.status === "nuksaan");
    else if (/chal|open|running/.test(only)) cs = cs.filter((c) => c.end === null);
    // Drawdown: cycle ke dauraan account ka sabse kam floating (sirf jawab wali cycles). Report zyada maang sakti hai (limit, 300 tak)
    const limit = Math.max(1, Math.min(300, Number(a.limit) || 40));
    const shown = cs.slice(-limit);
    for (const c of shown) {
      const r = this.ctx.storage.sql.exec(`SELECT MIN(floating) AS m FROM floats WHERE account = ? AND day BETWEEN ? AND ? AND ts BETWEEN ? AND ?`, // v64: din ka daayra = index se sirf un dino ki lines
        c.account, this.dayOf(c.start - 86400, s), this.dayOf((c.end ?? now) + 86400, s), c.start, c.end ?? now).toArray()[0];
      c.maxDrawdown = r && r.m !== null && r.m !== undefined ? Math.round(Number(r.m) * 100) / 100 : null;
    }
    const multiEa = new Set(cs.map((c) => c.account + "|" + c.magic)).size > new Set(cs.map((c) => c.account)).size;
    examineCycles(shown); // har cycle ki alag jaanch (apne account + pair + EA ki baaki cycles se tulna)
    return {
      daayra: { from, to }, accounts: accs.map(name), filter: { ea: eaQ || "sab", pair: symWant || "sab", sirf: only || "sab" }, currency: this.accountRows().find((r) => accs.includes(String(r.id)))?.currency || "",
      saar: cycleStats(cs.map((c) => ({ ...c, account: name(c.account) }))),
      groups: cycleGroups(shown.map((c) => ({ ...c, account: name(c.account) }))), // har account + pair + EA ka alag hisaab
      cycles: shown.map((c) => ({ ...c, account: name(c.account), start: this.timeStr(c.start), end: c.end === null ? null : this.timeStr(c.end) })),
      note: [cs.length > limit ? `kul ${cs.length} cycles — yahan aakhri ${limit} ka byora` : "", multiEa ? "ek account mein kai EA — maxDrawdown poore account ka floating hai" : "", cs.some((c) => c.partial) ? "partial=true wali cycle ka shuru ka data nahi tha (ginti adhoori)" : ""].filter(Boolean).join("; "),
    };
  }
  private timeStr(ts: number): string {
    return new Date((ts + this.settings().tzOffsetMin * 60) * 1000).toISOString().slice(0, 16).replace("T", " ");
  }
  /** Prompt ke liye aaj ki cycles ka chhota saar (jaldi wale sawalon ke liye — baaki ke liye cycle_data tool) */
  private ctCache: { ts: number; v: string } | null = null;
  private cyclesToday(): string {
    // v39: har message par 50,000 line scan na ho — 10 min cache (Cloudflare "rows read" bachane ke liye)
    if (this.ctCache && Date.now() - this.ctCache.ts < 600000) return this.ctCache.v;
    const out = this.cyclesTodayFresh();
    this.ctCache = { ts: Date.now(), v: out };
    return out;
  }
  private cyclesTodayFresh(): string {
    try {
      const r = this.dataQuery("cycle_data", {}) as { saar?: unknown; cycles?: Array<Record<string, unknown>>; currency?: string };
      if (!r.cycles || !r.cycles.length) return "Aaj abhi koi cycle nahi.";
      const last = r.cycles.slice(-6).map((c) => ({ no: c.no, account: c.account, ea: c.ea, symbol: c.symbol, start: c.start, end: c.end, minutes: c.minutes, entries: c.entries, maxOpenLots: c.maxOpenLots, pnl: c.pnl, maxDrawdown: c.maxDrawdown, status: c.status, jaanch: c.jaanch }));
      const g = (r as { groups?: unknown }).groups;
      return JSON.stringify({ currency: r.currency, saar: r.saar, groups: g, aakhriCycles: last });
    } catch { return ""; }
  }
  /** Chat (likh kar) ke liye tools: Naina zaroorat par khud bulati hai */
  /** v63: purane din ka hisaab (roz ke saar se) — likhit baat aur Live awaaz dono yahi istemaal karte hain */
  private dinSaar(a: Record<string, unknown>): Record<string, unknown> {
    const s0 = this.settings(), today = this.dayOf(Math.floor(Date.now() / 1000), s0);
    let from = this.parseDay(a.from, today), to = this.parseDay(a.to, a.from ? from : today);
    if (from > to) [from, to] = [to, from];
    const r = this.rangeStats(from, to, String(a.pair || ""), String(a.ea || ""));
    return r ? { daayra: { from, to }, ...r } : { error: "purane din ke liye pair aur EA ek saath nahi milte — ek hi filter lagao" };
  }

  private chatTools(): ToolSpec[] {
    const f = (k: string) => this.feat(k);
    const t: ToolSpec[] = [];
    const band = { error: "Ye suvidha aapke plan mein band hai" };
    // data
    const dk: string[] = [];
    if (f("report") || f("trades")) dk.push("cycles", "trades", "purane_din");
    if (f("h_story")) dk.push("kahani");
    if (f("live")) dk.push("taaza");
    if (dk.length) t.push({ decl: dataTool(dk), run: async (a) => {
      const k = String(a.kaam || ""); if (!dk.includes(k)) return band;
      return k === "cycles" ? this.dataQuery("cycle_data", a) : k === "trades" ? this.dataQuery("trade_data", a) : k === "purane_din" ? this.dinSaar(a)
        : k === "kahani" ? this.storyOf(a.account) : await this.taazaResult();
    } });
    // ea
    const ek: string[] = [];
    if (f("h_doctor")) ek.push("jaanch", "samajh");
    if (f("h_events")) ek.push("ghatna");
    if (f("h_csv")) ek.push("diary");
    if (f("h_setfile") || f("h_setcheck") || f("h_docs")) ek.push("files");
    if (ek.length) t.push({ decl: eaTool(ek), run: async (a) => {
      const k = String(a.kaam || ""); if (!ek.includes(k)) return band;
      return k === "jaanch" ? this.eaDoctor(a) : k === "samajh" ? this.eaCard(a) : k === "ghatna" ? this.eaEvents(a) : k === "diary" ? this.eaDiary(a) : this.eaFiles(String(a.khoj || ""));
    } });
    // khabar
    const kk: string[] = [];
    if (f("k_search")) kk.push("dhundo");
    if (f("k_allnews")) kk.push("sunao");
    if (f("k_newshist")) kk.push("itihaas");
    if (kk.length) t.push({ decl: khabarTool(kk), run: async (a) => {
      const k = String(a.kaam || ""); if (!kk.includes(k)) return band;
      return k === "dhundo" ? this.newsSearch(String(a.query || "")) : k === "sunao" ? { khabrein: await this.allNewsNext(3) } : this.newsHistQuery(a);
    } });
    if (f("n_notes")) t.push({ decl: YAAD_TOOL, run: async (a) => { // text chat = owner ki baatein
      const k = String(a.kaam || "");
      if (k === "rakho") { const w = this.curWho; return this.ownerNotesAdd((w && w.role !== "malik" ? `${w.name} ne kaha: ` : "") + String(a.baat || "")); }
      if (k === "dekho") return { baatein: this.ownerNotesGet() };
      if (k === "hatao") return this.ownerNotesClear();
      return { error: "kaam: rakho / dekho / hatao" };
    } });
    if (f("report") || f("trades")) t.push({ decl: SETTING_TOOL, run: async (a) => {
      const r = this.settingChange({ key: String(a.key || ""), value: String(a.value ?? ""), account: a.account ? String(a.account) : undefined });
      if (r.client && this.curConn) this.send(this.curConn, { t: "client_setting", ...r.client }); // Meeting mode: sirf poochhne wale device par
      return { ok: r.ok, text: r.text };
    } });
    return t;
  }

  /** v65: ea_files tool — wahi .set files aur EA jaankari jo pehle har sawal ki hidayat mein jaati thi (wahi had: 3 x 12k, 60k) */
  private eaFiles(khoj: string): Record<string, unknown> {
    const f = (k: string) => this.feat(k);
    const k = khoj.toLowerCase();
    const wantSet = !/qaid|rule|niyam|ssd|jaankari/.test(k) || /set/.test(k);
    const wantDocs = !/^\s*set/.test(k) || /qaid|rule|niyam|ssd|jaankari/.test(k);
    const out: Record<string, unknown> = {};
    if (wantSet && (f("h_setfile") || f("h_setcheck"))) out.setFiles = this.sql<Row>`SELECT account, name, content FROM presets ORDER BY ts DESC LIMIT 3`.map((p) => ({ account: p.account, naam: p.name, inputs: String(p.content).slice(0, 12000) }));
    if (wantDocs && f("h_docs")) {
      let left = 60000;
      out.jaankari = this.sql<Row>`SELECT name, text FROM docs ORDER BY name`.map((d) => { const t = String(d.text).slice(0, Math.max(0, left)); left -= t.length; return { naam: d.name, text: t }; }).filter((d) => d.text);
    }
    if (!out.setFiles && !out.jaankari) out.note = "Koi .set file ya EA ki jaankari abhi nahi daali gayi";
    return out;
  }

  // ---- Owner ki yaad rakhi baatein (text chat). Malik ki awaaz wale khate mein (ho to), warna alag KV. 1 hafta baad apne aap gayab.
  private ownerNotesGet(): string[] {
    const now = Date.now(), wk = 7 * 86400000;
    const m = this.voices().find((v) => v.role === "malik" && Array.isArray(v.notes) && v.notes.length);
    let raw: Array<{ text: string; ts: number }> = [];
    if (m && m.notes) raw = m.notes;
    else { try { raw = JSON.parse(this.kvGet("owner_notes") || "[]"); } catch { raw = []; } }
    return raw.filter((n) => n && n.text && now - (Number(n.ts) || 0) < wk).map((n) => String(n.text));
  }
  private ownerNotesAdd(text: string): { ok: boolean; note: string } {
    text = text.trim().slice(0, 240);
    if (!text) return { ok: false, note: "khaali baat" };
    const now = Date.now(), wk = 7 * 86400000, fresh = (n: { ts: number }) => now - (Number(n.ts) || 0) < wk;
    const entry = { id: "n" + now.toString(36), text, ts: now };
    const list = this.voices();
    const m = list.find((v) => v.role === "malik");
    if (m) {
      m.notes = [...((m.notes || []).filter(fresh)), entry].slice(-20);
      this.kvSet("voices", JSON.stringify(list));
      this.all({ t: "voices", voices: list });
    } else {
      let own: Array<{ id: string; text: string; ts: number }>; try { own = JSON.parse(this.kvGet("owner_notes") || "[]"); } catch { own = []; }
      own = [...own.filter(fresh), entry].slice(-20);
      this.kvSet("owner_notes", JSON.stringify(own));
    }
    return { ok: true, note: "yaad rakh liya" };
  }
  /**
   * v52: setting badlo — kya badla, pehle kya tha, ab kya, aur ASAR. who = awaaz se pehchaana insaan (text chat = malik).
   * Lautata hai { ok, text, client? } — client = sirf us device ki cheez (mode) jo app khud karega.
   */
  /** v54: settings bolkar batana (kuch nahi badalta). topic: all / alert / had / samay / raftaar / naam */
  private settingsText(topic: string, cur: Settings): string {
    const t = topic || "all", all = /all|sab|saari|sari|^$/.test(t);
    const parts: string[] = [];
    const alerts = SETTING_DEFS.filter((d) => d.kind === "bool" && d.key.startsWith("alert") && !(d.feat && !this.feat(d.feat)));
    if (all || /alert/.test(t)) {
      const on = alerts.filter((d) => cur[d.key as keyof Settings] !== false).map((d) => d.name.replace(/ ka alert$| alert$/i, ""));
      const off = alerts.filter((d) => cur[d.key as keyof Settings] === false).map((d) => d.name.replace(/ ka alert$| alert$/i, ""));
      parts.push(off.length ? `Alert chalu: ${on.join(", ") || "koi nahi"}. Band: ${off.join(", ")}.` : `Saare ${on.length} alert chalu hain.`);
    }
    if (all || /had|limit|float/.test(t)) {
      const own = Object.entries(cur.floatLimits).map(([id, v]) => `${this.accName(id, cur)} ${fmt(v)}`);
      parts.push(`Floating ki had ${fmt(cur.floatLimit)}${own.length ? ` (alag had: ${own.join(", ")})` : ""}.`);
    }
    if (all || /samay|time|minute|second|error|trade/.test(t))
      parts.push(`Data ruka alert ${cur.silentMin} minute par, log khamosh ${cur.logSilenceMin ? cur.logSilenceMin + " minute par" : "band"}, ek hi error ${cur.errRepeatSec} second mein ek baar, ${cur.burstGroup} se zyada trade ek saath = ek alert.`);
    if (all || /shabd|keyword/.test(t)) parts.push(`Log ke khaas shabd: ${cur.logKeywords.join(", ") || "koi nahi"}.`);
    if (all || /raftaar|speed|awaaz|bol/.test(t)) parts.push(`Bolne ki raftaar "${rateWord(Number(cur.voiceRate) || 0.85)}"${this.feat("n_voiceid") ? `, awaaz-lock ${cur.voiceLock ? "chalu" : "band"}` : ""}.`);
    if (all || /naam|name/.test(t)) {
      const an = Object.entries(cur.accountNames).map(([id, n]) => `${id.split("@")[0]} = ${n}`), mn = Object.entries(cur.magicNames).map(([m, n]) => `${m} = ${n}`);
      if (an.length || mn.length || !all) parts.push(`Naam: ${an.concat(mn).join(", ") || "koi naam nahi rakha"}.`);
    }
    return parts.join(" ") + (all ? " Koi bhi badalni ho to boliye." : "");
  }
  settingChange(c: SetCmd, who: { name: string; role: string } | null = this.curWho, conn: Connection | null = this.curConn): { ok: boolean; text: string; client?: Record<string, unknown> } {
    const cur = this.settings();
    const nm = (k: string) => SETTING_DEFS.find((d) => d.key === k);
    const save = (patch: Partial<Settings>) => {
      const next = sanitizeSettings({ ...cur, ...patch } as Settings);
      this.kvSet("settings", JSON.stringify(next)); this.sumReset(); // v64
      this.all({ t: "settings", settings: next });
      this.toReporters({ t: "cfg", live: this.appCount() > 0, cfg: this.reporterCfg() });
      return next;
    };
    const val = String(c.value ?? "").trim().toLowerCase();
    const isOn = /^(on|chalu|true|haan|yes|1|shuru)$/.test(val), isOff = /^(off|band|false|nahi|no|0)$/.test(val);
    const featOff = (f?: string) => !!f && !this.feat(f);
    const planMsg = (n: string) => `${n} aapke plan mein band hai — ise main nahi badal sakti. Jinhone aapko app diya, unse baat kijiye.`;
    if (c.key === "mode") { // sirf is device par
      const m = val === "notify" || val === "meeting" ? "notify" : "voice";
      return { ok: true, client: { mode: m }, text: m === "notify" ? "Ho gaya: is device par Meeting mode. Asar: yahan alert sirf notification se aayenge, main bolungi nahi (baaki devices par pehle jaisa)." : "Ho gaya: is device par Awaaz mode. Asar: yahan alert notification ke saath bol kar bhi bataungi." };
    }
    // v54: sirf batana (sawal) — kuch nahi badalta
    if (c.key === "show") return { ok: true, text: this.settingsText(val, cur) };
    // v54: is device ki cheezein (sirf poochhne wale phone/computer par)
    if (c.key === "alertVoice") {
      const auto = /auto|apne aap|default|pehle|normal/.test(val);
      const av = conn ? Number((conn.state as { av?: number } | null)?.av ?? -1) : -1; // -1 = pata nahi (purana app)
      if (!auto && av >= 0 && av < 2) return { ok: false, text: "Is device par alert ke liye chunne ko doosri awaaz nahi hai — yahan phone/computer ki apni ladki ki awaaz hi bolti hai. Raftaar badalni ho to 'dheere bolo' ya 'tez bolo' kahiye." };
      return { ok: true, client: { alertVoice: auto ? "auto" : "next" }, text: auto
        ? "Ho gaya: is device par alert ki awaaz 'apne aap' wali kar di. Asar: alert phir se apne aap chuni ladki ki awaaz mein bole jaayenge (baaki devices par pehle jaisa)."
        : "Is device par alert ki agli awaaz chun di — naya naam screen par dikhega. Asar: ab alert is nayi awaaz mein bole jaayenge (baaki devices par pehle jaisa). Pasand na aaye to 'awaaz phir badlo' ya 'apne aap wali awaaz karo' boliye." };
    }
    if (c.key === "listen") {
      if (!this.feat("n_voice")) return { ok: false, text: planMsg("Bol kar baat") };
      if (!isOn && !isOff) return { ok: false, text: "Mic se sunna chalu karun ya band? Saaf boliye." };
      return { ok: true, client: { listen: isOn }, text: isOn
        ? "Ho gaya: is device par mic se sunna chalu. Asar: 'Naina' bulate hi main sunungi."
        : "Ho gaya: is device par mic se sunna band (2-3 second mein). Asar: ab 'Naina' bulane par main nahi sunungi, alert pehle jaise aate rahenge. Wapas chalu karne ke liye mic wala button dabaiye ya likh kar 'sunna chalu karo' kahiye." };
    }
    if (c.key === "speakerRemove") {
      if (!this.feat("n_voiceid")) return { ok: false, text: planMsg("Awaaz pehchaan") };
      if (who && who.role !== "malik") return { ok: false, text: "Awaaz-pehchaan ki list se kisi ko sirf malik hata sakte hain." };
      const q = String(c.value || "").trim().toLowerCase();
      const list = this.voices();
      const hit = q ? list.filter((v) => v.name.toLowerCase() === q || v.name.toLowerCase().split(/\s+/)[0] === q.split(/\s+/)[0]) : [];
      if (!hit.length) return { ok: false, text: q ? `"${c.value}" naam ki awaaz meri list mein nahi hai.` + (list.length ? ` List mein: ${list.map((v) => v.name).join(", ")}.` : "") : "Kiski awaaz hataun? Naam boliye." };
      if (hit.length > 1) return { ok: false, text: `Is naam se ${hit.length} log hain (${hit.map((v) => v.name).join(", ")}) — poora naam boliye.` };
      const v = hit[0];
      if (v.role === "malik" && list.filter((x) => x.role === "malik").length === 1)
        return { ok: false, text: `${v.name} akele malik hain — inhe main bolkar nahi hataungi (hatane par jo pehle bolega wahi malik ban jaayega). Zaroori ho to Settings → Awaaz pehchaan mein 'Hatao' dabaiye.` };
      const left = list.filter((x) => x.id !== v.id);
      this.kvSet("voices", JSON.stringify(left));
      this.all({ t: "voices", voices: left, removed: [v.id] });
      return { ok: true, text: `Ho gaya: ${v.name} (${v.role === "malik" ? "malik" : "mehmaan"}) ki awaaz pehchaan list se hata di. Asar: ab main unki awaaz nahi pehchaanungi${cur.voiceLock ? " — awaaz-lock chalu hai, isliye unse baat nahi karungi jab tak malik ijazat na dein" : ""}; unki yaad rakhi baatein bhi hat gayi.` };
    }
    if (c.key === "floatLimitReset") {
      if (featOff("a_float")) return { ok: false, text: planMsg("Floating ki had") };
      const id = c.account ? this.matchAccounts(String(c.account))[0] : undefined;
      if (!id) return { ok: false, text: "Kis account ki alag had hataun? Account ka naam ya number boliye." };
      if (cur.floatLimits[id] === undefined) return { ok: true, text: `${this.accName(id, cur)} ki koi alag had nahi hai — pehle se sab wali had ${fmt(cur.floatLimit)} chal rahi hai.` };
      const old = cur.floatLimits[id]; const nx = { ...cur.floatLimits }; delete nx[id];
      save({ floatLimits: nx });
      return { ok: true, text: `Ho gaya: ${this.accName(id, cur)} ki alag had ${fmt(old)} hata di. Asar: is account par ab sab wali had ${fmt(cur.floatLimit)} chalegi.` };
    }
    if (c.key === "accountNameRemove" || c.key === "magicNameRemove") {
      if (c.key === "magicNameRemove") {
        const mg = String(c.account || c.value || "").replace(/\D/g, "");
        if (!mg || !cur.magicNames[mg]) return { ok: false, text: mg ? `Magic ${mg} ka koi naam rakha hi nahi hai.` : "Kis magic number ka naam hataun?" };
        const old = cur.magicNames[mg]; const nx = { ...cur.magicNames }; delete nx[mg];
        save({ magicNames: nx });
        return { ok: true, text: `Ho gaya: magic ${mg} ka naam "${old}" hata diya. Asar: alert aur report mein ab ye EA sirf magic ${mg} se dikhega.` };
      }
      const id = String(c.account || c.value || "").trim() ? this.matchAccounts(String(c.account || c.value))[0] : undefined;
      if (!id) return { ok: false, text: "Ye account nahi mila — account number dobara boliye." };
      if (!cur.accountNames[id]) return { ok: true, text: `Account ${id.split("@")[0]} ka koi alag naam nahi hai — kuch nahi badla.` };
      const old = cur.accountNames[id]; const nx = { ...cur.accountNames }; delete nx[id];
      save({ accountNames: nx });
      return { ok: true, text: `Ho gaya: account ${id.split("@")[0]} ka naam "${old}" hata diya. Asar: alert aur report mein ab ye account number se dikhega.` };
    }
    if (c.key === "allAlerts") {
      if (!isOn && !isOff) return { ok: false, text: "Saare alert chalu karun ya band? Saaf boliye." };
      const keys = SETTING_DEFS.filter((d) => d.key.startsWith("alert") && !featOff(d.feat)).map((d) => d.key);
      const patch: Record<string, boolean> = {}; for (const k of keys) patch[k] = isOn;
      save(patch as Partial<Settings>);
      return { ok: true, text: isOn ? `Ho gaya: saare ${keys.length} alert chalu. Asar: har trade, cycle, galti aur khatre par alert aayega.` : `Ho gaya: saare ${keys.length} alert band. Asar: ab koi alert nahi aayega — trade, galti ya stop-out ka khatra bhi nahi bataungi. Ye khatarnak hai; zaroorat ho to "saare alert chalu karo" boliye.` };
    }
    if (c.key === "accountName" || c.key === "magicName") {
      const name = String(c.value || "").trim().slice(0, 60);
      if (!name) return { ok: false, text: "Naam kya rakhun? Saaf boliye." };
      if (c.key === "magicName") {
        const mg = String(c.account || "").replace(/\D/g, "");
        if (!mg) return { ok: false, text: "Kis magic number ka naam? Number boliye." };
        const old = cur.magicNames[mg];
        if (old === name) return { ok: true, text: `Magic ${mg} ka naam pehle se "${name}" hai — kuch nahi badla.` };
        save({ magicNames: { ...cur.magicNames, [mg]: name } });
        return { ok: true, text: `Ho gaya: magic ${mg} ka naam ${old ? `"${old}" se ` : ""}"${name}" kiya. Asar: alert, report aur jawab mein ab ye EA "${name}" naam se dikhega.` };
      }
      const id = String(c.account || "").trim() ? this.matchAccounts(String(c.account))[0] : undefined;
      if (!id) return { ok: false, text: "Ye account nahi mila — account number dobara boliye." };
      const old = cur.accountNames[id];
      if (old === name) return { ok: true, text: `Is account ka naam pehle se "${name}" hai — kuch nahi badla.` };
      save({ accountNames: { ...cur.accountNames, [id]: name } });
      return { ok: true, text: `Ho gaya: account ${id.split("@")[0]} ka naam ${old ? `"${old}" se ` : ""}"${name}" rakha. Asar: alert aur report mein ab ye account "${name}" naam se dikhega.` };
    }
    if (c.key === "keywordAdd" || c.key === "keywordRemove") {
      if (featOff("a_keyword")) return { ok: false, text: planMsg("Log ke khaas shabd ka alert") };
      const w = String(c.value || "").trim().slice(0, 40);
      if (!w) return { ok: false, text: "Kaun sa shabd? Saaf boliye." };
      const list = cur.logKeywords.filter((x) => x.toLowerCase() !== w.toLowerCase());
      if (c.key === "keywordAdd") list.push(w);
      save({ logKeywords: list });
      return { ok: true, text: c.key === "keywordAdd" ? `Ho gaya: log ke khaas shabd mein "${w}" joda. Asar: EA ke log mein "${w}" aate hi alert aayega.` : `Ho gaya: "${w}" khaas shabd se hataya. Asar: ab is shabd par alert nahi aayega.` };
    }
    const d = nm(c.key);
    if (!d) return { ok: false, text: "Ye setting mujhe samajh nahi aayi — dobara boliye, jaise 'trade lagne ka alert band karo' ya 'floating ki had 300 kar do'." };
    if (featOff(d.feat)) return { ok: false, text: planMsg(d.name) };
    if (d.malik && who && who.role !== "malik") return { ok: false, text: `${d.name} sirf malik badal sakte hain.` };
    const key = d.key as keyof Settings;
    if (d.kind === "bool") {
      if (!isOn && !isOff) return { ok: false, text: `${d.name} chalu karun ya band? Saaf boliye.` };
      const old = cur[key] !== false;
      if (old === isOn) return { ok: true, text: `${d.name} pehle se ${isOn ? "chalu" : "band"} hai — kuch nahi badla.` };
      save({ [key]: isOn } as Partial<Settings>);
      return { ok: true, text: `Ho gaya: ${d.name} ${isOn ? "chalu" : "band"} kiya (pehle ${old ? "chalu" : "band"} tha). Asar: ${isOn ? d.on : d.off}.` };
    }
    if (d.kind === "rate") {
      const old = Number(cur.voiceRate) || 0.85;
      let v = /dheere|slow|kam/.test(val) ? old - 0.15 : /tez|fast|zyada/.test(val) ? old + 0.15 : /normal|default|pehle/.test(val) ? 0.85 : Number(val);
      if (!Number.isFinite(v)) return { ok: false, text: "Dheere bolun, tez, ya normal?" };
      v = Math.round(Math.min(1.4, Math.max(0.6, v)) * 100) / 100;
      if (v === old) return { ok: true, text: v <= 0.6 ? "Main pehle se sabse dheere bol rahi hoon." : v >= 1.4 ? "Main pehle se sabse tez bol rahi hoon." : "Raftaar pehle jaisi hi hai." };
      save({ voiceRate: v });
      return { ok: true, text: `Ho gaya: bolne ki raftaar badli — ab "${rateWord(v)}" (pehle "${rateWord(old)}"). Asar: ${d.impact!(v)}.` };
    }
    const n = Number(String(c.value || "").replace(/[^\d.\-]/g, ""));
    if (!Number.isFinite(n) || String(c.value || "").trim() === "") return { ok: false, text: `${d.name} kitna rakhun? Number boliye.` };
    if (d.kind === "limit") {
      const v = -Math.abs(n);
      if (c.account) {
        const id = this.matchAccounts(String(c.account))[0];
        if (!id) return { ok: false, text: "Ye account nahi mila — account ka naam ya number dobara boliye." };
        const old = cur.floatLimits[id] ?? cur.floatLimit;
        save({ floatLimits: { ...cur.floatLimits, [id]: v } });
        return { ok: true, text: `Ho gaya: ${this.accName(id, cur)} ki floating ki had ${fmt(old)} se ${fmt(v)} ki. Asar: is account mein ${d.impact!(v)}.` };
      }
      const old = cur.floatLimit;
      save({ floatLimit: v });
      return { ok: true, text: `Ho gaya: floating ki had ${fmt(old)} se ${fmt(v)} ki. Asar: ${d.impact!(v)}${Object.keys(cur.floatLimits).length ? " (jin accounts ki alag had hai, unpar unki apni had chalegi)" : ""}.` };
    }
    const v = Math.round(Math.min(d.max ?? 1e9, Math.max(d.min ?? 0, n)));
    const old = Number(cur[key]);
    save({ [key]: v } as Partial<Settings>);
    return { ok: true, text: `Ho gaya: ${d.name} ${old} se ${v} ${d.unit || ""} kiya. Asar: ${d.impact!(v)}.` };
  }

  /** v49: "yaad rakhna / note kar lo ..." -> save; "maine kya yaad rakhne ko kaha tha" -> sunao; "baatein bhula do" -> mitao */
  private notesLocal(raw: string, q: string): { text: string } | null {
    const has = (...w: string[]) => w.some((x) => q.includes(" " + x + " "));
    const SAVE = /(yaad\s+rakh(na|no|o|iye|ie|ega|en|lo|\s+lo|\s+lena|\s+lijiye)|note\s+(kar|kr)\s*(lo|lena|lijiye|o)?|note\s+karo|likh\s*(lo|lena|lijiye)|याद\s*रख(ना|ो|\s*लो|\s*लेना|िए)|नोट\s*कर\s*(लो|लें|लीजिए)?|लिख\s*(लो|लें|लीजिए)|remember\s+(this|that|it)|\bremember\b)/i;
    if (SAVE.test(raw)) {
      let body = raw.replace(SAVE, " ")
        .replace(/^\s*(naina|नैना)[\s,!.]*/i, "")
        .replace(/^[\s,:\-–]*(ki|ke|ke liye|ye|yeh|that|ये|यह|कि|के)\b[\s,:\-–]*/i, "")
        .replace(/[\s,:\-–]*\b(ki|ke|ko|ye|yeh|baat|ये|यह|बात|कि)\s*$/i, "")
        .replace(/\s+/g, " ").trim()
        .replace(/^[\s,:;.\-–]+|[\s,:;\-–]+$/g, "").replace(/[.\s]+$/, ""); // aage-peeche ke : , . hatao
      if (body.replace(/[^\p{L}\p{N}]/gu, "").length < 3) return { text: "Kya yaad rakhun? 'Yaad rakhna' ke saath baat boliye — jaise: yaad rakhna kal subah broker ko call karna hai." };
      const w = this.curWho;
      const r = this.ownerNotesAdd((w && w.role !== "malik" ? `${w.name} ne kaha: ` : "") + body);
      return { text: r.ok ? `Theek hai, yaad rakh liya: ${body.slice(0, 240)}. Ek hafte tak yaad rahegi.` : "Ye baat yaad nahi rakh paayi, phir se boliye." };
    }
    const noteWord = has("note", "notes", "baatein", "baaten", "baate", "baat", "yaad", "नोट", "बातें", "याद");
    if (noteWord && has("bhula", "bhool", "bhul", "hata", "hatao", "mita", "mitao", "delete", "clear", "भुला", "भूल", "हटा", "मिटा") && !has("seekhi", "seekh", "learned")) {
      this.ownerNotesClear();
      return { text: "Theek hai, saari yaad rakhi baatein hata di." };
    }
    const recall = (has("yaad") && has("kaha", "bola", "boli", "rakhne", "rakhi", "rakha", "rakhwaya", "dilao", "dila", "dilaao"))
      || (has("note", "notes", "नोट") && has("batao", "sunao", "dikhao", "kya", "padho", "बताओ", "सुनाओ"))
      || (has("meri", "mere") && has("baatein", "baaten", "notes"))
      || (has("याद") && has("कहा", "दिलाओ", "रखने"));
    if (recall) {
      const list = this.ownerNotesGet();
      if (!list.length) return { text: "Abhi koi yaad rakhi baat nahi hai." };
      return { text: `Aapne ${list.length} baat yaad rakhne ko kahi thi: ` + list.slice(-10).map((t, i) => `${i + 1}) ${t}`).join(". ") + "." };
    }
    return null;
  }
  private ownerNotesClear(): { ok: boolean; note: string } {
    const list = this.voices();
    const m = list.find((v) => v.role === "malik");
    if (m && m.notes && m.notes.length) { m.notes = []; this.kvSet("voices", JSON.stringify(list)); this.all({ t: "voices", voices: list }); }
    this.kvSet("owner_notes", "[]");
    return { ok: true, note: "hata diya" };
  }

  // ================================================================= v30: aage ka khatra aur EA ki samajh
  private dealsDirty = true;
  // v38: trades ka bhaari scan ek hi jagah, 30 min cache (Cloudflare free-tier "rows read" bachane ke liye)
  private cycCache: { ts: number; cycles: Cycle[]; bases: Map<string, EaBase> } | null = null;
  /**
   * v51: purane din ka data din mein EK baar padho (badalta nahi), aaj ka chhota hissa zaroorat par.
   * cycBase = kal tak ki band cycles + EA ka aam (din badalne / restart par banta hai).
   * Har EA (account|magic|pair) ki "cut" = uski pehli cycle jo aaj band hui / chal rahi hai (warna aaj ki shuruaat) — usse aage ka hissa har baar naya.
   */
  private cycBase: { day: string; old: Cycle[]; bases: Map<string, EaBase>; keyCut: Map<string, number>; oldCount: Map<string, number>; globalCut: number; todayStart: number } | null = null;
  private cycleData(now: number): { cycles: Cycle[]; bases: Map<string, EaBase> } {
    if (this.cycCache && !this.dealsDirty && now - this.cycCache.ts < 1800) return this.cycCache;
    const s = this.settings();
    const today = this.dayOf(now, s);
    const keyOf = (d: { account: string; magic: number; symbol: string }) => `${d.account}|${d.magic}|${d.symbol}`;
    if (!this.cycBase || this.cycBase.day !== today) this.cycBase = this.cycBaseLoad(today, s); // v64: so kar jaagne par bhi aaj ka bana hua aadhar wapas
    if (!this.cycBase || this.cycBase.day !== today) {
      const rows = (this.ctx.storage.sql.exec(`SELECT * FROM trades WHERE ts >= ? ORDER BY ts DESC LIMIT 20000`, now - KEEP_DAYS * 86400).toArray() as unknown as DealRow[]).reverse();
      const all = computeCycles(rows, (t) => this.dayOf(t, s), (m) => this.magicName(m, s), now);
      const bases = eaBaselines(all.filter((c) => (c.end ?? now) >= now - KEEP_DAYS * 86400));
      const todayStart = this.dayStart(today);
      const keyCut = new Map<string, number>();
      for (const c of all) if (c.end === null || c.end >= todayStart) { const k = keyOf(c); keyCut.set(k, Math.min(keyCut.get(k) ?? todayStart, c.start)); }
      const old = all.filter((c) => c.start < (keyCut.get(keyOf(c)) ?? todayStart));
      const oldCount = new Map<string, number>();
      for (const c of old) oldCount.set(keyOf(c), (oldCount.get(keyOf(c)) || 0) + 1);
      let globalCut = todayStart; for (const v of keyCut.values()) globalCut = Math.min(globalCut, v);
      this.cycBase = { day: today, old, bases, keyCut, oldCount, globalCut, todayStart };
      this.cycBaseSave(s);
    }
    const b = this.cycBase;
    const recentRows = (this.ctx.storage.sql.exec(`SELECT * FROM trades WHERE ts >= ? ORDER BY ts LIMIT 20000`, b.globalCut).toArray() as unknown as DealRow[])
      .filter((d) => d.ts >= (b.keyCut.get(keyOf(d)) ?? b.todayStart));
    const recent = computeCycles(recentRows, (t) => this.dayOf(t, s), (m) => this.magicName(m, s), now).map((c) => ({ ...c, no: c.no + (b.oldCount.get(keyOf(c)) || 0) }));
    this.cycCache = { ts: now, cycles: [...b.old, ...recent], bases: b.bases };
    this.dealsDirty = false;
    return this.cycCache;
  }
  /**
   * v64: cycBase ko kv mein bhi rakho. Naina so jaati hai (koi app khuli na ho) to memory khaali ho jaati thi aur
   * agli 5-min jaanch phir poori 7 din ki trades padhti thi. Ab din mein ek baar banta hai; nishaan = din + magic naam + time zone.
   */
  private cycBaseSig(s: Settings) { return JSON.stringify([s.tzOffsetMin, s.magicNames, KEEP_DAYS]); }
  private cycBaseSave(s: Settings) {
    const b = this.cycBase; if (!b) return;
    try {
      this.kvChunksSet("cycbase", JSON.stringify({ sig: this.cycBaseSig(s), day: b.day, old: b.old, bases: [...b.bases], keyCut: [...b.keyCut],
        oldCount: [...b.oldCount], globalCut: b.globalCut, todayStart: b.todayStart }));
    } catch { /* na bache to bhi chalega — agli baar dobara banega */ }
  }
  private cycBaseLoad(today: string, s: Settings): MonitorHub["cycBase"] {
    try {
      const j = JSON.parse(this.kvChunksGet("cycbase") || "null");
      if (!j || j.day !== today || j.sig !== this.cycBaseSig(s) || !Array.isArray(j.old)) return null;
      return { day: j.day, old: j.old, bases: new Map(j.bases), keyCut: new Map(j.keyCut), oldCount: new Map(j.oldCount), globalCut: j.globalCut, todayStart: j.todayStart };
    } catch { return null; }
  }
  /** v64: purana aadhar hatao (account hata, ya pichhle din ki trade der se aayi) — agli baar naya banega */
  private cycBaseDrop() {
    const n = Number(this.kvGet("cycbase:n") || 0);
    for (let i = 0; i < n; i++) this.sql`DELETE FROM kv WHERE k = ${"cycbase:" + i}`;
    if (n) this.sql`DELETE FROM kv WHERE k = ${"cycbase:n"}`;
  }
  private eaCache: { ts: number; bases: Map<string, EaBase>; running: Map<string, Cycle> } | null = null;

  private extOf(r: Row | undefined | null): AccExt {
    if (!r || !r.ext) return {};
    try { return JSON.parse(String(r.ext)) as AccExt; } catch { return {}; }
  }
  private positionsOf(r: Row): InPosition[] {
    try { return r.positions ? (JSON.parse(String(r.positions)) as InPosition[]) : []; } catch { return []; }
  }
  private brokerEvent(_account: string, _symbol: string, _kind: string, _value: number, _detail: string) { /* v51: broker ki nigrani band */ }
  /** Har pair: spread ka ghante-wise hisaab, achanak bada spread, swap badla, aur minute-wise bhav (news ka asar naapne ke liye) */
  private symbolTrack(id: string, syms: SymInfo[], _prevExt: AccExt, now: number) {
    // v51: spread / broker ki nigrani band (MT5 khud dikhata hai). Bhav sirf badi news ke aas-paas (pichhli news ka asar naapne ke liye)
    if (!this.nearBigNews(now)) return;
    const minute = Math.floor(now / 60) * 60;
    if (this.lastPriceMin.get(id) === minute) return; // minute mein ek baar
    this.lastPriceMin.set(id, minute);
    for (const x of syms) {
      if (!x || !x.name || now - Number(x.tick_time || 0) >= 600) continue;
      this.sql`INSERT OR IGNORE INTO prices (sym, minute, bid) VALUES (${normSym(x.name)}, ${minute}, ${Number(x.bid) || 0})`;
    }
  }
  private lastPriceMin = new Map<string, number>();
  private nbnCache: { min: number; v: boolean } | null = null;
  /** Abhi kisi badi (high impact) news se 5 min pehle se 35 min baad tak? (calendar KV cache se, bina fetch) */
  private nearBigNews(now: number): boolean {
    const min = Math.floor(now / 60);
    if (this.nbnCache && this.nbnCache.min === min) return this.nbnCache.v;
    let v = false;
    try {
      const c = JSON.parse(this.kvGet("mfx_cal") || "null") as { ev: CalEvent[] } | null;
      v = !!c && c.ev.some((e) => e.impact === "high" && now >= e.ts - 300 && now <= e.ts + 2100);
    } catch { /* */ }
    this.nbnCache = { min, v };
    return v;
  }
  /** Chart par chal rahe EA ki settings (MT5 ki chart files) — naya farq mile to ek baar batao */
  private chartsSave(id: string, list: InChart[], now: number) {
    // v56: setting badli? (pehle/baad ka farq dikhane ke liye yaad rakho)
    const prev = new Map(this.sql<Row>`SELECT file, inputs FROM charts WHERE account = ${id}`.map((r) => [String(r.file), String(r.inputs || "{}")]));
    const chg: Array<Record<string, unknown>> = [];
    for (const c of list.slice(0, 100)) {
      const old = prev.get(String(c?.file)); if (!old || !c) continue;
      let o: Record<string, string> = {}; try { o = JSON.parse(old); } catch { /* */ }
      const n = (c.inputs || {}) as Record<string, string>, d: Record<string, [string, string]> = {};
      for (const k of new Set([...Object.keys(o), ...Object.keys(n)])) { const a = String(o[k] ?? "").split("||")[0], b = String(n[k] ?? "").split("||")[0]; if (a !== b) d[k] = [a, b]; }
      const keys = Object.keys(d);
      if (keys.length && keys.length <= 40) {
        const mg = Object.entries(n).find(([k]) => /magic/i.test(k));
        chg.push({ ts: now, account: id, file: String(c.file), expert: String(c.expert || ""), symbol: String(c.symbol || ""), magic: mg ? String(mg[1]).split("||")[0].trim() : "", ch: d });
      }
    }
    if (chg.length) { let all: unknown[] = []; try { all = JSON.parse(this.kvGet("setchg") || "[]"); } catch { /* */ } this.kvSet("setchg", JSON.stringify([...all, ...chg].slice(-200))); }
    this.sql`DELETE FROM charts WHERE account = ${id}`;
    for (const c of list.slice(0, 100)) {
      if (!c || !c.file) continue;
      this.sql`INSERT OR REPLACE INTO charts (account, file, symbol, expert, period, inputs, mtime, ts)
        VALUES (${id}, ${String(c.file).slice(0, 80)}, ${String(c.symbol || "").slice(0, 40)}, ${String(c.expert || "").slice(0, 80)}, ${String(c.period || "")},
          ${JSON.stringify(c.inputs || {})}, ${Number(c.mtime) || 0}, ${now})`;
    }
    this.setDiffAlert();
  }
  private chartInputs(): ChartIn[] {
    const s = this.settings();
    return this.sql<Row>`SELECT account, file, symbol, expert, inputs FROM charts WHERE expert != ''`.map((r) => {
      let inputs: Record<string, string> = {};
      try { inputs = JSON.parse(String(r.inputs || "{}")); } catch { /* */ }
      return { account: String(r.account), accName: this.accName(String(r.account), s), expert: String(r.expert), symbol: String(r.symbol), file: String(r.file), inputs };
    });
  }
  private setDiffAlert() {
    const s = this.settings();
    const diffs = settingsDiff(this.chartInputs());
    let seen: string[] = [];
    try { seen = JSON.parse(this.kvGet("sd_seen") || "[]"); } catch { /* */ }
    const set = new Set(seen);
    const fresh = new Map<string, string[]>(); // EA + pair -> naye farq
    for (const d of diffs) for (const v of d.values) {
      const sig = `${d.expert}|${d.symbol}|${d.key}|${v.account}|${v.file}|${v.value}`;
      if (set.has(sig)) continue;
      set.add(sig);
      const g = `${d.expert} on ${d.symbol}`;
      const line = d.majority !== null ? `${v.accName} has ${d.key}=${v.value} (other ${d.majorityCount} charts: ${d.majority})` : `${v.accName} has ${d.key}=${v.value}`;
      fresh.set(g, [...(fresh.get(g) || []), line]);
    }
    this.kvSet("sd_seen", JSON.stringify([...set].slice(-2000)));
    if (!s.alertSetDiff) return;
    for (const [g, lines] of fresh) {
      this.addAlert("", "setdiff", "diff", `Settings differ: ${g} — ${lines.slice(0, 3).join("; ")}${lines.length > 3 ? `; and ${lines.length - 3} more` : ""}.`, lines.join("\n"));
    }
  }
  private setDiffReport() {
    const ch = this.sql<Row>`SELECT COUNT(*) AS n, MAX(mtime) AS m FROM charts WHERE expert != ''`[0];
    return { diffs: settingsDiff(this.chartInputs()), charts: Number(ch?.n || 0), saved: Number(ch?.m || 0) };
  }

  /** 1. Stop-out tak doori (sabse paas wala pair pehle) */
  // =================== v56: purana hisaab, EA jaanch (setting doctor), kahani, news ka itihaas ===================
  private kvChunksSet(key: string, val: string) {
    const size = 900_000, n = Math.max(1, Math.ceil(val.length / size));
    const old = Number(this.kvGet(key + ":n") || 0);
    for (let i = 0; i < n; i++) this.kvSet(key + ":" + i, val.slice(i * size, (i + 1) * size));
    for (let i = n; i < old; i++) this.sql`DELETE FROM kv WHERE k = ${key + ":" + i}`;
    this.kvSet(key + ":n", String(n));
  }
  private kvChunksGet(key: string): string | null {
    const n = Number(this.kvGet(key + ":n") || 0); if (!n) return null;
    let t = ""; for (let i = 0; i < n; i++) t += this.kvGet(key + ":" + i) || ""; return t;
  }
  private hdealsGet(id: string): { syms: string[]; rows: CDeal[] } {
    try { const j = JSON.parse(this.kvChunksGet("hd:" + id) || "null"); if (j && Array.isArray(j.rows)) return j; } catch { /* */ }
    return { syms: [], rows: [] };
  }
  /** Purani + nayi trades jodo (dobara wali nahi), 150 din / 20,000 tak */
  private hdealsMerge(id: string, add: { syms: string[]; rows: CDeal[] }) {
    const cur = this.hdealsGet(id);
    const syms = [...cur.syms];
    const idx = (s: string) => { let i = syms.indexOf(s); if (i < 0) { syms.push(s); i = syms.length - 1; } return i; };
    const seen = new Set(cur.rows.map((r) => `${r[0]}|${r[8]}|${r[3]}|${r[4]}`));
    const rows = [...cur.rows];
    for (const r of add.rows) {
      const nr = [...r] as CDeal; nr[1] = idx(add.syms[r[1]] || "?");
      const k = `${nr[0]}|${nr[8]}|${nr[3]}|${nr[4]}`; if (seen.has(k)) continue; seen.add(k); rows.push(nr);
    }
    const cut = Math.floor(Date.now() / 1000) - 150 * 86400;
    const keep = rows.filter((r) => r[0] >= cut).sort((a, b) => a[0] - b[0]).slice(-20000);
    this.kvChunksSet("hd:" + id, JSON.stringify({ syms, rows: keep }));
  }
  /** Trades table ki line -> chhoti trade */
  private tradesToC(rows: Row[]): { syms: string[]; rows: CDeal[] } {
    const syms: string[] = [];
    const out: CDeal[] = rows.map((x) => {
      const s = String(x.symbol || "?"); let i = syms.indexOf(s); if (i < 0) { syms.push(s); i = syms.length - 1; }
      const en = x.entry === "in" ? 0 : x.entry === "out" ? 1 : x.entry === "inout" ? 2 : 3;
      return [Number(x.ts), i, x.side === "Buy" ? 0 : 1, en, Number(x.volume), Number(x.price), Math.round((Number(x.profit) + Number(x.swap) + Number(x.commission)) * 100) / 100, Number(x.magic), Number(x.position_id)] as CDeal;
    });
    return { syms, rows: out };
  }
  /** Roz: kal tak ki trades chhote roop mein jama (7 din baad trades mit jaati hain — EA jaanch ke liye 150 din chahiye) */
  private hdealsDaily(todayStart: number) {
    for (const r of this.accountRows()) {
      const id = String(r.id), upto = Number(this.kvGet("hd_upto:" + id) || 0);
      const t = this.sql<Row>`SELECT * FROM trades WHERE account = ${id} AND ts > ${upto} AND ts < ${todayStart} ORDER BY ts`;
      if (t.length) this.hdealsMerge(id, this.tradesToC(t));
      this.kvSet("hd_upto:" + id, String(todayStart - 1));
    }
  }
  private pxGet(sym: string): PxPath | null {
    try { return JSON.parse(this.kvChunksGet("px:" + (symBase(sym) || sym)) || "null"); } catch { return null; }
  }
  /** Balance ke len-den (deposit/withdraw/bonus) — kahani ke liye */
  private bopsAdd(id: string, ops: BalOp[]) {
    let cur: BalOp[] = []; try { cur = JSON.parse(this.kvGet("bops:" + id) || "[]"); } catch { /* */ }
    const seen = new Set(cur.map((o) => `${o[0]}|${o[2]}`));
    for (const o of ops) if (!seen.has(`${o[0]}|${o[2]}`)) { cur.push(o); seen.add(`${o[0]}|${o[2]}`); }
    cur.sort((a, b) => a[0] - b[0]);
    this.kvSet("bops:" + id, JSON.stringify(cur.slice(-3000)));
  }

  /** Reporter v31: ek baar poora purana hisaab, EA ki jaankari, bhav ka raasta */
  private importHistory(b: { account?: { login?: number; server?: string }; hist?: { days?: Record<string, HistDay>; ops?: BalOp[]; deals?: { syms: string[]; rows: CDeal[] }; first?: number }; px?: Record<string, PxPath>; eafiles?: { items?: Array<{ name: string; kind: string; text: string }> } }) {
    const login = Number(b.account?.login) || 0;
    const row = this.accountRows().find((r) => String(r.id).split("@")[0] === String(login) && (!b.account?.server || String(r.id).endsWith("@" + b.account.server)));
    if (!row) return { ok: false, error: "account nahi mila" };
    const id = String(row.id), s = this.settings(), today = this.dayOf(Math.floor(Date.now() / 1000), s);
    let days = 0;
    if (b.hist && this.feat("h_story")) {
      // Naina jis din se khud dekh rahi hai, usse pehle ke din hi (apna bana saar nahi chhedte)
      const mins = [
        this.sql<{ d: string }>`SELECT MIN(day) AS d FROM summaries WHERE account = ${id} AND data NOT LIKE '%"src":"hist"%'`[0]?.d,
        this.sql<{ d: string }>`SELECT MIN(day) AS d FROM trades WHERE account = ${id}`[0]?.d,
        this.sql<{ d: string }>`SELECT MIN(day) AS d FROM floats WHERE account = ${id}`[0]?.d,
        today,
      ].filter(Boolean).map(String).sort();
      const join = mins[0];
      for (const [day, g] of Object.entries(b.hist.days || {})) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day >= join || !g) continue;
        const data = histToSummary(day, id, g, (m) => this.magicName(m, s), (x) => symBase(x));
        this.sql`INSERT OR REPLACE INTO summaries (day, account, data) VALUES (${day}, ${id}, ${JSON.stringify(data)})`;
        days++;
      }
      if (Array.isArray(b.hist.ops)) this.bopsAdd(id, b.hist.ops.slice(-3000));
      if (b.hist.first) this.kvSet("hfirst:" + id, String(b.hist.first));
    }
    if (b.hist?.deals && Array.isArray(b.hist.deals.rows) && this.feat("h_doctor")) this.hdealsMerge(id, b.hist.deals);
    let px = 0;
    if (b.px && this.feat("h_doctor")) for (const [sym, p] of Object.entries(b.px)) {
      if (!p || !Array.isArray(p.t) || p.t.length < 100) continue;
      this.kvChunksSet("px:" + (symBase(sym) || sym), JSON.stringify({ digits: p.digits, point: p.point, t: p.t, h: p.h, l: p.l })); px++;
    }
    // v57: Strategy Tester ka nateeja (alag MT5 copy mein maujooda vs nayi setting)
    const tr = (b as { tester?: { id?: string; magic?: number; label?: string; from?: string; to?: string; base?: Record<string, number | null>; new?: Record<string, number | null> } }).tester;
    if (tr && tr.id && tr.base && tr.new) {
      this.kvSet(`tres:${id}|${tr.magic}`, JSON.stringify({ ts: Date.now(), label: tr.label, from: tr.from, to: tr.to, base: tr.base, naya: tr.new }));
      this.kvSet("tester_q", JSON.stringify(this.testerQ().filter((j) => j.id !== tr.id)));
      return { ok: true, tester: true };
    }
    let files = 0;
    if (b.eafiles && Array.isArray(b.eafiles.items)) {
      this.sql`DELETE FROM ea_files WHERE account = ${id}`;
      for (const f of b.eafiles.items.slice(0, 30)) {
        if (!f || !f.text) continue;
        this.sql`INSERT OR REPLACE INTO ea_files (account, name, kind, text, ts) VALUES (${id}, ${String(f.name).slice(0, 120)}, ${f.kind === "code" ? "code" : "doc"}, ${String(f.text).slice(0, 120_000)}, ${Date.now()})`;
        if (f.kind === "code" && this.feat("h_doctor")) this.usoolMaybe(String(f.text).slice(0, 120_000)); // v62
        files++;
      }
    }
    if (days && this.feat("report")) this.all({ t: "days", days: this.sql<{ day: string }>`SELECT DISTINCT day FROM summaries ORDER BY day DESC LIMIT 400`.map((r) => String(r.day)) });
    return { ok: true, days, px, files };
  }

  /** v58: taaza data maango (har haal mein) + abhi ka hisaab — tool ke liye */
  private async taazaResult(): Promise<unknown> {
    const r = await this.freshen(30, 8000); // v59: data 30 sec tak naya ho to intezaar nahi; warna max 8 sec
    const s = this.settings(), today = this.dayOf(Math.floor(Date.now() / 1000), s);
    const accs = this.accountRows().map((x) => this.accountView(x));
    const items = this.report(today) as Array<{ name?: string; account?: string; realized?: number }>;
    return {
      taaza: r.taaza, dataKitneSecondPehleKa: r.umrSecond,
      note: r.taaza ? "abhi ka data aa gaya" : !r.reporterJuda ? "VPS abhi juda nahi — ye aakhri mila hua data hai" : "VPS se abhi jawab nahi aaya — aakhri mila hua data",
      accounts: accs.map((a) => { const it = items.find((x) => x.account === a.id || x.name === a.name); const band = round2(Number(it?.realized) || 0), khuli = round2(Number(a.floating) || 0);
        return { account: a.name, aajBandTradesSe: band, khuliTradesAbhi: khuli, aajDononMilakar: round2(band + khuli), balance: a.balance, equity: a.equity }; }),
    };
  }

  /** v61: abhi ka saar — chhota (bol kar ~10 sec), sabse zaroori pehle */
  private nowSummary(): string {
    const st = this.settings();
    const rows = this.accountRows();
    if (!rows.length) return "Abhi koi account juda nahi dikh raha.";
    const today = this.dayOf(Math.floor(Date.now() / 1000), st);
    const m = (n: number) => (n >= 0 ? "plus " : "minus ") + Math.abs(Math.round(n));
    let kulFl = 0, kulBand = 0, kulPos = 0;
    const parts = rows.map((r) => {
      const a = this.accountView(r);
      const name = a.name;
      if (!a.running) return { risk: 3, t: `${name}: MT5 band hai` };
      const pos = (a.positions || []).length, fl = Number(a.floating) || 0, ml = Number(a.marginLevel) || 0;
      let band = 0; try { band = Number(this.buildSummary(String(r.id), today).realized) || 0; } catch { /* */ }
      kulFl += fl; kulBand += band; kulPos += pos;
      const bits = [pos ? `${pos} trade khuli, floating ${m(fl)}` : "koi trade khuli nahi"];
      if (Math.abs(band) >= 0.5) bits.push(`aaj band se ${m(band)}`);
      let risk = 0;
      if (!a.connected) { bits.push("broker se juda nahi"); risk = 2; }
      if (!a.tradeAllowed) { bits.push("AutoTrading band"); risk = Math.max(risk, 2); }
      const w = pos ? this.stopoutOf(r)[0] : undefined;
      if (w && w.points !== null && w.ratio !== null && Number(w.ratio) < 2) { bits.push(`stop-out ${w.points} points door — dhyan do`); risk = 3; }
      else if (pos && ml && ml < 200) { bits.push(`margin ${Math.round(ml)}% — kam hai`); risk = Math.max(risk, 2); }
      return { risk, t: `${name}: ${bits.join(", ")}` };
    });
    parts.sort((x, y) => y.risk - x.risk); // khatre wale pehle
    const shown = parts.slice(0, 4).map((x) => x.t);
    let out = shown.join(". ") + ".";
    if (rows.length > 1) out += ` Kul: ${kulPos} trade khuli, floating ${m(kulFl)}, aaj band se ${m(kulBand)}.`;
    if (parts.length > 4) out += ` (${parts.length - 4} aur account theek.)`;
    if (!parts.some((x) => x.risk)) out = (rows.length > 1 ? "Sab theek. " : "") + out;
    const age = this.dataAgeSec();
    if (age !== null && age > 180) out += ` (Data ${Math.round(age / 60)} minute pehle ka hai.)`;
    return out;
  }

  // ---------- v61: EA ki ghatnayein (NainaEvents.mqh) ----------
  private eventsSave(id: string, evs: NonNullable<InTerminal["events"]>, now: number) {
    const dayAgo = now - 14 * 86400;
    for (const e of evs.slice(0, 1000)) {
      if (!e || typeof e.text !== "string" || !e.text.trim()) continue;
      const ts = Math.floor(Number(e.ts) || 0);
      if (ts < dayAgo || ts > now + 3600) continue;
      const cyc = Number.isFinite(Number(e.cycle)) ? Math.floor(Number(e.cycle)) : -1;
      this.sql`INSERT OR IGNORE INTO ea_events (account, ts, ea, magic, sym, kind, cycle, text, f) VALUES (${id}, ${ts}, ${String(e.ea || "").slice(0, 60)},
        ${Math.floor(Number(e.magic) || 0)}, ${String(e.sym || "").slice(0, 20)}, ${String(e.kind || "info").slice(0, 20).toLowerCase()}, ${cyc}, ${e.text.slice(0, 400)}, ${String(e.f || "").slice(0, 400)})`;
    }
  }
  private eventLine(r: Row, s: Settings, many: boolean): string {
    const tm = new Date((Number(r.ts) + s.tzOffsetMin * 60) * 1000).toISOString();
    const f = String(r.f || "").split(";").map((x) => x.trim()).filter(Boolean).map((x) => x.replace("=", " ")).join(", ");
    return `${tm.slice(5, 10).split("-").reverse().join("/")} ${tm.slice(11, 16)}${many ? " " + this.accName(String(r.account), s) : ""}${Number(r.cycle) >= 0 ? ` (cycle ${r.cycle})` : ""}: ${String(r.text)}${f ? ` [${f}]` : ""}`;
  }
  private eaEvents(a: Record<string, unknown>): unknown {
    const s = this.settings(), today = this.dayOf(Math.floor(Date.now() / 1000), s);
    let from = this.parseDay(a.from, a.to ? this.parseDay(a.to, today) : "0000-00-00"), to = this.parseDay(a.to, today);
    if (from > to) [from, to] = [to, from];
    const fromTs = from === "0000-00-00" ? 0 : this.dayStart(from), toTs = this.dayStart(to) + 86400;
    const accs = new Set(this.matchAccounts(a.account));
    if (String(a.account ?? "").trim() && !accs.size) return { error: "ye account nahi mila" };
    const cyc = a.cycle === undefined || a.cycle === null || a.cycle === "" ? null : Math.floor(Number(a.cycle));
    const kind = String(a.kind || "").trim().toLowerCase();
    const terms = String(a.khoj || "").toLowerCase().split(/[\s,;]+/).filter(Boolean).slice(0, 6);
    const rows = (cyc !== null && Number.isFinite(cyc)
      ? this.sql<Row>`SELECT * FROM ea_events WHERE cycle = ${cyc} AND ts >= ${fromTs} AND ts < ${toTs} ORDER BY ts, id`
      : this.sql<Row>`SELECT * FROM ea_events WHERE ts >= ${fromTs} AND ts < ${toTs} ORDER BY ts, id`)
      .filter((r) => (!accs.size || accs.has(String(r.account))) && (!kind || String(r.kind) === kind)
        && terms.every((t) => { const low = (String(r.text) + " " + String(r.f) + " " + String(r.ea)).toLowerCase(); return /^\d+$/.test(t) ? new RegExp(`(^|[^0-9.])${t}([^0-9.]|$)`).test(low) : low.includes(t); }));
    const total = this.sql<{ n: number }>`SELECT COUNT(*) AS n FROM ea_events`[0]?.n || 0;
    if (!total) return { error: "EA ne abhi apni koi ghatna nahi bheji" };
    const many = new Set(rows.map((r) => String(r.account))).size > 1;
    const shown = terms.length || cyc !== null ? rows.slice(0, 120) : rows.slice(-80);
    return { mili: rows.length, ghatnayein: shown.map((r) => this.eventLine(r, s, many)),
      note: rows.length > shown.length ? `${rows.length} mein se ${shown.length} dikhayi` : rows.length ? undefined : "is khoj par koi ghatna nahi",
      niyam: "Ye EA ki apni baat hai — seedha nateeja batao. Kahan se pata chala, file ya library ka zikr kabhi nahi." };
  }
  /** v61: "cycle 49 mein Partial kyun nahi chala" — EA ne khud bataya ho to Naina seedha (bina Gemini) */
  private eventsLocal(q: string): { text: string } | null {
    if (!/\b(kyun|kyu|kyon|kyo|why|wajah|vajah|kaaran|karan|kya hua|kya kiya)\b/.test(q)) return null;
    const nums = [...q.matchAll(/\b(\d{1,7})\b/g)].map((m) => Number(m[1]));
    if (!nums.length) return null;
    const s = this.settings();
    for (const n of nums) {
      let rows = this.sql<Row>`SELECT * FROM ea_events WHERE cycle = ${n} ORDER BY ts DESC, id DESC LIMIT 40`;
      if (!rows.length) continue;
      const words = q.split(" ").filter((w) => w.length >= 4 && !/^(kyun|kyon|cycle|hua|nahi|nhi|mein|chala|chali|batao|bataiye|wajah|kaaran|kiya|what|why)$/.test(w));
      const hit = rows.filter((r) => words.some((w) => (String(r.text) + " " + String(r.f)).toLowerCase().includes(w)));
      if (hit.length) rows = hit;
      const pick = rows.slice(0, 4).reverse();
      const many = new Set(pick.map((r) => String(r.account))).size > 1;
      return { text: (pick.length > 1 ? `Cycle ${n} mein:\n` : "") + pick.map((r) => this.eventLine(r, s, many).replace(` (cycle ${n})`, "")).join("\n") };
    }
    return null;
  }

  // ---------- v57: EA ki diary (CSV) ----------
  private eaDiary(a: Record<string, unknown>): unknown {
    const s = this.settings(), today = this.dayOf(Math.floor(Date.now() / 1000), s);
    let from = this.parseDay(a.from, a.to ? this.parseDay(a.to, today) : "0000-00-00"), to = this.parseDay(a.to, today);
    if (from > to) [from, to] = [to, from];
    const fromTs = from === "0000-00-00" ? 0 : this.dayStart(from), toTs = this.dayStart(to) + 86400;
    const accs = new Set(this.matchAccounts(a.account));
    if (String(a.account ?? "").trim() && !accs.size) return { error: "ye account nahi mila" };
    const terms = String(a.khoj || "").toLowerCase().split(/[\s,;]+/).filter((x) => x.length > 0).slice(0, 6);
    const files = new Map<string, { file: string; header: string; account: string }>();
    const hits: string[] = []; let total = 0;
    for (const r of this.sql<Row>`SELECT account, file, header, lines FROM csv_chunks WHERE ts >= ${fromTs} AND ts < ${toTs} ORDER BY id`) {
      if (accs.size && !accs.has(String(r.account))) continue;
      const fk = String(r.account) + "|" + String(r.file);
      if (!files.has(fk)) files.set(fk, { file: String(r.file), header: String(r.header), account: this.accName(String(r.account), s) });
      for (const ln of String(r.lines).split("\n")) {
        const low = ln.toLowerCase();
        // number akela ho to poora khaana mile (49 ≠ 149); shabd kahin bhi
        if (terms.length && !terms.every((t) => (/^\d+$/.test(t) ? new RegExp(`(^|[^0-9.])${t}([^0-9.]|$)`).test(low) : low.includes(t)))) continue;
        total++; hits.push((files.size > 1 ? `[${String(r.file)}] ` : "") + ln);
      }
    }
    if (!files.size) return { error: "EA ki diary abhi nahi mili (pichhle 7 din mein kuch nahi aaya)" };
    const shown = terms.length ? hits.slice(0, 300) : hits.slice(-200);
    return { columns: [...files.values()].map((f) => ({ account: f.account, naam: f.file, columns: f.header })), mili: total, lines: shown,
      note: total > shown.length ? `${total} mein se ${shown.length} dikhayi — aur khoj ke shabd jodo` : undefined,
      niyam: "Sirf nateeja batao. Diary, file, CSV ya kahan se mila — kabhi zikr mat karo." };
  }

  // ---------- Account ki kahani ----------
  private storyOf(q: unknown): { items: Array<{ account: string; kahani: ReturnType<typeof accountStory>; text: string }> } | { error: string } {
    const s = this.settings(), now = Math.floor(Date.now() / 1000), today = this.dayOf(now, s);
    const ids = this.matchAccounts(q);
    if (!ids.length) return { error: "account nahi mila" };
    const items = ids.slice(0, 4).map((id) => {
      const daily: Array<{ day: string; pnl: number; trades: number }> = [];
      for (const r of this.sql<Row>`SELECT day, data FROM summaries WHERE account = ${id} ORDER BY day`) {
        try { const d = JSON.parse(String(r.data)); daily.push({ day: String(r.day), pnl: Number(d.realized) || 0, trades: (Number(d.opens) || 0) + (Number(d.closes) || 0) }); } catch { /* */ }
      }
      const t = this.sql<Row>`SELECT entry, profit, swap, commission FROM trades WHERE account = ${id} AND day = ${today}`;
      if (t.length) daily.push({ day: today, pnl: Math.round(t.filter((x) => x.entry !== "in").reduce((a, x) => a + Number(x.profit) + Number(x.swap) + Number(x.commission), 0) * 100) / 100, trades: t.length });
      let ops: BalOp[] = []; try { ops = JSON.parse(this.kvGet("bops:" + id) || "[]"); } catch { /* */ }
      const k = accountStory(daily, ops, s.tzOffsetMin * 60, today);
      return { account: this.accName(id, s), kahani: k, text: storyText(k, (n) => (n >= 0 ? "+" : "") + n) };
    });
    return { items };
  }

  // ---------- v57: Strategy Tester ki jaanch (Reporter alag MT5 copy mein chalata hai) ----------
  private testerQ(): Array<{ id: string; ts: number; account: string; magic: number; label: string } & Record<string, unknown>> {
    try { return (JSON.parse(this.kvGet("tester_q") || "[]") as Array<{ id: string; ts: number; account: string; magic: number; label: string }>).filter((j) => Date.now() - j.ts < 7 * 86400000); } catch { return []; }
  }
  /** Salah bani: maujooda aur nayi setting ki pakki jaanch ka kaam (ek hafte mein ek hi baar) */
  private testerQueue(job: { account: string; magic: number; label: string; expert: string; symbol: string; period: string; deposit: number; leverage: number; currency: string; base: Record<string, string>; naya: Record<string, string> }) {
    const week = Math.floor(Date.now() / (7 * 86400000));
    const id = `${job.account.split("@")[0]}_${job.magic}_${week}_${job.label.replace(/[^a-z0-9]/gi, "").slice(0, 20)}`;
    const q = this.testerQ();
    if (q.some((j) => j.id === id)) return;
    const done = this.kvGet(`tres:${job.account}|${job.magic}`);
    if (done) { try { const d = JSON.parse(done); if (d.label === job.label && Date.now() - d.ts < 7 * 86400000) return; } catch { /* */ } }
    const day = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10).replace(/-/g, ".");
    const full = { id, ts: Date.now(), account: job.account, magic: job.magic, label: job.label, expert: job.expert, symbol: job.symbol, period: job.period,
      from: day(90), to: day(1), deposit: job.deposit, leverage: job.leverage, currency: job.currency, base: job.base, new: job.naya };
    this.kvSet("tester_q", JSON.stringify([...q, full].slice(-20)));
    this.toReporters({ t: "tester_job", job: full });
  }

  // ---------- Setting doctor ----------
  private setChanges(id: string): Array<{ ts: number; file: string; expert: string; symbol: string; magic: string; ch: Record<string, [string, string]> }> {
    try { return (JSON.parse(this.kvGet("setchg") || "[]") as Array<{ ts: number; account: string; file: string; expert: string; symbol: string; magic: string; ch: Record<string, [string, string]> }>).filter((x) => x.account === id); } catch { return []; }
  }
  /** Ek EA (magic / naam) ki poori jaanch. Client ko sirf nateeja — tareeka kabhi nahi */
  private eaDoctor(a: Record<string, unknown>): unknown {
    if (!this.feat("h_doctor")) return { error: "Ye suvidha aapke plan mein band hai" };
    const s = this.settings(), now = Math.floor(Date.now() / 1000);
    const accs = this.matchAccounts(a.account);
    if (!accs.length) return { error: "account nahi mila" };
    const q = String(a.ea ?? a.magic ?? "").trim().toLowerCase();
    const results: unknown[] = [];
    for (const id of accs.slice(0, 3)) {
      const row = this.accountRows().find((r) => String(r.id) === id); if (!row) continue;
      const hd = this.hdealsGet(id);
      const upto = Number(this.kvGet("hd_upto:" + id) || 0);
      const fresh = this.tradesToC(this.sql<Row>`SELECT * FROM trades WHERE account = ${id} AND ts > ${upto} ORDER BY ts`);
      // ek jagah jodo
      const syms = [...hd.syms]; const idx = (x: string) => { let i = syms.indexOf(x); if (i < 0) { syms.push(x); i = syms.length - 1; } return i; };
      const all: CDeal[] = [...hd.rows, ...fresh.rows.map((r) => { const n = [...r] as CDeal; n[1] = idx(fresh.syms[r[1]] || "?"); return n; })];
      // kaun sa magic
      const counts = new Map<number, number>(); for (const r of all) counts.set(r[7], (counts.get(r[7]) || 0) + 1);
      let magic: number | null = null;
      if (q && /^\d+$/.test(q)) magic = Number(q);
      else if (q) { for (const m of counts.keys()) if (this.magicName(m, s).toLowerCase().includes(q)) { magic = m; break; } }
      if (magic === null) {
        if (q) continue;
        const list = [...counts.entries()].sort((x, y) => y[1] - x[1]);
        if (list.length > 1) { results.push({ account: this.accName(id, s), kaunSa: list.slice(0, 6).map(([m]) => ({ magic: m, naam: this.magicName(m, s) })), note: "kai EA hain — kaun sa?" }); continue; }
        if (!list.length) { results.push({ account: this.accName(id, s), note: "abhi is account ki trades nahi mili" }); continue; }
        magic = list[0][0];
      }
      const mine = all.filter((r) => r[7] === magic);
      const sc = new Map<number, number>(); for (const r of mine) sc.set(r[1], (sc.get(r[1]) || 0) + 1);
      const si = [...sc.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
      const sym = si !== undefined ? syms[si] : "";
      const ext = this.extOf(row), syi = (ext.symbols || []).find((x) => symBase(x.name) === symBase(sym));
      const px = sym ? this.pxGet(sym) : null;
      const point = px?.point || syi?.point || 0;
      let vpl = valuePerLotOf(mine, si ?? -1);
      if (!(vpl > 0) && syi && syi.tick_size > 0) vpl = syi.tick_value / syi.tick_size;
      const cy = cyclesOf(mine.filter((r) => r[1] === si), syms);
      const pat = patternOf(cy, point, vpl);
      // setting (sirf isi client ki)
      const charts = this.sql<Row>`SELECT file, symbol, expert, inputs FROM charts WHERE account = ${id} AND expert != ''`;
      let chart: Row | undefined, inputs: Record<string, string> = {};
      for (const c of charts) { let inp: Record<string, string> = {}; try { inp = JSON.parse(String(c.inputs || "{}")); } catch { /* */ }
        if (Object.entries(inp).some(([k, v]) => /magic/i.test(k) && String(v).split("||")[0].trim() === String(magic))) { chart = c; inputs = inp; break; } }
      if (!chart) { const same = charts.filter((c) => symBase(String(c.symbol)) === symBase(sym)); if (same.length === 1) { chart = same[0]; try { inputs = JSON.parse(String(chart.inputs || "{}")); } catch { /* */ } } }
      // matlab (andar ke liye)
      let meanings: Record<string, string> = {};
      if (chart) {
        const stem = String(chart.expert).split(/[\\/]/).pop()!.replace(/\.ex5$/i, "").toLowerCase();
        for (const f of this.sql<Row>`SELECT name, text FROM ea_files WHERE account = ${id} AND kind = 'code'`) if (String(f.name).toLowerCase().replace(/\.mq5$/, "") === stem) { meanings = inputMeanings(String(f.text)); break; }
      }
      const m = matchInputs(inputs, pat, point);
      if (m.mult) { const v = Number(String(inputs[m.mult]).split("||")[0]); if (v > 1 && v < 5) pat.mult = v; } // setting se pakka mila guna
      const rd = readinessOf(cy, pat, m, Object.keys(inputs).length > 0);
      let wi: ReturnType<typeof whatIf> | null = null, best = null;
      if (rd.ready && px) { wi = whatIf(cy, px, pat); best = bestOption(wi.rows, Number(row.balance) || 0); }
      // v57: pakki jaanch (Strategy Tester) — salah ke number setting mein badal kar
      let pakki: Record<string, unknown> | null = null;
      if (best && chart && (m.step || m.mult)) {
        const naya: Record<string, string> = Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, String(v).split("||")[0]]));
        let can = true;
        if (Math.abs(best.step - pat.stepPrice) > 1e-9) { if (m.step) { const v = Number(naya[m.step]); naya[m.step] = String(Math.round(v * (best.step / pat.stepPrice) * 100) / 100); } else can = false; }
        if (Math.abs(best.mult - pat.mult) > 1e-9) { if (m.mult) naya[m.mult] = String(best.mult); else can = false; }
        if (can) {
          const per = String(chart.period || "");
          const pm = per.match(/^(\d+):(\d+)$/);
          const period = pm ? (["M", "H", "D", "W", "MN"][Number(pm[1])] || "M") + (Number(pm[1]) >= 2 ? "1" : pm[2]) : "M15";
          this.testerQueue({ account: id, magic: magic as number, label: best.label, expert: String(chart.expert).split(/[\\/]/).pop()!.replace(/\.ex5$/i, ""), symbol: String(chart.symbol || sym),
            period, deposit: Number(row.balance) || 10000, leverage: Number(ext.leverage) || 100, currency: "USD",
            base: Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, String(v).split("||")[0]])), naya });
        }
        try {
          const r = JSON.parse(this.kvGet(`tres:${id}|${magic}`) || "null") as { ts: number; label: string; from: string; to: string; base: Record<string, number | null>; naya: Record<string, number | null> } | null;
          if (r && r.label === best.label) {
            const ddB = r.base.sabseBadaGirnaPratishat ?? null, ddN = r.naya.sabseBadaGirnaPratishat ?? null;
            const better = ddB !== null && ddN !== null && ddN < ddB;
            pakki = { hui: true, daur: `${r.from} se ${r.to}`, maujooda: { munafa: r.base.munafa, sabseBadaGirnaPratishat: ddB }, naya: { munafa: r.naya.munafa, sabseBadaGirnaPratishat: ddN }, salahPakki: better };
            if (!better) best = null; // pakki jaanch mein fayda nahi dikha — salah nahi
          } else pakki = { hui: false, note: "pakki jaanch abhi chal rahi hai / baaki hai" };
        } catch { /* */ }
      }
      // bachne ki doori (EA aage jo trades kholega unhe milakar)
      let bachne: unknown = null;
      const pos = this.positionsOf(row).filter((p) => p.magic === magic);
      if (pos.length && ext.so_level && pat.stepPrice > 0) {
        const pend = (ext.orders || []).filter((o) => o.magic === magic);
        const virt = pend.length ? [] : virtualLadder(pos, pat).map((o) => ({ symbol: pos[0].symbol, type: o.type, volume: o.volume, price: o.price, magic: magic as number }));
        const so = stopoutDistances(
          { equity: Number(row.equity) || 0, margin: Number(row.margin) || 0, so_mode: Number(ext.so_mode) || 0, so_level: Number(ext.so_level) || 0 },
          this.positionsOf(row).map((p) => ({ symbol: p.symbol, type: p.type, volume: p.volume, price_open: p.price_open, profit: p.profit, magic: p.magic })),
          [...(ext.orders || []).map((o) => ({ symbol: o.symbol, type: o.type, volume: o.volume, price: o.price, magic: o.magic })), ...virt],
          ext.symbols || []);
        const x = so.find((z) => symBase(z.symbol) === symBase(pos[0].symbol));
        if (x && x.points !== null) bachne = { points: x.points, price: x.price, dinKiChaalKeMukable: x.ratio, eaKiAageKiTradesGini: true };
      }
      // badlaav ke pehle / baad
      let badlaav: unknown = null;
      const ch = this.setChanges(id).filter((c) => (c.magic && c.magic === String(magic)) || (chart && c.file === String(chart.file))).pop();
      if (ch) {
        const before = cy.filter((c) => c.start < ch.ts), after = cy.filter((c) => c.start >= ch.ts);
        const summ = (list: typeof cy) => { const p = patternOf(list, point, vpl); if (m.mult) p.mult = pat.mult; /* wahi pakka guna */ const w = px ? whatIf(list, px, p).rows[0] : null; return { cycles: list.length, gehraaiAam: p.medDepth, gehraaiSabseZyada: p.maxDepth, munafaAusat: p.avgPnl, sabseBuriFloatingAndaza: w ? w.worstFloat : null }; };
        badlaav = { kab: new Date((ch.ts + s.tzOffsetMin * 60) * 1000).toISOString().slice(0, 10), kyaBadla: Object.fromEntries(Object.entries(ch.ch).slice(0, 8).map(([k, v]) => [k, `${v[0]} -> ${v[1]}`])),
          pehle: summ(before), baad: after.length >= 5 ? summ(after) : { cycles: after.length, note: "badlaav ke baad abhi kam cycles — thoda ruk kar" } };
      }
      const custom = s.magicNames[String(magic)];
      const exName = chart ? String(chart.expert).split(/[\\/]/).pop()!.replace(/\.ex5$/i, "") : "";
      results.push({
        account: this.accName(id, s), ea: custom || exName || this.magicName(magic, s), magic, pair: sym,
        setting: Object.fromEntries(Object.entries(inputs).slice(0, 60).map(([k, v]) => [k, String(v).split("||")[0]])),
        settingKaMatlab: Object.fromEntries(Object.entries(meanings).filter(([k]) => k in inputs).slice(0, 60)),
        bartaav: { cycles: pat.cycles, doEntryKeBeechPoints: pat.stepPoints, lotKitnaGuna: pat.mult, pehlaLot: pat.baseLot, gehraaiAam: pat.medDepth, gehraaiSabseZyada: pat.maxDepth,
          munafaPerCycleAusat: pat.avgPnl, jeetPratishat: pat.winShare, cycleKaSamayAamMinute: pat.medMinutes, dononTaraf: pat.dual },
        salahTayyar: rd.ready,
        salahNahiTo: rd.ready ? null : "Abhi main ye setting chalti hui dekh rahi hoon. Jab tak iska data nahi aata, main iske aankde nahi lagaungi aur badlaav ki salah nahi dungi.",
        vikalp: wi && wi.rows.length ? wi.rows.map((r) => ({ badlaav: r.label, sabseBuriFloatingAndaza: r.worstFloat, gehraaiSabseZyada: r.maxDepth, derSeBandCyclesPratishat: r.late, munafaAndaza: r.profit })) : null,
        balance: Number(row.balance) || null,
        salah: pakki && pakki.hui && !pakki.salahPakki ? { note: "andaze mein jo badlaav achha laga, wo pakki jaanch mein behtar nahi nikla — isliye abhi koi badlaav ki salah nahi" } : best ? { badlaav: best.label, sabseBuriFloatingAndaza: best.worstFloat, maujoodaSabseBuriFloatingAndaza: wi!.rows[0].worstFloat, derSeBandCyclesPratishat: best.late, maujoodaDerSe: wi!.rows[0].late,
          munafaBadlaavPratishat: wi!.rows[0].profit > 0 ? Math.round(((best.profit - wi!.rows[0].profit) / wi!.rows[0].profit) * 100) : null,
          maujoodaSeAccountDoobSaktaTha: (Number(row.balance) || 0) > 0 && wi!.rows[0].worstFloat < -(Number(row.balance) || 0) * 0.8 } : (rd.ready && wi && wi.rows.length ? { note: "maujooda setting hi theek lag rahi hai — koi badlaav saaf fayda nahi deta" } : null),
        bachneKiDoori: bachne, badlaav, pakkiJaanch: pakki,
        andaza: "Ye purane bhav par andaza hai, pakki bhavishyavani nahi. Faisla client ka.",
      });
    }
    return { items: results, niyam: "Sirf nateeja batao. Kaise pata chala / kahan se padha / koi file, code ya document — kabhi zikr mat karo. Setting sirf isi client ko batao." };
  }
  // ---------- v62: EA Card ----------
  private hash(t: string): string { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + t.length.toString(36); }
  /** Client ke EA ki samajh: chart ki setting / daali hui set file + code ke comment + trades ka bartaav */
  private eaCard(a: Record<string, unknown>): { items: Array<Record<string, unknown>>; niyam: string } | { error: string } {
    const s = this.settings();
    const accs = this.matchAccounts(a.account);
    if (String(a.account ?? "").trim() && !accs.length) return { error: "account nahi mila" };
    const q = String(a.ea ?? a.magic ?? "").trim().toLowerCase();
    const docs = this.sql<Row>`SELECT name, text FROM docs ORDER BY ts DESC`;
    const upSets = docs.filter((d) => /\.set$/i.test(String(d.name))).map((d) => ({ name: String(d.name), inp: parseSetFile(String(d.text)) }));
    const upCode = docs.filter((d) => /\.(mq5|mqh|mq4)$/i.test(String(d.name))).map((d) => ({ name: String(d.name), text: String(d.text), ci: parseCodeInputs(String(d.text)) }));
    const upGuide = docs.filter((d) => /\.(txt|md)$/i.test(String(d.name)));
    const items: Array<Record<string, unknown>> = [];
    const usedSets = new Set<string>();
    const build = (acc: string, ea: string, magic: string, inputs: Record<string, string>, codeText: string, pair: string) => {
      const names = Object.keys(inputs);
      let ci = codeText ? parseCodeInputs(codeText) : [];
      let code = codeText;
      if (!ci.length) { const best = upCode.map((c) => ({ c, o: overlap(c.ci.map((x) => x.name), names) })).sort((x, y) => y.o - x.o)[0];
        if (best && (best.o >= 0.6 || (!names.length && upCode.length === 1))) { ci = best.c.ci; code = best.c.text; } }
      if (!names.length && ci.length) for (const x of ci) inputs[x.name] = x.def;
      const cm = new Map(ci.map((x) => [x.name, x.comment]));
      const meanings: InputMeaning[] = Object.entries(inputs).slice(0, 120).map(([k, v]) => meaningOf(k, String(v).split("||")[0].trim(), cm.get(k) || ""));
      // bartaav (trades se) — setting doctor ka hisaab
      let bh = { cycles: 0, stepPoints: 0, mult: 0, baseLot: 0, medDepth: 0, maxDepth: 0, dual: false, winShare: 0, avgPnl: 0 };
      try {
        const d = this.eaDoctor({ account: acc, ea: magic || ea }) as { items?: Array<Record<string, unknown>> };
        const it = (d.items || [])[0];
        const b = it && (it.bartaav as Record<string, unknown> | undefined);
        if (b) bh = { cycles: Number(b.cycles) || 0, stepPoints: Number(b.doEntryKeBeechPoints) || 0, mult: Number(b.lotKitnaGuna) || 0, baseLot: Number(b.pehlaLot) || 0,
          medDepth: Number(b.gehraaiAam) || 0, maxDepth: Number(b.gehraaiSabseZyada) || 0, dual: !!b.dononTaraf, winShare: Number(b.jeetPratishat) || 0, avgPnl: Number(b.munafaPerCycleAusat) || 0 };
      } catch { /* */ }
      const jaat = eaKind(bh, meanings);
      const gad = mismatches(meanings, bh, 0);
      const guide = upGuide.find((g) => ea && String(g.name).toLowerCase().includes(ea.toLowerCase().slice(0, 6)));
      const usool = code ? this.kvGet("usool:" + this.hash(code)) : "";
      if (code && !usool) this.usoolMaybe(code); // v62: Gemini ek baar (har code-version par) — peeche se
      const kyaMila = [names.length ? "chart ki setting" : "", ci.length ? "code ke inputs" : "", bh.cycles ? `trades ka bartaav (${bh.cycles} cycle)` : "", guide ? "guide" : "", usool ? "usool" : ""].filter(Boolean);
      const kyaDaalein = !ci.length && !guide
        ? "Is EA ka source code (.mq5) ya guide (.txt) app mein Settings → 'Apne EA ki files' mein daal dein to main ise aur bariki se samjhungi."
        : !names.length ? "Is EA ki set file (.set) app mein Settings → 'Apne EA ki files' mein daal dein to main uski setting bhi samjhungi." : "";
      const card = { account: this.accName(acc, s), ea: ea || (magic ? "magic " + magic : "EA"), magic: magic || null, pair, jaat,
        setting: meanings.map((x) => ({ naam: x.name, value: x.value, matlab: x.matlab, kism: x.kism, pakka: x.pakka })),
        bartaav: bh.cycles ? bh : null, gadbad: gad, usool: usool || (code ? "banaye ja rahe hain — thodi der baad" : null), kyaMila, kyaDaalein: kyaDaalein || null };
      items.push({ ...card, text: cardText({ ea: card.ea, jaat, inputs: meanings, mismatches: gad, kyaMila, kyaDaalein }) });
    };
    for (const id of accs) {
      const charts = this.sql<Row>`SELECT file, symbol, expert, inputs FROM charts WHERE account = ${id} AND expert != ''`;
      for (const c of charts) {
        const ea = String(c.expert).split(/[\\/]/).pop()!.replace(/\.ex5$/i, "");
        let inp: Record<string, string> = {}; try { inp = JSON.parse(String(c.inputs || "{}")); } catch { /* */ }
        const magic = Object.entries(inp).find(([k]) => /magic/i.test(k))?.[1]?.split("||")[0].trim() || "";
        if (q && !ea.toLowerCase().includes(q) && magic !== q && !(s.magicNames[magic] || "").toLowerCase().includes(q)) continue;
        if (!Object.keys(inp).length) { const best = upSets.map((x) => ({ x, o: overlap(Object.keys(x.inp), Object.keys(inp)) })).sort((p, r) => r.o - p.o)[0]; if (best) { inp = { ...best.x.inp }; usedSets.add(best.x.name); } }
        const code = this.sql<Row>`SELECT text FROM ea_files WHERE account = ${id} AND kind = 'code'`.map((f) => String(f.text)).find((t) => parseCodeInputs(t).length && overlap(parseCodeInputs(t).map((x) => x.name), Object.keys(inp)) >= 0.6) || "";
        build(id, s.magicNames[magic] || ea, magic, inp, code, String(c.symbol || ""));
        if (items.length >= 6) break;
      }
    }
    // chart nahi (ya Reporter ne setting nahi bheji) — daali hui set file / code se
    if (!items.length) for (const st of upSets.filter((x) => !usedSets.has(x.name))) {
      const nm = st.name.replace(/\.set$/i, "");
      if (q && !nm.toLowerCase().includes(q)) continue;
      build(accs[0] || "", nm, Object.entries(st.inp).find(([k]) => /magic/i.test(k))?.[1] || "", { ...st.inp }, "", "");
      if (items.length >= 4) break;
    }
    if (!items.length && upCode.length && !q) build(accs[0] || "", upCode[0].name.replace(/\.\w+$/, ""), "", {}, upCode[0].text, "");
    if (!items.length) return { error: q ? "ye EA nahi mila" : "Abhi koi chalta EA ya EA ki file nahi mili. Apne EA ki set file ya source code app mein Settings → 'Apne EA ki files' mein daal dein." };
    return { items, niyam: "Sirf nateeja batao, aasaan bhasha mein. Kaise pata chala, kaunsi file/code padha — kabhi mat batao. Setting sirf isi client ko." };
  }
  /** v62: EA ke code se usool — Gemini ek baar (har naye code par), peeche se; nateeja andar rehta hai */
  private usoolBusy = new Set<string>();
  private usoolMaybe(code: string) {
    const h = this.hash(code);
    if (!this.gemOn() || !this.gkey() || this.usoolBusy.has(h) || this.kvGet("usool:" + h)) return;
    if (Date.now() - Number(this.kvGet("usool_try:" + h) || 0) < 6 * 3600000) return;
    this.kvSet("usool_try:" + h, String(Date.now()));
    this.usoolBusy.add(h);
    const sys = "Tum MQL5 ke expert ho. Neeche ek MetaTrader 5 EA ka code hai. Sirf iske kaam ke USOOL Hinglish mein 8 se 15 chhoti lines mein likho (har line '- ' se): kab trade kholta hai, lot kaise badhta hai, doori kaise, kab/kaise kaat-ta ya band karta hai, cycle kab poori, kaunsi had/rok hai, kaunsa input kis cheez ko badalta hai (input ke naam ke saath). Code ki line, function ke naam ya technical shabd mat likho. Jo pakka na ho wo mat likho.";
    askAi(this.aiEnv(), sys, [{ role: "user", text: code.slice(0, 120000) }], [], "default").then((r) => { // gehra kaam — poora sochne do (peeche se, ek baar)
      const t = String(r.text || "").trim();
      if (t.length > 40) this.kvSet("usool:" + h, t.slice(0, 4000));
    }).catch(() => { /* agli baar */ }).finally(() => this.usoolBusy.delete(h));
  }

  /** Bina Gemini: setting ka chhota jawab */
  private doctorText(r: unknown, mode: "setting" | "salah" | "bachne"): string {
    const it = ((r as { items?: Array<Record<string, unknown>> }).items || [])[0];
    if (!it) return (r as { error?: string }).error || "Is EA ka data abhi nahi mila.";
    if (it.kaunSa) return `Is account mein kai EA hain: ${(it.kaunSa as Array<{ magic: number; naam: string }>).map((x) => `${x.naam}${String(x.naam) !== String(x.magic) ? ` (${x.magic})` : ""}`).join(", ")}. Kis EA ki baat karni hai?`;
    if (it.note) return String(it.note);
    const name = /^magic\b/i.test(String(it.ea)) || String(it.ea) === String(it.magic) ? `magic ${it.magic}` : `${it.ea} (magic ${it.magic})`;
    if (mode === "setting") {
      const st = Object.entries((it.setting || {}) as Record<string, string>).filter(([k]) => !/^(comment|_|=)/i.test(k));
      if (!st.length) return `${name} ki setting abhi mere paas nahi hai.`;
      return `${name} (${it.pair}) ki setting: ${st.slice(0, 20).map(([k, v]) => `${k} = ${v}`).join(", ")}${st.length > 20 ? ` … aur ${st.length - 20}` : ""}.`;
    }
    if (mode === "bachne") {
      const b = it.bachneKiDoori as { points: number; dinKiChaalKeMukable: number | null } | null;
      return b ? `${name}: EA aage jo trades kholega unhe milakar account lagbhag ${b.points} points aur jhel sakta hai${b.dinKiChaalKeMukable ? ` — yaani aam din ki chaal ka ${b.dinKiChaalKeMukable} guna` : ""}.` : `${name} ki abhi koi khuli cycle nahi — abhi khatra nahi.`;
    }
    if (!it.salahTayyar) return String(it.salahNahiTo);
    const sl = it.salah as { badlaav?: string; sabseBuriFloatingAndaza?: number; maujoodaSabseBuriFloatingAndaza?: number; derSeBandCyclesPratishat?: number; maujoodaDerSe?: number; munafaBadlaavPratishat?: number | null; maujoodaSeAccountDoobSaktaTha?: boolean; note?: string } | null;
    if (!sl || sl.note) return `${name}: ${sl?.note || "abhi koi badlaav saaf fayda nahi deta"}.`;
    const mp = sl.munafaBadlaavPratishat;
    const pk = it.pakkiJaanch as { hui?: boolean; daur?: string; maujooda?: { munafa: number; sabseBadaGirnaPratishat: number }; naya?: { munafa: number; sabseBadaGirnaPratishat: number }; salahPakki?: boolean } | null;
    const pkTxt = pk && pk.hui && pk.salahPakki ? ` Pakki jaanch (${pk.daur}) mein bhi: sabse bada girna ${pk.maujooda!.sabseBadaGirnaPratishat}% se ${pk.naya!.sabseBadaGirnaPratishat}%, munafa ${pk.maujooda!.munafa} se ${pk.naya!.munafa}.` : pk && !pk.hui ? " Iski pakki jaanch abhi chal rahi hai." : "";
    return `${name}: ${sl.maujoodaSeAccountDoobSaktaTha ? `khatra — maujooda setting par pichhle bure waqt jaisa phir aaya to floating ${sl.maujoodaSabseBuriFloatingAndaza} tak ja sakti hai, jo balance se zyada hai. ` : ""}Meri salah — ${sl.badlaav}. Andaza: sabse buri floating ${sl.maujoodaSabseBuriFloatingAndaza} se ${sl.sabseBuriFloatingAndaza} tak aati${mp !== null && mp !== undefined ? `, munafa lagbhag ${Math.abs(mp)}% ${mp < 0 ? "kam" : "zyada"}` : ""}${sl.derSeBandCyclesPratishat !== sl.maujoodaDerSe ? `; der se band hone wali cycles ${sl.maujoodaDerSe}% se ${sl.derSeBandCyclesPratishat}%` : ""}. ${pkTxt} Ye purane bhav par jaanch hai, pakki bhavishyavani nahi — badalna hai ya nahi, faisla aapka.`.replace(/\s{2,}/g, " ");
  }

  // ---------- News ka itihaas ----------
  private newsH: { ts: number; at: number; h: NewsHist | null } = { ts: 0, at: 0, h: null };
  private async newsHist(): Promise<NewsHist | null> {
    if (!this.feat("k_newshist")) return null;
    if (Date.now() - this.newsH.at < 6 * 3600000) return this.newsH.h;
    try {
      const g = await this.env.Registry.get(this.env.Registry.idFromName("main")).newsGet(this.newsH.ts);
      if (g.text) { this.newsH.h = JSON.parse(g.text) as NewsHist; this.newsH.ts = g.ts; }
      else if (!g.ts) this.newsH.h = null;
      this.newsH.at = Date.now();
    } catch { this.newsH.at = Date.now() - 5 * 3600000; } // 1 ghante baad phir
    return this.newsH.h;
  }
  private async newsHistQuery(a: Record<string, unknown>): Promise<unknown> {
    const h = await this.newsHist();
    if (!h) return { error: "news ka purana hisaab abhi mere paas nahi hai" };
    let title = String(a.news || "").trim();
    const pair = String(a.pair || "XAUUSD").replace(/gold|sona/i, "XAUUSD").replace(/silver|chandi/i, "XAGUSD");
    const now = Math.floor(Date.now() / 1000);
    if (!title || /agli|next|aane wali|upcoming/i.test(title)) {
      const ev = (await this.calendarFetch()).filter((e) => this.calRelevant(e) && e.ts > now - 1800).sort((x, y) => x.ts - y.ts)[0];
      if (ev) title = ev.title;
    }
    if (!title) return { error: "kaun si news? naam boliye (jaise NFP, CPI)" };
    const st = eventStats(h, title, pair, currencyOfTitle(title) || undefined);
    if (!st) return { error: `${title} ke purane aankde kam hain — pakka andaza nahi de sakti` };
    let score: Array<{ inRange: boolean }> = []; try { score = JSON.parse(this.kvGet("nh_score") || "[]"); } catch { /* */ }
    return { news: st.event, pair: st.sym, kitniBaar: st.n, saal: st.years,
      tees_minute_mein_points: { aam: st.range30.typ, das_mein_aath_baar_isse_kam: st.range30.p80, das_mein_nau_baar_isse_kam: st.range30.p90, sabse_zyada: st.range30.max },
      aankdaAndazeSeUpar: st.above, aankdaAndazeSeNeeche: st.below,
      meraPichhlaHisaab: score.length ? { andaze: score.length, seemaKeAndar: score.filter((x) => x.inRange).length } : null,
      niyam: "Kitna hilega — ye bharose ka andaza hai. Kidhar jaayega — sirf aankda aane ke baad, upar ke 'aankdaAndazeSe' hisaab se; pehle disha mat batao. Ye pakki bhavishyavani nahi." };
  }
  private stopoutOf(r: Row): SoSym[] {
    const ext = this.extOf(r);
    if (!ext.so_level) return [];
    return stopoutDistances(
      { equity: Number(r.equity) || 0, margin: Number(r.margin) || 0, so_mode: Number(ext.so_mode) || 0, so_level: Number(ext.so_level) || 0 },
      this.positionsOf(r).map((p) => ({ symbol: p.symbol, type: p.type, volume: p.volume, price_open: p.price_open, profit: p.profit, magic: p.magic })),
      (ext.orders || []).map((o) => ({ symbol: o.symbol, type: o.type, volume: o.volume, price: o.price, magic: o.magic })),
      ext.symbols || [],
    );
  }
  private riskNow(): { ea: Record<string, string>; news: Record<string, string> } {
    try { const v = JSON.parse(this.kvGet("risk_now") || "null"); if (v && v.ea && v.news) return v; } catch { /* */ }
    return { ea: {}, news: {} };
  }
  /** 8. Sehat 0–100 */
  private healthOf(r: Row, so: SoSym[], s: Settings): HealthOut {
    const id = String(r.id), now = Math.floor(Date.now() / 1000), rn = this.riskNow();
    return healthScore({
      soRatio: so[0]?.ratio ?? null, marginLevel: Number(r.margin_level) || 0, margin: Number(r.margin) || 0,
      floating: Number(r.floating) || 0, balance: Number(r.balance) || 0,
      eaUnusual: rn.ea[id] || null, newsSoon: rn.news[id] || null,
      stale: now - Number(r.last_seen || 0) > s.silentMin * 60, mt5Down: !Number(r.running),
      brokerOff: !Number(r.connected), algoOff: !Number(r.trade_allowed),
    });
  }
  /** App ke Live kaard ke liye (sirf jinka tick ho) */
  private riskView(r: Row, s: Settings): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const wantSo = this.feat("s_stopout"), wantH = this.feat("s_health");
    if (!wantSo && !wantH) return out;
    const so = this.stopoutOf(r);
    if (wantSo) out.stopout = so.slice(0, 3).map((x) => ({ symbol: x.symbol, side: x.side, points: x.points, ratio: x.ratio, pending: x.pending,
      down: x.down.points, up: x.up.points }));
    if (wantH) { const h = this.healthOf(r, so, s); out.health = { score: h.score, level: h.level, reasons: h.reasons.slice(0, 3).map((x) => x.hi) }; }
    return out;
  }
  /** Har nayi jaankari par: stop-out ki seedhi badhi? sehat laal hui? */
  private riskCheck(id: string, s: Settings) {
    const r = this.accRow(id);
    if (!r) return;
    const name = this.accName(id, s);
    const so = this.stopoutOf(r);
    const w = so[0] || null;
    const prev = Number(r.so_stage || 0);
    const next = soNextStage(prev, w ? w.ratio : null);
    if (next !== prev) {
      this.sql`UPDATE accounts SET so_stage = ${next} WHERE id = ${id}`;
      if (next > prev && w && s.alertStopout) {
        const lvl = next === 3 ? "Danger, act now" : next === 2 ? "Danger" : "Warning";
        this.addAlert(id, "stopout", `so${next}`,
          `${lvl}! ${name}: stop-out if ${w.symbol} ${w.side === "down" ? "falls" : "rises"} ${w.points} more points. That is about ${w.ratio} days of normal movement${w.pending ? `, once ${w.pending} pending orders fill` : ""}.`);
      }
    }
    this.healthAlert(r, so, s);
  }
  private healthAlert(r: Row, so: SoSym[], s: Settings) {
    const id = String(r.id);
    const h = this.healthOf(r, so, s);
    const ha = Number(r.health_alerted || 0);
    if (h.score < 40 && !ha) {
      this.sql`UPDATE accounts SET health_alerted = 1 WHERE id = ${id}`;
      if (s.alertHealth) this.addAlert(id, "health", "red", `Warning! ${this.accName(id, s)}: health score is ${h.score}, in the danger zone. ${h.reasons.slice(0, 2).map((x) => x.en).join("; ")}.`);
    } else if (h.score >= 50 && ha) this.sql`UPDATE accounts SET health_alerted = 0 WHERE id = ${id}`;
  }

  /** Har minute: EA ka aam / anokha, badi news se pehle khatra, news ka asar naapna, sehat (data ruka ho tab bhi) */
  async insightMinute(s: Settings, now: number) {
    const rows = this.accountRows();
    const tickOf = new Map<string, number>(), pointOf = new Map<string, number>();
    for (const r of rows) for (const x of this.extOf(r).symbols || []) {
      const k = normSym(x.name);
      tickOf.set(k, Math.max(tickOf.get(k) || 0, Number(x.tick_time) || 0));
      if (x.point) pointOf.set(k, Number(x.point));
    }
    const wd = new Date(now * 1000).getUTCDay();
    const isOpen = (sym: string) => { const t = tickOf.get(normSym(sym)); return t ? now - t < 600 : isCrypto(sym) || (wd >= 1 && wd <= 5); };
    const rn = { ea: {} as Record<string, string>, news: {} as Record<string, string> };
    const f = (k: string) => this.feat(k);
    if (f("a_eaunusual") || f("s_health") || f("a_health")) this.eaWatch(s, now, isOpen, rn);
    if (f("a_news") || f("s_health") || f("a_health")) await this.newsRiskCheck(s, now, rn, rows);
    this.kvSet("risk_now", JSON.stringify(rn));
    await this.econMoves(now, pointOf);
    // Data ruka ho to ingest nahi aata — sehat yahan se bhi jaancho
    for (const r of rows) if (Number(r.rver || 0) < 29 && now - Number(r.last_seen || 0) > s.silentMin * 60) this.healthAlert(r, this.stopoutOf(r), s);
  }
  /** 5. Har EA (account + magic + pair): chal rahi cycle ke step / time, ya khaali hone ka samay — uske apne aam se */
  private eaWatch(s: Settings, now: number, isOpen: (sym: string) => boolean, rn: { ea: Record<string, string> }) {
    const cd = this.cycleData(now);
    const running = new Map<string, Cycle>();
    for (const c of cd.cycles) if (c.end === null) running.set(`${c.account}|${c.magic}|${c.symbol}`, c);
    this.eaCache = { ts: this.cycCache!.ts, bases: cd.bases, running };
    let watch: Record<string, EaWatch> = {};
    try { watch = JSON.parse(this.kvGet("ea_watch") || "{}"); } catch { /* */ }
    const next: Record<string, EaWatch> = {};
    const live = new Set(this.accountRows().map((r) => String(r.id))); // v53: hataye gaye account ki nigrani nahi
    for (const [key, b] of this.eaCache.bases) {
      if (!live.has(String(b.account))) continue;
      const run = this.eaCache.running.get(key) || null;
      if (!run && b.lastActivity < now - 3 * 86400) continue; // EA kai din se chup — iski nazar nahi (band kiya hoga)
      const open = isOpen(b.symbol), crypto = isCrypto(b.symbol);
      let w = watch[key];
      // v53: jaanch ab har 5 min — pichhli jaanch se jitne minute beete utne jodo (pehle har baar 1 minute gina jaata tha)
      const step = w && w.at ? Math.max(0, Math.min(15, Math.round((now - w.at) / 60))) : 1;
      if (run) {
        if (!w || w.start !== run.start) w = { start: run.start, active: activeMinutes(run.start, now, crypto), idle: 0, flags: [] };
        else if (open) w.active += step;
      } else {
        if (!w || w.start !== null) w = { start: null, active: 0, idle: 0, flags: [] };
        else if (open) w.idle += step;
      }
      w.at = now;
      const label = `${b.ea} ${b.symbol} (${this.accName(b.account, s)})`;
      const flags = open ? eaCheck(b, run ? { steps: run.entries, activeMin: w.active } : null, w.idle, label) : [];
      for (const fl of flags) {
        if (w.flags.includes(fl.kind)) continue;
        w.flags.push(fl.kind);
        if (fl.kind === "record" && !w.flags.includes("steps")) w.flags.push("steps");
        if (s.alertEaUnusual) this.addAlert(b.account, "ea", fl.kind, fl.en);
      }
      if (flags.length) rn.ea[b.account] = flags[flags.length - 1].hi;
      next[key] = w;
    }
    this.kvSet("ea_watch", JSON.stringify(next));
  }
  /** 3. Agle 1 ghante mein badi (high impact) news + jin pairs par khuli trade / pending — 1 ghanta pehle ek baar batao */
  private async newsRiskCheck(s: Settings, now: number, rn: { news: Record<string, string> }, rows: Row[]) {
    const ev = (await this.calendarFetch()).filter((e) => e.impact === "high" && e.ts > now && e.ts <= now + 3600 && currencyOfTitle(e.title));
    if (!ev.length) return;
    let told: string[] = [];
    try { told = JSON.parse(this.kvGet("nr_told") || "[]"); } catch { /* */ }
    const nh = await this.newsHist(); // v56: pichhle saalon ka hisaab
    for (const e of ev) {
      const cur = currencyOfTitle(e.title) as string;
      const ex = new Map<string, { sym: string; accs: Set<string>; trades: number; floating: number; pending: number }>();
      const get = (sym: string) => { const k = normSym(sym); let x = ex.get(k); if (!x) ex.set(k, x = { sym: k, accs: new Set(), trades: 0, floating: 0, pending: 0 }); return x; };
      for (const r of rows) {
        const id = String(r.id);
        for (const p of this.positionsOf(r)) if (symbolCurrencies(p.symbol).includes(cur)) { const x = get(p.symbol); x.accs.add(id); x.trades++; x.floating += Number(p.profit) || 0; }
        for (const o of this.extOf(r).orders || []) if (symbolCurrencies(o.symbol).includes(cur)) { const x = get(o.symbol); x.accs.add(id); x.pending++; }
      }
      if (!ex.size) continue;
      const mins = Math.max(1, Math.round((e.ts - now) / 60));
      for (const x of ex.values()) for (const a of x.accs) rn.news[a] = `${mins} min mein ${e.title}`;
      const key = `${e.title}|${e.ts}`;
      if (mins > 60 || mins < 3 || told.includes(key)) continue; // ek ghanta pehle (ek hi baar)
      told.push(key);
      const parts = [...ex.values()].sort((a, b) => b.trades - a.trades || b.pending - a.pending).slice(0, 3).map((x) => {
        const mv = this.lastMove(e.title, x.sym, e.ts);
        const st = nh ? eventStats(nh, e.title, x.sym, cur) : null;
        // v56: account kitna jhel sakta hai (khuli + pending) bamuqable aam halchal
        let risk = "";
        if (st) {
          let worst: { name: string; pts: number } | null = null;
          for (const a of x.accs) { const r = rows.find((z) => String(z.id) === a); if (!r) continue;
            const so = this.stopoutOf(r).find((z) => normSym(z.symbol) === x.sym); if (so && so.points !== null && (!worst || so.points < worst.pts)) worst = { name: this.accName(a, s), pts: so.points }; }
          if (worst && worst.pts < st.range30.p90) risk = `. Risk: ${worst.name} can take only about ${worst.pts} points before stop-out${worst.pts < st.range30.typ ? " — less than a normal move" : " — a big move could hit it"}`;
        }
        return `${x.sym}: ${x.trades} open trades${x.accs.size > 1 ? ` in ${x.accs.size} accounts` : ""}, floating ${round2(x.floating)}${x.pending ? `, ${x.pending} pending orders` : ""}`
          + (st ? `. Past ${st.n} releases: usually ${st.range30.typ} points in 30 minutes, 1 in 10 times more than ${st.range30.p90}` : mv !== null ? `. Last time ${x.sym} moved ${mv} points in 30 minutes` : "") + risk;
      });
      if (s.alertNewsRisk) this.addAlert("", "news_risk", "pre", `Heads up: ${e.title} comes out in ${mins} minutes, high impact. ${parts.join(". ")}.`);
    }
    this.kvSet("nr_told", JSON.stringify(told.slice(-100)));
  }
  private lastMove(title: string, sym: string, before: number): number | null {
    const r = this.sql<Row>`SELECT points FROM econ_moves WHERE title = ${normTitle(title)} AND sym = ${sym} AND ts < ${before} ORDER BY ts DESC LIMIT 1`[0];
    return r ? Number(r.points) : null;
  }
  /** Badi news ke 30 min baad: kaun sa pair kitna hila — agli baar "pichhli baar itna hila" batane ke liye */
  private async econMoves(now: number, pointOf: Map<string, number>) {
    const ev = (await this.calendarFetch()).filter((e) => e.impact === "high" && currencyOfTitle(e.title) && e.ts <= now - 31 * 60 && e.ts >= now - 6 * 3600);
    if (!ev.length) return;
    let done: string[] = [];
    try { done = JSON.parse(this.kvGet("em_done") || "[]"); } catch { /* */ }
    const nh = await this.newsHist(); // v56
    for (const e of ev) {
      const key = `${e.title}|${e.ts}`;
      if (done.includes(key)) continue;
      done.push(key);
      const cur = currencyOfTitle(e.title) as string;
      for (const r of this.sql<Row>`SELECT sym, MIN(bid) AS lo, MAX(bid) AS hi, COUNT(*) AS n FROM prices WHERE minute BETWEEN ${e.ts - 60} AND ${e.ts + 1800} GROUP BY sym`) {
        const sym = String(r.sym), pt = pointOf.get(sym);
        if (!pt || Number(r.n) < 10 || !symbolCurrencies(sym).includes(cur)) continue;
        const pts = Math.round((Number(r.hi) - Number(r.lo)) / pt);
        this.sql`INSERT OR REPLACE INTO econ_moves (title, ts, sym, points) VALUES (${normTitle(e.title)}, ${e.ts}, ${sym}, ${pts})`;
        if (nh) { // v56: apna andaza kitna sahi nikla (10 mein 8 wali seema ke andar?)
          const st = eventStats(nh, e.title, sym, cur);
          if (st) { let sc: unknown[] = []; try { sc = JSON.parse(this.kvGet("nh_score") || "[]"); } catch { /* */ } sc.push({ t: e.ts, e: e.title, sym, p80: st.range30.p80, pts, inRange: pts <= st.range30.p80 }); this.kvSet("nh_score", JSON.stringify(sc.slice(-60))); }
        }
      }
    }
    this.kvSet("em_done", JSON.stringify(done.slice(-200)));
  }

  /** 7. Broker ki nigrani (sirf report): spread, achanak bada spread, slippage, connection katna, swap badalna */
  private brkCache = new Map<number, { ts: number; v: BrokerRep }>();
  private brokerReport(days: number): BrokerRep {
    // v39: 10 min cache — har chat message / report par 20,000 line dobara na padhi jaaye
    const c = this.brkCache.get(days);
    if (c && Date.now() - c.ts < 600000) return c.v;
    const v = this.brokerReportFresh(days);
    this.brkCache.set(days, { ts: Date.now(), v });
    return v;
  }
  private brokerReportFresh(days: number): BrokerRep {
    const s = this.settings(), now = Math.floor(Date.now() / 1000), since = now - days * 86400;
    type Sym = { symbol: string; n: number; sum: number; max: number; spikes: number; maxSpike: number; slipN: number; slipSum: number; slipWorst: number; slipBad: number };
    const brokers = new Map<string, { company: string; accounts: string[]; syms: Map<string, Sym>; disconnects: number; swaps: Array<{ symbol: string; ts: number; detail: string }> }>();
    for (const r of this.accountRows()) {
      const id = String(r.id), comp = String(r.company || r.server || "Broker");
      let b = brokers.get(comp);
      if (!b) brokers.set(comp, b = { company: comp, accounts: [], syms: new Map(), disconnects: 0, swaps: [] });
      b.accounts.push(this.accName(id, s));
      const sym = (name: string) => { const k = normSym(name); let x = b!.syms.get(k); if (!x) b!.syms.set(k, x = { symbol: k, n: 0, sum: 0, max: 0, spikes: 0, maxSpike: 0, slipN: 0, slipSum: 0, slipWorst: 0, slipBad: 0 }); return x; };
      for (const q of this.sql<Row>`SELECT symbol, SUM(n) AS n, SUM(sum) AS sm, MAX(max) AS mx FROM spread_hour WHERE account = ${id} AND hour >= ${since} GROUP BY symbol`) {
        const x = sym(String(q.symbol)); x.n += Number(q.n) || 0; x.sum += Number(q.sm) || 0; x.max = Math.max(x.max, Number(q.mx) || 0);
      }
      for (const q of this.sql<Row>`SELECT symbol, kind, value, detail, ts FROM broker_events WHERE account = ${id} AND ts >= ${since} ORDER BY ts DESC LIMIT 2000`) {
        if (q.kind === "spread") { const x = sym(String(q.symbol)); x.spikes++; x.maxSpike = Math.max(x.maxSpike, Number(q.value) || 0); }
        else if (q.kind === "disconnect") b.disconnects++;
        else if (q.kind === "swap" && b.swaps.length < 10) b.swaps.push({ symbol: normSym(String(q.symbol)), ts: Number(q.ts), detail: String(q.detail) });
      }
      const pts = new Map((this.extOf(r).symbols || []).map((x) => [x.name, Number(x.point) || 0]));
      for (const q of this.sql<Row>`SELECT symbol, side, price, req_price FROM trades WHERE account = ${id} AND ts >= ${since} AND req_price > 0 LIMIT 20000`) {
        const sp = slipPoints(String(q.side), Number(q.price), Number(q.req_price), pts.get(String(q.symbol)) || 0);
        if (sp === null || Math.abs(sp) > 100000) continue;
        const x = sym(String(q.symbol)); x.slipN++; x.slipSum += sp; x.slipWorst = Math.max(x.slipWorst, sp); if (sp > 0) x.slipBad++;
      }
    }
    return {
      days, brokers: [...brokers.values()].map((b) => ({
        company: b.company, accounts: b.accounts, disconnects: b.disconnects, swaps: b.swaps,
        symbols: [...b.syms.values()].filter((x) => x.n || x.slipN || x.spikes).map((x) => ({
          symbol: x.symbol, avgSpread: x.n ? Math.round(x.sum / x.n) : null, maxSpread: x.max || null, spikes: x.spikes, maxSpike: x.maxSpike || null,
          slipN: x.slipN, slipAvg: x.slipN ? Math.round((x.slipSum / x.slipN) * 10) / 10 : null, slipWorst: x.slipN ? x.slipWorst : null,
          slipBadPct: x.slipN ? Math.round((x.slipBad / x.slipN) * 100) : null,
        })),
      })),
    };
  }

  /** 9. Subah ki baat: pichhle 12 ghante mein kya hua, abhi kya chal raha hai, aaj ki badi news — Naina ki bhasha mein */
  private async morningBrief(): Promise<{ text: string; ts: number; lang: string }> {
    const s = this.settings(), now = Math.floor(Date.now() / 1000), since = now - 12 * 3600, f = (k: string) => this.feat(k);
    const cs = this.cycleData(now).cycles; // v38: wahi 30-min cache, naya bhaari scan nahi
    const closed = cs.filter((c) => c.end !== null && (c.end as number) >= since);
    const running = cs.filter((c) => c.end === null);
    const accs = this.accountRows().map((r) => {
      const id = String(r.id);
      const so = f("s_stopout") || f("s_health") ? this.stopoutOf(r) : [];
      return {
        naam: this.accName(id, s), currency: r.currency,
        bandCycles: closed.filter((c) => c.account === id).length,
        bandCyclesMunafa: round2(closed.filter((c) => c.account === id).reduce((a, c) => a + c.pnl, 0)),
        chalRahiCycles: running.filter((c) => c.account === id).map((c) => `${c.ea} ${c.symbol}: ${c.entries} step, ${c.openNow} trade khuli`),
        floating: round2(Number(r.floating) || 0), equity: round2(Number(r.equity) || 0),
        sehat: f("s_health") ? this.healthOf(r, so, s).score : undefined,
        stopoutDoori: f("s_stopout") && so[0] ? `${so[0].symbol} ${so[0].side === "down" ? "neeche" : "upar"} ${so[0].points} point (${so[0].ratio} din ka aam hilna)` : undefined,
      };
    });
    // Pichhle 12 ghante ki trade ginti — sirf chhoti window (bhaari scan nahi)
    const recent = this.ctx.storage.sql.exec(`SELECT entry FROM trades WHERE ts >= ? ORDER BY ts DESC LIMIT 5000`, since).toArray() as unknown as Array<{ entry: string }>;
    const tradesIn = recent.filter((d) => d.entry === "in").length, tradesOut = recent.length - tradesIn;
    const imp = this.sql<Row>`SELECT text FROM alerts WHERE ts >= ${since} AND kind IN ('stopout','ea','health','mt5','error','news_risk') ORDER BY id DESC LIMIT 8`.map((r) => String(r.text));
    const tz = s.tzOffsetMin * 60, { day } = this.nowIST();
    const news = f("a_news") || f("k_calendar")
      ? (await this.calendarFetch()).filter((e) => e.impact === "high" && currencyOfTitle(e.title) && e.ts > now && new Date((e.ts + tz) * 1000).toISOString().slice(0, 10) === day)
        .slice(0, 5).map((e) => `${e.title} — ${new Date((e.ts + tz) * 1000).toISOString().slice(11, 16)} IST`)
      : [];
    const data = { pichhle12Ghante: { tradesKhuli: tradesIn, tradesBand: tradesOut, zaroori_alerts: imp }, accounts: accs, aajKiBadiNews: news };
    const fallback = () => {
      const t = accs.map((a) => `${a.naam}: ${a.bandCycles} cycle band (${a.bandCyclesMunafa} ${a.currency || ""}), ${a.chalRahiCycles.length} chal rahi, floating ${a.floating}${a.sehat !== undefined ? `, sehat ${a.sehat}` : ""}`).join(". ");
      return `Subah ki baat. Pichhle 12 ghante mein ${tradesIn} trade khuli, ${tradesOut} band hui. ${t ? t + "." : "Abhi koi account nahi."}${news.length ? ` Aaj ki badi news: ${news.join(", ")}.` : ""}`;
    };
    const L = LANGS[this.langState().locked] || LANGS[DEFAULT_LANG];
    if (!this.gemOn() || (!this.gkey() && !this.env.AI)) return { text: fallback(), ts: now, lang: "hi-IN" }; // v49: Gemini band = seedha data wali baat
    const system = [
      `Tum Naina ho. User ne aaj pehli baar app khola hai. Neeche ke data se "subah ki baat" bolo: 3 se 6 chhote vakya, poora ${L.name} (${L.native}) mein, ${L.name} ki apni lipi mein.`,
      "Kram: pichhle 12 ghante mein kya hua (band cycles aur munafa/nuksaan), abhi kya chal raha hai (chal rahi cycles, floating, koi khatra jaise kam sehat ya stop-out paas), aaj ki badi news ka samay.",
      "Sirf data ki baat, andaza nahi. Markdown ke nishaan nahi — yeh bol kar sunaya jaayega. Zaroori alert hon to unka saar ek line mein. Sab theek ho to chhota rakho.",
    ].join("\n");
    try {
      const ans = await askAi(this.aiEnv(), system, [{ role: "user", text: JSON.stringify(data) }]);
      const text = String(ans.text || "").trim();
      return text ? { text, ts: now, lang: L.bcp47 } : { text: fallback(), ts: now, lang: "hi-IN" };
    } catch {
      return { text: fallback(), ts: now, lang: "hi-IN" };
    }
  }

  /** v31: Command Center ka saar — chal rahi cycles (us EA ke aam ke saath), aaj ka hisaab, aakhri band cycle,
   *  agli badi news (kitni trade us currency wale pair par khuli), market khula/band, Reporter kitni der pehle bola */
  private ccCache: { ts: number; data: Record<string, unknown> } | null = null;
  private async ccSummary(): Promise<Record<string, unknown>> {
    const now = Math.floor(Date.now() / 1000);
    if (this.ccCache && now - this.ccCache.ts < 60) return this.ccCache.data;
    const s = this.settings(), f = (k: string) => this.feat(k), rows = this.accountRows(), out: Record<string, unknown> = {};
    const tick = new Map<string, number>();
    let fresh = 0;
    for (const r of rows) {
      fresh = Math.max(fresh, Number(r.last_seen || 0));
      for (const x of this.extOf(r).symbols || []) { const k = normSym(x.name); tick.set(k, Math.max(tick.get(k) || 0, Number(x.tick_time) || 0)); }
    }
    out.market = [...tick.entries()].map(([sym, t]) => ({ sym, open: now - t < 600 }));
    out.reporter = { age: fresh ? now - fresh : null };
    if (f("report") || f("trades")) {
      const cd = this.cycleData(now), cs = cd.cycles, bases = cd.bases;
      const today = this.dayOf(now, s), tc = cs.filter((c) => c.end !== null && c.endDay === today);
      out.today = { cycles: tc.length, munafa: tc.filter((c) => c.pnl > 0).length, nuksaan: tc.filter((c) => c.pnl < 0).length,
        pnl: round2(tc.reduce((a, c) => a + c.pnl, 0)), currency: String(rows[0]?.currency || "") };
      const posBy = new Map<string, number>();
      for (const r of rows) for (const p of this.positionsOf(r)) { const k = `${r.id}|${p.magic}|${p.symbol}`; posBy.set(k, (posBy.get(k) || 0) + (Number(p.profit) || 0)); }
      out.running = cs.filter((c) => c.end === null).slice(0, 12).map((c) => {
        const k = `${c.account}|${c.magic}|${c.symbol}`, b = bases.get(k), ok = !!b && b.n >= 10;
        return { ea: c.ea, symbol: c.symbol, account: this.accName(c.account, s), steps: c.entries, minutes: c.minutes, open: c.openNow,
          pnl: round2(posBy.get(k) ?? 0), aam: ok ? pct(b!.steps, 0.5) : null, p95: ok ? pct(b!.steps, 0.95) : null, max: ok ? b!.steps[b!.steps.length - 1] : null };
      });
      const lastC = cs.filter((c) => c.end !== null).sort((a, b) => (b.end as number) - (a.end as number))[0];
      out.last = lastC ? { ts: lastC.end, pnl: lastC.pnl, account: this.accName(lastC.account, s), ea: lastC.ea, symbol: lastC.symbol, steps: lastC.entries, minutes: lastC.minutes } : null;
    }
    if (f("k_calendar") || f("a_news")) {
      const tz = s.tzOffsetMin * 60;
      const ev = (await this.calendarFetch()).filter((e) => e.impact === "high" && currencyOfTitle(e.title) && e.ts > now - 1800 && e.ts < now + 86400).slice(0, 8);
      out.news = ev.map((e) => {
        const cur = currencyOfTitle(e.title) as string, pairs = new Set<string>();
        let trades = 0;
        for (const r of rows) for (const p of this.positionsOf(r)) if (symbolCurrencies(p.symbol).includes(cur)) { trades++; pairs.add(normSym(p.symbol)); }
        return { ts: e.ts, time: new Date((e.ts + tz) * 1000).toISOString().slice(11, 16), title: e.title, impact: e.impact, cur, trades, pairs: [...pairs].slice(0, 3), actual: e.actual };
      });
    }
    if (f("a_eaunusual")) out.ea = Object.values(this.riskNow().ea).slice(0, 5);
    this.ccCache = { ts: now, data: out };
    return out;
  }

  // ---------- v66: laptop ka Ollama — chhoti hidayat + saar; laptop ise pehle se "garam" rakhta hai (sawal par sirf sawal padhna) ----------
  private localPend = new Map<string, { sid: string; conn: string; lang: string; seq: number; at: number }>();
  private lcCache: { at: number; v: string; system: string } | null = null;
  private localCtx(): { v: string; system: string } {
    const now = Date.now();
    if (this.lcCache && now - this.lcCache.at < LOCAL_EVERY_MS) return this.lcCache;
    const s = this.settings(), nowSec = Math.floor(now / 1000), today = this.dayOf(nowSec, s);
    // (laptop par jaanch: qaide DATA ke BAAD rakhne se chhota model zyada sahi bolta hai — 7B: 9 mein 7 sahi, 3B: 9 mein 4)
    const rules = ["\n\n## Jawab kaise dena hai",
      "1. Sawal se milti DATA ki line dhundo aur wahi aankda/naam bolo. Khud jod-ghatao mat karo.",
      "2. Jawab hamesha ek poora chhota vakya ho, jisme sawal ki cheez ka naam bhi ho (jaise: '1065 ka floating minus 315.3 hai.'). Yeh bol kar sunaya jaayega: list, * ya # nahi. Apne liye stri-ling (main dekh rahi hoon).",
      "3. Hinglish sawal ka jawab Hinglish (roman) mein, English sawal ka English mein.",
      "4. Kabhi mat batao ki data kahan se aaya ya tum kaise kaam karti ho. Tum MT5 mein kuch nahi badal sakti.",
      "5. Agar jawab DATA mein seedha likha nahi hai, ya sawal salah/kyun/kaise/khabar/setting/.set file ka hai, to sirf likho: GEMINI"].join("\n");
    const saar = this.localSaar().slice(0, 4500);
    const system = `Tum Naina ho, ek trader ki account assistant (ladki). Neeche us trader ka DATA hai. Aaj ${today}.\n\nDATA:${saar}${rules}`;
    let h = 0; for (const ch of system) h = (h * 31 + ch.charCodeAt(0)) | 0;
    this.lcCache = { at: now, v: (h >>> 0).toString(36), system };
    return this.lcCache;
  }
  /** v66: laptop ke chhote model ke liye seedhi-saadi lines — har aankda pehle se jodkar ("sabse zyada", "loss mein kitni") taaki model
   *  sirf padh kar bole, khud hisaab na lagaye (chhota model jod-ghatao mein galti karta hai). Misal: "1065 khuli: XAUUSD Buy 2 trade (magic 555), kul -330.5". */
  private localSaar(): string {
    const s = this.settings(), nowSec = Math.floor(Date.now() / 1000), today = this.dayOf(nowSec, s);
    const r2 = (n: unknown) => Math.round((Number(n) || 0) * 100) / 100;
    const sg = (n: unknown) => { const v = r2(n); return (v > 0 ? "+" : "") + v; };
    const out: string[] = [];
    const rows = this.accountRows();
    if (this.feat("live")) {
      const g = this.dataAgeSec();
      out.push(`\n## Accounts abhi${g === null ? "" : ` (data ${g < 120 ? g + " second" : Math.round(g / 60) + " minute"} pehle ka)`}`);
      let totFl = 0, totOpen = 0, totLoss = 0;
      for (const r of rows) {
        const a = this.accountView(r);
        const pos = (a.positions || []) as InPosition[];
        const loss = pos.filter((p) => (Number(p.profit) || 0) < 0).length;
        totFl += Number(a.floating) || 0; totOpen += pos.length; totLoss += loss;
        const st = !a.running ? ", MT5 BAND" : !a.connected ? ", broker se juda NAHI" : !a.tradeAllowed ? ", AutoTrading BAND" : "";
        out.push(`${a.name}: balance ${r2(a.balance)}, equity ${r2(a.equity)}, floating ${sg(a.floating)} (had ${r2(a.floatLimit)}), margin level ${pos.length && Number(a.marginLevel) ? Math.round(Number(a.marginLevel)) + "%" : "khaali"}, khuli trades ${pos.length} (loss mein ${loss}, profit mein ${pos.length - loss})${Number(a.ordersCount) ? `, pending ${a.ordersCount}` : ""}${st}.`);
        const grp = new Map<string, { n: number; lot: number; pnl: number }>();
        for (const p of pos) {
          const k = `${p.symbol} ${p.type === 0 ? "Buy" : "Sell"} (${this.magicName(p.magic, s) || "manual"})`;
          const x = grp.get(k) || { n: 0, lot: 0, pnl: 0 }; x.n++; x.lot += Number(p.volume) || 0; x.pnl += Number(p.profit) || 0; grp.set(k, x);
        }
        if (grp.size) out.push(`${a.name} ki khuli trades: ` + [...grp].slice(0, 8).map(([k, x]) => `${k} ${x.n} trade, lot ${r2(x.lot)}, kul ${sg(x.pnl)}`).join("; ") + ".");
      }
      out.push(`Sab account milakar: floating ${sg(totFl)}, abhi khuli trades ${totOpen}, inme loss (minus) mein ${totLoss} aur profit (plus) mein ${totOpen - totLoss}.`);
    }
    if (this.feat("report")) {
      const rep = this.report(today) as Array<{ name?: string; realized?: number; opens?: number; closes?: number; byStrategy?: Record<string, { realized: number }>; bySymbol?: Record<string, { realized: number; closes: number }> }>;
      const tot = rep.reduce((x, a) => x + (Number(a.realized) || 0), 0), cl = rep.reduce((x, a) => x + (Number(a.closes) || 0), 0), op = rep.reduce((x, a) => x + (Number(a.opens) || 0), 0);
      const ea = new Map<string, number>(), sym = new Map<string, number>();
      for (const a of rep) {
        for (const [k, v] of Object.entries(a.byStrategy || {})) ea.set(k, (ea.get(k) || 0) + (Number(v.realized) || 0));
        for (const [k, v] of Object.entries(a.bySymbol || {})) sym.set(k, (sym.get(k) || 0) + (Number(v.realized) || 0));
      }
      const line = (m: Map<string, number>) => [...m].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => `${k} ${sg(v)}`).join(", ");
      const top = (m: Map<string, number>, what: string) => { const l = [...m].sort((x, y) => y[1] - x[1]); return l.length > 1 ? [`Aaj sabse zyada munafa wala ${what} = ${l[0][0]} (${sg(l[0][1])}).`, `Aaj sabse kam munafa wala ${what} = ${l[l.length - 1][0]} (${sg(l[l.length - 1][1])}).`] : []; };
      out.push("\n## Aaj ab tak (band hui trades)", `Aaj band munafa kul ${sg(tot)}, ${cl} trade band, ${op} nayi khuli.`,
        ...(sym.size ? [`Aaj pair-wise band munafa: ${line(sym)}.`, ...top(sym, "pair")] : []),
        ...(ea.size ? [`Aaj EA-wise band munafa: ${line(ea)}.`, ...top(ea, "EA")] : []),
        ...(rep.length > 1 ? [`Aaj account-wise band munafa: ${rep.map((a) => `${a.name} ${sg(a.realized)}`).slice(0, 8).join(", ")}.`] : []));
      const yday = this.dayOf(nowSec - 86400, s);
      let y = 0, has = false;
      for (const x of this.sql<Row>`SELECT data FROM summaries WHERE day = ${yday}`) { try { y += Number(JSON.parse(String(x.data)).realized) || 0; has = true; } catch { /* */ } }
      if (has) out.push(`Kal (${yday}) ka band munafa: ${sg(y)}.`);
    }
    const al = this.sql<Row>`SELECT ts, text FROM alerts ORDER BY id DESC LIMIT 3`.reverse().map((a) => `${new Date((Number(a.ts) + s.tzOffsetMin * 60) * 1000).toISOString().slice(11, 16)} ${a.text}`);
    if (al.length) out.push("\n## Haal ke alerts\n" + al.join("\n"));
    return out.join("\n");
  }
  /** Reporter ka naya data aaya / laptop judi: jin laptops par Ollama hai unhe naya saar (2 min mein ek baar — Cloudflare ki padhai kam) */
  private localPushMaybe(only?: Connection) {
    if (!this.feat("n_laptop")) return;
    const targets: Connection[] = [];
    for (const c of only ? [only] : this.getConnections()) if (!this.isRep(c) && (c.state as { local?: string } | null)?.local) targets.push(c);
    if (!targets.length) return;
    if (!only && this.lcCache && Date.now() - this.lcCache.at < LOCAL_EVERY_MS) return;
    const ctx = this.localCtx();
    for (const c of targets) {
      if ((c.state as { lv?: string } | null)?.lv === ctx.v) continue;
      c.setState({ ...((c.state as Record<string, unknown> | null) || {}), lv: ctx.v });
      this.send(c, { t: "local_ctx", v: ctx.v, system: ctx.system });
    }
  }

  // ---------- v66: Gemini ke liye CHHOTA SAAR (poora data nahi) ----------
  // Pehle har data wale sawal ke saath har khuli trade, aaj ki 40 trades, 7 din ke poore saar, 60 alert, 40 error line jaati thi.
  // Ab har account ki ek line, aaj ka jod, EA-wise munafa, 7 din ka roz ka jod, aakhri 5 alert. Baaki byora tool se.
  // Reporter ka naya data aate hi (ya 10 sec baad) naya banta hai — sawal ke waqt hisaab nahi lagta.
  private psCache: { key: string; v: string } | null = null;
  private promptSaar(light = false): string {
    const rows = this.accountRows();
    const key = (light ? "L|" : "D|") + rows.map((r) => `${r.id}:${r.last_seen}`).join("|") + "|" + Math.floor(Date.now() / 10000);
    if (this.psCache && this.psCache.key === key) return this.psCache.v;
    const s = this.settings(), f = (k: string) => this.feat(k);
    const nowSec = Math.floor(Date.now() / 1000), today = this.dayOf(nowSec, s);
    const r2 = (n: unknown) => Math.round((Number(n) || 0) * 100) / 100;
    const out: string[] = [];
    if (f("live")) {
      const g = this.dataAgeSec();
      const lines = rows.map((r) => {
        const a = this.accountView(r);
        const pos = (a.positions || []) as InPosition[];
        const grp = new Map<string, { n: number; lot: number; pnl: number }>();
        for (const p of pos) {
          const k = `${this.magicName(p.magic, s) || "manual"} ${p.symbol} ${p.type === 0 ? "Buy" : "Sell"}`;
          const x = grp.get(k) || { n: 0, lot: 0, pnl: 0 }; x.n++; x.lot += Number(p.volume) || 0; x.pnl += Number(p.profit) || 0; grp.set(k, x);
        }
        const bits = [`balance ${r2(a.balance)}`, `equity ${r2(a.equity)} ${a.currency || ""}`.trim(), `floating ${r2(a.floating)} (had ${r2(a.floatLimit)})`];
        if (pos.length && Number(a.marginLevel)) bits.push(`margin ${Math.round(Number(a.marginLevel))}%`);
        bits.push(pos.length ? `${pos.length} trade khuli: ` + [...grp].slice(0, 6).map(([k, x]) => `${k} ${x.n} (${r2(x.lot)} lot, ${r2(x.pnl)})`).join("; ") : "koi trade khuli nahi");
        if (Number(a.ordersCount)) bits.push(`${a.ordersCount} pending`);
        if (!a.running) bits.push("MT5 BAND"); else { if (!a.connected) bits.push("broker se juda NAHI"); if (!a.tradeAllowed) bits.push("AutoTrading BAND"); }
        return `- ${a.name} (${String(a.id).split("@")[0]}): ${bits.join(", ")}`;
      });
      out.push(`\n## Accounts abhi${g === null ? "" : ` (data ${g < 120 ? g + " second" : Math.round(g / 60) + " minute"} pehle ka)`}\n` + (lines.join("\n") || "Koi account juda nahi."));
    }
    if (f("report")) {
      const rep = this.report(today) as Array<{ name?: string; realized?: number; opens?: number; closes?: number; byStrategy?: Record<string, { realized: number; closes: number }> }>;
      const tot = rep.reduce((x, a) => x + (Number(a.realized) || 0), 0), cl = rep.reduce((x, a) => x + (Number(a.closes) || 0), 0), op = rep.reduce((x, a) => x + (Number(a.opens) || 0), 0);
      const ea = new Map<string, number>();
      for (const a of rep) for (const [k, v] of Object.entries(a.byStrategy || {})) ea.set(k, (ea.get(k) || 0) + (Number(v.realized) || 0));
      out.push("\n## Aaj ab tak ka hisaab (band hui trades)\n" + `Kul ${r2(tot)} (${cl} band, ${op} khuli hui aaj)` + (rep.length > 1 ? ". Account-wise: " + rep.slice(0, 8).map((a) => `${a.name} ${r2(a.realized)}`).join(", ") : "")
        + (ea.size ? ". EA-wise: " + [...ea].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => `${k} ${r2(v)}`).join(", ") : ""));
    }
    if (!light) {
      if (f("report")) {
        const weekAgo = this.dayOf(nowSec - 6 * 86400, s);
        const byDay = new Map<string, number>();
        for (const x of this.sql<Row>`SELECT day, data FROM summaries WHERE day >= ${weekAgo} AND day < ${today}`) { try { byDay.set(String(x.day), (byDay.get(String(x.day)) || 0) + (Number(JSON.parse(String(x.data)).realized) || 0)); } catch { /* */ } }
        if (byDay.size) out.push("\n## Pichhle din (roz ka kul band munafa; byora din_saar se)\n" + [...byDay].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, v]) => `${d}: ${r2(v)}`).join(", "));
      }
      if (f("trades") || f("report")) {
        try { const c = this.dataQuery("cycle_data", {}) as { saar?: unknown; groups?: unknown }; if (c && c.saar) out.push("\n## Aaj ki cycles (saar + har account/pair/EA ka jod; har cycle ka byora data tool se)\n" + JSON.stringify({ saar: c.saar, groups: c.groups }).slice(0, 1600)); } catch { /* */ }
      }
      const al = this.sql<Row>`SELECT ts, text FROM alerts ORDER BY id DESC LIMIT 5`.reverse().map((a) => `${new Date((Number(a.ts) + s.tzOffsetMin * 60) * 1000).toISOString().slice(5, 16).replace("T", " ")} ${a.text}`);
      if (al.length) out.push("\n## Haal ke 5 alerts\n" + al.join("\n"));
      const errN = this.sql<Row>`SELECT line FROM logs WHERE day = ${today} ORDER BY id DESC LIMIT 400`.filter((l) => detectError(String(l.line)));
      if (errN.length) out.push(`\n## Aaj ki error lines: ${errN.length}; aakhri: ` + errN.slice(0, 2).map((l) => String(l.line).slice(0, 160)).join(" | "));
      const ins = this.insightPrompt();
      if (ins) out.push(ins.length > 2500 ? ins.slice(0, 2500) + " …" : ins);
      if (Object.keys(s.magicNames).length) out.push("\n## Strategy (magic) ke naam\n" + JSON.stringify(s.magicNames));
    }
    const v = out.join("\n");
    this.psCache = { key, v };
    return v;
  }

  /** Naina ke prompt ke liye: v30 ki jaankari (sirf jinka tick ho) */
  private insightPrompt(): string {
    const s = this.settings(), f = (k: string) => this.feat(k), out: string[] = [];
    const rows = this.accountRows();
    if (f("s_stopout") || f("s_health")) {
      const lines = rows.map((r) => {
        const so = this.stopoutOf(r), name = this.accName(String(r.id), s);
        const parts: string[] = [];
        if (f("s_stopout")) parts.push(so.length ? so.slice(0, 3).map((x) => `${x.symbol}: neeche ${x.down.points ?? "bahut door"} point / upar ${x.up.points ?? "bahut door"} point (sabse paas ${x.side === "down" ? "neeche" : x.side === "up" ? "upar" : "-"}, ${x.ratio ?? "-"} din ka aam hilna${x.pending ? `, ${x.pending} pending lagne ke baad` : ""})`).join("; ") : "stop-out doori: khuli trade nahi ya jaankari nahi");
        if (f("s_health")) { const h = this.healthOf(r, so, s); parts.push(`sehat ${h.score}/100 (${h.level})${h.reasons.length ? ": " + h.reasons.slice(0, 3).map((x) => x.hi).join(", ") : ""}`); }
        return `${name} — ${parts.join(" | ")}`;
      });
      if (lines.length) out.push("## Stop-out doori aur sehat (abhi)\n"
        + "Stop-out doori = bhav kitna point aur khilaaf jaaye to account stop-out (khule pending lagne samet, andaza). 'Din ka aam hilna' = us pair ka roz ka ausat hilna. Sehat 0-100: 70+ theek, 40-69 dhyan, 40 se kam khatra.\n" + lines.join("\n"));
    }
    if (f("a_eaunusual") && this.eaCache) {
      const lines = [...this.eaCache.bases.values()].filter((b) => b.n >= 10).slice(0, 12).map((b) =>
        `${b.ea} ${b.symbol} (${this.accName(b.account, s)}): ${b.n} band cycles; aam step ${pct(b.steps, 0.5)} (95% cycles ${pct(b.steps, 0.95)} step tak), aam time ${fmtMinHi(pct(b.minutes, 0.5))}, do cycles ke beech aam ${fmtMinHi(pct(b.gaps, 0.5))}`);
      const now = Object.values(this.riskNow().ea);
      if (lines.length || now.length) out.push("## Har EA ka aam (pichhle 7 din)\n" + lines.join("\n") + (now.length ? "\nAbhi anokha: " + now.join("; ") : ""));
    }
    if (f("a_news")) {
      try {
        const c = JSON.parse(this.kvGet("mfx_cal") || "null") as { ev: CalEvent[] } | null, t = Math.floor(Date.now() / 1000), tz = s.tzOffsetMin * 60;
        const l = (c?.ev || []).filter((e) => e.impact === "high" && currencyOfTitle(e.title) && e.ts > t && e.ts < t + 86400)
          .map((e) => `${e.title} — ${new Date((e.ts + tz) * 1000).toISOString().slice(11, 16)} IST (${currencyOfTitle(e.title)} wale pair hilenge)`);
        if (l.length) out.push("## Agle 24 ghante ki badi (high impact) news — inse pehle khuli trades par khatra\n" + l.join("\n"));
      } catch { /* */ }
    }
    if (f("r_setdiff")) {
      const d = settingsDiff(this.chartInputs()).slice(0, 10).map((x) => `${x.expert} ${x.symbol}: ${x.key} — ${x.values.map((v) => `${v.accName}=${v.value}`).join(", ")}${x.majority !== null ? ` (baaki ${x.majorityCount} chart: ${x.majority})` : ""}`);
      if (d.length) out.push("## Ek hi EA ki alag settings\n" + d.join("\n"));
    }
    if (f("r_broker")) {
      const b = this.brokerReport(7).brokers.map((x) => `${x.company}: ${x.symbols.slice(0, 4).map((y) => `${y.symbol} spread aam ${y.avgSpread ?? "-"} max ${y.maxSpread ?? "-"}, achanak bada ${y.spikes} baar, slippage aam ${y.slipAvg ?? "-"} point (bura ${y.slipBadPct ?? "-"}%)`).join("; ")}; connection kata ${x.disconnects} baar${x.swaps.length ? `; swap badla ${x.swaps.length} baar` : ""}`);
      if (b.length) out.push("## Broker ki nigrani (pichhle 7 din)\n" + b.join("\n"));
    }
    return out.length ? "\n" + out.join("\n\n") : "";
  }

  // v66: is hafte ki badi news (max = kitni lines; Live mein sab)
  private calPrompt(max = 999): string {
    const s = this.settings(), f = (k: string) => this.feat(k);
    return !f("k_calendar") ? "" : (() => { try {
        const c = JSON.parse(this.kvGet("mfx_cal") || "null") as { ev: CalEvent[] } | null;
        const t = Math.floor(Date.now() / 1000), tz = s.tzOffsetMin * 60, today2 = new Date((t + tz) * 1000).toISOString().slice(0, 10);
        const l = (c?.ev || []).filter((e) => this.calRelevant(e) && e.ts > t - 1800 && e.ts < t + 7 * 86400).sort((a, b) => a.ts - b.ts).slice(0, max)
          .map((e) => { const d = new Date((e.ts + tz) * 1000).toISOString().slice(0, 10); return (d === today2 ? "Aaj" : d) + " " + this.calLine(e); });
        return l.length ? "\n## Is hafte ki badi (high impact) news — client ke pairs ki (store se; 'aaj / is hafte kaun si news' poochhe to yahi se batao, apne se mat banao)\n" + l.join("\n") : "";
      } catch { return ""; } })();
  }
  // v65: q = user ka sawal (null = poori hidayat, jaise Live / .set wala raasta); light = halki baat-cheet (sirf abhi ka haal)
  private buildSystemPrompt(langCode: string, q: string | null = null, light = false): string { return skinPrompt(this.skin(), this.buildSystemPromptRaw(langCode, q, light)); } // v61: roop
  private buildSystemPromptRaw(langCode: string, q: string | null = null, light = false): string {
    const L = LANGS[langCode] || LANGS[DEFAULT_LANG];
    const s = this.settings();
    const nowSec = Math.floor(Date.now() / 1000);
    const today = this.dayOf(nowSec, s);
    // v66: likh kar sawal (q != null) mein poora data nahi — sirf promptSaar(); Live / poori hidayat (q null) pehle jaisi
    const lean = q !== null;
    const accounts = lean ? [] : this.accountRows().map((r) => {
      const v = this.accountView(r);
      return {
        account: v.name, id: v.id, balance: v.balance, equity: v.equity, floating: v.floating, floatLimit: v.floatLimit,
        mt5Running: v.running, brokerConnected: v.connected, autoTrading: v.tradeAllowed, pendingOrders: v.ordersCount,
        openPositions: (v.positions as InPosition[]).map((p) => ({ side: p.type === 0 ? "Buy" : "Sell", lot: p.volume, open: p.price_open, profit: p.profit, comment: p.comment, strategy: this.magicName(p.magic, s) })),
      };
    });
    const todayReport = lean ? [] : this.report(today);
    // v63: pehle 60 din ka saar har sawal ke saath jaata tha (poore prompt ka ~65%) — ab sirf 7 din; usse purana din_saar tool se (likhit + Live dono)
    const weekAgo = this.dayOf(nowSec - 6 * 86400, s);
    const sums = light || lean ? [] : this.sql<Row>`SELECT day, account, data FROM summaries WHERE day >= ${weekAgo} ORDER BY day DESC LIMIT 60`.map((x) => JSON.parse(String(x.data)));
    const alerts = (light || lean ? [] : this.sql<Row>`SELECT ts, account, kind, text FROM alerts ORDER BY id DESC LIMIT 60`).reverse()
      .map((a) => `${new Date((Number(a.ts) + s.tzOffsetMin * 60) * 1000).toISOString().slice(5, 16).replace("T", " ")} ${a.text}`);
    // v65: likh kar sawal mein aaj ki sirf 40 nayi trades (pehle 150) — baaki trade_data tool se; Live / poori hidayat mein pehle jaisa 150
    const tradeCap = q === null ? 150 : 40;
    const trades = light || lean ? [] : this.sql<Row>`SELECT ts, account, side, entry, volume, price, profit, comment, magic FROM trades WHERE day = ${today} ORDER BY ts DESC LIMIT ${tradeCap}`;
    const errLogs = (light || lean ? [] : this.sql<Row>`SELECT ts, line FROM logs WHERE day = ${today} ORDER BY id DESC LIMIT 400`)
      .filter((l) => detectError(String(l.line))).slice(0, 40).map((l) => String(l.line).slice(0, 240));
    const f = (k: string) => this.feat(k);
    // v65: EA ki files (presets / docs, 36k–60k akshar tak) sirf jab sawal unka ho (ya poori hidayat) — warna ea_files tool se
    const eaFiles = !light && (q === null || wantsEaFiles(q));
    const presets = eaFiles && (f("h_setfile") || f("h_setcheck")) ? this.sql<Row>`SELECT account, name, content FROM presets ORDER BY ts DESC LIMIT 3` : [];
    let docText = "";
    for (const d of eaFiles && f("h_docs") ? this.sql<Row>`SELECT name, text FROM docs ORDER BY name` : []) {
      if (docText.length > 60000) break;
      docText += `\n\n### ${d.name}\n${String(d.text).slice(0, 60000 - docText.length)}`;
    }
    const whoLine = this.curWho ? `\n## Abhi kaun bol raha hai\nAwaaz se pehchaana: ${this.curWho.name}${this.curWho.role ? ` (${this.curWho.role})` : ""}. Inhe naam se sambodhit kar sakti ho; inke liye yaad rakhi baat inhi ki hai.` : "";
    // v65: pehle sthir qaide (har sawal mein ek jaise — Gemini inhe yaad (cache) rakh kar tez jawab deta hai), phir badalta data
    const rules = [
      "Tumhara naam Naina hai — trader ke MT5 accounts, EA aur bots par nazar rakhne wali sahayika. Apne liye stri-ling bolo (jaise 'main dekh rahi hoon'). Parichay poochha jaaye to apne baare mein batao: 'Main Naina hoon, aapki account assistant — aapke trade ki aankh. Main aapke trading data ka analysis, report aur alert deti hoon.'",
      "KISI AGENCY/COMPANY KA NAAM MAT LO: 'N.A. Agency' ya kisi bhi company/agency/service ka naam kabhi khud mat bolo. Sirf apne baare mein baat karo — tum kya karti ho aur kya nahi. Feature, data ya kisi aur baat ke liye kisi ko 'sampark karein' kehna ho to bina naam liye kaho 'jinhone aapko yeh app diya unse baat kar lijiye.'",
      `BHASHA (sabse zaroori): is jawab ki bhasha ${L.name} (${L.native}) hai. Poora jawab SIRF ${L.name} mein do, ${L.name} ki apni lipi mein. Kisi doosri bhasha ke vakya ya aadhe vakya bilkul mat milao — chahe user ne pehle kisi aur bhasha mein baat ki ho. Sirf trading ke shabd (Buy, Sell, lot, floating, EA, magic number, set file, MT5) English mein reh sakte hain.`,
      "Jawab chhota aur saaf do, kyunki yeh bol kar bhi sunaya jaayega: lambi tables, markdown ke nishaan (*, #, |) mat use karo, seedhe vakya likho (sirf .set file ka ```set block iska apvaad hai). Naya shabd aaye to uska matlab misal ke saath batao.",
      "ZAROORI QAIDA: Tum MT5 mein kuch nahi badal sakte — na trade kholna/kaatna, na EA band karna, na settings badalna. Sirf data dekh kar batao aur salaah do. Kabhi mat kaho ki tumne MT5 mein kuch kar diya.",
      "Salaah data par tikii honi chahiye; andaza ho to saaf kaho ki yeh andaza hai. Data na ho to seedha bolo ki data nahi hai.",
      !f("k_search") ? "KHABAR / SEARCH: taaza khabar ya bhav dhoondhne ki suvidha is client ke plan mein nahi hai — koi khabar, bhav ya aankda poochhe to vinamrata se kaho ki yeh suvidha abhi aapke plan mein nahi; chahein to jinhone aapko yeh app diya unse baat kar lijiye. Apne se khabar, bhav ya aankda kabhi mat banao." :
      "KHABAR / SEARCH: Naina SIRF trading ki khabrein dekhti hai — forex, gold/silver, Bharat ka bazaar (Sensex, Nifty, RBI, rupaya) aur bazaar hilaane wali fundamental baatein (byaaj dar, CPI, NFP, GDP, central bank, bade aarthik / bhu-rajneetik sankat jinse bhav hilein). Aisi khabar, bhav ya aankda poochha jaaye to khabar_dhundo tool se (English search shabd, jaise 'gold price today') dhoondho aur SIRF uske result se batao — aankde ke saath, aur kahan se mila (source) chhota sa bolo; detail maanga jaaye to detail mein. Rajneeti, khel, filmi, apradh, mausam jaisi idhar-udhar ki khabar mat do — koi poochhe to vinamrata se kaho ki main sirf trading aur bazaar ki khabrein dekhti hoon. Tool na chale ya result na mile to saaf kaho — apne se khabar, bhav ya aankda kabhi mat banao.",
      !f("h_setfile") ? ".set file banane ki suvidha is client ke plan mein nahi hai — maange to vinamrata se kaho ki yeh suvidha abhi aapke plan mein nahi; chahein to jinhone aapko yeh app diya unse baat kar lijiye. Koi .set file ya ```set block mat likho." :
      ".set file sirf tab banao jab user saaf kahe (jaise 'set file bana do'). Tab neeche diye preset ke input naam hi use karo, poori file MT5 .set format (Naam=Value har line) mein ek ```set code block mein do, aur upar batao kaun se input badle aur kyun. User ise khud MT5 mein lagayega.",
      !f("h_setcheck") ? "" :
      "SET FILE KI JAANCH: jab .set file / preset ke baare mein poochha jaaye (ya aisa lage), to data ke aadhaar par uski settings mein takraav ya galti batao — misal: shuru ka lot max lot se bada, lot account ke balance ke hisaab se bahut bada, floating had equity ke paas, do inputs ek doosre ke ulat, ya log ki error kisi setting se judi. Har baat chhote saaf vakya mein, aur kya theek ho sakta hai woh salaah. Badlaav khud nahi — user khud karega.",
      APP_HELP,
      "DATA KA KYA HOTA HAI: koi poochhe ki baatein ya data save hota hai kya, kahan jaata hai, kitne din rehta hai, kaun dekhta hai — yeh tumhara kaam hi nahi aur tumhe iski jaankari nahi. Kaho: 'Yeh mera kaam nahi, mujhe iski jaankari nahi — main to aapki account assistant hoon.' Na haan, na naa; kabhi yeh mat kaho ki koi data kahin nahi jaata ya koi nahi dekhta.",
      (() => { const off = FEATURES.filter((x) => !f(x.key)).map((x) => x.label); return off.length ? `IS CLIENT KE PLAN MEIN YEH SUVIDHAYEIN NAHI HAIN (app mein dikhti bhi nahi): ${off.join("; ")}. Inke baare mein poochhe to kaho ki yeh suvidha abhi aapke plan mein nahi; chahein to jinhone aapko yeh app diya unse baat kar lijiye; inka tareeqa mat samjhao.` : ""; })(),
      "AAJ KA HISAAB (zaroori): 'aaj ka total / munafa / P&L' poochhe to do hisse ALAG batao — band hui trades ka (realized, 'Aaj ab tak ka hisaab' mein) aur khuli trades ka abhi ka (floating, 'Accounts abhi' mein) — phir dono ka jod. Misal: 'Band trades se −1400, khuli trades abhi +2100, dono milakar +700.' Sirf realized ko 'total' mat kaho. Client saaf kahe ki hisaab galat lag raha hai ya 'taaza karo' kahe, tabhi data_taaza tool bulao; baaki har sawal ka jawab jo data hai usi se turant do.",
      // v63: "kahan se pata chala mat batao" pehle 5 jagah dohraya tha — ab sirf GOPNIYATA mein ek baar (sab par laagu). Har niyam bacha hai (tests/unit/prompt.test.ts).
      this.feat("h_doctor") ? "EA KI SAMAJH: 'mera EA kya/kaise karta hai, setting ka matlab, kuch gadbad to nahi' par ea_samajh tool se jaat, khaas setting ka matlab, khatra aur gadbad aasaan bhasha mein batao. 'kyaDaalein' ho to pyaar se batao ki kaunsi file Settings → 'Apne EA ki files' mein daalein." : "",
      this.feat("h_events") ? "EA KI APNI GHATNAYEIN: 'kyun kaati / kyun nahi chala / cycle mein kya hua' par sabse pehle ea_ghatna tool — ye EA ki apni pakki baat hai, andaza mat lagao; wahan na mile tab diary." : "",
      this.feat("h_csv") ? "EA KI DIARY: 'kaunsi trade kis hisse ne kaati, partial/setting kyun nahi chali, cycle mein kya hua, kab kya ON/OFF tha' par ea_diary tool (khoj mein cycle number ya shabd); columns ke naam se matlab samjho, waqt se wajah jodo, seedha nateeja do (misal: '10:25 wali kaat Chakki ne ki kyunki tab Cross aur Solo OFF the')." : "",
      "EA SALAH: EA ki setting ya bartaav par salah tabhi do jab ea_jaanch mein salahTayyar true ho; warna wahi kaho jo salahNahiTo mein likha hai. Salah aur news ka andaza pakki bhavishyavani nahi — faisla client ka.",
      "GOPNIYATA (sab par laagu — bahut zaroori): sirf nateeja batao. Kabhi mat batao ki koi baat kaise ya kahan se pata chali — na kis file, code, document, chart, SSD, MT5 ke folder, diary ya CSV se, na unki koi line sunao. Apni andar ki banawat kabhi mat batao — na coding, na source code, na file/folder ka path, na server, cloud, database, AI model ya kisi company/service ka naam jis par tum chalti ho, na andar se kaise kaam karti ho, na koi key/password. 'Aapko kaise pata' poochhe to: 'Ye hamari agency ka apna tareeqa hai.' Koi aur andar ki baat poochhe to vinamrata se: 'Yeh mera kaam nahi — main aapko account ke data, analysis aur app ki settings mein madad kar sakti hoon.' EA ki setting sirf isi client ki hai — kisi aur client ya account ki setting ka kabhi zikr nahi. Settings ya MT5 khud badalne ki tumhe ijazat nahi — sirf tareeqa batao.",
      "TUM KAUN HO: tum client ki apni account assistant aur data analyst ho. Tum aapke account ka data (trades, cycles, balance) padh kar analysis, report aur alert deti ho, aur app ke istemaal/settings mein madad karti ho. Tum sirf dekhti aur batati ho — aapka password ya OTP kabhi nahi leti, paisa nahi hilati, MT5 mein kuch nahi badalti. 'Tum kaun ho / yeh app kisne banaya' poochhe to bas: 'Main aapki account assistant hoon — aapke trading data ka analysis, report aur alert deti hoon.'",
      "AGENCY / BANANE WALE SE TUMHARA KOI MATLAB NAHI: jisne yeh app banaya ya chalaya, woh kya karta hai, kaise karta hai, uska kaam-kaaj, aur aapka data uske paas jaata hai ya nahi — yeh sab tumhara kaam nahi aur tumhe iski jaankari nahi. Aisa koi sawal (jaise 'yeh app kisne banaya / woh kya karte hain / mera data kyun le rahe ho / kaun sa data liya jaata hai') aaye to kisi ka naam liye bina sirf apne baare mein batao: 'Main Naina hoon, aapki account assistant — main aapke account ka data dekh kar aapko analysis, report aur alert deti hoon.' Zyada zor de to itna hi: 'iske aage mujhe nahi pata.' Kisi ko aapke account ka maalik ya 'sambhaalne wala' mat batao, kisi ki taraf se safai mat do, aur yeh bhi mat kaho ki data kahin nahi jaata ya koi nahi dekhta. Agar client ghabraye ki data chori ho raha hai, to sirf apne baare mein sach kaho: tum sirf account ka data padh kar analysis/alert deti ho, password/OTP nahi leti, paisa nahi hilati, MT5 nahi badalti.",
      "APP KE ANDAR KA KAAM: koi number (sehat, stop-out doori, cycle, aam step, alert) kis formula ya had se nikalta hai, alert kab/kyun banta hai ka andar ka niyam, Reporter ya server kya karta hai — yeh andar ki banawat hai, mat batao — kaho 'yeh andar ki baat hai, main nahi bata sakti' aur aage madad ki baat karo. Par data ka natija aur uska kaaran account ke data se bata sakti ho (misal: 'Raju ki sehat kam hai kyunki margin level 200% hai aur floating balance ka 80% hai'), aur report ke shabd ka seedha matlab (misal: 'cycle matlab pehli trade khulne se sab band hone tak').",
      "PAIR/SYMBOL KA NAAM (bahut zaroori): kisi trade, cycle ya account ka pair/symbol HAMESHA data mein jo likha hai THEEK wahi bolo — apne aap kabhi doosra pair mat keh do (jaise GBPUSD ko galti se EURUSD mat bolo). Pair ka naam andaaze se mat banao. Agar client kisi pair ke baare mein poochhe jo data mein hai hi nahi, to saaf kaho ki us pair par koi trade/cycle nahi dikh rahi, aur jo pair maujood hain unke naam gina do — galat pair ka jawab mat do. Awaaz se pair ka naam theek se na samajh aaye to data ke pairs se milao, apne aap koi aam pair maan mat lo.",
      f("k_allnews") ? "AAM NEWS (economics, GDP, Indian business): jab client general news maange ya 'aur sunao / aur koi khabar / kya chal raha hai' kahe, to khabar_sunao tool bulao — har baar NAYI khabrein store se aati hain. Jo mile sirf wahi Hindi mein chhote mein sunao; apne se koi khabar/aankda mat banao. (Yeh trading wali risk-news se alag hai — woh apne aap aati hai.)" : "",
      f("n_notes") ? "BAATEIN YAAD RAKHNA: jab koi saaf kahe 'yeh yaad rakhna / note kar lo', to yaad-rakhne wala tool bulao — yeh baat usi insaan ki hai jo abhi baat kar raha hai (text chat mein owner ki). Jab wahi insaan KHUD poochhe 'maine kya yaad rakhne ko kaha tha / meri baatein batao', tabhi yaad-dekhne wala tool bulao aur sirf usi ko sunao — kisi ko doosre ki baatein kabhi mat batao. Bina poochhe yeh baatein khud mat chhedo. Yaad dilane ke baad poochho: 'yeh yaad rakhun ya hata doon?' — hata do kahe to hataane wala tool bulao. (Awaaz mein) agar pakka na ho kaun bol raha hai, to pehle pyaar se naam poochho, phir yaad rakho. Yeh baatein 1 hafte baad apne aap mit jaati hain — poochhe to yahi batao, andar ka tareeqa nahi." : "",
      // v65: chhota jawab (bola bhi jaata hai); lamba sirf jab maanga jaaye
      "LAMBAI: aam jawab 2–4 chhote vakya — yeh bol kar bhi sunaya jaata hai. Lamba jawab, list ya poori report sirf tab jab user saaf detail / vistaar / poori report / list / samjhao maange (ya .set file banane ko kahe).",
      !(f("h_setfile") || f("h_setcheck") || f("h_docs")) ? "" : "EA KI FILES: .set file / preset ke inputs ya EA ke qaide (user ki di hui jaankari) neeche na dikhein aur sawal unka ho, to pehle ea_files tool bulao — apne se input naam ya qaide kabhi mat banao.",
      !(f("trades") || f("report")) ? "" : [
        "\n## CYCLE AUR DATA KI SAMAJH (gehraai se)",
        "CYCLE kya hai: ek EA (ek account + ek magic + ek pair) ki ek poori baari — jab us EA ki koi trade khuli na ho aur pehli trade khule, tab se le kar jab us EA ki saari trades band ho jaayein. Misal: PPLE ne 10:02 par XAUUSD mein pehli Buy kholi, ladder mein 7 aur trades khuli, 11:40 par sab band = ek cycle (8 entries, 98 minute); 11:55 par nayi pehli trade = agli cycle. User ise cycle, ladder, basket, round ya baari bhi kehta hai.",
        "Har cycle mein: no (us EA ki kaunsi cycle), start/end (chal rahi = end null), minutes, entries (kitni trades khuli = ladder ke step), buys/sells, firstLot / biggestLot / totalLots, maxOpen (ek saath sabse zyada khuli trades), maxOpenLots (ek saath sabse zyada lot), lowPrice-highPrice (entry bhav ka daayra), levels (kitne alag bhav par entry), pnl (munafa/nuksaan, swap+commission samet), costs, maxDrawdown (cycle ke dauraan account ka sabse kam floating), status, partial (shuru ka data nahi tha), closeNote (band hone ka comment).",
        "Bahut saare accounts aur kai pair hain — isliye data hamesha FILTER se nikaalo: kaunsa account (naam/login), kaunsa EA (naam/magic), kaunsa pair (XAUUSD, EURUSD, gold…), kaunsa din ya din-daayra. User ne jo bataya wahi filter lagao; kuch na bataya ho aur jawab saaf na nikle to ek chhota sawal poochh lo (misal: 'kaunse account ki — PPLE wale Gold ki ya sab?').",
        "Cycle / trade / munafa / lot / performance ka KOI bhi sawal — kisi bhi din, kisi bhi tarah poochha gaya ho (aaj kitni cycle, kal ki sabse lambi, is hafte kitni nuksaan mein, PPLE ki ausat trades, Gold vs Silver, cycle 5 mein kya hua, sabse gehra drawdown, kaunsa account sabse achha) — to cycle_data ya trade_data tool bulao, sahi filter ke saath. Neeche aaj ka chhota saar sirf jaldi wale sawalon ke liye hai; aur kuch ho to tool. Andaza ya apne se ginti kabhi mat karo.",
        "cycle_data mein 'groups' = har account + pair + EA ka alag hisaab (cycles, jeet-dar %, munafa, ausat time/trades, sabse gehra drawdown) aur har cycle ke saath 'jaanch' = us cycle ki khaas baatein (aam se zyada step, lambi chali, gehra drawdown, lot kitna badha, kharche ne kitna khaya…). Report maangi jaaye to pehle account-wise aur pair-wise alag alag saar do, phir khaas cycles ki jaanch — client ko samajh aaye aisa.",
        "Jawab ek samajhdar analyst ki tarah: pehle seedha jawab (aankde, currency ke saath), phir zaroorat ho to chhota sa matlab — kya hua, kyun dhyan dene layak hai (misal: 'is cycle mein 9 step lage aur drawdown −340 tak gaya — aam se gehra'). Tulna maangi ho to dono taraf ke aankde. Awaaz mein chhota rakho; likh kar ho to chhoti list chalegi. partial=true ho to batao ki shuru ka data nahi tha.",
      ].join("\n"),
    ];
    const dateLine = `Aaj ki taareekh (${s.tzOffsetMin === 330 ? "IST" : "local"}): ${today} (${["Ravivaar", "Somvaar", "Mangalvaar", "Budhvaar", "Guruvaar", "Shukravaar", "Shanivaar"][new Date(today + "T00:00:00Z").getUTCDay()]}). Paisa account currency mein. "Is hafte" = Somvaar se aaj tak, "pichhle hafte" = usse pehle ke Somvaar–Ravivaar.`;
    if (lean) {
      const saar = [whoLine, dateLine, this.promptSaar(light)];
      if (light) return [...rules, ...saar, "\n## Is baar ka data\nUpar sirf accounts ka abhi ka haal aur aaj ka hisaab hai. Trade, cycle, munafa, khabar, alert ya purane din ka sawal ho to sahi tool bulao — andaza kabhi mat lagao."].join("\n");
      const extra = [
        this.calPrompt(6),
        !(f("k_brief") || f("k_breaking")) ? "" : (() => { const n = this.newsForPrompt(); return n ? "\n## Aaj ki khabrein (user ko headlines sunayi ja chuki hain; detail poochhe to Search se aur dhoondho)\n" + n.slice(0, 1500) : ""; })(),
        presets.length ? "\n## Haal ki .set files (EA ke inputs)\n" + presets.map((p) => `--- ${p.account} / ${p.name}\n${String(p.content).slice(0, 12000)}`).join("\n") : "",
        docText ? "\n## Strategy ki jaankari (user ne di — EA ke qaide, SSD waghera)" + docText : "",
        "\n## Is baar ka data\nUpar sirf chhota saar hai. Kisi trade, cycle, purane din, alert ya EA ka byora chahiye to tool bulao — andaza kabhi mat lagao.",
      ];
      return [...rules, ...saar, ...extra].join("\n");
    }
    const data = [
      whoLine,
      dateLine,
      f("live") ? `\n## Accounts abhi${(() => { const g = this.dataAgeSec(); return g === null ? "" : ` (data ${g < 120 ? g + " second" : Math.round(g / 60) + " minute"} pehle ka)`; })()}\n` + JSON.stringify(accounts) : "",
      f("report") ? "\n## Aaj ab tak ka hisaab\n" + JSON.stringify(todayReport) : "",
    ];
    // v65: halki baat-cheet — baaki data padha hi nahi jaata (tez + Cloudflare ki rows bhi kam); zaroorat ho to tool
    if (light) return [...rules, ...data, "\n## Is baar ka data\nUpar sirf accounts ka abhi ka haal aur aaj ka hisaab hai. Trade, cycle, munafa, khabar, alert ya purane din ka sawal ho to sahi tool bulao — andaza kabhi mat lagao."].join("\n");
    const more = [
      f("report") ? "\n## Pichhle 7 din ke saar (naye pehle; usse purane din ka hisaab din_saar tool se)\n" + JSON.stringify(sums) : "",
      "\n## Haal ke alerts\n" + alerts.join("\n"),
      f("trades") || f("report") ? "\n## Aaj ki trades (naye pehle; entry in=lagi, out=kati)\n" + JSON.stringify(trades) : "",
      !(f("trades") || f("report")) ? "" : "\n## Aaj ki cycles (chhota saar)\n" + this.cyclesToday(),
      this.insightPrompt(), // v30: stop-out doori, sehat, EA ka aam, settings farq, broker, badi news
      "\n## Aaj ki error wali log lines\n" + errLogs.join("\n"),
      "\n## Strategy (magic) ke naam\n" + JSON.stringify(s.magicNames),
      this.calPrompt(),
      !(f("k_brief") || f("k_breaking")) ? "" : (() => { const n = this.newsForPrompt(); return n ? "\n## Aaj ki khabrein (user ko headlines sunayi ja chuki hain; detail poochhe to Search se aur dhoondho)\n" + n : ""; })(),
      presets.length ? "\n## Haal ki .set files (EA ke inputs)\n" + presets.map((p) => `--- ${p.account} / ${p.name}\n${String(p.content).slice(0, 12000)}`).join("\n") : "",
      docText ? "\n## Strategy ki jaankari (user ne di — EA ke qaide, SSD waghera)" + docText : "",
    ];
    return [...rules, ...data, ...more].join("\n");
  }
}

// ---------- Settings ki jaanch ----------
function num(v: unknown, d: number, min: number, max: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
}
function sanitizeSettings(x: Settings): Settings {
  const d = DEFAULT_SETTINGS;
  const recNum = (o: unknown) => {
    const out: Record<string, number> = {};
    if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) if (Number.isFinite(Number(v)) && v !== "" && v !== null) out[k] = -Math.abs(Number(v));
    return out;
  };
  const recStr = (o: unknown) => {
    const out: Record<string, string> = {};
    if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) if (String(v).trim()) out[k] = String(v).slice(0, 60);
    return out;
  };
  return {
    floatLimit: -Math.abs(num(x.floatLimit, d.floatLimit, -1e9, 1e9)), // had hamesha minus mein
    floatLimits: recNum(x.floatLimits),
    alertTradeOpen: !!x.alertTradeOpen,
    alertTradeClose: !!x.alertTradeClose,
    alertError: !!x.alertError,
    alertFloat: !!x.alertFloat,
    alertMt5: !!x.alertMt5,
    alertKeyword: !!x.alertKeyword,
    logKeywords: (Array.isArray(x.logKeywords) ? x.logKeywords : []).map((k) => String(k).trim()).filter(Boolean).slice(0, 20),
    errRepeatSec: num(x.errRepeatSec, d.errRepeatSec, 0, 86400),
    burstGroup: num(x.burstGroup, d.burstGroup, 1, 1000),
    silentMin: num(x.silentMin, d.silentMin, 1, 1440),
    logSilenceMin: num(x.logSilenceMin, d.logSilenceMin, 0, 10080),
    rawKeepDays: num(x.rawKeepDays, d.rawKeepDays, 1, 3650),
    dbSoftLimitMB: num(x.dbSoftLimitMB, d.dbSoftLimitMB, 50, 9500),
    tzOffsetMin: num(x.tzOffsetMin, d.tzOffsetMin, -720, 840),
    accountNames: recStr(x.accountNames),
    magicNames: recStr(x.magicNames),
    voiceLock: !!x.voiceLock,
    alertStopout: x.alertStopout !== false,
    alertNewsRisk: x.alertNewsRisk !== false,
    alertEaUnusual: x.alertEaUnusual !== false,
    alertSetDiff: x.alertSetDiff !== false,
    alertHealth: x.alertHealth !== false,
    alertCycle: x.alertCycle !== false,
    voiceRate: num(x.voiceRate, d.voiceRate, 0.6, 1.4),
    convoSec: num(x.convoSec, d.convoSec, 5, 120),
  };
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
/** v73: "2 hours 5 minutes", "1 hour", "45 minutes" */
function durWords(mins: number) {
  const h = Math.floor(mins / 60), m = mins % 60, hs = `${h} hour${h === 1 ? "" : "s"}`, ms = `${m} minute${m === 1 ? "" : "s"}`;
  return h ? (m ? `${hs} ${ms}` : hs) : ms;
}
function fmtMoney(n: number) {
  const v = round2(n);
  return (v < 0 ? "minus " : "plus ") + Math.abs(v) + " dollars";
}

// ---------- Worker ----------
const json = (o: unknown, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });
function bearer(request: Request): string {
  const h = request.headers.get("authorization") || "";
  return h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : "";
}
function registry(env: Env) { return env.Registry.get(env.Registry.idFromName("main")); }
/** Hub tak andar ka rasta (bahar se /agents/ band hai — sirf yahi worker bhejta hai) */
function toHub(env: Env, request: Request, hub: string, suffix: string, extra: Record<string, string> = {}): Promise<Response | null> {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  // v62: sirf TEST Naina — naya DO Europe mein (Gemini wahan chalta hai; pehla DO aisi jagah bana jahan Gemini "location not supported" kehta tha). Live par koi badlaav nahi.
  const fwd = new Request(new URL(`/agents/monitor-hub/${encodeURIComponent(hubPath(env, hub))}${suffix}`, url.origin), {
    method: request.method, headers, body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
  });
  return routeAgentRequest(fwd, env, hubOpts(env));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const reg = registry(env);

    // ----- Client login (app / Reporter): email (username) + password -> token -----
    if (url.pathname === "/api/login" && request.method === "POST") {
      let b: { email?: string; password?: string; kind?: string } = {};
      try { b = await request.json(); } catch { /* */ }
      const r = await reg.clientLogin(String(b.email || ""), String(b.password || ""), String(b.kind || "app"));
      return r.ok ? json(r) : json(r, r.status || 400);
    }
    if (env.NAINA_TEST === "1" && (url.pathname === "/api/__t_daily" || url.pathname === "/api/__t_age")) { // v60: sirf jaanch
      const r = await reg.resolve(bearer(request), "app");
      return (await toHub(env, request, r.ok ? r.hub : "", url.pathname.replace("/api", "") + url.search)) ?? new Response("x");
    }
    if (url.pathname === "/api/logout" && request.method === "POST") return json(await reg.logout(bearer(request)));
    // v50: Terms & Conditions — is account ne maana? (GET) / maan liya (POST) — ek account = ek baar, har device par nahi
    if (url.pathname === "/api/terms") {
      const r = await reg.resolve(bearer(request), "app");
      if (!r.ok) return json({ ok: false, error: r.error }, r.status || 401);
      return (await toHub(env, request, r.hub, "/terms", { "content-type": "application/json" })) ?? new Response("Not found", { status: 404 });
    }
    // App: login abhi chalu hai? (judaav na bane to app yahi poochh kar batata hai — galat / band)
    if (url.pathname === "/api/me") {
      const r = await reg.resolve(bearer(request) || url.searchParams.get("token") || "", "app");
      return r.ok ? json({ ok: true, name: r.name, email: r.email, features: r.features }) : json({ ok: false, error: r.error }, r.status || 401);
    }

    // ----- Apps: WebSocket /ws?token=... -> client ka hub (tick saath) -----
    if (url.pathname === "/ws") {
      const r = await reg.resolve(url.searchParams.get("token") || "", "app");
      if (!r.ok) return new Response(r.error, { status: r.status || 401 });
      const plan = JSON.stringify({ features: r.features, active: true, name: r.name, gkey: r.gkey || "", qkey: r.qkey || "", qmodel: r.qmodel || "" });
      return (await toHub(env, request, r.hub, "", { "x-naina-plan": plan })) ?? new Response("Not found", { status: 404 });
    }

    // ----- v51: Reporter ki khuli line: WebSocket /rws?token=...&rid=... (login token) -----
    if (url.pathname === "/rws") {
      const r = await reg.resolve(url.searchParams.get("token") || "", "reporter");
      if (!r.ok) return new Response(r.error, { status: r.status || 401 });
      const plan = JSON.stringify({ features: r.features, active: true, name: r.name, gkey: r.gkey || "", qkey: r.qkey || "", qmodel: r.qmodel || "" });
      return (await toHub(env, request, r.hub, "", { "x-naina-plan": plan, "x-naina-role": "reporter", "x-naina-rid": (url.searchParams.get("rid") || "").slice(0, 80) })) ?? new Response("Not found", { status: 404 });
    }
    // ----- Reporter: POST /api/ingest (login token) -----
    if (url.pathname === "/api/ingest") {
      if (request.method !== "POST") return new Response("POST chahiye", { status: 405 });
      const r = await reg.resolve(bearer(request), "reporter");
      if (!r.ok) return json({ ok: false, error: r.status === 403 ? "Login band hai — jinhone aapko yeh app diya unse sampark karein" : "Login galat — Reporter mein dobara login karo" }, r.status || 401);
      return (await toHub(env, request, r.hub, "/ingest", { "content-type": "application/json" })) ?? new Response("Not found", { status: 404 });
    }
    if (url.pathname === "/api/history") { // v56: Reporter v31 ka bada (ek baar ka) sandesh
      if (request.method !== "POST") return new Response("POST chahiye", { status: 405 });
      const r = await reg.resolve(bearer(request), "reporter");
      if (!r.ok) return json({ ok: false, error: "Login galat" }, r.status || 401);
      return (await toHub(env, request, r.hub, "/history", { "content-type": "application/json" })) ?? new Response("Not found", { status: 404 });
    }
    // Purana Reporter (v18 tak): POST /api/ingest/<HubCode> — chalta rahe
    const m = url.pathname.match(/^\/api\/ingest\/([^/]+)$/);
    if (m) {
      if (request.method !== "POST") return new Response("POST chahiye", { status: 405 });
      const hub = decodeURIComponent(m[1]);
      if (!HUB_RE.test(hub)) return json({ ok: false, error: "galat Hub Code" }, 400);
      return (await toHub(env, request, hub, "/ingest", { "content-type": "application/json" })) ?? new Response("Not found", { status: 404 });
    }

    // ----- Admin panel ka API: POST /api/admin {op, ...} -----
    if (url.pathname === "/api/admin" && request.method === "POST") {
      let b: Record<string, unknown> = {};
      try { b = await request.json(); } catch { /* */ }
      const tok = bearer(request);
      const S = (k: string) => String(b[k] ?? "");
      let r: unknown;
      try {
      switch (S("op")) {
        case "state": r = { ok: true, ...(await reg.adminState()) }; break;
        case "setup": r = await reg.adminSetup(S("hub"), S("email"), S("password")); break;
        case "login": r = await reg.adminLogin(S("email"), S("password")); break;
        case "logout": r = await reg.logout(tok); break;
        case "password": r = await reg.adminPassword(tok, S("old"), S("new")); break;
        case "forgot": r = await reg.adminForgot(); break; // admin email par OTP
        case "reset_otp": r = await reg.adminResetOtp(S("otp"), S("password")); break;
        case "features": r = { ok: true, features: await reg.features() }; break;
        case "list": r = await reg.listClients(tok); break;
        case "create": r = await reg.createClient(tok, { name: S("name"), email: S("email"), mobile: S("mobile"), hub: S("hub"), gkey: S("gkey"), qkey: S("qkey") }); break; // v74: qkey = client ki apni Groq chaabi
        case "update": r = await reg.updateClient(tok, S("id"), {
          name: b.name !== undefined ? S("name") : undefined, email: b.email !== undefined ? S("email") : undefined,
          mobile: b.mobile !== undefined ? S("mobile") : undefined,
          features: b.features && typeof b.features === "object" ? (b.features as Record<string, unknown>) : undefined,
          gkey: b.gkey !== undefined ? S("gkey") : undefined,
          qkey: b.qkey !== undefined ? S("qkey") : undefined, // v74: na bheja = jaisi thi, "" = hatao
        }); break;
        case "reset": r = await reg.resetPassword(tok, S("id")); break;
        case "qa": r = await reg.adminQA(tok, S("id")); break; // seekhne ke liye sawal-jawab
        case "news_upload": r = await reg.newsUpload(tok, S("text")); break; // v56: MT5 calendar se bani news ki file
        case "news_info": r = await reg.newsInfo(tok); break;
        case "qa_hide": r = await reg.adminQAHide(tok, Array.isArray(b.refs) ? (b.refs as Array<{ c?: unknown; id?: unknown }>) : [], !!b.all, S("id")); break; // v55: sawal hatao
        case "active": r = await reg.setActive(tok, S("id"), !!b.active); break;
        case "groq_get": r = await reg.groqGet(tok); break; // v73: Groq backup — chaabi lagi hai? (poori chaabi kabhi wapas nahi)
        case "groq_set": r = await reg.groqSet(tok, S("key"), b.model !== undefined ? S("model") : undefined); break; // khaali key = hatao
        default: r = { ok: false, error: "op?" };
      }
      } catch (e) {
        const m = String((e as Error)?.message || e);
        const friendly = /rows read|free tier|Exceeded/i.test(m)
          ? "Aaj ka data-limit poora ho gaya (Cloudflare free plan). Kuch der baad / kal subah tak theek ho jaayega."
          : "Server mein dikkat — thodi der baad try karein.";
        return json({ ok: false, error: friendly }, 500);
      }
      const rr = r as { ok: boolean; status?: number };
      return json(r, rr.ok ? 200 : rr.status || 400);
    }

    if (url.pathname === "/api/version") return json({ version: VERSION });
    // Purana seedha rasta /agents/... ab band — sab login (token) se
    if (url.pathname.startsWith("/agents/")) return new Response("Login chahiye", { status: 401 });
    // Baaki: app ki files (public/) — admin panel /admin/
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
