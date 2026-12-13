// Naina — AI se jawab: pehle Gemini, free khatam ho to Groq (admin ne chaabi di ho), phir Workers AI
// Version 28 (v73: Gemini ke baad Groq backup)

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export interface AiEnv {
  AI?: { run(model: string, input: unknown): Promise<unknown> };
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_FAST_MODEL?: string; // v65: halki baat-cheet ka tez model
  GEMINI_BASE?: string; // v65: sirf jaanch (NAINA_TEST) — nakli Gemini ka pata; asli mein khaali
  WORKERS_AI_MODEL?: string;
  GROQ_API_KEY?: string; // v73: admin panel ki Groq chaabi (khaali = Groq backup band)
  GROQ_MODEL?: string;
  GROQ_BASE?: string; // v73: sirf jaanch (NAINA_TEST) — nakli Groq ka pata
}

/** v65: ek sawal ke liye khaas: kaunsa model, aur jawab bante bante (onText = ab tak ka poora jawab) */
export interface AskOpts {
  model?: string;
  onText?: (soFar: string) => void;
  onReset?: () => void; // jo text dikhaya tha woh jawab nahi tha (Gemini ne beech mein tool bulaya) — mita do
}

export interface AiAnswer {
  text: string;
  model: string; // kis model ne jawab diya
  note?: string; // agar Gemini se Workers AI par shift hua to wajah
  rounds?: number; // v62: Gemini ke kitne chakkar (tool bulane par zyada)
  tools?: string[]; // v62: kaunse tool bulaye
}

/** Gemini ka "free khatam" ya band hona — tab Workers AI par shift */
function isQuotaOrUnavailable(status: number, body: string): boolean {
  if (status === 429 || status === 403 || status === 503) return true;
  return /RESOURCE_EXHAUSTED|quota|rate limit/i.test(body);
}

/** Naina ke tools (khabar dhoondhna, cycle/trade ka data…) — Gemini zaroorat par khud bulata hai, server chalata hai */
export interface ToolSpec {
  decl: { name: string; description: string; parameters: unknown };
  run: (args: Record<string, unknown>) => Promise<unknown>;
}

