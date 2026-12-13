// v52: Naina bolkar client ki apni settings badalti hai — kya badla, pehle kya tha, ab kya, aur ASAR kya hoga.
// Misal: "Naina floating ki had 300 kar do" -> "Ho gaya: Floating ki had −200 se −300 ki. Asar: ab floating −300 se neeche jaaye tab alert aayega."

export type SKind = "bool" | "num" | "limit" | "rate";
export interface SDef {
  key: string; name: string; kind: SKind; feat?: string; malik?: boolean;
  unit?: string; min?: number; max?: number;
  on?: string; off?: string; // bool ka asar
  impact?: (v: number) => string; // num ka asar
}

export const SETTING_DEFS: SDef[] = [
  { key: "alertTradeOpen", name: "Trade lagne ka alert", kind: "bool", feat: "a_open", on: "har nayi trade lagne par alert aayega", off: "nayi trade lagne par alert nahi aayega (baaki alert chalte rahenge)" },
  { key: "alertTradeClose", name: "Trade katne ka alert (partial close bhi)", kind: "bool", feat: "a_close", on: "trade katne aur partial close par alert aayega", off: "trade katne ya partial close par alert nahi aayega" },
  { key: "alertCycle", name: "Cycle band hone ka alert", kind: "bool", feat: "a_cycle", on: "har cycle band hone par step, samay aur munafa ke saath alert aayega", off: "cycle band hone par alert nahi aayega" },
  { key: "alertError", name: "Error ka alert", kind: "bool", feat: "a_error", on: "MT5 / EA ki galti par turant alert aayega", off: "MT5 / EA ki galti par alert nahi aayega — galti chhoot sakti hai" },
  { key: "alertFloat", name: "Floating had ka alert", kind: "bool", feat: "a_float", on: "floating had paar hone par alert aayega", off: "floating kitna bhi gire, had wala alert nahi aayega" },
  { key: "alertMt5", name: "MT5 band / data ruka alert", kind: "bool", feat: "a_mt5", on: "MT5, Reporter ya judaav band hone par alert aayega", off: "MT5 ya Reporter band hone par pata nahi chalega — khatarnak" },
  { key: "alertKeyword", name: "Log ke khaas shabd ka alert", kind: "bool", feat: "a_keyword", on: "log mein khaas shabd aane par alert aayega", off: "log ke khaas shabd par alert nahi aayega" },
  { key: "alertStopout", name: "Stop-out paas aane ka alert", kind: "bool", feat: "a_stopout", on: "stop-out paas aate hi chetavni milegi", off: "stop-out paas aane par chetavni nahi milegi — bahut khatarnak" },
  { key: "alertNewsRisk", name: "Badi news se pehle khatre ka alert", kind: "bool", feat: "a_news", on: "badi news se pehle khuli trades ka khatra bataya jayega", off: "badi news se pehle chetavni nahi milegi" },
  { key: "alertEaUnusual", name: "EA ke anokhe bartaav ka alert", kind: "bool", feat: "a_eaunusual", on: "EA aam se alag chale (zyada step / lamba samay / chup) to alert aayega", off: "EA ke anokhe bartaav par alert nahi aayega — bot ki galti der se pata chalegi" },
  { key: "alertSetDiff", name: "Settings ke farq ka alert", kind: "bool", feat: "a_setdiff", on: "ek hi EA ki settings alag-alag accounts mein alag hon to alert aayega", off: "settings ke farq par alert nahi aayega" },
  { key: "alertHealth", name: "Sehat laal hone ka alert", kind: "bool", feat: "a_health", on: "account ki sehat 40 se neeche jaate hi alert aayega", off: "sehat girne par alert nahi aayega" },
  { key: "voiceLock", name: "Awaaz-lock", kind: "bool", feat: "n_voiceid", malik: true, on: "main sirf malik aur jinhe ijazat di unse baat karungi", off: "main har awaaz se baat karungi" },
  { key: "floatLimit", name: "Floating ki had", kind: "limit", feat: "a_float", impact: (v) => `ab floating ${fmt(v)} se neeche jaaye tab alert aayega` },
  { key: "silentMin", name: "Data ruka alert ka samay", kind: "num", feat: "a_mt5", unit: "minute", min: 1, max: 1440, impact: (v) => `Reporter / data ${v} minute ruka rahe tab alert aayega` },
  { key: "logSilenceMin", name: "Log khamosh alert ka samay", kind: "num", feat: "a_mt5", unit: "minute", min: 0, max: 10080, impact: (v) => (v === 0 ? "log khamosh wala alert band" : `EA ke log mein ${v} minute nayi line na aaye tab alert aayega`) },
  { key: "errRepeatSec", name: "Ek hi error dobara batane ka samay", kind: "num", feat: "a_error", unit: "second", min: 0, max: 86400, impact: (v) => `ek hi error baar-baar aaye to ${v} second mein ek baar bataungi` },
  { key: "burstGroup", name: "Ek saath kitni trade par ek hi alert", kind: "num", unit: "trade", min: 1, max: 1000, impact: (v) => `${v} se zyada trade ek saath lagi/kati to alag-alag nahi, ek hi alert` },
  { key: "voiceRate", name: "Bolne ki raftaar", kind: "rate", impact: (v) => `ab main ${rateWord(v)} bolungi — har device par aur seedhi baat mein bhi` },
];

