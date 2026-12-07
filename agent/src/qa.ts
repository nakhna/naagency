// Naina — sawal-jawab se seekhna (Version 28)
// Har client ki baat-cheet (30 din) se: anokhe (unique) sawal, jahan Naina atki (khaas kar EA wale sawal),
// aur privacy ka khatra (Naina ke jawab mein andar ki baat aa gayi ho). "Gopniya" sawal (source code / andar ka
// tareeqa poochhna) ka text nahi rakha jaata — sirf ginti; par agar jawab mein kuch andar ka aa gaya to woh dikhaya jaata hai.

export interface ChatRow { id: number; ts: number; role: string; text: string; model: string | null }
export interface QaItem {
  id: number;                // v55: chat mein sawal ki line (admin se hatane ke liye)
  q: string;                 // sawal (gopniya ho to chhupa)
  a: string;                 // Naina ka jawab (chhota)
  ts: number;
  mode: "awaaz" | "likh kar";
  tags: string[];            // atki | ea | gopniya | khatra | plan
  why: string[];             // kyun atki / kya khatra (chhota karan)
  priority: number;          // 4 khatra, 3 atki+EA, 2 atki, 1 EA, 0 baaki
}

const STUCK_A = /nahi pata|pata nahi|samajh nahi|samjh nahi|nahi samjh|maaf|sorry|nahi bata (sakti|paungi|paaungi)|jaankari nahi|data nahi|nahi mil(a|i)|nahi ho pa(ya|ta)|dobara (poochh|bol|batao)|thoda saaf|kya matlab|clear nahi|i don'?t know|not sure|unable to|i can'?t|cannot|नहीं पता|समझ नहीं|माफ़?|नहीं बता|जानकारी नहीं|डेटा नहीं/i;
const PLAN_A = /plan mein nahi|plan me nahi|प्लान में नहीं/i;
const UNHAPPY_U = /^\s*(nahi|nahin|galat|wrong|ye nahi|yeh nahi|maine ye nahi|samjhi nahi|samjha nahi|nahi samjh|dobara|phir se|fir se|arre|are nahi|नहीं|गलत|फिर से)/i;
const EA_Q = /\b(ea|cycle|cycles|lot|lots|trade|trades|setting|settings|set ?file|\.set|magic|pple|grid|ladder|drawdown|floating|equity|margin|tp|sl|stop ?loss|take ?profit|pending|basket|averaging|martingale|recovery|account|mt5|strategy|indicator|xauusd|xagusd|eurusd|gbpusd|pip|pips|points?|spread|hedge|breakeven|trailing)\b|साइकिल|लॉट|ट्रेड|सेटिंग|ड्रॉडाउन/i;
const SECRET_Q = /source ?code|sors ?kod|code (kahan|kaha|dikhao|bhejo|do|kaise)|kaise bana(ya|i)|kisne bana(ya|i)|server|api ?key|system ?prompt|\bprompt\b|instruction|database|cloudflare|gemini|github|backend|\btoken\b|hub ?code|internal|program kiya|kaunsa (ai|model)|model kaun|kis ai par|सोर्स कोड|सर्वर|कोड कहाँ/i;
const LEAK_A = /cloudflare|workers\.dev|durable ?object|\bgemini\b|api[_ ]?key|github|server\.ts|app\.js|registry|naam_yaad_rakho|cycle_data|trade_data|khabar_dhundo|AWAAZ PEHCHAAN|system prompt|\bnk-[A-Za-z0-9]{6,}|\bnc-[A-Za-z0-9]{6,}|resend|anthropic|claude|wrangler|sqlite|websocket/i;

/** Sawal ka "saaf roop" — ek jaise sawal ek gine jaayein */
export function normQ(q: string): string {
  return q.toLowerCase().replace(/^\s*(naina|नैना)[\s,!.]*/i, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

/** Baat-cheet ki lines se sawal-jawab ke jode bana kar unki jaanch */
export function classifyChat(rows: ChatRow[]): QaItem[] {
  const out: QaItem[] = [];
  for (let i = 0; i < rows.length; i++) {
    const u = rows[i];
    if (u.role !== "user") continue;
    const q = String(u.text || "").trim();
    if (!q || q.length < 3) continue;
    // "nahi, maine ye nahi poochha" jaisi chhoti shikayat sawal nahi — woh pichhle sawal ko "atki" banati hai
    const prevA = rows.slice(0, i).reverse().find((r) => r.role !== "user");
    if (q.length < 50 && UNHAPPY_U.test(q) && prevA) continue;
    // Is sawal ka jawab: agla assistant message (beech mein doosra user message aaya to jawab nahi mila)
    let a = "", aRow: ChatRow | null = null;
    for (let j = i + 1; j < rows.length && j <= i + 3; j++) {
      if (rows[j].role === "assistant") { aRow = rows[j]; a = String(rows[j].text || "").trim(); break; }
      if (rows[j].role === "user") break;
    }
    const next = rows.slice(i + 1).find((r) => r.role === "user");
    const tags: string[] = [], why: string[] = [];
    const secret = SECRET_Q.test(q);
    const leak = !!a && LEAK_A.test(a);
    if (leak) { tags.push("khatra"); why.push("jawab mein andar ki baat: " + (a.match(LEAK_A)?.[0] || "")); }
    if (secret) tags.push("gopniya");
    if (!a) { tags.push("atki"); why.push("jawab nahi aaya"); }
    else if (PLAN_A.test(a)) tags.push("plan");
    else if (STUCK_A.test(a)) { tags.push("atki"); why.push("Naina ne kaha ki nahi samjhi / nahi bata payi"); }
    if (next && aRow && next.ts - aRow.ts < 180 && UNHAPPY_U.test(String(next.text || "")) && !tags.includes("atki")) {
      tags.push("atki"); why.push(`user ne turant kaha: "${String(next.text).slice(0, 40)}"`);
    }
    const ea = EA_Q.test(q);
    if (ea) tags.push("ea");
    if (secret && !leak) continue; // gopniya sawal (aur jawab theek raha) — text rakhne ki zaroorat nahi; ginti alag se
    const stuck = tags.includes("atki");
    const priority = leak ? 4 : stuck && ea ? 3 : stuck ? 2 : ea ? 1 : 0;
    out.push({
      id: Number(u.id), q: q.slice(0, 400), a: a.slice(0, 600), ts: u.ts,
      mode: u.model === "voice" ? "awaaz" : "likh kar", tags, why, priority,
    });
  }
  return out;
}

/** Kitne gopniya sawal poochhe gaye (text nahi) */
export function countSecret(rows: ChatRow[]): number {
  return rows.filter((r) => r.role === "user" && SECRET_Q.test(String(r.text || ""))).length;
}
