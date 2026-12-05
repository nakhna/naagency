// Naina app — Version 17
// Ek hi page: browser, Windows (Edge app) aur Android app (WebView) teeno mein chalta hai.
// Android app mein awaaz aur notification Android khud deta hai (screen band ho tab bhi);
// browser/Windows mein yahi page bolta hai (page khula hona chahiye).
{
const APP_VERSION = 17;
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage band */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
};
const bridge = window.AndroidBridge || null; // Android app mein milta hai
const isAndroid = !!bridge;

const S = {
  hub: store.get("hub", ""),
  ws: null, wsTry: 0, connected: false,
  accounts: new Map(), settings: null, alerts: [], days: [], docs: [], chat: [],
  accFilter: "", tab: "live", mode: isAndroid ? (safe(() => bridge.getMode()) || "voice") : store.get("mode", "voice"),
  voiceUnlocked: false, voices: [], ai: {},
};
function safe(fn) { try { return fn(); } catch { return null; } }

// ---------- Shuruaat ----------
function randomHub() {
  const a = new Uint8Array(18); crypto.getRandomValues(a);
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  return "nk-" + Array.from(a, (b) => abc[b % abc.length]).join("");
}
function start() {
  if (!S.hub) { $("setup").hidden = false; $("app").hidden = true; return; }
  $("setup").hidden = true; $("app").hidden = false;
  if (isAndroid) safe(() => bridge.setConfig(location.origin, S.hub));
  $("srvUrl").textContent = location.origin;
  $("hubCode").textContent = S.hub;
  $("verInfo").textContent = `App version ${APP_VERSION}`;
  $("footVer").textContent = `NAINA v${APP_VERSION} · N.A. AGENCY`;
  if (WIDE.matches && S.tab === "live") S.tab = "home"; // Windows: shuru mein gola + chat + report
  applyTabs();
  renderMode();
  setListenUi(LS.on ? (isAndroid ? "loading" : "off") : "off", !isAndroid && LS.on ? 'Upar "Awaaz chalu karo" dabao, phir Naina sunne lagegi.' : "");
  connect();
  if (!isAndroid && (S.mode === "voice" || LS.on)) $("unlock").hidden = false;
}
$("hubNew").onclick = () => { $("hubIn").value = randomHub(); toast("Naya code bana — ise likh kar sambhal lo, phir 'Is code se kholo' dabao"); };
$("hubJoin").onclick = () => {
  const v = $("hubIn").value.trim();
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(v)) { toast("Code 12–64 akshar ka ho (A-Z, a-z, 0-9, - _)"); return; }
  S.hub = v; store.set("hub", v); start();
};
$("logout").onclick = () => {
  store.del("hub"); S.hub = "";
  if (S.ws) { S.ws.onclose = null; S.ws.close(); }
  if (isAndroid) safe(() => bridge.setConfig(location.origin, ""));
  location.reload();
};

if (isAndroid) { $("resetServer").hidden = false; $("resetServer").onclick = () => safe(() => bridge.resetServer()); }

