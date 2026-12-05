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

/** Khabar dhoondhne wala tool (server Google News se dhoondhta hai) — Gemini zaroorat par khud bulata hai */
export type SearchFn = (query: string) => Promise<unknown>;
const SEARCH_DECL = {
  functionDeclarations: [{
    name: "khabar_dhundo",
    description: "Google News se taaza khabar, bhav (gold, dollar, pound, euro), aarthik aankde (CPI, NFP, byaaj dar) ya current affairs dhoondho. Jab bhi user koi khabar ya taaza jaankari poochhe.",
    parameters: { type: "OBJECT", properties: { query: { type: "STRING", description: "English search shabd, jaise 'gold price today' ya 'US CPI December'" } }, required: ["query"] },
  }],
};

// Google Search (grounding) is key par muft mein nahi milta (429) — isliye khabrein apne tool (Google News) se
async function askGemini(env: AiEnv, system: string, history: ChatTurn[], search?: SearchFn): Promise<AiAnswer> {
  const model = env.GEMINI_MODEL || "gemini-3.6-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const contents: unknown[] = history.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.text }] }));
  let searched = false;
  for (let round = 0; round < 3; round++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY || "" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        ...(search && round < 2 ? { tools: [SEARCH_DECL] } : {}),
        generationConfig: { temperature: 0.4, maxOutputTokens: 4096 },
      }),
    });
    const body = await res.text();
    if (!res.ok) {
      const err = new Error(`gemini ${res.status}: ${body.slice(0, 300)}`) as Error & { fallback?: boolean };
      err.fallback = isQuotaOrUnavailable(res.status, body);
      throw err;
    }
    const data = JSON.parse(body) as {
      candidates?: Array<{ content?: { role?: string; parts?: Array<{ text?: string; functionCall?: { name: string; args?: { query?: string } } }> } }>;
    };
    const content = data.candidates?.[0]?.content;
    const parts = content?.parts || [];
    const calls = parts.filter((p) => p.functionCall);
    if (calls.length && search) {
      // Gemini ne khabar dhoondhne ko kaha: dhoondh kar result wapas do (model ka hissa jaisa ka taisa)
      contents.push(content);
      const responses = [];
      for (const p of calls) {
        let result: unknown;
        try { result = await search(String(p.functionCall?.args?.query || "")); } catch (e) { result = { error: String(e).slice(0, 100) }; }
        responses.push({ functionResponse: { name: p.functionCall!.name, response: { result } } });
      }
      contents.push({ role: "user", parts: responses });
      searched = true;
      continue;
    }
    const text = parts.map((p) => p.text || "").join("").trim();
    if (!text) {
      const err = new Error("gemini: khaali jawab") as Error & { fallback?: boolean };
      err.fallback = true;
      throw err;
    }
    return { text, model: `Gemini (${model})`, note: searched ? "Google News se dhoondh kar" : undefined };
  }
  const err = new Error("gemini: tool loop") as Error & { fallback?: boolean };
  err.fallback = true;
  throw err;
}

/** Jab search na ho (backup AI): taaza bhav/khabar/aankde apne se kabhi na banaye */
const NO_SEARCH_RULE = "\n\nZAROORI: Is jawab ke liye tumhare paas khabar dhoondhne ka tool / internet NAHI hai. Koi bhi taaza khabar, bhav (gold, currency), aankda ya aaj ki ghatna apne se mat banao aur koi source ka naam mat lo — saaf kaho ki abhi search nahi ho pa raha, thodi der baad poochhiye. Trade/account wala data (jo upar diya hai) bata sakti ho.";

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
export async function askAi(env: AiEnv, system: string, history: ChatTurn[], search?: SearchFn): Promise<AiAnswer> {
  if (env.GEMINI_API_KEY) {
    try {
      return await askGemini(env, system, history, search);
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
