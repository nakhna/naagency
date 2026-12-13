// Naina — baat-cheet ki bhasha: pehchaan, lock aur poochh kar switch
// Version 6
//
// Qaida (user ka tay kiya hua):
//  * Shuruaat Hindi se. Ek baar jo bhasha lock hui, Naina usi mein baat karti hai.
//  * Client kisi aur bhasha mein bole/likhe to Naina seedha nahi badalti — pehle usi nayi bhasha mein
//    poochhti hai "kya aap <bhasha> mein baat karenge?". Haan = switch + lock, Nahi = purani hi chalti hai.
//  * Jawab hamesha poora EK hi bhasha mein (aadhi Hindi aadhi Punjabi kabhi nahi).

export interface LangInfo {
  code: string; // "hi", "pa", ...
  name: string; // English naam (AI ke liye)
  native: string; // apni lipi mein naam
  bcp47: string; // awaaz ke liye, jaise "hi-IN"
  ask: string; // "kya aap <bhasha> mein baat karenge?" — usi bhasha mein
  listen: string; // sirf "Naina" bola to: "Ji, boliye" — usi bhasha mein
  yes: string[];
  no: string[];
}

export const LANGS: Record<string, LangInfo> = {
  hi: { code: "hi", name: "Hindi", native: "हिन्दी", bcp47: "hi-IN", ask: "क्या आप हिंदी में बात करेंगे?", listen: "जी, बोलिए।",
    yes: ["हाँ", "हां", "हा", "जी", "जी हाँ", "हाँ जी", "ठीक", "ठीक है", "बिल्कुल", "haan", "han", "ha", "haa", "ji", "haanji", "theek", "thik", "bilkul", "yes", "ok", "okay"],
    no: ["नहीं", "नही", "ना", "जी नहीं", "nahi", "nahin", "nai", "na", "no"] },
  pa: { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ", bcp47: "pa-IN", ask: "ਕੀ ਤੁਸੀਂ ਪੰਜਾਬੀ ਵਿੱਚ ਗੱਲ ਕਰੋਗੇ?", listen: "ਜੀ, ਦੱਸੋ।",
    yes: ["ਹਾਂ", "ਹਾਂਜੀ", "ਹਾਂ ਜੀ", "ਜੀ", "ਠੀਕ", "ਠੀਕ ਹੈ", "haanji", "haan", "ji", "yes", "ok"],
    no: ["ਨਹੀਂ", "ਨਹੀ", "ਨਾ", "nahi", "na", "no"] },
  kn: { code: "kn", name: "Kannada", native: "ಕನ್ನಡ", bcp47: "kn-IN", ask: "ನೀವು ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡುತ್ತೀರಾ?", listen: "ಹೇಳಿ, ಕೇಳುತ್ತಿದ್ದೇನೆ।",
    yes: ["ಹೌದು", "ಹೂಂ", "ಹು", "ಸರಿ", "ಆಯ್ತು", "haudu", "hoon", "sari", "aytu", "yes", "ok"],
    no: ["ಇಲ್ಲ", "ಬೇಡ", "illa", "beda", "no"] },
  ta: { code: "ta", name: "Tamil", native: "தமிழ்", bcp47: "ta-IN", ask: "நீங்கள் தமிழில் பேசுவீர்களா?", listen: "சொல்லுங்கள்.",
    yes: ["ஆம்", "ஆமா", "சரி", "aam", "aama", "sari", "yes", "ok"], no: ["இல்லை", "வேண்டாம்", "illai", "vendam", "no"] },
  te: { code: "te", name: "Telugu", native: "తెలుగు", bcp47: "te-IN", ask: "మీరు తెలుగులో మాట్లాడతారా?", listen: "చెప్పండి.",
    yes: ["అవును", "సరే", "ఔను", "avunu", "sare", "yes", "ok"], no: ["కాదు", "వద్దు", "లేదు", "kaadu", "vaddu", "no"] },
  mr: { code: "mr", name: "Marathi", native: "मराठी", bcp47: "mr-IN", ask: "तुम्ही मराठीत बोलणार का?", listen: "बोला, ऐकते आहे.",
    yes: ["हो", "होय", "हो ना", "ठीक", "ho", "hoy", "yes", "ok"], no: ["नाही", "नको", "nahi", "nako", "no"] },
  gu: { code: "gu", name: "Gujarati", native: "ગુજરાતી", bcp47: "gu-IN", ask: "શું તમે ગુજરાતીમાં વાત કરશો?", listen: "બોલો, સાંભળું છું.",
    yes: ["હા", "હાં", "હાજી", "ha", "haji", "yes", "ok"], no: ["ના", "નહીં", "na", "no"] },
  bn: { code: "bn", name: "Bengali", native: "বাংলা", bcp47: "bn-IN", ask: "আপনি কি বাংলায় কথা বলবেন?", listen: "বলুন, শুনছি।",
    yes: ["হ্যাঁ", "হাঁ", "হ্যা", "ঠিক আছে", "hyan", "ha", "yes", "ok"], no: ["না", "না না", "na", "no"] },
  ml: { code: "ml", name: "Malayalam", native: "മലയാളം", bcp47: "ml-IN", ask: "നിങ്ങൾ മലയാളത്തിൽ സംസാരിക്കുമോ?", listen: "പറയൂ, കേൾക്കുന്നു.",
    yes: ["അതെ", "ശരി", "ഉവ്വ്", "athe", "shari", "yes", "ok"], no: ["ഇല്ല", "വേണ്ട", "illa", "venda", "no"] },
  or: { code: "or", name: "Odia", native: "ଓଡ଼ିଆ", bcp47: "or-IN", ask: "ଆପଣ ଓଡ଼ିଆରେ କଥା ହେବେ କି?", listen: "କୁହନ୍ତୁ।",
    yes: ["ହଁ", "ହଁ ଜୀ", "ଠିକ", "han", "yes", "ok"], no: ["ନା", "ନାହିଁ", "na", "no"] },
  en: { code: "en", name: "English", native: "English", bcp47: "en-IN", ask: "Would you like to talk in English?", listen: "Yes, tell me.",
    yes: ["yes", "yeah", "yep", "sure", "ok", "okay", "of course", "haan"], no: ["no", "nope", "not now"] },
};