// ---------- Agent se judaav ----------
function connect() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/agents/monitor-hub/${encodeURIComponent(S.hub)}`);
  S.ws = ws;
  ws.onopen = () => { S.connected = true; S.wsTry = 0; setConn(); };
  ws.onclose = () => {
    S.connected = false; setConn();
    const wait = Math.min(30000, 1000 * 2 ** S.wsTry++);
    setTimeout(connect, wait);
  };
  ws.onerror = () => { /* onclose sambhal lega */ };
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } onMsg(m); };
}
function sendWs(obj) {
  if (S.ws && S.ws.readyState === 1) { S.ws.send(JSON.stringify(obj)); return true; }
  toast("Agent se judaav nahi hai, thodi der mein phir koshish karo"); return false;
}
setInterval(() => { if (S.ws && S.ws.readyState === 1) S.ws.send('{"t":"ping"}'); }, 25000);
function setConn() { const d = $("conn"); d.className = "dot " + (S.connected ? "on" : "off"); d.title = S.connected ? "Agent se juda hai" : "Agent se nahi juda"; }

function onMsg(m) {
  switch (m.t) {
    case "snapshot":
      S.accounts = new Map(m.accounts.map((a) => [a.id, a]));
      S.settings = m.settings; S.alerts = m.alerts; S.days = m.days; S.docs = m.docs; S.chat = m.chat; S.ai = m.ai || {}; S.chatLang = m.chatLang || "hi";
      // Aaj beech mein aayi khabrein alerts ke saath (kind "news")
      S.alerts = S.alerts.concat((m.news || []).map(newsAsAlert)).sort((a, b) => b.ts - a.ts);
      if (NEWS.brief) S.chat.push(NEWS.brief.msg); // reconnect par aaj ki headlines log mein bani rahein
      renderAll(); hudToday(); newsMaybeBrief(); setTimeout(welcomeMaybe, 600); break;
    case "account": S.accounts.set(m.account.id, m.account); renderLive(); renderAccSelects(); break;
    case "alert":
      S.alerts.unshift(m.alert); if (S.alerts.length > 300) S.alerts.length = 300;
      renderAlerts(); announce(m.alert); hudTodaySoon(); break;
    case "news_brief": newsShowBrief(m); break;
    case "news_search": { const r = SEARCH_WAIT.get(m.id); if (r) { SEARCH_WAIT.delete(m.id); r(m.items || []); } break; }
    case "news":
      for (const n of m.items || []) { const a = newsAsAlert(n); S.alerts.unshift(a); newsAnnounce(a); }
      if (S.alerts.length > 300) S.alerts.length = 300;
      renderAlerts(); break;
    case "settings": S.settings = m.settings; renderSettings(); renderLive(); break;
    case "docs": S.docs = m.docs; renderDocs(); break;
    case "summary": if (!S.days.includes(m.day)) { S.days.unshift(m.day); renderDays(); } break;
    case "report": if (m.hud) renderHudToday(m.items); else renderReport(m.day, m.items); break;
    case "trades": renderTrades(m.day, m.rows); break;
    case "chat":
      S.chat.push(m);
      // Seedhi baat (Gemini Live) ki likhi hui baat server se aa gayi — kaccha (draft) hata do
      if (m.live && LIVE.draft && LIVE.draft.committed) LIVE.draft = null;
      renderChat();
      if (m.role === "assistant" && !m.live) { // live = Gemini Live bol chuka (ya .set file sirf likhni hai)
        // Bola jaayega to bolna khatam hone par 10 sec ki ghadi; nahi bola (meeting mode) to abhi se
        if (m.speak && S.mode === "voice") speak(m.text, (LANG_BCP[m.lang] || "hi-IN")); else listenReplyDone();
      }
      break;
    case "chat_lang": S.chatLang = m.lang; renderChatLang(); renderSys(); break;
    case "voice_error": if (!m.quiet || !LS.convo) toast(m.text); listenReplyDone(); break;
    case "voice_ignored": listenReplyDone(); break;
    case "live_token": {
      const p = GEM.pending.get(m.id);
      if (p) { GEM.pending.delete(m.id); if (m.error) p.rej(new Error(m.error)); else p.res(m); }
      break;
    }
    case "listen_prompt":
      if (S.mode === "voice") speak(m.text, LANG_BCP[m.lang] || "hi-IN"); else { toast(m.text); listenReplyDone(); }
      break;
    case "chat_cleared": S.chat = []; renderChat(); break;
    case "thinking": $("thinking").hidden = !m.on; hudUpdate(); break;
  }
}

// ---------- Khabrein (Hindi): din mein pehli baar khulne par headlines; beech mein nayi badi khabar / aankda ----------
const NEWS = { asked: false, brief: null, pending: "" };
const NEWS_TOPIC = { current: "Desh-duniya", gold: "Sona", usd: "Dollar", gbp: "Pound", eur: "Euro", data: "Aankde" };
function newsLine(n) { return `${NEWS_TOPIC[n.topic] || "Khabar"}: ${n.headline}${n.figure ? " (" + n.figure + ")" : ""}${n.time && !n.figure ? " — " + n.time : ""}`; }
function newsAsAlert(n) { return { id: "n" + n.ts + Math.random().toString(36).slice(2, 5), ts: n.ts, account: "", kind: "news", text: newsLine(n) }; }
/** Is device par aaj pehli baar khula? Tab headlines maango */
function newsMaybeBrief() {
  if (NEWS.asked || !(S.ai && S.ai.gemini) || store.get("newsDay", "") === todayStr()) return;
  NEWS.asked = true;
  sendWs({ t: "news_brief" });
}
function newsShowBrief(m) {
  if (!m.items || !m.items.length) { NEWS.asked = false; return; } // nahi mili — agli baar phir koshish
  store.set("newsDay", todayStr());
  const text = m.items.map(newsLine).join("\n");
  const msg = { role: "assistant", text: "📰 Aaj ki khaas khabrein\n" + text, model: "Naina · Khabrein (Google Search)", ts: Date.now(), live: true };
  NEWS.brief = { msg, items: m.items };
  S.chat.push(msg); renderChat();
  if (S.mode !== "voice") { toast("Aaj ki khabrein Baat-cheet mein"); return; }
  const say = "Aaj ki khaas khabrein. " + m.items.map((n) => newsLine(n).replace(/\s*\(([^)]*)\)/, ", $1")).join(". ");
  if (!isAndroid && !S.voiceUnlocked) { NEWS.pending = say; toast("Aaj ki khabrein taiyaar — page par click karte hi sunaungi"); }
  else setTimeout(() => speak(say, "hi-IN"), WEL.needed ? 1500 : 0); // swagat ho raha ho to uske baad
}
function newsAnnounce(a) {
  toast("📰 " + a.text);
  if (S.mode === "voice" && (isAndroid || S.voiceUnlocked)) speak("Nayi khabar. " + a.text, "hi-IN");
  if (document.hidden && "Notification" in window && Notification.permission === "granted") {
    try { new Notification("Naina · Khabar", { body: a.text, tag: a.id, silent: S.mode === "voice" }); } catch { /* */ }
  }
}

// ---------- Alert: awaaz / notification (browser aur Windows) ----------
function announce(a) {
  if (isAndroid) return; // Android app khud bolta hai (screen band ho tab bhi)
  if (S.mode === "voice") speak(a.text, "en-IN");
  if (document.hidden && "Notification" in window && Notification.permission === "granted") {
    try { new Notification("Naina", { body: a.text, tag: "a" + a.id, silent: S.mode === "voice" }); } catch { /* */ }
  }
}
// Ladki ki awaaz apne aap: naam se pehchaan (Edge/Chrome/Windows ki jaani-maani awaazein)
const FEMALE = /(female|woman|swara|neerja|vaani|sapna|pallavi|shruti|aarohi|dhwani|tanishaa|sobhana|subhasini|kalpana|heera|aditi|raveena|lekha|zira|priya|ananya|kavya|meera|sunita|veena|lata|sangeeta|google\s)/i;
const MALE = /(\bmale\b|\bman\b|madhur|prabhat|ojas|gagan|valluvar|mohan|manohar|niranjan|bashkar|midhun|hemant|ravi|kumar|rishi|arjun|google uk english male)/i;
function voicesFor(bcp47) {
  const lang = bcp47.slice(0, 2).toLowerCase();
  return S.voices.filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith(lang));
}
function pickVoice(bcp47) {
  const list = voicesFor(bcp47);
  if (!list.length) return null;
  const score = (v) => (FEMALE.test(v.name) && !/\bmale\b/i.test(v.name) ? 3 : 0) + (MALE.test(v.name) && !/female/i.test(v.name) ? -10 : 0)
    + (v.lang.replace("_", "-").toLowerCase() === bcp47.toLowerCase() ? 1 : 0) + (/natural|online|neural/i.test(v.name) ? 1 : 0);
  return list.slice().sort((a, b) => score(b) - score(a))[0];
}
function loadVoices() {
  if (!("speechSynthesis" in window)) return;
  S.voices = speechSynthesis.getVoices();
  const list = voicesFor("en-IN").concat(voicesFor("hi-IN"));
  const auto = pickVoice("en-IN") || pickVoice("en-GB");
  const saved = store.get("alertVoice", "");
  $("voiceSel").innerHTML = '<option value="">Apne aap (ladki ki awaaz)' + (auto ? " — " + esc(auto.name) : "") + "</option>"
    + list.map((v) => `<option value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})</option>`).join("");
  if (saved && list.some((v) => v.name === saved)) $("voiceSel").value = saved;
  const femaleHindi = voicesFor("hi-IN").some((v) => !MALE.test(v.name));
  $("noHindi").hidden = femaleHindi || S.voices.length === 0;
}
if ("speechSynthesis" in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; setTimeout(loadVoices, 900); }
// ---------- Saaf awaaz: Gemini Live (Jarvis wala tareeqa) ----------
// Text Gemini ko jaata hai, Gemini insaan jaisi ladki ki awaaz mein bolkar audio bhejta hai, app chalati hai.
// Gemini na chale (key nahi / roz ki had khatam / net) to apne aap device ki awaaz.
const GEM = { failUntil: 0, ctx: null, queue: Promise.resolve(), pending: new Map(), seq: 0, current: null, busy: 0 };
const LANG_NAME = { "hi-IN": "Hindi", "pa-IN": "Punjabi", "kn-IN": "Kannada", "ta-IN": "Tamil", "te-IN": "Telugu", "mr-IN": "Marathi", "gu-IN": "Gujarati", "bn-IN": "Bengali", "ml-IN": "Malayalam", "or-IN": "Odia", "en-IN": "Indian English" };
function gemAudioCtx() {
  if (!GEM.ctx) { try { GEM.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (GEM.ctx.state === "suspended") GEM.ctx.resume().catch(() => {});
  return GEM.ctx;
}
function liveToken(conversation = false) {
  return new Promise((res, rej) => {
    const id = ++GEM.seq;
    GEM.pending.set(id, { res, rej });
    if (!S.ws || S.ws.readyState !== 1) { GEM.pending.delete(id); rej(new Error("offline")); return; }
    S.ws.send(JSON.stringify({ t: "live_token", id, conversation }));
    setTimeout(() => { if (GEM.pending.has(id)) { GEM.pending.delete(id); rej(new Error("timeout")); } }, 10000);
  });
}
// Bolne ka judaav (TTS) bhi pehle se taiyaar rehta hai (ek "spare" judaav) — bolna turant (~0.5 sec) shuru.
// Har baat apne saaf judaav par (kabhi galti se jawab na dene lage); bolte hi agla spare taiyaar.
const TTS = { s: null, lastOpen: 0 };
const TTS_SYS = "You are a text-to-speech voice for Naina, a warm Indian female assistant. For every message you receive, speak the provided text exactly as written, naturally and clearly, at a moderate pace, with native pronunciation of its language. Never answer, comment on, translate, shorten or add to the text — only read it aloud.";
function ttsClose(s) {
  if (!s || s.closed) return;
  s.closed = true;
  try { if (s.ws && s.ws.readyState < 2) s.ws.close(1000); } catch { /* */ }
  if (TTS.s === s) TTS.s = null;
}
function ttsOpen() {
  const cur = TTS.s;
  if (cur && !cur.closed && !cur.used) {
    if (Date.now() - cur.born < 8 * 60000) return cur.ready; // taaza spare
    ttsClose(cur); // ~8 min purana — naya
  }
  const s = { closed: false, ws: null, job: null, born: Date.now(), used: false, ready: null };
  TTS.s = s; TTS.lastOpen = Date.now();
  s.ready = liveToken().then((tk) => new Promise((res, rej) => {
    if (s.closed) { rej(new Error("closed")); return; }
    const ws = new WebSocket(GEM_WS + encodeURIComponent(tk.token)); s.ws = ws;
    const t = setTimeout(() => { rej(new Error("setup timeout")); ttsClose(s); }, 15000);
    ws.onopen = () => ws.send(JSON.stringify({ setup: {
      model: "models/" + tk.model,
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: tk.voice || "Kore" } } } },
      systemInstruction: { parts: [{ text: TTS_SYS }] },
    } }));
    ws.onmessage = async (e) => {
      let m; try { m = JSON.parse(typeof e.data === "string" ? e.data : await e.data.text()); } catch { return; }
      if (m.error) { const j = s.job; ttsClose(s); rej(new Error(m.error.message || "gemini")); if (j) j.fail(new Error(m.error.message || "gemini")); return; }
      if (m.setupComplete) { clearTimeout(t); res(s); return; }
      if (m.serverContent && s.job) s.job.onContent(m.serverContent);
    };
    const gone = () => { clearTimeout(t); const j = s.job; ttsClose(s); rej(new Error("closed")); if (j) j.closed(); };
    ws.onerror = gone; ws.onclose = gone;
  }));
  s.ready.catch(() => {});
  return s.ready;
}
function geminiSay(text, langName) {
  return ttsOpen().then((s) => new Promise((resolve, reject) => {
    const ctx = gemAudioCtx();
    if (!ctx) { reject(new Error("no audio")); return; }
    if (s.closed || !s.ws || s.ws.readyState !== 1) { reject(new Error("closed")); return; }
    const sources = new Set();
    let next = 0, done = false, gotAudio = false, turnDone = false;
    const finish = (ok, err) => {
      if (done) return; done = true; clearTimeout(timer); GEM.current = null;
      if (s.job === job) s.job = null;
      ttsClose(s); // yeh judaav kaam aa gaya — agla spare turant
      if (ok) { setTimeout(() => { if (!TTS.s || TTS.s.closed) ttsOpen(); }, 30); resolve(true); } else reject(err || new Error("gemini"));
    };
    const maybeEnd = () => { if (turnDone && sources.size === 0) finish(gotAudio, new Error("no audio")); };
    const timer = setTimeout(() => { ttsClose(s); finish(gotAudio, new Error("timeout")); }, 90000);
    const job = {
      onContent(sc) {
        for (const part of (sc.modelTurn && sc.modelTurn.parts) || []) {
          const d = part && part.inlineData && part.inlineData.data;
          if (typeof d !== "string") continue;
          const bin = atob(d), n = Math.floor(bin.length / 2);
          if (!n) continue;
          const buf = ctx.createBuffer(1, n, 24000), ch = buf.getChannelData(0);
          for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v >= 32768) v -= 65536; ch[i] = v / 32768; }
          const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
          const at = Math.max(ctx.currentTime + 0.03, next); next = at + buf.duration;
          hudAudio(ch, at);
          sources.add(src); gotAudio = true;
          src.onended = () => { sources.delete(src); maybeEnd(); };
          src.start(at);
        }
        if (sc.turnComplete) { turnDone = true; maybeEnd(); }
      },
      fail(err) { finish(gotAudio, err); },
      closed() { if (gotAudio) { turnDone = true; maybeEnd(); } else finish(false, new Error("closed")); },
    };
    s.job = job; s.used = true;
    // Chup karo: is judaav ko band karo (iska baaki audio na aaye); agli baar naya judaav
    GEM.current = { stop: () => { sources.forEach((x) => { try { x.stop(); } catch { /* */ } }); sources.clear(); ttsClose(s); finish(true); } };
    s.ws.send(JSON.stringify({ realtimeInput: { text: "Read this text aloud exactly as written" + (langName ? " (" + langName + ")" : "") + ", without adding anything:\n" + text } }));
  }));
}
function setSpeaking(on) {
  HUD.speaking = on; hudUpdate();
  if (on) { LS.echoFloor = 0; LS.bargeRun = 0; }
  if (isAndroid) { safe(() => bridge.setSpeaking(on)); return; }
  LS.speaking = on;
  if (!on) { LS.speakTail = Date.now() + 400; listenReplyDone(); }
}
function stopSpeaking() {
  if (GEM.current) GEM.current.stop();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  if (isAndroid) safe(() => bridge.stopSpeaking());
  // Seedhi baat mein Naina bol rahi ho to chup (is jawab ka baaki hissa nahi bajega; baat chalti rahegi)
  if (liveActive() && LIVE.s.speaking) { LIVE.s.muteTurn = true; liveStopPlayback(LIVE.s); }
}

// ---------- Seedhi awaaz wali baat-cheet: Gemini Live (Jarvis jaisi, real-time) ----------
// "Naina" bolte hi Gemini Live se seedha judaav: aapki awaaz seedhe Gemini ko jaati hai, aap chup hote hi
// Naina turant bolna shuru karti hai, aur jo dono bolte hain woh saath saath likha jaata hai.
// Naina ke jawab ke baad 10 second khamoshi = baat khatam (phir "Naina" bolna hoga) — pehle wala qaida.
// Gemini Live na chale to apne aap purana tareeqa (awaaz -> likhna -> jawab -> bolna).
const GEM_WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=";
const LIVE = { s: null, failUntil: 0, draft: null, timer: null, raf: 0, lastOpen: 0 };
const LIVE_IDLE_MS = 10000;
function liveAvailable() {
  if (!(S.ai && S.ai.gemini) || S.mode !== "voice" || Date.now() < LIVE.failUntil || Date.now() < GEM.failUntil) return false;
  if (isAndroid) return typeof bridge.setLive === "function"; // purane APK mein nahi — tab purana tareeqa
  return S.voiceUnlocked && !!(window.AudioContext || window.webkitAudioContext);
}
function liveActive() { return !!(LIVE.s && !LIVE.s.closed); }
function liveConvo() { return liveActive() && LIVE.s.convo; }
function liveQuiet() {
  // Naina seedhi baat mein bol rahi ho, ya swagat abhi chal raha ho, to uske baad
  const busy = () => (LIVE.s && LIVE.s.speaking) || (LIVE.welcoming && Date.now() - LIVE.welcoming < 15000);
  return new Promise((res) => { const t0 = Date.now(); const chk = () => (!busy() || Date.now() - t0 > 60000) ? res() : setTimeout(chk, 200); chk(); });
}
/** Mic ki awaaz (Float32, kisi bhi rate par) -> 16 kHz PCM16 base64 (Gemini ka format) */
function f32ToPcm16B64(f, rate) {
  const ratio = rate / 16000, n = Math.floor(f.length / ratio);
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * ratio, lo = Math.floor(p), hi = Math.min(lo + 1, f.length - 1);
    const x = Math.max(-1, Math.min(1, f[lo] + (f[hi] - f[lo]) * (p - lo)));
    pcm[i] = x < 0 ? x * 0x8000 : x * 0x7fff;
  }
  const b = new Uint8Array(pcm.buffer); let str = "";
  for (let i = 0; i < b.length; i += 0x8000) str += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(str);
}
/** Android ki WAV (16 kHz) se sirf awaaz ka hissa (44 byte ka header hata kar) */
function wavB64ToPcmB64(b64) { try { return btoa(atob(b64).slice(44)); } catch { return ""; } }
function liveOpen() {
  if (liveActive()) return LIVE.s;
  const s = { closed: false, ws: null, ready: false, queue: [], queueLen: 0, speaking: false, sources: new Set(), next: 0,
    user: "", naina: "", lastActivity: Date.now(), convo: false, turnDone: false, onFail: null, born: Date.now() };
  LIVE.s = s; LIVE.lastOpen = Date.now();
  liveToken(true).then((tk) => {
    if (s.closed) return;
    if (!gemAudioCtx()) throw new Error("no audio");
    const ws = new WebSocket(GEM_WS + encodeURIComponent(tk.token)); s.ws = ws;
    const setupTimer = setTimeout(() => { if (!s.ready) liveFail(s, new Error("setup timeout")); }, 15000);
    ws.onopen = () => ws.send(JSON.stringify({ setup: {
      model: "models/" + tk.model,
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: tk.voice || "Kore" } } } },
      systemInstruction: { parts: [{ text: tk.system || "Tum Naina ho, trader ki sahayika." }] },
      // Aap ~0.55 sec chup hue = aapki baat poori (END_SENSITIVITY_HIGH = khamoshi jaldi pakdo) — aapke Mark-LVI Jarvis jaisi setting
      realtimeInputConfig: { automaticActivityDetection: { disabled: false, endOfSpeechSensitivity: "END_SENSITIVITY_HIGH", silenceDurationMs: 550, prefixPaddingMs: 150 } },
      inputAudioTranscription: {}, outputAudioTranscription: {},
      // Khabar / bhav / aankde: Naina khud "khabar_dhundo" bulati hai — server Google News se dhoondh kar deta hai
      tools: [{ functionDeclarations: [{
        name: "khabar_dhundo",
        description: "Google News se taaza khabar, bhav (gold, dollar, pound, euro), aarthik aankde (CPI, NFP, byaaj dar) ya current affairs dhoondho. Jab bhi user koi khabar ya taaza jaankari poochhe.",
        parameters: { type: "OBJECT", properties: { query: { type: "STRING", description: "English search shabd, jaise 'gold price today'" } }, required: ["query"] },
      }] }],
    } }));
    ws.onmessage = async (e) => {
      let m; try { m = JSON.parse(typeof e.data === "string" ? e.data : await e.data.text()); } catch { return; }
      if (m.error) { if (!s.ready) liveFail(s, new Error(m.error.message || "gemini")); else liveClose(s, "error"); return; }
      if (m.toolCall) { liveToolCall(s, m.toolCall); return; }
      if (m.setupComplete) {
        clearTimeout(setupTimer); s.ready = true; s.lastActivity = Date.now();
        for (const d of s.queue) liveSendRaw(s, d);
        s.queue = []; s.queueLen = 0; return;
      }
      if (m.serverContent) liveOnContent(s, m.serverContent);
    };
    ws.onerror = () => { if (!s.ready) liveFail(s, new Error("ws")); };
    ws.onclose = () => { clearTimeout(setupTimer); if (!s.ready) liveFail(s, new Error("closed")); else liveClose(s, "closed"); };
  }).catch((err) => liveFail(s, err));
  return s;
}
/** Naina ne baat ke beech khabar dhoondhne ko kaha: server (Google News) se laakar Gemini ko wapas do */
const SEARCH_WAIT = new Map();
function newsSearchReq(query) {
  return new Promise((res) => {
    const id = "q" + (++GEM.seq);
    if (!S.ws || S.ws.readyState !== 1) { res([]); return; }
    SEARCH_WAIT.set(id, res);
    S.ws.send(JSON.stringify({ t: "news_search", id, query }));
    setTimeout(() => { if (SEARCH_WAIT.has(id)) { SEARCH_WAIT.delete(id); res([]); } }, 9000);
  });
}
function liveToolCall(s, tc) {
  for (const fc of tc.functionCalls || []) {
    s.lastActivity = Date.now(); s.searching = (s.searching || 0) + 1;
    const done = (result) => {
      s.searching--; s.lastActivity = Date.now();
      if (s.closed || !s.ws || s.ws.readyState !== 1) return;
      s.ws.send(JSON.stringify({ toolResponse: { functionResponses: [{ id: fc.id, name: fc.name, response: { result } }] } }));
    };
    if (fc.name !== "khabar_dhundo") { done({ error: "unknown tool" }); continue; }
    newsSearchReq(String((fc.args && fc.args.query) || "")).then((items) => done(items.length ? items : { note: "koi khabar nahi mili" }));
  }
}
function liveSendRaw(s, msg) {
  if (!s.ws || s.ws.readyState !== 1 || s.ws.bufferedAmount > 256000 || !msg) return;
  s.ws.send(msg);
}
/** Gemini ko bhejo (awaaz ya taaza data); judaav abhi ban raha ho to jama karo (~30 sec tak), banne par ek saath */
function liveSend(msg) {
  const s = LIVE.s; if (!s || s.closed || !msg) return;
  if (!s.ready) { if (s.queueLen < 1400000) { s.queue.push(msg); s.queueLen += msg.length; } return; }
  liveSendRaw(s, msg);
}
function liveFeed(b64) {
  if (b64) liveSend(JSON.stringify({ realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: b64 } } }));
}
/** Baat shuru hote hi Naina ko abhi ka taaza haal (judaav pehle se khula tha, tab ka data purana ho sakta hai) */
function liveCtxMsg() {
  const hm = (ts) => new Date(ts * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const accounts = [...S.accounts.values()].map((a) => ({
    account: a.name, floating: a.floating, equity: a.equity, balance: a.balance, currency: a.currency,
    mt5Running: a.running, brokerConnected: a.connected, autoTrading: a.tradeAllowed, pendingOrders: a.ordersCount,
    openPositions: (a.positions || []).map((p) => ({ side: p.type === 0 ? "Buy" : "Sell", lot: p.volume, open: p.price_open, profit: p.profit, comment: p.comment })),
  }));
  const alerts = S.alerts.slice(0, 8).map((a) => `${hm(a.ts)} ${a.text}`).join("\n");
  const text = `[TAAZA DATA — abhi ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. Sirf jaankari ke liye: iska jawab mat do, user ki baat ka intezaar karo.]\n`
    + `Baat-cheet ki bhasha abhi: ${LANG_NATIVE[S.chatLang] || "हिन्दी"} (${S.chatLang || "hi"}) — isi mein jawab do (doosri bhasha par pehle poochhne wala qaida waisa hi).\n`
    + `Accounts abhi: ${JSON.stringify(accounts)}\n` + (LIVE.today ? `Aaj ka saar: ${JSON.stringify(LIVE.today)}\n` : "") + (alerts ? `Haal ke alerts aur khabrein:\n${alerts}\n` : "")
    + (NEWS.brief ? `Aaj ki headlines (user ko sunayi ja chuki): ${NEWS.brief.items.map(newsLine).join(" | ")}` : "");
  return JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: false } });
}
function liveText(s, key, tr) {
  if (!tr || typeof tr.text !== "string" || !tr.text) return false;
  s[key] = tr.finished && tr.text.startsWith(s[key]) ? tr.text : s[key] + tr.text;
  return true;
}
function liveOnContent(s, sc) {
  if (s.closed) return;
  for (const part of (sc.modelTurn && sc.modelTurn.parts) || []) {
    const d = part && part.inlineData && part.inlineData.data;
    if (typeof d === "string") { s.generating = true; livePlay(s, d); }
  }
  let changed = false;
  if (liveText(s, "user", sc.inputTranscription)) { s.lastActivity = Date.now(); changed = true; }
  if (liveText(s, "naina", sc.outputTranscription)) changed = true;
  if (changed) liveDraft(s);
  if (sc.interrupted) { s.generating = false; s.dropOld = false; liveStopPlayback(s); }
  if (sc.turnComplete) { s.turnDone = true; s.muteTurn = false; s.generating = false; s.dropOld = false; LIVE.welcoming = 0; liveCommit(s); liveMaybeQuiet(s); }
}
function livePlay(s, d) {
  if (s.muteTurn || s.dropOld) return; // "Chup karo" dabaya / user beech mein bola — purane jawab ka baaki hissa nahi
  const ctx = gemAudioCtx(); if (!ctx) return;
  const bin = atob(d), n = Math.floor(bin.length / 2);
  if (!n) return;
  const buf = ctx.createBuffer(1, n, 24000), ch = buf.getChannelData(0);
  for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v >= 32768) v -= 65536; ch[i] = v / 32768; }
  const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
  const at = Math.max(ctx.currentTime + 0.02, s.next); s.next = at + buf.duration;
  hudAudio(ch, at);
  s.sources.add(src);
  if (!s.speaking) { s.speaking = true; liveSpeaking(true); }
  src.onended = () => { s.sources.delete(src); liveMaybeQuiet(s); };
  src.start(at);
}
/** Naina bol rahi ho tab mic Gemini ko nahi jaata (apni hi awaaz na sune) — pehle wala qaida */
function liveSpeaking(on) {
  HUD.speaking = on; hudUpdate();
  if (on) { LS.echoFloor = 0; LS.bargeRun = 0; }
  if (isAndroid) { safe(() => bridge.setSpeaking(on)); return; }
  LS.speaking = on;
  if (!on) LS.speakTail = Date.now() + 400;
}
function liveMaybeQuiet(s) {
  if (!s.turnDone || s.sources.size) return;
  s.turnDone = false;
  if (s.speaking) { s.speaking = false; liveSpeaking(false); }
  s.lastActivity = Date.now(); // ab 10 second ki ghadi
}
function liveStopPlayback(s) {
  s.sources.forEach((x) => { try { x.stop(); } catch { /* */ } });
  s.sources.clear(); s.next = 0;
  if (s.speaking) { s.speaking = false; liveSpeaking(false); }
}
function liveDraft(s) {
  LIVE.draft = { user: s.user, naina: s.naina, committed: false };
  if (!LIVE.raf) LIVE.raf = requestAnimationFrame(() => { LIVE.raf = 0; renderChat(); });
}
/** Ek baat poori: likhi hui baat server ko (wahan save hoti hai, bhasha ka lock aage badhta hai) */
function liveCommit(s) {
  const user = s.user.trim(), naina = s.naina.trim();
  s.user = ""; s.naina = "";
  if (!user && !naina) return;
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify({ t: "live_turn", user, assistant: naina }));
  if (LIVE.draft) LIVE.draft.committed = true;
  setTimeout(() => { if (LIVE.draft && LIVE.draft.committed) { LIVE.draft = null; renderChat(); } }, 4000);
}
/** Judaav pehle se khula rakhna kab theek hai: app saamne, mute nahi, awaaz mode, Gemini mile, sunna chal raha ho */
function liveWarmOk() {
  if (!liveAvailable() || !LS.on || !S.connected || document.hidden) return false;
  return isAndroid ? (LS.state === "idle" || LS.state === "convo") : LS.running;
}
function liveTick() {
  const now = Date.now();
  // Bolne wala judaav (alerts, likhe jawab) bhi taiyaar rakho
  if ((!TTS.s || TTS.s.closed) && now - TTS.lastOpen > 5000 && S.ai && S.ai.gemini && S.mode === "voice" && S.connected
      && now > GEM.failUntil && (isAndroid ? !document.hidden : S.voiceUnlocked)) ttsOpen();
  const s = LIVE.s;
  if (!s || s.closed) { if (now - LIVE.lastOpen > 5000 && liveWarmOk()) liveOpen(); return; }
  if (!s.ready) return; // judaav ban raha hai — setup ki apni ghadi (15 sec) sambhalti hai
  if (s.convo) {
    // Naina ke jawab ke baad 10 sec khamoshi = baat khatam (judaav khula rehta hai, agli baar turant)
    if (!s.speaking && !s.searching && now - s.lastActivity > LIVE_IDLE_MS) liveEndConvo(s);
    return;
  }
  if (!liveWarmOk()) { liveClose(s, "idle"); return; }
  if (now - s.born > 8 * 60000 && !s.speaking) liveClose(s, "rotate"); // ~8 min baad naya judaav (taaza jaankari ke saath)
}
/** Baat khatam — par judaav band nahi; wapas "Naina" naam ka intezaar */
function liveEndConvo(s) {
  liveCommit(s);
  s.convo = false; s.onFail = null; s.lastActivity = Date.now();
  LS.convo = false; LS.awaiting = false;
  if (isAndroid) safe(() => bridge.setLive(false));
  else setListenUi(LS.running ? "idle" : "off");
}
/** Gemini Live shuru hi nahi hua: thodi der purana tareeqa (had khatam = 10 min, warna 1 min) */
function liveFail(s, err) {
  if (s.closed) return;
  s.closed = true;
  try { s.ws && s.ws.close(); } catch { /* */ }
  if (LIVE.s === s) LIVE.s = null;
  LIVE.failUntil = Date.now() + (/quota|429|RESOURCE/i.test(String(err && err.message)) ? 600000 : 60000);
  liveStopPlayback(s);
  if (s.convo) {
    const fb = s.onFail; s.onFail = null;
    if (fb) fb();
  }
}
/** Baat khatam (10 sec khamoshi / mute / judaav toota) — wapas "Naina" naam ka intezaar */
function liveClose(s, reason) {
  if (!s || s.closed) return;
  s.closed = true;
  liveCommit(s);
  liveStopPlayback(s);
  try { if (s.ws && s.ws.readyState < 2) s.ws.close(1000); } catch { /* */ }
  if (LIVE.s === s) LIVE.s = null;
  if (s.convo) {
    LS.convo = false; LS.awaiting = false;
    if (isAndroid) safe(() => bridge.setLive(false));
    else setListenUi(LS.running ? "idle" : "off");
    if (reason === "error" || reason === "closed") toast('Baat ka judaav toot gaya — "Naina" bolkar phir shuru karo');
  }
}
/** Seedhi baat shuru: pehli awaaz (naam wali baat) ke saath */
function liveBegin(initial, onFail) {
  const s = liveOpen();
  s.convo = true; s.onFail = onFail || null; s.lastActivity = Date.now();
  liveSend(liveCtxMsg()); // pehle taaza data, phir aapki awaaz
  for (const b of initial) liveFeed(b);
  return s;
}
// Android: phone ka mic (VoiceEngine) awaaz bhejta hai
window.onAndroidMic = (b64, loud) => { const s = LIVE.s; if (!s || s.closed || !s.convo) return; if (loud) s.lastActivity = Date.now(); hudMic(loud ? 0.12 : 0.01); liveFeed(b64); };
window.onAndroidWakeEarly = () => { if (!LS.convo && !liveActive() && liveAvailable()) liveOpen(); }; // naam suna — judaav pehle se bana lo
LIVE.timer = setInterval(liveTick, 500);

/** Bolo: bcp47 = kis bhasha mein (alerts "en-IN", baat-cheet usi bhasha mein) */
function speak(text, bcp47 = "en-IN", force = false) {
  const clean = String(text).replace(/```[\s\S]*?```/g, " ").replace(/[*#|_`>]/g, " ").trim();
  if (!clean || (S.mode !== "voice" && !force)) return;
  if (S.ai && S.ai.gemini && Date.now() > GEM.failUntil && (isAndroid || S.voiceUnlocked)) {
    GEM.busy++;
    GEM.queue = GEM.queue.then(async () => {
      await liveQuiet(); // seedhi baat mein Naina bol rahi ho to uske baad
      setSpeaking(true);
      try { await geminiSay(clean, LANG_NAME[bcp47]); setSpeaking(false); }
      catch (e) {
        // Gemini nahi chala: thodi der device ki awaaz (had khatam ho to 10 min, warna 1 min)
        GEM.failUntil = Date.now() + (/quota|429|RESOURCE/i.test(String(e && e.message)) ? 600000 : 60000);
        setSpeaking(false);
        deviceSpeak(clean, bcp47);
      } finally { GEM.busy--; }
    }).catch(() => {});
    return;
  }
  deviceSpeak(clean, bcp47);
}
/** Device ki apni awaaz (Gemini na ho tab) */
function deviceSpeak(clean, bcp47) {
  if (isAndroid) { safe(() => bridge.speak(clean, bcp47)); return; }
  if (!("speechSynthesis" in window) || !S.voiceUnlocked) return;
  const manual = bcp47 === "en-IN" ? S.voices.find((x) => x.name === $("voiceSel").value) : null;
  const v = manual || pickVoice(bcp47);
  // Lamba jawab chhote tukdon mein bolo — Chrome/Edge lambi line ko beech mein kaat dete hain
  const parts = splitForSpeech(clean);
  parts.forEach((part, i) => {
    const u = new SpeechSynthesisUtterance(part);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = bcp47;
    u.rate = Number(store.get("rate", "1"));
    u.onstart = () => { LS.speaking = true; HUD.speaking = true; hudUpdate(); };
    const last = i === parts.length - 1;
    u.onend = u.onerror = () => { if (last || !speechSynthesis.speaking) { LS.speaking = false; HUD.speaking = false; hudUpdate(); LS.speakTail = Date.now() + 400; listenReplyDone(); } };
    try { speechSynthesis.speak(u); } catch { /* */ }
  });
}
/** Vakya ke ant (। . ! ? \n) par todo; har tukda ~180 akshar tak, lamba vakya comma/space par */
function splitForSpeech(text) {
  const sentences = text.split(/(?<=[।.!?\n])\s+/).map((x) => x.trim()).filter(Boolean);
  const out = [];
  for (let s of sentences) {
    while (s.length > 180) {
      let cut = Math.max(s.lastIndexOf(",", 180), s.lastIndexOf("، ", 180), s.lastIndexOf(" ", 180));
      if (cut < 60) cut = 180;
      out.push(s.slice(0, cut + 1).trim()); s = s.slice(cut + 1).trim();
    }
    if (s) {
      if (out.length && out[out.length - 1].length + s.length < 180) out[out.length - 1] += " " + s; else out.push(s);
    }
  }
  return out.length ? out : [text];
}
/** Browser awaaz/mic sirf kisi click ke baad chalne deta hai — ek baar chalu karo */
function unlockAudio() {
  if (S.voiceUnlocked) return;
  S.voiceUnlocked = true; $("unlock").hidden = true;
  gemAudioCtx();
  startListening().then(() => setTimeout(() => {
    welcomeMaybe(); // pehle swagat
    if (NEWS.pending) { const t = NEWS.pending; NEWS.pending = ""; speak(t, "hi-IN"); } // phir aaj ki khabrein (swagat ke baad bajegi)
  }, 300));
}
$("unlockBtn").onclick = () => {
  unlockAudio();
  speak("Voice alerts are on.", "en-IN", true);
  if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
};
// Page par pehla click/tap hi kaafi: alag se "Awaaz chalu karo" dabane ki zaroorat nahi
document.addEventListener("pointerdown", () => { if (!isAndroid && S.hub && !S.voiceUnlocked && (S.mode === "voice" || LS.on)) unlockAudio(); }, true);
$("voiceSel").onchange = () => store.set("alertVoice", $("voiceSel").value);
$("rate").value = store.get("rate", "1"); $("rateV").textContent = Number($("rate").value).toFixed(1);
$("rate").oninput = () => { store.set("rate", $("rate").value); $("rateV").textContent = Number($("rate").value).toFixed(1); };
$("testVoice").onclick = () => {
  if (!isAndroid) { S.voiceUnlocked = true; $("unlock").hidden = true; }
  gemAudioCtx();
  speak("Gold account: Sell S3 opened, lot 0.04. Floating is minus 85 dollars.", "en-IN", true);
  speak("नमस्ते, मैं नैना हूँ, आपके ट्रेड की आँख।", "hi-IN", true);
};

