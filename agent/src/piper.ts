// v66: laptop ki apni ladki wali awaaz (Piper) — kaunsi bhasha, download ka hukm aur uske jawab.
// Awaaz browser mein banti hai (public/piper.js); server sirf hukm pehchaanta hai aur jawab likhta hai.

/** In bhashaon ki laptop par ladki ki awaaz hai (Piper). Baaki (pa, or, mr, bn) = Gemini ki "Kore" awaaz. */
export const PIPER_LANGS = ["hi", "en", "te", "ml", "gu", "kn", "ta"] as const;
export const KORE_LANGS = ["pa", "or", "mr", "bn"] as const;
export type PiperLang = (typeof PIPER_LANGS)[number];

export const LANG_NAME_NATIVE: Record<string, string> = {
  hi: "हिन्दी", en: "English", te: "తెలుగు", ml: "മലയാളം", gu: "ગુજરાતી", kn: "ಕನ್ನಡ", ta: "தமிழ்",
  pa: "ਪੰਜਾਬੀ", or: "ଓଡ଼ିଆ", mr: "मराठी", bn: "বাংলা",
};
const LANG_NAME_ROMAN: Record<string, string> = {
  hi: "Hindi", en: "English", te: "Telugu", ml: "Malayalam", gu: "Gujarati", kn: "Kannada", ta: "Tamil",
  pa: "Punjabi", or: "Odia", mr: "Marathi", bn: "Bengali",
};

// Bhasha ke naam (roman + apni lipi + Devanagari mein)
const NAMES: Array<[string, RegExp]> = [
  ["ta", /\b(tamil)\b|தமிழ்|तमिल/i],
  ["te", /\b(telugu)\b|తెలుగు|तेलुगु/i],
  ["ml", /\b(malayalam)\b|മലയാളം|मलयालम/i],
  ["gu", /\b(gujarati|gujrati)\b|ગુજરાતી|गुजराती/i],
  ["kn", /\b(kannada|kanada)\b|ಕನ್ನಡ|कन्नड़|कन्नड/i],
  ["pa", /\b(punjabi|panjabi)\b|ਪੰਜਾਬੀ|पंजाबी/i],
  ["or", /\b(odia|oriya)\b|ଓଡ଼ିଆ|ओड़िया|उड़िया/i],
  ["mr", /\b(marathi)\b|मराठी/i],
  ["bn", /\b(bengali|bangla)\b|বাংলা|बंगाली|बांग्ला/i],
  ["hi", /\b(hindi)\b|हिन्दी|हिंदी/i],
  ["en", /\b(english|angrezi)\b|अंग्रेज़ी|अंग्रेजी|इंग्लिश/i],
];
const DL_RE = /\b(download|daunlod|daunload|dawnload|downlod|install)\w*|डाउनलोड|डाऊनलोड|டவுன்லோட்|டவுன்லோடு|డౌన్‌లోడ్|డౌన్లోడ్|ഡൗൺലോഡ്|ડાઉનલોડ|ಡೌನ್‌ಲೋಡ್|ಡೌನ್ಲೋಡ್/i;
// Ye cheezein download karne ki baat ho to awaaz ka hukm nahi (misal: "hindi mein report download karo")
const NOT_VOICE_RE = /\b(report|file|files|pdf|excel|csv|set|statement|history|chart|app|apk|update|mt5|ea|bot)\b|रिपोर्ट|फ़ाइल|फाइल/i;

/**
 * Kya yeh "awaaz download karo" ka hukm hai?
 * - Bhasha ka naam + "download" -> wahi bhasha
 * - Sirf "download" / "haan kar lo" jab Naina ne abhi (3 min) kisi bhasha ki awaaz ka poochha ho -> wahi bhasha
 */
