// v65: App ka code computer par (service worker) — data kabhi cache nahi, naya version turant, internet na ho to bhi app khule
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../public/sw.js"), "utf8");

// ---- chhota nakli browser ----
const handlers: Record<string, (e: unknown) => void> = {};
const store = new Map<string, Map<string, Response>>();
const cachesMock = {
  async open(n: string) {
    if (!store.has(n)) store.set(n, new Map());
    const m = store.get(n)!;
    return { async match(r: Request) { const x = m.get(new URL(r.url).href); return x ? x.clone() : undefined; }, async put(r: Request, res: Response) { m.set(new URL(r.url).href, res); } };
  },
  async keys() { return [...store.keys()]; },
  async delete(n: string) { return store.delete(n); },
};
let online = true, netHits: string[] = [], body = "v1";
const fetchMock = async (r: Request) => {
  netHits.push(new URL(r.url).pathname + new URL(r.url).search);
  if (!online) throw new TypeError("offline");
  const res = new Response(body, { status: 200 });
  Object.defineProperty(res, "type", { value: "basic" });
  return res;
};
const selfMock = { location: { origin: "https://naina.test" }, addEventListener: (t: string, f: (e: unknown) => void) => (handlers[t] = f), skipWaiting() {}, clients: { claim: async () => {} } };
class SwRequest extends Request { constructor(u: RequestInfo | URL, i?: RequestInit) { super(typeof u === "string" ? new URL(u, "https://naina.test").href : u, i); } }
new Function("self", "caches", "fetch", "Request", "Response", "URL", src)(selfMock, cachesMock, fetchMock, SwRequest, Response, URL);

async function get(path: string, mode = "cors"): Promise<{ handled: boolean; text?: string }> {
  let p: Promise<Response> | null = null; const waits: Promise<unknown>[] = [];
  const req = new Request("https://naina.test" + path);
  Object.defineProperty(req, "mode", { value: mode });
  handlers.fetch({ request: req, respondWith: (x: Promise<Response>) => (p = x), waitUntil: (w: Promise<unknown>) => waits.push(w) });
  if (!p) return { handled: false };
  const r = await p; await Promise.all(waits);
  return { handled: true, text: r.type === "error" ? "ERROR" : await r.text() };
}

ok(!(await get("/api/state")).handled && !(await get("/ws")).handled && !(await get("/agents/x")).handled && !(await get("/admin/")).handled, "data (/api, /ws, /agents, /admin) kabhi cache nahi — hamesha live");
netHits = [];
await get("/app.js?v=62"); await get("/app.js?v=62");
ok(netHits.filter((x) => x === "/app.js?v=62").length === 1, "app.js?v=62 ek baar internet se, phir computer se");
body = "v2"; await get("/app.js?v=63");
ok(netHits.includes("/app.js?v=63"), "naya version (?v=63) = naya download");
netHits = [];
await get("/models/campplus.part1?v=1"); await get("/models/campplus.part1?v=1");
ok(netHits.length === 1, "awaaz ke model (bade) ek hi baar download");
body = "index-1"; const p1 = await get("/", "navigate");
body = "index-2"; const p2 = await get("/", "navigate");
ok(p1.text === "index-1" && p2.text === "index-2", "index.html pehle internet se (naya version turant dikhe)");
online = false;
const p3 = await get("/", "navigate");
ok(p3.text === "index-2", "internet na ho to computer wali copy se app khule");
ok((await get("/app.js?v=63")).text === "v2", "internet na ho to bhi code computer se");
online = true;
ok(!(await get("/privacy.html", "navigate")).handled && (await get("/", "navigate")).text === "index-2", "doosra page kholne se \"/\" wali copy nahi badalti");
// purana version ka dabba hatna, models ka dabba rehna
store.set("naina-code-65", new Map());
store.set("naina-piper-1", new Map());
await new Promise<void>((res) => handlers.activate({ waitUntil: (w: Promise<unknown>) => w.then(() => res()) }));
ok(!store.has("naina-code-65") && store.has("naina-models-1") && store.has("naina-piper-1") && store.has("naina-code-66"), "naye version par purana code hata, models aur Piper ki awaazein bachi");
ok(/navigator\.serviceWorker\.register\("\/sw\.js"\)/.test(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../public/app.js"), "utf8")), "app sw.js lagati hai");
console.log(fails ? `${fails} FAIL` : "SAB PASS");
process.exit(fails ? 1 : 0);