// ---------- Mode: Awaaz + notification / Sirf notification ----------
function setMode(m) {
  S.mode = m;
  if (isAndroid) safe(() => bridge.setMode(m)); else store.set("mode", m);
  if (m !== "voice") { stopSpeaking(); liveClose(LIVE.s, "mute"); }
  if (!isAndroid) $("unlock").hidden = S.voiceUnlocked || !(m === "voice" || LS.on);
  renderMode();
  toast(m === "voice" ? "Awaaz + notification chalu" : "Meeting mode: sirf notification, awaaz band");
}
function renderMode() {
  $("modeBtn").textContent = S.mode === "voice" ? "🔊 Awaaz" : "🔕 Meeting";
  for (const b of $("modeSeg").querySelectorAll("button")) b.classList.toggle("on", b.dataset.m === S.mode);
  $("voiceBox").hidden = false;
}
$("modeBtn").onclick = () => setMode(S.mode === "voice" ? "notify" : "voice");
$("modeSeg").onclick = (e) => { const b = e.target.closest("button"); if (b) setMode(b.dataset.m); };
window.onAndroidModeChanged = (m) => { S.mode = m; renderMode(); }; // notification se badla to

// ---------- Tabs ----------
// Bada screen (Windows): baayein aadhi screen Naina ka gola, daayein upar baat-cheet aur neeche report (hamesha).
// Baaki tabs (Live, Alerts, Report, Settings, Jodna) daayein hisse ke upar khulte hain — "✕ Wapas" se band.
// Phone: neeche tabs; gola sirf Live aur Baat-cheet par (jagah bachane ke liye).
const WIDE = window.matchMedia("(min-width: 1100px)");
const TAB_TITLE = { live: "▸ LIVE ACCOUNTS", alerts: "▸ ALERTS", report: "▸ REPORT", settings: "▸ SETTINGS", link: "▸ JODNA" };
function applyTabs() {
  if (WIDE.matches) { if (S.tab === "chat") S.tab = "home"; }
  else if (S.tab === "home") S.tab = "live";
  for (const x of document.querySelectorAll(".tabs button")) x.classList.toggle("on", x.dataset.tab === S.tab);
  for (const s of document.querySelectorAll(".tab")) s.hidden = s.id !== "tab-" + S.tab && !(WIDE.matches && s.id === "tab-chat");
  $("core").hidden = !WIDE.matches && S.tab !== "live" && S.tab !== "chat";
  document.querySelector("main").hidden = WIDE.matches ? S.tab === "home" : S.tab === "chat"; // phone: khaali jagah na bache
  $("ovlTitle").textContent = TAB_TITLE[S.tab] || "";
}
$("ovlClose").onclick = () => { S.tab = "home"; applyTabs(); };
WIDE.addEventListener ? WIDE.addEventListener("change", applyTabs) : WIDE.addListener(applyTabs);
document.querySelector(".tabs").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  S.tab = b.dataset.tab;
  applyTabs();
  if (S.tab === "report") requestReport();
  if (S.tab === "chat") setTimeout(() => window.scrollTo(0, document.body.scrollHeight), 50);
};