export function piperAsk(text: string, offer?: { lang: string; ts: number } | null, now = Date.now()): { lang: string } | null {
  const t = String(text || "").trim();
  if (!t || t.length > 140) return null;
  if (NOT_VOICE_RE.test(t)) return null;
  const named = NAMES.find(([, re]) => re.test(t));
  const offerOn = !!offer && now - offer.ts < 180000 && (PIPER_LANGS as readonly string[]).includes(offer.lang);
  if (DL_RE.test(t)) {
    if (named) return { lang: named[0] };
    if (offerOn) return { lang: offer!.lang };
    return null;
  }
  // Naina ne poochha tha — "haan, tum kar lo" / "ok karo"
  if (offerOn && /^(haan|ha|han|ji|ji haan|yes|ok|okay|theek hai|thik hai|haan ji)?[\s,.!]*((tum|aap)\s*)?(khud\s*)?(hi\s*)?(kar|karo|kar do|kar lo|kardo|karlo|do it|please do)[\s.!]*$/i.test(t)) return { lang: offer!.lang };
  return null;
}

const ACK: Record<string, string> = {
  hi: "Theek hai, {L} awaaz download kar rahi hoon. Ho jaate hi bataungi.",
  en: "Okay, I'm downloading the {L} voice. I'll tell you when it's done.",
  ta: "சரி, {L} குரலை download செய்கிறேன். முடிந்ததும் சொல்கிறேன்.",
  te: "సరే, {L} గొంతును download చేస్తున్నాను. అయ్యాక చెబుతాను.",
  ml: "ശരി, {L} ശബ്ദം download ചെയ്യുന്നു. കഴിഞ്ഞാൽ പറയാം.",
  gu: "સારું, {L} અવાજ download કરું છું. થઈ જાય એટલે કહીશ.",
  kn: "ಸರಿ, {L} ಧ್ವನಿಯನ್ನು download ಮಾಡುತ್ತಿದ್ದೇನೆ. ಆದ ಮೇಲೆ ಹೇಳುತ್ತೇನೆ.",
};
const DONE: Record<string, string> = {
  hi: "Awaaz download ho gayi. Ab main is computer ki apni awaaz mein in bhashaon mein bol sakti hoon: {LIST}.",
  en: "The voice is downloaded. I can now speak with this computer's own voice in: {LIST}.",
  ta: "குரல் download ஆனது. இப்போது இந்த கணினியின் சொந்த குரலில் இந்த மொழிகளில் பேச முடியும்: {LIST}.",
  te: "గొంతు download అయింది. ఇప్పుడు ఈ కంప్యూటర్ సొంత గొంతుతో ఈ భాషల్లో మాట్లాడగలను: {LIST}.",
  ml: "ശബ്ദം download ആയി. ഇപ്പോൾ ഈ കമ്പ്യൂട്ടറിന്റെ സ്വന്തം ശബ്ദത്തിൽ ഈ ഭാഷകളിൽ സംസാരിക്കാം: {LIST}.",
  gu: "અવાજ download થઈ ગયો. હવે હું આ કમ્પ્યુટરના પોતાના અવાજમાં આ ભાષાઓમાં બોલી શકું છું: {LIST}.",
  kn: "ಧ್ವನಿ download ಆಯಿತು. ಈಗ ಈ ಕಂಪ್ಯೂಟರ್‌ನ ಸ್ವಂತ ಧ್ವನಿಯಲ್ಲಿ ಈ ಭಾಷೆಗಳಲ್ಲಿ ಮಾತನಾಡಬಲ್ಲೆ: {LIST}.",
};
const OFFER: Record<string, string> = {
  ta: "என் தமிழ் குரல் இந்த கணினியில் இன்னும் இல்லை. Settings-இல் இருந்து download செய்யலாம், அல்லது \"download செய்\" என்று சொல்லுங்கள், நானே செய்கிறேன்.",
  te: "నా తెలుగు గొంతు ఈ కంప్యూటర్‌లో ఇంకా లేదు. Settings నుండి download చేయవచ్చు, లేదా \"download చేయి\" అని చెప్పండి, నేనే చేస్తాను.",
  ml: "എന്റെ മലയാളം ശബ്ദം ഈ കമ്പ്യൂട്ടറിൽ ഇതുവരെ ഇല്ല. Settings-ൽ നിന്ന് download ചെയ്യാം, അല്ലെങ്കിൽ \"download ചെയ്യൂ\" എന്ന് പറയൂ, ഞാൻ തന്നെ ചെയ്യാം.",
  gu: "મારો ગુજરાતી અવાજ આ કમ્પ્યુટરમાં હજી નથી. Settingsમાંથી download કરી શકો છો, અથવા \"download કરી લો\" કહો, હું જાતે કરી લઈશ.",
  kn: "ನನ್ನ ಕನ್ನಡ ಧ್ವನಿ ಈ ಕಂಪ್ಯೂಟರ್‌ನಲ್ಲಿ ಇನ್ನೂ ಇಲ್ಲ. Settings ನಿಂದ download ಮಾಡಬಹುದು, ಅಥವಾ \"download ಮಾಡು\" ಎಂದು ಹೇಳಿ, ನಾನೇ ಮಾಡುತ್ತೇನೆ.",
  hi: "Meri Hindi awaaz is computer par abhi nahi hai. Settings se download kar sakte hain, ya kahiye \"download kar lo\", main khud kar loongi.",
  en: "My English voice isn't on this computer yet. You can download it from Settings, or just say \"download it\" and I'll do it myself.",
};
const FAIL: Record<string, string> = {
  hi: "{L} awaaz abhi download nahi ho paayi. Thodi der baad dobara kahiye, tab tak main online awaaz se bolungi.",
  en: "I couldn't download the {L} voice just now. Please ask again a little later; until then I'll use the online voice.",
};
const KORE_MSG: Record<string, string> = {
  hi: "{L} ke liye laptop par ladki ki awaaz abhi nahi milti, isliye {L} mein main online (Gemini) awaaz se bolti hoon — kuch download karne ki zaroorat nahi.",
  en: "There's no laptop girl voice for {L} yet, so I speak {L} with the online (Gemini) voice. Nothing needs to be downloaded.",
};