export function fmt(v: number): string { return (v < 0 ? "−" : "") + Math.abs(Math.round(v * 100) / 100); }
export function rateWord(v: number): string { return v <= 0.72 ? "bahut dheere" : v <= 0.92 ? "aaram se, thoda dheere" : v <= 1.08 ? "normal raftaar se" : "thoda tez"; }

export interface SetCmd { key: string; value?: string; account?: string }

const ON_RX = /\b(chalu|on|shuru|laga|lagao|wapas|enable|start|activate|kholo|de do|bhejo)\b/;
const OFF_RX = /\b(band|off|hata|hatao|bund|disable|stop|mat|roko|nahi chahiye|na bhejo|bandh)\b/;

/** Chalu ya band? Aakhri hukm wala shabd maano ("trade band hone ka alert chalu karo" = chalu; "band hone" hukm nahi) */
export function opOf(q: string): "on" | "off" | "" {
  const clean = q.replace(/\bband\s+(ho\w*|hui|hua|hue)\b/g, " ")
    .replace(/\b(mat|na|nahi|nahin|naa)\s+(bhejo|bhejna|bolo|bolna|batao|batana|do|dena|chahiye|lagao)\b/g, " band "); // "mat bhejo" = band
  let best = -1, op: "on" | "off" | "" = "";
  for (const [rx, o] of [[ON_RX, "on"], [OFF_RX, "off"]] as Array<[RegExp, "on" | "off"]>) {
    const g = new RegExp(rx.source, "g"); let m: RegExpExecArray | null;
    while ((m = g.exec(clean))) if (m.index > best) { best = m.index; op = o; }
  }
  return op;
}

