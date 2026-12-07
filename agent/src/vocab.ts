// v48: Sune hue shabd sudhaarna — client ke apne pair naam ke hisaab se ("vocab snap")
// Misal: Whisper ne "GBP UST" ya "g b p usd" likha aur client GBPUSD trade karta hai -> "GBPUSD".
// Sirf wahi badlo jo client ke apne pair hon; kuch badla ho to jawab mein "Maine GBPUSD samjha" bolo.

const CUR = ["USD", "EUR", "GBP", "JPY", "AUD", "NZD", "CAD", "CHF", "XAU", "XAG", "BTC", "ETH"];

/** Broker ke aage-peeche ke akshar hata kar asli naam: "XAUUSDm" / "GBPUSD.r" -> "XAUUSD" */
export function symBase(sym: string): string {
  const u = String(sym || "").split(/[.\-_#]/)[0].toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = u.match(/^([A-Z]{3})([A-Z]{3})/);
  if (m && CUR.includes(m[1]) && CUR.includes(m[2])) return m[1] + m[2];
  return u;
}

export function lev(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]; dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return dp[b.length];
}

// Bolchaal ke naam -> pair (sirf tab lagta hai jab client wahi pair trade karta ho)
const ALIASES: Array<[RegExp, string]> = [
  [/(^|[^\p{L}])(gold|sona|सोना|गोल्ड)(?=$|[^\p{L}])/giu, "XAUUSD"],
  [/(^|[^\p{L}])(silver|chandi|chaandi|चांदी|चाँदी|सिल्वर)(?=$|[^\p{L}])/giu, "XAGUSD"],
  [/(^|[^\p{L}])(pound|cable|पाउंड|केबल)(?=$|[^\p{L}])/giu, "GBPUSD"],
  [/(^|[^\p{L}])(euro|fiber|यूरो)(?=$|[^\p{L}])/giu, "EURUSD"],
  [/(^|[^\p{L}])(yen|येन)(?=$|[^\p{L}])/giu, "USDJPY"],
  [/(^|[^\p{L}])(bitcoin|बिटकॉइन)(?=$|[^\p{L}])/giu, "BTCUSD"],
];
// "g b p u s d", "GBP USD", "GBP/USD", "gbp-usd" -> "GBPUSD"
const spelled = (c: string) => c.split("").join("[\\s.]?");
const CODE_RX = "(" + CUR.map(spelled).join("|") + ")";
const PAIR_RX = new RegExp("(^|[^A-Za-z])" + CODE_RX + "[\\s/\\-.]*" + CODE_RX + "(?=$|[^A-Za-z])", "gi");
// Aksar ulat-pulat sune jaane wale (EUR <-> GBP): client sirf ek trade karta ho to wahi
const CONFUSE: Record<string, string> = { EUR: "GBP", GBP: "EUR" };

export function snapText(text: string, clientSyms: string[]): { text: string; fixed: string[] } {
  const syms = [...new Set(clientSyms.map(symBase).filter(Boolean))];
  if (!syms.length || !text) return { text, fixed: [] };
  const fixed = new Set<string>();
  let t = text;
  for (const [rx, sym] of ALIASES) if (syms.includes(sym)) t = t.replace(rx, (_m, pre) => { fixed.add(sym); return pre + sym; });
  t = t.replace(PAIR_RX, (m, pre, a, b) => {
    const p = (String(a) + String(b)).replace(/[\s.]/g, "").toUpperCase();
    const raw = m.slice(String(pre).length);
    return raw.toUpperCase() === p ? m : pre + p; // pehle se saaf ho to chhodo
  });
  // "GBP UST" (do tukde, pehla currency code) -> "GBPUST" -> neeche ek-akshar sudhaar se GBPUSD
  t = t.replace(/(^|[^A-Za-z])([A-Za-z]{3})[\s/\-.]+([A-Za-z]{3})(?=$|[^A-Za-z])/g, (m, pre, a, b) => {
    const j = (String(a) + String(b)).toUpperCase();
    return CUR.includes(String(a).toUpperCase()) && syms.some((s) => lev(j, s) <= 1) ? pre + j : m;
  });
  t = t.replace(/[A-Za-z]{5,7}/g, (w) => {
    const u = w.toUpperCase();
    if (syms.includes(u)) return u === w ? w : u;
    const isPair = u.length === 6 && CUR.includes(u.slice(0, 3)) && CUR.includes(u.slice(3));
    if (isPair) {
      // Asli pair naam par client ka nahi: sirf EUR/GBP ulat-pulat aur client ka ek hi aisa pair ho
      const alt = CONFUSE[u.slice(0, 3)] ? CONFUSE[u.slice(0, 3)] + u.slice(3) : "";
      if (alt && syms.includes(alt) && !syms.includes(u)) { fixed.add(alt); return alt; }
      return w;
    }
    // Ek akshar ka farq (GBPUST -> GBPUSD) — sirf ek hi pair se mile tab
    const near = syms.filter((s) => s.length >= 5 && lev(u, s) === 1);
    if (near.length === 1 && /USD|EUR|GBP|JPY|XAU|XAG|AUD|NZD|CAD|CHF|BTC/.test(u.slice(0, 3) + u.slice(-3))) { fixed.add(near[0]); return near[0]; }
    return w;
  });
  // Spelled/split se bana pair agar client ka hai to "samjha" mein bolne layak — par sirf jab kuch badla ho
  for (const s of syms) if (t.includes(s) && !text.toUpperCase().replace(/[^A-Z]/g, "").includes(s)) fixed.add(s);
  return { text: t, fixed: [...fixed] };
}

/** Whisper ko pehle se bata do kaun se naam aayenge (sunne mein galti kam) */
export function whisperHint(syms: string[], eas: string[]): string {
  const s = [...new Set(syms.map(symBase))].slice(0, 12).join(", ");
  const e = eas.slice(0, 8).join(", ");
  return ("Naina. " + (s ? "Pairs: " + s + ". " : "") + (e ? "EA: " + e + "." : "")).slice(0, 220);
}
