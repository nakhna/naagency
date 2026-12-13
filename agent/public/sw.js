// Naina — Version 66. App ka code computer par rakhta hai (har baar internet se dobara nahi); data hamesha live aata hai.
// - index.html: pehle internet (naya version turant), internet na ho to computer wali copy
// - app.js / app.css / voicepath.js… (?v= wale): computer se; naya version = naya ?v= = ek baar naya download
// - awaaz / chehra pehchaan ke models (35 MB): ek baar download, phir hamesha computer se (alag dabba — naye version par dobara nahi)
// - v66: laptop ki awaaz (Piper) ke wasm/data bhi isi dabbe mein; bhasha ki awaazein page khud "naina-piper-1" dabbe mein rakhta hai
// - /api, /ws, /agents, /rws, /admin aur bahar ki koi cheez: kabhi cache nahi (data hamesha live)
const CODE = "naina-code-66";
const MODELS = "naina-models-1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CODE && k !== MODELS && !k.startsWith("naina-piper")) await caches.delete(k); // purane version ka code hatao (v66: laptop ki awaaz ke model rehne do)
  await self.clients.claim();
})()));

function kind(url) {
  if (url.origin !== self.location.origin) return "";
  const p = url.pathname;
  if (/^\/(api|ws|rws|agents|admin)(\/|$)/.test(p) || p === "/sw.js") return "";
  if (p.startsWith("/models/")) return "model";
  if (p.startsWith("/piper/") && /\.(wasm|data)$/.test(p)) return "model"; // v66: awaaz banane ke bade hisse — ek baar
  if (p === "/" || p === "/index.html") return "page";
  if (url.search && /\.(js|css)$/.test(p)) return "code"; // ?v= wala — badle to naya URL
  if (/\.(js|css|png|webmanifest|html)$/.test(p)) return "fresh"; // bina ?v= — computer se turant, peeche se taaza
  return "";
}

async function fromCache(name, req) { const c = await caches.open(name); return c.match(req); }
async function save(name, req, res) {
  if (res && res.ok && res.type === "basic") { const c = await caches.open(name); await c.put(req, res.clone()); }
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const k = kind(url);
  if (req.mode === "navigate" && k !== "page") return; // doosre page (admin wagairah) browser khud — "/" ki copy par na likhe
  if (!k) return; // data / bahar — browser khud (live)
  if (k === "page") { // pehle internet; na mile to computer wali copy
    e.respondWith(fetch(req).then((r) => save(CODE, new Request("/"), r)).catch(async () => (await fromCache(CODE, new Request("/"))) || Response.error()));
    return;
  }
  if (k === "fresh") { // computer se turant, aur peeche se naya le kar rakh lo
    e.respondWith((async () => {
      const hit = await fromCache(CODE, req);
      const net = fetch(req).then((r) => save(CODE, req, r)).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || Response.error();
    })());
    return;
  }
  const name = k === "model" ? MODELS : CODE;
  e.respondWith((async () => (await fromCache(name, req)) || save(name, req, await fetch(req)))());
});
