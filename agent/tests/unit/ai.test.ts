// v62: Gemini atke to Naina na phanse (12 sec had -> Workers AI); "low" sochna bheja jaaye
import { askAi, GEMINI_MAX_MS } from "../../src/ai";
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const realFetch = globalThis.fetch;
const keep = setInterval(() => {}, 1000); // Node mein AbortSignal.timeout ki ghadi process ko zinda nahi rakhti
const env = { GEMINI_API_KEY: "x", AI: { run: async () => ({ response: "Workers AI ka jawab" }) } };
let sent: unknown = null;
// 1) Gemini kabhi jawab nahi deta (sirf rukne par toot-ta hai)
globalThis.fetch = ((_u: unknown, init?: RequestInit) => new Promise((_res, rej) => {
  sent = JSON.parse(String(init?.body || "{}"));
  init?.signal?.addEventListener("abort", () => rej(new DOMException("The operation was aborted", "TimeoutError")));
})) as typeof fetch;
const t0 = Date.now();
const a = await askAi(env, "sys", [{ role: "user", text: "hi" }]);
const ms = Date.now() - t0;
ok(a.text === "Workers AI ka jawab" && ms < GEMINI_MAX_MS + 1500, `Gemini atka -> ${Math.round(ms / 1000)} sec mein Workers AI se jawab (hamesha ke liye nahi ruka)`);
ok(/der ki/.test(String(a.note)), "note: Gemini ne der ki");
ok(JSON.stringify(sent).includes('"thinkingLevel":"low"'), "aam baat-cheet mein 'low' sochna bheja");
// 2) Gemini turant jawab de
globalThis.fetch = (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Gemini ka jawab" }] } }] }), { status: 200 })) as typeof fetch;
const b = await askAi(env, "sys", [{ role: "user", text: "hi" }]);
ok(b.text === "Gemini ka jawab" && b.rounds === 1, "Gemini chale to Gemini ka jawab, 1 chakkar");
// 3) Gemini "thinking" setting mana kare -> bina setting dobara (jawab na ruke)
let calls = 0;
globalThis.fetch = (async (_u: unknown, init?: RequestInit) => { calls++; const body = String(init?.body || "");
  return body.includes("thinkingLevel") ? new Response('{"error":{"message":"thinking_level is not supported"}}', { status: 400 })
    : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "bina setting" }] } }] }), { status: 200 }); }) as typeof fetch;
const c = await askAi(env, "sys", [{ role: "user", text: "hi" }]);
ok(c.text === "bina setting" && calls === 2, "setting mana -> bina setting dobara, Gemini ka hi jawab");
globalThis.fetch = realFetch; clearInterval(keep);
console.log(fails ? `${fails} FAIL` : "SAB PASS");
process.exit(fails ? 1 : 0);