// ---------- Render ----------
function renderAll() { renderAccSelects(); renderLive(); renderAlerts(); renderDays(); renderChat(); renderSettings(); renderDocs(); renderSys(); }
const money = (n, cur) => (n === null || n === undefined || n === "") ? "—" : `${Number(n) < 0 ? "−" : ""}${Math.abs(Number(n)).toLocaleString("en-IN", { maximumFractionDigits: 2 })}${cur ? " " + cur : ""}`;
const ago = (ts) => { if (!ts) return "kabhi nahi"; const s = Math.max(0, Math.floor(Date.now() / 1000 - ts)); return s < 60 ? `${s} sec pehle` : s < 3600 ? `${Math.floor(s / 60)} min pehle` : `${Math.floor(s / 3600)} ghante pehle`; };
const timeOf = (ts) => new Date(ts * 1000).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });

function renderAccSelects() {
  const accs = [...S.accounts.values()];
  $("accChips").innerHTML = [`<button data-a="" class="${S.accFilter ? "" : "on"}">Sab (${accs.length})</button>`]
    .concat(accs.map((a) => `<button data-a="${esc(a.id)}" class="${S.accFilter === a.id ? "on" : ""}">${esc(a.name)}</button>`)).join("");
  const opts = `<option value="">Sab accounts</option>` + accs.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
  const cur = $("alertAcc").value; $("alertAcc").innerHTML = opts; $("alertAcc").value = cur;
}
$("accChips").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; S.accFilter = b.dataset.a; renderAccSelects(); renderLive(); };

