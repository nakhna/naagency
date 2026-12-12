// v65: Sawal kis raaste jaaye — Naina ki baat-cheet tez karne ke liye chhote, saaf faisle (sab yahin, test ho sakein)
//  - halka sawal (namaste, kaisi ho, shukriya, tum kaun ho…) = tez dimaag + chhoti hidayat (data ka bojh nahi)
//  - data wala sawal (munafa, trade, cycle, account, khabar, setting…) = poora dimaag + zaroori data
//  - EA ki files (.set / preset / EA ke qaide) sirf tab hidayat mein jab sawal unka ho; warna tool se

const DATA_RE = new RegExp([
  // paisa / hisaab
  "profit", "loss", "munaf", "munaaf", "nuksa", "nuksaa", "p&l", "pnl", "kamai", "kamaya", "ganwa", "hisaab", "hisab", "total",
  // trade / cycle / account
  "trade", "cycle", "ladder", "basket", "baari", "round", "account", "acc\\b", "khata", "khaata", "balance", "equity", "floating", "float",
  "margin", "lot", "position", "order", "entry", "buy", "sell", "step", "drawdown", "\\bdd\\b", "swap", "commission", "stop", "sl\\b", "tp\\b",
  "\\bea\\b", "\\beas\\b", "magic", "bot", "strategy", "pair", "symbol", "chart", "mt5", "metatrader", "broker", "server", "sehat", "health",
  // bazaar / khabar
  "gold", "silver", "sona", "chandi", "xau", "xag", "usd", "eur", "gbp", "jpy", "aud", "cad", "chf", "nzd", "btc", "bitcoin", "crypto", "forex",
  "nifty", "sensex", "rbi", "fed\\b", "cpi", "nfp", "gdp", "inflation", "mehangai", "byaaj", "interest", "dollar", "rupay", "rupee", "pound", "euro",
  "news", "khabar", "khabr", "bhav", "price", "rate", "bazaar", "bazar", "market", "calendar",
  // samay / din
  "aaj", "kal\\b", "parso", "hafte", "hafta", "mahin", "week", "month", "today", "yesterday", "abhi", "subah", "shaam", "raat",
  "report", "saar", "summary", "alert", "error", "galti", "gadbad", "dikkat", "problem", "issue",
  // app / setting / yaad
  "setting", "set file", "\\.set", "preset", "input", "awaaz", "voice", "dheere", "tez", "meeting", "mode", "naam badl",
  "taaza", "refresh", "data", "diary", "ghatna", "yaad", "note", "bhool", "file",
  // ginti
  "kitn", "kaun sa", "kaunsa", "kaunsi", "kaunse", "kab\\b", "kyun", "kyu\\b", "why", "how much", "how many",
  // Devanagari
  "मुनाफ", "नुकसान", "ट्रेड", "खाता", "खाते", "बैलेंस", "आज", "कल", "हफ्त", "महीन", "खबर", "भाव", "सोना", "कितन", "रिपोर्ट", "अलर्ट", "सेटिंग",
].join("|"), "i");

/**
 * Sawal data wala hai? (true = poora dimaag + data; false = halki baat-cheet)
 * extra = is client ke apne shabd (uske pairs aur EA ke naam), jaise "PPLE", "XAUUSD".
 * Koi ank (number / tareekh) ho to bhi data wala — "5 December", "account 1234".
 */
export function isDataQuestion(q: string, extra: string[] = []): boolean {
  const s = String(q || "").toLowerCase();
  if (!s.trim()) return false;
  if (/\d/.test(s)) return true;
  if (DATA_RE.test(s)) return true;
  for (const w of extra) {
    const x = String(w || "").toLowerCase().trim();
    if (x.length >= 3 && s.includes(x)) return true;
  }
  return false;
}

/** Sawal EA ki files (.set / preset / EA ke qaide, SSD) ka hai? Tab hi wo hidayat mein jaati hain */
export function wantsEaFiles(q: string): boolean {
  return /set ?file|\.set\b|preset|input|strateg|qaid|qaayd|rule|niyam|ssd|source code|jaankari (di|daali)/i.test(String(q || ""));
}