// Google Search (grounding) is key par muft mein nahi milta (429) — isliye khabrein apne tool (Google News) se
/** v62: Gemini ko itna hi samay — atak jaaye to Naina "soch rahi hoon" mein na phansi rahe (Workers AI se jawab) */
export const GEMINI_MAX_MS = 12000;
/** v62: Gemini 3 bina kahe "medium/high" sochta hai (20–30 sec). Aam baat-cheet ke liye "low" — jawab kuch second mein */
export type Thinking = "low" | "default";
const noThinking = new Set<string>(); // v65: jis model ne ye setting mana ki, us par aage bina setting (har model ka alag)
/** v65: stream (SSE) ke hisse padh kar ek jawab jaisa banao — text turant onText ko */
async function readStream(res: Response, onPart: (p: GemPart) => void): Promise<void> {
  if (!res.body) { const t = await res.text(); for (const p of partsOfEvents(t)) onPart(p); return; }
  const rd = res.body.getReader(); const dec = new TextDecoder(); let buf = "";
  for (;;) {
    const { value, done } = await rd.read();
    if (value) buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); for (const p of partsOfEvents(line)) onPart(p); }
    if (done) { for (const p of partsOfEvents(buf.trim())) onPart(p); return; }
  }
}
type GemPart = { text?: string; thought?: boolean; thoughtSignature?: string; functionCall?: { name: string; args?: Record<string, unknown> } };
/** "data: {...}" wali lines se parts (ek line = ek hissa) */
export function partsOfEvents(chunk: string): GemPart[] {
  const out: GemPart[] = [];
  for (const raw of chunk.split("\n")) {
    const line = raw.trim();
    if (!line.startsWith("data:")) continue;
    try {
      const d = JSON.parse(line.slice(5).trim()) as { candidates?: Array<{ content?: { parts?: GemPart[] } }>; error?: { message?: string } };
      if (d.error) { const e = new Error(`gemini stream: ${String(d.error.message || "galti").slice(0, 200)}`) as Error & { gem?: boolean }; e.gem = true; throw e; }
      for (const p of d.candidates?.[0]?.content?.parts || []) out.push(p);
    } catch (e) { if ((e as { gem?: boolean }).gem) throw e; /* adhoori line — chhodo */ }
  }
  return out;
}
export const MAX_ROUNDS = 2; // v66: pehle 4 the
async function askGemini(env: AiEnv, system: string, history: ChatTurn[], tools: ToolSpec[] = [], thinking: Thinking = "low", opts: AskOpts = {}): Promise<AiAnswer> {
  const model = opts.model || env.GEMINI_MODEL || "gemini-3.6-flash";
  const stream = !!opts.onText;
  const url = `${env.GEMINI_BASE || "https://generativelanguage.googleapis.com"}/v1beta/models/${encodeURIComponent(model)}:${stream ? "streamGenerateContent?alt=sse" : "generateContent"}`;
  const contents: unknown[] = history.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.text }] }));
  let searched = false;
  const used: string[] = [];
  const decls = tools.length ? [{ functionDeclarations: tools.map((t) => t.decl) }] : null;
  const deadline = Date.now() + GEMINI_MAX_MS; // v62: poore jawab ki had (tool ke chakkar mila kar)
  // v66: zyada se zyada 2 chakkar — pehle mein tool bula sakti hai, doosre mein sirf jawab (tool band)
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const left = deadline - Date.now();
    if (left < 1500) { const e = new Error(`gemini: ${GEMINI_MAX_MS / 1000} sec mein jawab nahi`) as Error & { fallback?: boolean }; e.fallback = true; throw e; }
    let res: Response;
    // v65: samay-seema sirf pehle shabd tak; jawab aana shuru ho gaya (stream) to poora aane do (45 sec tak)
    const ctl = new AbortController();
    let started = false;
    const tm = setTimeout(() => { if (!started) ctl.abort(); }, left);
    const hardTm = setTimeout(() => ctl.abort(), Math.max(left, 45000));
    const useThinking = thinking === "low" && !noThinking.has(model);
    try {
      res = await fetch(url, {
      signal: ctl.signal,
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY || "" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        ...(decls ? { tools: decls, ...(round >= MAX_ROUNDS - 1 ? { toolConfig: { functionCallingConfig: { mode: "NONE" } } } : {}) } : {}),
        generationConfig: { temperature: 0.4, maxOutputTokens: 4096, ...(useThinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}) },
      }),
    });
    } catch (e) { // samay khatam / judaav toota — Workers AI se turant jawab
      clearTimeout(tm); clearTimeout(hardTm);
      const err = new Error(`gemini: ${/abort|timeout/i.test(String(e)) ? `${GEMINI_MAX_MS / 1000} sec mein jawab nahi` : String(e).slice(0, 80)}`) as Error & { fallback?: boolean };
      err.fallback = true; throw err;
    }
    let content: { role?: string; parts?: GemPart[] } | undefined;
    try {
      if (!res.ok) {
        const body = await res.text();
        if (res.status === 400 && useThinking && /thinking/i.test(body)) { noThinking.add(model); round--; continue; } // setting nahi maani — bina setting dobara
        const err = new Error(`gemini ${res.status}: ${body.slice(0, 300)}`) as Error & { fallback?: boolean; status?: number };
        err.fallback = isQuotaOrUnavailable(res.status, body);
        err.status = res.status;
        throw err;
      }
      if (stream) {
        const parts: GemPart[] = [];
        let soFar = "", shown = false, called = false;
        await readStream(res, (p) => {
          started = true;
          parts.push(p);
          if (p.functionCall) { called = true; if (shown) { shown = false; soFar = ""; opts.onReset?.(); } return; }
          if (p.text && !p.thought && !called) { soFar += p.text; if (soFar.trim()) { shown = true; opts.onText!(soFar); } }
        });
        content = { role: "model", parts };
      } else {
        const body = await res.text();
        const data = JSON.parse(body) as { candidates?: Array<{ content?: { role?: string; parts?: GemPart[] } }> };
        content = data.candidates?.[0]?.content;
      }
    } catch (e) {
      const err = e as Error & { fallback?: boolean };
      if (err.fallback === undefined) { // stream beech mein toota / samay khatam
        const x = new Error(`gemini: ${/abort|timeout/i.test(String(e)) ? `${GEMINI_MAX_MS / 1000} sec mein jawab nahi` : String(e).slice(0, 80)}`) as Error & { fallback?: boolean };
        x.fallback = true; throw x;
      }
      throw err;
    } finally { clearTimeout(tm); clearTimeout(hardTm); }
    const parts = content?.parts || [];
    const calls = parts.filter((p) => p.functionCall);
    if (calls.length && tools.length && round < MAX_ROUNDS - 1) {
      // Gemini ne koi tool bulaya: chala kar result wapas do (model ka hissa jaisa ka taisa)
      contents.push(content);
      const responses = [];
      for (const p of calls) {
        const t = tools.find((x) => x.decl.name === p.functionCall?.name);
        let result: unknown;
        try { result = t ? await t.run(p.functionCall?.args || {}) : { error: "unknown tool" }; } catch (e) { result = { error: String(e).slice(0, 100) }; }
        const kaam = (p.functionCall?.args as { kaam?: unknown } | undefined)?.kaam;
        if (p.functionCall?.name === "khabar_dhundo" || (p.functionCall?.name === "khabar" && kaam === "dhundo")) searched = true;
        used.push(String(p.functionCall?.name) + (kaam ? ":" + String(kaam) : ""));
        responses.push({ functionResponse: { name: p.functionCall!.name, response: { result } } });
      }
      contents.push({ role: "user", parts: responses });
      continue;
    }
    const text = parts.map((p) => (p.thought ? "" : p.text || "")).join("").trim();
    if (!text) {
      const err = new Error("gemini: khaali jawab") as Error & { fallback?: boolean };
      err.fallback = true;
      throw err;
    }
    return { text, model: `Gemini (${model})`, note: searched ? "Google News se dhoondh kar" : undefined, rounds: round + 1, tools: used };
  }
  const err = new Error("gemini: tool loop") as Error & { fallback?: boolean };
  err.fallback = true;
  throw err;
}