export const DEFAULT_LANG = "hi";

/** Lipi (script) se bhasha — likhe hue text ke liye pakka tareeqa */
const SCRIPTS: Array<[RegExp, string]> = [
  [/[਀-੿]/g, "pa"], // Gurmukhi
  [/[ಀ-೿]/g, "kn"],
  [/[஀-௿]/g, "ta"],
  [/[ఀ-౿]/g, "te"],
  [/[઀-૿]/g, "gu"],
  [/[ঀ-৿]/g, "bn"],
  [/[ഀ-ൿ]/g, "ml"],
  [/[଀-୿]/g, "or"],
  [/[ऀ-ॿ]/g, "deva"], // Hindi ya Marathi
  [/[؀-ۿ]/g, "arab"], // Urdu lipi — Hindustani, Hindi maano
  [/[A-Za-z]/g, "latin"],
];

const MARATHI_HINT = /(आहे|आहेत|नाही|काय|मला|तुम्ही|आम्ही|होते|झाले|करतो|करते|पाहिजे|ला\b|च्या|मध्ये)/;
const EN_WORDS = new Set("the is are was what how why when where who which my your our this that today yesterday please show tell me give can could would should i you we they it of in on for to and or not with about trade trades profit loss report account".split(" "));
const HINGLISH_WORDS = new Set("hai hain tha thi kya kyu kyun kaise kab kahan kitna kitni kitne aaj kal mera meri mere mujhe aap aapka batao bata dikhao do de karo kar raha rahi ka ki ke ko se me mein par nahi nahin haan ji ab abhi kuch sab wala wali hua hui gaya gayi bhai yaar thoda zyada kam".split(" "));

