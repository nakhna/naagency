// v66: Naina ka "laptop wala dimaag" — is computer par chal raha Ollama.
// Teen raaste: (1) code ke taiyar jawab (server), (2) data ka seedha sawal = yahin laptop par (Ollama), (3) naya/gehra sawal = Gemini.
// Server jab "chat_local" bhejta hai to yahan Ollama se jawab banta hai, bante-bante wahi "chat_part" ki tarah dikhta/bolta hai,
// aur poora hone par server ko "chat_local_done" jaata hai (history + baaki devices). Ollama na chale, der kare, ya model khud
// "GEMINI" kahe (data mein jawab nahi) — to wahi sawal turant Gemini ko ("noLocal") — client ko jawab hamesha milta hai.
// Misal: "Raju ka floating kitna hai?" -> laptop par ~1-2 sec; "PPLE ki setting behtar kaise karun?" -> Gemini.
(function () {
  const BASE = "http://127.0.0.1:11434";
  const PREFER = window.NAINA_LOCAL_MODEL ? [String(window.NAINA_LOCAL_MODEL)] : ["qwen2.5:7b", "qwen2.5:7b-instruct", "qwen2.5:3b", "qwen2.5:3b-instruct"]; // 7B zyada sahi (jaanch: 9 mein 7), 3B tez par kam sahi
  const FIRST_WAIT_MS = 2500; // itni der mein pehla shabd na aaye to Gemini
  const L = { model: "", v: "", system: "", warmAt: 0, busy: null, detectAt: 0, warming: null };

  async function jfetch(path, body, ms, signal) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    if (signal) signal.addEventListener("abort", () => ctl.abort());
    try {
      return await fetch(BASE + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal } : { signal: ctl.signal });
    } finally { clearTimeout(t); }
  }

  /** Is laptop par Ollama hai? Kaunsa model? Server ko batao (sirf desktop; phone par nahi) */
  async function detect(send) {
    if (Date.now() - L.detectAt < 60000) { if (L.model) send({ t: "local_ai", ok: true, model: L.model }); return; }
    L.detectAt = Date.now();
    let model = "";
    try {
      const r = await jfetch("/api/tags", null, 1500);
      if (r.ok) {
        const names = ((await r.json()).models || []).map((m) => String(m.name || m.model || ""));
        model = PREFER.find((p) => names.includes(p) || names.includes(p + ":latest")) || names.find((n) => /^qwen2\.5/.test(n)) || "";
      }
    } catch { model = ""; }
    L.model = model;
    send({ t: "local_ai", ok: !!model, model });
  }

  /** Naya saar aaya: laptop par pehle se "garam" karo — sawal aane par sirf sawal padhna pade (pehla shabd jaldi) */
  function ctx(m) {
    if (!m || !m.system) return;
    L.v = String(m.v || ""); L.system = String(m.system);
    warm();
  }
  function warm() {
    if (!L.model || !L.system || L.busy) return Promise.resolve();
    L.warmAt = Date.now();
    const p = jfetch("/api/chat", { model: L.model, stream: false, keep_alive: "24h", options: { num_ctx: 4096, num_predict: 1, temperature: 0.2 },
      messages: [{ role: "system", content: L.system }] }, 120000).then(() => {}, () => {}).finally(() => { if (L.warming === p) L.warming = null; });
    L.warming = p;
    return p;
  }

  /** Jawab ka har aankda DATA mein hona chahiye — chhota model kabhi apne se number bana deta hai; tab ye jawab nahi, Gemini */
  const nums = (t) => (String(t).replace(/(\d),(\d{3})/g, "$1$2").match(/\d+(?:\.\d+)?/g) || []).map((x) => String(Number(x)));
  function grounded(text) {
    const d = L.system.indexOf("DATA:"), have = new Set(nums(d >= 0 ? L.system.slice(d) : L.system));
    return nums(text).every((n) => have.has(n));
  }
  /** Server: "is sawal ka jawab laptop par banao". out = { part(text), done(text, ms, first), fallback(reason) } */
  async function ask(m, out) {
    if (m.system) { L.v = String(m.v || ""); L.system = String(m.system); }
    if (!L.model || !L.system) { out.fallback("no_model"); return; }
    if (L.warming) { out.fallback("warming"); return; } // naya saar abhi garam ho raha (CPU par ~8-11 sec) — tab tak Gemini, intezaar nahi
    if (L.busy) L.busy.abort();
    const ac = new AbortController(); L.busy = ac;
    const t0 = performance.now();
    let first = 0, text = "", shown = "", gave = false;
    const giveUp = (why) => { if (gave) return; gave = true; ac.abort(); if (L.busy === ac) L.busy = null; out.fallback(why); };
    const firstT = setTimeout(() => { if (!first) giveUp("slow"); }, FIRST_WAIT_MS);
    try {
      const messages = [{ role: "system", content: L.system }, ...(Array.isArray(m.hist) ? m.hist : []), { role: "user", content: String(m.q || "") }];
      const r = await jfetch("/api/chat", { model: L.model, stream: true, keep_alive: "24h", messages,
        options: { num_ctx: 4096, num_predict: 120, temperature: 0 } }, 30000, ac.signal);
      if (!r.ok || !r.body) { giveUp("http_" + r.status); return; }
      const rd = r.body.getReader(), dec = new TextDecoder();
      let buf = "";
      read: for (;;) {
        const { value, done } = await rd.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
          if (!line) continue;
          let j; try { j = JSON.parse(line); } catch { continue; }
          const c = (j.message && j.message.content) || "";
          if (c) {
            if (!first) first = Math.round(performance.now() - t0);
            text += c;
            const lead = text.trimStart().toUpperCase();
            if (lead.startsWith("GEMINI") || (lead.length < 6 && "GEMINI".startsWith(lead))) { if (lead.length >= 6) { giveUp("gemini"); return; } continue; }
            // poora hua vakya hi aage (uske aankde jaanch kar) — aadha vakya ya galat aankda kabhi bola na jaaye
            const cut = Math.max(text.lastIndexOf(". "), text.lastIndexOf("? "), text.lastIndexOf("! "), text.lastIndexOf("। "));
            if (cut > 0 && cut + 1 > shown.length) {
              const upto = text.slice(0, cut + 1).trim();
              if (!grounded(upto)) { if (!shown) { giveUp("number"); return; } text = shown; try { rd.cancel(); } catch { /* */ } break read; }
              shown = upto; out.part(shown);
            }
          }
          if (j.done) break read;
        }
      }
      clearTimeout(firstT);
      if (gave) return;
      let fin = text.trim().replace(/[*#`]/g, "");
      if (!fin || /^GEMINI\b/i.test(fin)) { giveUp(fin ? "gemini" : "empty"); return; }
      if (!grounded(fin)) { if (!shown) { giveUp("number"); return; } fin = shown; } // baaki hissa galat aankde wala — jitna sahi tha utna hi
      if (fin !== shown) out.part(fin);
      if (L.busy === ac) L.busy = null;
      out.done(fin, Math.round(performance.now() - t0), first);
    } catch (e) {
      clearTimeout(firstT);
      if (!gave) giveUp("error");
    }
  }

  window.LocalAI = { detect, ctx, ask, get model() { return L.model; }, get warming() { return L.warming; } };
})();