function renderLive() {
  renderSide();
  const s = S.settings || {};
  const accs = [...S.accounts.values()].filter((a) => !S.accFilter || a.id === S.accFilter);
  $("liveEmpty").hidden = S.accounts.size > 0;
  $("accCards").innerHTML = accs.map((a) => {
    const stale = Date.now() / 1000 - (a.lastSeen || 0) > (s.silentMin || 3) * 60;
    const fl = Number(a.floating || 0);
    const pct = a.floatLimit ? Math.min(100, Math.max(0, (fl / a.floatLimit) * 100)) : 0;
    const groups = {};
    for (const p of a.positions || []) {
      const g = (s.magicNames || {})[String(p.magic)] || (p.magic ? "magic " + p.magic : "haath se");
      (groups[g] ||= []).push(p);
    }
    const posHtml = Object.entries(groups).map(([g, ps]) => `
      <div class="scroll"><table><thead><tr><th>${esc(g)}</th><th>Side</th><th class="n">Lot</th><th class="n">Price</th><th class="n">P/L</th></tr></thead><tbody>
      ${ps.sort((x, y) => x.profit - y.profit).map((p) => `<tr><td>${esc(p.comment || "#" + p.ticket)}</td><td>${p.type === 0 ? "Buy" : "Sell"}</td><td class="n">${esc(p.volume)}</td><td class="n">${esc(p.price_open)}</td><td class="n ${p.profit < 0 ? "neg" : "pos"}">${money(p.profit)}</td></tr>`).join("")}
      </tbody></table></div>`).join("");
    return `<article class="acc">
      <div class="acc-h"><div><div class="acc-name">${esc(a.name)}</div><div class="muted small">${esc(a.login)} · ${esc(a.server)} · ${esc(a.host || "")}</div></div>
      <div class="stat">
        <span><i class="dot ${stale ? "off" : "on"}"></i>${stale ? "Data ruka" : "Live"} (${ago(a.lastSeen)})</span>
        <span><i class="dot ${a.running ? "on" : "off"}"></i>MT5</span>
        <span><i class="dot ${a.connected ? "on" : "off"}"></i>Broker</span>
        <span><i class="dot ${a.tradeAllowed ? "on" : "warn"}"></i>AutoTrading</span>
      </div></div>
      <div class="float ${fl < 0 ? "neg" : "pos"}">${money(fl, a.currency)}</div>
      <div class="muted small">Floating · had ${money(a.floatLimit)} tak ${Math.round(pct)}%</div>
      <div class="meter"><i style="width:${pct}%"></i></div>
      <div class="nums">
        <div><small>Balance</small><b>${money(a.balance)}</b></div>
        <div><small>Equity</small><b>${money(a.equity)}</b></div>
        <div><small>Khuli trades</small><b>${(a.positions || []).length}</b></div>
        <div><small>Pending orders</small><b>${esc(a.ordersCount ?? 0)}</b></div>
      </div>
      ${posHtml}
    </article>`;
  }).join("");
}

function renderAlerts() {
  renderHudAlerts();
  const acc = $("alertAcc").value, kind = $("alertKind").value;
  const name = (id) => S.accounts.get(id)?.name || id;
  const list = S.alerts.filter((a) => (!acc || a.account === acc) && (!kind || a.kind === kind)).slice(0, 200);
  $("alertList").innerHTML = list.length ? list.map((a) => `<li class="${esc(a.kind)}">
    <div class="t">${timeOf(a.ts)} · ${esc(name(a.account))}</div><div>${esc(a.text)}</div>
    ${a.detail ? `<details><summary>Detail</summary><pre>${esc(a.detail)}</pre></details>` : ""}</li>`).join("") : '<li class="muted">Abhi koi alert nahi.</li>';
}
$("alertAcc").onchange = renderAlerts; $("alertKind").onchange = renderAlerts;

function todayStr() { const off = (S.settings?.tzOffsetMin ?? 330) * 60000; return new Date(Date.now() + off).toISOString().slice(0, 10); }
function renderDays() {
  const t = todayStr();
  const days = [t, ...S.days.filter((d) => d !== t)];
  const cur = $("repDay").value;
  $("repDay").innerHTML = days.map((d) => `<option value="${esc(d)}">${d === t ? "Aaj (" + esc(d) + ")" : esc(d)}</option>`).join("");
  if (cur && days.includes(cur)) $("repDay").value = cur;
}
function requestReport() { $("tradeBody").hidden = true; $("repBody").hidden = false; $("repBody").innerHTML = '<p class="muted">Report aa rahi hai…</p>'; sendWs({ t: "get_report", day: $("repDay").value || todayStr() }); }
$("repDay").onchange = requestReport;
$("repTrades").onclick = () => { sendWs({ t: "get_trades", day: $("repDay").value || todayStr() }); };
function renderReport(day, items) {
  if (!items.length) { $("repBody").innerHTML = `<p class="empty">${esc(day)} ka koi data nahi.</p>`; return; }
  $("repBody").innerHTML = items.map((r) => {
    const errs = Object.entries(r.errorCounts || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span class="tag">${esc(k)} × ${n}</span>`).join("") || "—";
    const strat = Object.entries(r.byStrategy || {}).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${v.opens}</td><td class="n">${v.closes}</td><td class="n ${v.realized < 0 ? "neg" : "pos"}">${money(v.realized)}</td></tr>`).join("");
    return `<div class="sum"><h3>${esc(r.name)} ${r.live ? '<span class="tag">abhi tak (live)</span>' : '<span class="tag">saar</span>'}</h3>
      <div class="kv">
        <div><small>Realized</small><b class="${r.realized < 0 ? "neg" : "pos"}">${money(r.realized)}</b></div>
        <div><small>Max floating</small><b class="neg">${money(r.maxFloat)}</b><small>${r.maxFloatTs ? timeOf(r.maxFloatTs) : ""}</small></div>
        <div><small>Trades lagi (Buy/Sell)</small><b>${r.opens} (${r.opensBuy}/${r.opensSell})</b></div>
        <div><small>Trades kati</small><b>${r.closes}</b></div>
        <div><small>Sabse bada lot</small><b>${esc(r.maxLot)}</b></div>
        <div><small>Khaas shabd (jaise cycle)</small><b>${esc(r.keywordHits)}</b></div>
        <div><small>Balance shuru → ant</small><b>${money(r.balanceStart)} → ${money(r.balanceEnd)}</b></div>
      </div>
      <p class="small">Errors: ${errs}</p>
      ${strat ? `<div class="scroll"><table><thead><tr><th>Strategy</th><th class="n">Lagi</th><th class="n">Kati</th><th class="n">Realized</th></tr></thead><tbody>${strat}</tbody></table></div>` : ""}
    </div>`;
  }).join("");
}
function renderTrades(day, rows) {
  $("tradeBody").hidden = false; $("repBody").hidden = true;
  const name = (id) => S.accounts.get(id)?.name || id;
  $("tradeBody").innerHTML = `<div class="bar"><button id="backRep">← Report par wapas</button></div>
    <p class="muted small">${esc(day)} · ${rows.length} deals</p>
    <div class="scroll"><table><thead><tr><th>Waqt</th><th>Account</th><th>Side</th><th>In/Out</th><th class="n">Lot</th><th class="n">Price</th><th class="n">P/L</th><th>Comment</th></tr></thead><tbody>
    ${rows.map((t) => `<tr><td>${timeOf(t.ts)}</td><td>${esc(name(t.account))}</td><td>${esc(t.side)}</td><td>${t.entry === "in" ? "lagi" : "kati"}</td><td class="n">${esc(t.volume)}</td><td class="n">${esc(t.price)}</td><td class="n ${t.profit < 0 ? "neg" : "pos"}">${t.entry === "in" ? "" : money(Number(t.profit) + Number(t.swap) + Number(t.commission))}</td><td>${esc(t.comment)}</td></tr>`).join("")}
    </tbody></table></div>`;
  $("backRep").onclick = () => { $("tradeBody").hidden = true; $("repBody").hidden = false; };
}

// ---------- Baat-cheet ----------
function renderChat() {
  renderChatLang();
  const ai = S.ai || {};
  $("aiInfo").textContent = ai.gemini ? "AI aur awaaz: Gemini — \"Naina\" bolkar seedhi baat (free khatam hone par Workers AI + device ki awaaz)" : ai.workers ? "AI: Workers AI (Gemini key nahi lagi — awaaz device ki)" : "";
  const d = LIVE.draft;
  const live = d ? (d.user ? `<div class="msg user live">${esc(d.user)}</div>` : "") + (d.naina ? `<div class="msg assistant live">${esc(d.naina)}<div class="meta">Naina bol rahi hai…</div></div>` : "") : "";
  $("msgs").innerHTML = (S.chat.map((m, i) => {
    const parts = String(m.text).split(/```(?:set|ini)?\n?([\s\S]*?)```/g);
    const body = parts.map((p, j) => j % 2 ? `<pre>${esc(p.trim())}</pre><div class="setbtns"><button data-copyset="${i}:${j}">Copy</button><button data-saveset="${i}:${j}">.set file save karo</button></div>` : esc(p)).join("");
    const meta = m.role === "assistant" && m.model ? `<div class="meta">${esc(m.model)}${m.note ? " · " + esc(m.note) : ""}</div>` : "";
    return `<div class="msg ${m.role === "user" ? "user" : "assistant"}">${body}${meta}</div>`;
  }).join("") + live) || '<p class="muted">Kuch bhi poochho — jaise "aaj ka hisaab batao", "kal floating kab sabse zyada tha?", ya "floating −200 se kam rakhne wali set file bana do".</p>';
  if (S.tab === "chat") window.scrollTo(0, document.body.scrollHeight);
  if (WIDE.matches) { const box = $("msgs"); box.scrollTop = box.scrollHeight; }
}
function setBlock(ref) {
  const [i, j] = ref.split(":").map(Number);
  const parts = String(S.chat[i]?.text || "").split(/```(?:set|ini)?\n?([\s\S]*?)```/g);
  return (parts[j] || "").trim();
}
$("msgs").onclick = async (e) => {
  const c = e.target.closest("[data-copyset]"), sv = e.target.closest("[data-saveset]");
  if (c) { try { await navigator.clipboard.writeText(setBlock(c.dataset.copyset)); toast("Copy ho gaya"); } catch { toast("Copy nahi hua"); } }
  if (sv) saveFile(`Naina_${new Date().toISOString().slice(0, 10)}.set`, setBlock(sv.dataset.saveset));
};
function saveFile(name, text) {
  if (isAndroid) { const ok = safe(() => bridge.saveFile(name, text)); toast(ok ? "Downloads folder mein save ho gayi" : "Save nahi hui"); return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text.replace(/\n/g, "\r\n")], { type: "text/plain" }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
$("chatForm").onsubmit = (e) => {
  e.preventDefault();
  const t = $("chatIn").value.trim(); if (!t) return;
  if (sendWs({ t: "chat", text: t })) $("chatIn").value = "";
};
$("chatIn").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer:coarse)").matches) { e.preventDefault(); $("chatForm").requestSubmit(); } });

