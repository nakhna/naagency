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

// v66: haal-chaal ke taiyar jawab — AI ko bulaye bina, turant. Sirf jab POORI baat haal-chaal ho (koi data / kaam ka shabd nahi).
// Hindi (roman) aur English; baaki bhashayein AI se (wahan taiyar jawab nahi).
const SMALL = new Set(("namaste namaskar namaskaar pranam pranaam ram salaam salam assalam assalamu alaikum walaikum hello hi hey hlo helo " +
  "naina ji jee good morning evening afternoon night gm shubh prabhat suprabhat " +
  "kaisi kaise kaisa ho hain hai kya haal hal chal aap tum tu sab theek thik badhiya mast how are you doing " +
  "shukriya shukria dhanyavad dhanyavaad dhanyawad thank thanks thankyou thanku tq ty bahut bohot zabardast achha acha accha nice great " +
  "kaun ho tumhara tumhari aapka aapki naam who what is your name kya kar sakti sakti").split(" "));
function pick<T>(a: T[], seed: string): T { let h = 0; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0; return a[Math.abs(h + Math.floor(Date.now() / 60000)) % a.length]; }
export function smallTalk(q: string, lang = "hi"): string | null {
  if (lang !== "hi" && lang !== "en") return null;
  const t = String(q || "").toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!t || /[^\x00-\x7f]/.test(String(q || "").replace(/[।?!.,]/g, ""))) return null; // Devanagari / doosri lipi -> AI
  const w = t.split(" ");
  if (w.length > 8 || !w.every((x) => SMALL.has(x))) return null;
  const en = lang === "en";
  const has = (...k: string[]) => k.some((x) => w.includes(x));
  if (has("kya") && has("kar") && has("sakti")) return null; // "tum kya kar sakti ho" -> AI (poora parichay)
  if (has("sab")) return null; // "sab theek hai?" = accounts ka haal -> status wala jawab
  if (has("shukriya", "shukria", "dhanyavad", "dhanyavaad", "dhanyawad", "thank", "thanks", "thankyou", "thanku", "tq", "ty"))
    return en ? pick(["You're welcome! Ask me anything.", "Happy to help. Anything else?"], t) : pick(["Koi baat nahi ji! Aur kuch poochhna ho to boliye.", "Aapka swagat hai. Aur kuch dekhna ho to bataiye."], t);
  if (has("kaun", "who", "naam", "name")) return en ? "I'm Naina, your account assistant. I watch your MT5 accounts and EAs and tell you what matters." : "Main Naina hoon, aapki account assistant. Main aapke MT5 account aur EA par nazar rakhti hoon aur zaroori baat batati hoon.";
  if (has("night")) return en ? "Good night! If an alert comes, I'll let you know." : "Shubh ratri ji! Koi alert aaya to main bata dungi.";
  if (has("evening", "afternoon")) return en ? "Good evening! What would you like to check?" : "Shubh sandhya ji! Bataiye, kya dekhna hai?";
  if (has("morning", "gm", "prabhat", "suprabhat")) return en ? "Good morning! What would you like to check?" : "Suprabhat ji! Bataiye, kya dekhna hai?";
  if (has("kaisi", "kaise", "kaisa", "haal", "hal", "how")) return en ? pick(["I'm well, thank you! What shall we check?", "All good here. How can I help?"], t) : pick(["Main theek hoon ji, shukriya! Bataiye, kya dekhna hai?", "Main badhiya hoon. Aap bataiye, kya madad karun?"], t);
  if (has("namaste", "namaskar", "namaskaar", "pranam", "pranaam", "ram", "salaam", "salam", "assalam", "hello", "hi", "hey", "hlo", "helo"))
    return en ? "Hello! How can I help?" : pick(["Namaste ji! Bataiye, kya dekhna hai?", "Namaste! Boliye, kya madad karun?"], t);
  return null; // sirf "naina" / "ji" / "achha" jaisi baat -> AI
}

// v66: teesra raasta — laptop ka Ollama. Sirf "data se seedha jawab" wale sawal: aaj / abhi / kal ka hisaab, khuli trades, EA-wise munafa, cycles ki ginti.
// Salah, kyun, khabar, setting badalna, .set, yaad, purane hafte/mahine, report = Gemini (wahan tools aur bada dimaag).
const DEEP_RE = /kyun|kyon|kyu\b|why|salah|salaah|sala\b|raay|raai|rai\b|sujhav|suggest|advice|behtar|sudhar|improve|kaise|how to|samjha|matlab|explain|batao kya hota|news|khabar|khabr|bhav|price|rate\b|set ?file|\.set|preset|input|setting|badlo|badal|kar do|band karo|chalu karo|yaad|note|bhool|report|vistaar|detail|poori|tulna|compare|predict|hoga|hogi|aage|future|risk|khatra|bachne|stop ?out|diary|ghatna|kahani|deposit|nikasi|history|itihaas|mahin|month|hafte|hafta|week|purane|purana|pichhle|last \d|\d{4}-\d\d|january|february|march|april|may\b|june|july|august|september|october|november|december|taaza|refresh|calendar|sher|kavita|joke|chutkula/i;
export function localKind(q: string, extra: string[] = []): boolean {
  const s = String(q || "").trim();
  if (!s || s.length > 160) return false;
  if (/[^\x00-\x7f₹]/.test(s)) return false; // Devanagari / doosri lipi -> Gemini (chhota model kamzor)
  if (DEEP_RE.test(s)) return false;
  return isDataQuestion(s, extra);
}