export interface Detected {
  lang: string | null; // null = saaf nahi (chhoti/milti-julti baat)
}

/** Likhe hue text ki bhasha. Chhoti ya saaf na ho to null (tab locked bhasha hi chalti hai). */
export function detectTextLang(text: string): Detected {
  const t = text.trim();
  if (!t) return { lang: null };
  const counts: Record<string, number> = {};
  for (const [re, code] of SCRIPTS) {
    const m = t.match(re);
    if (m) counts[code] = (counts[code] || 0) + m.length;
  }
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  if (!top) return { lang: null };
  const [script] = top;
  if (script === "deva") return { lang: MARATHI_HINT.test(t) ? "mr" : "hi" };
  if (script === "arab") return { lang: "hi" };
  if (script !== "latin") return { lang: script };
  // Roman lipi: English ya Roman Hindi (Hinglish)?
  const words = t.toLowerCase().replace(/[^a-z\s']/g, " ").split(/\s+/).filter(Boolean);
  if (words.length < 3) return { lang: null };
  let en = 0, hi = 0;
  for (const w of words) {
    if (EN_WORDS.has(w)) en++;
    if (HINGLISH_WORDS.has(w)) hi++;
  }
  if (hi > en) return { lang: "hi" };
  if (en >= 2 && en > hi) return { lang: "en" };
  return { lang: null };
}

/** Whisper ki pehchaani bhasha ko hamari list par laao. Whisper aksar Hindi ko "ur" (Urdu) kehta hai. */
export function normalizeSpeechLang(code: string | undefined, transcript: string): string | null {
  if (!code) return detectTextLang(transcript).lang;
  let c = code.toLowerCase().slice(0, 2);
  if (c === "ur" || c === "ne") c = "hi";
  if (c === "hi" || c === "mr") {
    const byText = detectTextLang(transcript).lang;
    if (byText === "mr" || byText === "hi") c = byText;
  }
  if (LANGS[c]) {
    // Bahut chhoti baat (1–2 shabd) par bharosa kam — saaf nahi maano
    const words = transcript.trim().split(/\s+/).filter(Boolean).length;
    return words <= 2 ? null : c;
  }
  return detectTextLang(transcript).lang;
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[!?.,।॥"'’`~\-_*()[\]{}]/g, " ").replace(/\s+/g, " ").trim();
}

/** Switch wale sawal ka jawab: "yes" / "no" / null (saaf nahi) */
export function yesNo(text: string, langs: string[]): "yes" | "no" | null {
  const t = norm(text);
  if (!t) return null;
  const words = t.split(" ");
  if (words.length > 4) return null; // lambi baat = naya sawal, haan/nahi nahi
  let y = false, n = false;
  for (const code of new Set(langs.concat(["en", "hi"]))) {
    const L = LANGS[code];
    if (!L) continue;
    for (const w of L.no) if (t === norm(w) || words.includes(norm(w)) || t.startsWith(norm(w) + " ")) n = true;
    for (const w of L.yes) if (t === norm(w) || words.includes(norm(w)) || t.startsWith(norm(w) + " ")) y = true;
  }
  if (n) return "no"; // "nahi" pakka "nahi" hai, chahe saath mein "ji" ho
  if (y) return "yes";
  return null;
}

export interface LangState {
  locked: string; // abhi ki bhasha
  pending: null | { lang: string; question: string }; // switch ka sawal poochha gaya, jawab ka intezaar
}

export type LangDecision =
  | { kind: "answer"; lang: string; question: string; state: LangState; note?: string }
  | { kind: "ask"; lang: string; text: string; state: LangState };

/**
 * Har naye user message par faisla: seedha jawab dena hai, ya pehle bhasha badalne ka sawal poochhna hai.
 * detected = is message ki bhasha (null = saaf nahi).
 */
export function decide(state: LangState, message: string, detected: string | null): LangDecision {
  const st: LangState = { locked: LANGS[state.locked] ? state.locked : DEFAULT_LANG, pending: state.pending };

  // 1) Pehle se sawal poochha hua hai — kya yeh uska jawab hai?
  if (st.pending) {
    const p = st.pending;
    const yn = yesNo(message, [p.lang, st.locked]);
    if (yn === "yes") {
      return { kind: "answer", lang: p.lang, question: p.question, state: { locked: p.lang, pending: null }, note: "switched" };
    }
    if (yn === "no") {
      return { kind: "answer", lang: st.locked, question: p.question, state: { locked: st.locked, pending: null }, note: "kept" };
    }
    // Saaf haan/nahi nahi — agar phir usi nayi bhasha mein bola to use "haan" maano (client usi bhasha mein chal raha hai)
    if (detected && detected === p.lang) {
      return { kind: "answer", lang: p.lang, question: message, state: { locked: p.lang, pending: null }, note: "switched" };
    }
    // Warna sawal chhod kar is naye message ko aam tareeqe se dekho
    st.pending = null;
  }

  // 2) Aam message
  if (!detected || detected === st.locked) {
    return { kind: "answer", lang: st.locked, question: message, state: { locked: st.locked, pending: null } };
  }
  const L = LANGS[detected];
  if (!L) return { kind: "answer", lang: st.locked, question: message, state: { locked: st.locked, pending: null } };
  return { kind: "ask", lang: detected, text: L.ask, state: { locked: st.locked, pending: { lang: detected, question: message } } };
}

/** "Naina" naam har lipi mein (Whisper kisi bhi lipi mein likh sakta hai) */
const WAKE = /^[\s,.!?।"'-]*(?:(?:hi|hey|hello|ok|okay|हाय|हेलो|ओके)[\s,.!?।-]+)?(?:naina|nayna|nainaa|naena|nena|neena|नैनाँ|नैनां|नैना|नयना|नायना|नाइना|नेना|नइना|नीना|नैणा|ਨੈਣਾ|ਨੈਨਾ|ನೈನಾ|நைனா|నైనా|નૈના|নয়না|নৈনা|നൈന|ନୈନା|نینا|نائنا)(?:[\s,]*(?:ji|जी|ਜੀ))?[\s,.!?।"'-]*/i;
const WAKE_ANY = /(naina|nayna|nainaa|naena|nena|neena|नैनाँ|नैनां|नैना|नयना|नायना|नाइना|नेना|नइना|नीना|नैणा|ਨੈਣਾ|ਨੈਨਾ|ನೈನಾ|நைனா|నైనా|નૈના|নয়না|নৈনা|നൈന|ନୈନା|نینا)/i;

/** Baat ke shuru se naam hatao. Naam beech mein ho to wahan se bhi. hadName = naam mila ya nahi */
export function stripWake(text: string): { rest: string; hadName: boolean } {
  const m = text.match(WAKE);
  if (m) return { rest: text.slice(m[0].length).trim(), hadName: true };
  if (WAKE_ANY.test(text)) return { rest: text.replace(WAKE_ANY, " ").replace(/\s+/g, " ").replace(/^[\s,.!?।]+/, "").trim(), hadName: true };
  return { rest: text.trim(), hadName: false };
}

/** Whisper khamoshi ya shor par kabhi kabhi aise jumle bana deta hai — inhe baat mat maano */
const JUNK = [/^thank(s| you)[.! ]*$/i, /thanks for watching/i, /subtitles? by/i, /^(you|bye)[.! ]*$/i, /^[.\s…,!?-]*$/, /^(music|applause)$/i, /^\[.*\]$/, /^शुक्रिया[।. ]*$/, /^धन्यवाद[।. ]*$/, /amara\.org/i];
export function isJunkTranscript(text: string): boolean {
  const t = text.trim();
  if (t.length < 2) return true;
  return JUNK.some((re) => re.test(t));
}
