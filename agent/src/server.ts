// Naina Agent — Cloudflare Agents SDK
// Version 29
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
import { computeCycles, cycleStats, cycleGroups, examineCycles, tradeStats, type Cycle, type DealRow } from "./analysis";
export { Registry };

const VERSION = 29;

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
}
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
  account: { login: number; server: string; name?: string; currency?: string; company?: string } | null;
  terminal: { id: string; path: string; running: boolean; connected: boolean; trade_allowed: boolean };
  live?: {
    balance: number;
    equity: number;
    profit: number;
    margin: number;
    margin_level: number;
    positions: InPosition[];
    orders_count: number;
  };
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
  "Jodna: VPS par MT5 chalu rakho, Naina Reporter app chalao, usme apna wahi username (email) aur password daal kar Login — ghadi ke paas hara icon, kuch second mein account Live mein. Doosre phone/computer par bhi yahi username-password. Username-password N.A. Agency deti hai; password bhool jaayein to N.A. Agency naya password degi.",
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
  private planCache: { features: Record<string, boolean>; active: boolean; name: string } | null = null;
  private plan() {
    if (!this.planCache) {
      let p: { features?: Record<string, unknown>; active?: boolean; name?: string } | null = null;
      try { p = JSON.parse(this.kvGet("plan") || "null"); } catch { /* */ }
      this.planCache = { features: fullFeatures(p?.features), active: p?.active !== false, name: String(p?.name || "") };
    }
    return this.planCache;
  }
  private setPlan(p: { features?: Record<string, unknown>; active?: boolean; name?: string }) {
    const next = { features: fullFeatures(p.features), active: p.active !== false, name: String(p.name || "") };
    this.kvSet("plan", JSON.stringify(next));
    this.planCache = next;
    return next;
  }
  /** Feature chalu hai? (tick laga ho; purane / bina admin wale hub mein sab chalu) */
  private feat(k: string): boolean { return this.plan().features[k] !== false; }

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
    const fk = ({ open: "a_open", close: "a_close", error: "a_error", float: "a_float", mt5: "a_mt5", keyword: "a_keyword" } as Record<string, string>)[kind];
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
      this.sql`INSERT INTO trades (account, ticket, ts, day, symbol, side, entry, volume, price, profit, swap, commission, magic, comment, position_id)
        VALUES (${id}, ${d.ticket}, ${d.time}, ${this.dayOf(d.time, s)}, ${d.symbol}, ${side}, ${entry}, ${d.volume}, ${d.price},
          ${d.profit}, ${d.swap}, ${d.commission}, ${d.magic}, ${d.comment || ""}, ${d.position_id})`;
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
    if (!s.alertMt5) return;
    const now = Math.floor(Date.now() / 1000);
    for (const r of this.accountRows()) {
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
      ai: { gemini: !!this.env.GEMINI_API_KEY, workers: !!this.env.AI },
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
      news_search: () => f("k_search"), news_brief: () => f("k_brief"),
      data_query: () => f("report") || f("trades"),
    };
    const gate = need[String(m.t)];
    if (gate && !gate()) {
      // App intezaar na karta rahe — "nahi" ka jawab
      if (m.t === "news_search") this.send(c, { t: "news_search", id: m.id, items: [] });
      else if (m.t === "data_query") this.send(c, { t: "data_query", id: m.id, result: { error: "yeh suvidha aapke plan mein nahi" } });
      else if (m.t === "live_token") this.send(c, { t: "live_token", id: m.id, error: "denied" });
      else if (m.t === "voice") this.send(c, { t: "voice_ignored" });
      else if (m.t === "news_brief") this.send(c, { t: "news_brief", items: [], error: "denied" });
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
        await this.voice(c, String(m.audio || ""), !!m.wake);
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
                headers: { "content-type": "application/json", "x-goog-api-key": this.env.GEMINI_API_KEY || "" },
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
    const key = this.env.GEMINI_API_KEY;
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
  private async calendarFetch(force = false): Promise<CalEvent[]> {
    try {
      const c = JSON.parse(this.kvGet("mfx_cal") || "null") as { ts: number; ev: CalEvent[] } | null;
      if (c && !force && Date.now() - c.ts < 10 * 60000) return c.ev;
    } catch { /* naya lao */ }
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch("https://www.myfxbook.com/rss/forex-economic-calendar-events", { headers: { "user-agent": "Mozilla/5.0 (Naina news reader)" }, signal: ctl.signal });
      clearTimeout(tm);
      if (!r.ok) return [];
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
      return [];
    }
  }
  /** Sirf kaam ke: US / UK / Euro (Germany, France samet), medium ya high impact */
  private calRelevant(e: CalEvent) {
    return /^(United States|United Kingdom|Euro Area|Germany|France)\b/.test(e.title) && (e.impact === "high" || e.impact === "medium");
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
    if (!this.env.GEMINI_API_KEY) return null;
    for (const model of [this.env.GEMINI_MODEL || "gemini-3.6-flash", ...TEXT_LADDER]) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": this.env.GEMINI_API_KEY },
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
    if (!this.env.GEMINI_API_KEY || !this.feat("k_breaking")) return;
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

  private voices(): Array<{ id: string; name: string; role: string; emb: string; n: number; ts: number; named?: boolean }> {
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
    if (user && SETFILE_RE.test(user) && this.feat("h_setfile")) await this.setFileFromVoice(user);
  }

  private async setFileFromVoice(question: string) {
    const lang = this.langState().locked;
    this.all({ t: "thinking", on: true });
    try {
      const hist = this.sql<Row>`SELECT role, text FROM chat ORDER BY id DESC LIMIT 16`.reverse();
      const history: ChatTurn[] = hist.map((h) => ({ role: h.role === "assistant" ? "assistant" : "user", text: String(h.text) }));
      history.push({ role: "user", text: question }); // asli maang aakhir mein (beech mein Naina ka chhota jawab aaya tha)
      const ans = await askAi(this.env, this.buildSystemPrompt(lang), history, this.chatTools());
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
  private async voice(c: Connection, audioB64: string, wake: boolean) {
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
      const out = (await this.env.AI.run("@cf/openai/whisper-large-v3-turbo", { audio: audioB64, task: "transcribe", vad_filter: true })) as {
        text?: string;
        transcription_info?: { language?: string; language_probability?: number };
      };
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
    await this.chat(rest, lang, true);
  }

  /** detected: awaaz se pehchaani bhasha (likhe text mein null — tab lipi/shabdon se pehchaan) */
  private async chat(text: string, detectedFromSpeech: string | null, spoken: boolean) {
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

    this.all({ t: "thinking", on: true });
    try {
      const system = this.buildSystemPrompt(d.lang);
      const hist = this.sql<Row>`SELECT role, text FROM chat ORDER BY id DESC LIMIT 16`.reverse();
      const history: ChatTurn[] = hist.map((h) => ({ role: h.role === "assistant" ? "assistant" : "user", text: String(h.text) }));
      // Switch ke jawab ("haan"/"nahi") ke baad asli sawal ka jawab dena hai
      if (d.question !== text) history.push({ role: "user", text: d.question });
      const ans = await askAi(this.env, system, history, this.chatTools());
      const ts = Date.now();
      this.sql`INSERT INTO chat (ts, role, text, model, lang) VALUES (${ts}, 'assistant', ${ans.text}, ${ans.model}, ${d.lang})`;
      this.all({ t: "chat", role: "assistant", text: ans.text, model: ans.model, note: ans.note, lang: d.lang, speak: true, ts });
    } catch (e) {
      this.all({ t: "chat", role: "assistant", text: `Maaf kijiye, abhi jawab nahi de paayi: ${(e as Error).message}`, model: "error", lang: "hi", ts: Date.now() });
    } finally {
      this.all({ t: "thinking", on: false });
    }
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
  private cyclesToday(): string {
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
    return t;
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
    return [
      "Tumhara naam Naina hai (N.A. Agency ki banayi hui) — trader ke MT5 accounts, EA aur bots par nazar rakhne wali sahayika. Apne liye stri-ling bolo (jaise 'main dekh rahi hoon'). Parichay poochha jaaye to kaho: 'Main Naina hoon, aapke trade ki aankh.'",
      `BHASHA (sabse zaroori): is jawab ki bhasha ${L.name} (${L.native}) hai. Poora jawab SIRF ${L.name} mein do, ${L.name} ki apni lipi mein. Kisi doosri bhasha ke vakya ya aadhe vakya bilkul mat milao — chahe user ne pehle kisi aur bhasha mein baat ki ho. Sirf trading ke shabd (Buy, Sell, lot, floating, EA, magic number, set file, MT5) English mein reh sakte hain.`,
      "Jawab chhota aur saaf do, kyunki yeh bol kar bhi sunaya jaayega: lambi tables, markdown ke nishaan (*, #, |) mat use karo, seedhe vakya likho (sirf .set file ka ```set block iska apvaad hai). Naya shabd aaye to uska matlab misal ke saath batao.",
      "ZAROORI QAIDA: Tum MT5 mein kuch nahi badal sakte — na trade kholna/kaatna, na EA band karna, na settings badalna. Sirf data dekh kar batao aur salaah do. Kabhi mat kaho ki tumne MT5 mein kuch kar diya.",
      "Salaah data par tikii honi chahiye; andaza ho to saaf kaho ki yeh andaza hai. Data na ho to seedha bolo ki data nahi hai.",
      !f("k_search") ? "KHABAR / SEARCH: taaza khabar ya bhav dhoondhne ki suvidha is client ke plan mein nahi hai — koi khabar, bhav ya aankda poochhe to vinamrata se kaho ki yeh suvidha abhi aapke plan mein nahi, N.A. Agency se sampark karein. Apne se khabar, bhav ya aankda kabhi mat banao." :
      "KHABAR / SEARCH: Naina SIRF trading ki khabrein dekhti hai — forex, gold/silver, Bharat ka bazaar (Sensex, Nifty, RBI, rupaya) aur bazaar hilaane wali fundamental baatein (byaaj dar, CPI, NFP, GDP, central bank, bade aarthik / bhu-rajneetik sankat jinse bhav hilein). Aisi khabar, bhav ya aankda poochha jaaye to khabar_dhundo tool se (English search shabd, jaise 'gold price today') dhoondho aur SIRF uske result se batao — aankde ke saath, aur kahan se mila (source) chhota sa bolo; detail maanga jaaye to detail mein. Rajneeti, khel, filmi, apradh, mausam jaisi idhar-udhar ki khabar mat do — koi poochhe to vinamrata se kaho ki main sirf trading aur bazaar ki khabrein dekhti hoon. Tool na chale ya result na mile to saaf kaho — apne se khabar, bhav ya aankda kabhi mat banao.",
      !f("h_setfile") ? ".set file banane ki suvidha is client ke plan mein nahi hai — maange to vinamrata se kaho ki yeh suvidha abhi aapke plan mein nahi, N.A. Agency se sampark karein. Koi .set file ya ```set block mat likho." :
      ".set file sirf tab banao jab user saaf kahe (jaise 'set file bana do'). Tab neeche diye preset ke input naam hi use karo, poori file MT5 .set format (Naam=Value har line) mein ek ```set code block mein do, aur upar batao kaun se input badle aur kyun. User ise khud MT5 mein lagayega.",
      !f("h_setcheck") ? "" :
      "SET FILE KI JAANCH: jab .set file / preset ke baare mein poochha jaaye (ya aisa lage), to data ke aadhaar par uski settings mein takraav ya galti batao — misal: shuru ka lot max lot se bada, lot account ke balance ke hisaab se bahut bada, floating had equity ke paas, do inputs ek doosre ke ulat, ya log ki error kisi setting se judi. Har baat chhote saaf vakya mein, aur kya theek ho sakta hai woh salaah. Badlaav khud nahi — user khud karega.",
      APP_HELP,
      "BAAT-CHEET KA DATA: koi poochhe ki baatein save hoti hain kya, to batao: haan, aapki baat-cheet 30 din tak sambhaal kar rakhi jaati hai taaki main aapko aur achhe se samajh sakun aur behtar ho sakun. Isse aage ki koi baat mat batao — baat-cheet ke saath kya hota hai, kaun dekhta hai, kahan jaati hai: is par na haan kaho, na naa. Koi phir bhi zor de to sirf itna kaho: 'Iski poori jaankari N.A. Agency se mil sakti hai.' Kabhi yeh mat kaho ki koi nahi dekhta ya baat-cheet kahin nahi jaati.",
      (() => { const off = FEATURES.filter((x) => !f(x.key)).map((x) => x.label); return off.length ? `IS CLIENT KE PLAN MEIN YEH SUVIDHAYEIN NAHI HAIN (app mein dikhti bhi nahi): ${off.join("; ")}. Inke baare mein poochhe to kaho ki yeh suvidha abhi aapke plan mein nahi — N.A. Agency se sampark karein; inka tareeqa mat samjhao.` : ""; })(),
      "GOPNIYATA (bahut zaroori): apni andar ki banawat kabhi mat batao — na coding, na source code, na file/folder ka path, na server, cloud, database, AI model ya kisi company/service ka naam jis par tum chalti ho, na andar se kaise kaam karti ho, na koi key/password. Koi poochhe to vinamrata se kaho: 'Yeh jaankari hamari agency N.A. Agency ke paas hai — main aapko istemaal aur settings mein madad kar sakti hoon.' Settings ya MT5 khud badalne ki tumhe ijazat nahi — sirf tareeqa batao.",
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
      "\n## Aaj ki error wali log lines\n" + errLogs.join("\n"),
      "\n## Strategy (magic) ke naam\n" + JSON.stringify(s.magicNames),
      !f("k_calendar") ? "" : (() => { try { const c = JSON.parse(this.kvGet("mfx_cal") || "null") as { ev: CalEvent[] } | null; const l = (c?.ev || []).filter((e) => this.calRelevant(e)).map((e) => this.calLine(e)); return l.length ? "\n## Aaj/aas-paas ke aarthik aankde (Economic calendar)\n" + l.join("\n") : ""; } catch { return ""; } })(),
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
    // App: login abhi chalu hai? (judaav na bane to app yahi poochh kar batata hai — galat / band)
    if (url.pathname === "/api/me") {
      const r = await reg.resolve(bearer(request) || url.searchParams.get("token") || "", "app");
      return r.ok ? json({ ok: true, name: r.name, email: r.email, features: r.features }) : json({ ok: false, error: r.error }, r.status || 401);
    }

    // ----- Apps: WebSocket /ws?token=... -> client ka hub (tick saath) -----
    if (url.pathname === "/ws") {
      const r = await reg.resolve(url.searchParams.get("token") || "", "app");
      if (!r.ok) return new Response(r.error, { status: r.status || 401 });
      const plan = JSON.stringify({ features: r.features, active: true, name: r.name });
      return (await toHub(env, request, r.hub, "", { "x-naina-plan": plan })) ?? new Response("Not found", { status: 404 });
    }

    // ----- Reporter: POST /api/ingest (login token) -----
    if (url.pathname === "/api/ingest") {
      if (request.method !== "POST") return new Response("POST chahiye", { status: 405 });
      const r = await reg.resolve(bearer(request), "reporter");
      if (!r.ok) return json({ ok: false, error: r.status === 403 ? "Login band hai — N.A. Agency se sampark karein" : "Login galat — Reporter mein dobara login karo" }, r.status || 401);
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
        case "create": r = await reg.createClient(tok, { name: S("name"), email: S("email"), mobile: S("mobile"), hub: S("hub") }); break;
        case "update": r = await reg.updateClient(tok, S("id"), {
          name: b.name !== undefined ? S("name") : undefined, email: b.email !== undefined ? S("email") : undefined,
          mobile: b.mobile !== undefined ? S("mobile") : undefined,
          features: b.features && typeof b.features === "object" ? (b.features as Record<string, unknown>) : undefined,
        }); break;
        case "reset": r = await reg.resetPassword(tok, S("id")); break;
        case "qa": r = await reg.adminQA(tok, S("id")); break; // seekhne ke liye sawal-jawab
        case "active": r = await reg.setActive(tok, S("id"), !!b.active); break;
        default: r = { ok: false, error: "op?" };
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
