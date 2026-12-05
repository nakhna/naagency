// Naina — AI se jawab: pehle Gemini, free khatam ho to Workers AI
// Version 14

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export interface AiEnv {
  AI?: { run(model: string, input: unknown): Promise<unknown> };
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  WORKERS_AI_MODEL?: string;
}

export interface AiAnswer {
  text: string;
  model: string; // kis model ne jawab diya
  note?: string; // agar Gemini se Workers AI par shift hua to wajah
}

/** Gemini ka "free khatam" ya band hona — tab Workers AI par shift */
function isQuotaOrUnavailable(status: number, body: string): boolean {
  if (status === 429 || status === 403 || status === 503) return true;
  return /RESOURCE_EXHAUSTED|quota|rate limit/i.test(body);
}

// Google Search (grounding) is key par muft mein nahi milta (429) — isliye band; khabrein apne muft sroton se aati hain
async function askGemini(env: AiEnv, system: string, history: ChatTurn[], search = false): Promise<AiAnswer> {
  const model = env.GEMINI_MODEL || "gemini-3.6-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY || "" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: history.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.text }] })),
      // khabar / bhav / taaza jaankari ke liye Google Search (zaroorat ho tabhi)
      ...(search ? { tools: [{ google_search: {} }] } : {}),
      generationConfig: { temperature: 0.4, maxOutputTokens: 4096 },
    }),
  });
  const body = await res.text();
  if (!res.ok) {
    // Search wali maang na chali (had / ijazat) — wahi sawal bina search ke Gemini se, taaki jawab Gemini hi de
    if (search) {
      lastSearchError = `${res.status} ${body.slice(0, 200)}`;
      const a = await askGemini(env, system + NO_SEARCH_RULE, history, false);
      a.note = "Google Search abhi nahi chala — bina search ke jawab";
      return a;
    }
    const err = new Error(`gemini ${res.status}: ${body.slice(0, 300)}`) as Error & { fallback?: boolean };
    err.fallback = isQuotaOrUnavailable(res.status, body);
    throw err;
  }
  const data = JSON.parse(body) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
  if (!text) {
    const err = new Error("gemini: khaali jawab") as Error & { fallback?: boolean };
    err.fallback = true;
    throw err;
  }
  return { text, model: `Gemini (${model})` };
}

/** Jab search na ho: taaza bhav/khabar/aankde apne se kabhi na banaye */
const NO_SEARCH_RULE = "\n\nZAROORI: Is jawab ke liye tumhare paas Google Search / internet NAHI hai. Koi bhi taaza khabar, bhav (gold, currency), aankda ya aaj ki ghatna apne se mat banao aur koi source ka naam mat lo — saaf kaho ki abhi search nahi ho pa raha, thodi der baad poochhiye. Trade/account wala data (jo upar diya hai) bata sakti ho.";
export let lastSearchError = "";

async function askWorkersAi(env: AiEnv, system: string, history: ChatTurn[]): Promise<AiAnswer> {
  if (!env.AI) throw new Error("Workers AI binding (AI) nahi mila");
  const model = env.WORKERS_AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  const out = (await env.AI.run(model, {
    messages: [{ role: "system", content: system + NO_SEARCH_RULE }, ...history.map((t) => ({ role: t.role, content: t.text }))],
    max_tokens: 2048,
    temperature: 0.4,
  })) as { response?: string } | string;
  const text = typeof out === "string" ? out : (out?.response || "").trim();
  if (!text) throw new Error("Workers AI: khaali jawab");
  return { text, model: `Workers AI (${model})` };
}

/**
 * Pehle Gemini (agar key di hai). Free khatam / limit / band ho to Workers AI par shift.
 * Gemini ki koi doosri galti (jaise galat key) par bhi Workers AI se jawab diya jaata hai,
 * taake sawal bina jawab ke na rahe — aur note mein wajah batayi jaati hai.
 */
export async function askAi(env: AiEnv, system: string, history: ChatTurn[]): Promise<AiAnswer> {
  if (env.GEMINI_API_KEY) {
    try {
      return await askGemini(env, system, history);
    } catch (e) {
      const err = e as Error & { fallback?: boolean };
      const ans = await askWorkersAi(env, system, history);
      ans.note = err.fallback
        ? "Gemini ka free khatam/limit par tha, isliye Workers AI se jawab aaya."
        : `Gemini mein dikkat (${err.message.slice(0, 120)}), isliye Workers AI se jawab aaya.`;
      return ans;
    }
  }
  return askWorkersAi(env, system, history);
}
