// Naina — v72: "Gemini sunti hai". Client ki asli awaaz (recording) seedhe Gemini ko jaati hai, Gemini wahi likh kar
// wapas deta hai jo bola gaya — phir jawab ka raasta pehle jaisa (code / laptop Ollama / Gemini likha) aur awaaz laptop/phone
// ki apni ladki wali awaaz. Pehle ye kaam Whisper karta tha: woh sirf awaaz se andaza lagata tha, baat ka sandarbh nahi
// jaanta tha, isliye jaldi-jaldi wali Hinglish mein galat shabd likh deta tha. Gemini ko pichhli 2-3 baatein aur client ke
// apne pair/EA naam bhi diye jaate hain — misal: "raju ka floting" jaldi bola to bhi "Raju ka floating" samajhta hai.
// Gemini na chale / der kare (HEAR_MAX_MS) to Whisper (pehle jaisa) — sawal kabhi bina jawab nahi.
import type { AiEnv, ChatTurn } from "./ai";

/** Gemini ko sunne ke liye itna hi samay — phir Whisper */
export const HEAR_MAX_MS = 5000;

export interface Heard { text: string; lang: string | null }

/** Gemini ko sunne ki hidayat: jo bola wahi likho, sandarbh se sahi shabd, bhasha ka code */
export function hearPrompt(syms: string[], eas: string[], recent: ChatTurn[]): string {
  const s = [...new Set(syms)].slice(0, 20).join(", ");
  const e = [...new Set(eas)].slice(0, 12).join(", ");
  const ctx = recent.slice(-4).map((t) => `${t.role === "assistant" ? "Naina" : "Client"}: ${t.text.replace(/\s+/g, " ").slice(0, 200)}`).join("\n");
  return [
    "Tum sirf sunne wale ho (transcriber). Audio mein ek insaan Naina naam ki assistant se baat kar raha hai (forex/MT5 trading, accounts, EA, khabrein, aam baat).",
    "Kaam: jo usne bola, wahi poora likho — shabd jodna, ghatana ya jawab dena NAHI. Sawal ka jawab kabhi mat do.",
    "Jaldi-jaldi bola ho, shabd aadha khaaya ho ya awaaz saaf na ho to pichhli baat aur neeche ke naamon se sabse sahi shabd samjho (jaise 'floting' = 'floating', 'gbp us' = 'GBPUSD').",
    "Assistant ka naam 'Naina' hai — bola ho to 'Naina' hi likho.",
    "Likhne ka tareeqa: Hindi/Urdu/Hinglish ko Roman akshar mein likho jaise log WhatsApp par likhte hain (misal: 'aaj ka munafa kitna hai'); English ko English mein; baaki Indian bhashayein (Punjabi, Tamil, Telugu, Marathi, Gujarati, Bangla, Kannada, Malayalam, Odia) apni lipi mein. Pair, EA naam aur ank jaise bole waise (GBPUSD, XAUUSD, 1065).",
    "Agar saaf insaani boli nahi hai (sirf shor, khamoshi, music, door ka TV, khaansi) to text khaali do.",
    "lang = boli gayi bhasha ka 2 akshar code (hi, en, pa, ta, te, mr, gu, bn, kn, ml, or); Hinglish = hi.",
    s ? `Client ke pair/symbol: ${s}` : "",
    e ? `Client ke EA: ${e}` : "",
    ctx ? `Pichhli baat (sirf sandarbh ke liye, ise mat likho):\n${ctx}` : "",
  ].filter(Boolean).join("\n");
}

/** Gemini ka JSON jawab -> {text, lang}; bigda ho to null */
export function parseHeard(raw: string): Heard | null {
  let s = String(raw || "").trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(s); if (fence) s = fence[1].trim();
  try {
    const j = JSON.parse(s) as { text?: unknown; lang?: unknown };
    if (typeof j !== "object" || j === null || typeof j.text !== "string") return null;
    const lang = typeof j.lang === "string" && /^[a-z]{2}$/i.test(j.lang.trim()) ? j.lang.trim().toLowerCase() : null;
    return { text: j.text.replace(/\s+/g, " ").trim(), lang };
  } catch { return null; }
}

const noThink = new Set<string>();
/** Recording (WAV, base64) Gemini ko — likha wapas. Galti / samay khatam par throw (tab Whisper) */
export async function hearGemini(env: AiEnv, audioB64: string, prompt: string, model: string, maxMs = HEAR_MAX_MS): Promise<Heard> {
  if (!env.GEMINI_API_KEY) throw new Error("gemini key nahi");
  const url = `${env.GEMINI_BASE || "https://generativelanguage.googleapis.com"}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const deadline = Date.now() + maxMs;
  for (let attempt = 0; attempt < 2; attempt++) {
    const think = !noThink.has(model);
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), Math.max(500, deadline - Date.now()));
    let res: Response;
    try {
      res = await fetch(url, {
        signal: ctl.signal, method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt }] },
          contents: [{ role: "user", parts: [{ inlineData: { mimeType: "audio/wav", data: audioB64 } }, { text: "Is audio mein jo bola gaya wahi likho." }] }],
          generationConfig: {
            temperature: 0, maxOutputTokens: 512, responseMimeType: "application/json",
            responseSchema: { type: "OBJECT", properties: { text: { type: "STRING" }, lang: { type: "STRING" } }, required: ["text"] },
            ...(think ? { thinkingConfig: { thinkingLevel: "low" } } : {}),
          },
        }),
      });
    } catch (e) { clearTimeout(tm); throw new Error(/abort/i.test(String(e)) ? `gemini sun: ${maxMs} ms mein nahi` : `gemini sun: ${String(e).slice(0, 80)}`); }
    clearTimeout(tm);
    const body = await res.text();
    if (!res.ok) {
      if (res.status === 400 && think && /thinking/i.test(body)) { noThink.add(model); continue; } // setting nahi maani — bina setting
      const err = new Error(`gemini sun ${res.status}: ${body.slice(0, 160)}`) as Error & { status?: number }; err.status = res.status; throw err;
    }
    let txt = "";
    try {
      const j = JSON.parse(body) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> };
      txt = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
    } catch { /* */ }
    const h = parseHeard(txt);
    if (!h) throw new Error("gemini sun: jawab samajh nahi aaya");
    return h;
  }
  throw new Error("gemini sun: nahi chala");
}