/** Jab search na ho (backup AI): taaza bhav/khabar/aankde apne se kabhi na banaye */
const NO_SEARCH_RULE = "\n\nZAROORI: Is jawab ke liye tumhare paas khabar dhoondhne ka tool / internet NAHI hai. Koi bhi taaza khabar, bhav (gold, currency), aankda ya aaj ki ghatna apne se mat banao aur koi source ka naam mat lo — saaf kaho ki abhi search nahi ho pa raha, thodi der baad poochhiye. Trade/account wala data (jo upar diya hai) bata sakti ho.";

/** v73: Groq ko itna samay (pehle chakkar se aakhri tak) — atke to Workers AI */
export const GROQ_MAX_MS = 10000;
/** Gemini ke tool-schema mein type BADE akshar ("OBJECT", "STRING") — OpenAI/Groq chhote ("object") maangta hai */
export function oaSchema(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(oaSchema);
  if (!x || typeof x !== "object") return x;
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) o[k] = k === "type" && typeof v === "string" ? v.toLowerCase() : k === "nullable" ? undefined : oaSchema(v);
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
}
type OaMsg = { role: string; content?: string | null; tool_calls?: Array<{ id: string; type: string; function: { name: string; arguments: string } }>; tool_call_id?: string; name?: string };
/** v73: Gemini ruke (limit / der / band) to Groq — OpenAI jaisa raasta, wahi tools (data ke sawal bhi chalein), 2 chakkar */
async function askGroq(env: AiEnv, system: string, history: ChatTurn[], tools: ToolSpec[] = []): Promise<AiAnswer> {
  const model = env.GROQ_MODEL || "openai/gpt-oss-120b";
  const url = `${env.GROQ_BASE || "https://api.groq.com"}/openai/v1/chat/completions`;
  const messages: OaMsg[] = [{ role: "system", content: system }, ...history.map((t) => ({ role: t.role, content: t.text }))];
  const decl = tools.length ? tools.map((t) => ({ type: "function", function: { ...t.decl, parameters: oaSchema(t.decl.parameters) } })) : null;
  const deadline = Date.now() + GROQ_MAX_MS, used: string[] = [];
  let lowEffort = /gpt-oss/.test(model);
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const left = deadline - Date.now();
    if (left < 1000) throw new Error(`groq: ${GROQ_MAX_MS / 1000} sec mein jawab nahi`);
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), left);
    let res: Response;
    try {
      res = await fetch(url, {
        signal: ctl.signal, method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${env.GROQ_API_KEY || ""}` },
        body: JSON.stringify({
          model, messages, temperature: 0.4, max_completion_tokens: 2048,
          ...(lowEffort ? { reasoning_effort: "low" } : {}),
          ...(decl ? { tools: decl, tool_choice: round >= MAX_ROUNDS - 1 ? "none" : "auto" } : {}),
        }),
      });
    } catch (e) { clearTimeout(tm); throw new Error(`groq: ${/abort|timeout/i.test(String(e)) ? `${GROQ_MAX_MS / 1000} sec mein jawab nahi` : String(e).slice(0, 80)}`); }
    let data: { choices?: Array<{ message?: OaMsg }> };
    try {
      const body = await res.text();
      if (!res.ok) {
        if (res.status === 400 && lowEffort && /reasoning/i.test(body)) { lowEffort = false; round--; continue; } // setting nahi maani — bina setting dobara
        throw new Error(`groq ${res.status}: ${body.slice(0, 200)}`);
      }
      data = JSON.parse(body);
    } finally { clearTimeout(tm); }
    const msg = data.choices?.[0]?.message;
    const calls = msg?.tool_calls || [];
    if (calls.length && tools.length && round < MAX_ROUNDS - 1) {
      messages.push({ role: "assistant", content: msg?.content ?? null, tool_calls: calls });
      for (const c of calls) {
        const t = tools.find((x) => x.decl.name === c.function?.name);
        let args: Record<string, unknown> = {}; try { args = JSON.parse(c.function?.arguments || "{}"); } catch { /* */ }
        let result: unknown;
        try { result = t ? await t.run(args) : { error: "unknown tool" }; } catch (e) { result = { error: String(e).slice(0, 100) }; }
        used.push(String(c.function?.name) + (args.kaam ? ":" + String(args.kaam) : ""));
        messages.push({ role: "tool", tool_call_id: c.id, name: c.function?.name, content: JSON.stringify(result ?? null).slice(0, 30000) });
      }
      continue;
    }
    const text = String(msg?.content || "").trim();
    if (!text) throw new Error("groq: khaali jawab");
    return { text, model: `Groq (${model})`, rounds: round + 1, tools: used };
  }
  throw new Error("groq: tool loop");
}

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
export async function askAi(env: AiEnv, system: string, history: ChatTurn[], tools: ToolSpec[] = [], thinking: Thinking = "low", opts: AskOpts = {}): Promise<AiAnswer> {
  if (env.GEMINI_API_KEY) {
    try {
      try {
        return await askGemini(env, system, history, tools, thinking, opts);
      } catch (e) {
        // v65: tez model (halki baat) na mile / mana kare (galat naam, 400/404) to turant aam model se — Workers AI tak nahi
        const err = e as Error & { fallback?: boolean; status?: number };
        const main = env.GEMINI_MODEL || "gemini-3.6-flash";
        if (opts.model && opts.model !== main && (err.status === 400 || err.status === 404)) {
          opts.onReset?.();
          return await askGemini(env, system, history, tools, thinking, { ...opts, model: main });
        }
        throw e;
      }
    } catch (e) {
      opts.onReset?.(); // jo aadha dikhaya tha woh mita do — backup ka poora jawab aayega
      const err = e as Error & { fallback?: boolean };
      const why = /sec mein jawab nahi/.test(err.message) ? "Gemini ne der ki" : err.fallback ? "Gemini ka free khatam/limit par tha" : `Gemini mein dikkat (${err.message.slice(0, 120)})`;
      // v73: pehle Groq (admin ne chaabi di ho) — tools ke saath, to data wale sawal bhi; Groq bhi na chale to Workers AI
      let groqErr = "";
      if (env.GROQ_API_KEY) {
        try { const g = await askGroq(env, system, history, tools); g.note = `${why}, isliye Groq se jawab aaya.`; return g; }
        catch (ge) { groqErr = String((ge as Error)?.message || ge).slice(0, 120); }
      }
      const ans = await askWorkersAi(env, system, history);
      ans.note = `${why}${groqErr ? `, Groq bhi nahi chala (${groqErr})` : ""}, isliye Workers AI se jawab aaya.`;
      return ans;
    }
  }
  return askWorkersAi(env, system, history);
}
