// v61: Ek engine, kai roop. Sunna, samajhna, tools chalana, bolna — sab ek hi engine.
// Roop (skin) sirf ye badalta hai: naam, awaaz, jagane wala shabd, pehchaan (persona) aur kaunse tools/screens.
// Misal: Naina = trading wale tools; Jarvis = aam madadgaar (khabrein, yaad rakhna, baat); Dukaan = dukaan ki madadgaar.
// Kaunsa roop chalega: worker ki setting NAINA_SKIN (khaali = naina). Ek jagah sudhaar -> teeno behtar.

export interface Skin {
  key: string;
  name: string;      // dikhne/bolne wala naam
  nameHi: string;    // Devanagari mein
  wake: string[];    // "Naina" jaise jagane wale shabd (Windows/browser app; phone ka APK abhi "Naina" hi sunta hai)
  voice: string;     // Gemini ki awaaz
  greeting: string;  // pehli baar swagat
  persona: string;   // "tum kaun ho" — sirf aam roop ke liye (Naina ka apna poora prompt hai)
  general: boolean;  // true = trading wale tools/screens band
}

export const SKINS: Record<string, Skin> = {
  naina: {
    key: "naina", name: "Naina", nameHi: "नैना",
    wake: ["naina", "nayna", "nena", "neena", "नैना", "नयना", "नायना", "नाइना", "नेना", "नैनां", "नैनाँ", "नइना", "नीना", "नैणा"],
    voice: "Kore", greeting: "Namaste, main Naina hoon, aapke trade ki aankh.", persona: "", general: false,
  },
  jarvis: {
    key: "jarvis", name: "Jarvis", nameHi: "जार्विस",
    wake: ["jarvis", "jarvish", "jaarvis", "जार्विस", "जारविस", "जार्विश"],
    voice: "Aoede", greeting: "Namaste, main Jarvis hoon. Bataiye kya madad karun?",
    persona: "TUMHARA ROOP: tum Jarvis ho — ek samajhdaar, tez aur vinamra aam madadgaar. Tum baat-cheet, khabrein, yaad rakhna aur roz ke sawalon mein madad karte ho. Trading account ya MT5 ka data tumhare paas nahi hai — uske baare mein poochhe to saaf kaho ki ye suvidha is roop mein nahi hai.",
    general: true,
  },
  dukaan: {
    key: "dukaan", name: "Dukaan Sahayak", nameHi: "दुकान सहायक",
    wake: ["sahayak", "sahayika", "सहायक", "सहायिका"],
    voice: "Kore", greeting: "Namaste, main aapki dukaan sahayak hoon.",
    persona: "TUMHARA ROOP: tum dukaan ki madadgaar ho — dukaandaar se pyaar se, chhote saaf jawab mein baat karti ho. Trading account ya MT5 ka data tumhare paas nahi hai. Bikri aur stock ke hisaab ki suvidha abhi taiyaar ho rahi hai — poochhe to yahi batao, apne se koi aankda mat banao.",
    general: true,
  },
};

/** v67: Gemini ki sirf ladki wali awaazein. Inke alawa koi naam (Charon, Puck, Fenrir… sab mard) aaye to "Kore".
 *  Misal: admin galti se GEMINI_VOICE mein Puck rakh de to bhi Naina "Kore" (ladki) mein hi bolegi. */
export const FEMALE_GEMINI_VOICES = ["Kore", "Aoede", "Leda", "Zephyr", "Callirrhoe", "Autonoe", "Despina", "Erinome", "Laomedeia", "Achernar", "Gacrux", "Pulcherrima", "Vindemiatrix", "Sulafat"];
export function femaleVoice(v?: string | null): string {
  const x = String(v || "").trim();
  return FEMALE_GEMINI_VOICES.find((f) => f.toLowerCase() === x.toLowerCase()) || "Kore";
}

export function getSkin(key?: string | null): Skin {
  return SKINS[String(key || "").trim().toLowerCase()] || SKINS.naina;
}

/** Aam roop mein trading wale tools/screens/alerts band (baaki admin ke tick jaise) */
const GENERAL_KEEP = /^(n_(voice|text|wake|welcome|voiceid|faceid|notes|auto|gemini|autovoice)|k_(allnews|brief|breaking|calendar|search)|h_docs)$/;
export function skinFeatures(skin: Skin, f: Record<string, boolean>): Record<string, boolean> {
  if (!skin.general) return f;
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(f)) out[k] = v && GENERAL_KEEP.test(k);
  return out;
}

/** Likhe text mein "Naina" -> roop ka naam */
export function skinText(skin: Skin, text: string): string {
  if (skin.key === "naina" || !text) return text;
  return text.replace(/\bNaina\b/g, skin.name).replace(/\bNAINA\b/g, skin.name.toUpperCase()).replace(/नैना/g, skin.nameHi);
}

/** System prompt: naam badlo; aam roop mein pehchaan sabse upar */
export function skinPrompt(skin: Skin, prompt: string): string {
  if (skin.key === "naina") return prompt;
  return skin.persona + "\n\n" + skinText(skin, prompt);
}
