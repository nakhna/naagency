// Naina Agent — Cloudflare Agents SDK
// Version 39
//
// Ek "Hub" = ek client ka poora system (us ke saare VPS, accounts, apps). Har hub ka apna alag database hota hai.
// v19: client email + password se login karta hai (admin panel se bana). Hub ka naam andar hi rehta hai —
// apps/Reporter token se aate hain, worker token dekh kar sahi hub tak bhejta hai. Admin ke tick (features) har hub ko milte hain.
//
// Yeh agent SIRF dekhta aur batata hai. MT5 mein kuch nahi badalta.

import { Agent, routeAgentRequest, type Connection, type ConnectionContext, type WSMessage } from "agents";
import { askAi, type ToolSpec, type ChatTurn } from "./ai";
import { detectError } from "./errors";
import { DEFAULT_LANG, LANGS, decide, detectTextLang, isJunkTranscript, normalizeSpeechLang, stripWake, type LangState } from "./lang";
import { Registry, FEATURES, fullFeatures } from "./registry";
import { classifyChat, countSecret, type ChatRow } from "./qa";
import { snapText, symBase, whisperHint } from "./vocab";
import { parseRange } from "./dates";
import { computeCycles, cycleStats, cycleGroups, examineCycles, tradeStats, type Cycle, type DealRow } from "./analysis";
import {
  stopoutDistances, soNextStage, healthScore, eaBaselines, eaCheck, settingsDiff, currencyOfTitle, symbolCurrencies, slipPoints,
  normSym, isCrypto, activeMinutes, normTitle, pct, fmtMinHi, type SymInfo, type SoSym, type EaBase, type ChartIn, type HealthOut,
} from "./insights";
export { Registry };

const VERSION = 50;

// ---------- Naina ke tools (chat aur awaaz dono mein ek jaise) ----------
const DATA_FILTERS = {
  account: { type: "STRING", description: "Account ka naam ya login number (ya uska hissa). Khaali = saare accounts" },
  ea: { type: "STRING", description: "EA ka naam (jaise 'PPLE') ya magic number. Khaali = saare EA" },
  pair: { type: "STRING", description: "Pair / symbol, jaise 'XAUUSD', 'EURUSD', 'gold', 'silver'. Khaali = saare pair" },
  from: { type: "STRING", description: "Shuru ka din: YYYY-MM-DD, ya 'aaj' / 'kal' / 'parson'. Khaali = aaj" },
  to: { type: "STRING", description: "Aakhri din: YYYY-MM-DD ya 'aaj' / 'kal'. Khaali = from wala din" },
};
const NEWS_TOOL = {
  name: "khabar_dhundo",
  description: "Trading ki taaza khabar dhoondho: forex (dollar, pound, euro…), gold/silver, Bharat ka bazaar (Sensex, Nifty, RBI, rupaya), aarthik aankde (CPI, NFP, GDP, byaaj dar) aur bazaar hilaane wali fundamental khabrein. Jab user aisi khabar ya bhav poochhe.",
  parameters: { type: "OBJECT", properties: { query: { type: "STRING", description: "English search shabd, jaise 'gold price today' ya 'US CPI December'" } }, required: ["query"] },
};
const CYCLE_TOOL = {
  name: "cycle_data",
  description: "EA ki cycles ka poora data: har cycle kab shuru/khatam, kitni der, kitni trades (ladder ke step), buy/sell, pehla/sabse bada lot, ek saath khule lot, bhav ka daayra, munafa/nuksaan, drawdown — aur saar (ginti, ausat, sabse badi/lambi/gehri, EA-wise). Cycle, ladder, basket, baari, round ya kisi din/EA/pair/account ke performance ka koi bhi sawal ho to bulao. Bahut accounts/pair hon to filter (account, ea, pair, din) zaroor lagao.",
  parameters: { type: "OBJECT", properties: { ...DATA_FILTERS, sirf: { type: "STRING", description: "Sirf 'munafa' / 'nuksaan' / 'chal rahi' wali cycles (khaali = sab)" } } },
};
const TRADE_TOOL = {
  name: "trade_data",
  description: "Kisi bhi din ya din-daayre ki trades ka hisaab: kitni khuli/band, lot, munafa — din-wise, EA-wise, pair-wise; sabse badi jeet/haar; aakhri trades ki list. Trades, lot, munafa/nuksaan, pair ya account ke hisaab ka koi bhi sawal ho to bulao; filter (account, ea, pair, din) lagao.",
  parameters: { type: "OBJECT", properties: DATA_FILTERS },
};
// Baatein yaad rakhna (text chat = owner ki). Voice mein alag tool (app.js) jo bolne wale ki pehchaan se jude.
const YAAD_RAKHO = {
  name: "yaad_rakho",
  description: "Owner ki ek baat yaad rakho — jab owner saaf kahe 'yeh yaad rakhna' / 'note kar lo' / 'yaad rakhlo'. Yeh baatein 1 hafte baad apne aap mit jaati hain.",
  parameters: { type: "OBJECT", properties: { baat: { type: "STRING", description: "Jo yaad rakhni hai, chhote shabdon mein" } }, required: ["baat"] },
};
const YAAD_DEKHO = {
  name: "yaad_dekho",
  description: "Owner ki yaad rakhi hui baatein wapas lao — jab owner khud poochhe 'maine kya yaad rakhne ko kaha tha' / 'meri baatein / notes batao'. Bina poochhe mat bulao.",
  parameters: { type: "OBJECT", properties: {} },
};
const YAAD_HATAO = {
  name: "yaad_hatao",
  description: "Owner ki yaad rakhi baatein hata do — jab owner kahe bhool jao / delete kar do / hata do.",
  parameters: { type: "OBJECT", properties: {} },
};
// Saari news (economics, GDP, Indian business) — store se, har baar nayi
const KHABAR_SUNAO = {
  name: "khabar_sunao",
  description: "Aam news sunao — economics, GDP, Indian business. Jab client general news maange ya 'aur sunao / aur koi khabar / kya chal raha hai' kahe. Har baar NAYI khabrein aati hain. Jo mile sirf wahi Hindi mein chhote mein sunao — apne se khabar mat banao.",
  parameters: { type: "OBJECT", properties: {} },
};