/** Bolchaal se setting ka hukm pehchaano (Gemini ke bina). q: " chhote akshar, saaf " */
export function parseSettingCmd(q: string, accNames: Array<{ id: string; name: string; login: string }>, raw = ""): SetCmd | null {
  const has = (rx: RegExp) => rx.test(q);
  // Sawal hai, hukm nahi ("floating ki had 200 hai kya?") -> kuch mat badlo
  const ask = has(/\b(kya|kitni|kitna|kitne|kyun|kyon|kab|kaun|kaunsa|kaise|kahan)\b/);
  const order = has(/\b(karo|kar do|kardo|kar dijiye|kijiye|rakho|rakh do|badlo|badal do|set|lagao|hatao|bolo|boliye|bol sakti|sakti ho|sakti hain|do)\b/);
  // v54: settings poochhi — sirf batao, badlo kuch nahi
  if (ask && !order) {
    // v66: "GoldGrid ki setting behtar kaise karun" = EA ki setting par salah (Gemini), Naina ki apni settings nahi
    if (has(/\b(setting|settings|seting|settin)\b/) && !has(/\b(behtar|better|sudhar\w*|improve|salah|ea|expert|bot|set ?file|preset|input|inputs|lot|grid|optimi\w*)\b/)) return { key: "show", value: has(/\balert\b/) ? "alert" : has(/\b(had|limit)\b/) ? "had" : "all" };
    if (has(/\balert\w*\b/) && has(/\b(chalu|band|on|off|kaun|kaunse|kaun se)\b/)) return { key: "show", value: "alert" };
    if (has(/\b(floating|float)\b/) && has(/\b(had|limit|seema)\b/)) return { key: "show", value: "had" };
    if (has(/\b(raftaar|speed)\b/)) return { key: "show", value: "raftaar" };
    if (has(/\b(khaas shabd|keyword)\b/)) return { key: "show", value: "shabd" };
    return null;
  }
  const src0 = " " + (raw || q).replace(/[^\p{L}\p{M}\p{N}\s.\-]/gu, " ").replace(/\s+/g, " ").trim() + " ";
  // v54: is device ki alert awaaz (kaun si awaaz) — "awaaz band" (meeting) se alag
  if (has(/\b(awaaz|aawaz|awaz|voice)\b/) && !has(/\block\b/)) {
    if (has(/\b(apne aap wali|apne aap|default|pehle wali|pahle wali|purani)\b/) && has(/\b(karo|kar do|rakho|lagao|badlo|badal do)\b/)) return { key: "alertVoice", value: "auto" };
    if (has(/\b(badlo|badal do|badal dijiye|doosri|dusri|agli|nayi|change)\b/) && !has(/\b(dheere|tez|raftaar|speed)\b/)) {
      // kisi ki awaaz-pehchaan nahi — "Rahul ki awaaz bhool jao" neeche
      if (!has(/\b(bhool|bhul|mita|pehchaan)\b/)) return { key: "alertVoice", value: "next" };
    }
  }
  // v54: awaaz-pehchaan list se kisi ko hatana (naam asli akshar mein)
  {
    const m = src0.match(/(?:^|\s)(?:list se\s+)?([\p{L}][\p{L}\p{M}]*(?:\s[\p{L}][\p{L}\p{M}]*)?)\s+(?:ki|ka|ko)\s+(?:awaaz|aawaz|awaz|aawaaz|pehchaan|pahchaan)\s*(?:ko\s+)?(?:bhool jao|bhul jao|bhool jaao|hata do|hatao|mita do|mitao|delete karo)(?=\s|$)/iu);
    if (m) {
      const nm = m[1].trim();
      return { key: "speakerRemove", value: /^(meri|mera|unki|iski|uski|inki|sabki|sab)$/i.test(nm) ? "" : nm };
    }
  }
  // v54: mic se sunna (sirf is device par)
  if (has(/\b(mic|maik|mike|sunna|sunte raho|sunti raho|suno)\b/) && !has(/\b(alert|khabar|news)\b/)) {
    if (has(/\bmat suno\b/) || (has(/\b(mic|maik|mike|sunna)\b/) && opOf(q) === "off")) return { key: "listen", value: "off" };
    if (has(/\b(mic|maik|mike|sunna)\b/) && opOf(q) === "on") return { key: "listen", value: "on" };
  }
  // Bolne ki raftaar
  if (has(/\b(bolo|bol|boliye|bolna|bolti|baat|raftaar|speed|awaaz)\b/) && !has(/\balert\b/)) {
    if (has(/\b(normal|pehle jaisa|pahle jaisa|theek raftaar|default)\b/) && has(/\b(raftaar|speed|bolo|bolna)\b/)) return { key: "voiceRate", value: "normal" };
    if (has(/\b(dheere|dhire|dheeme|aahista|ahista|slow|aaram se|thoda ruk)\b/)) return { key: "voiceRate", value: "dheere" };
    if (has(/\b(tez|jaldi|fast|speed badhao|raftaar badhao)\b/)) return { key: "voiceRate", value: "tez" };
  }
  // Device ka alert mode (sirf is phone/computer par)
  if (has(/\b(meeting mode|sirf notification|alert mat bolo|alert bolna band|awaaz band karo)\b/)) return { key: "mode", value: "notify" };
  if (has(/\b(alert bolo|alert bolna chalu|awaaz mode|awaaz chalu karo)\b/)) return { key: "mode", value: "voice" };
  // Account / EA ka naam
  const src = " " + (raw || q).replace(/[^\p{L}\p{M}\p{N}\s.\-]/gu, " ").replace(/\s+/g, " ").trim() + " "; // naam asli akshar mein
  let m = src.match(/(?:^|\s)(?:account|khata|khaata|login)\s*(\d{3,})\s*(?:ka|ki|ko)?\s*naam\s+(.+?)\s*(?:rakho|rakh do|kar do|karo|kardo|rakhiye)(?=\s|$)/i);
  if (m) return { key: "accountName", account: m[1], value: m[2] };
  m = src.match(/(?:^|\s)magic\s*(?:number)?\s*(\d+)\s*(?:ka|ki|ko)?\s*naam\s+(.+?)\s*(?:rakho|rakh do|kar do|karo|kardo|rakhiye)(?=\s|$)/i);
  if (m) return { key: "magicName", account: m[1], value: m[2] };
  // v54: naam hatana
  m = src.match(/(?:^|\s)(?:account|khata|khaata|login)\s*(\d{3,})\s*(?:ka|ki|ko)?\s*naam\s*(?:hatao|hata do|mita do|mitao|delete karo)(?=\s|$)/i);
  if (m) return { key: "accountNameRemove", account: m[1] };
  m = src.match(/(?:^|\s)magic\s*(?:number)?\s*(\d+)\s*(?:ka|ki|ko)?\s*naam\s*(?:hatao|hata do|mita do|mitao|delete karo)(?=\s|$)/i);
  if (m) return { key: "magicNameRemove", account: m[1] };
  // v54: log ke khaas shabd jodna / hatana ("NEW CYCLE" shabd jodo)
  m = src.match(/(?:^|\s)(?:khaas\s+)?(?:shabd|keyword)\s+(.+?)\s+(jodo|jod do|add karo|daalo|daal do|hatao|hata do|nikalo|nikaal do)(?=\s|$)/i)
    || src.match(/(?:^|\s)(?:log\s+(?:mein|me)\s+)?(.+?)\s+(?:wala\s+|ka\s+)?(?:khaas\s+)?(?:shabd|keyword)\s+(jodo|jod do|add karo|daalo|daal do|hatao|hata do|nikalo|nikaal do)(?=\s|$)/i);
  if (m && m[1].trim() && !/^(khaas|ye|yeh|is|ek)$/i.test(m[1].trim())) return { key: /^(hatao|hata do|nikalo|nikaal do)$/i.test(m[2]) ? "keywordRemove" : "keywordAdd", value: m[1].trim().replace(/^(log\s+(mein|me)\s+)/i, "") };
  const op = opOf(q);
  const num = (q.match(/(\d+(?:\.\d+)?)/) || [])[1];
  // v54: ek account ki alag had hatana (sab wali had lage)
  if (has(/\b(had|limit|seema)\b/) && has(/\b(alag|apni|khud ki)\b/) && has(/\b(hatao|hata do|mitao|mita do|khatam|nikalo)\b/)) {
    const acc = accNames.find((a) => (a.name && q.includes(" " + a.name.toLowerCase() + " ")) || (a.login && q.includes(" " + a.login + " ")));
    return { key: "floatLimitReset", account: acc ? acc.id : (num || undefined) };
  }
  // Floating ki had (number ke saath)
  if (has(/\b(floating|float)\b/) && has(/\b(had|limit|seema)\b/) && num) {
    const acc = accNames.find((a) => (a.name && q.includes(" " + a.name.toLowerCase() + " ")) || (a.login && q.includes(" " + a.login + " ")));
    return { key: "floatLimit", value: num, account: acc ? acc.id : undefined };
  }
  // Samay wali settings
  if (num && has(/\b(minute|min|minat)\b/) && has(/\b(data ruk|data na|reporter band|line kat)/)) return { key: "silentMin", value: num };
  if (num && has(/\b(minute|min|minat)\b/) && has(/\blog\b/) && has(/\b(khamosh|chup|nayi line|silence)\b/)) return { key: "logSilenceMin", value: num };
  // v54: ek hi error kitni der mein dobara / ek saath kitni trade par ek alert
  if (num && has(/\b(error|galti)\b/) && has(/\b(second|sec|minute|min|minat)\b/) && has(/\b(ek baar|dobara|baar baar|repeat)\b/))
    return { key: "errRepeatSec", value: String(Math.round(Number(num) * (has(/\b(minute|min|minat)\b/) ? 60 : 1))) };
  if (num && has(/\b(ek saath|ek sath|ekathe|ikatthe)\b/) && has(/\btrade\w*\b/) && has(/\balert\b/)) return { key: "burstGroup", value: num };
  // Awaaz-lock
  if (has(/\b(awaaz|voice)\s*lock\b/) && op) return { key: "voiceLock", value: op };
  // Alert chalu / band
  if (has(/\b(alert|alerts|chetavni|notification)\b/) && op) {
    const subj: Array<[RegExp, string]> = [
      [/\b(cycle)\b/, "alertCycle"],
      [/\b(stop ?out)\b/, "alertStopout"],
      [/\b(news|khabar)\b/, "alertNewsRisk"],
      [/\b(anokh\w*|ajeeb|unusual)\b/, "alertEaUnusual"],
      [/\b(farq|setting)\b/, "alertSetDiff"],
      [/\b(sehat|health)\b/, "alertHealth"],
      [/\b(error|galti|galtiyan)\b/, "alertError"],
      [/\b(floating|float)\b/, "alertFloat"],
      [/\b(mt5|data ruk\w*|reporter)\b/, "alertMt5"],
      [/\b(shabd|keyword)\b/, "alertKeyword"],
      [/\b(kat\w*|close|partial|band hon\w*|band hui|band hua)\b/, "alertTradeClose"],
      [/\b(lag\w*|khul\w*|open|nayi trade)\b/, "alertTradeOpen"],
    ];
    if (has(/\b(sare|saare|sab|sabhi|all)\b/)) return { key: "allAlerts", value: op };
    for (const [rx, k] of subj) if (rx.test(q)) return { key: k, value: op };
  }
  return null;
}