// Bol kar poochhna: awaaz record karke agent ko (Whisper bhasha khud pehchaanta hai)
const LANG_BCP = { hi: "hi-IN", pa: "pa-IN", kn: "kn-IN", ta: "ta-IN", te: "te-IN", mr: "mr-IN", gu: "gu-IN", bn: "bn-IN", ml: "ml-IN", or: "or-IN", en: "en-IN" };
const LANG_NATIVE = { hi: "हिन्दी", pa: "ਪੰਜਾਬੀ", kn: "ಕನ್ನಡ", ta: "தமிழ்", te: "తెలుగు", mr: "मराठी", gu: "ગુજરાતી", bn: "বাংলা", ml: "മലയാളം", or: "ଓଡ଼ିଆ", en: "English" };
function renderChatLang() { $("chatLang").textContent = "Baat-cheet ki bhasha: " + (LANG_NATIVE[S.chatLang] || S.chatLang || "हिन्दी"); }
let recState = null; // { stream, ctx, src, proc, chunks, rate, timer }
async function startRec() {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }); }
  catch { toast("Mic ki ijazat nahi mili"); return; }
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  proc.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
  src.connect(proc); proc.connect(ctx.destination);
  recState = { stream, ctx, src, proc, chunks, rate: ctx.sampleRate, timer: setTimeout(stopRec, 30000) };
  $("micBtn").classList.add("rec"); $("micBtn").textContent = "⏹";
  stopSpeaking();
}
function toWav16k(chunks, rate) {
  let len = 0; for (const c of chunks) len += c.length;
  const all = new Float32Array(len); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  const ratio = rate / 16000, outLen = Math.floor(all.length / ratio);
  const buf = new ArrayBuffer(44 + outLen * 2), dv = new DataView(buf);
  const w = (p, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(p + i, str.charCodeAt(i)); };
  w(0, "RIFF"); dv.setUint32(4, 36 + outLen * 2, true); w(8, "WAVE"); w(12, "fmt "); dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, 16000, true); dv.setUint32(28, 32000, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, "data"); dv.setUint32(40, outLen * 2, true);
  for (let i = 0; i < outLen; i++) { const v = Math.max(-1, Math.min(1, all[Math.floor(i * ratio)])); dv.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
  return new Uint8Array(buf);
}
function stopRec() {
  const r = recState; if (!r) return; recState = null;
  clearTimeout(r.timer);
  try { r.proc.disconnect(); r.src.disconnect(); r.stream.getTracks().forEach((t) => t.stop()); r.ctx.close(); } catch { /* */ }
  $("micBtn").classList.remove("rec"); $("micBtn").textContent = "🎤";
  const samples = r.chunks.reduce((a, c) => a + c.length, 0);
  if (samples < r.rate * 0.6) { toast("Bahut chhoti recording — mic dabakar bolo, phir dobara dabao"); return; }
  const wav = toWav16k(r.chunks, r.rate);
  let bin = ""; for (let i = 0; i < wav.length; i += 0x8000) bin += String.fromCharCode.apply(null, wav.subarray(i, i + 0x8000));
  if (sendWs({ t: "voice", audio: btoa(bin) })) toast("Sun liya, samajh rahi hoon…");
}
$("micBtn").onclick = async () => {
  if (recState) { stopRec(); return; }
  if (liveConvo()) { toast("Baat chal rahi hai — boliye"); return; }
  // Browser: awaaz chalu nahi thi to abhi chalu karo aur mic kholo — taaki 🎤 se bhi seedhi (tez) baat ho
  if (!isAndroid) { unlockAudio(); if (LS.on && !LS.running) await startListening(); }
  // Sunna chal raha ho aur Gemini Live mile to bina naam seedhi baat shuru
  if (liveAvailable() && (isAndroid ? safe(() => bridge.setLive(true)) : LS.running)) {
    LS.convo = true; if (!isAndroid) setListenUi("convo");
    liveBegin([], () => { if (isAndroid) safe(() => bridge.liveFallback(false)); else listenForceConvo(); });
    hudUpdate(); toast("Boliye, sun rahi hoon…"); return;
  }
  // "Naina" wala sunna chal raha ho to bina naam baat shuru kar do (agli baat apne aap jaayegi)
  if (isAndroid ? safe(() => bridge.forceConvo()) : listenForceConvo()) { toast("Boliye, sun rahi hoon…"); return; }
  startRec();
};

// ---------- "Naina" naam se sunna (sirf jab app khuli ho) ----------
// Qaide: naam sunte hi baat shuru; baat chalti rahe to har baat ka jawab; Naina ke jawab ke baad
// 10 second khamoshi = phir naam bolna padega. Mute = mic bilkul band, sirf alert.
const WAKE_RE = /(naina|nayna|nena|नैना|नयना|नायना|नेना)/i;
const LS = {
  on: isAndroid ? !!safe(() => bridge.getListening()) : store.get("listen", "1") === "1",
  state: "off", info: "", running: false, convo: false, convoUntil: 0, awaiting: false, awaitingSince: 0,
  speaking: false, speakTail: 0, lastWake: 0,
  stream: null, ctx: null, src: null, proc: null, recog: null, acc: [], accLen: 0, frameLen: 0,
  floor: 0.006, inSpeech: false, loudRun: 0, quietRun: 0, speechFrames: 0, preroll: [], utt: [], uttStart: 0,
  recent: [], // pichhle ~5 sec ki awaaz (naam ke baad bina ruke boli baat bhi Gemini tak jaaye)
  echoFloor: 0, bargeRun: 0, bargeBuf: [], // beech mein bolna pakadne ke liye
};
function setListenUi(state, info) {
  LS.state = state; LS.info = info || "";
  const label = !LS.on ? "🔇 Mute" : state === "convo" ? "💬 Sun rahi" : state === "idle" ? "👂 Naina" : state === "loading" ? "⏳" : state === "error" ? "⚠️" : "👂 …";
  $("listenBtn").textContent = label;
  const txt = !LS.on ? "Mute: Naina sun nahi rahi, sirf alert aayenge." :
    state === "idle" ? 'Naina sun rahi hai — "Naina" bol kar baat shuru karo.' :
    state === "convo" ? "Baat chal rahi hai — bina naam bolo. 10 second chup rahe to phir naam bolna hoga." :
    LS.info || "";
  if ($("listenInfo")) $("listenInfo").textContent = txt;
  hudUpdate();
}
window.onAndroidListenState = (state, info) => {
  LS.convo = state === "convo";
  if (state === "idle") setTimeout(welcomeMaybe, 500);
  if ((state === "off" || state === "error") && liveActive()) liveClose(LIVE.s, "mute"); // mute / app peechhe gaya
  setListenUi(state, info);
};
window.onAndroidUtterance = (b64, wake) => {
  // Naam wali baat + Gemini Live mile: seedhi baat shuru (phone ka mic aage ki awaaz seedhe bhejega)
  if (wake && liveAvailable() && safe(() => bridge.setLive(true))) {
    LS.convo = true;
    liveBegin([wavB64ToPcmB64(b64)], () => { safe(() => bridge.liveFallback(true)); sendWs({ t: "voice", audio: b64, wake: true }); });
    return;
  }
  sendWs({ t: "voice", audio: b64, wake: !!wake });
};
function listenReplyDone() {
  if (isAndroid) { safe(() => bridge.replyDone()); return; }
  if (LS.convo) { LS.awaiting = false; LS.convoUntil = Date.now() + 10000; setListenUi("convo"); }
}
function listenForceConvo() {
  if (!LS.running) return false;
  LS.convo = true; LS.awaiting = false; LS.convoUntil = Date.now() + 10000; setListenUi("convo");
  return true;
}
$("listenBtn").onclick = () => {
  LS.on = !LS.on;
  if (!LS.on) liveClose(LIVE.s, "mute");
  if (isAndroid) safe(() => bridge.setListening(LS.on));
  else { store.set("listen", LS.on ? "1" : "0"); if (LS.on) startListening(); else stopListening(); }
  setListenUi(LS.on ? (isAndroid ? "loading" : LS.state) : "off");
  toast(LS.on ? 'Naina sun rahi hai — "Naina" bolo' : "Mute: sirf alert aayenge");
};