interface Env {
  MonitorHub: DurableObjectNamespace<MonitorHub>;
  Registry: DurableObjectNamespace<Registry>;
  AI?: { run(model: string, input: unknown): Promise<unknown> };
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  WORKERS_AI_MODEL?: string;
  GEMINI_LIVE_MODEL?: string; // saaf awaaz ke liye (Jarvis jaisa), jaise "gemini-3.8-live"
  GEMINI_VOICE?: string; // Gemini ki ladki ki awaaz, jaise "Kore"
  ASSETS?: Fetcher;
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
  rawKeepDays: 30,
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
interface EaWatch { start: number | null; active: number; idle: number; flags: string[] }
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
  deals?: InDeal[];
  logs?: Array<{ src: "experts" | "journal"; ts: number; line: string }>;
  presets?: Array<{ name: string; content: string }>;
}
interface IngestBody {
  v: number;
  batch?: string; // har bheje gaye batch ki pehchaan — retry mein dobara aaye to dobara na gina jaaye
  reporter: { id: string; host: string; version: number };
  terminals: InTerminal[];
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
const TEXT_LADDER = ["gemini-3.6-flash-lite", "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-3.5-flash", "gemini-3.5-flash-lite"];
const LIVE_MODELS = ["gemini-3.8-live", "gemini-3.1-flash-live-preview", "gemini-2.5-flash-native-audio-preview-12-2025"];

// Naina ka apna "istemaal guide" — sirf client ke kaam ki baatein (andar ki banawat bilkul nahi)
const APP_HELP = [
  "## APNE APP KI JAANKARI (client ko istemaal aur settings samjhane ke liye — sirf yahi batao)",
  "Tabs: Live (har account ki floating, equity, balance, khuli trades, MT5/Broker/AutoTrading ka haal), Alerts (saare alert aur khabrein; upar filter), Report (din chun kar saar; 'Trades ki list'), Baat-cheet (likh kar ya 🎤 se baat), Settings, Jodna (naya VPS/account jodna). Windows par baayein Naina ka gola, daayein upar baat-cheet aur neeche report (Live accounts, Aaj ka saar, Alerts) — baaki tabs neeche ki patti se, '✕ Wapas' se band.",
  "Baat karna: 'Naina' bol kar sawal poochho; baat chalti rahe to naam ki zaroorat nahi; Naina ke jawab ke baad 10 second chup = phir 'Naina' bolna hoga. 🎤 dabakar bhi seedhi baat. Naina bol rahi ho aur aap bol do to woh chup hokar sunti hai. '✋ Chup karo' (Esc) se rok sakte ho. Browser mein pehli baar page par ek click se awaaz chalu hoti hai.",
  "Upar ke button: 👂 = 'Naina' naam se sunna chalu / 🔇 Mute = mic band, sirf alert (F4 bhi). 🔊 Awaaz / 🔕 Meeting = alert bol kar ya sirf notification.",
  "Settings → 'Is device par alert': Awaaz + notification ya Sirf notification (meeting); alert ki awaaz chunna, raftaar, '▶ Awaaz suno'. 'Floating ki had': sab accounts ki had (minus mein, jaise -200) aur har account ka naam aur alag had. 'Kis par alert aaye': trade lagi, trade kati, error, floating had paar, MT5 band/data ruka/connection/AutoTrading, log mein khaas shabd (jaise NEW CYCLE); ek hi error kitne second mein ek baar, ek saath kitni trades = ek alert, kitne minute data na aaye to alert, log khamosh. 'Strategy ke naam': magic=naam (jaise 778101=PPLE). 'Data': kachcha data kitne din rakhna (saar aur trades hamesha rehte hain). Badalne ke baad 'Settings save karo'. 'Strategy ki jaankari': EA ki SSD/guide/.set file daalo — Naina padh kar jawab deti hai.",
  "Jodna: VPS par MT5 chalu rakho, Naina Reporter app chalao, usme apna wahi username (email) aur password daal kar Login — ghadi ke paas hara icon, kuch second mein account Live mein. Doosre phone/computer par bhi yahi username-password. Username-password jinhone aapko yeh app diya unse milta hai; password bhool jaayein to wahi naya denge.",
  "Settings → 'Awaaz pehchaan': Naina baat-cheet se khud awaaz pehchaanti hai — sabse pehli awaaz malik (kul 3 malik tak), malik jinse baat karne kahe woh mehmaan; kisi ko naam se bulati hai. '🔒 Awaaz-lock' chalu = Naina sirf malik se aur jinse malik ne 'inse baat karo' kaha unse baat karti hai (mehmaan ki ijazat 30 minute tak), baaki awaaz par chup; band = sabse baat. Galat pehchaan ho to list mein 'Hatao' dabao, Naina phir se seekh legi. Alerts har haal mein bole jaate hain.",
  "Khabrein: din mein pehli baar app khulne par aaj ki trading wali headlines (Bharat ka bazaar, sona, dollar, pound, euro, aaj ke aankde samay ke saath — idhar-udhar ki khabar nahi); din bhar nayi badi khabar ya aankda aaye to Naina batati hai; kisi khabar ka detail ya koi bhi taaza baat poochh sakte ho.",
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
    this.sql`CREATE TABLE IF NOT EXISTS floats (account TEXT, ts INTEGER, day TEXT, floating REAL, equity REAL, balance REAL)`;
    this.sql`CREATE INDEX IF NOT EXISTS floats_day ON floats(day)`;
    this.sql`CREATE INDEX IF NOT EXISTS floats_acc_ts ON floats(account, ts)`; // cycle ka drawdown jaldi nikalne ke liye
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
    ]) { try { this.ctx.storage.sql.exec(q); } catch { /* column pehle se hai */ } }
    this.sql`CREATE TABLE IF NOT EXISTS charts (account TEXT, file TEXT, symbol TEXT, expert TEXT, period TEXT, inputs TEXT, mtime INTEGER, ts INTEGER, PRIMARY KEY (account, file))`;
    this.sql`CREATE TABLE IF NOT EXISTS spread_hour (account TEXT, symbol TEXT, hour INTEGER, n INTEGER, sum REAL, max INTEGER, PRIMARY KEY (account, symbol, hour))`;
    this.sql`CREATE TABLE IF NOT EXISTS broker_events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, account TEXT, symbol TEXT, kind TEXT, value REAL, detail TEXT)`;
    this.sql`CREATE INDEX IF NOT EXISTS broker_events_ts ON broker_events(ts)`;
    this.sql`CREATE TABLE IF NOT EXISTS prices (sym TEXT, minute INTEGER, bid REAL, PRIMARY KEY (sym, minute))`;
    this.sql`CREATE TABLE IF NOT EXISTS econ_moves (title TEXT, ts INTEGER, sym TEXT, points REAL, PRIMARY KEY (title, ts, sym))`;

    // Har minute: data ruka / MT5 band check. Roz raat: saar + safai.
    await this.scheduleEvery(60, "minuteCheck");
    await this.scheduleEvery(15 * 60, "dailyCheck");
    // Har 10 min: nayi badi khabar / aankda (sirf jab koi app khuli ho)
    await this.scheduleEvery(10 * 60, "newsCheck");
    // Har 2 min: aankde (CPI, NFP…) ka asli number aaya to turant
    await this.scheduleEvery(120, "calCheck");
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
  private planCache: { features: Record<string, boolean>; active: boolean; name: string; gkey: string } | null = null;
  private plan() {
    if (!this.planCache) {
      let p: { features?: Record<string, unknown>; active?: boolean; name?: string; gkey?: string } | null = null;
      try { p = JSON.parse(this.kvGet("plan") || "null"); } catch { /* */ }
      this.planCache = { features: fullFeatures(p?.features), active: p?.active !== false, name: String(p?.name || ""), gkey: String(p?.gkey || "") };
    }
    return this.planCache;
  }
  private setPlan(p: { features?: Record<string, unknown>; active?: boolean; name?: string; gkey?: string }) {
    const next = { features: fullFeatures(p.features), active: p.active !== false, name: String(p.name || ""), gkey: String(p.gkey || "") };
    this.kvSet("plan", JSON.stringify(next));
    this.planCache = next;
    return next;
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
  private aiEnv(): Env { return { ...this.env, GEMINI_API_KEY: this.gkey() } as Env; }

  private send(c: Connection, msg: unknown) {
    try {
      c.send(JSON.stringify(msg));
    } catch {
      /* connection band ho gaya */
    }
  }
  private all(msg: unknown) {
    this.broadcast(JSON.stringify(msg));
  }

  private addAlert(account: string, kind: string, akey: string, text: string, detail = ""): Alert {
    const ts = Math.floor(Date.now() / 1000);
    // Admin ne is tarah ke alert ka tick hataya ho to alert banta hi nahi
    const fk = ({ open: "a_open", close: "a_close", error: "a_error", float: "a_float", mt5: "a_mt5", keyword: "a_keyword",
      stopout: "a_stopout", news_risk: "a_news", ea: "a_eaunusual", setdiff: "a_setdiff", health: "a_health" } as Record<string, string>)[kind];
    if (fk && !this.feat(fk)) return { id: 0, ts, account, kind, text, detail };
    const day = this.dayOf(ts);
    this.sql`INSERT INTO alerts (ts, day, account, kind, akey, text, detail) VALUES (${ts}, ${day}, ${account}, ${kind}, ${akey}, ${text}, ${detail})`;
    const id = this.sql<{ id: number }>`SELECT last_insert_rowid() AS id`[0].id;
    const a: Alert = { id, ts, account, kind, text, detail };
    this.all({ t: "alert", alert: a, quiet: !this.feat("a_voice") }); // quiet = sirf notification, bolna nahi
    return a;
  }

  private accountRows(): Row[] {
    return this.sql<Row>`SELECT * FROM accounts ORDER BY id`;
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
    if (request.method === "POST" && url.pathname.endsWith("/qa")) {
      const since = Date.now() - 30 * 86400 * 1000; // chat.ts milli-second mein
      const rows = this.sql<Row>`SELECT id, ts, role, text, model FROM chat WHERE ts >= ${since} ORDER BY id`.map((r) => ({
        id: Number(r.id), ts: Math.floor(Number(r.ts) / 1000), role: String(r.role), text: String(r.text || ""), model: r.model === null ? null : String(r.model),
      })) as ChatRow[];
      const items = classifyChat(rows);
      return Response.json({ items, total: rows.filter((r) => r.role === "user").length, secret: countSecret(rows) });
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
      if (body.batch) {
        const key = `batches:${body.reporter?.id || ""}`;
        const seen = JSON.parse(this.kvGet(key) || "[]") as string[];
        if (seen.includes(body.batch)) return Response.json({ ok: true, version: VERSION, duplicate: true, accepted: 0 });
        seen.push(body.batch);
        this.kvSet(key, JSON.stringify(seen.slice(-50)));
      }
      const res = this.ingest(body);
      return Response.json({ ok: true, version: VERSION, ...res });
    }
    return new Response("Not found", { status: 404 });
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
      const prev = this.sql<Row>`SELECT * FROM accounts WHERE id = ${id}`[0];
      const live = t.live;
      const positions = live ? JSON.stringify(live.positions || []) : prev?.positions ?? "[]";
      this.sql`INSERT INTO accounts (id, login, server, name, currency, company, terminal_id, reporter, host, last_seen, last_log,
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
        this.sql`UPDATE accounts SET ext = ${JSON.stringify(ext)} WHERE id = ${id}`;
        if (Array.isArray(live.symbols) && live.symbols.length) this.symbolTrack(id, live.symbols, prevExt, now);
      }
      if (prev && Number(prev.connected) === 1 && !t.terminal.connected) this.brokerEvent(id, "", "disconnect", 0, "");
      if (t.charts && Array.isArray(t.charts.list)) this.chartsSave(id, t.charts.list, now);

      // Data wapas aaya to "data ruka" waala nishaan hatao
      if (prev && Number(prev.down_alerted)) {
        this.sql`UPDATE accounts SET down_alerted = 0 WHERE id = ${id}`;
        if (s.alertMt5) this.addAlert(id, "mt5", "back", `${this.accName(id, s)}: data is coming in again`);
      }
      this.connectionChecks(id, t, prev, s);

      if (live) {
        this.sql`INSERT INTO floats (account, ts, day, floating, equity, balance) VALUES (${id}, ${now}, ${this.dayOf(now, s)}, ${live.profit}, ${live.equity}, ${live.balance})`;
        this.floatCheck(id, live.profit, s);
      }
      if (t.deals?.length) this.handleDeals(id, t.deals, s);
      if (t.logs?.length) this.handleLogs(id, t.logs, s);
      try { this.riskCheck(id, s); } catch (e) { console.log("riskCheck", String(e)); }
      if (t.presets?.length) {
        for (const p of t.presets) {
          this.sql`INSERT INTO presets (account, name, content, ts) VALUES (${id}, ${p.name}, ${p.content}, ${now})
            ON CONFLICT(account, name) DO UPDATE SET content = excluded.content, ts = excluded.ts`;
        }
      }
      accepted++;
      const row = this.sql<Row>`SELECT * FROM accounts WHERE id = ${id}`[0];
      if (this.feat("live")) this.all({ t: "account", account: this.accountView(row) });
    }
    return { accepted };
  }

  /** MT5 band ho to: jis account ka yeh terminal tha, us par alert */
  private terminalDown(t: InTerminal, body: IngestBody, now: number, s: Settings) {
    const r = this.sql<Row>`SELECT * FROM accounts WHERE terminal_id = ${t.terminal.id} AND reporter = ${body.reporter.id}`[0];
    if (!r) return;
    const id = String(r.id);
    this.sql`UPDATE accounts SET running = ${t.terminal.running ? 1 : 0}, connected = 0, last_seen = ${now} WHERE id = ${id}`;
    if (!t.terminal.running && !Number(r.down_alerted)) {
      this.sql`UPDATE accounts SET down_alerted = 1 WHERE id = ${id}`;
      if (s.alertMt5) this.addAlert(id, "mt5", "down", `Warning! ${this.accName(id, s)}: MT5 has stopped`, t.terminal.path);
    }
    const row = this.sql<Row>`SELECT * FROM accounts WHERE id = ${id}`[0];
    if (this.feat("live")) this.all({ t: "account", account: this.accountView(row) });
  }

  /** Broker connection aur AutoTrading ki haalat badle to alert (har badlav par ek baar) */
  private connectionChecks(id: string, t: InTerminal, prev: Row | undefined, s: Settings) {
    if (!s.alertMt5) return;
    const name = this.accName(id, s);
    const connAlerted = Number(prev?.conn_alerted || 0);
    if (!t.terminal.connected && !connAlerted) {
      this.sql`UPDATE accounts SET conn_alerted = 1 WHERE id = ${id}`;
      this.addAlert(id, "mt5", "conn", `Warning! ${name}: connection to broker lost`);
    } else if (t.terminal.connected && connAlerted) {
      this.sql`UPDATE accounts SET conn_alerted = 0 WHERE id = ${id}`;
      this.addAlert(id, "mt5", "conn_back", `${name}: broker connection restored`);
    }
    const algoAlerted = Number(prev?.algo_alerted || 0);
    if (!t.terminal.trade_allowed && !algoAlerted) {
      this.sql`UPDATE accounts SET algo_alerted = 1 WHERE id = ${id}`;
      this.addAlert(id, "mt5", "algo_off", `Warning! ${name}: AutoTrading is off in MT5`);
    } else if (t.terminal.trade_allowed && algoAlerted) {
      this.sql`UPDATE accounts SET algo_alerted = 0 WHERE id = ${id}`;
      this.addAlert(id, "mt5", "algo_on", `${name}: AutoTrading is on again`);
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
      this.addAlert(id, "float", "limit", `Warning! ${this.accName(id, s)}: floating ${fmtMoney(floating)}, crossed the limit of ${fmtMoney(limit)}`);
    } else if (floating > limit && alerted) {
      this.sql`UPDATE accounts SET float_alerted = 0 WHERE id = ${id}`;
    }
  }

  private magicName(magic: number, s: Settings): string {
    return s.magicNames[String(magic)] || (magic ? `magic ${magic}` : "haath se");
  }

  private handleDeals(id: string, deals: InDeal[], s: Settings) {
    const name = this.accName(id, s);
    const opens: InDeal[] = [];
    const closes: InDeal[] = [];
    for (const d of deals) {
      if (d.type !== 0 && d.type !== 1) continue; // balance/credit waghera chhodo
      const exists = this.sql`SELECT 1 FROM trades WHERE account = ${id} AND ticket = ${d.ticket}`;
      if (exists.length) continue; // dobara aaya hua deal
      const side = d.type === 0 ? "Buy" : "Sell";
      const entry = d.entry === 0 ? "in" : d.entry === 1 ? "out" : d.entry === 2 ? "inout" : "out_by";
      this.sql`INSERT INTO trades (account, ticket, ts, day, symbol, side, entry, volume, price, profit, swap, commission, magic, comment, position_id, req_price, order_type)
        VALUES (${id}, ${d.ticket}, ${d.time}, ${this.dayOf(d.time, s)}, ${d.symbol}, ${side}, ${entry}, ${d.volume}, ${d.price},
          ${d.profit}, ${d.swap}, ${d.commission}, ${d.magic}, ${d.comment || ""}, ${d.position_id}, ${Number(d.req_price) || 0}, ${d.order_type ?? -1})`;
      this.dealsDirty = true;
      if (entry === "in") opens.push(d);
      else closes.push(d);
    }
    // Lagi hui trades
    if (s.alertTradeOpen && opens.length) {
      if (opens.length > s.burstGroup) {
        const lots = opens.reduce((a, d) => a + d.volume, 0);
        this.addAlert(id, "open", "burst", `${name}: ${opens.length} trades opened, total lot ${round2(lots)}`);
      } else {
        for (const d of opens) {
          // Deal mein side us order ki hai jisse trade khuli (Buy deal = Buy trade)
          const side = d.type === 0 ? "Buy" : "Sell";
          const tag = d.comment ? ` (${d.comment})` : "";
          this.addAlert(id, "open", "open", `${name}: ${side}${tag} opened, lot ${d.volume}, ${d.symbol} at ${d.price}`, this.magicName(d.magic, s));
        }
      }
    }
    // Kati hui trades
    if (s.alertTradeClose && closes.length) {
      const pl = (d: InDeal) => d.profit + d.swap + d.commission;
      if (closes.length > s.burstGroup) {
        const total = closes.reduce((a, d) => a + pl(d), 0);
        this.addAlert(id, "close", "burst", `${name}: ${closes.length} trades closed, total ${fmtMoney(total)}`);
      } else {
        for (const d of closes) {
          // Band karne wala deal ulta hota hai: Sell deal = Buy trade band hui
          const side = d.type === 1 ? "Buy" : "Sell";
          const tag = d.comment ? ` (${d.comment})` : "";
          this.addAlert(id, "close", "close", `${name}: ${side}${tag} closed, lot ${d.volume}, ${fmtMoney(pl(d))}`, this.magicName(d.magic, s));
        }
      }
    }
  }

  private handleLogs(id: string, logs: NonNullable<InTerminal["logs"]>, s: Settings) {
    const name = this.accName(id, s);
    let last = 0;
    const now = Math.floor(Date.now() / 1000);
    for (const l of logs) {
      const ts = l.ts || now;
      last = Math.max(last, ts);
      this.sql`INSERT INTO logs (account, ts, day, src, line) VALUES (${id}, ${ts}, ${this.dayOf(ts, s)}, ${l.src}, ${l.line})`;
      const err = detectError(l.line);
      if (err) this.errorAlert(id, name, err.key, err.meaning, l.line, s);
      if (s.alertKeyword && s.logKeywords.length) {
        const kw = s.logKeywords.find((k) => k && l.line.toUpperCase().includes(k.toUpperCase()));
        if (kw) this.addAlert(id, "keyword", kw, `${name}: log shows "${kw}"`, l.line.slice(0, 300));
      }
    }
    if (last) this.sql`UPDATE accounts SET last_log = ${last}, silence_alerted = 0 WHERE id = ${id}`;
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
      if (!Number(r.down_alerted) && now - Number(r.last_seen || 0) > s.silentMin * 60) {
        this.sql`UPDATE accounts SET down_alerted = 1 WHERE id = ${id}`;
        this.addAlert(id, "mt5", "silent", `Warning! ${name}: no data for ${s.silentMin} minutes. Check the VPS or the reporter app`);
      }
      // Log khamoshi: sirf hafte ke kaam ke dino mein (Shanivaar/Itvaar market band)
      const wd = new Date((now + s.tzOffsetMin * 60) * 1000).getUTCDay();
      const weekday = wd >= 1 && wd <= 5;
      if (s.logSilenceMin > 0 && weekday && Number(r.running) && !Number(r.silence_alerted)
          && now - Number(r.last_log || now) > s.logSilenceMin * 60) {
        this.sql`UPDATE accounts SET silence_alerted = 1 WHERE id = ${id}`;
        this.addAlert(id, "mt5", "log_silence", `${name}: no new log line for ${s.logSilenceMin} minutes`);
      }
    }
    // v30: EA ka aam, badi news se pehle khatra, sehat (data ruka ho tab bhi)
    try { await this.insightMinute(s, now); } catch (e) { console.log("insightMinute", String(e)); }
  }

  // ---------- Roz ka saar + safai ----------
  async dailyCheck() {
    const s = this.settings();
    const now = Math.floor(Date.now() / 1000);
    const today = this.dayOf(now, s);
    // Jin dino ka saar nahi bana (aaj ko chhod kar), unka banao
    const days = this.sql<{ day: string }>`
      SELECT DISTINCT day FROM (SELECT day FROM floats UNION SELECT day FROM trades UNION SELECT day FROM logs UNION SELECT day FROM alerts)
      WHERE day < ${today} ORDER BY day`;
    for (const { day } of days) {
      for (const r of this.accountRows()) {
        const id = String(r.id);
        const have = this.sql`SELECT 1 FROM summaries WHERE day = ${day} AND account = ${id}`;
        if (have.length) continue;
        const data = this.buildSummary(id, day);
        if (!data.hasData) continue;
        this.sql`INSERT INTO summaries (day, account, data) VALUES (${day}, ${id}, ${JSON.stringify(data)})`;
        if (this.feat("report")) this.all({ t: "summary", day, account: id, data });
      }
    }
    this.cleanup(today, s);
  }

  /** Kachcha data hatao: sirf un dino ka jinka saar ban chuka. Trades kabhi nahi hatti. */
  private cleanup(today: string, s: Settings) {
    const cutoff = new Date(Date.parse(today + "T00:00:00Z") - s.rawKeepDays * 86400000).toISOString().slice(0, 10);
    this.sql`DELETE FROM floats WHERE day < ${cutoff} AND day IN (SELECT day FROM summaries)`;
    this.sql`DELETE FROM logs WHERE day < ${cutoff} AND day IN (SELECT day FROM summaries)`;
    // Database bharne lage to purane (saar bane hue) dino ka kachcha data pehle hatao
    const sizeMB = () => this.ctx.storage.sql.databaseSize / 1e6;
    let guard = 0;
    while (sizeMB() > s.dbSoftLimitMB && guard++ < 30) {
      const oldest = this.sql<{ day: string }>`
        SELECT day FROM (SELECT day FROM logs UNION SELECT day FROM floats) WHERE day IN (SELECT day FROM summaries) ORDER BY day LIMIT 1`;
      if (!oldest.length) break;
      this.sql`DELETE FROM logs WHERE day = ${oldest[0].day}`;
      this.sql`DELETE FROM floats WHERE day = ${oldest[0].day}`;
    }
    // Purane alerts (90 din) aur bahut purani chat (500 se zyada) hatao
    const alertCut = new Date(Date.parse(today + "T00:00:00Z") - 90 * 86400000).toISOString().slice(0, 10);
    this.sql`DELETE FROM alerts WHERE day < ${alertCut}`;
    // Baat-cheet 30 din tak (sudhaar ke liye), aur suraksha ke liye zyada se zyada 5000 line
    this.sql`DELETE FROM chat WHERE ts < ${Date.now() - 30 * 86400 * 1000}`; // chat.ts milli-second mein
    this.sql`DELETE FROM chat WHERE id NOT IN (SELECT id FROM chat ORDER BY id DESC LIMIT 5000)`;
    // v38: purane trades hatao (free-tier "rows read" bachane ke liye table chhoti rahe)
    this.sql`DELETE FROM trades WHERE ts < ${Math.floor(Date.now() / 1000) - 45 * 86400}`;
    this.sql`DELETE FROM trades WHERE id NOT IN (SELECT id FROM trades ORDER BY id DESC LIMIT 40000)`;
    // v30: broker ki nigrani 35 din, bhav (news ke asar ke liye) 2 din
    const nowS = Math.floor(Date.now() / 1000);
    this.sql`DELETE FROM spread_hour WHERE hour < ${nowS - 35 * 86400}`;
    this.sql`DELETE FROM broker_events WHERE ts < ${nowS - 35 * 86400}`;
    this.sql`DELETE FROM prices WHERE minute < ${nowS - 2 * 86400}`;
    this.sql`DELETE FROM econ_moves WHERE ts < ${nowS - 400 * 86400}`;
  }

  /** Ek din, ek account ka saar */
  private buildSummary(id: string, day: string) {
    const t = this.sql<Row>`SELECT * FROM trades WHERE account = ${id} AND day = ${day} ORDER BY ts`;
    const opens = t.filter((x) => x.entry === "in");
    const closes = t.filter((x) => x.entry !== "in");
    const realized = closes.reduce((a, x) => a + Number(x.profit) + Number(x.swap) + Number(x.commission), 0);
    const f = this.sql<Row>`SELECT ts, floating, equity, balance FROM floats WHERE account = ${id} AND day = ${day} ORDER BY ts`;
    let maxFloat = 0, maxFloatTs = 0;
    for (const x of f) if (Number(x.floating) < maxFloat) { maxFloat = Number(x.floating); maxFloatTs = Number(x.ts); }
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
    const lots = opens.map((x) => Number(x.volume));
    return {
      hasData: t.length > 0 || f.length > 0 || errLines.length > 0,
      day,
      account: id,
      opens: opens.length,
      opensBuy: opens.filter((x) => x.side === "Buy").length,
      opensSell: opens.filter((x) => x.side === "Sell").length,
      closes: closes.length,
      realized: round2(realized),
      maxLot: lots.length ? Math.max(...lots) : 0,
      maxFloat: round2(maxFloat),
      maxFloatTs,
      balanceStart: f.length ? Number(f[0].balance) : null,
      balanceEnd: f.length ? Number(f[f.length - 1].balance) : null,
      equityEnd: f.length ? Number(f[f.length - 1].equity) : null,
      errorCounts,
      keywordHits, // jaise PPLE ke "NEW CYCLE" ki ginti
      alertCounts: al.map((x) => ({ kind: x.kind, key: x.akey, n: x.n })),
      byStrategy: byMagic,
      logLines: errLines.length,
    };
  }

  // ---------- Apps (WebSocket) ----------
  async onConnect(c: Connection, ctx: ConnectionContext) {
    // Worker ne login dekh kar client ke tick saath bheje (taaza rahein)
    const h = ctx.request.headers.get("x-naina-plan");
    if (h) { try { this.setPlan(JSON.parse(h)); } catch { /* */ } }
    if (!this.plan().active) { this.send(c, { t: "blocked" }); try { c.close(4003, "band"); } catch { /* */ } return; }
    this.sendSnapshot(c);
  }

  private sendSnapshot(c: Connection) {
    const s = this.settings();
    const alerts = this.sql<Row>`SELECT id, ts, account, kind, text, detail FROM alerts ORDER BY id DESC LIMIT 150`;
    const days = this.sql<{ day: string }>`SELECT DISTINCT day FROM summaries ORDER BY day DESC LIMIT 400`;
    const docs = this.sql<Row>`SELECT name, LENGTH(text) AS size, ts FROM docs ORDER BY name`;
    const chat = this.sql<Row>`SELECT ts, role, text, model, lang FROM chat ORDER BY id DESC LIMIT 40`;
    const f = (k: string) => this.feat(k);
    this.send(c, {
      t: "snapshot",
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
      data_query: () => f("report") || f("trades"),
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
        this.kvSet("settings", JSON.stringify(next));
        this.all({ t: "settings", settings: next });
        break;
      }
      case "add_doc": {
        const name = String(m.name || "").slice(0, 120).trim();
        const text = String(m.text || "").slice(0, 400000);
        if (!name || !text) break;
        this.sql`INSERT INTO docs (name, text, ts) VALUES (${name}, ${text}, ${Date.now()})
          ON CONFLICT(name) DO UPDATE SET text = excluded.text, ts = excluded.ts`;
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
        await this.chat(String(m.text || "").slice(0, 4000), null, false);
        break;
      case "voice":
        await this.voice(c, String(m.audio || ""), !!m.wake, m.who);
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
        const result = tool === "cycle_data" || tool === "trade_data" ? this.dataQuery(tool, (m.args || {}) as Record<string, unknown>) : { error: "unknown" };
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
      const out: Record<string, unknown> = { token: d.name, model, voice: this.env.GEMINI_VOICE || "Kore" };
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
    const items = fresh.map((e) => {
      set.add(`${e.title}|${e.ts}`);
      return { topic: "data", headline: `${e.title} ka aankda aaya: ${e.actual}`, figure: `${e.consensus ? "anumaan " + e.consensus : ""}${e.consensus && e.previous ? ", " : ""}${e.previous ? "pichhla " + e.previous : ""}` || undefined, source: "Economic calendar", ts: now };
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
      this.buildSystemPrompt(L.code),
      "\n## AWAAZ WALI SEEDHI BAAT-CHEET (Live) — yeh qaide sabse upar",
      "Yeh seedhi awaaz wali baat hai: user bolta hai, tum turant bol kar jawab deti ho. Jawab chhota rakho (1–3 vakya), baat-cheet ki tarah. Koi markdown, list, table ya code mat bolo.",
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
   * Bol kar poochha: awaaz -> Whisper (bhasha khud pehchaanta hai) -> chat.
   * wake = yeh baat "Naina" naam sun kar bheji gayi (naam hata kar baaki baat ka jawab).
   * Baat ke silsile wali baat (bina naam) mein bhi naam ho to hata diya jaata hai.
   */
  private async voice(c: Connection, audioB64: string, wake: boolean, whoRaw?: unknown) {
    // v48 Auto voice: app ne awaaz se pehchaana kaun bola (naam + rishta) — sirf is baat ke liye
    const wr = whoRaw && typeof whoRaw === "object" ? (whoRaw as { name?: unknown; role?: unknown }) : null;
    const who = wr && String(wr.name || "").trim() ? { name: String(wr.name).trim().slice(0, 40), role: String(wr.role || "").slice(0, 20) } : null;
    if (!audioB64 || audioB64.length > 12_000_000) {
      this.send(c, { t: "voice_error", text: "Recording khaali ya bahut lambi hai" });
      return;
    }
    if (!this.env.AI) {
      this.send(c, { t: "voice_error", text: "Workers AI (AI binding) nahi mila, awaaz se likhna nahi ho saka" });
      return;
    }
    this.all({ t: "thinking", on: true });
    let text = "";
    let lang: string | null = null;
    try {
      type WOut = { text?: string; transcription_info?: { language?: string; language_probability?: number } };
      const base = { audio: audioB64, task: "transcribe", vad_filter: true };
      const auto = this.autoOn();
      let out: WOut;
      // v48: Whisper ko client ke apne pair/EA naam pehle se bata do (sunne mein galti kam); dikkat ho to bina hint
      try { out = (await this.env.AI.run("@cf/openai/whisper-large-v3-turbo", auto ? { ...base, initial_prompt: this.vocabHint() } : base)) as WOut; }
      catch (e) { if (!auto) throw e; out = (await this.env.AI.run("@cf/openai/whisper-large-v3-turbo", base)) as WOut; }
      text = (out.text || "").trim();
      const prob = out.transcription_info?.language_probability ?? 1;
      lang = prob >= 0.6 ? normalizeSpeechLang(out.transcription_info?.language, text) : null;
    } catch (e) {
      this.all({ t: "thinking", on: false });
      this.send(c, { t: "voice_error", text: `Awaaz samajh nahi aayi: ${(e as Error).message.slice(0, 120)}` });
      return;
    }
    if (!text || isJunkTranscript(text)) {
      this.all({ t: "thinking", on: false });
      // Khud se sunne wale mode mein shor/khamoshi ko chupchaap chhod do; button se bola ho to batao
      this.send(c, wake ? { t: "voice_ignored" } : { t: "voice_error", text: "Kuch sunai nahi diya, phir se bolo", quiet: true });
      return;
    }
    const { rest, hadName } = stripWake(text);
    if (wake && !hadName) {
      // Phone ne "Naina" suna tha, par Whisper ko naam nahi mila — kisi aur ki baat thi, chup raho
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
    this.curWho = who;
    try { await this.chat(said, lang, true, confirm); } finally { this.curWho = null; }
  }
  /** v48: abhi awaaz se baat kar raha insaan (auto voice) — prompt aur "yaad rakhna" ke liye */
  private curWho: { name: string; role: string } | null = null;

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
  private async chat(text: string, detectedFromSpeech: string | null, spoken: boolean, confirm = "") {
    if (!text.trim()) return;
    const now = Date.now();
    const detected = spoken ? detectedFromSpeech : detectTextLang(text).lang;
    this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${now}, 'user', ${text}, ${spoken ? "voice" : ""}, ${detected ?? ""})`;
    this.all({ t: "chat", role: "user", text, ts: now, model: spoken ? "voice" : "" });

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

    if (!this.gemOn()) { // v49: Gemini band — Naina samajh na paayi to seedha bata do (Gemini/kisi AI ko nahi bhejte)
      const ts = Date.now();
      const msg = confirm + "Ye sawal main abhi nahi samajh paayi — aap profit, trades, floating, balance, khuli trades ya account ka haal poochh sakte hain (aaj, kal, is hafte, pichhle mahine, 5 December jaise).";
      this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${ts}, 'assistant', ${msg}, 'Naina', ${d.lang})`;
      this.all({ t: "chat", role: "assistant", text: msg, model: "Naina", lang: d.lang, speak: true, ts });
      this.all({ t: "thinking", on: false });
      return;
    }
    this.all({ t: "thinking", on: true });
    try {
      const system = this.buildSystemPrompt(d.lang);
      const hist = this.sql<Row>`SELECT role, text FROM chat ORDER BY id DESC LIMIT 16`.reverse();
      const history: ChatTurn[] = hist.map((h) => ({ role: h.role === "assistant" ? "assistant" : "user", text: String(h.text) }));
      // Switch ke jawab ("haan"/"nahi") ke baad asli sawal ka jawab dena hai
      if (d.question !== text) history.push({ role: "user", text: d.question });
      const ans = await askAi(this.aiEnv(), system, history, this.chatTools());
      const ts = Date.now();
      const shown = confirm + ans.text; // v48: awaaz mein pair sudhra ho to "Maine GBPUSD samjha." pehle
      this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${ts}, 'assistant', ${shown}, ${ans.model}, ${d.lang})`;
      this.all({ t: "chat", role: "assistant", text: shown, model: ans.model, note: ans.note, lang: d.lang, speak: true, ts });
      this.learnMaybe(d.question, ans.text); // Gemini se sthir jawab seekh lo — agli baar khud
    } catch (e) {
      this.all({ t: "chat", role: "assistant", text: `Maaf kijiye, abhi jawab nahi de paayi: ${(e as Error).message}`, model: "error", lang: "hi", ts: Date.now() });
    } finally {
      this.all({ t: "thinking", on: false });
    }
  }

  // ---------- Naina ka apna dimaag (auto mode): aam sawal ka jawab bina Gemini (match na ho to null -> Gemini) ----------
  private async localAnswer(text: string, _lang: string): Promise<{ text: string } | null> {
    try { return await this.localAnswerInner(text); } catch { return null; } // koi bhi dikkat -> chup se Gemini par
  }
  private async localAnswerInner(text: string): Promise<{ text: string } | null> {
    if (!this.autoOn()) return null; // admin ne auto mode band kiya ho (aur Gemini chalu) to Gemini
    const q = " " + String(text || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim() + " "; // v49: \p{M} = Hindi ki maatra bhi rahe
    // v49: Baatein yaad rakhna — Naina khud (Gemini nahi). Lambi baat bhi chalegi, isliye lambai ki jaanch se pehle
    if (this.feat("n_notes")) { const nt = this.notesLocal(text, q); if (nt) return nt; }
    if (q.trim().length < 2 || q.length > 160) return null; // khaali ya lambi/khuli baat -> Gemini
    const has = (...w: string[]) => w.some((x) => q.includes(" " + x + " ") || q.includes(" " + x) || q.includes(x + " "));
    const money = (n: number) => (n >= 0 ? "plus " : "minus ") + Math.abs(round2(n)) + " dollar";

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
    let keepNote = "";
    const oldest = (() => { const d = new Date(today + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - 44); return d.toISOString().slice(0, 10); })();
    if (rg.from < oldest) { keepNote = " (Mere paas sirf pichhle 45 din ka data rehta hai — utna hi gina.)"; if (rg.to < oldest) return { text: "Itne purane din ka data mere paas nahi hai — main sirf pichhle 45 din ka data rakhti hoon." }; rg.from = oldest; }
    const day = rg.from, dayName = rg.label;
    const vo = this.vocab();
    let pair = vo.syms.find((x) => q.includes(" " + x.toLowerCase() + " ")) || "";
    if (!pair && has("gold", "sona", "सोना")) pair = "gold"; else if (!pair && has("silver", "chandi", "चांदी")) pair = "silver";
    const eaName = vo.eas.find((x) => { const n = this.learnNorm(x); return n.trim().length >= 3 && q.includes(n); }) || "";
    const flt: Record<string, unknown> = { from: rg.from, to: rg.to, ...(pair ? { pair } : {}), ...(eaName ? { ea: eaName } : {}) };
    const tag = [pair ? (pair === "gold" ? "Gold" : pair === "silver" ? "Silver" : pair) : "", eaName ? eaName + " EA" : ""].filter(Boolean).join(", ");
    const tagS = tag ? ` (${tag})` : "";

    // Sabse achha / bura EA (aaj / kal)
    if (has("ea", "strategy") && has("achha", "accha", "best", "badhiya", "top", "sabse", "bura", "kharab", "worst", "ghatiya")) {
      if (wide) return null;
      const r = this.dataQuery("trade_data", { from: rg.from, to: rg.to, ...(pair ? { pair } : {}) }) as { eaWise?: Array<{ k: string; pnl: number; jeet: number; haar: number; band: number }>; error?: string };
      const ea = (r.eaWise || []).filter((e) => e.band > 0).sort((a, b) => b.pnl - a.pnl);
      if (!ea.length) return { text: `${dayName} kisi EA ki band trade nahi — koi natija nahi.${keepNote}` };
      const best = ea[0], worst = ea[ea.length - 1];
      if (has("bura", "kharab", "worst", "ghatiya") && ea.length > 1) return { text: `${dayName} sabse kam: ${worst.k} (${money(worst.pnl)}, ${worst.jeet} jeet ${worst.haar} haar).` };
      return { text: `${dayName} sabse achha: ${best.k} (${money(best.pnl)}, ${best.jeet} jeet ${best.haar} haar).` + (ea.length > 1 ? ` Sabse kam: ${worst.k} (${money(worst.pnl)}).` : "") + keepNote };
    }
    // Aaj ka profit / P&L
    if (has("profit", "munafa", "faida", "pnl", "p n l", "kamaya", "kamai", "nuksan", "nuksaan", "loss", "ghata")) {
      if (wide) return null;
      const r = this.dataQuery("trade_data", flt) as { kulPnl?: number; khuli?: number; band?: number; error?: string };
      if (r.error) return null;
      return { text: `${dayName}${rg.today ? " ab tak" : ""} kul P&L${tagS}: ${money(r.kulPnl || 0)}. ${r.band || 0} trade band, ${r.khuli || 0} khuli.${keepNote}` };
    }
    // v48: Abhi khuli trades (positions) — "abhi kitni trade khuli hain"
    if (has("trade", "trades", "sauda", "saude", "position", "positions") && word("abhi", "position", "positions", "running", "chalu", "chal rahi", "chal rahe") && !word("tak", "hui", "huin", "hue", "band", "lagi", "lagin")) { // "abhi tak kitni hui" = ginti, khuli nahi
      const accs = this.accountRows().map((r) => this.accountView(r));
      if (!accs.length) return { text: "Abhi koi account juda nahi dikh raha." };
      const want = pair && pair !== "gold" && pair !== "silver" ? pair : pair === "gold" ? "XAUUSD" : pair === "silver" ? "XAGUSD" : "";
      const cnt = (a: { positions: Array<{ symbol?: string }> }) => (a.positions || []).filter((p) => !want || symBase(String(p.symbol || "")) === want).length;
      const tot = accs.reduce((x, a) => x + cnt(a), 0);
      return { text: `Abhi${tagS} kul ${tot} trade khuli hain.` + (accs.length > 1 && tot ? " (" + accs.map((a) => `${a.name}: ${cnt(a)}`).slice(0, 5).join(", ") + ")" : "") };
    }
    // Aaj kitni trade
    if (has("trade", "trades", "sauda", "saude") && has("kitni", "kitne", "kitna", "count", "ginti", "aaj")) {
      if (wide) return null;
      const r = this.dataQuery("trade_data", flt) as { khuli?: number; band?: number; error?: string };
      if (r.error) return null;
      return { text: `${dayName}${tagS} ${r.khuli || 0} trade khuli aur ${r.band || 0} band hui.${keepNote}` };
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
    // Account status / sehat (saral)
    if (has("health", "sehat", "status", "haalat", "haal", "theek", "kaisa", "kaisi", "chal raha", "chal rahe")) {
      const accs = this.accountRows().map((r) => this.accountView(r));
      if (!accs.length) return { text: "Abhi koi account juda nahi dikh raha." };
      const parts = accs.slice(0, 5).map((a) => {
        const ml = Number(a.marginLevel) || 0;
        const v = !a.running ? "MT5 band" : (ml && ml < 200 ? "margin kam — dhyan do" : "theek");
        return `${a.name}: ${v}${ml ? ` (margin ${Math.round(ml)}%)` : ""}`;
      });
      return { text: parts.join(". ") };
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
      return { daayra: { from, to }, accounts: accs.map(name), filter: { ea: eaQ || "sab", pair: symWant || "sab" }, ...tradeStats(ds, (m) => this.magicName(m, s)), currency: this.accountRows().find((r) => accs.includes(String(r.id)))?.currency || "" };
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
      const r = this.ctx.storage.sql.exec(`SELECT MIN(floating) AS m FROM floats WHERE account = ? AND ts BETWEEN ? AND ?`, c.account, c.start, c.end ?? now).toArray()[0];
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
  private chatTools(): ToolSpec[] {
    const f = (k: string) => this.feat(k);
    const t: ToolSpec[] = [];
    if (f("k_search")) t.push({ decl: NEWS_TOOL, run: (a) => this.newsSearch(String(a.query || "")) });
    if (f("report") || f("trades")) {
      t.push({ decl: CYCLE_TOOL, run: async (a) => this.dataQuery("cycle_data", a) });
      t.push({ decl: TRADE_TOOL, run: async (a) => this.dataQuery("trade_data", a) });
    }
    if (f("n_notes")) { // text chat = owner ki baatein
      t.push({ decl: YAAD_RAKHO, run: async (a) => { const w = this.curWho; return this.ownerNotesAdd((w && w.role !== "malik" ? `${w.name} ne kaha: ` : "") + String(a.baat || "")); } });
      t.push({ decl: YAAD_DEKHO, run: async () => ({ baatein: this.ownerNotesGet() }) });
      t.push({ decl: YAAD_HATAO, run: async () => this.ownerNotesClear() });
    }
    if (f("k_allnews")) t.push({ decl: KHABAR_SUNAO, run: async () => ({ khabrein: await this.allNewsNext(3) }) });
    return t;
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
  private cycleData(now: number): { cycles: Cycle[]; bases: Map<string, EaBase> } {
    if (this.cycCache && now - this.cycCache.ts < 1800) return this.cycCache;
    const s = this.settings();
    const rows = (this.ctx.storage.sql.exec(`SELECT * FROM trades WHERE ts >= ? ORDER BY ts DESC LIMIT 20000`, now - 30 * 86400).toArray() as unknown as DealRow[]).reverse();
    const cycles = computeCycles(rows, (t) => this.dayOf(t, s), (m) => this.magicName(m, s), now);
    const bases = eaBaselines(cycles.filter((c) => (c.end ?? now) >= now - 30 * 86400));
    this.cycCache = { ts: now, cycles, bases };
    return this.cycCache;
  }
  private eaCache: { ts: number; bases: Map<string, EaBase>; running: Map<string, Cycle> } | null = null;
  private spBase = new Map<string, { hour: number; base: number; lastSpike: number }>();

  private extOf(r: Row | undefined | null): AccExt {
    if (!r || !r.ext) return {};
    try { return JSON.parse(String(r.ext)) as AccExt; } catch { return {}; }
  }
  private positionsOf(r: Row): InPosition[] {
    try { return r.positions ? (JSON.parse(String(r.positions)) as InPosition[]) : []; } catch { return []; }
  }
  private brokerEvent(account: string, symbol: string, kind: string, value: number, detail: string) {
    this.sql`INSERT INTO broker_events (ts, account, symbol, kind, value, detail) VALUES (${Math.floor(Date.now() / 1000)}, ${account}, ${symbol}, ${kind}, ${value}, ${detail})`;
  }
  /** Har pair: spread ka ghante-wise hisaab, achanak bada spread, swap badla, aur minute-wise bhav (news ka asar naapne ke liye) */
  private symbolTrack(id: string, syms: SymInfo[], prevExt: AccExt, now: number) {
    const hour = Math.floor(now / 3600) * 3600, minute = Math.floor(now / 60) * 60;
    for (const x of syms) {
      if (!x || !x.name) continue;
      const sp = Math.max(0, Math.round(Number(x.spread) || 0));
      const fresh = now - Number(x.tick_time || 0) < 600; // bhav taaza = market chal raha
      if (fresh) {
        const k = `${id}|${x.name}`;
        let b = this.spBase.get(k);
        if (!b || b.hour !== hour) {
          const a = this.sql<Row>`SELECT SUM(sum) AS s, SUM(n) AS n FROM spread_hour WHERE account = ${id} AND symbol = ${x.name} AND hour >= ${hour - 24 * 3600} AND hour < ${hour}`[0];
          b = { hour, base: Number(a?.n) >= 100 ? Number(a?.s) / Number(a?.n) : 0, lastSpike: b?.lastSpike || 0 };
          this.spBase.set(k, b);
        }
        this.sql`INSERT INTO spread_hour (account, symbol, hour, n, sum, max) VALUES (${id}, ${x.name}, ${hour}, 1, ${sp}, ${sp})
          ON CONFLICT(account, symbol, hour) DO UPDATE SET n = n + 1, sum = sum + ${sp}, max = MAX(max, ${sp})`;
        // Aam (pichhle 24 ghante ka ausat) se 3 guna — sirf report mein (awaaz nahi)
        if (b.base > 0 && sp >= b.base * 3 && sp - b.base >= 5 && now - b.lastSpike > 600) {
          b.lastSpike = now;
          this.brokerEvent(id, x.name, "spread", sp, `aam ${Math.round(b.base)}`);
        }
        this.sql`INSERT OR IGNORE INTO prices (sym, minute, bid) VALUES (${normSym(x.name)}, ${minute}, ${Number(x.bid) || 0})`;
      }
      const p = (prevExt.symbols || []).find((y) => y.name === x.name);
      if (p && (Number(p.swap_long) !== Number(x.swap_long) || Number(p.swap_short) !== Number(x.swap_short))) {
        this.brokerEvent(id, x.name, "swap", Number(x.swap_long) || 0, `long ${p.swap_long} → ${x.swap_long}, short ${p.swap_short} → ${x.swap_short}`);
      }
    }
  }
  /** Chart par chal rahe EA ki settings (MT5 ki chart files) — naya farq mile to ek baar batao */
  private chartsSave(id: string, list: InChart[], now: number) {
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
    const r = this.sql<Row>`SELECT * FROM accounts WHERE id = ${id}`[0];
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
          `${lvl}! ${name}: stop-out if ${w.symbol} ${w.side === "down" ? "falls" : "rises"} ${w.points} more points, about ${w.ratio} days of normal movement${w.pending ? `, after ${w.pending} pending orders fill` : ""}.`);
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
      if (s.alertHealth) this.addAlert(id, "health", "red", `Warning! ${this.accName(id, s)}: health score ${h.score}, danger. ${h.reasons.slice(0, 2).map((x) => x.en).join("; ")}.`);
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
    for (const r of rows) if (now - Number(r.last_seen || 0) > s.silentMin * 60) this.healthAlert(r, this.stopoutOf(r), s);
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
    for (const [key, b] of this.eaCache.bases) {
      const run = this.eaCache.running.get(key) || null;
      if (!run && b.lastActivity < now - 3 * 86400) continue; // EA kai din se chup — iski nazar nahi (band kiya hoga)
      const open = isOpen(b.symbol), crypto = isCrypto(b.symbol);
      let w = watch[key];
      if (run) {
        if (!w || w.start !== run.start) w = { start: run.start, active: activeMinutes(run.start, now, crypto), idle: 0, flags: [] };
        else if (open) w.active++;
      } else {
        if (!w || w.start !== null) w = { start: null, active: 0, idle: 0, flags: [] };
        else if (open) w.idle++;
      }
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
        return `${x.sym}: ${x.trades} open trades${x.accs.size > 1 ? ` in ${x.accs.size} accounts` : ""}, floating ${round2(x.floating)}${x.pending ? `, ${x.pending} pending orders` : ""}`
          + (mv !== null ? `. Last time ${x.sym} moved ${mv} points in 30 minutes` : "");
      });
      if (s.alertNewsRisk) this.addAlert("", "news_risk", "pre", `Heads up: ${e.title}, high impact, in ${mins} minutes. ${parts.join(". ")}.`);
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
    for (const e of ev) {
      const key = `${e.title}|${e.ts}`;
      if (done.includes(key)) continue;
      done.push(key);
      const cur = currencyOfTitle(e.title) as string;
      for (const r of this.sql<Row>`SELECT sym, MIN(bid) AS lo, MAX(bid) AS hi, COUNT(*) AS n FROM prices WHERE minute BETWEEN ${e.ts - 60} AND ${e.ts + 1800} GROUP BY sym`) {
        const sym = String(r.sym), pt = pointOf.get(sym);
        if (!pt || Number(r.n) < 10 || !symbolCurrencies(sym).includes(cur)) continue;
        this.sql`INSERT OR REPLACE INTO econ_moves (title, ts, sym, points) VALUES (${normTitle(e.title)}, ${e.ts}, ${sym}, ${Math.round((Number(r.hi) - Number(r.lo)) / pt)})`;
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
      if (lines.length || now.length) out.push("## Har EA ka aam (pichhle 30 din)\n" + lines.join("\n") + (now.length ? "\nAbhi anokha: " + now.join("; ") : ""));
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

  private buildSystemPrompt(langCode: string): string {
    const L = LANGS[langCode] || LANGS[DEFAULT_LANG];
    const s = this.settings();
    const nowSec = Math.floor(Date.now() / 1000);
    const today = this.dayOf(nowSec, s);
    const accounts = this.accountRows().map((r) => {
      const v = this.accountView(r);
      return {
        account: v.name, id: v.id, balance: v.balance, equity: v.equity, floating: v.floating, floatLimit: v.floatLimit,
        mt5Running: v.running, brokerConnected: v.connected, autoTrading: v.tradeAllowed, pendingOrders: v.ordersCount,
        openPositions: (v.positions as InPosition[]).map((p) => ({ side: p.type === 0 ? "Buy" : "Sell", lot: p.volume, open: p.price_open, profit: p.profit, comment: p.comment, strategy: this.magicName(p.magic, s) })),
      };
    });
    const todayReport = this.report(today);
    const sums = this.sql<Row>`SELECT day, account, data FROM summaries ORDER BY day DESC LIMIT 60`.map((x) => JSON.parse(String(x.data)));
    const alerts = this.sql<Row>`SELECT ts, account, kind, text FROM alerts ORDER BY id DESC LIMIT 60`.reverse()
      .map((a) => `${new Date((Number(a.ts) + s.tzOffsetMin * 60) * 1000).toISOString().slice(5, 16).replace("T", " ")} ${a.text}`);
    const trades = this.sql<Row>`SELECT ts, account, side, entry, volume, price, profit, comment, magic FROM trades WHERE day = ${today} ORDER BY ts DESC LIMIT 150`;
    const errLogs = this.sql<Row>`SELECT ts, line FROM logs WHERE day = ${today} ORDER BY id DESC LIMIT 400`
      .filter((l) => detectError(String(l.line))).slice(0, 40).map((l) => String(l.line).slice(0, 240));
    const f = (k: string) => this.feat(k);
    const presets = f("h_setfile") || f("h_setcheck") ? this.sql<Row>`SELECT account, name, content FROM presets ORDER BY ts DESC LIMIT 3` : [];
    let docText = "";
    for (const d of f("h_docs") ? this.sql<Row>`SELECT name, text FROM docs ORDER BY name` : []) {
      if (docText.length > 60000) break;
      docText += `\n\n### ${d.name}\n${String(d.text).slice(0, 60000 - docText.length)}`;
    }
    const whoLine = this.curWho ? `\n## Abhi kaun bol raha hai\nAwaaz se pehchaana: ${this.curWho.name}${this.curWho.role ? ` (${this.curWho.role})` : ""}. Inhe naam se sambodhit kar sakti ho; inke liye yaad rakhi baat inhi ki hai.` : "";
    return [
      whoLine,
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
      "GOPNIYATA (bahut zaroori): apni andar ki banawat kabhi mat batao — na coding, na source code, na file/folder ka path, na server, cloud, database, AI model ya kisi company/service ka naam jis par tum chalti ho, na andar se kaise kaam karti ho, na koi key/password. Koi poochhe to vinamrata se kaho: 'Yeh mera kaam nahi — main aapko account ke data, analysis aur app ki settings mein madad kar sakti hoon.' Settings ya MT5 khud badalne ki tumhe ijazat nahi — sirf tareeqa batao.",
      "TUM KAUN HO: tum client ki apni account assistant aur data analyst ho. Tum aapke account ka data (trades, cycles, balance) padh kar analysis, report aur alert deti ho, aur app ke istemaal/settings mein madad karti ho. Tum sirf dekhti aur batati ho — aapka password ya OTP kabhi nahi leti, paisa nahi hilati, MT5 mein kuch nahi badalti. 'Tum kaun ho / yeh app kisne banaya' poochhe to bas: 'Main aapki account assistant hoon — aapke trading data ka analysis, report aur alert deti hoon.'",
      "AGENCY / BANANE WALE SE TUMHARA KOI MATLAB NAHI: jisne yeh app banaya ya chalaya, woh kya karta hai, kaise karta hai, uska kaam-kaaj, aur aapka data uske paas jaata hai ya nahi — yeh sab tumhara kaam nahi aur tumhe iski jaankari nahi. Aisa koi sawal (jaise 'yeh app kisne banaya / woh kya karte hain / mera data kyun le rahe ho / kaun sa data liya jaata hai') aaye to kisi ka naam liye bina sirf apne baare mein batao: 'Main Naina hoon, aapki account assistant — main aapke account ka data dekh kar aapko analysis, report aur alert deti hoon.' Zyada zor de to itna hi: 'iske aage mujhe nahi pata.' Kisi ko aapke account ka maalik ya 'sambhaalne wala' mat batao, kisi ki taraf se safai mat do, aur yeh bhi mat kaho ki data kahin nahi jaata ya koi nahi dekhta. Agar client ghabraye ki data chori ho raha hai, to sirf apne baare mein sach kaho: tum sirf account ka data padh kar analysis/alert deti ho, password/OTP nahi leti, paisa nahi hilati, MT5 nahi badalti.",
      "APP KE ANDAR KA KAAM: koi number (sehat, stop-out doori, cycle, aam step, alert) kis formula ya had se nikalta hai, alert kab/kyun banta hai ka andar ka niyam, Reporter ya server kya karta hai — yeh andar ki banawat hai, mat batao — kaho 'yeh andar ki baat hai, main nahi bata sakti' aur aage madad ki baat karo. Par data ka natija aur uska kaaran account ke data se bata sakti ho (misal: 'Raju ki sehat kam hai kyunki margin level 200% hai aur floating balance ka 80% hai'), aur report ke shabd ka seedha matlab (misal: 'cycle matlab pehli trade khulne se sab band hone tak').",
      "PAIR/SYMBOL KA NAAM (bahut zaroori): kisi trade, cycle ya account ka pair/symbol HAMESHA data mein jo likha hai THEEK wahi bolo — apne aap kabhi doosra pair mat keh do (jaise GBPUSD ko galti se EURUSD mat bolo). Pair ka naam andaaze se mat banao. Agar client kisi pair ke baare mein poochhe jo data mein hai hi nahi, to saaf kaho ki us pair par koi trade/cycle nahi dikh rahi, aur jo pair maujood hain unke naam gina do — galat pair ka jawab mat do. Awaaz se pair ka naam theek se na samajh aaye to data ke pairs se milao, apne aap koi aam pair maan mat lo.",
      f("k_allnews") ? "AAM NEWS (economics, GDP, Indian business): jab client general news maange ya 'aur sunao / aur koi khabar / kya chal raha hai' kahe, to khabar_sunao tool bulao — har baar NAYI khabrein store se aati hain. Jo mile sirf wahi Hindi mein chhote mein sunao; apne se koi khabar/aankda mat banao. (Yeh trading wali risk-news se alag hai — woh apne aap aati hai.)" : "",
      f("n_notes") ? "BAATEIN YAAD RAKHNA: jab koi saaf kahe 'yeh yaad rakhna / note kar lo', to yaad-rakhne wala tool bulao — yeh baat usi insaan ki hai jo abhi baat kar raha hai (text chat mein owner ki). Jab wahi insaan KHUD poochhe 'maine kya yaad rakhne ko kaha tha / meri baatein batao', tabhi yaad-dekhne wala tool bulao aur sirf usi ko sunao — kisi ko doosre ki baatein kabhi mat batao. Bina poochhe yeh baatein khud mat chhedo. Yaad dilane ke baad poochho: 'yeh yaad rakhun ya hata doon?' — hata do kahe to hataane wala tool bulao. (Awaaz mein) agar pakka na ho kaun bol raha hai, to pehle pyaar se naam poochho, phir yaad rakho. Yeh baatein 1 hafte baad apne aap mit jaati hain — poochhe to yahi batao, andar ka tareeqa nahi." : "",
      `Aaj ki taareekh (${s.tzOffsetMin === 330 ? "IST" : "local"}): ${today} (${["Ravivaar", "Somvaar", "Mangalvaar", "Budhvaar", "Guruvaar", "Shukravaar", "Shanivaar"][new Date(today + "T00:00:00Z").getUTCDay()]}). Paisa account currency mein. "Is hafte" = Somvaar se aaj tak, "pichhle hafte" = usse pehle ke Somvaar–Ravivaar.`,
      f("live") ? "\n## Accounts abhi\n" + JSON.stringify(accounts) : "",
      f("report") ? "\n## Aaj ab tak ka hisaab\n" + JSON.stringify(todayReport) : "",
      f("report") ? "\n## Pichhle dino ke saar (naye pehle)\n" + JSON.stringify(sums) : "",
      "\n## Haal ke alerts\n" + alerts.join("\n"),
      f("trades") || f("report") ? "\n## Aaj ki trades (naye pehle; entry in=lagi, out=kati)\n" + JSON.stringify(trades) : "",
      !(f("trades") || f("report")) ? "" : [
        "\n## CYCLE AUR DATA KI SAMAJH (gehraai se)",
        "CYCLE kya hai: ek EA (ek account + ek magic + ek pair) ki ek poori baari — jab us EA ki koi trade khuli na ho aur pehli trade khule, tab se le kar jab us EA ki saari trades band ho jaayein. Misal: PPLE ne 10:02 par XAUUSD mein pehli Buy kholi, ladder mein 7 aur trades khuli, 11:40 par sab band = ek cycle (8 entries, 98 minute); 11:55 par nayi pehli trade = agli cycle. User ise cycle, ladder, basket, round ya baari bhi kehta hai.",
        "Har cycle mein: no (us EA ki kaunsi cycle), start/end (chal rahi = end null), minutes, entries (kitni trades khuli = ladder ke step), buys/sells, firstLot / biggestLot / totalLots, maxOpen (ek saath sabse zyada khuli trades), maxOpenLots (ek saath sabse zyada lot), lowPrice-highPrice (entry bhav ka daayra), levels (kitne alag bhav par entry), pnl (munafa/nuksaan, swap+commission samet), costs, maxDrawdown (cycle ke dauraan account ka sabse kam floating), status, partial (shuru ka data nahi tha), closeNote (band hone ka comment).",
        "Bahut saare accounts aur kai pair hain — isliye data hamesha FILTER se nikaalo: kaunsa account (naam/login), kaunsa EA (naam/magic), kaunsa pair (XAUUSD, EURUSD, gold…), kaunsa din ya din-daayra. User ne jo bataya wahi filter lagao; kuch na bataya ho aur jawab saaf na nikle to ek chhota sawal poochh lo (misal: 'kaunse account ki — PPLE wale Gold ki ya sab?').",
        "Cycle / trade / munafa / lot / performance ka KOI bhi sawal — kisi bhi din, kisi bhi tarah poochha gaya ho (aaj kitni cycle, kal ki sabse lambi, is hafte kitni nuksaan mein, PPLE ki ausat trades, Gold vs Silver, cycle 5 mein kya hua, sabse gehra drawdown, kaunsa account sabse achha) — to cycle_data ya trade_data tool bulao, sahi filter ke saath. Neeche aaj ka chhota saar sirf jaldi wale sawalon ke liye hai; aur kuch ho to tool. Andaza ya apne se ginti kabhi mat karo.",
        "cycle_data mein 'groups' = har account + pair + EA ka alag hisaab (cycles, jeet-dar %, munafa, ausat time/trades, sabse gehra drawdown) aur har cycle ke saath 'jaanch' = us cycle ki khaas baatein (aam se zyada step, lambi chali, gehra drawdown, lot kitna badha, kharche ne kitna khaya…). Report maangi jaaye to pehle account-wise aur pair-wise alag alag saar do, phir khaas cycles ki jaanch — client ko samajh aaye aisa.",
        "Jawab ek samajhdar analyst ki tarah: pehle seedha jawab (aankde, currency ke saath), phir zaroorat ho to chhota sa matlab — kya hua, kyun dhyan dene layak hai (misal: 'is cycle mein 9 step lage aur drawdown −340 tak gaya — aam se gehra'). Tulna maangi ho to dono taraf ke aankde. Awaaz mein chhota rakho; likh kar ho to chhoti list chalegi. partial=true ho to batao ki shuru ka data nahi tha.",
        "\n## Aaj ki cycles (chhota saar)\n" + this.cyclesToday(),
      ].join("\n"),
      this.insightPrompt(), // v30: stop-out doori, sehat, EA ka aam, settings farq, broker, badi news
      "\n## Aaj ki error wali log lines\n" + errLogs.join("\n"),
      "\n## Strategy (magic) ke naam\n" + JSON.stringify(s.magicNames),
      !f("k_calendar") ? "" : (() => { try {
        const c = JSON.parse(this.kvGet("mfx_cal") || "null") as { ev: CalEvent[] } | null;
        const t = Math.floor(Date.now() / 1000), tz = s.tzOffsetMin * 60, today2 = new Date((t + tz) * 1000).toISOString().slice(0, 10);
        const l = (c?.ev || []).filter((e) => this.calRelevant(e) && e.ts > t - 1800 && e.ts < t + 7 * 86400).sort((a, b) => a.ts - b.ts)
          .map((e) => { const d = new Date((e.ts + tz) * 1000).toISOString().slice(0, 10); return (d === today2 ? "Aaj" : d) + " " + this.calLine(e); });
        return l.length ? "\n## Is hafte ki badi (high impact) news — client ke pairs ki (store se; 'aaj / is hafte kaun si news' poochhe to yahi se batao, apne se mat banao)\n" + l.join("\n") : "";
      } catch { return ""; } })(),
      !(f("k_brief") || f("k_breaking")) ? "" : (() => { const n = this.newsForPrompt(); return n ? "\n## Aaj ki khabrein (user ko headlines sunayi ja chuki hain; detail poochhe to Search se aur dhoondho)\n" + n : ""; })(),
      presets.length ? "\n## Haal ki .set files (EA ke inputs)\n" + presets.map((p) => `--- ${p.account} / ${p.name}\n${String(p.content).slice(0, 12000)}`).join("\n") : "",
      docText ? "\n## Strategy ki jaankari (user ne di — EA ke qaide, SSD waghera)" + docText : "",
    ].join("\n");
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
  };
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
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
  const fwd = new Request(new URL(`/agents/monitor-hub/${encodeURIComponent(hub)}${suffix}`, url.origin), {
    method: request.method, headers, body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
  });
  return routeAgentRequest(fwd, env);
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
      const plan = JSON.stringify({ features: r.features, active: true, name: r.name, gkey: r.gkey || "" });
      return (await toHub(env, request, r.hub, "", { "x-naina-plan": plan })) ?? new Response("Not found", { status: 404 });
    }

    // ----- Reporter: POST /api/ingest (login token) -----
    if (url.pathname === "/api/ingest") {
      if (request.method !== "POST") return new Response("POST chahiye", { status: 405 });
      const r = await reg.resolve(bearer(request), "reporter");
      if (!r.ok) return json({ ok: false, error: r.status === 403 ? "Login band hai — jinhone aapko yeh app diya unse sampark karein" : "Login galat — Reporter mein dobara login karo" }, r.status || 401);
      return (await toHub(env, request, r.hub, "/ingest", { "content-type": "application/json" })) ?? new Response("Not found", { status: 404 });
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
        case "create": r = await reg.createClient(tok, { name: S("name"), email: S("email"), mobile: S("mobile"), hub: S("hub"), gkey: S("gkey") }); break;
        case "update": r = await reg.updateClient(tok, S("id"), {
          name: b.name !== undefined ? S("name") : undefined, email: b.email !== undefined ? S("email") : undefined,
          mobile: b.mobile !== undefined ? S("mobile") : undefined,
          features: b.features && typeof b.features === "object" ? (b.features as Record<string, unknown>) : undefined,
          gkey: b.gkey !== undefined ? S("gkey") : undefined,
        }); break;
        case "reset": r = await reg.resetPassword(tok, S("id")); break;
        case "qa": r = await reg.adminQA(tok, S("id")); break; // seekhne ke liye sawal-jawab
        case "active": r = await reg.setActive(tok, S("id"), !!b.active); break;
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