function pick(map: Record<string, string>, lang: string): { text: string; lang: string } {
  if (map[lang]) return { text: map[lang], lang };
  return lang === "en" ? { text: map.en || map.hi, lang: "en" } : { text: map.hi, lang: "hi" };
}
/** Download shuru: jawab usi bhasha mein jisme hukm diya (warna Hindi) */
export function piperAck(target: string, replyLang: string): { text: string; lang: string } {
  const p = pick(ACK, replyLang);
  return { text: p.text.replace("{L}", p.lang === "hi" || p.lang === "en" ? LANG_NAME_ROMAN[target] || target : LANG_NAME_NATIVE[target] || target), lang: p.lang };
}
/** Download ho gaya: nayi bhasha mein batao kin bhashaon mein ab bol sakti hai */
export function piperDone(target: string, have: string[]): { text: string; lang: string } {
  const p = pick(DONE, target);
  const list = PIPER_LANGS.filter((l) => have.includes(l)).map((l) => LANG_NAME_NATIVE[l]).join(", ");
  return { text: p.text.replace("{LIST}", list), lang: p.lang };
}
export function piperOffer(lang: string): { text: string; lang: string } | null {
  return OFFER[lang] ? { text: OFFER[lang], lang } : null;
}
export function piperFail(target: string, replyLang: string): { text: string; lang: string } {
  const p = pick(FAIL, replyLang);
  return { text: p.text.replace("{L}", LANG_NAME_ROMAN[target] || target), lang: p.lang };
}
export function piperKore(target: string, replyLang: string): { text: string; lang: string } {
  const p = pick(KORE_MSG, replyLang);
  return { text: p.text.split("{L}").join(LANG_NAME_ROMAN[target] || target), lang: p.lang };
}
export function piperLangOk(l: unknown): l is PiperLang { return typeof l === "string" && (PIPER_LANGS as readonly string[]).includes(l); }