async function startListening() {
  if (isAndroid || LS.running || !LS.on || document.hidden || !S.hub) return;
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!S.voiceUnlocked) { setListenUi("off", 'Upar "Awaaz chalu karo" dabao (ya page par kahin bhi click karo), phir Naina sunne lagegi.'); return; }
  try { LS.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }); }
  catch { setListenUi("error", "Mic ki ijazat nahi mili"); return; }
  LS.ctx = new (window.AudioContext || window.webkitAudioContext)();
  LS.src = LS.ctx.createMediaStreamSource(LS.stream);
  LS.proc = LS.ctx.createScriptProcessor(4096, 1, 1);
  LS.frameLen = Math.round(LS.ctx.sampleRate / 10); // 100 ms
  LS.proc.onaudioprocess = (e) => onAudio(e.inputBuffer.getChannelData(0));
  LS.src.connect(LS.proc); LS.proc.connect(LS.ctx.destination);
  // Naam ki pehchaan: browser ki apni speech recognition (Hindi), sirf "Naina" dhoondhne ke liye
  if (!R) { // naam pehchaanne ki suvidha is browser mein nahi — mic khula hai, 🎤 se seedhi baat chalegi
    LS.running = true; LS.convo = false; LS.awaiting = false;
    setListenUi("off", 'Is browser mein "Naina" naam se sunna nahi chalta — 🎤 dabakar baat karo (Edge/Chrome mein naam bhi chalta hai).');
    return;
  }
  const rec = new R(); rec.continuous = true; rec.interimResults = true; rec.lang = "hi-IN";
  rec.onresult = (ev) => {
    for (let i = ev.resultIndex; i < ev.results.length; i++) if (WAKE_RE.test(ev.results[i][0].transcript)) {
      LS.lastWake = Date.now();
      if (!LS.convo && !liveActive() && liveAvailable()) liveOpen(); // naam suna — Gemini se judaav pehle se bana lo
    }
  };
  rec.onerror = (ev) => { if (ev.error === "not-allowed" || ev.error === "service-not-allowed") { LS.recog = null; setListenUi("error", "Naam pehchaanne ki ijazat nahi mili"); } };
  rec.onend = () => { if (LS.running && LS.recog === rec) setTimeout(() => { try { rec.start(); } catch { /* */ } }, 300); };
  LS.recog = rec;
  try { rec.start(); } catch { /* */ }
  LS.running = true; LS.convo = false; LS.awaiting = false;
  setListenUi("idle");
}
function stopListening() {
  liveClose(LIVE.s, "mute");
  LS.running = false;
  const rec = LS.recog; LS.recog = null;
  try { rec && rec.stop(); } catch { /* */ }
  try { LS.proc && LS.proc.disconnect(); LS.src && LS.src.disconnect(); LS.stream && LS.stream.getTracks().forEach((t) => t.stop()); LS.ctx && LS.ctx.close(); } catch { /* */ }
  LS.stream = LS.ctx = LS.src = LS.proc = null; LS.acc = []; LS.accLen = 0; LS.inSpeech = false; LS.utt = []; LS.preroll = []; LS.recent = [];
  LS.convo = false; LS.awaiting = false;
  setListenUi("off");
}
function onAudio(data) {
  if (!LS.running) return;
  LS.acc.push(new Float32Array(data)); LS.accLen += data.length;
  while (LS.accLen >= LS.frameLen) {
    // 100 ms ka ek frame banao
    const f = new Float32Array(LS.frameLen); let o = 0;
    while (o < LS.frameLen) {
      const a = LS.acc[0], take = Math.min(a.length, LS.frameLen - o);
      f.set(a.subarray(0, take), o); o += take;
      if (take === a.length) LS.acc.shift(); else LS.acc[0] = a.subarray(take);
    }
    LS.accLen -= LS.frameLen;
    onFrame(f);
  }
}
function onFrame(f) {
  const now = Date.now();
  const rate0 = LS.ctx ? LS.ctx.sampleRate : 48000;
  // Seedhi baat (Gemini Live) chal rahi hai: har 100 ms ki awaaz seedhe Gemini ko (Naina khud bol rahi ho tab nahi)
  if (liveConvo()) {
    let sq = 0; for (let i = 0; i < f.length; i++) sq += f[i] * f[i];
    const r0 = Math.sqrt(sq / f.length);
    if (r0 > Math.max(LS.floor * 2.5, 0.01)) LIVE.s.lastActivity = now; // aap bol rahe ho
    const speakingNow = LS.speaking || now < LS.speakTail || ("speechSynthesis" in window && speechSynthesis.speaking);
    if (!speakingNow) { hudMic(r0); liveFeed(f32ToPcm16B64(f, rate0)); LS.bargeRun = 0; LS.bargeBuf = []; }
    else bargeWatch(f, r0, rate0); // Naina bol rahi hai — aap beech mein bole to woh chup
    return;
  }
  LS.recent.push({ t: now, f }); if (LS.recent.length > 50) LS.recent.shift();
  if (LS.convo && !LS.awaiting && now > LS.convoUntil) { LS.convo = false; setListenUi("idle"); }
  if (LS.convo && LS.awaiting && now - LS.awaitingSince > 30000) { LS.awaiting = false; LS.convoUntil = now + 10000; }
  // Naina khud bol rahi ho ya jawab ka intezaar ho — mat suno
  if (LS.speaking || now < LS.speakTail || LS.awaiting || ("speechSynthesis" in window && speechSynthesis.speaking) || recState) {
    LS.inSpeech = false; LS.utt = []; LS.preroll = []; LS.loudRun = 0;
    if ((LS.speaking || ("speechSynthesis" in window && speechSynthesis.speaking)) && !recState) {
      let q = 0; for (let i = 0; i < f.length; i++) q += f[i] * f[i];
      bargeWatch(f, Math.sqrt(q / f.length), rate0); // alert/jawab bolte waqt aap bole to chup
    }
    return;
  }
  let sum = 0; for (let i = 0; i < f.length; i++) sum += f[i] * f[i];
  const rms = Math.sqrt(sum / f.length);
  const thr = Math.max(LS.floor * 2.5, 0.01);
  const loud = rms > thr;
  if (!LS.inSpeech && !loud) LS.floor = LS.floor * 0.95 + rms * 0.05;
  if (!LS.inSpeech) {
    LS.preroll.push(f); if (LS.preroll.length > 5) LS.preroll.shift();
    LS.loudRun = loud ? LS.loudRun + 1 : 0;
    if (LS.loudRun >= 2) { LS.inSpeech = true; LS.quietRun = 0; LS.speechFrames = LS.loudRun; LS.utt = LS.preroll.slice(); LS.preroll = []; LS.uttStart = now - 500; }
    return;
  }
  LS.utt.push(f);
  if (loud) { LS.speechFrames++; LS.quietRun = 0; } else LS.quietRun++;
  if (LS.quietRun < 8 && LS.utt.length < 200) return; // 0.8 s chup ya 20 s lambi = baat poori
  LS.inSpeech = false; LS.loudRun = 0;
  const frames = LS.utt; LS.utt = [];
  if (LS.speechFrames < 4) return;
  const rate = LS.ctx ? LS.ctx.sampleRate : 48000, start = LS.uttStart;
  const send = (wake) => {
    const wav = toWav16k(frames, rate);
    let bin = ""; for (let i = 0; i < wav.length; i += 0x8000) bin += String.fromCharCode.apply(null, wav.subarray(i, i + 0x8000));
    LS.awaiting = true; LS.awaitingSince = Date.now();
    sendWs({ t: "voice", audio: btoa(bin), wake });
  };
  if (LS.convo) { send(false); return; }
  // Naam suna: Gemini Live mile to seedhi baat (naam wali baat + uske baad ki awaaz ek saath), warna purana tareeqa
  const begin = () => {
    LS.convo = true; setListenUi("convo");
    if (liveAvailable()) {
      const initial = LS.recent.filter((x) => x.t >= start - 200).map((x) => f32ToPcm16B64(x.f, rate));
      liveBegin(initial, () => send(true)); hudUpdate();
    } else send(true);
  };
  if (LS.lastWake >= start - 1500) { begin(); return; } // naam pehle hi pehchaan liya — bina ruke
  // Naam ki pehchaan thodi der se aati hai — 1.2 sec ruk kar dekho is baat mein "Naina" tha ya nahi
  setTimeout(() => {
    if (!LS.running || LS.convo) return;
    if (LS.lastWake >= start - 1500) begin();
  }, 1200);
}
document.addEventListener("visibilitychange", () => { if (isAndroid) return; if (document.hidden) stopListening(); else startListening(); });


// ---------- Beech mein bolna (barge-in): Naina bol rahi ho aur aap bol do to woh turant chup hokar sunti hai ----------
// Mic mein Naina ki apni awaaz ki goonj (echo) bhi aati hai — isliye "aapki awaaz" tabhi maani jaati hai jab woh goonj se
// kaafi zyada zor ki ho, lagatar ~0.3 sec. Tab: Naina ka bolna band, aur aapki awaaz (shuru se) Gemini ko.
function bargeWatch(f, r, rate) {
  LS.bargeBuf.push(f); if (LS.bargeBuf.length > 6) LS.bargeBuf.shift();
  if (!LS.echoFloor) LS.echoFloor = Math.max(r, 0.004);
  else if (r < LS.echoFloor * 2) LS.echoFloor = LS.echoFloor * 0.9 + r * 0.1; // sirf goonj jaisi awaaz se star seekho
  const thr = Math.max(LS.echoFloor * 3, 0.035);
  LS.bargeRun = r > thr ? LS.bargeRun + 1 : 0;
  if (LS.bargeRun >= 3) bargeIn(rate, false);
}
/** native = Android ne khud pakda (pehle ki awaaz woh khud bhejta hai) */
function bargeIn(rate, native) {
  LS.bargeRun = 0;
  const s = LIVE.s;
  if (s && !s.closed && s.speaking && s.generating) s.dropOld = true; // Gemini ka purana jawab abhi aa raha ho to use chhodo
  if (GEM.current) GEM.current.stop();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  if (isAndroid && !native) safe(() => bridge.stopSpeaking());
  if (s && !s.closed) liveStopPlayback(s);
  LS.speaking = false; LS.speakTail = 0; HUD.speaking = false;
  const buf = native ? [] : LS.bargeBuf.map((x) => f32ToPcm16B64(x, rate));
  LS.bargeBuf = [];
  if (liveConvo()) { for (const b of buf) liveFeed(b); LIVE.s.lastActivity = Date.now(); }
  else if (liveAvailable() && (isAndroid ? safe(() => bridge.setLive(true)) : LS.running)) {
    // Alert/khabar bol rahi thi aur aap bol pade — seedhi baat shuru, aapki baat shuru se
    LS.convo = true; if (!isAndroid) setListenUi("convo");
    liveBegin(buf, () => { if (isAndroid) safe(() => bridge.liveFallback(false)); else listenForceConvo(); });
  }
  hudUpdate();
}
window.onAndroidBargeIn = () => bargeIn(16000, true);

// ---------- Swagat: app khulte hi Naina apna naam aur kaam batati hai (beech mein aap bolo to chup hokar sunti hai) ----------
const WEL = { needed: true, hiddenAt: 0 };
const WELCOME_PROMPT = "[APP KHULA — yeh user ka sawal nahi] User ne abhi app khola hai. Unka chhota sa garamjoshi bhara swagat karo aur 1–2 chhote vakya mein apna naam aur kaam batao — misal: 'Namaste! Main Naina hoon — aapke MT5 accounts aur trades par nazar rakhti hoon, alert, report, khabrein aur aankde batati hoon. Boliye, kya jaanna hai?' Isse lamba mat bolo. Abhi ki baat-cheet ki bhasha mein bolo.";
function welcomeMaybe() {
  if (!WEL.needed || !liveAvailable() || LS.convo || liveConvo()) return;
  if (isAndroid ? LS.state !== "idle" : !LS.running) return;
  if (isAndroid && !safe(() => bridge.setLive(true))) return;
  WEL.needed = false; LIVE.welcoming = Date.now();
  LS.convo = true; if (!isAndroid) setListenUi("convo");
  liveBegin([], () => { if (isAndroid) safe(() => bridge.liveFallback(false)); else listenForceConvo(); });
  liveSend(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: WELCOME_PROMPT }] }], turnComplete: true } }));
  hudUpdate();
}
// App ~5 min se zyada peechhe raha to wapas aane par phir swagat
document.addEventListener("visibilitychange", () => {
  if (document.hidden) WEL.hiddenAt = Date.now();
  else { if (WEL.hiddenAt && Date.now() - WEL.hiddenAt > 5 * 60000) WEL.needed = true; setTimeout(welcomeMaybe, 1500); }
});
window.onAndroidResume = (awayMs) => { if (awayMs > 5 * 60000) WEL.needed = true; setTimeout(welcomeMaybe, 800); };

// ---------- Settings ----------
function renderSettings() {
  const s = S.settings; if (!s) return;
  $("sFloat").value = s.floatLimit;
  $("aOpen").checked = s.alertTradeOpen; $("aClose").checked = s.alertTradeClose; $("aError").checked = s.alertError;
  $("aFloat").checked = s.alertFloat; $("aMt5").checked = s.alertMt5; $("aKw").checked = s.alertKeyword;
  $("sKw").value = (s.logKeywords || []).join(", ");
  $("sRep").value = s.errRepeatSec; $("sBurst").value = s.burstGroup; $("sSilent").value = s.silentMin; $("sLogSil").value = s.logSilenceMin;
  $("sKeep").value = s.rawKeepDays; $("sDb").value = s.dbSoftLimitMB;
  $("sMagic").value = Object.entries(s.magicNames || {}).map(([k, v]) => `${k}=${v}`).join("\n");
  $("accSettings").innerHTML = [...S.accounts.values()].map((a) => `<div class="accset" data-id="${esc(a.id)}">
    <b>${esc(a.login)} · ${esc(a.server)}</b>
    <div class="grid2"><div><label>Naam</label><input data-f="name" value="${esc(s.accountNames?.[a.id] || "")}" placeholder="jaise: Client Raju"></div>
    <div><label>Alag had (khaali = upar wali)</label><input data-f="limit" type="number" value="${esc(s.floatLimits?.[a.id] ?? "")}"></div></div></div>`).join("");
}
$("saveSettings").onclick = () => {
  const magic = {};
  for (const line of $("sMagic").value.split(/\n/)) { const [k, ...v] = line.split("="); if (k && k.trim() && v.join("=").trim()) magic[k.trim()] = v.join("=").trim(); }
  const accountNames = {}, floatLimits = {};
  for (const el of $("accSettings").querySelectorAll(".accset")) {
    const id = el.dataset.id;
    const n = el.querySelector('[data-f="name"]').value.trim(); if (n) accountNames[id] = n;
    const l = el.querySelector('[data-f="limit"]').value.trim(); if (l !== "") floatLimits[id] = Number(l);
  }
  const next = {
    floatLimit: Number($("sFloat").value || -200), floatLimits, accountNames, magicNames: magic,
    alertTradeOpen: $("aOpen").checked, alertTradeClose: $("aClose").checked, alertError: $("aError").checked,
    alertFloat: $("aFloat").checked, alertMt5: $("aMt5").checked, alertKeyword: $("aKw").checked,
    logKeywords: $("sKw").value.split(",").map((x) => x.trim()).filter(Boolean),
    errRepeatSec: Number($("sRep").value), burstGroup: Number($("sBurst").value), silentMin: Number($("sSilent").value),
    logSilenceMin: Number($("sLogSil").value), rawKeepDays: Number($("sKeep").value), dbSoftLimitMB: Number($("sDb").value),
  };
  if (next.floatLimit > 0) next.floatLimit = -next.floatLimit;
  if (sendWs({ t: "set_settings", settings: next })) { $("savedMsg").textContent = "Save ho gayi ✓"; setTimeout(() => ($("savedMsg").textContent = ""), 3000); }
};
function renderDocs() {
  $("docList").innerHTML = S.docs.map((d) => `<li><span>${esc(d.name)} <span class="muted small">(${Math.round(d.size / 1024)} KB)</span></span><button data-del="${esc(d.name)}">Hatao</button></li>`).join("") || '<li class="muted small">Abhi koi file nahi.</li>';
}
$("docList").onclick = (e) => { const b = e.target.closest("[data-del]"); if (b) sendWs({ t: "del_doc", name: b.dataset.del }); };
$("docFile").onchange = async () => {
  for (const f of $("docFile").files) {
    if (f.size > 400000) { toast(`${f.name} bahut badi hai (400 KB tak)`); continue; }
    const buf = new Uint8Array(await f.arrayBuffer());
    let text;
    if (buf[0] === 0xff && buf[1] === 0xfe) text = new TextDecoder("utf-16le").decode(buf.slice(2)); // MT5 .set/.log UTF-16 hoti hain
    else text = new TextDecoder("utf-8").decode(buf);
    sendWs({ t: "add_doc", name: f.name, text });
  }
  $("docFile").value = ""; toast("File bhej di");
};

