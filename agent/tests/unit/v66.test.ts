// v66: taiyar jawab (haal-chaal) + zyada se zyada 2 chakkar
import { smallTalk } from "../../src/route";
import { askAi, MAX_ROUNDS } from "../../src/ai";
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

// ---- 1. Haal-chaal ke taiyar jawab ----
const hi = (q: string) => smallTalk(q, "hi");
ok(!!hi("namaste") && /namaste/i.test(hi("namaste")!), "namaste -> namaste wala jawab");
ok(!!hi("namaste, kaisi ho?") && !/trade|floating|account/i.test(hi("namaste, kaisi ho?")!), "namaste, kaisi ho -> haal-chaal (trades nahi sunayi)");
ok(!!hi("Naina kaisi ho") && !!hi("aap kaise ho ji"), "kaisi ho / kaise ho");
ok(/shukriya|koi baat nahi|swagat/i.test(hi("shukriya")! + hi("thank you")!), "shukriya / thank you");
ok(/Naina/.test(hi("tum kaun ho")!) && /Naina/.test(smallTalk("what is your name", "en")!), "kaun ho / naam");
ok(!!hi("good morning") && !!hi("good night") && !!hi("good evening"), "good morning / night / evening");
ok(hi("sab theek hai?") === null, "'sab theek hai?' taiyar jawab nahi (accounts ka haal wahan se)");
ok(hi("tum kya kar sakti ho") === null, "'kya kar sakti ho' -> AI (poora parichay)");
ok(hi("namaste aaj kitna munafa hua") === null && hi("kaisi chal rahi trade") === null, "kaam ka shabd ho to taiyar jawab nahi");
ok(hi("नमस्ते कैसी हो") === null && smallTalk("namaste", "pa") === null, "doosri lipi / bhasha -> AI");
ok(hi("") === null && hi("naina") === null, "khaali / sirf naam -> AI");
ok(/Hello/.test(smallTalk("hello", "en")!), "English: hello");

// ---- 2. Zyada se zyada 2 chakkar ----
ok(MAX_ROUNDS === 2, "MAX_ROUNDS = 2");
const realFetch = globalThis.fetch;
const bodies: Record<string, unknown>[] = [];
globalThis.fetch = (async (_u: unknown, init?: RequestInit) => {
  const b = JSON.parse(String(init?.body || "{}")); bodies.push(b);
  const none = (b.toolConfig as { functionCallingConfig?: { mode?: string } } | undefined)?.functionCallingConfig?.mode === "NONE";
  const parts = none ? [{ text: "Raju ki 3 cycles hui." }] : [{ functionCall: { name: "data", args: { kaam: "cycles" } } }];
  return new Response(JSON.stringify({ candidates: [{ content: { role: "model", parts } }] }), { status: 200 });
}) as typeof fetch;
let runs = 0;
const r = await askAi({ GEMINI_API_KEY: "x", GEMINI_MODEL: "m" }, "sys", [{ role: "user", text: "Raju ki cycles" }],
  [{ decl: { name: "data", description: "", parameters: {} }, run: async () => { runs++; return { n: 3 }; } }], "low");
globalThis.fetch = realFetch;
ok(r.text === "Raju ki 3 cycles hui." && r.rounds === 2, `tool bulane par bhi 2 chakkar mein jawab (${r.rounds})`);
ok(bodies.length === 2 && !bodies[0].toolConfig && (bodies[1].toolConfig as { functionCallingConfig: { mode: string } }).functionCallingConfig.mode === "NONE", "pehle chakkar mein tool, doosre mein tool band (sirf jawab)");
ok(runs === 1 && (r.tools || [])[0] === "data:cycles", "tool ek baar chala, naam ke saath kaam likha");

if (fails) { console.log(`\n${fails} FAIL`); process.exit(1); }
console.log("SAB PASS");