// ---------- Copy buttons ----------
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]"); if (!b) return;
  try { await navigator.clipboard.writeText($(b.dataset.copy).textContent); toast("Copy ho gaya"); } catch { toast("Copy nahi hua — haath se likh lo"); }
});

let toastT;
function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 3200); }

// ---------- HUD (Jarvis jaisa): Naina ka gola, awaaz ki lehar, ghadi, accounts monitor ----------
// Gole ka rang = haal: hara = sun rahi, cyan = bol rahi, peela = soch rahi, laal = mute.
const HUD = { speaking: false, level: 0, target: 0, bars: [], events: [], raf: 0 };
for (let i = 0; i < 36; i++) { const b = document.createElement("i"); $("wave").appendChild(b); HUD.bars.push(b); }
function hudState() {
  if (!LS.on) return ["mute", "MUTED", "Mic band — sirf alert aayenge"];
  if (HUD.speaking || LS.speaking) return ["speak", "SPEAKING", "Naina bol rahi hai"];
  if (!$("thinking").hidden) return ["think", "PROCESSING", "Soch rahi hoon…"];
  if (LS.convo) return ["convo", "LISTENING", liveConvo() ? "Seedhi baat chal rahi hai — boliye" : "Boliye, sun rahi hoon"];
  if (LS.state === "idle") return ["idle", "STANDBY", '"Naina" boliye'];
  if (LS.state === "loading") return ["wait", "BOOTING", LS.info || "Taiyari ho rahi hai…"];
  if (LS.state === "error") return ["error", "ERROR", LS.info || ""];
  return ["off", "STANDBY", LS.info || ""];
}
function hudUpdate() {
  const [st, label, sub] = hudState();
  $("core").className = "core st-" + st;
  $("coreSt").textContent = label;
  $("coreSub").textContent = sub;
  const mt = $("micToggle");
  mt.innerHTML = LS.on ? "🎙 MIC CHALU<kbd>F4</kbd>" : "🔇 MIC MUTE<kbd>F4</kbd>";
  mt.classList.toggle("off", !LS.on);
  renderSys();
  hudKick();
}
/** Naina ki awaaz ke tukde: har ~43 ms ki taaqat us waqt par jab woh bajega (lehar awaaz ke saath chale) */
function hudAudio(ch, at) {
  for (let o = 0; o < ch.length; o += 1024) {
    const e = Math.min(ch.length, o + 1024); let sq = 0;
    for (let i = o; i < e; i++) sq += ch[i] * ch[i];
    HUD.events.push({ t: at + o / 24000, v: Math.sqrt(sq / (e - o)) });
  }
  if (HUD.events.length > 800) HUD.events.splice(0, HUD.events.length - 800);
  hudKick();
}
function hudMic(v) { HUD.target = Math.max(HUD.target, v); hudKick(); }
function hudKick() { if (!HUD.raf && !document.hidden) HUD.raf = requestAnimationFrame(hudFrame); }
function hudFrame() {
  HUD.raf = 0;
  const now = GEM.ctx ? GEM.ctx.currentTime : Infinity;
  while (HUD.events.length && HUD.events[0].t <= now) HUD.target = Math.max(HUD.target, HUD.events.shift().v);
  HUD.level += (HUD.target - HUD.level) * 0.35; HUD.target *= 0.8;
  const lv = Math.min(1, HUD.level * 3.5);
  $("orb").style.setProperty("--lv", lv.toFixed(3));
  const n = HUD.bars.length, mid = (n - 1) / 2;
  for (let i = 0; i < n; i++) {
    const shape = 1 - Math.abs(i - mid) / (mid + 1);
    HUD.bars[i].style.height = (3 + lv * 30 * shape * (0.55 + Math.random() * 0.45)).toFixed(1) + "px";
  }
  if (lv > 0.01 || HUD.events.length) hudKick();
  else { for (const b of HUD.bars) b.style.height = "3px"; $("orb").style.setProperty("--lv", "0"); }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) hudKick(); });
function tickClock() {
  const d = new Date();
  $("clk").textContent = d.toLocaleTimeString("en-GB", { hour12: false });
  $("clkDate").textContent = d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
}
tickClock(); setInterval(tickClock, 1000);
/** Windows: baayein har account ka chhota monitor (Jarvis ke CPU/MEM ki jagah floating, equity, trades) */
function renderSide() {
  if (!WIDE.matches) return;
  const s = S.settings || {};
  const accs = [...S.accounts.values()];
  let html = "";
  if (accs.length > 1) {
    const tot = accs.reduce((a, x) => a + Number(x.floating || 0), 0);
    html += `<div class="mon"><div class="mh"><b>KUL FLOATING</b><span>${accs.length} A/C</span></div><div class="mf ${tot < 0 ? "neg" : "pos"}">${money(tot)}</div></div>`;
  }
  html += accs.map((a) => {
    const fl = Number(a.floating || 0);
    const pct = a.floatLimit ? Math.min(100, Math.max(0, (fl / a.floatLimit) * 100)) : 0;
    const stale = Date.now() / 1000 - (a.lastSeen || 0) > (s.silentMin || 3) * 60;
    return `<div class="mon"><div class="mh"><b>${esc(a.name)}</b><i class="dot ${stale ? "off" : "on"}" title="${stale ? "Data ruka" : "Live"}"></i></div>
      <div class="mf ${fl < 0 ? "neg" : "pos"}">${money(fl, a.currency)}</div>
      <div class="bar2" title="Floating had ${Math.round(pct)}%"><i style="width:${pct}%"></i></div>
      <div class="mg"><span>EQ <b>${money(a.equity)}</b></span><span>BAL <b>${money(a.balance)}</b></span>
      <span>TRADES <b>${(a.positions || []).length}</b></span><span>PEND <b>${esc(a.ordersCount ?? 0)}</b></span>
      <span>MT5 <b>${a.running ? "ON" : "OFF"}</b></span><span>AUTO <b>${a.tradeAllowed ? "ON" : "OFF"}</b></span></div></div>`;
  }).join("");
  $("sideAcc").innerHTML = html || '<div class="mon"><div class="mh"><b>Koi account nahi juda</b></div><div class="muted small">"Jodna" tab dekho</div></div>';
}
function renderSys() {
  const ai = S.ai || {};
  const pill = (id, v, cls) => { const el = $(id); el.querySelector("b").textContent = v; el.className = "pill " + (cls || ""); };
  pill("sysAi", ai.gemini ? "GEMINI" : ai.workers ? "WORKERS AI" : "—", ai.gemini || ai.workers ? "ok" : "bad");
  pill("sysVoice", liveConvo() ? "LIVE BAAT" : ai.gemini ? "GEMINI" : "DEVICE", liveConvo() ? "ok" : "");
  pill("sysLang", LANG_NATIVE[S.chatLang] || "हिन्दी", "");
}
WIDE.addEventListener ? WIDE.addEventListener("change", () => { renderSide(); renderChat(); renderHudAlerts(); hudToday(); }) : null;
$("stopBtn").onclick = () => stopSpeaking();
$("micToggle").onclick = () => $("listenBtn").click();
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") stopSpeaking(); // Naina ko chup karao
  else if (e.key === "F4") { e.preventDefault(); $("listenBtn").click(); } // Mute / sunna chalu
});

// ---------- Windows: daayein neeche report — Live accounts (renderSide), Aaj ka saar, Alerts ----------
let hudTodayT = 0;
function hudToday() { if (WIDE.matches && S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify({ t: "get_report", day: todayStr(), hud: true })); }
function hudTodaySoon() { clearTimeout(hudTodayT); hudTodayT = setTimeout(hudToday, 1500); } // trade/alert ke baad taaza
setInterval(hudToday, 30000);
function renderHudToday(items) {
  LIVE.today = (items || []).map((r) => ({ account: r.name, realized: r.realized, opens: r.opens, closes: r.closes, maxFloat: r.maxFloat }));
  const name = (id) => S.accounts.get(id)?.name || id;
  if (!items || !items.length) { $("hudToday").innerHTML = '<p class="muted small">Aaj abhi koi trade ya data nahi.</p>'; return; }
  const sum = (k) => items.reduce((a, r) => a + Number(r[k] || 0), 0);
  const realized = sum("realized"), maxF = Math.min(0, ...items.map((r) => Number(r.maxFloat || 0)));
  const kw = sum("keywordHits"), errs = items.reduce((a, r) => a + Object.values(r.errorCounts || {}).reduce((x, y) => x + y, 0), 0);
  $("hudToday").innerHTML = `<div class="today">
      <div class="wide2"><small>REALIZED (AAJ)</small><b class="${realized < 0 ? "neg" : "pos"}">${money(realized)}</b></div>
      <div><small>LAGI (B/S)</small><b>${sum("opens")} (${sum("opensBuy")}/${sum("opensSell")})</b></div>
      <div><small>KATI</small><b>${sum("closes")}</b></div>
      <div><small>MAX FLOATING</small><b class="neg">${money(maxF)}</b></div>
      <div><small>ERRORS · SHABD</small><b>${errs} · ${kw}</b></div>
    </div>
    <div class="tacc">${items.map((r) => `<span>${esc(r.name || name(r.account))}: <b class="${r.realized < 0 ? "neg" : "pos"}">${money(r.realized)}</b> · lagi <b>${r.opens}</b> · kati <b>${r.closes}</b></span>`).join("")}</div>`;
}
function renderHudAlerts() {
  if (!WIDE.matches) return;
  const name = (id) => S.accounts.get(id)?.name || id;
  const hm = (ts) => new Date(ts * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  $("hudAlerts").innerHTML = S.alerts.slice(0, 20).map((a) => `<li class="${esc(a.kind)}"><span class="t">${hm(a.ts)} · ${a.kind === "news" ? "📰 KHABAR" : esc(name(a.account))}</span>${esc(a.text)}</li>`).join("")
    || '<li class="muted">Abhi koi alert nahi.</li>';
}

setInterval(() => { if (S.tab === "live" || WIDE.matches) renderLive(); }, 15000); // "kitni der pehle" taaza rakho
if ("serviceWorker" in navigator && !isAndroid) navigator.serviceWorker.register("/sw.js").catch(() => {});
start();
}
