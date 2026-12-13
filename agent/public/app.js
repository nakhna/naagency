// Naina app — Version 40
// Ek hi page: browser, Windows (Edge app) aur Android app (WebView) teeno mein chalta hai.
// Android app mein awaaz aur notification Android khud deta hai (screen band ho tab bhi);
// browser/Windows mein yahi page bolta hai (page khula hona chahiye).
{
const APP_VERSION = 46;
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage band */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
};
const bridge = window.AndroidBridge || null; // Android app mein milta hai
const isAndroid = !!bridge;

store.del("hub"); // v19 se pehle ka Hub Code — ab login (username + password) chalta hai
const S = {
  tok: store.get("tok", ""), who: store.get("who", ""), // login ki chaabi (token) aur username — app yaad rakhta hai
  features: {}, client: "",
  ws: null, wsTry: 0, connected: false,
  accounts: new Map(), settings: null, alerts: [], days: [], docs: [], chat: [],
  accFilter: "", tab: "live", mode: isAndroid ? (safe(() => bridge.getMode()) || "voice") : store.get("mode", "voice"),
  voiceUnlocked: false, voices: [], ai: {},
};
function safe(fn) { try { return fn(); } catch { return null; } }
/** Admin ne yeh feature diya hai? (admin panel ke tick — server bhi isi hisaab se chalta hai) */
function F(k) { return !S.features || S.features[k] !== false; }
/** Default-band features (admin ne tick lagaya ho tabhi) — server ka jawab aane se pehle bhi band */
function Fon(k) { return !!(S.features && S.features[k] === true); }
/** Tick ke hisaab se app ke hisse dikhao / chhupao. changed = tick abhi badle (khula Gemini judaav naye tools ke saath dobara) */
function applyFeatures(changed) {
  const tabOk = { live: F("live"), alerts: F("alertlist"), report: F("report") || F("r_broker") || F("r_setdiff"), chat: F("n_text") || F("n_voice") };
  for (const b of document.querySelectorAll(".tabs button")) if (b.dataset.tab in tabOk) b.hidden = !tabOk[b.dataset.tab];
  if (S.tab in tabOk && !tabOk[S.tab]) S.tab = WIDE.matches ? "home" : tabOk.live ? "live" : "settings";
  const col = (id, on) => { const el = $(id) && $(id).closest(".rcol"); if (el) el.hidden = !on; };
  col("sideAcc", F("live")); col("hudToday", F("report")); col("hudAlerts", F("alertlist"));
  $("repTrades").hidden = !F("trades");
  $("repCycles").hidden = !(F("report") || F("trades"));
  $("repBroker").hidden = !F("r_broker"); $("repSetdiff").hidden = !F("r_setdiff"); $("repDay").hidden = !F("report");
  // Baat-cheet: likhne ki jagah (n_text), 🎤 / Mute / Mic (n_voice)
  $("chatIn").hidden = !F("n_text"); $("sendBtn").hidden = !F("n_text");
  for (const id of ["micBtn", "listenBtn", "micToggle", "listenInfo"]) $(id).hidden = !F("n_voice");
  if (!F("n_voice")) {
    if (liveActive()) liveClose(LIVE.s, "mute");
    if (isAndroid) { if (!store.get("voiceGated", "")) { store.set("voiceGated", "1"); LS.on = false; safe(() => bridge.setListening(false)); } }
    else if (LS.running) stopListening();
  } else if (isAndroid && store.get("voiceGated", "")) { store.del("voiceGated"); LS.on = true; safe(() => bridge.setListening(true)); }
  else if (!isAndroid && LS.on && !LS.running && S.voiceUnlocked) startListening();
  // Settings: sirf diye gaye alert ke checkbox, strategy files, awaaz pehchaan
  const al = { aOpen: "a_open", aClose: "a_close", aError: "a_error", aFloat: "a_float", aMt5: "a_mt5", aKw: "a_keyword",
    aSo: "a_stopout", aNr: "a_news", aEa: "a_eaunusual", aSd: "a_setdiff", aHl: "a_health" };
  for (const [id, k] of Object.entries(al)) { const l = $(id) && $(id).closest("label"); if (l) l.hidden = !F(k); }
  const kw = $("sKw"); if (kw) { kw.hidden = !F("a_keyword"); const lab = document.querySelector('label[for="sKw"]'); if (lab) lab.hidden = !F("a_keyword"); }
  const box = (id, on) => { const el = $(id) && $(id).closest(".box"); if (el) el.hidden = !on; };
  box("docFile", F("h_docs")); box("vLock", F("n_voiceid"));
  // Tick badle aur Gemini ka judaav pehle se khula ho (baat nahi chal rahi) — naye tools ke saath dobara banega
  if (changed && LIVE.s && !LIVE.s.closed && !LIVE.s.convo) liveClose(LIVE.s, "rotate");
  applyTabs();
}

// ---------- Shuruaat: login (username = email, password — N.A. Agency deta hai) ----------
function showLogin(reason) {
  $("setup").hidden = false; $("app").hidden = true;
  $("liMsg").hidden = !reason; $("liMsg").textContent = reason || "";
  if (S.who) $("liEmail").value = S.who;
}
// ---------- v50: Niyam aur shartein — login ke baad, sehmati ke bina app aage nahi.
// EK ACCOUNT = EK BAAR: phone par maan liya to Windows par nahi (server yaad rakhta hai); version badle tab bhi dobara nahi.
const TERMS_V = 1; // sirf record ke liye (kis version par sehmati di)
const termsKey = () => "termsOk:" + (S.who || "");
function termsOk() { return !!store.get(termsKey(), ""); }
const termsAuth = () => ({ authorization: "Bearer " + S.tok });
/** Is account ne kahin aur (doosre device par) pehle hi maan liya? Haan -> seedha app; nahi -> T&C screen */
async function termsCheck() {
  $("terms").hidden = false; $("setup").hidden = true; $("app").hidden = true;
  const body = $("termsBody"), msg = $("termsMsg");
  $("termsChk").checked = false; $("termsChk").disabled = true; $("termsYes").disabled = true; msg.hidden = true;
  body.textContent = "Loading…";
  let r = null, j = {};
  try { r = await fetch("/api/terms", { headers: termsAuth(), cache: "no-store" }); j = await r.json(); } catch { /* */ }
  if (r && (r.status === 401 || r.status === 403)) { logout(j.error || "Login band ya galat — dobara login karo"); return; }
  if (!r || !j.ok) {
    body.textContent = "";
    const p = document.createElement("p"); p.textContent = "Could not connect — please check your internet connection. ";
    const b = document.createElement("button"); b.type = "button"; b.textContent = "Try again"; b.onclick = () => termsCheck();
    p.appendChild(b); body.appendChild(p); return;
  }
  if (j.agreed) { store.set(termsKey(), String(j.at || Date.now())); $("terms").hidden = true; start(); return; }
  showTerms();
}
async function showTerms() {
  $("terms").hidden = false; $("setup").hidden = true; $("app").hidden = true;
  const body = $("termsBody"), chk = $("termsChk"), yes = $("termsYes"), msg = $("termsMsg");
  chk.checked = false; chk.disabled = true; yes.disabled = true; msg.hidden = true;
  $("termsChkTxt").textContent = "Please scroll to the end…";
  try {
    const r = await fetch("/terms.html?v=" + TERMS_V, { cache: "no-store" });
    const doc = new DOMParser().parseFromString(await r.text(), "text/html");
    const main = doc.getElementById("termsDoc");
    if (!r.ok || !main) throw new Error("x");
    body.innerHTML = main.innerHTML;
  } catch {
    body.innerHTML = "";
    const p = document.createElement("p"); p.textContent = "Could not load the Terms — please check your internet connection. ";
    const b = document.createElement("button"); b.type = "button"; b.textContent = "Try again"; b.onclick = () => showTerms();
    p.appendChild(b); body.appendChild(p); return; // bina padhe sehmati nahi
  }
  body.scrollTop = 0;
  const atEnd = () => body.scrollTop + body.clientHeight >= body.scrollHeight - 24;
  const unlock = () => { if (chk.disabled && atEnd()) { chk.disabled = false; $("termsChkTxt").textContent = "I have read and agree to the Terms & Conditions"; } };
  body.onscroll = unlock; setTimeout(unlock, 300); // chhoti screen par na bhi khiske to (poora dikh raha ho)
  chk.onchange = () => { yes.disabled = !chk.checked; };
}
$("termsYes").onclick = async () => {
  if (!$("termsChk").checked) return;
  const yes = $("termsYes"), msg = $("termsMsg"), at = Date.now();
  yes.disabled = true;
  let r = null, j = {};
  try {
    r = await fetch("/api/terms", { method: "POST", headers: { ...termsAuth(), "content-type": "application/json" }, body: JSON.stringify({ v: TERMS_V, at, device: isAndroid ? "phone" : "windows" }) });
    j = await r.json();
  } catch { /* */ }
  if (!r || !j.ok) { yes.disabled = false; msg.hidden = false; msg.textContent = "Could not save your agreement — please check your internet connection and try again."; return; }
  store.set(termsKey(), String(at)); // server par record ho gaya — doosre device par bhi nahi poochhega
  $("terms").hidden = true;
  start();
};
$("termsNo").onclick = () => { const m = $("termsMsg"); m.hidden = false; m.textContent = "You cannot use the app without agreeing to the Terms & Conditions. To agree, read them above and tick the box."; };
function start() {
  if (!S.tok) { showLogin(""); return; }
  if (!termsOk()) { termsCheck(); return; } // v50: login ke baad sehmati (account ne kahin maan liya ho to seedha aage)
  $("setup").hidden = true; $("app").hidden = false;
  if (isAndroid) safe(() => bridge.setConfig(location.origin, S.tok)); // phone ka alert wala hissa bhi isi login se
  $("whoEmail").textContent = S.who;
  $("verInfo").textContent = `App version ${APP_VERSION}`;
  { const at = Number(store.get(termsKey(), 0)); $("termsInfo").textContent = at ? `(version ${TERMS_V} — agreed on ${new Date(at).toLocaleDateString("en-IN")})` : ""; }
  $("footVer").textContent = `v${APP_VERSION}`;
  if (WIDE.matches && S.tab === "live") S.tab = "home"; // Windows: shuru mein gola + chat + report
  applyTabs();
  renderMode();
  setListenUi(LS.on ? (isAndroid ? "loading" : "off") : "off", !isAndroid && LS.on ? 'Upar "Awaaz chalu karo" dabao, phir Naina sunne lagegi.' : "");
  connect();
  if (!isAndroid && (S.mode === "voice" || LS.on)) $("unlock").hidden = false;
}
$("loginForm").onsubmit = async (e) => {
  e.preventDefault();
  const email = $("liEmail").value.trim(), password = $("liPass").value;
  if (!email || !password) { showLogin("Username aur password dono daalo"); return; }
  $("liGo").disabled = true;
  let r = null, j = {};
  try { r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, kind: "app" }) }); j = await r.json(); } catch { /* */ }
  $("liGo").disabled = false;
  if (!r) { showLogin("Internet / server se judaav nahi hua — phir koshish karo"); return; }
  if (!j.ok) { showLogin(j.error || "Login nahi hua"); return; }
  S.tok = j.token; S.who = email.toLowerCase(); store.set("tok", S.tok); store.set("who", S.who); $("liPass").value = "";
  start();
};
/** Bahar niklo (khud, ya admin ne band kiya / login galat) */
function logout(reason) {
  const tok = S.tok;
  store.del("tok"); S.tok = "";
  if (S.ws) { S.ws.onclose = null; try { S.ws.close(); } catch { /* */ } S.ws = null; }
  if (isAndroid) safe(() => bridge.setConfig(location.origin, ""));
  if (tok && !reason) fetch("/api/logout", { method: "POST", headers: { authorization: "Bearer " + tok } }).catch(() => {});
  if (reason) { store.set("loginMsg", reason); }
  location.reload();
}
$("logout").onclick = () => logout("");
{ const lm = store.get("loginMsg", ""); if (lm) { store.del("loginMsg"); setTimeout(() => { if (!S.tok) showLogin(lm); }, 0); } }

// ---------- Agent se judaav (login ki chaabi se — server sahi jagah bhejta hai) ----------
function connect() {
  if (!S.tok) return;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/ws?token=${encodeURIComponent(S.tok)}`);
  S.ws = ws; let opened = false;
  ws.onopen = () => { opened = true; S.connected = true; S.wsTry = 0; setConn(); };
  ws.onclose = async () => {
    if (S.ws !== ws) return;
    S.connected = false; setConn();
    if (!opened) { // judaav bana hi nahi — login galat / band to nahi?
      try {
        const r = await fetch("/api/me", { headers: { authorization: "Bearer " + S.tok } });
        if (r.status === 401) { logout("Login khatam ho gaya — dobara login karo"); return; }
        if (r.status === 403) { logout("Aapka login abhi band hai — N.A. Agency se sampark karein"); return; }
      } catch { /* internet nahi — phir koshish */ }
    }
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
      if (m.skin) applySkin(m.skin); // v61: roop (Naina / Jarvis / Dukaan)
      if (m.stage === "test" && !$("testStrip")) { // v60: test Naina ki pehchaan
        const d = document.createElement("div"); d.id = "testStrip"; d.textContent = "TEST NAINA — clients ka asli Naina nahi";
        d.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:9999;background:#b91c1c;color:#fff;text-align:center;font:600 12px/20px sans-serif;letter-spacing:.5px;pointer-events:none";
        document.body.appendChild(d);
      }
      S.accounts = new Map(m.accounts.map((a) => [a.id, a]));
      safe(() => S.ws.send(JSON.stringify({ t: "dev", av: isAndroid ? 0 : $("voiceSel").options.length }))); // v54
      if (!isAndroid && window.LocalAI) LocalAI.detect((o) => safe(() => S.ws.send(JSON.stringify(o)))); // v66: laptop par Ollama hai?
      S.settings = m.settings; S.alerts = m.alerts; S.days = m.days; S.docs = m.docs; S.chat = m.chat; S.ai = m.ai || {}; S.chatLang = m.chatLang || "hi";
      if (isAndroid) safe(() => bridge.setRate && bridge.setRate(voiceRate())); // v52: phone ki awaaz ki raftaar
      { const prevF = JSON.stringify(S.features); S.features = m.features || {}; S.client = m.client || ""; applyFeatures(prevF !== JSON.stringify(S.features)); }
      piperInit(); // v66: laptop ki apni ladki wali awaaz (Piper) — Hindi + English apne aap taiyar
      // Aaj beech mein aayi khabrein alerts ke saath (kind "news")
      S.alerts = S.alerts.concat((m.news || []).map(newsAsAlert)).sort((a, b) => b.ts - a.ts);
      if (NEWS.brief) S.chat.push(NEWS.brief.msg); // reconnect par aaj ki headlines log mein bani rahein
      spkSetList(m.voices || []); if (F("n_voiceid") && (SPK.list.length || (S.settings && S.settings.voiceLock))) setTimeout(spkLoad, 3000);
      renderAll(); hudToday(); ccAsk(); if (!morningMaybe()) newsMaybeBrief(); setTimeout(welcomeMaybe, 600); break;
    case "cc": ccGot(m); break;
    case "morning": morningShow(m); break;
    case "broker_report": renderBroker(m); break;
    case "setdiff": renderSetdiff(m); break;
    case "account": S.accounts.set(m.account.id, m.account); renderLive(); renderAccSelects(); ccRender(); break;
    case "account_removed": S.accounts.delete(m.id); renderLive(); renderAccSelects(); ccRender(); renderSettings(); break; // v53: VPS par account hataya
    case "alert":
      S.alerts.unshift(m.alert); if (S.alerts.length > 300) S.alerts.length = 300;
      renderAlerts(); announce(m.alert, m.quiet); hudTodaySoon(); ccRender();
      if (m.alert.kind === "close") setTimeout(ccAsk, 2500); // cycle band hui ho to Command Center taaza
      break;
    case "news_brief": newsShowBrief(m); break;
    case "news_search": { const r = SEARCH_WAIT.get(m.id); if (r) { SEARCH_WAIT.delete(m.id); r(m.items || []); } break; }
    case "allnews": { const r = ALLNEWS_WAIT.get(m.id); if (r) { ALLNEWS_WAIT.delete(m.id); r(m.items || []); } break; }
    case "client_setting": applyClientSetting(m); break; // v52/v54: Naina ne bolkar is device ki setting badli
    case "setting_done": { const r = SETTING_WAIT.get(m.id); if (r) { SETTING_WAIT.delete(m.id); r(m); } break; }
    case "data_query": { const r = DATA_WAIT.get(m.id); if (r) { DATA_WAIT.delete(m.id); r(m.result || {}); } break; }
    case "news":
      for (const n of m.items || []) { const a = newsAsAlert(n); S.alerts.unshift(a); newsAnnounce(a); }
      if (S.alerts.length > 300) S.alerts.length = 300;
      renderAlerts(); break;
    case "settings": {
      const was = !!(S.settings && S.settings.voiceLock);
      const oldRate = voiceRate();
      S.settings = m.settings; renderSettings(); renderLive();
      if (voiceRate() !== oldRate) rateChanged(oldRate);
      if (was !== !!m.settings.voiceLock) spkLockChanged();
      break;
    }
    case "voices":
      if (Array.isArray(m.removed) && m.removed.length) { // v54: Naina ne bolkar kisi ki awaaz hatai — yahan bhi hatao (bina-save badlaav ho tab bhi)
        const gone = new Set(m.removed);
        SPK.list = SPK.list.filter((p) => !gone.has(p.id)); for (const id of gone) SPK.allow.delete(id);
        if (SPK.cur && SPK.cur.who && gone.has(SPK.cur.who.id)) SPK.cur = null;
        if (SPK.dirty) { spkSave(true); break; }
      }
      if (!SPK.dirty) spkSetList(m.voices || []);
      break;
    case "docs": S.docs = m.docs; renderDocs(); break;
    case "summary": if (!S.days.includes(m.day)) { S.days.unshift(m.day); renderDays(); } break;
    case "days": if (Array.isArray(m.days)) { S.days = m.days; renderDays(); } break; // v56: purana hisaab aaya
    case "report": if (m.hud) renderHudToday(m.items); else renderReport(m.day, m.items); break;
    case "trades": renderTrades(m.day, m.rows); break;
    case "piper_get": piperDownload(m.lang, true); break; // v66: "Tamil awaaz download karo" — Naina khud download kare
    case "local_ctx": if (window.LocalAI) LocalAI.ctx(m); break; // v66: laptop ke Ollama ke liye taaza saar (pehle se garam)
    case "chat_local": localAsk(m); break; // v66: is sawal ka jawab laptop par banao
    case "chat_part": // v65: jawab bante bante dikhao; v67: text aate hi tukdon mein bolna (vakya poora hone ka intezaar nahi)
      ttPath(String(m.sid || "")[0] === "l" ? "ollama" : "gemini");
      if (m.reset) { if (STREAM.sid === m.sid) { STREAM.text = ""; renderChat(); } break; }
      if (STREAM.sid !== m.sid) {
        STREAM.sid = m.sid; STREAM.spoken = ""; STREAM.at = Date.now();
        STREAM.hold = S.mode === "voice" && !liveConvo(); if (STREAM.hold) vfHold(); // awaaz mode: likha awaaz ke saath
      }
      STREAM.text = String(m.text || ""); STREAM.lang = m.lang || "hi";
      renderChat();
      if (S.mode === "voice" && !liveConvo() && window.VoicePath && window.VoicePath.nextChunk && STREAM.text.startsWith(STREAM.spoken)) {
        // v67: text aate hi bolna — vakya poora hone ka intezaar nahi. Pehla tukda ~5 shabd par, phir har tukda aate hi line mein
        // (pichhla bol hi raha hota hai). Laptop: Piper; phone: phone ki ladki wali awaaz; warna Gemini Kore. Jo bola, dobara nahi.
        for (let k = 0; k < 30; k++) {
          const from = STREAM.spoken.length;
          const cut = window.VoicePath.nextChunk(STREAM.text, from);
          if (cut <= from) break;
          const piece = STREAM.text.slice(from, cut).trim();
          STREAM.spoken = STREAM.text.slice(0, cut);
          if (piece && vpSpeakOk(piece, "reply")) speak(piece, LANG_BCP[STREAM.lang] || "hi-IN");
        }
      }
      if (S.mode !== "voice") ttHit("likha");
      break;
    case "chat":
      if (m.role === "assistant" && !m.live) { ttPath(m.model === "Naina" && !m.sid ? "code" : String(m.sid || "")[0] === "l" ? "ollama" : "gemini"); if (S.mode !== "voice" || !m.speak) ttHit("likha"); }
      if (m.role === "assistant" && !m.live && STREAM.sid) { // v65: bante-bante wala bulbula ab poora jawab ban gaya
        const spoken = m.sid && m.sid === STREAM.sid ? STREAM.spoken : "";
        STREAM.sid = null; STREAM.text = ""; STREAM.spoken = "";
        if (spoken) {
          if (VF.t) m._hold = true; // pehle hisse ki awaaz abhi shuru nahi hui — likha uske saath
          S.chat.push(m); renderChat();
          const full = String(m.text);
          const rest = full.startsWith(spoken) ? full.slice(spoken.length).trim() : full; // jo bola ja chuka, dobara nahi
          if (rest && m.speak && S.mode === "voice" && vpSpeakOk(rest, "reply")) speak(rest, LANG_BCP[m.lang] || "hi-IN");
          else { if (isAndroid) androidSpeaking(HUD.speaking); if (!HUD.speaking) listenReplyDone(); } // pehla hissa bol chuki — ab sunna shuru (bol rahi ho to bolna khatam hone par apne aap)
          break;
        }
      }
      const say = m.role === "assistant" && !m.live && m.speak && S.mode === "voice" && vpSpeakOk(m.text, "reply"); // v65: ek hi baar poochho
      if (say) { m._hold = true; vfHold(); } else if (STREAM.hold) vfShow(); // bola jaayega: likha awaaz ke saath
      S.chat.push(m);
      // Seedhi baat (Gemini Live) ki likhi hui baat server se aa gayi — kaccha (draft) hata do
      if (m.live && LIVE.draft && LIVE.draft.committed) LIVE.draft = null;
      renderChat();
      if (m.role === "assistant" && !m.live) { // live = Gemini Live bol chuka (ya .set file sirf likhni hai)
        // Bola jaayega to bolna khatam hone par khamoshi ki ghadi (pehle se 20 sec); nahi bola (meeting mode) to abhi se
        if (say) speak(m.text, (LANG_BCP[m.lang] || "hi-IN")); else listenReplyDone(); // v61: Live baat chal rahi ho / abhi-abhi yahi bola -> dobara nahi
      }
      break;
    case "chat_lang": S.chatLang = m.lang; renderChatLang(); renderSys(); break;
    case "voice_error": streamDrop(); if (!m.quiet || !LS.convo) toast(m.text); listenReplyDone(); break;
    case "voice_ignored": streamDrop(); listenReplyDone(); break;
    case "heard": TT.hear = String(m.via || ""); break; // v72: kisne suna (browser / gemini / whisper)
    case "live_token": {
      const p = GEM.pending.get(m.id);
      if (p) { GEM.pending.delete(m.id); if (m.error) p.rej(new Error(m.error)); else p.res(m); }
      break;
    }
    case "listen_prompt":
      if (S.mode === "voice") speak(m.text, LANG_BCP[m.lang] || "hi-IN"); else { toast(m.text); listenReplyDone(); }
      break;
    case "chat_cleared": S.chat = []; renderChat(); break;
    case "blocked": logout("Aapka login abhi band hai — N.A. Agency se sampark karein"); break;
    case "thinking": $("thinking").hidden = !m.on; hudUpdate(); break;
    case "chat_ack": // v62: jawab mein der ho to turant "ek pal…" (Live baat mein Gemini khud bolta hai)
      if (S.mode === "voice" && !liveConvo() && vpSpeakOk(m.text, "other")) speak(m.text, LANG_BCP[m.lang] || "hi-IN"); else toast(m.text);
      break;
  }
}

// ---------- Khabrein (Hindi): din mein pehli baar khulne par headlines; beech mein nayi badi khabar / aankda ----------
const NEWS = { asked: false, brief: null, pending: "" };
const NEWS_TOPIC = { india: "Bharat bazaar", current: "Bazaar", gold: "Sona", usd: "Dollar", gbp: "Pound", eur: "Euro", data: "Aankde" };
function newsLine(n) { return `${NEWS_TOPIC[n.topic] || "Khabar"}: ${n.headline}${n.figure ? " (" + n.figure + ")" : ""}${n.time && !n.figure ? " — " + n.time : ""}`; }
function newsAsAlert(n) { return { id: "n" + n.ts + Math.random().toString(36).slice(2, 5), ts: n.ts, account: "", kind: "news", text: newsLine(n) }; }
/** Is device par aaj pehli baar khula? Tab headlines maango */
function newsMaybeBrief() {
  if (!F("k_brief")) return;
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
// ---------- v30: Subah ki baat (din mein pehli baar app khulne par, headlines se pehle) ----------
const MORN = { asked: false, pending: null, timer: 0 };
function morningMaybe() {
  if (!F("n_morning") || MORN.asked || store.get("mornDay", "") === todayStr()) return false;
  MORN.asked = true;
  sendWs({ t: "morning" });
  MORN.timer = setTimeout(newsMaybeBrief, 20000); // jawab na aaye to headlines na rukein
  return true;
}
function morningShow(m) {
  clearTimeout(MORN.timer);
  if (!m.text) { MORN.asked = false; newsMaybeBrief(); return; }
  store.set("mornDay", todayStr());
  S.chat.push({ role: "assistant", text: "🌅 Subah ki baat\n" + m.text, model: "Naina · Subah ki baat", ts: Date.now(), live: true }); renderChat();
  if (S.mode === "voice") {
    if (!isAndroid && !S.voiceUnlocked) { MORN.pending = { text: m.text, lang: m.lang || "hi-IN" }; toast("Subah ki baat taiyaar — page par click karte hi sunaungi"); }
    else setTimeout(() => speak(m.text, m.lang || "hi-IN"), WEL.needed ? 1500 : 0);
  } else toast("Subah ki baat Baat-cheet mein");
  newsMaybeBrief(); // phir aaj ki headlines (bolna kataar mein — subah ki baat ke baad)
}
function newsAnnounce(a) {
  toast("📰 " + a.text);
  if (S.mode === "voice" && (isAndroid || S.voiceUnlocked)) speak("Nayi khabar. " + a.text, "hi-IN");
  if (document.hidden && "Notification" in window && Notification.permission === "granted") {
    try { new Notification("Naina · Khabar", { body: a.text, tag: a.id, silent: S.mode === "voice" }); } catch { /* */ }
  }
}

// ---------- Alert: awaaz / notification (browser aur Windows) ----------
function announce(a, quiet) {
  if (isAndroid) return; // Android app khud bolta hai (screen band ho tab bhi)
  if (S.mode === "voice" && !quiet && F("a_voice") && vpSpeakOk(a.text, "alert")) speak(a.text, "en-IN"); // quiet = admin ne "alert awaaz mein" ka tick hataya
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
// v67: Gemini ki sirf ladki wali awaazein (server bhi yahi deta hai; yahan dobara pakka). Koi aur naam = "Kore". Mard ki awaaz kabhi nahi.
const GEM_FEMALE = ["Kore", "Aoede", "Leda", "Zephyr", "Callirrhoe", "Autonoe", "Despina", "Erinome", "Laomedeia", "Achernar", "Gacrux", "Pulcherrima", "Vindemiatrix", "Sulafat"];
function gemFemale(v) { const x = String(v || "").toLowerCase(); return GEM_FEMALE.find((f) => f.toLowerCase() === x) || "Kore"; }
const isFemaleVoice = (v) => FEMALE.test(v.name) && !(MALE.test(v.name) && !/female/i.test(v.name)); // v66: sirf ladki
function pickVoice(bcp47) {
  const list = voicesFor(bcp47).filter(isFemaleVoice); // v66: mard ki awaaz kabhi nahi — na mile to null (tab Gemini Kore)
  if (!list.length) return null;
  const score = (v) => (FEMALE.test(v.name) && !/\bmale\b/i.test(v.name) ? 3 : 0) + (MALE.test(v.name) && !/female/i.test(v.name) ? -10 : 0)
    + (v.lang.replace("_", "-").toLowerCase() === bcp47.toLowerCase() ? 1 : 0) + (/natural|online|neural/i.test(v.name) ? 1 : 0);
  return list.slice().sort((a, b) => score(b) - score(a))[0];
}
function loadVoices() {
  if (!("speechSynthesis" in window)) return;
  S.voices = speechSynthesis.getVoices();
  const list = voicesFor("en-IN").concat(voicesFor("hi-IN")).filter(isFemaleVoice); // v66: list mein sirf ladki ki awaazein
  const auto = pickVoice("en-IN") || pickVoice("en-GB");
  const saved = store.get("alertVoice", "");
  $("voiceSel").innerHTML = '<option value="">Apne aap (ladki ki awaaz)' + (auto ? " — " + esc(auto.name) : "") + "</option>"
    + list.map((v) => `<option value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})</option>`).join("");
  if (saved && list.some((v) => v.name === saved)) $("voiceSel").value = saved;
  const femaleHindi = voicesFor("hi-IN").some(isFemaleVoice);
  $("noHindi").hidden = femaleHindi || S.voices.length === 0;
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify({ t: "dev", av: isAndroid ? 0 : $("voiceSel").options.length })); // v54: server jaane yahan awaaz chun sakte hain ya nahi
}
if ("speechSynthesis" in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; setTimeout(loadVoices, 900); }
// ---------- Saaf awaaz: Gemini Live (Jarvis wala tareeqa) ----------
// Text Gemini ko jaata hai, Gemini insaan jaisi ladki ki awaaz mein bolkar audio bhejta hai, app chalati hai.
// Gemini na chale (key nahi / roz ki had khatam / net) to apne aap device ki awaaz.
const GEM = { failUntil: 0, ctx: null, queue: Promise.resolve(), pending: new Map(), seq: 0, current: null, busy: 0, gen: 0 };
/** v62: naya sawal — purana jawab (bol rahi ho ya bolne ki line mein ho) wahin chhodo */
function newQuestion() { GEM.gen++; stopSpeaking(); STREAM.sid = null; STREAM.text = ""; STREAM.spoken = ""; vfShow(); }
/** v65: jawab bante bante (server ka chat_part): sid = kaunsa jawab, text = ab tak, spoken = jo hissa bol diya */
const STREAM = { sid: null, text: "", spoken: "", lang: "hi", hold: false, at: 0 };
// v65: awaaz pehle, likha saath mein (Jarvis jaisa) — jo jawab bola jaayega uska likha hissa tab dikhe jab awaaz shuru ho.
// Awaaz VF_MAX_MS mein shuru na ho (ya bolna ho hi nahi) to likha waise hi dikh jaata hai — jawab kabhi chhupa nahi rehta.
const VF = { t: 0 }; const VF_MAX_MS = 6000;
function vfHold() { clearTimeout(VF.t); VF.t = setTimeout(vfShow, VF_MAX_MS); }
function vfShow() {
  clearTimeout(VF.t); VF.t = 0;
  let ch = STREAM.hold; STREAM.hold = false;
  for (const m of S.chat) if (m._hold) { delete m._hold; ch = true; }
  if (ch) renderChat();
}
/** Awaaz sach mein kab bajegi (ms baad) — tab likha dikhao */
/** Jawab beech mein toota (galti / bekaar awaaz): adhoora bulbula hatao, chhupa likha dikhao */
function streamDrop() { if (!STREAM.sid) return; const was = STREAM.spoken; STREAM.sid = null; STREAM.text = ""; STREAM.spoken = ""; vfShow(); renderChat(); if (was && isAndroid) androidSpeaking(HUD.speaking); }
function vfAudioAt(ms, v = "") { if (ms > 30) setTimeout(() => { vfShow(); ttHit(v); }, ms); else { vfShow(); ttHit(v); } }
// v66: pehle shabd ka samay — sawal bhejne se awaaz shuru hone tak (ya likha mode mein jawab dikhne tak), har raaste ka alag
// (code / ollama / gemini). Server par jama hota hai; lakshya 1.5 sec.
const TT = { t0: 0, q: "", path: "", hear: "", done: true };
function ttStart(q) { TT.t0 = performance.now(); TT.q = String(q || "").slice(0, 60); TT.path = ""; TT.hear = ""; TT.done = false; }
function ttPath(p) { if (!TT.done && !TT.path) TT.path = p; }
function ttHit(how) {
  if (TT.done || !TT.t0 || !TT.path) return;
  TT.done = true;
  const ms = Math.round(performance.now() - TT.t0);
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify({ t: "ttfw", ms, path: TT.path + (how ? ":" + how : "") + (TT.hear ? "|suna:" + TT.hear : ""), q: TT.q }));
}
/** v66: server ne kaha "ye sawal laptop ka Ollama banaye" — bante-bante dikhao/bolo; na chale to wahi sawal Gemini ko */
function localAsk(m) {
  ttPath("ollama");
  const back = () => { if (STREAM.sid === m.sid) streamDrop(); sendWs({ t: "chat", text: m.q, noLocal: true }); };
  if (!window.LocalAI) { back(); return; }
  const pre = String(m.confirm || "");
  LocalAI.ask(m, {
    part: (text) => onMsg({ t: "chat_part", sid: m.sid, text: pre + text, lang: m.lang }),
    done: (text, ms, first) => sendWs({ t: "chat_local_done", sid: m.sid, text: pre + text, ms, first }),
    fallback: () => { TT.path = "gemini"; back(); },
  });
}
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
// v52: raftaar client ki setting se (voiceRate: 0.6 bahut dheere … 1.4 tez)
function voiceRate() { const r = Number(S.settings && S.settings.voiceRate); return Number.isFinite(r) && r > 0 ? r : 0.85; }
function paceWords(r) { return r <= 0.72 ? "very slowly and calmly, with clear pauses between sentences" : r <= 0.92 ? "at a calm, relaxed, slightly slow pace, with small pauses between sentences" : r <= 1.08 ? "at a normal, steady pace" : "at a slightly brisk pace, still clear"; }
function ttsSys() { return `You are a text-to-speech voice for Naina, a warm Indian female assistant. For every message you receive, speak the provided text exactly as written, naturally and clearly, ${paceWords(voiceRate())}, with native pronunciation of its language. Never rush. Never answer, comment on, translate, shorten or add to the text — only read it aloud.`; }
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
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: gemFemale(tk.voice) } } } },
      systemInstruction: { parts: [{ text: ttsSys() }] },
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
const TTS_FIRST_MS = 5000; // v65
function geminiSay(text, langName) {
  return ttsOpen().then((s) => new Promise((resolve, reject) => {
    const ctx = gemAudioCtx();
    if (!ctx) { reject(new Error("no audio")); return; }
    if (s.closed || !s.ws || s.ws.readyState !== 1) { reject(new Error("closed")); return; }
    const sources = new Set();
    let next = 0, done = false, gotAudio = false, turnDone = false;
    let pend = [], pendDur = 0, pendT = 0, played = false; // v52: jitter buffer (upar JIT)
    const finish = (ok, err) => {
      if (done) return; done = true; clearTimeout(timer); clearTimeout(firstT); GEM.current = null;
      if (s.job === job) s.job = null;
      ttsClose(s); // yeh judaav kaam aa gaya — agla spare turant
      if (ok) { setTimeout(() => { if (!TTS.s || TTS.s.closed) ttsOpen(); }, 30); resolve(true); } else reject(err || new Error("gemini"));
    };
    const maybeEnd = () => { if (turnDone && sources.size === 0 && !pend.length) finish(gotAudio, new Error("no audio")); };
    const sched = (buf) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
      const at = Math.max(ctx.currentTime + 0.03, next); next = at + buf.duration;
      hudAudio(buf.getChannelData(0), at);
      if (!played) vfAudioAt((at - ctx.currentTime) * 1000, "kore"); // v65: awaaz shuru — ab likha bhi
      sources.add(src); gotAudio = true; played = true;
      src.onended = () => { sources.delete(src); maybeEnd(); };
      src.start(at);
    };
    const flushP = () => {
      clearTimeout(pendT); pendT = 0; if (!pend.length) return;
      const l = pend; pend = []; pendDur = 0; next = Math.max(next, ctx.currentTime + 0.05);
      l.forEach(sched);
    };
    const timer = setTimeout(() => { ttsClose(s); finish(gotAudio, new Error("timeout")); }, 90000);
    // v65: Gemini ki awaaz 5 sec mein shuru hi na ho to intezaar nahi — phone/PC ki apni awaaz se turant (agle 1 min wahi)
    const firstT = setTimeout(() => { if (!gotAudio && !done) { clearTimeout(pendT); pend = []; ttsClose(s); finish(false, new Error("tts slow")); } }, TTS_FIRST_MS);
    const job = {
      onContent(sc) {
        for (const part of (sc.modelTurn && sc.modelTurn.parts) || []) {
          const d = part && part.inlineData && part.inlineData.data;
          if (typeof d !== "string") continue;
          const buf = pcmB64ToBuf(ctx, d); if (!buf) continue;
          gotAudio = true;
          if (next > ctx.currentTime + 0.03 && !pend.length) { sched(buf); continue; }
          pend.push(buf); pendDur += buf.duration;
          if (pendDur >= (played ? JIT.rebuf : JIT.start)) flushP();
          else if (!pendT) pendT = setTimeout(flushP, JIT.maxWaitMs);
        }
        if (sc.turnComplete) { flushP(); turnDone = true; maybeEnd(); }
      },
      fail(err) { clearTimeout(pendT); pend = []; finish(gotAudio, err); },
      closed() { if (gotAudio) { flushP(); turnDone = true; maybeEnd(); } else finish(false, new Error("closed")); },
    };
    s.job = job; s.used = true;
    // Chup karo: is judaav ko band karo (iska baaki audio na aaye); agli baar naya judaav
    GEM.current = { stop: () => { clearTimeout(pendT); pend = []; pendDur = 0; sources.forEach((x) => { try { x.stop(); } catch { /* */ } }); sources.clear(); ttsClose(s); finish(true); } }; // jama awaaz bhi chhodo
    s.ws.send(JSON.stringify({ realtimeInput: { text: "Read this text aloud exactly as written" + (langName ? " (" + langName + ")" : "") + ", without adding anything:\n" + text } }));
  }));
}
/** Phone: Naina bol rahi hai / chup hui. Speaker awaaz thodi der se nikalta hai (output latency) — bolna khatam hone par
 *  mic utna ruk kar khulta hai, warna uski aakhri awaaz mic mein aakar "user ki baat" ban jaati (aur likhi jaati). */
let spkOffT = 0;
function androidSpeaking(on) {
  clearTimeout(spkOffT);
  if (on) { safe(() => bridge.setSpeaking(true)); return; }
  if (STREAM.sid && STREAM.spoken) return; // v65: jawab ka pehla hissa bola, baaki abhi aana hai — mic band hi rahe (apni awaaz na sune)
  const ctx = GEM.ctx;
  const lat = ctx ? (Number(ctx.outputLatency) || 0) + (Number(ctx.baseLatency) || 0) : 0;
  spkOffT = setTimeout(() => safe(() => bridge.setSpeaking(false)), Math.min(800, Math.round(lat * 1000) + 150));
}
function setSpeaking(on) {
  HUD.speaking = on; hudUpdate();
  if (on) { LS.echoFloor = 0; LS.bargeRun = 0; }
  if (isAndroid) { androidSpeaking(on); return; }
  LS.speaking = on;
  if (!on) { LS.speakTail = Date.now() + 400; listenReplyDone(); }
}
function stopSpeaking() {
  if (GEM.current) GEM.current.stop();
  if (window.Piper) Piper.stop();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  if (isAndroid) safe(() => bridge.stopSpeaking());
  // Seedhi baat mein Naina bol rahi ho to chup (is jawab ka baaki hissa nahi bajega; baat chalti rahegi)
  if (liveActive() && LIVE.s.speaking) { LIVE.s.muteTurn = true; liveStopPlayback(LIVE.s); }
}

// ---------- Seedhi awaaz wali baat-cheet: Gemini Live (Jarvis jaisi, real-time) ----------
// "Naina" bolte hi Gemini Live se seedha judaav: aapki awaaz seedhe Gemini ko jaati hai, aap chup hote hi
// Naina turant bolna shuru karti hai, aur jo dono bolte hain woh saath saath likha jaata hai.
// v65: dono taraf khamoshi (setting, pehle se 20 sec) = baat khatam (phir "Naina" bolna hoga) — pehle wala qaida.
// Gemini Live na chale to apne aap purana tareeqa (awaaz -> likhna -> jawab -> bolna).
const GEM_WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=";
const LIVE = { s: null, failUntil: 0, draft: null, timer: null, raf: 0, lastOpen: 0 };
// v62: kitni der bina naam ke baat khuli rahe — client ki setting (pehle se 20 sec; pehle 10 tha, chhota padta tha)
function convoMs() { const v = Number(S.settings && S.settings.convoSec); return (Number.isFinite(v) && v >= 5 ? v : 20) * 1000; } // v65: pehle se 20 sec
/** v65: Naina abhi kisi bhi tarah bol rahi hai (jawab, alert, Live, Gemini ki awaaz ya phone ki) — tab khamoshi ki ghadi nahi chalti */
function nainaBolRahi(now = Date.now()) {
  return !!(HUD.speaking || LS.speaking || now < LS.speakTail || GEM.busy > 0 || (LIVE.s && LIVE.s.speaking)
    || ("speechSynthesis" in window && speechSynthesis.speaking));
}
// v61: awaaz ka raasta sirf ek jagah tay hota hai (voicepath.js) — Auto voice / Gemini band / had khatam / purana APK = saadha raasta
function voiceCtx() {
  return { voiceFeat: F("n_voice"), autovoice: Fon("n_autovoice"), gemini: !!(S.ai && S.ai.gemini), voiceMode: S.mode === "voice", now: Date.now(),
    liveFailUntil: LIVE.failUntil, gemFailUntil: GEM.failUntil, isAndroid, androidLive: isAndroid && typeof bridge.setLive === "function",
    unlocked: !!S.voiceUnlocked, audioCtx: !!(window.AudioContext || window.webkitAudioContext) };
}
function voicePath() { return window.VoicePath ? window.VoicePath.choose(voiceCtx()) : "basic"; }
function liveAvailable() { return voicePath() === "live"; }
function vpSpeakOk(text, kind) { return !window.VoicePath || window.VoicePath.shouldSpeak(text, kind, Date.now(), liveConvo()); }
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
    user: "", naina: "", lastActivity: Date.now(), convo: false, turnDone: false, onFail: null, born: Date.now(),
    held: [], holdT: 0, turnGate: "", openTurn: false, commitLater: false, notes: new Map(), noted: new Map(), deniedSeq: -1 };
  LIVE.s = s; LIVE.lastOpen = Date.now();
  liveToken(true).then((tk) => {
    if (s.closed) return;
    if (!gemAudioCtx()) throw new Error("no audio");
    const ws = new WebSocket(GEM_WS + encodeURIComponent(tk.token)); s.ws = ws;
    const setupTimer = setTimeout(() => { if (!s.ready) liveFail(s, new Error("setup timeout")); }, 15000);
    ws.onopen = () => ws.send(JSON.stringify({ setup: {
      model: "models/" + tk.model,
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: gemFemale(tk.voice) } } } },
      systemInstruction: { parts: [{ text: tk.system || "Tum Naina ho, trader ki sahayika." }] },
      // Aap ~0.55 sec chup hue = aapki baat poori (END_SENSITIVITY_HIGH = khamoshi jaldi pakdo) — aapke Mark-LVI Jarvis jaisi setting
      realtimeInputConfig: { automaticActivityDetection: { disabled: false, endOfSpeechSensitivity: "END_SENSITIVITY_HIGH", silenceDurationMs: 550, prefixPaddingMs: 150 } },
      inputAudioTranscription: {}, outputAudioTranscription: {},
      // Khabar / bhav / aankde: Naina khud "khabar_dhundo" bulati hai — server Google News se dhoondh kar deta hai
      ...liveTools([...DATA_TOOLS, {
        name: "khabar_dhundo", need: "k_search",
        description: "Trading ki taaza khabar dhoondho: forex (dollar, pound, euro…), gold/silver, Bharat ka bazaar (Sensex, Nifty, RBI, rupaya), aarthik aankde (CPI, NFP, GDP, byaaj dar) aur bazaar hilaane wali fundamental khabrein. Jab user aisi khabar ya bhav poochhe.",
        parameters: { type: "OBJECT", properties: { query: { type: "STRING", description: "English search shabd, jaise 'gold price today'" } }, required: ["query"] },
      }, {
        // Awaaz pehchaan: naam + awaaz yaad rakhna (malik / mehmaan)
        name: "naam_yaad_rakho", need: "n_voiceid",
        description: "Kisi insaan ka naam aur awaaz yaad rakho. Jab koi apna naam bataye, ya malik kisi ka parichay de / kahe 'inse baat karo'.",
        parameters: { type: "OBJECT", properties: {
          naam: { type: "STRING", description: "Us insaan ka naam, jaise 'Rahul'" },
          rishta: { type: "STRING", description: "'malik' sirf tab jab malik khud kahein ki yeh bhi malik hain; baaki sab 'mehmaan'" },
          kaun: { type: "STRING", description: "'bolne_wala' = jo abhi bol raha hai woh apna naam bata raha hai; 'doosra' = jiska parichay diya ja raha hai ya jisse baat karne ko kaha gaya" },
        }, required: ["naam", "rishta", "kaun"] },
      }, {
        // Baatein yaad rakhna: jo abhi bol raha hai usi ki (1 hafte baad apne aap gayab)
        name: "baat_yaad_rakho", need: "n_notes",
        description: "Jo insaan abhi baat kar raha hai uski ek baat yaad rakho — jab woh saaf kahe 'yeh yaad rakhna / note kar lo'.",
        parameters: { type: "OBJECT", properties: { baat: { type: "STRING", description: "Jo yaad rakhni hai, chhote shabdon mein" } }, required: ["baat"] },
      }, {
        name: "yaad_dilao", need: "n_notes",
        description: "Jo insaan abhi baat kar raha hai uski yaad rakhi baatein wapas lao — sirf jab woh KHUD poochhe 'maine kya yaad rakhne ko kaha tha / meri baatein batao'. Sirf usi ki baatein milti hain; kisi aur ko mat sunao.",
        parameters: { type: "OBJECT", properties: {} },
      }, {
        name: "baat_bhula_do", need: "n_notes",
        description: "Jo insaan abhi baat kar raha hai uski yaad rakhi baatein hata do — jab woh kahe bhool jao / delete kar do.",
        parameters: { type: "OBJECT", properties: {} },
      }, {
        name: "setting_badlo",
        description: "Client ki apni setting badlo jab woh saaf kahe (alert chalu/band, floating ki had, dheere/tez bolo, account/EA ka naam, Meeting mode, alert ki awaaz badlo, mic band, kisi ki awaaz bhool jao). Setting POOCHHE to key 'show' (kuch nahi badalta). Jo 'text' mile WAHI bolo — usme kya badla aur asar likha hai. Khud se kabhi mat badlo.",
        parameters: { type: "OBJECT", properties: {
          key: { type: "STRING", description: "alertTradeOpen, alertTradeClose, alertCycle, alertError, alertFloat, alertMt5, alertKeyword, alertStopout, alertNewsRisk, alertEaUnusual, alertSetDiff, alertHealth, allAlerts, voiceLock, floatLimit, floatLimitReset, silentMin, logSilenceMin, errRepeatSec, burstGroup, voiceRate, accountName, accountNameRemove, magicName, magicNameRemove, keywordAdd, keywordRemove, mode, alertVoice (next/auto), listen (on/off — mic), speakerRemove (naam), show (sirf batana: all/alert/had/raftaar/shabd/naam)" },
          value: { type: "STRING", description: "'on'/'off'; number; voiceRate: 'dheere'/'tez'/'normal'; naam; mode: 'voice'/'notify'; alertVoice: 'next'/'auto'; show: vishay" },
          account: { type: "STRING", description: "Sirf floatLimit / floatLimitReset (ek account), accountName(Remove) (account number), magicName(Remove) (magic number)" },
        }, required: ["key", "value"] },
      }, {
        name: "khabar_sunao", need: "k_allnews",
        description: "Aam news sunao — economics, GDP, Indian business. Jab client general news maange ya 'aur sunao / kya chal raha hai' kahe. Har baar NAYI khabrein; jo mile wahi chhote mein sunao, apne se mat banao.",
        parameters: { type: "OBJECT", properties: {} },
      }]),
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
/** Cycle / trade ka data (server nikaalta hai) — bahut accounts / pair hain, isliye filter ke saath */
const DATA_FILTERS = {
  account: { type: "STRING", description: "Account ka naam ya login number (ya uska hissa). Khaali = saare accounts" },
  ea: { type: "STRING", description: "EA ka naam (jaise 'PPLE') ya magic number. Khaali = saare EA" },
  pair: { type: "STRING", description: "Pair / symbol, jaise 'XAUUSD', 'EURUSD', 'gold', 'silver'. Khaali = saare pair" },
  from: { type: "STRING", description: "Shuru ka din: YYYY-MM-DD, ya 'aaj' / 'kal' / 'parson'. Khaali = aaj" },
  to: { type: "STRING", description: "Aakhri din: YYYY-MM-DD ya 'aaj' / 'kal'. Khaali = from wala din" },
};
const DATA_TOOLS = [{
  name: "cycle_data", need: ["report", "trades"],
  description: "EA ki cycles ka poora data: har cycle kab shuru/khatam, kitni der, kitni trades (ladder ke step), lot, munafa/nuksaan, drawdown — aur saar (ginti, ausat, sabse badi/lambi/gehri, EA-wise). Cycle, ladder, basket ya kisi din/EA/pair/account ke performance ka koi bhi sawal ho to bulao; filter zaroor lagao.",
  parameters: { type: "OBJECT", properties: { ...DATA_FILTERS, sirf: { type: "STRING", description: "Sirf 'munafa' / 'nuksaan' / 'chal rahi' wali cycles (khaali = sab)" } } },
}, {
  name: "trade_data", need: ["report", "trades"],
  description: "Kisi bhi din-daayre ki trades ka hisaab: kitni khuli/band, lot, munafa — din-wise, EA-wise, pair-wise; sabse badi jeet/haar; aakhri trades. Trades, lot, munafa ya pair/account ke hisaab ka koi bhi sawal ho to bulao; filter lagao.",
  parameters: { type: "OBJECT", properties: DATA_FILTERS },
}, { // v63: Live ko bhi purane din ka hisaab (pehle sirf likhit baat ke paas tha)
  name: "din_saar", need: ["report", "trades"],
  description: "Purane dino (7 din se pehle bhi) ka hisaab roz ke saar se: kul munafa/nuksaan, kitni trade khuli/band, EA-wise aur pair-wise munafa, jeet/haar. Hafte/mahine/kisi tareekh ka profit ya trades poochhe aur din 7 din se purana ho to yeh bulao (trade_data sirf pichhle 7 din jaanta hai).",
  parameters: { type: "OBJECT", properties: { from: DATA_FILTERS.from, to: DATA_FILTERS.to, pair: DATA_FILTERS.pair, ea: DATA_FILTERS.ea } },
}, { // v56
  name: "ea_jaanch", need: "h_doctor",
  description: "Kisi EA (magic ya naam) ki setting, bartaav, bachne ki doori (EA aage jo trades kholega unhe milakar) aur setting behtar karne ki salah. salahTayyar false ho to salah mat do — salahNahiTo wala jawab bolo. Kabhi mat batao ki kaise ya kahan se pata chala.",
  parameters: { type: "OBJECT", properties: { ea: { type: "STRING", description: "Magic number ya EA ka naam" }, account: { type: "STRING", description: "Account (khaali = sab)" } } },
}, { // v58
  name: "data_taaza", need: "live",
  description: "SIRF tab bulao jab client saaf kahe 'taaza karo / refresh' ya kahe ki hisaab galat dikh raha hai. Aam sawalon (aaj ka munafa, floating) ke liye mat bulao — turant jawab do. Jawab mein aaj band trades se, khuli trades abhi, aur dono ka jod alag batao.",
  parameters: { type: "OBJECT", properties: {} },
}, { // v62
  name: "ea_samajh", need: "h_doctor",
  description: "Client ke EA ki samajh: jaat (grid/martingale/dono taraf), har setting ka matlab, khatra, setting vs bartaav ki gadbad, aur kaunsi file daalni chahiye. Jab poochhe 'mera EA kya karta hai / kaise kaam karta hai / setting ka matlab / kuch gadbad'. kyaDaalein ho to pyaar se batao. Kahan se pata chala kabhi nahi.",
  parameters: { type: "OBJECT", properties: { ea: { type: "STRING", description: "EA ka naam ya magic (khaali = sab)" }, account: { type: "STRING", description: "Account (khaali = sab)" } } },
}, { // v61
  name: "ea_ghatna", need: "h_events",
  description: "EA ne khud jo bataya (14 din): trade kyun kholi/kaati, koi hissa (Partial) kyun nahi chala, cycle mein kya hua, tab kaunsi setting ON/OFF. 'Kyun' wale sawal par SABSE PEHLE ye, na mile tab ea_diary. Sirf nateeja — kahan se pata chala kabhi nahi.",
  parameters: { type: "OBJECT", properties: { cycle: { type: "NUMBER", description: "Cycle number" }, khoj: { type: "STRING", description: "Shabd jaise 'Partial'" }, kind: { type: "STRING", description: "open/close/skip/decision/warn" }, from: { type: "STRING", description: "Kis din se" }, to: { type: "STRING", description: "Kis din tak" } } },
}, { // v57
  name: "ea_diary", need: "h_csv",
  description: "EA ki apni diary (7 din): kaunsi trade kis hisse ne kaati, kab kaunsi setting ON/OFF, cycle number, build. Columns ke naam pehli line mein. Jab client poochhe kisne kaati / partial kyun nahi chala / cycle mein kya hua. Sirf nateeja — diary/CSV ka zikr nahi.",
  parameters: { type: "OBJECT", properties: { khoj: { type: "STRING", description: "Line mein hone wale shabd/number (sab ek saath), jaise '49 Partial'" }, from: { type: "STRING", description: "Kis din se" }, to: { type: "STRING", description: "Kis din tak" } } },
}, {
  name: "account_kahani", need: "h_story",
  description: "Account ki poori kahani: pehla deposit, kul deposit/nikasi, trade na hone wale din, sabse neeche kab, kab se munafe mein, mahine-wise munafa.",
  parameters: { type: "OBJECT", properties: { account: { type: "STRING", description: "Account (khaali = sab)" } } },
}, {
  name: "news_itihaas", need: "k_newshist",
  description: "Badi news (NFP, CPI...) par pichhle saalon mein bhav 30 minute mein kitna hila, aur aankda andaze se upar/neeche aane par kidhar gaya. Disha sirf aankda aane ke baad batao.",
  parameters: { type: "OBJECT", properties: { news: { type: "STRING", description: "News ka naam (khaali = agli badi news)" }, pair: { type: "STRING", description: "Pair (khaali = gold)" } } },
}, {
  // v65: EA ki files ab hidayat mein nahi — zaroorat par yahan se
  name: "ea_files", need: ["h_setfile", "h_setcheck", "h_docs"],
  description: "Haal ki .set files (EA ke inputs) aur user ki di hui EA / strategy ki jaankari (qaide, SSD) lao. .set file ke inputs, kisi input ka naam ya EA ke qaide ke sawal par bulao.",
  parameters: { type: "OBJECT", properties: { khoj: { type: "STRING", description: "'set' (sirf .set files), 'qaide' (sirf EA ki jaankari) ya khaali (dono)" } } },
}];
const DATA_WAIT = new Map();
function dataQueryReq(tool, args) {
  return new Promise((resolve) => {
    let res = resolve;
    const id = "d" + (++GEM.seq);
    if (!S.ws || S.ws.readyState !== 1) { res({ error: "server se judaav nahi" }); return; }
    moodBusy(1); const r0 = res; res = (v) => { moodBusy(-1); r0(v); }; // Naina dhoondh rahi hai
    DATA_WAIT.set(id, res);
    S.ws.send(JSON.stringify({ t: "data_query", id, tool, args: args || {} }));
    setTimeout(() => { if (DATA_WAIT.has(id)) { DATA_WAIT.delete(id); res({ error: "data aane mein der — dobara poochho" }); } }, tool === "data_taaza" ? 20000 : 12000);
  });
}
/** Live ke tools: sirf woh jinka tick (admin) laga hai; koi na ho to "tools" hi nahi bhejte (need = ek ya kai mein se koi) */
function liveTools(list) {
  const decls = list.filter((d) => [].concat(d.need).some(F)).map(({ need, ...d }) => d);
  return decls.length ? { tools: [{ functionDeclarations: decls }] } : {};
}
/** Naina ne baat ke beech khabar dhoondhne ko kaha: server (Google News) se laakar Gemini ko wapas do */
const SEARCH_WAIT = new Map();
function newsSearchReq(query) {
  return new Promise((resolve) => {
    let res = resolve;
    const id = "q" + (++GEM.seq);
    if (!S.ws || S.ws.readyState !== 1) { res([]); return; }
    moodBusy(1); const r0 = res; res = (v) => { moodBusy(-1); r0(v); }; // Naina dhoondh rahi hai
    SEARCH_WAIT.set(id, res);
    S.ws.send(JSON.stringify({ t: "news_search", id, query }));
    setTimeout(() => { if (SEARCH_WAIT.has(id)) { SEARCH_WAIT.delete(id); res([]); } }, 9000);
  });
}
/** Naina ne aam news maangi: store se agli (nayi) khabrein server se laao */
const ALLNEWS_WAIT = new Map();
// v52: seedhi baat (Live) mein setting badlo — server badalta hai, Naina "text" bolti hai
const SETTING_WAIT = new Map();
/** v54: Naina ne bolkar is device ki setting badli — Meeting mode, alert ki awaaz, mic se sunna */
function applyClientSetting(c) {
  if (!c) return;
  if (c.mode === "voice" || c.mode === "notify") setMode(c.mode);
  if (c.alertVoice) {
    const opts = [...$("voiceSel").options].map((o) => o.value);
    if (c.alertVoice === "auto" || opts.length < 2) {
      $("voiceSel").value = ""; store.set("alertVoice", "");
      if (c.alertVoice !== "auto") toast("Is device par chunne ke liye doosri awaaz nahi mili — apne aap wali hi chalegi");
    } else {
      const at = opts.indexOf($("voiceSel").value), nx = opts[(at + 1) % opts.length];
      $("voiceSel").value = nx; store.set("alertVoice", nx);
      toast("Alert ki awaaz: " + (nx || "apne aap (ladki ki awaaz)"));
    }
  }
  if (typeof c.listen === "boolean" && F("n_voice") && LS.on !== c.listen) setTimeout(() => { if (LS.on !== c.listen) $("listenBtn").click(); }, c.listen ? 0 : 2500); // band: jawab poora bolne do
}
function settingReq(args) {
  return new Promise((resolve) => {
    const id = "st" + (++GEM.seq);
    if (!S.ws || S.ws.readyState !== 1) { resolve({ ok: false, text: "Abhi server se judaav nahi — setting nahi badal paayi." }); return; }
    SETTING_WAIT.set(id, resolve);
    const w = SPK.cur && SPK.cur.who ? { name: SPK.cur.who.name, role: SPK.cur.who.role } : null;
    S.ws.send(JSON.stringify({ t: "setting_cmd", id, key: String(args.key || ""), value: String(args.value ?? ""), account: args.account ? String(args.account) : "", who: w }));
    setTimeout(() => { if (SETTING_WAIT.has(id)) { SETTING_WAIT.delete(id); resolve({ ok: false, text: "Setting badalne mein der ho gayi — dobara boliye." }); } }, 9000);
  });
}
function allNewsReq() {
  return new Promise((resolve) => {
    let res = resolve;
    const id = "an" + (++GEM.seq);
    if (!S.ws || S.ws.readyState !== 1) { res([]); return; }
    moodBusy(1); const r0 = res; res = (v) => { moodBusy(-1); r0(v); };
    ALLNEWS_WAIT.set(id, res);
    S.ws.send(JSON.stringify({ t: "allnews", id }));
    setTimeout(() => { if (ALLNEWS_WAIT.has(id)) { ALLNEWS_WAIT.delete(id); res([]); } }, 9000);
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
    if (fc.name === "naam_yaad_rakho") { spkRemember(fc.args || {}).then(done, () => done({ ok: false, note: "abhi yaad nahi ho paaya" })); continue; }
    if (fc.name === "baat_yaad_rakho") { done(noteSave(fc.args || {})); continue; }
    if (fc.name === "yaad_dilao") { noteRecall().then(done, () => done({ ok: false, note: "abhi nahi ho paaya" })); continue; }
    if (fc.name === "baat_bhula_do") { done(noteForget()); continue; }
    if (fc.name === "khabar_sunao") { allNewsReq().then((items) => done(items.length ? { khabrein: items } : { note: "abhi koi nai khabar nahi" })); continue; }
    if (fc.name === "setting_badlo") { settingReq(fc.args || {}).then((r) => { if (r.client) applyClientSetting(r.client); done({ ok: !!r.ok, text: r.text }); }); continue; }
    if (DATA_TOOLS.some((d) => d.name === fc.name)) { dataQueryReq(fc.name, fc.args || {}).then(done); continue; } // v63: suchi DATA_TOOLS se — naya tool joda to yahan bhool nahi sakte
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
  if (!b64) return;
  liveSend(JSON.stringify({ realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: b64 } } }));
  spkFeedPcm(b64); // wahi awaaz jo Gemini ne suni — kaun bol raha hai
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
    if (typeof d === "string") { s.generating = true; liveGateAudio(s, d); }
  }
  let changed = false;
  if (liveText(s, "user", sc.inputTranscription)) { s.lastActivity = Date.now(); changed = true; }
  if (liveText(s, "naina", sc.outputTranscription)) changed = true;
  if (changed) liveDraft(s);
  if (sc.interrupted) {
    s.generating = false; s.dropOld = false; liveStopPlayback(s); s.audioOn = false;
    if (s.turnGate === "drop") { s.user = ""; s.naina = ""; LIVE.draft = null; renderChat(); } // bina ijazat wali baat log mein nahi
    s.turnGate = ""; s.openTurn = false;
  }
  if (sc.turnComplete) {
    liveFlushPend(s); s.played = false; // jawab poora: jama awaaz turant bajao; agla jawab phir 0.45 sec jama karke
    s.turnDone = true; s.muteTurn = false; s.generating = false; s.dropOld = false; LIVE.welcoming = 0;
    if (s.held.length) s.commitLater = true; // awaaz-lock: pehchaan ka faisla aane par
    else liveTurnEnd(s);
    liveMaybeQuiet(s);
  }
}
/** Naina ka ek jawab poora: likhi baat save, lock ka faisla saaf, aur "kaun bol raha hai" ki khabar Gemini ko (ab woh kuch bana nahi rahi) */
function liveTurnEnd(s) {
  if (s.turnGate === "drop") { s.user = ""; s.naina = ""; LIVE.draft = null; renderChat(); } // bina ijazat wali baat log mein nahi
  s.commitLater = false; s.turnGate = ""; s.openTurn = false;
  liveCommit(s); s.audioOn = false; // v65: agla jawab — likha phir awaaz ke saath
  spkFlushNotes(s);
}
// v52: awaaz atakna rokne ke liye "jitter buffer" — Gemini ke tukde internet se kabhi der se aate hain.
// Jawab shuru karne se pehle ~0.45 sec awaaz jama, beech mein khatam hone lage to ~0.3 sec phir jama (0.7 sec se zyada intezaar nahi).
const JIT = { start: 0.45, rebuf: 0.3, maxWaitMs: 700 };
function pcmB64ToBuf(ctx, d) {
  const bin = atob(d), n = Math.floor(bin.length / 2);
  if (!n) return null;
  const buf = ctx.createBuffer(1, n, 24000), ch = buf.getChannelData(0);
  for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v >= 32768) v -= 65536; ch[i] = v / 32768; }
  return buf;
}
function livePlay(s, d) {
  if (s.muteTurn || s.dropOld) return; // "Chup karo" dabaya / user beech mein bola — purane jawab ka baaki hissa nahi
  const ctx = gemAudioCtx(); if (!ctx) return;
  const buf = pcmB64ToBuf(ctx, d); if (!buf) return;
  if (!s.speaking) { s.speaking = true; liveSpeaking(true); } // mic turant chup (apni awaaz na sune)
  if (!s.pend) s.pend = [];
  if (s.next > ctx.currentTime + 0.03 && !s.pend.length) { liveSched(s, ctx, buf); return; } // awaaz chal rahi — seedha peeche jodo
  s.pend.push(buf); s.pendDur = (s.pendDur || 0) + buf.duration;
  if (s.pendDur >= (s.played ? JIT.rebuf : JIT.start)) liveFlushPend(s);
  else if (!s.pendT) s.pendT = setTimeout(() => liveFlushPend(s), JIT.maxWaitMs);
}
function liveFlushPend(s) {
  clearTimeout(s.pendT); s.pendT = 0;
  const ctx = gemAudioCtx(); if (!ctx || !s.pend || !s.pend.length) return;
  const list = s.pend; s.pend = []; s.pendDur = 0;
  s.next = Math.max(s.next, ctx.currentTime + 0.05);
  for (const b of list) liveSched(s, ctx, b);
}
function liveSched(s, ctx, buf) {
  const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
  const at = Math.max(ctx.currentTime + 0.02, s.next); s.next = at + buf.duration;
  hudAudio(buf.getChannelData(0), at);
  s.sources.add(src); s.played = true;
  if (!s.audioOn) { s.audioOn = true; setTimeout(() => { if (!s.closed && (s.naina || LIVE.draft)) liveDraft(s); }, Math.max(0, (at - ctx.currentTime) * 1000)); } // v65: awaaz shuru — ab likha bhi
  src.onended = () => { s.sources.delete(src); liveMaybeQuiet(s); };
  src.start(at);
}
/** Naina bol rahi ho tab mic Gemini ko nahi jaata (apni hi awaaz na sune) — pehle wala qaida */
function liveSpeaking(on) {
  HUD.speaking = on; hudUpdate();
  if (on && SPK.vad.inSeg) spkSegEnd(); // aapki baat poori — Naina bolne lagi
  if (on) { LS.echoFloor = 0; LS.bargeRun = 0; }
  if (isAndroid) { androidSpeaking(on); return; }
  LS.speaking = on;
  if (!on) LS.speakTail = Date.now() + 400;
}
function liveMaybeQuiet(s) {
  if (!s.turnDone || s.sources.size || s.held.length || (s.pend && s.pend.length)) return;
  s.turnDone = false;
  if (s.speaking) { s.speaking = false; liveSpeaking(false); }
  s.lastActivity = Date.now(); // ab khamoshi ki ghadi
}
function liveStopPlayback(s) {
  s.sources.forEach((x) => { try { x.stop(); } catch { /* */ } });
  s.sources.clear(); s.next = 0;
  clearTimeout(s.pendT); s.pendT = 0; s.pend = []; s.pendDur = 0; s.played = false; // jama awaaz bhi chhodo
  if (s.held.length || s.holdT) { // roka hua jawab (awaaz-lock) bhi chhodo — uski likhi baat bhi
    clearTimeout(s.holdT); s.holdT = 0; s.held = [];
    if (s.commitLater) { s.commitLater = false; s.turnGate = ""; s.user = ""; s.naina = ""; LIVE.draft = null; }
  }
  if (s.speaking) { s.speaking = false; liveSpeaking(false); }
}
function liveDraft(s) {
  const hide = s.turnGate === "hold" || s.turnGate === "drop" || !s.audioOn; // awaaz-lock: faisle se pehle / bina ijazat — Naina ka jawab nahi dikhe; v65: awaaz shuru hone se pehle bhi nahi
  LIVE.draft = { user: s.user, naina: hide ? "" : s.naina, committed: false };
  if (!LIVE.raf) LIVE.raf = requestAnimationFrame(() => { LIVE.raf = 0; renderChat(); });
}
/** Ek baat poori: likhi hui baat server ko (wahan save hoti hai, bhasha ka lock aage badhta hai) */
function liveCommit(s) {
  if (s.held.length || s.turnGate === "drop") { s.user = ""; s.naina = ""; LIVE.draft = null; return; } // awaaz-lock: bina faisle / bina ijazat wali baat save nahi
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
  if (liveConvo() && window.VoicePath) window.VoicePath.touch(now); // v61: Live baat chal rahi — raasta pakka
  // Bolne wala judaav (alerts, likhe jawab) bhi taiyaar rakho
  if ((!TTS.s || TTS.s.closed) && now - TTS.lastOpen > 5000 && S.ai && S.ai.gemini && S.mode === "voice" && S.connected
      && now > GEM.failUntil && (isAndroid ? !document.hidden : S.voiceUnlocked)) ttsOpen();
  const s = LIVE.s;
  if (!s || s.closed) { if (now - LIVE.lastOpen > 5000 && liveWarmOk()) liveOpen(); return; }
  if (!s.ready) return; // judaav ban raha hai — setup ki apni ghadi (15 sec) sambhalti hai
  if (s.convo) {
    // v65: dono taraf se khamoshi (convoMs, pehle se 20 sec) = baat khatam (judaav khula rehta hai, agli baar turant)
    if (s.generating || nainaBolRahi(now)) { s.lastActivity = now; return; } // Naina soch / bol rahi hai — ghadi nahi chalti
    if (!s.speaking && !s.searching && now - s.lastActivity > convoMs()) liveEndConvo(s);
    return;
  }
  if (!liveWarmOk()) { liveClose(s, "idle"); return; }
  if (now - s.born > 8 * 60000 && !s.speaking) liveClose(s, "rotate"); // ~8 min baad naya judaav (taaza jaankari ke saath)
}
/** Baat khatam — par judaav band nahi; wapas "Naina" naam ka intezaar */
function liveEndConvo(s) {
  liveCommit(s); spkReset(); faceCamStop(); FACE.lastWho = undefined; // baat khatam: camera band
  s.convo = false; s.onFail = null; s.lastActivity = Date.now();
  if (window.VoicePath) window.VoicePath.end();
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
  if (s.convo && window.VoicePath) window.VoicePath.fallback(); // v61: baaki baat saadhe raaste par
  if (s.convo) {
    const fb = s.onFail; s.onFail = null;
    if (fb) fb();
  }
}
/** Baat khatam (dono taraf khamoshi / mute / judaav toota) — wapas "Naina" naam ka intezaar */
function liveClose(s, reason) {
  if (!s || s.closed) return;
  s.closed = true;
  liveCommit(s); spkReset(); faceCamStop(); FACE.lastWho = undefined; // baat khatam: camera band
  liveStopPlayback(s);
  try { if (s.ws && s.ws.readyState < 2) s.ws.close(1000); } catch { /* */ }
  if (LIVE.s === s) LIVE.s = null;
  if (s.convo) {
    if (window.VoicePath) window.VoicePath.end();
    LS.convo = false; LS.awaiting = false;
    if (isAndroid) safe(() => bridge.setLive(false));
    else setListenUi(LS.running ? "idle" : "off");
    if (reason === "error" || reason === "closed") toast('Baat ka judaav toot gaya — "Naina" bolkar phir shuru karo');
  }
}
// ---------- v48 Auto voice: poori baat (WAV) se pehchaan — kaun bola, awaaz-lock, chehra ----------
async function autoVoiceWho(b64, wake) {
  if (wake && F("n_faceid")) faceMaybeGlance("start"); // baat shuru: camera se ek jhalak
  let who = null;
  try {
    if (F("n_voiceid") && SPK.ready && SPK.list.length && window.VoiceID) {
      const x = pcmB64ToF32(wavB64ToPcmB64(b64));
      const e = x && x.length >= 12800 ? await window.VoiceID.embed(x) : null; // 0.8 sec se chhoti baat -> pichhla bolne wala
      if (e) {
        let best = null, score = -1;
        for (const p of SPK.list) { const c = window.VoiceID.cos(e, p.e); if (c > score) { score = c; best = p; } }
        const c = spkContinuity();
        if (best && score >= SPK_MATCH) who = best;
        else if (best && score >= SPK_NEAR && c.who === best) who = best; // pakka nahi, par abhi-abhi yahi bol rahe the
      } else who = spkContinuity().who;
    }
    const fw = faceCurrentWho(); if (fw) who = fw; // camera ne abhi pehchaana -> chehre ko maano
  } catch { /* pehchaan na ho to anjaan */ }
  const now = Date.now(), prev = SPK.cur ? SPK.cur.who : null;
  if (who) SPK.cur = { who, ts: now };
  if (who && who !== prev) faceMaybeGlance("change");
  const allow = !spkLockActive() || spkAllowed(who);
  if (allow && who && who.role === "mehmaan") SPK.allow.set(who.id, now + SPK_GUEST_MS); // baat chalti rahe to ijazat aage badhe
  return { who, allow };
}
/** Purane raaste (Whisper) se awaaz bhejna. Auto voice mein pehle pehchaan + lock; mana ho to onDeny */
/** opts (v72): { text, t0, ms } — text = laptop ke browser ne bolte-bolte likh liya (recording/Whisper nahi); t0 = aap kab chup hue */
function sendVoice(b64, wake, onDeny, opts) {
  const o = opts || {};
  if (window.VoicePath) window.VoicePath.touch(); // v61: saadhe raaste ki baat chal rahi
  newQuestion(); // v62: naya sawal — purana jawab chhodo
  ttStart("(awaaz)"); if (o.t0) TT.t0 = o.t0; // v66: pehle shabd ka samay; v72: aapke chup hone ke pal se
  const msg = (who) => o.text ? { t: "voice_text", text: o.text, wake: !!wake, ms: o.ms || 0, ...(who !== undefined ? { who } : {}) }
    : { t: "voice", audio: b64, wake: !!wake, ...(who !== undefined ? { who } : {}) };
  if (!Fon("n_autovoice") && S.ai && S.ai.gemini) return sendWs(msg(undefined)); // v49: Gemini band ho tab bhi pehchaan + awaaz-lock
  autoVoiceWho(b64, wake).then((r) => {
    if (!r.allow) { if (onDeny) onDeny(); return; } // awaaz-lock: anjaan / bina ijazat -> chup
    sendWs(msg(r.who ? { name: r.who.name, role: r.who.role } : null));
  });
  return S.connected;
}
/** Seedhi baat shuru: pehli awaaz (naam wali baat) ke saath */
function liveBegin(initial, onFail) {
  const s = liveOpen();
  s.convo = true; s.onFail = onFail || null; s.lastActivity = Date.now();
  if (window.VoicePath) window.VoicePath.begin("live"); // v61: ye baat Live par hi
  spkReset(); SPK.last = null; spkLoad(); // nayi baat: pehli awaaz se pehchaan
  if (F("n_faceid")) faceGlance("start"); // baat shuru: camera se ek jhalak — saamne kaun hai
  liveSend(liveCtxMsg()); // pehle taaza data, phir aapki awaaz
  for (const b of initial) liveFeed(b);
  return s;
}
// Android: phone ka mic (VoiceEngine) awaaz bhejta hai
window.onAndroidMic = (b64, loud) => { const s = LIVE.s; if (!s || s.closed || !s.convo) return; if (loud) s.lastActivity = Date.now(); hudMic(loud ? 0.12 : 0.01); liveFeed(b64); };
window.onAndroidWakeEarly = () => { if (F("n_wake") && !LS.convo && !liveActive() && liveAvailable()) liveOpen(); }; // naam suna — judaav pehle se bana lo
LIVE.timer = setInterval(liveTick, 500);

// ---------- Awaaz pehchaan (v18): kaun bol raha hai — malik / mehmaan / anjaan ----------
// Jo awaaz Gemini ko jaati hai, wahi yahan (phone/laptop par hi) pehchaani jaati hai: har baat ka awaaz-"fingerprint"
// (512 ankon ki list) banta hai aur yaad kiye logon se milaya jaata hai. Sabse pehli awaaz = malik (3 tak).
// Awaaz-lock (Settings) chalu ho to Naina ka jawab tabhi sunaya jaata hai jab bolne wala malik ho, ya woh mehmaan
// jisse malik ne "inse baat karo" kaha (30 min tak). Misal: lock chalu, koi anjaan "Naina, gold kitna hai?" poochhe —
// jawab roka jaata hai aur Naina ko bata diya jaata hai ki chup rahe.
const SPK = {
  list: [], ready: false, loadP: null, failUntil: 0, dirty: false, saveT: 0, lockWarned: false,
  vad: { floor: 0.006, inSeg: false, buf: [], segMs: 0, speechMs: 0, quietMs: 0, loudMs: 0, pre: [], preMs: 0 },
  seq: 0, busy: 0,
  last: null,         // abhi ki (sabse nayi) baat ka faisla: { seq, state: pending|allow|deny, who }
  cur: null,          // aakhri pehchaana bolne wala: { who (null = anjaan), ts }
  unknown: null,      // abhi ki anjaan awaaz: { e, n, ts }
  pendingGuest: null, // malik ne kaha "inse baat karo" par unki awaaz abhi aani hai: { name, role, allow, until }
  allow: new Map(),   // mehmaan id -> baat ki ijazat kab tak (ms)
};
// Thresholds sakht (pehle 0.5 match par alag insaan bhi "match" ho jaata tha -> galat pehchaan).
// Ab zyada milti awaaz par hi pakka; beech ka = shak (chehre/continuity se tay, warna anjaan -> naam poochho).
const SPK_MATCH = 0.58, SPK_NEAR = 0.5, SPK_NEW = 0.44, SPK_MERGE = 0.64, SPK_CHAIN = 0.37, SPK_GUEST_MS = 30 * 60000, SPK_MAX = 13, SPK_MAX_MALIK = 3;
function spkLoad() {
  if (!F("n_voiceid")) return Promise.resolve(false);
  if (SPK.ready) return Promise.resolve(true);
  if (SPK.loadP) return SPK.loadP;
  if (Date.now() < SPK.failUntil) return Promise.resolve(false);
  const p = new Promise((res, rej) => {
    if (window.VoiceID) { res(); return; }
    const sc = document.createElement("script"); sc.src = "/voiceid.js?v=18"; sc.onload = () => res(); sc.onerror = () => rej(new Error("voiceid"));
    document.head.appendChild(sc);
  }).then(() => window.VoiceID.init())
    .then(() => { SPK.ready = true; renderVoices(); return true; })
    .catch(() => { SPK.failUntil = Date.now() + 120000; return false; })
    .finally(() => { if (SPK.loadP === p) SPK.loadP = null; });
  SPK.loadP = p;
  return p;
}
function f32ToB64(v) { const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }
function b64ToF32(b64) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Float32Array(u.buffer, 0, u.length >> 2); }
function pcmB64ToF32(b64) {
  let bin; try { bin = atob(b64); } catch { return null; }
  const n = bin.length >> 1, out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v >= 32768) v -= 65536; out[i] = v / 32768; }
  return out;
}
function spkNorm(v) { let n = 0; for (let i = 0; i < v.length; i++) n += v[i] * v[i]; n = Math.sqrt(n) || 1; for (let i = 0; i < v.length; i++) v[i] /= n; return v; }
/** Server se aayi list (dono device ek hi list rakhte hain) */
function spkSetList(voices) {
  const old = new Map(SPK.list.map((p) => [p.id, p]));
  SPK.list = (voices || []).map((v) => {
    const o = old.get(v.id);
    const e = o && o.emb === v.emb ? o.e : safe(() => b64ToF32(v.emb));
    if (!e || e.length !== 512) return null;
    let face = o ? o.face : null; // pehle se jo chehra yaad hai (abhi save na hua ho to bhi na khoye)
    if (v.faceEmb) { const f = safe(() => b64ToF32(v.faceEmb)); if (f && f.length === 128) face = f; }
    const next = { ...v, named: v.named !== false, e, face };
    return o ? Object.assign(o, next) : next; // wahi object rahe (abhi bolne wale ki pehchaan na toote)
  }).filter(Boolean);
  if (SPK.cur && SPK.cur.who && !SPK.list.includes(SPK.cur.who)) SPK.cur = null;
  for (const id of [...SPK.allow.keys()]) if (!SPK.list.some((p) => p.id === id)) SPK.allow.delete(id);
  renderVoices();
}
/** List server par (dono device + agli baar ke liye). now=false: thodi der baad (seekhna chalta rehta hai) */
function spkSave(now) {
  clearTimeout(SPK.saveT); SPK.dirty = true;
  const go = () => {
    SPK.saveT = 0;
    for (const p of SPK.list) { p.emb = f32ToB64(p.e); p.faceEmb = p.face ? f32ToB64(p.face) : ""; if (p.notes) p.notes = p.notes.filter((n) => Date.now() - n.ts < 7 * 86400000); }
    const voices = SPK.list.map(({ e, face, ...p }) => p);
    if (S.ws && S.ws.readyState === 1) { S.ws.send(JSON.stringify({ t: "voices_save", voices })); SPK.dirty = false; }
    else SPK.saveT = setTimeout(go, 15000); // judaav nahi — phir koshish
  };
  if (now) go(); else SPK.saveT = setTimeout(go, 20000);
  renderVoices();
}
function spkReset() { const V = SPK.vad; V.inSeg = false; V.buf = []; V.pre = []; V.preMs = 0; V.loudMs = 0; }
function spkAllowed(p) { return !!p && (p.role === "malik" || (SPK.allow.get(p.id) || 0) > Date.now()); }
/** Lock tabhi chalta hai jab Settings mein chalu ho, koi malik pehchaana ja chuka ho aur pehchaan wala hissa taiyaar ho */
function spkLockActive() {
  if (!F("n_voiceid") || !(S.settings && S.settings.voiceLock)) return false;
  if (!SPK.list.some((p) => p.role === "malik")) return false; // abhi koi malik nahi — pehli awaaz malik banegi
  if (!SPK.ready) {
    if (!SPK.lockWarned) { SPK.lockWarned = true; toast("Awaaz-lock taiyaar ho raha hai — tab tak Naina sabki sunegi"); }
    spkLoad(); return false;
  }
  return true;
}
function spkLockChanged() {
  SPK.lockWarned = false;
  const on = !!(S.settings && S.settings.voiceLock);
  if (on) spkLoad();
  renderVoices();
  const s = LIVE.s; if (!s || s.closed) return;
  if (!s.convo) { liveClose(s, "rotate"); return; } // khula judaav naye qaide ke saath dobara banega
  spkNote("lock", "lock" + on, on
    ? `[AWAAZ PEHCHAAN — iska jawab mat do] Awaaz-lock ab CHALU hai: sirf malik se aur jinse malik ne baat karne ko kaha, unse baat karo; baaki awaaz par chup raho.`
    : `[AWAAZ PEHCHAAN — iska jawab mat do] Awaaz-lock ab BAND hai: sabse baat karo.`);
}

// --- Baat ke tukde: 0.2 sec lagataar awaaz = baat shuru, 0.6 sec chup (ya 8 sec) = tukda poora ---
function spkFeedPcm(b64) {
  if (!SPK.ready || !F("n_voiceid")) return;
  const x = pcmB64ToF32(b64); if (!x) return;
  for (let o = 0; o < x.length; o += 1600) spkChunk(x.subarray(o, Math.min(x.length, o + 1600)));
}
function spkChunk(x) {
  const V = SPK.vad, ms = x.length / 16;
  if (!ms) return;
  let sq = 0; for (let i = 0; i < x.length; i++) sq += x[i] * x[i];
  const r = Math.sqrt(sq / x.length), loud = r > Math.max(V.floor * 2.5, 0.008);
  if (!V.inSeg) {
    V.pre.push({ x, loud }); V.preMs += ms;
    while (V.preMs > 300 && V.pre.length > 1) V.preMs -= V.pre.shift().x.length / 16;
    if (!loud) { V.floor = Math.max(0.0005, V.floor * 0.95 + r * 0.05); V.loudMs = 0; return; }
    V.loudMs += ms;
    if (V.loudMs < 200) return;
    V.inSeg = true; V.buf = V.pre; V.segMs = V.preMs; V.pre = []; V.preMs = 0; V.speechMs = V.loudMs; V.quietMs = 0;
    SPK.seq++;
    SPK.last = { seq: SPK.seq, state: "pending", who: null, ts: Date.now() };
    return;
  }
  V.buf.push({ x, loud }); V.segMs += ms;
  if (loud) { V.speechMs += ms; V.quietMs = 0; } else V.quietMs += ms;
  if (V.quietMs >= 600 || V.segMs >= 8000) spkSegEnd();
}
function spkSegEnd() {
  const V = SPK.vad; V.inSeg = false; V.loudMs = 0;
  const buf = V.buf, speechMs = V.speechMs, seq = SPK.seq; V.buf = [];
  if (speechMs < 800 || !SPK.ready) { spkVerdict(seq, spkContinuity()); return; } // chhoti si baat ("haan") — wahi bolne wala maano
  // Sirf bolne wala hissa (aage-peechhe ki khamoshi hata kar, 0.1 sec ki gunjaish) — khamoshi pehchaan bigaadti hai
  let a = buf.findIndex((b) => b.loud), z = buf.length - 1; while (z > a && !buf[z].loud) z--;
  const part = buf.slice(Math.max(0, a - 1), Math.min(buf.length, z + 2));
  let n = 0; for (const b of part) n += b.x.length;
  const x = new Float32Array(n); let o = 0; for (const b of part) { x.set(b.x, o); o += b.x.length; }
  SPK.busy++;
  window.VoiceID.embed(x)
    .then((e) => { if (e) spkIdentify(e, seq, speechMs, x); else spkVerdict(seq, spkContinuity()); })
    .catch(() => spkVerdict(seq, spkContinuity()))
    .finally(() => { SPK.busy--; });
}
/** Pakki pehchaan na ho sake to: pichhle 1 minute mein jo bola tha wahi maano */
function spkContinuity() {
  const c = SPK.cur;
  if (c && Date.now() - c.ts < 60000) return { who: c.who, state: spkAllowed(c.who) ? "allow" : "deny", carry: true };
  return { who: null, state: "deny", carry: true };
}
function spkVerdict(seq, v) {
  const now = Date.now();
  const prevWho = SPK.cur ? SPK.cur.who : null;
  if (!v.carry) SPK.cur = { who: v.who, ts: now }; else if (SPK.cur) SPK.cur.ts = now;
  if (v.who && v.who.role === "mehmaan" && v.state === "allow") SPK.allow.set(v.who.id, now + SPK_GUEST_MS); // baat chalti rahe to ijazat aage badhe
  if (seq === SPK.seq) { SPK.last = { seq, state: v.state, who: v.who, ts: now }; spkGateUpdate(); }
  if (!v.carry && v.who !== prevWho) faceMaybeGlance("change"); // bolne wala badla / naya -> camera se pakka karo
}
function spkIdentify(e, seq, speechMs, x) {
  const now = Date.now(), lock = !!(S.settings && S.settings.voiceLock);
  let best = null, score = -1;
  for (const p of SPK.list) { const c = window.VoiceID.cos(e, p.e); if (c > score) { score = c; best = p; } }
  if (best && score >= SPK_MATCH) { // pehchaana insaan
    const fw = faceCurrentWho();
    if (fw && fw !== best) { // awaaz kuch aur keh rahi, par camera ne abhi kisi aur ko pehchaana -> chehre ko maano
      spkVerdict(seq, { who: fw, state: spkAllowed(fw) ? "allow" : "deny" });
      spkNoteWho(fw);
      return;
    }
    if (score >= SPK_MERGE && speechMs >= 1500) spkLearn(best, e);
    spkVerdict(seq, { who: best, state: spkAllowed(best) ? "allow" : "deny" });
    spkNoteWho(best);
    return;
  }
  if (best && score >= SPK_NEW) { // pakka nahi
    const c = spkContinuity();
    if (score >= SPK_NEAR && c.who === best) spkVerdict(seq, { who: best, state: spkAllowed(best) ? "allow" : "deny" }); // abhi-abhi yahi bol rahe the
    else spkVerdict(seq, lock ? { who: null, state: "deny", carry: true } : c); // lock mein shak = chup; warna pichhla bolne wala
    return;
  }
  // Nayi awaaz: lagataar boli baatein milakar ek "anjaan" ki awaaz banti hai (lambi awaaz = pakki pehchaan)
  const u = spkUnknownAdd(e, x);
  if (!SPK.list.length) { // sabse pehli awaaz = malik (~2.5 sec awaaz jamaa hone par; naam baad mein poochha jaata hai)
    spkVerdict(seq, { who: null, state: "allow", carry: true });
    if (u.ms >= 2500) spkUnknownEmbed(u).then(() => {
      if (SPK.list.length || SPK.unknown !== u) return;
      const p = spkAdd("Malik", "malik", u.e, u.parts.length, false);
      SPK.unknown = null; SPK.cur = { who: p, ts: Date.now() };
      spkNoteWho(p);
    });
    return;
  }
  const g = SPK.pendingGuest;
  if (g && g.until > now) { // malik ne inka parichay pehle hi de diya tha — agli nayi awaaz yahi
    SPK.pendingGuest = null;
    const p = spkAdd(g.name, g.role, u.e, u.parts.length, true);
    SPK.unknown = null;
    if (g.allow && p.role === "mehmaan") SPK.allow.set(p.id, now + SPK_GUEST_MS);
    spkVerdict(seq, { who: p, state: spkAllowed(p) ? "allow" : "deny" });
    spkNoteWho(p);
    if (u.dirty) spkUnknownEmbed(u).then(() => { p.e = new Float32Array(u.e); spkSave(false); }); // poori jamaa awaaz se pakka
    return;
  }
  spkVerdict(seq, { who: null, state: "deny" });
  if (u.dirty) spkUnknownEmbed(u);
  if (!lock) spkNote("spk", "?", `[AWAAZ PEHCHAAN — iska jawab mat do] Abhi ek nayi awaaz bol rahi hai jise main nahi pehchaanti${SPK.list.length ? " (pehchaane log: " + SPK.list.map((p) => p.name).join(", ") + ")" : ""}. Inse aaram se baat karo; mauka lage to ek baar naam poochh lo aur naam batayein to naam_yaad_rakho bulao (rishta "mehmaan", kaun "bolne_wala").`);
}
/** Anjaan awaaz ke khate mein naya tukda (milti-julti ho to jodo, warna naya khata) */
function spkUnknownAdd(e, x) {
  const now = Date.now(); let u = SPK.unknown;
  if (u && now - u.ts < 300000 && window.VoiceID.cos(e, u.e) >= SPK_CHAIN) {
    u.parts.push(x); u.ms += x.length / 16; u.ts = now; u.dirty = true;
    while (u.ms > 10000 && u.parts.length > 1) u.ms -= u.parts.shift().length / 16; // aakhri ~10 sec
  } else u = SPK.unknown = { parts: [x], ms: x.length / 16, e: new Float32Array(e), ts: now, dirty: false };
  return u;
}
/** Jamaa awaaz (sab tukde jod kar) ka ek fingerprint */
function spkUnknownEmbed(u) {
  if (!u.dirty) return Promise.resolve(u);
  u.dirty = false;
  let n = 0; for (const p of u.parts) n += p.length;
  const x = new Float32Array(n); let o = 0; for (const p of u.parts) { x.set(p, o); o += p.length; }
  SPK.busy++;
  return window.VoiceID.embed(x).then((e) => { if (e) u.e = e; return u; }).catch(() => u).finally(() => { SPK.busy--; });
}
/** Pehchaani awaaz se aur seekho (awaaz ka ausat) — taaki din-ba-din pehchaan pakki ho */
function spkLearn(p, e) {
  const k = Math.min(p.n, 20);
  for (let i = 0; i < 512; i++) p.e[i] = p.e[i] * k + e[i];
  spkNorm(p.e); p.n = Math.min(50, p.n + 1); p.ts = Date.now();
  spkSave(false);
}
function spkAdd(name, role, e, n, named) {
  if (role === "malik" && SPK.list.filter((p) => p.role === "malik").length >= SPK_MAX_MALIK) role = "mehmaan";
  while (SPK.list.length >= SPK_MAX) { // jagah nahi — sabse purana mehmaan hatao
    const old = SPK.list.filter((p) => p.role === "mehmaan").sort((a, b) => a.ts - b.ts)[0];
    if (!old) break;
    SPK.list.splice(SPK.list.indexOf(old), 1); SPK.allow.delete(old.id);
  }
  const p = { id: "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, role, e: new Float32Array(e), n: n || 1, ts: Date.now(), named: named !== false, emb: "" };
  SPK.list.push(p); spkSave(true);
  return p;
}
function spkNoteWho(p) {
  if (!p || (spkLockActive() && !spkAllowed(p))) return; // lock mein bina ijazat — uska alag sandesh (spkDenied)
  spkNote("spk", p.id + (p.named ? "" : "?"), p.named
    ? `[AWAAZ PEHCHAAN — iska jawab mat do] Abhi ${p.name} (${p.role}) bol rahe hain — unhe naam se bulao.`
    : `[AWAAZ PEHCHAAN — iska jawab mat do] Yeh aapke malik hain (sabse pehli pehchaani awaaz), par inka naam abhi nahi pata. Agle jawab ke saath pyaar se ek baar naam poochh lo; naam batayein to naam_yaad_rakho bulao (rishta "malik", kaun "bolne_wala").`);
}
/** Gemini ko "kaun bol raha hai" — jawab banate waqt bhejne se jawab toot jaata, isliye jawab poora hone par (liveTurnEnd) */
function spkNote(kind, key, text) {
  const s = LIVE.s; if (!s || s.closed) return;
  if (s.noted.get(kind) === key) { s.notes.delete(kind); return; }
  s.notes.set(kind, { key, text });
}
function spkFlushNotes(s) {
  if (!s.notes.size || s.closed) return;
  const parts = [];
  for (const [kind, n] of s.notes) if (s.noted.get(kind) !== n.key) { parts.push({ text: n.text }); s.noted.set(kind, n.key); }
  s.notes.clear();
  if (parts.length) liveSendRaw(s, JSON.stringify({ clientContent: { turns: [{ role: "user", parts }], turnComplete: false } }));
}

// --- Awaaz-lock ka darwaza: Naina ka jawab chalao / roko (faisla aane tak, 3 sec) / chhodo ---
function spkGate(s) {
  if (s.openTurn || !spkLockActive()) return "open";
  const L = SPK.last;
  if (!L || L.state === "pending") return "hold";
  return L.state === "allow" ? "open" : "drop";
}
function liveGateAudio(s, d) {
  const g = spkGate(s);
  if (g === "hold") {
    s.held.push(d); s.turnGate = "hold";
    if (!s.holdT) s.holdT = setTimeout(() => spkHoldTimeout(s), 3000);
    return;
  }
  const flush = s.held; s.held = []; clearTimeout(s.holdT); s.holdT = 0;
  s.turnGate = g;
  if (g === "open") { for (const x of flush) livePlay(s, x); livePlay(s, d); }
  else spkDenied(s);
}
/** Pehchaan ka faisla aa gaya — roka hua jawab chalao ya chhodo */
function spkGateUpdate() {
  const s = LIVE.s; if (!s || s.closed || !s.held.length) return;
  const g = spkGate(s); if (g === "hold") return;
  const flush = s.held; s.held = []; clearTimeout(s.holdT); s.holdT = 0;
  s.turnGate = g;
  if (g === "open") for (const x of flush) livePlay(s, x);
  else spkDenied(s);
  liveDraft(s);
  if (s.commitLater) liveTurnEnd(s);
  liveMaybeQuiet(s);
}
function spkHoldTimeout(s) {
  s.holdT = 0;
  if (s.closed || !s.held.length) return;
  const L = SPK.last;
  if (!L || L.state === "pending") { const c = spkContinuity(); SPK.last = { seq: SPK.seq, state: c.state, who: c.who, ts: Date.now() }; }
  spkGateUpdate();
}
/** Bina ijazat wali awaaz: jawab nahi sunaya — Naina ko batao ki chup rahe (yeh sandesh uska adhoora jawab bhi rok deta hai) */
function spkDenied(s) {
  const L = SPK.last, key = L ? L.seq : -1;
  if (s.deniedSeq === key) return;
  s.deniedSeq = key;
  const who = L && L.who;
  liveSendRaw(s, JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text:
    `[AWAAZ PEHCHAAN — iska jawab mat do] Abhi ${who ? who.name + " (mehmaan, abhi baat ki ijazat nahi) ki" : "ek anjaan"} awaaz thi aur awaaz-lock chalu hai, isliye tumhara jawab nahi sunaya gaya. Jab tak malik "inse baat karo" na kahein, is awaaz ki baat ka jawab mat do — chup raho.` }] }], turnComplete: false } }));
}

/** Naina ne naam_yaad_rakho bulaya. kaun: bolne_wala (apna naam) / doosra (malik ne parichay diya, "inse baat karo") */
async function spkRemember(a) {
  const naam = String(a.naam || "").replace(/\s+/g, " ").trim().slice(0, 40);
  const want = /malik|owner|maalik/i.test(String(a.rishta || "")) ? "malik" : "mehmaan";
  const self = !/doosr|dusr|other/i.test(String(a.kaun || ""));
  if (!naam) return { ok: false, note: "naam nahi mila" };
  if (!SPK.ready) return { ok: false, note: "awaaz pehchaan abhi taiyaar ho rahi hai — thodi der baad" };
  for (let i = 0; i < 15 && (SPK.busy || SPK.vad.inSeg); i++) await new Promise((r) => setTimeout(r, 100)); // abhi ki baat ki pehchaan poori hone do
  const now = Date.now();
  const req = SPK.cur && now - SPK.cur.ts < 120000 ? SPK.cur.who : null; // kisne kaha (null = anjaan)
  const maliks = SPK.list.filter((p) => p.role === "malik");
  const reqMalik = !!(req && req.role === "malik");
  const canMalik = want === "malik" && (reqMalik || !maliks.length) && maliks.length < SPK_MAX_MALIK;
  const same = SPK.list.find((p) => p.name.toLowerCase() === naam.toLowerCase());
  const u = SPK.unknown && now - SPK.unknown.ts < 180000 ? SPK.unknown : null;
  if (self) {
    if (req) { // pehchaani awaaz ne apna naam bataya
      req.name = naam; req.named = true; req.ts = now; faceAttach(req); spkSave(true);
      return { ok: true, note: `${naam} (${req.role}) yaad ho gaya` };
    }
    if (!u) return { ok: false, note: "awaaz abhi saaf nahi mili — thodi aur baat ke baad dobara bulao" };
    await spkUnknownEmbed(u);
    const p = spkAdd(naam, maliks.length ? "mehmaan" : "malik", u.e, u.parts.length, true);
    SPK.unknown = null; SPK.cur = { who: p, ts: now };
    faceAttach(p); spkSave(false);
    return { ok: true, note: `${naam} (${p.role}) ki awaaz yaad ho gayi` };
  }
  // doosra: sirf malik ke kehne par baat ki ijazat milti hai
  if (same) {
    if (canMalik && same.role !== "malik") same.role = "malik";
    if (reqMalik && same.role === "mehmaan") SPK.allow.set(same.id, now + SPK_GUEST_MS);
    same.ts = now; faceAttach(same); spkSave(true);
    return { ok: true, note: reqMalik ? `${naam} ko pehchaanti hoon — ab unse baat kar sakti ho` : `${naam} ko pehchaanti hoon` };
  }
  if (u && req) { // jo anjaan awaaz abhi boli thi, wahi yeh hain
    await spkUnknownEmbed(u);
    const p = spkAdd(naam, canMalik ? "malik" : "mehmaan", u.e, u.parts.length, true);
    SPK.unknown = null; faceAttach(p); spkSave(false);
    if (reqMalik && p.role === "mehmaan") SPK.allow.set(p.id, now + SPK_GUEST_MS);
    return { ok: true, note: `${naam} (${p.role}) ki awaaz yaad ho gayi${reqMalik ? " — ab unse baat kar sakti ho" : ""}` };
  }
  SPK.pendingGuest = { name: naam, role: canMalik ? "malik" : "mehmaan", allow: reqMalik, until: now + 180000 };
  return { ok: true, note: `Theek hai — ${naam} jab bolenge tab unki awaaz yaad ho jaayegi${reqMalik ? " aur unse baat kar sakti ho" : ""}` };
}
/** Settings: pehchaani awaazein + awaaz-lock */
function renderVoices() {
  if (!$("voiceList")) return;
  const lock = !!(S.settings && S.settings.voiceLock);
  $("vLock").checked = lock;
  $("voiceList").innerHTML = SPK.list.map((p) => `<li><span>${esc(p.name)} <span class="muted small">(${p.role === "malik" ? "👑 malik" : "mehmaan"}${p.named ? "" : " — naam abhi nahi pata"}${p.face ? " · 📷 chehra" : ""})</span></span><button data-vdel="${esc(p.id)}">Hatao</button></li>`).join("")
    || '<li class="muted small">Abhi koi awaaz yaad nahi — Naina se baat karo, sabse pehli awaaz malik ban jaayegi.</li>';
  const maliks = SPK.list.filter((p) => p.role === "malik").length;
  $("voiceNote").textContent = lock && !maliks ? "Lock chalu hai par abhi koi malik nahi — jo pehle bolega woh malik banega, tab se lock kaam karega."
    : !SPK.ready ? "Pehli baar awaaz pehchaanne ke liye ~30 MB ek hi baar download hota hai (baat shuru hote hi, apne aap)." : "";
}
$("vLock").onchange = () => {
  const on = $("vLock").checked;
  if (!sendWs({ t: "set_settings", settings: { voiceLock: on } })) { $("vLock").checked = !on; return; }
  toast(on ? "🔒 Awaaz-lock chalu — Naina sirf malik (aur jinse malik kahein) se baat karegi" : "Awaaz-lock band — Naina sabse baat karegi");
};
$("voiceList").onclick = (e) => {
  const b = e.target.closest("[data-vdel]"); if (!b) return;
  const p = SPK.list.find((x) => x.id === b.dataset.vdel); if (!p) return;
  if (p.role === "malik" && SPK.list.filter((x) => x.role === "malik").length === 1
      && !confirm(`${p.name} akele malik hain. Hatane par jo pehle bolega woh malik ban jaayega. Hatayein?`)) return;
  SPK.list.splice(SPK.list.indexOf(p), 1); SPK.allow.delete(p.id);
  if (SPK.cur && SPK.cur.who === p) SPK.cur = null;
  spkSave(true);
};

// ---------- Chehre se pehchaan (v1): camera se ek pal ke liye chehra dekh kar kaun hai pakka karo ----------
// Camera do-teen mauke par hi khulti hai (baat shuru / awaaz badle / yaad rakhi baat poochhi jaye), ek frame leti hai, band.
// Chehre ka face-print (128 anke) har insaan ki awaaz wale khate (SPK.list) ke saath hi rehta hai — p.face.
const FACE = { loadP: null, ready: false, failUntil: 0, stream: null, video: null, canvas: null, busy: false, lastGlance: 0, lastWho: undefined, pending: null };
const FACE_COOLDOWN = 4000; // do glance ke beech kam se kam (camera baar-baar na khule)
function faceOn() { return F("n_faceid") && LIVE.s && LIVE.s.convo && !LIVE.s.closed; }
// Camera ne abhi-abhi (pichhle 60s) kisi ko pakka pehchaana ho to wahi insaan (chehra awaaz se zyada pakka)
function faceCurrentWho() {
  if (!F("n_faceid") || !FACE.lastWho || Date.now() - FACE.lastGlance > 60000) return null;
  return SPK.list.find((p) => p.id === FACE.lastWho) || null;
}
/** Model (face-api + weights, ~8 MB) pehli baar load — phir device mein hi */
function faceLoad() {
  if (!F("n_faceid")) return Promise.resolve(false);
  if (FACE.ready) return Promise.resolve(true);
  if (FACE.loadP) return FACE.loadP;
  if (Date.now() < FACE.failUntil) return Promise.resolve(false);
  const p = new Promise((res, rej) => {
    if (window.FaceID) { res(); return; }
    const sc = document.createElement("script"); sc.src = "/faceid.js?v=1"; sc.onload = () => res(); sc.onerror = () => rej(new Error("faceid"));
    document.head.appendChild(sc);
  }).then(() => window.FaceID.init())
    .then(() => { FACE.ready = true; return true; })
    .catch(() => { FACE.failUntil = Date.now() + 120000; return false; })
    .finally(() => { if (FACE.loadP === p) FACE.loadP = null; });
  FACE.loadP = p;
  return p;
}
/** Camera on -> ek saaf frame -> canvas (chehra dhoondhne ke liye). Camera na ho / ijazat na ho to null (chup se awaaz par) */
async function faceCapture() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return null;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 480 }, height: { ideal: 480 } }, audio: false }); }
  catch { return null; }
  FACE.stream = stream;
  const v = FACE.video || (FACE.video = document.createElement("video"));
  v.playsInline = true; v.muted = true; v.srcObject = stream;
  try { await v.play(); } catch { /* */ }
  await new Promise((r) => setTimeout(r, 500)); // camera ko thoda sa jamne do (pehla frame kaala na ho)
  const vw = v.videoWidth || 320, vh = v.videoHeight || 240;
  const c = FACE.canvas || (FACE.canvas = document.createElement("canvas"));
  c.width = vw; c.height = vh;
  try { c.getContext("2d").drawImage(v, 0, 0, vw, vh); } catch { return null; }
  return c;
}
function faceCamStop() {
  if (FACE.stream) { try { FACE.stream.getTracks().forEach((t) => t.stop()); } catch { /* */ } FACE.stream = null; }
  if (FACE.video) { try { FACE.video.srcObject = null; } catch { /* */ } }
}
/** Pehchaana chehra aur pakka karo (ausat se) — din-ba-din behtar */
function faceLearn(p, desc) {
  if (!p.face) { p.face = new Float32Array(desc); p.faceN = 1; spkSave(false); return; }
  const k = Math.min(p.faceN || 1, 10);
  for (let i = 0; i < 128; i++) p.face[i] = (p.face[i] * k + desc[i]) / (k + 1);
  p.faceN = Math.min(30, (p.faceN || 1) + 1); spkSave(false);
}
/** naam_yaad_rakho ke waqt: abhi dekha chehra us insaan ke saath jod do (agar taaza ho) */
function faceAttach(p) {
  if (!p || !FACE.pending || Date.now() - FACE.pending.ts > 120000) return;
  p.face = new Float32Array(FACE.pending.desc); p.faceN = 1;
}
/** Awaaz badli (ya anjaan) — camera se ek jhalak, par cooldown ke andar na ho */
function faceMaybeGlance(reason) {
  if (!faceOn()) return;
  if (Date.now() - FACE.lastGlance < FACE_COOLDOWN) return;
  faceGlance(reason);
}
/** Camera se ek jhalak: chehra dekho, pehchaano / seekho. reason: "start" | "change" | "recall" */
async function faceGlance(reason) {
  if (!faceOn() || FACE.busy) return;
  FACE.busy = true; FACE.lastGlance = Date.now();
  try {
    if (!(await faceLoad())) return;
    const frame = await faceCapture();
    if (!frame) return; // camera nahi / ijazat nahi -> awaaz par chalega (chup se)
    const r = await window.FaceID.embed(frame);
    if (!r) return; // koi chehra nahi dikha
    FACE.pending = { desc: r.descriptor, ts: Date.now() };
    const enrolled = SPK.list.filter((p) => p.face).map((p) => ({ id: p.id, name: p.name, face: p.face }));
    faceApply(window.FaceID.best(r.descriptor, enrolled), r, reason);
  } catch { /* camera dikkat -> awaaz par */ }
  finally { FACE.busy = false; faceCamStop(); }
}
function faceApply(b, r, reason) {
  const now = Date.now();
  if (b.verdict === "match") { // chehre se pakka hua kaun — awaaz ki pehchaan theek karo
    const p = SPK.list.find((x) => x.id === b.id);
    if (p) {
      FACE.lastWho = p.id;
      SPK.cur = { who: p, ts: now };
      SPK.last = { seq: SPK.seq, state: spkAllowed(p) ? "allow" : "deny", who: p, ts: now };
      faceLearn(p, r.descriptor);
      spkGateUpdate(); spkNoteWho(p);
    }
    return;
  }
  if (b.verdict === "near") return; // shak — kuch mat badlo (awaaz/Naina naam poochh legi)
  // naya chehra
  FACE.lastWho = null;
  const voiceWho = SPK.cur && now - SPK.cur.ts < 60000 ? SPK.cur.who : null;
  if (voiceWho && !voiceWho.face) { // awaaz se pehchaan hui thi par chehra nahi tha — ab khud jod lo
    voiceWho.face = new Float32Array(r.descriptor); voiceWho.faceN = 1; spkSave(false);
    FACE.lastWho = voiceWho.id; return;
  }
  if (!voiceWho) // na awaaz se pata, na chehra — Naina pyaar se naam poochhe
    spkNote("face", "new" + Math.floor(now / 8000), `[CHEHRA PEHCHAAN — iska jawab mat do] Camera mein ek naya chehra dikha jise main nahi pehchaanti${SPK.list.length ? " (pehchaane log: " + SPK.list.map((p) => p.name).join(", ") + ")" : ""}. Baat ke beech ek baar pyaar se naam poochh lo; naam batayein to naam_yaad_rakho bulao.`);
}

// ---------- Baatein yaad rakhna (voice): jo abhi bol raha hai usi ki, aur recall par camera se pakka ----------
function noteCurPerson() { return SPK.cur && SPK.cur.who && Date.now() - SPK.cur.ts < 120000 ? SPK.cur.who : null; }
function spkNotesPrune(p) { if (p && p.notes) p.notes = p.notes.filter((n) => Date.now() - n.ts < 7 * 86400000); } // 1 hafte baad apne aap gayab
function noteSave(args) {
  const p = noteCurPerson();
  if (!p) return { ok: false, note: "abhi pakka nahi kaun bol raha — pehle naam poochho, phir yaad rakhungi" };
  const text = String((args && args.baat) || "").trim().slice(0, 240);
  if (!text) return { ok: false, note: "kya yaad rakhna hai?" };
  p.notes = (p.notes || []).filter((n) => Date.now() - n.ts < 7 * 86400000);
  p.notes.push({ id: "n" + Date.now().toString(36), text, ts: Date.now() });
  p.notes = p.notes.slice(-20);
  spkSave(true);
  return { ok: true, note: `yaad rakh liya (${p.name})` };
}
async function noteRecall() {
  if (F("n_faceid")) { try { await faceGlance("recall"); } catch { /* camera na ho to awaaz par */ } } // pakka karo saamne kaun hai
  const p = (F("n_faceid") && faceCurrentWho()) || noteCurPerson();
  if (!p) return { ok: true, baatein: [], note: "abhi pakka nahi kaun hain — naam poochho" };
  spkNotesPrune(p); spkSave(false);
  const baatein = (p.notes || []).map((n) => n.text);
  return { ok: true, naam: p.name, baatein, note: baatein.length ? "yeh inki yaad rakhi baatein — poochho rakhun ya hata doon" : "koi yaad ki hui baat nahi" };
}
function noteForget() {
  const p = (F("n_faceid") && faceCurrentWho()) || noteCurPerson();
  if (!p) return { ok: false, note: "pakka nahi kaun" };
  p.notes = []; spkSave(true);
  return { ok: true, note: "hata diya" };
}

/** Bolo: bcp47 = kis bhasha mein (alerts "en-IN", baat-cheet usi bhasha mein) */
function speak(text, bcp47 = "en-IN", force = false) {
  text = skinT(text); // v61: roop ka naam
  const clean = String(text).replace(/```[\s\S]*?```/g, " ").replace(/[*#|_`>]/g, " ").trim();
  if (!clean || (S.mode !== "voice" && !force)) { vfShow(); return; }
  // v67: phone (APK v31+) mein is bhasha ki ladki wali awaaz ho to wahi turant bole — Kore ke liye internet par awaaz banne ka intezaar nahi.
  // Na ho to neeche Gemini Kore. Purane APK (hasVoice nahi) par pehle jaisa. Mard ki awaaz kabhi nahi (VoicePick mard ko "awaaz nahi" maanta hai).
  if (isAndroid && phoneVoiceOk(bcp47)) { deviceSpeak(clean, bcp47); return; }
  // v66: pehle is laptop ki apni ladki wali awaaz (Piper) — Gemini sirf likhta hai, bolna yahin. Na chale to neeche wala raasta.
  if (piperOn() && S.voiceUnlocked) {
    const pl = Piper.voiceLang(clean, bcp47.slice(0, 2));
    if (Piper.state(pl) === "ready") {
      GEM.busy++;
      const gen = GEM.gen;
      GEM.queue = GEM.queue.then(async () => {
        if (gen !== GEM.gen) return;
        await liveQuiet();
        setSpeaking(true);
        let ok = false;
        try { ok = await piperSay(clean, pl); } catch { ok = false; }
        setSpeaking(false);
        if (!ok) { PIPER.fails++; if (gen === GEM.gen) speakOnline(clean, bcp47); } // awaaz nahi bani — online awaaz se
      }).catch(() => {}).finally(() => { GEM.busy--; });
      return;
    }
    if (Piper.voices[pl]) piperNeed(pl); // is bhasha ki laptop awaaz abhi nahi — cache mein ho to taiyar karo, warna ek baar batao
  }
  speakOnline(clean, bcp47);
}
/** v67: phone mein is bhasha ki ladki wali awaaz hai? (sirf naya APK batata hai; purana = false = pehle jaisa Kore) */
function phoneVoiceOk(bcp47) { try { return !!(bridge && typeof bridge.hasVoice === "function" && bridge.hasVoice(bcp47)); } catch { return false; } }
/** Gemini (Kore) ya device ki awaaz — Piper na ho / na chale tab */
function speakOnline(clean, bcp47) {
  if (!Fon("n_autovoice") && S.ai && S.ai.gemini && Date.now() > GEM.failUntil && (isAndroid || S.voiceUnlocked)) { // Auto voice: bolna bhi phone ki apni awaaz se (Gemini TTS nahi)
    GEM.busy++;
    const gen = GEM.gen; // v62: beech mein naya sawal aaya to ye purani baat nahi bolni
    GEM.queue = GEM.queue.then(async () => {
      if (gen !== GEM.gen) return;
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
  if (isAndroid) { safe(() => bridge.speak(clean, bcp47)); vfShow(); ttHit("phone"); return; } // phone ki awaaz turant shuru
  if (!("speechSynthesis" in window) || !S.voiceUnlocked) { vfShow(); return; } // bol hi nahi sakte — likha turant
  const manual = bcp47 === "en-IN" ? S.voices.find((x) => x.name === $("voiceSel").value && isFemaleVoice(x)) : null;
  const v = manual || pickVoice(bcp47) || (bcp47.startsWith("en") ? pickVoice("en-GB") || pickVoice("en-US") : null);
  if (!v) { koreOnly(clean, bcp47); return; } // v66: is bhasha mein device par ladki ki awaaz nahi — mard ki awaaz se kabhi nahi
  // Lamba jawab chhote tukdon mein bolo — Chrome/Edge lambi line ko beech mein kaat dete hain
  const parts = splitForSpeech(clean);
  parts.forEach((part, i) => {
    const u = new SpeechSynthesisUtterance(part);
    u.voice = v; u.lang = v.lang;
    u.rate = voiceRate(); // v52: server ki setting (har device par ek jaisi)
    u.onstart = () => { LS.speaking = true; HUD.speaking = true; hudUpdate(); vfShow(); ttHit("device"); };
    const last = i === parts.length - 1;
    u.onend = u.onerror = () => { if (last || !speechSynthesis.speaking) { LS.speaking = false; HUD.speaking = false; hudUpdate(); LS.speakTail = Date.now() + 400; listenReplyDone(); } };
    try { speechSynthesis.speak(u); } catch { /* */ }
  });
}
// ---------- v66: laptop ki apni ladki wali awaaz (Piper) ----------
// Misal: Gemini ne likha "Gold mein 3 trade khuli hain" — yeh line isi laptop par awaaz banti hai (internet ki awaaz ka intezaar nahi).
const PIPER = { inited: false, offered: {}, fails: 0 };
const PIPER_FIRST_MS = 4000; // itni der mein awaaz shuru na ho to online awaaz
function piperOn() { return !isAndroid && !!window.Piper && Piper.supported() && F("n_piper"); }
function piperSync() { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify({ t: "piper", ok: piperOn(), have: piperOn() ? Piper.haveList() : [] })); }
function piperInit() {
  piperSync();
  renderPiper();
  if (!piperOn() || PIPER.inited) return;
  PIPER.inited = true;
  // Pehli baar: Hindi + English chupchaap taiyar (client ko kuch nahi karna); pehle download ki hui bhashayein bhi load
  setTimeout(() => {
    const langs = [...new Set(["hi", "en", ...Piper.haveList()])];
    langs.reduce((p, l) => p.then(() => Piper.get(l, () => renderPiperSoon()).then(() => { piperSync(); renderPiper(); }).catch(() => renderPiper())), Promise.resolve());
  }, 3000);
}
function piperSay(clean, lang) {
  const ctx = gemAudioCtx();
  if (!ctx) return Promise.resolve(false);
  return new Promise((res) => {
    let first = false, userStop = false, over = false;
    const end = (v) => { if (over) return; over = true; clearTimeout(t); if (GEM.current === cur) GEM.current = null; res(v); };
    const t = setTimeout(() => { if (!first) { Piper.stop(); end(false); } }, PIPER_FIRST_MS);
    const cur = { stop: () => { userStop = true; Piper.stop(); end(true); } };
    GEM.current = cur;
    Piper.say(clean, lang, {
      ctx, rate: voiceRate(),
      onBuf: (buf, at) => { hudAudio(buf.getChannelData(0), at); if (!first) { first = true; clearTimeout(t); vfAudioAt((at - ctx.currentTime) * 1000, "piper"); } },
    }).then(() => end(first || userStop), () => end(first || userStop));
  });
}
/** Is bhasha ki laptop awaaz abhi taiyar nahi: cache mein hai to load karo; nahi hai to (hi/en apne aap, baaki) ek baar batao */
function piperNeed(lang) {
  const st = Piper.state(lang);
  if (st === "loading") return;
  if (st === "cached" || lang === "hi" || lang === "en") { Piper.get(lang).then(() => { piperSync(); renderPiper(); }).catch(() => {}); return; }
  if (PIPER.offered[lang]) return;
  PIPER.offered[lang] = 1;
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify({ t: "piper_offer", lang }));
}
/** Download: settings ke button se, ya Naina se kehne par (fromCmd = Naina ko batana hai) */
function piperDownload(lang, fromCmd) {
  const send = (o) => { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(o)); };
  if (!piperOn() || !Piper.voices[lang]) { if (fromCmd) send({ t: "piper_fail", lang }); return; }
  if (!fromCmd) toast((LANG_NATIVE[lang] || lang) + " awaaz download ho rahi hai…");
  Piper.get(lang, () => renderPiperSoon())
    .then(() => { piperSync(); renderPiper(); if (fromCmd) send({ t: "piper_done", lang, have: Piper.haveList() }); else toast((LANG_NATIVE[lang] || lang) + " awaaz taiyar — ab bina internet isi laptop se"); })
    .catch((e) => { renderPiper(); if (fromCmd) send({ t: "piper_fail", lang }); else toast("Download nahi ho paaya: " + ((e && e.message) || "")); });
}
/** Device par is bhasha mein ladki ki awaaz nahi: sirf Gemini (Kore). Woh bhi na chale to likha hi — mard ki awaaz kabhi nahi */
function koreOnly(clean, bcp47) {
  if (!(S.ai && S.ai.gemini) || !S.voiceUnlocked) { vfShow(); listenReplyDone(); return; }
  GEM.busy++;
  const gen = GEM.gen;
  GEM.queue = GEM.queue.then(async () => {
    if (gen !== GEM.gen) return;
    await liveQuiet();
    setSpeaking(true);
    try { await geminiSay(clean, LANG_NAME[bcp47]); } catch { vfShow(); }
    setSpeaking(false);
  }).catch(() => {}).finally(() => { GEM.busy--; });
}
let piperRT = 0;
function renderPiperSoon() { if (!piperRT) piperRT = setTimeout(() => { piperRT = 0; renderPiper(); }, 400); }
function renderPiper() {
  const box = $("piperBox"); if (!box) return;
  box.hidden = !piperOn();
  if (box.hidden) return;
  const order = ["hi", "en", "ta", "te", "ml", "kn", "gu", "pa", "mr", "bn", "or"];
  $("piperList").innerHTML = order.map((l) => {
    const v = Piper.voices[l], name = esc(LANG_NATIVE[l] || l);
    if (!v) return `<li><b>${name}</b> — online Gemini ki ladki wali awaaz (Kore). Is bhasha ki laptop par ladki ki awaaz abhi uplabdh nahi.</li>`;
    const st = Piper.state(l);
    const what = st === "ready" ? "✓ taiyar (bina internet)" : st === "cached" ? "✓ download ho chuki" : st === "loading" ? "⏳ download ho rahi hai…"
      : `<button data-piper="${l}">Download (${v.mb} MB)</button>` + (st === "error" ? ' <span class="warn">pichhli baar nahi hui</span>' : "");
    return `<li><b>${name}</b> — ${esc(v.name)} · ${what}</li>`;
  }).join("");
  $("piperList").querySelectorAll("button[data-piper]").forEach((b) => { b.onclick = () => { b.disabled = true; piperDownload(b.dataset.piper, false); renderPiperSoon(); }; });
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
    if (MORN.pending) { const p = MORN.pending; MORN.pending = null; speak(p.text, p.lang); } // phir subah ki baat
    if (NEWS.pending) { const t = NEWS.pending; NEWS.pending = ""; speak(t, "hi-IN"); } // phir aaj ki khabrein (swagat ke baad bajegi)
  }, 300));
}
$("unlockBtn").onclick = () => {
  unlockAudio();
  speak("Voice alerts are on.", "en-IN", true);
  if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
};
// Page par pehla click/tap hi kaafi: alag se "Awaaz chalu karo" dabane ki zaroorat nahi
// "click" par (pointerdown par nahi): banner hatne se page khisakta tha aur pehla click galat jagah lagta tha — ab jo dabaya wahi chalta hai
document.addEventListener("click", () => { if (!isAndroid && S.tok && !S.voiceUnlocked && (S.mode === "voice" || LS.on)) unlockAudio(); }, true);
$("voiceSel").onchange = () => store.set("alertVoice", $("voiceSel").value);
$("rate").value = String(voiceRate()); $("rateV").textContent = voiceRate().toFixed(2);
$("rate").oninput = () => { $("rateV").textContent = Number($("rate").value).toFixed(2); };
$("convoSec").onchange = () => { sendWs({ t: "set_settings", settings: { convoSec: Number($("convoSec").value) } }); }; // v62
$("rate").onchange = () => { sendWs({ t: "set_settings", settings: { voiceRate: Number($("rate").value) } }); }; // v52: har device par yaad
$("testVoice").onclick = () => {
  if (!isAndroid) { S.voiceUnlocked = true; $("unlock").hidden = true; }
  gemAudioCtx();
  speak("Gold account: new Sell trade (S3) on XAUUSD at 2650, lot 0.04. Floating is minus 85 dollars.", "en-IN", true);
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
const TAB_TITLE = { live: "▸ LIVE ACCOUNTS", alerts: "▸ ALERTS", report: "▸ REPORT", chat: "▸ BAAT-CHEET", settings: "▸ SETTINGS", link: "▸ JODNA" };
function applyTabs() {
  if (!WIDE.matches && S.tab === "home") S.tab = "live";
  for (const x of document.querySelectorAll(".tabs button")) x.classList.toggle("on", x.dataset.tab === S.tab);
  for (const s of document.querySelectorAll(".tab")) s.hidden = s.id !== "tab-" + S.tab;
  $("core").hidden = !WIDE.matches && S.tab !== "live" && S.tab !== "chat";
  document.querySelector("main").hidden = WIDE.matches && S.tab === "home"; // bada screen: Command Center par koi parda nahi
  $("ovlTitle").textContent = TAB_TITLE[S.tab] || "";
  if (S.tab === "alerts") { store.set("alSeen", String(Math.floor(Date.now() / 1000))); if (typeof renderBell === "function" && CC) renderBell(); }
  if (CC) ccRender();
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
    .concat(accs.map((a) => `<button data-a="${esc(a.id)}" class="${S.accFilter === a.id ? "on" : ""}">${esc(a.name)}${a.health && F("s_health") ? `<span class="hs" style="color:${a.health.level === "khatra" ? "#ff6b84" : a.health.level === "dhyan" ? "#fbbf24" : "#34f5a0"}">${a.health.score}</span>` : ""}</button>`)).join("");
  const opts = `<option value="">Sab accounts</option>` + accs.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
  const cur = $("alertAcc").value; $("alertAcc").innerHTML = opts; $("alertAcc").value = cur;
}
$("accChips").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; S.accFilter = b.dataset.a; renderAccSelects(); renderLive(); };

function renderLive() {
  renderSide(); if (CC) ccRender();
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
      ${riskHtml(a)}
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

/** v30: sehat ka number aur stop-out tak doori (jinka tick ho) */
function riskHtml(a) {
  let h = "";
  if (F("s_health") && a.health) {
    const cls = a.health.level === "khatra" ? "bad" : a.health.level === "dhyan" ? "warn" : "good";
    h += `<div class="health ${cls}"><b>Sehat ${a.health.score}</b> <span>${a.health.level}</span>${a.health.reasons && a.health.reasons.length ? `<small>${esc(a.health.reasons.join(" · "))}</small>` : ""}</div>`;
  }
  if (F("s_stopout") && a.stopout && a.stopout.length) {
    const w = a.stopout[0];
    const fmt = (n) => n === null || n === undefined ? "bahut door" : Number(n).toLocaleString("en-IN") + " pt";
    h += `<div class="sodist ${w.ratio !== null && w.ratio < 1 ? "bad" : w.ratio !== null && w.ratio < 2 ? "warn" : ""}">Stop-out: <b>${esc(w.symbol)} ${w.side === "down" ? "neeche" : w.side === "up" ? "upar" : ""} ${fmt(w.points)}</b>${w.ratio !== null && w.ratio !== undefined ? ` · ${w.ratio} din ka aam hilna` : ""}${w.pending ? ` · ${w.pending} pending lagne ke baad` : ""}
      <small>${a.stopout.map((x) => `${esc(x.symbol)}: neeche ${fmt(x.down)}, upar ${fmt(x.up)}`).join(" · ")}</small></div>`;
  }
  return h;
}

function renderAlerts() {
  renderHudAlerts(); if (CC) ccRender();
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
function repPanel(id) { for (const x of ["repBody", "tradeBody", "cycBody", "brokerBody", "sdBody"]) $(x).hidden = x !== id; }
function requestReport() {
  if (!F("report")) { repPanel("repBody"); $("repBody").innerHTML = '<p class="muted">Upar se chuno: Broker ki nigrani ya Settings ka farq.</p>'; return; }
  repPanel("repBody"); $("repBody").innerHTML = '<p class="muted">Report aa rahi hai…</p>'; sendWs({ t: "get_report", day: $("repDay").value || todayStr() }); }
$("repDay").onchange = () => { if (!$("cycBody").hidden) cycLoad(); else requestReport(); };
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
// ---------- Cycles ki jaanch: har account + pair + EA ka alag hisaab, har cycle ki alag jaanch (client ko report) ----------
const CYC = { last: null, pairs: [] };
function cycOpen() {
  repPanel("cycBody");
  const accs = [...S.accounts.values()];
  const cur = $("cycAcc").value;
  $("cycAcc").innerHTML = '<option value="">Saare accounts</option>' + accs.map((a) => `<option value="${esc(a.login)}">${esc(a.name)}</option>`).join("");
  if (cur) $("cycAcc").value = cur;
  cycLoad();
}
function cycDays() {
  const day = $("repDay").value || todayStr(), r = $("cycRange").value;
  if (r === "day") return { from: day, to: day };
  const d = new Date(todayStr() + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - (Number(r) - 1));
  return { from: d.toISOString().slice(0, 10), to: todayStr() };
}
async function cycLoad() {
  $("cycOut").innerHTML = '<p class="muted">Cycles nikal rahi hoon…</p>';
  const args = { ...cycDays(), account: $("cycAcc").value, pair: $("cycPair").value, limit: 300 };
  const r = await dataQueryReq("cycle_data", args);
  CYC.last = r; renderCycles(r);
}
const hmTxt = (min) => min >= 60 ? `${Math.floor(min / 60)}g ${min % 60}m` : `${min}m`;
function renderCycles(r) {
  if (!r || r.error) { $("cycOut").innerHTML = `<p class="empty">${esc((r && r.error) || "Data nahi mila")}</p>`; return; }
  const cur = r.currency || "";
  // Pair ki list (pehli baar saare pair dikhte hain)
  if (!$("cycPair").value) {
    const pairs = [...new Set((r.groups || []).map((g) => g.symbol))].sort();
    if (pairs.join() !== CYC.pairs.join()) { CYC.pairs = pairs; $("cycPair").innerHTML = '<option value="">Saare pair</option>' + pairs.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join(""); }
  }
  const sa = r.saar || {};
  const head = `<div class="sum"><h3>${esc(r.daayra.from === r.daayra.to ? r.daayra.from : r.daayra.from + " → " + r.daayra.to)} · ${sa.cycles || 0} cycles</h3>
    <div class="kv">
      <div><small>Poori / chal rahi</small><b>${sa.poori || 0} / ${sa.chalRahi || 0}</b></div>
      <div><small>Munafa / nuksaan</small><b><span class="pos">${sa.munafa || 0}</span> / <span class="neg">${sa.nuksaan || 0}</span></b></div>
      <div><small>Kul munafa</small><b class="${(sa.kulPnl || 0) < 0 ? "neg" : "pos"}">${money(sa.kulPnl || 0, cur)}</b></div>
      <div><small>Ausat time</small><b>${hmTxt(sa.ausatMinute || 0)}</b></div>
      <div><small>Ausat trades / cycle</small><b>${esc(sa.ausatTrades || 0)}</b></div>
      <div><small>Kharcha (comm./swap)</small><b class="neg">${money(sa.kulKharcha || 0, cur)}</b></div>
    </div>${r.note ? `<p class="muted small">${esc(r.note)}</p>` : ""}</div>`;
  const byGroup = new Map();
  for (const c of r.cycles || []) { const k = `${c.account} · ${c.symbol} · ${c.ea}`; if (!byGroup.has(k)) byGroup.set(k, []); byGroup.get(k).push(c); }
  const groups = (r.groups || []).map((g) => {
    const cs = (byGroup.get(g.key) || []).slice().reverse(); // naye pehle
    const rows = cs.map((c) => `<div class="cyc ${c.status === "nuksaan" ? "bad" : c.status === "munafa" ? "good" : "run"}">
      <div class="cyc-h"><b>Cycle #${c.no}</b><span>${esc(c.start)} → ${c.end ? esc(c.end.slice(11)) : "chal rahi"}</span><b class="${c.pnl < 0 ? "neg" : "pos"}">${money(c.pnl, cur)}</b></div>
      <div class="cyc-m">${c.entries} trades (${c.buys}B/${c.sells}S) · ${hmTxt(c.minutes)} · lot ${esc(c.firstLot)}→${esc(c.biggestLot)} · ek saath ${esc(c.maxOpenLots)} lot${c.maxDrawdown !== null ? ` · drawdown ${money(c.maxDrawdown)}` : ""} · bhav ${esc(c.lowPrice)}–${esc(c.highPrice)}</div>
      ${(c.jaanch || []).length ? `<ul class="cyc-j">${c.jaanch.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    </div>`).join("");
    return `<details class="sum cycg" open><summary><b>${esc(g.account)} · ${esc(g.symbol)}</b> <span class="tag">${esc(g.ea)}</span>
      <span class="muted small">${g.cycles} cycles · jeet ${g.jeetDar}% · <span class="${g.pnl < 0 ? "neg" : "pos"}">${money(g.pnl, cur)}</span></span></summary>
      <div class="kv">
        <div><small>Munafa / nuksaan / chal rahi</small><b>${g.munafa} / ${g.nuksaan} / ${g.chalRahi}</b></div>
        <div><small>Ausat munafa / cycle</small><b class="${g.ausatPnl < 0 ? "neg" : "pos"}">${money(g.ausatPnl, cur)}</b></div>
        <div><small>Ausat time · trades</small><b>${hmTxt(g.ausatMinute)} · ${esc(g.ausatTrades)}</b></div>
        <div><small>Sabse badi kamai</small><b class="pos">${g.sabseBadaMunafa === null ? "—" : money(g.sabseBadaMunafa, cur)}</b></div>
        <div><small>Sabse bada nuksaan</small><b class="neg">${g.sabseBadaNuksaan === null ? "—" : money(g.sabseBadaNuksaan, cur)}</b></div>
        <div><small>Sabse gehra drawdown</small><b class="neg">${g.sabseGehraDD === null ? "—" : money(g.sabseGehraDD)}</b></div>
      </div>
      ${rows || '<p class="muted small">Is daayre mein iski koi cycle nahi.</p>'}
    </details>`;
  }).join("");
  $("cycOut").innerHTML = head + (groups || '<p class="empty">Is daayre mein koi cycle nahi.</p>');
}
$("repCycles").onclick = cycOpen;
$("cycBack").onclick = () => { $("cycBody").hidden = true; $("repBody").hidden = false; };
$("cycRange").onchange = cycLoad; $("cycAcc").onchange = () => { $("cycPair").value = ""; cycLoad(); }; $("cycPair").onchange = cycLoad;

function renderTrades(day, rows) {
  repPanel("tradeBody");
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
    if (m._hold) return ""; // v65: awaaz shuru hone par dikhega
    const parts = String(m.text).split(/```(?:set|ini)?\n?([\s\S]*?)```/g);
    const body = parts.map((p, j) => j % 2 ? `<pre>${esc(p.trim())}</pre><div class="setbtns"><button data-copyset="${i}:${j}">Copy</button><button data-saveset="${i}:${j}">.set file save karo</button></div>` : esc(p)).join("");
    const meta = m.role === "assistant" && m.model ? `<div class="meta">${esc(m.model)}${m.note ? " · " + esc(m.note) : ""}</div>` : "";
    return `<div class="msg ${m.role === "user" ? "user" : "assistant"}">${body}${meta}</div>`;
  }).join("") + live + (STREAM.sid && STREAM.text && !STREAM.hold ? `<div class="msg assistant">${esc(STREAM.text)}<div class="meta">likh rahi hai…</div></div>` : "")) || '<p class="muted">Kuch bhi poochho — jaise "aaj ka hisaab batao", "kal floating kab sabse zyada tha?", ya "floating −200 se kam rakhne wali set file bana do".</p>';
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
  newQuestion(); // v62: purana jawab chhodo, naye ka jawab
  ttStart(t);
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
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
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
  if (sendVoice(btoa(bin), false, () => toast("Awaaz-lock: yeh awaaz pehchaani nahi gayi"))) toast("Sun liya, samajh rahi hoon…");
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
// Dono taraf khamoshi (setting, pehle se 20 sec) = phir naam bolna padega. Mute = mic bilkul band, sirf alert.
let WAKE_RE = /(naina|nayna|nena|neena|नैना|नयना|नायना|नाइना|नेना|नैनां|नैनाँ|नइना|नीना|नैणा)/i; // v61: roop badle to applySkin() badalta hai; // "Naina" baat mein kahin bhi ("Hello Naina", "Hi Naina")
const LS = {
  on: isAndroid ? !!safe(() => bridge.getListening()) : store.get("listen", "1") === "1",
  state: "off", info: "", running: false, convo: false, convoUntil: 0, awaiting: false, awaitingSince: 0,
  speaking: false, speakTail: 0, lastWake: 0,
  stream: null, ctx: null, src: null, proc: null, recog: null, acc: [], accLen: 0, frameLen: 0, starting: null, // v73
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
    state === "convo" ? `Baat chal rahi hai — bina naam bolo. ${Math.round(convoMs() / 1000)} second chup rahe to phir naam bolna hoga.` :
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
  if (!F("n_voice") || (wake && !F("n_wake"))) { safe(() => bridge.replyDone()); return; } // admin ne tick hataya
  // Naam wali baat + Gemini Live mile: seedhi baat shuru (phone ka mic aage ki awaaz seedhe bhejega)
  if (wake && liveAvailable() && safe(() => bridge.setLive(true))) {
    LS.convo = true;
    liveBegin([wavB64ToPcmB64(b64)], () => { safe(() => bridge.liveFallback(true)); sendWs({ t: "voice", audio: b64, wake: true }); });
    return;
  }
  sendVoice(b64, wake, () => safe(() => bridge.replyDone()));
};
function listenReplyDone() {
  if (STREAM.sid && STREAM.spoken) return; // v65: jawab ka pehla hissa bola, baaki abhi aana hai — sunna tab shuru jab poora bol chuke
  if (isAndroid) { safe(() => bridge.replyDone()); return; }
  if (LS.convo) { LS.awaiting = false; LS.convoUntil = Date.now() + convoMs(); setListenUi("convo"); }
}
function listenForceConvo() {
  if (!LS.running) return false;
  LS.convo = true; LS.awaiting = false; LS.convoUntil = Date.now() + convoMs(); setListenUi("convo");
  return true;
}
$("listenBtn").onclick = () => {
  if (!F("n_voice")) return; // admin ne awaaz wali baat ka tick hataya
  LS.on = !LS.on;
  if (!LS.on) liveClose(LIVE.s, "mute");
  if (isAndroid) safe(() => bridge.setListening(LS.on));
  else { store.set("listen", LS.on ? "1" : "0"); if (LS.on) startListening(); else stopListening(); }
  setListenUi(LS.on ? (isAndroid ? "loading" : LS.state) : "off");
  toast(LS.on ? 'Naina sun rahi hai — "Naina" bolo' : "Mute: sirf alert aayenge");
};

/** v72: laptop ke browser ka likha kab chalega: Chrome/Edge ki pehchaan chal rahi ho, baat Hindi/Hinglish mein ho (pehchaan "hi-IN" hai),
 *  auto voice band ho. Baaki (doosri bhasha, phone, bharosa nahi) = recording, server par Gemini sunta hai. */
function browserHearOk() { return !isAndroid && !!LS.recog && !!window.HearPick && (S.chatLang || "hi") === "hi" && !Fon("n_autovoice"); }
function browserHeard(start, endAt, secs, wake, done) {
  if (!browserHearOk()) { done(""); return; }
  const after = LS.speakTail ? LS.speakTail + 500 : 0; // Naina ki apni awaaz ki goonj ke pakke shabd nahi
  const tick = () => {
    const waited = Date.now() - endAt;
    if (HearPick.pending(start) && waited < HearPick.WAIT_MS) { setTimeout(tick, 80); return; } // aakhri shabd abhi pakke ho rahe
    const text = HearPick.textFor(start, after);
    done(HearPick.trust(text, secs) && (!wake || WAKE_RE.test(text)) ? text : ""); // naam wali baat ke likhe mein naam bhi ho
  };
  tick();
}
/** v73: ek waqt mein ek hi baar mic khulta hai — pehla click (awaaz chalu) aur 🎤 dono saath bulayein to do mic khul kar
 *  awaaz do baar (mili-juli) jaati thi. Ab doosra bulawa pehle wale ka intezaar karta hai. */
function startListening() {
  if (LS.starting) return LS.starting;
  LS.starting = startListening0().finally(() => { LS.starting = null; });
  return LS.starting;
}
async function startListening0() {
  if (isAndroid || LS.running || !LS.on || document.hidden || !S.tok || !F("n_voice")) return;
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!S.voiceUnlocked) { setListenUi("off", 'Upar "Awaaz chalu karo" dabao (ya page par kahin bhi click karo), phir Naina sunne lagegi.'); return; }
  try { LS.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch { setListenUi("error", "Mic ki ijazat nahi mili"); return; }
  LS.ctx = new (window.AudioContext || window.webkitAudioContext)();
  LS.src = LS.ctx.createMediaStreamSource(LS.stream);
  LS.proc = LS.ctx.createScriptProcessor(4096, 1, 1);
  LS.frameLen = Math.round(LS.ctx.sampleRate / 10); // 100 ms
  LS.proc.onaudioprocess = (e) => onAudio(e.inputBuffer.getChannelData(0));
  LS.src.connect(LS.proc); LS.proc.connect(LS.ctx.destination);
  // Naam ki pehchaan: browser ki apni speech recognition (Hindi), sirf "Naina" dhoondhne ke liye
  if (!R || !F("n_wake")) { // naam pehchaanne ki suvidha nahi (browser mein nahi, ya admin ne tick hataya) — mic khula hai, 🎤 se seedhi baat chalegi
    LS.running = true; LS.convo = false; LS.awaiting = false;
    setListenUi("off", !F("n_wake") ? "🎤 dabakar Naina se baat karo." : 'Is browser mein "Naina" naam se sunna nahi chalta — 🎤 dabakar baat karo (Edge/Chrome mein naam bhi chalta hai).');
    return;
  }
  const rec = new R(); rec.continuous = true; rec.interimResults = true; rec.lang = "hi-IN";
  rec.onresult = (ev) => {
    if (window.HearPick) HearPick.onResult(ev.results, ev.resultIndex, Date.now()); // v72: bolte-bolte likha (Jarvis wala tareeqa)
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
  if (window.HearPick) HearPick.reset();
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
  if (LS.convo && !LS.awaiting && (nainaBolRahi(now) || LS.inSpeech)) LS.convoUntil = Math.max(LS.convoUntil, now + convoMs()); // v65: koi bhi bol raha ho to ghadi ruki
  if (LS.convo && !LS.awaiting && now > LS.convoUntil) { LS.convo = false; setListenUi("idle"); }
  if (LS.convo && LS.awaiting && now - LS.awaitingSince > 30000) { LS.awaiting = false; LS.convoUntil = now + convoMs(); }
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
  const tEnd = performance.now(), endAt = now, secs = LS.speechFrames / 10;
  const send = (wake) => {
    const wav = toWav16k(frames, rate);
    let bin = ""; for (let i = 0; i < wav.length; i += 0x8000) bin += String.fromCharCode.apply(null, wav.subarray(i, i + 0x8000));
    const b64 = btoa(bin);
    LS.awaiting = true; LS.awaitingSince = Date.now();
    // v72: Jarvis wala tareeqa — browser ne bolte-bolte likh liya ho (aur bharosa ho) to wahi likha seedhe; warna recording (server par Gemini sunta hai)
    browserHeard(start, endAt, secs, wake, (text) => sendVoice(b64, wake, () => { LS.awaiting = false; }, text ? { text, t0: tEnd, ms: Math.round(performance.now() - tEnd) } : { t0: tEnd }));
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
  if (!F("n_welcome")) return;
  if (!WEL.needed || !liveAvailable() || LS.convo || liveConvo()) return;
  if (isAndroid ? LS.state !== "idle" : !LS.running) return;
  if (isAndroid && !safe(() => bridge.setLive(true))) return;
  WEL.needed = false; LIVE.welcoming = Date.now();
  LS.convo = true; if (!isAndroid) setListenUi("convo");
  const s = liveBegin([], () => { if (isAndroid) safe(() => bridge.liveFallback(false)); else listenForceConvo(); });
  s.openTurn = true; // swagat app ne maanga hai — awaaz-lock ise nahi rokta
  const maliks = SPK.list.filter((p) => p.role === "malik" && p.named);
  const who = maliks.length === 1 ? ` Malik ka naam ${maliks[0].name} hai — swagat unke naam se karo (jaise "Namaste ${maliks[0].name} ji!").` : "";
  // Sirf wahi kaam batao jo admin ne is client ko diye hain
  const kaam = [F("live") && "MT5 accounts par nazar", ["a_open", "a_close", "a_error", "a_float", "a_mt5", "a_keyword", "a_stopout", "a_news", "a_eaunusual", "a_setdiff", "a_health"].some(F) && "alert", (F("report") || F("trades")) && "report",
    ["k_brief", "k_breaking", "k_calendar", "k_search"].some(F) && "khabrein aur aankde"].filter(Boolean);
  const plan = ` Is client ke paas yeh kaam hain: ${kaam.join(", ") || "baat-cheet"} — apna kaam batate waqt sirf inhi ka zikr karo (misal wale vakya mein jo kaam inme nahi, use chhod do).`;
  liveSend(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: WELCOME_PROMPT + plan + who }] }], turnComplete: true } }));
  hudUpdate();
}
// App ~5 min se zyada peechhe raha to wapas aane par phir swagat
document.addEventListener("visibilitychange", () => {
  if (document.hidden) WEL.hiddenAt = Date.now();
  else { if (WEL.hiddenAt && Date.now() - WEL.hiddenAt > 5 * 60000) WEL.needed = true; setTimeout(welcomeMaybe, 1500); }
});
/** App peechhe gaya (doosra app / phone ki settings / minimize): chal rahi baat saaf band — taaki wapas aane par
 *  Naina atki na rahe ("bol rahi hai" ya "baat chal rahi hai" ki purani haalat) aur naam lene par phir jawab de */
window.onAndroidPause = () => {
  const s = LIVE.s;
  if (s && !s.closed) { liveStopPlayback(s); s.muteTurn = false; if (s.convo) liveEndConvo(s); }
  if (GEM.current) { try { GEM.current.stop(); } catch { /* */ } }
  clearTimeout(spkOffT); safe(() => bridge.setSpeaking(false));
  LS.convo = false; LS.awaiting = false; HUD.speaking = false; hudUpdate();
};
window.onAndroidResume = (awayMs) => {
  // Saaf shuruaat: koi purani "bol rahi hai" haalat na bache
  if (!(LIVE.s && LIVE.s.speaking)) { clearTimeout(spkOffT); safe(() => bridge.setSpeaking(false)); }
  if (awayMs > 5 * 60000) WEL.needed = true;
  setTimeout(welcomeMaybe, 800);
};

// ---------- v30: Broker ki nigrani (sirf report) ----------
$("repBroker").onclick = () => { repPanel("brokerBody"); $("brkOut").innerHTML = '<p class="muted">Aa raha hai…</p>'; sendWs({ t: "broker_report", days: Number($("brkDays").value) }); };
$("brkDays").onchange = () => $("repBroker").onclick();
$("brkBack").onclick = () => requestReport();
function renderBroker(m) {
  const n = (v, suf = "") => v === null || v === undefined ? "–" : Number(v).toLocaleString("en-IN") + suf;
  const list = m.brokers || [];
  $("brkOut").innerHTML = list.length ? list.map((b) => `<article class="acc">
    <div class="acc-name">${esc(b.company)}</div><div class="muted small">${esc(b.accounts.join(", "))} · pichhle ${m.days} din</div>
    <div class="nums"><div><small>Connection kata</small><b>${n(b.disconnects, " baar")}</b></div><div><small>Swap badla</small><b>${n(b.swaps.length, " baar")}</b></div></div>
    ${b.symbols.length ? `<div class="scroll"><table><thead><tr><th>Pair</th><th class="n">Spread aam</th><th class="n">Spread max</th><th class="n">Achanak bada</th><th class="n">Slippage aam</th><th class="n">Sabse bura</th><th class="n">Bura %</th></tr></thead><tbody>
    ${b.symbols.map((x) => `<tr><td>${esc(x.symbol)}</td><td class="n">${n(x.avgSpread)}</td><td class="n">${n(x.maxSpread)}</td><td class="n">${x.spikes ? `${x.spikes} baar (max ${n(x.maxSpike)})` : "0"}</td>
      <td class="n ${x.slipAvg > 0 ? "neg" : ""}">${n(x.slipAvg, " pt")}</td><td class="n ${x.slipWorst > 0 ? "neg" : ""}">${n(x.slipWorst, " pt")}</td><td class="n">${n(x.slipBadPct, "%")}</td></tr>`).join("")}
    </tbody></table></div>` : '<p class="muted small">Abhi pair ka data nahi — naya Reporter (v26) lagne ke baad jama hoga.</p>'}
    ${b.swaps.length ? `<div class="muted small">Swap badla: ${b.swaps.map((x) => `${esc(x.symbol)} ${new Date(x.ts * 1000).toLocaleDateString("en-IN")} (${esc(x.detail)})`).join(" · ")}</div>` : ""}
  </article>`).join("") + '<p class="muted small">Spread aur slippage point mein. "Achanak bada" = pichhle 24 ghante ke aam spread se 3 guna. Slippage = maange bhav se kitna bura bhara (minus = achha bhara).</p>'
    : '<p class="muted">Abhi koi data nahi.</p>';
}
// ---------- v30: Settings ka farq (ek hi EA + pair, alag charts / accounts par alag setting) ----------
$("repSetdiff").onclick = () => { repPanel("sdBody"); $("sdOut").innerHTML = '<p class="muted">Aa raha hai…</p>'; sendWs({ t: "setdiff" }); };
$("sdBack").onclick = () => requestReport();
function renderSetdiff(m) {
  const d = m.diffs || [];
  const note = `<p class="muted small">${m.charts ? `${m.charts} chart par EA mila` : "Abhi chart ki settings nahi aayin — naya Reporter (v26) lagne ke baad"}${m.saved ? ` · MT5 ne settings aakhri baar ${new Date(m.saved * 1000).toLocaleString("en-IN")} ko save ki` : ""}. Setting MT5 ki chart files se padhi jaati hai — MT5 jab profile save kare (band karte waqt ya profile badalte waqt) tab taazi hoti hai. Magic number aur comment ka farq nahi gina jaata.</p>`;
  $("sdOut").innerHTML = (d.length ? `<div class="scroll"><table><thead><tr><th>EA / Pair</th><th>Setting</th><th>Zyada-tar</th><th>Alag</th></tr></thead><tbody>
    ${d.map((x) => `<tr><td>${esc(x.expert)} · ${esc(x.symbol)}</td><td>${esc(x.key)}</td><td>${x.majority !== null ? `${esc(x.majority)} <span class="muted small">(${x.majorityCount} chart)</span>` : "–"}</td>
      <td>${x.values.map((v) => `<b>${esc(v.accName)}</b>: ${esc(v.value)}`).join("<br>")}</td></tr>`).join("")}
    </tbody></table></div>` : '<p class="muted">Koi farq nahi mila — ek hi EA ki settings sab jagah ek jaisi hain.</p>') + note;
}

// v52: raftaar badli — phone ki awaaz, Gemini ki awaaz (naya judaav), aur chal rahi seedhi baat ko bata do
function rateChanged(old) {
  const r = voiceRate();
  if (isAndroid) safe(() => bridge.setRate && bridge.setRate(r)); // naye APK (28) mein
  if (TTS.s && !TTS.s.job) safe(() => ttsClose(TTS.s)); // agla Gemini-awaaz judaav nayi raftaar se
  const s = LIVE.s;
  if (s && !s.closed && s.ready) liveSendRaw(s, JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: `[SETTING — iska jawab mat do] Ab se ${r < old ? "pehle se dheere" : "pehle se thoda tez"} bolo: ${paceWords(r)}.` }] }], turnComplete: false } }));
}
// ---------- Settings ----------
function renderSettings() {
  const s = S.settings; if (!s) return;
  $("rate").value = String(voiceRate()); $("rateV").textContent = voiceRate().toFixed(2);
  if (isAndroid && typeof bridge.setConvoSec === "function") safe(() => bridge.setConvoSec(Math.round(convoMs() / 1000))); // v65: phone ki ghadi bhi isi setting se
  { const cs = String(Math.round(convoMs() / 1000)); const sel = $("convoSec"); if (![...sel.options].some((o) => o.value === cs)) sel.add(new Option(cs + " second", cs)); sel.value = cs; } // v62
  if ($("aCy")) $("aCy").checked = s.alertCycle !== false;
  $("sFloat").value = s.floatLimit;
  $("aOpen").checked = s.alertTradeOpen; $("aClose").checked = s.alertTradeClose; $("aError").checked = s.alertError;
  $("aFloat").checked = s.alertFloat; $("aMt5").checked = s.alertMt5; $("aKw").checked = s.alertKeyword;
  $("aSo").checked = s.alertStopout !== false; $("aNr").checked = s.alertNewsRisk !== false; $("aEa").checked = s.alertEaUnusual !== false;
  $("aSd").checked = s.alertSetDiff !== false; $("aHl").checked = s.alertHealth !== false;
  $("sKw").value = (s.logKeywords || []).join(", ");
  $("sRep").value = s.errRepeatSec; $("sBurst").value = s.burstGroup; $("sSilent").value = s.silentMin; $("sLogSil").value = s.logSilenceMin;
  $("sMagic").value = Object.entries(s.magicNames || {}).map(([k, v]) => `${k}=${v}`).join("\n");
  $("accSettings").innerHTML = [...S.accounts.values()].map((a) => `<div class="accset" data-id="${esc(a.id)}">
    <b>${esc(a.login)} · ${esc(a.server)}</b>
    <div class="grid2"><div><label>Naam</label><input data-f="name" value="${esc(s.accountNames?.[a.id] || "")}" placeholder="jaise: Client Raju"></div>
    <div><label>Alag had (khaali = upar wali)</label><input data-f="limit" type="number" value="${esc(s.floatLimits?.[a.id] ?? "")}"></div></div></div>`).join("");
  renderVoices();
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
    alertStopout: $("aSo").checked, alertNewsRisk: $("aNr").checked, alertEaUnusual: $("aEa").checked, alertSetDiff: $("aSd").checked, alertHealth: $("aHl").checked,
    alertCycle: $("aCy").checked,
    logKeywords: $("sKw").value.split(",").map((x) => x.trim()).filter(Boolean),
    errRepeatSec: Number($("sRep").value), burstGroup: Number($("sBurst").value), silentMin: Number($("sSilent").value),
    logSilenceMin: Number($("sLogSil").value),
  };
  if (next.floatLimit > 0) next.floatLimit = -next.floatLimit;
  if (sendWs({ t: "set_settings", settings: next })) { $("savedMsg").textContent = "Save ho gayi ✓"; setTimeout(() => ($("savedMsg").textContent = ""), 3000); }
};
function renderDocs() {
  $("docList").innerHTML = S.docs.map((d) => `<li><span>${esc(d.name)} <span class="muted small">(${Math.round(d.size / 1024)} KB)</span></span><button data-del="${esc(d.name)}">Hatao</button></li>`).join("") || '<li class="muted small">Abhi koi file nahi.</li>';
}
$("docList").onclick = (e) => { const b = e.target.closest("[data-del]"); if (b) sendWs({ t: "del_doc", name: b.dataset.del }); };
$("docFile").onchange = async () => {
  let sent = 0;
  for (const f of $("docFile").files) {
    if (/\.ex5$/i.test(f.name)) { toast(`${f.name}: compile ki hui file (.ex5) padhi nahi ja sakti — .set file ya source (.mq5) daalein`); continue; }
    if (/\.(pdf|docx?)$/i.test(f.name)) { toast(`${f.name}: PDF/Word ko .txt mein save karke daalein`); continue; }
    if (f.size > 400000) { toast(`${f.name} bahut badi hai (400 KB tak)`); continue; }
    const buf = new Uint8Array(await f.arrayBuffer());
    let text;
    if (buf[0] === 0xff && buf[1] === 0xfe) text = new TextDecoder("utf-16le").decode(buf.slice(2)); // MT5 .set/.log UTF-16 hoti hain
    else text = new TextDecoder("utf-8").decode(buf);
    sendWs({ t: "add_doc", name: f.name, text }); sent++;
  }
  $("docFile").value = ""; if (sent) toast(skinT("File mil gayi — Naina ise EA samajhne mein use karegi"));
};

// ---------- Copy buttons ----------
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]"); if (!b) return;
  try { await navigator.clipboard.writeText($(b.dataset.copy).textContent); toast("Copy ho gaya"); } catch { toast("Copy nahi hua — haath se likh lo"); }
});

let toastT;
// ---------- v61: Roop (ek engine, kai roop) — naam, jagane wala shabd, screen ke shabd ----------
let SKIN = { key: "naina", name: "Naina", nameHi: "नैना" };
function skinT(t) { return SKIN.key === "naina" || !t ? t : String(t).replace(/\bNaina\b/g, SKIN.name).replace(/\bNAINA\b/g, SKIN.name.toUpperCase()).replace(/नैना/g, SKIN.nameHi); }
function applySkin(k) {
  if (!k || !k.key || k.key === SKIN.key) return;
  SKIN = { key: k.key, name: k.name || "Naina", nameHi: k.nameHi || k.name || "नैना" };
  try { if (Array.isArray(k.wake) && k.wake.length) WAKE_RE = new RegExp("(" + k.wake.map((w) => String(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "i"); } catch { /* */ }
  document.title = SKIN.name;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) { const v = skinT(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
  for (const el of document.querySelectorAll("[placeholder],[title],[aria-label]")) for (const a of ["placeholder", "title", "aria-label"]) { const v = el.getAttribute(a); if (v && skinT(v) !== v) el.setAttribute(a, skinT(v)); }
}
function toast(t) { t = skinT(t); const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 3200); }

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
  // v62: Naina bol rahi ho tabhi mic ke paas STOP dikhe
  const talking = !!(HUD.speaking || LS.speaking || (LIVE.s && LIVE.s.speaking)) && F("n_voice");
  for (const b of document.querySelectorAll(".qstop")) b.hidden = !talking;
  const mt = $("micToggle");
  mt.innerHTML = LS.on ? "🎙 MIC CHALU<kbd>F4</kbd>" : "🔇 MIC MUTE<kbd>F4</kbd>";
  mt.classList.toggle("off", !LS.on);
  renderSys();
  if (CC && PART) { ccDiag(); moodUpdate(); } // v31: core ki jaanch + Naina ki haalat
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
  const vp = voicePath(); // v61: abhi kaunsa raasta
  pill("sysVoice", liveConvo() ? "LIVE BAAT" : window.VoicePath ? window.VoicePath.label(vp) : ai.gemini ? "GEMINI" : "DEVICE", liveConvo() || vp === "live" ? "ok" : "");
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
function hudToday() { if (F("report") && WIDE.matches && S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify({ t: "get_report", day: todayStr(), hud: true })); }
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

// ================= v31: Command Center (Windows) + phone saar + Naina ka 3D sar (roshni ke kan) =================
// Sar par aankh / naak / kaan / honth nahi — haalat sirf rang aur chaal se. Qaida: kisi account mein khatra ho
// (stop-out paas, sehat laal, haal ki loss wali cycle) to Naina kabhi shant ya khush nahi dikhti — sirf gambhir (laal).
var CC = { data: null, t0: Date.now(), raf: 0 };
var MOOD = { busy: 0, khushUntil: 0, lastCycle: 0, mode: 0, danger: false };
function moodBusy(n) { if (MOOD) { MOOD.busy = Math.max(0, MOOD.busy + n); moodUpdate(); } }
function ccAsk() { if (F("live") && S.ws && S.ws.readyState === 1 && !document.hidden) S.ws.send(JSON.stringify({ t: "cc" })); }
setInterval(ccAsk, 120000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) ccAsk(); });
function ccRender() { if (CC && !CC.raf) CC.raf = requestAnimationFrame(() => { CC.raf = 0; safe(ccDraw); }); }
function ccGot(m) {
  CC.data = m;
  const l = m.last;
  if (l && l.ts && l.ts !== MOOD.lastCycle) {
    if (MOOD.lastCycle && l.pnl > 0 && Date.now() / 1000 - l.ts < 180) MOOD.khushUntil = Date.now() + 25000; // munafe wali cycle abhi band hui
    MOOD.lastCycle = l.ts;
  }
  ccRender();
}
const C_RED = "#ff3b5c", C_AMB = "#fbbf24", C_CY = "#22d3ee", C_GR = "#34f5a0";
const hcol = (lv) => lv === "khatra" ? "#ff6b84" : lv === "dhyan" ? C_AMB : C_GR;
const symShort = (s) => ({ XAUUSD: "GOLD", XAGUSD: "SILVER", BTCUSD: "BTC", ETHUSD: "ETH" }[s] || s);
const pairNice = (s) => { const u = String(s || "").toUpperCase(); return /XAU|GOLD/.test(u) ? "Gold" : /XAG|SILVER/.test(u) ? "Silver" : /BTC/.test(u) ? "BTC" : u.replace(/[^A-Z0-9]/g, "").slice(0, 6); };
const fmtPts = (n) => n === null || n === undefined ? "bahut door" : Number(n).toLocaleString("en-IN") + " pt";
const fmtMin = (m) => { m = Math.max(0, Math.round(m || 0)); const h = Math.floor(m / 60); return h ? `${h} ghante ${m % 60} min` : `${m} min`; };
function soText(so) { return so ? `${pairNice(so.symbol)} ${so.side === "down" ? "neeche" : so.side === "up" ? "upar" : ""} ${so.ratio !== null && so.ratio >= 10 ? "bahut door" : fmtPts(so.points)}` : ""; }
function ringSvg(score, color) {
  const c = 2 * Math.PI * 42, d = (Math.max(0, Math.min(100, score)) / 100) * c;
  return `<svg viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="49" fill="none" stroke="#12324a" stroke-width="2" stroke-dasharray="2 4"/>
    <circle cx="52" cy="52" r="42" fill="none" stroke="#12324a" stroke-width="8"/>
    <circle cx="52" cy="52" r="42" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${d.toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 52 52)" style="filter:drop-shadow(0 0 6px ${color})"/></svg>
    <div class="rv"><div><b>${score}</b><small style="color:${color}">SEHAT</small></div></div>`;
}
/** Kisi account mein khatra? (sehat laal / stop-out 1 din ke aam hilne se kam / haal ki loss wali cycle) */
function khatraInfo() {
  const now = Date.now() / 1000;
  let worst = null;
  for (const a of S.accounts.values()) {
    const so = a.stopout && a.stopout[0];
    const bad = (a.health && a.health.level === "khatra") || (so && so.ratio !== null && so.ratio < 1);
    if (!bad) continue;
    const sc = a.health ? a.health.score : -1;
    if (!worst || sc < worst.sc) worst = { a, sc, so };
  }
  if (!worst && !F("s_health") && !F("s_stopout")) { // dono tick nahi: haal ka stop-out / sehat alert
    const al = S.alerts.find((x) => (x.kind === "stopout" || x.kind === "health") && now - x.ts < 1800);
    if (al) worst = { a: S.accounts.get(al.account) || { name: "" }, sc: -1, so: null, text: al.text };
  }
  const l = CC && CC.data && CC.data.last;
  const loss = l && l.pnl < 0 && now - l.ts < 600 ? l : null;
  return { worst, loss, on: !!(worst || loss) };
}
const MOOD_L = ["SHANT", "KHUSH", "BOL RAHI", "DHOONDH RAHI", "GAMBHIR"];
function moodUpdate() {
  if (!MOOD || !PART) return;
  const st = hudState()[0], k = khatraInfo().on;
  let m = st === "speak" ? 2 : st === "think" || MOOD.busy > 0 ? 3 : 0;
  if (m === 0) m = k ? 4 : Date.now() < MOOD.khushUntil ? 1 : 0;
  MOOD.mode = m; MOOD.danger = k;
  PART.set(m, k);
  const col = [C_CY, C_GR, k ? "#fb7185" : "#67e8f9", k ? "#fb923c" : C_AMB, "#ff6b84"][m];
  const chip = $("moodChip");
  if (chip) { chip.style.setProperty("--mc", col); chip.querySelector("span").textContent = "NAINA · " + MOOD_L[m]; }
  $("nainaCanvas").setAttribute("aria-label", "Naina — " + MOOD_L[m]);
}
setInterval(() => { if (!document.hidden) moodUpdate(); }, 1000);
function ccTab(t) { S.tab = t; applyTabs(); if (t === "report") requestReport(); }
for (const id of ["talkBig", "talkBtn", "talkFoot", "qaTalk"]) $(id).onclick = () => $("micBtn").click();
// v62: STOP — Naina turant chup, "Ji, boliye", aur bina naam ke sunna shuru
document.addEventListener("click", (e) => {
  if (!e.target.closest(".qstop")) return;
  e.preventDefault(); e.stopPropagation();
  newQuestion();
  for (const b of document.querySelectorAll(".qstop")) b.hidden = true;
  setTimeout(() => {
    speak("Ji, boliye", "hi-IN", true);
    if (!liveConvo() && !LS.convo) $("micBtn").click(); // baat shuru — ab naam bolne ki zaroorat nahi
  }, 150);
});
$("qaRep").onclick = () => ccTab("report");
$("qaCyc").onclick = () => { ccTab("report"); setTimeout(() => $("repCycles").click(), 30); };
$("qaBrk").onclick = () => { ccTab("report"); setTimeout(() => $("repBroker").click(), 30); };
$("ccAlAll").onclick = () => ccTab("alerts");
$("bellBtn").onclick = () => ccTab("alerts");
$("dgAsk").onclick = () => {
  const k = khatraInfo(), n = k.worst && k.worst.a ? k.worst.a.name : "";
  ccTab("chat");
  $("chatIn").value = n ? `${n} ke account mein khatra kya hai? Abhi kya ho raha hai, samjhao.` : "Abhi sabse bada khatra kya hai? Samjhao.";
  $("chatForm").requestSubmit();
};
function renderBell() {
  const seen = Number(store.get("alSeen", "0")) || 0;
  const n = S.alerts.filter((a) => a.kind !== "news" && a.ts > seen).length;
  $("bellN").hidden = !n; $("bellN").textContent = n > 9 ? "9+" : String(n);
  $("bellBtn").hidden = !F("alertlist");
}
function ccDraw() {
  const accs = [...S.accounts.values()], d = (CC && CC.data) || {}, s = S.settings || {}, now = Date.now() / 1000;
  const stale = (a) => now - (a.lastSeen || 0) > (s.silentMin || 3) * 60;
  const kh = khatraInfo();
  const hs = accs.filter((a) => a.health);
  const avg = hs.length ? Math.round(hs.reduce((x, a) => x + a.health.score, 0) / hs.length) : null;
  const low = hs.slice().sort((a, b) => a.health.score - b.health.score)[0];
  const cur = accs[0]?.currency || "";
  const tot = (k) => accs.reduce((x, a) => x + Number(a[k] || 0), 0);
  const trades = accs.reduce((x, a) => x + (a.positions || []).length, 0);
  const today = d.today || null;
  const avgLv = avg === null ? "" : avg < 40 ? "khatra" : avg < 70 ? "dhyan" : "theek";
  // --- header: haal, ghanti, client
  const ss = $("sysState"), issues = accs.filter((a) => stale(a) || !a.running || !a.connected).length;
  ss.hidden = !accs.length || !F("live");
  const nk = accs.filter((a) => (a.health && a.health.level === "khatra") || (a.stopout && a.stopout[0] && a.stopout[0].ratio !== null && a.stopout[0].ratio < 1)).length || (kh.on ? 1 : 0);
  ss.className = "sysstate " + (nk ? "bad" : issues ? "warn" : "ok");
  $("sysStateT").textContent = nk ? `${nk} KHATRA${accs.length > nk && WIDE.matches ? " · BAAKI THEEK" : ""}` : issues ? `DHYAN: ${issues} ACCOUNT` : "SAB THEEK";
  $("whoTop").textContent = S.client || S.who || "";
  $("whoAv").textContent = (S.client || S.who || "N").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  renderBell();
  // --- 1. accounts ka haal (+ phone saar)
  $("ccOvBox").hidden = !F("live");
  $("ccOvN").textContent = `${accs.length} A/C${cur ? " · " + cur : ""}`;
  const kv = [["Kul equity", money(tot("equity")), ""], ["Kul floating", money(tot("floating")), tot("floating") < 0 ? "neg" : "pos"], ["Khuli trades", String(trades), ""], ["Pending orders", String(tot("ordersCount")), ""]];
  if (today) { kv.push(["Aaj ki cycles", String(today.cycles), ""]); kv.push(["Munafe wali", String(today.munafa), "pos"]); kv.push(["Aaj ka munafa", money(today.pnl), today.pnl < 0 ? "neg" : "pos"]); }
  const ringHtml = F("s_health") && avg !== null ? `<div class="ring2">${ringSvg(avg, hcol(avgLv))}</div>` : "";
  $("ccOv").innerHTML = `<div class="ovk"><div class="kvs">${kv.map(([k, v, c]) => `<div><span>${k}</span><b class="${c}">${v}</b></div>`).join("")}</div>${ringHtml}</div>`
    + (F("s_health") && low ? `<p class="ovlow">Sabse kam: ${esc(low.name)} — ${low.health.score} (${low.health.level})</p>` : "");
  const ps = $("psum"); ps.hidden = WIDE.matches || !F("live") || !accs.length;
  $("psRing").innerHTML = F("s_health") && avg !== null ? ringSvg(avg, hcol(avgLv)) : ""; $("psRing").hidden = !(F("s_health") && avg !== null);
  $("psNums").innerHTML = [["KUL EQUITY", money(tot("equity")), ""], ["FLOATING", money(tot("floating")), tot("floating") < 0 ? "neg" : "pos"], ["KHULI TRADES", String(trades), ""],
    today ? ["AAJ KA MUNAFA", money(today.pnl), today.pnl < 0 ? "neg" : "pos"] : ["PENDING", String(tot("ordersCount")), ""]].map(([k, v, c]) => `<div><small>${k}</small><b class="${c}">${v}</b></div>`).join("");
  // --- 2. jude accounts
  $("ccAccBox").hidden = !F("live");
  $("ccAccN").textContent = `${accs.filter((a) => !stale(a)).length} LIVE`;
  $("ccAcc").innerHTML = accs.map((a) => {
    const pairs = [...new Set((a.positions || []).map((p) => pairNice(p.symbol)))].slice(0, 3).join(", ");
    const right = a.health ? `<div class="num"><div class="lab">SEHAT</div><b style="color:${hcol(a.health.level)}">${a.health.score}</b></div>` : `<div class="num ${Number(a.floating) < 0 ? "neg" : "pos"}">${money(a.floating)}</div>`;
    return `<li class="row1"><span class="dotg ${stale(a) ? "off" : ""}" title="${stale(a) ? "Data ruka" : "Live"}"></span><div class="grow"><div class="t1">${esc(a.name)}</div><div class="t2">${esc(a.company || a.server || "")}${pairs ? " · " + esc(pairs) : ""}</div></div>${right}</li>`;
  }).join("") || '<li class="empty2">Abhi koi account nahi juda — "Jodna" tab dekho</li>';
  // --- 3. aaj ki badi news
  $("ccNewsBox").hidden = !(F("k_calendar") || F("a_news"));
  $("ccNews").innerHTML = (d.news || []).slice(0, 4).map((n) => `<li style="display:flex;gap:12px;align-items:center"><div class="tm">${esc(n.time)}</div><div class="grow"><div class="t1">${esc(n.title)}</div>
      <div class="t2" style="color:${n.impact === "high" ? C_AMB : "#9fc3d6"}">${n.actual ? "Aankda aaya: " + esc(n.actual) : (n.impact === "high" ? "Bada asar" : "Madhyam asar") + " · " + esc((n.pairs || []).map(pairNice).join(", ") || n.cur + " wale pair")}${n.trades ? ` · ${n.trades} trade khuli` : ""}</div></div></li>`).join("")
    || '<li class="empty2">Aaj aage koi badi news nahi</li>';
  // --- 4. zaroori alerts
  $("ccAlBox").hidden = !F("alertlist");
  const IMP = { stopout: C_RED, health: C_RED, ea: C_AMB, news_risk: C_AMB, setdiff: C_CY, mt5: C_AMB, error: C_RED, float: C_RED };
  const ims = S.alerts.filter((a) => IMP[a.kind]).slice(0, 3);
  $("ccAl").innerHTML = ims.map((a) => `<li class="row1" style="border-color:${IMP[a.kind]}55"><span class="ic" style="color:${IMP[a.kind]}">!</span><div class="grow"><div class="t1" style="white-space:normal">${esc(a.text.length > 90 ? a.text.slice(0, 88) + "…" : a.text)}</div><div class="t2">${esc((S.accounts.get(a.account) || {}).name || "")} · ${new Date(a.ts * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</div></div></li>`).join("")
    || '<li class="empty2">Koi zaroori alert nahi</li>';
  // --- 5. chal rahi cycles
  $("ccCycBox").hidden = !(F("report") || F("trades"));
  const run = (d.running || []).slice().sort((a, b) => (b.steps / (b.p95 || 99)) - (a.steps / (a.p95 || 99)));
  $("ccCycN").textContent = run.length ? `${run.length} CHALU` : "";
  $("ccCyc").innerHTML = run.slice(0, 6).map((c) => {
    const rec = c.max !== null && c.steps > c.max, hi = c.p95 !== null && c.steps > c.p95;
    const col = rec ? C_RED : hi ? C_AMB : C_CY, pct = c.max ? Math.min(100, (c.steps / Math.max(c.max, 1)) * 100) : Math.min(100, c.steps * 12);
    return `<li><div style="display:flex;justify-content:space-between;gap:8px;font-size:13.5px"><span class="t1">${esc(c.ea)} · ${esc(pairNice(c.symbol))} <span class="t2" style="font-weight:400">· ${esc(c.account)}</span></span><b class="mono ${c.pnl < 0 ? "neg" : "pos"}" style="font-family:var(--mono);font-weight:400">${money(c.pnl)}</b></div>
      <div class="bar3"><i style="width:${pct.toFixed(0)}%;background:${col};box-shadow:0 0 8px ${col}"></i></div>
      <div class="t2" style="display:flex;justify-content:space-between"><span>${c.steps} step · ${fmtMin(c.minutes)}</span><span style="color:${rec || hi ? col : "inherit"}">${c.aam !== null ? `aam ${c.aam}` : ""}${rec ? " · ab tak ka sabse zyada" : hi ? " · aam se zyada" : ""}</span></div></li>`;
  }).join("") || '<li class="empty2">Abhi koi cycle nahi chal rahi</li>';
  // --- 6. stop-out tak doori
  $("ccSoBox").hidden = !F("s_stopout");
  const sos = accs.filter((a) => a.stopout && a.stopout.length).map((a) => ({ a, so: a.stopout[0] })).sort((x, y) => (x.so.ratio ?? 1e9) - (y.so.ratio ?? 1e9));
  $("ccSo").innerHTML = sos.map(({ a, so }) => {
    const col = so.ratio === null ? C_GR : so.ratio < 1 ? C_RED : so.ratio < 2 ? C_AMB : C_GR, pct = so.ratio === null ? 100 : Math.min(100, (so.ratio / 3) * 100);
    return `<li style="display:grid;grid-template-columns:96px minmax(0,1fr);gap:8px;align-items:center"><span class="t1" style="font-size:13px">${esc(a.name)}</span><div><div class="bar3" style="margin:0"><i style="width:${pct.toFixed(0)}%;background:${col}"></i></div>
      <div class="t2" style="margin-top:3px">${esc(soText(so))} · <span style="color:${col}">${so.ratio === null ? "door" : so.ratio + " din"}</span>${so.pending ? ` · ${so.pending} pending ke baad` : ""}</div></div></li>`;
  }).join("") || '<li class="empty2">Khuli trade nahi — ya naya Reporter (v26) nahi laga</li>';
  // --- 7. abhi
  const items = [];
  if (kh.worst) {
    const a = kh.worst.a, so = kh.worst.so;
    items.push({ c: C_RED, tc: "#ff8da0", t: a.health ? `${a.name} ki sehat ${a.health.score} — khatra` : `${a.name || "Account"}: khatra`, s: kh.worst.text || [so ? "Stop-out: " + soText(so) : "", a.health && a.health.reasons[0]].filter(Boolean).join(" · ") });
  }
  if (kh.loss) items.push({ c: C_RED, tc: "#ff8da0", t: `${kh.loss.ea} ${pairNice(kh.loss.symbol)} loss mein band`, s: `${kh.loss.account} · ${money(kh.loss.pnl)} · ${kh.loss.steps} step` });
  const nx = (d.news || []).find((n) => n.ts > now && n.ts - now < 3600 && n.impact === "high");
  if (nx) items.push({ c: C_AMB, tc: "#fcd34d", t: `${Math.max(1, Math.round((nx.ts - now) / 60))} min mein ${nx.title}`, s: nx.trades ? `${(nx.pairs || []).map(pairNice).join(", ")} mein ${nx.trades} trade khuli` : `${nx.cur} wale pair hil sakte hain` });
  for (const t of (d.ea || []).slice(0, 1)) items.push({ c: C_AMB, tc: "#fcd34d", t: "EA ka anokha bartaav", s: t });
  const l = d.last;
  if (!kh.on && l && l.pnl > 0 && now - l.ts < 600) items.push({ c: C_GR, tc: "#86efac", t: `Munafa: ${l.ea} ${pairNice(l.symbol)} cycle band`, s: `${l.account} · +${money(l.pnl)} · ${l.steps} step` });
  if (!items.length) items.push({ c: C_CY, tc: "#a5f3fc", t: "Sab theek — koi khaas baat nahi", s: "Naina nazar rakh rahi hai" });
  const wideItems = WIDE.matches && kh.worst ? items.slice(1) : items; // bade screen par sabse bada khatra apne kaard mein (upar) — dobara nahi
  const nowHtml = (wideItems.length ? wideItems : [{ c: C_CY, tc: "#a5f3fc", t: "Aur koi khaas baat nahi", s: "Upar wala khatra dekhiye" }]).slice(0, 3).map((x) => `<li class="row1"><span class="bar4" style="background:${x.c};box-shadow:0 0 8px ${x.c}"></span><div class="grow"><div class="t1" style="color:${x.tc};white-space:normal">${esc(x.t)}</div><div class="t2">${esc(x.s)}</div></div></li>`).join("");
  const zN = items.filter((x) => x.c === C_RED).length, zW = wideItems.filter((x) => x.c === C_RED).length;
  $("ccNowBox").hidden = !F("live"); $("ccNow").innerHTML = nowHtml; $("ccNowN").textContent = zW ? `${zW} ZAROORI` : ""; $("ccNowN").className = zW ? "bad" : "";
  $("psNow").innerHTML = items.slice(0, 2).map((x) => `<li class="row1"><span class="bar4" style="background:${x.c};box-shadow:0 0 8px ${x.c}"></span><div class="grow"><div class="t1" style="color:${x.tc};white-space:normal">${esc(x.t)}</div><div class="t2">${esc(x.s)}</div></div></li>`).join("");
  $("psNowN").textContent = zN ? `${zN} ZAROORI` : ""; $("psNowN").className = zN ? "bad" : "";
  // --- 8. sabse bada khatra
  const dg = $("ccDanger");
  dg.hidden = !kh.worst;
  if (kh.worst) {
    const a = kh.worst.a, so = kh.worst.so;
    $("dgT").textContent = `${a.name || "Account"}${a.health ? " · Sehat " + a.health.score : ""}`;
    $("dgS").textContent = kh.worst.text || [so ? `${pairNice(so.symbol)} ${fmtPts(so.points)} aur ${so.side === "down" ? "gira" : "chadha"} to stop-out` : "", a.health && a.health.reasons[1]].filter(Boolean).join(" · ");
    $("dgAsk").hidden = !F("n_text");
  }
  // --- 9. jaldi kaam (tick ke hisaab se)
  for (const id of ["talkBig", "talkBtn", "talkFoot", "qaTalk"]) $(id).hidden = !F("n_voice");
  $("qaRep").hidden = !F("report"); $("qaCyc").hidden = !(F("report") || F("trades")); $("qaBrk").hidden = !F("r_broker");
  // --- 10. neeche ki patti + core ki jaanch
  const mk = (d.market || []).slice(0, 3);
  $("footMkt").innerHTML = mk.length ? "MARKET: " + mk.map((x) => `<span class="${x.open ? "on" : "off"}">${esc(symShort(x.sym))} ${x.open ? "KHULA" : "BAND"}</span>`).join(" · ") : "";
  const age = d.reporter ? d.reporter.age : null;
  $("footRep").innerHTML = age === null ? "" : `REPORTER: <span class="${age < 120 ? "on" : "off"}">${age < 120 ? "CHAL RAHA" : "RUKA (" + fmtMin(age / 60) + ")"}</span>`;
  $("footAlert").innerHTML = `ALERT AWAAZ: <span class="${S.mode === "voice" && F("a_voice") ? "on" : "off"}">${S.mode === "voice" && F("a_voice") ? "ON" : "OFF"}</span>`;
  ccDiag();
  moodUpdate();
}
function ccDiag() {
  if (!CC) return;
  const ai = S.ai || {}, d = CC.data || {}, accs = [...S.accounts.values()], s = S.settings || {}, now = Date.now() / 1000;
  const live = accs.filter((a) => now - (a.lastSeen || 0) <= (s.silentMin || 3) * 60).length;
  const [st] = hudState();
  const awaaz = { mute: "Mute", speak: "Bol rahi", think: "Soch rahi", convo: "Sun rahi", idle: '"Naina" boliye' }[st] || "Standby";
  const age = d.reporter && d.reporter.age !== null ? d.reporter.age : null;
  const up = Math.round((Date.now() - CC.t0) / 60000);
  const rows = [
    ["AI", "AI CORE", ai.gemini || ai.workers ? "Taiyaar" : "Nahi juda", ai.gemini || ai.workers ? "Online" : "Offline"],
    ["MIC", "AWAAZ", awaaz, LS.on ? "On" : "Off"],
    ["अ", "BHASHA", "Apne aap", LANG_NATIVE[S.chatLang] || "हिन्दी"],
    ["AC", "ACCOUNTS", "Jude", `${live} / ${accs.length}`],
    ["VPS", "REPORTER", age === null ? "—" : age < 120 ? "Data aa raha" : "Ruka", age === null ? "—" : age < 60 ? `${age} sec` : fmtMin(age / 60)],
  ];
  if (d.today) rows.push(["CY", "AAJ KI CYCLES", `${(d.running || []).length} chal rahi`, String(d.today.cycles)]);
  rows.push(["UP", "APP KHULA", "Is baar se", up >= 60 ? `${Math.floor(up / 60)}h ${up % 60}m` : `${up} min`]);
  $("ccDiag").innerHTML = rows.map(([k, l, sst, v]) => `<li class="row1"><span class="ic" style="color:var(--cy2);width:26px;height:26px;font-size:10px;border-color:var(--line2)">${esc(k)}</span><div class="grow"><div class="lab">${l}</div><div class="t2" style="color:var(--green)">${esc(sst)}</div></div><div class="num" style="color:var(--cy2);font-size:13px">${esc(v)}</div></li>`).join("");
  for (const li of $("vStates").children) li.classList.toggle("on", li.dataset.s === st);
}

// ---- Naina ka sar: hazaaron roshni ke kan, 360° ghoomta (canvas 2D) ----
var PART = {
  cv: null, P: null, yaw: 0.6, tl: 0, eff: 0, dz: false, spr: {}, raf: 0, ft: [], q: 1, still: matchMedia("(prefers-reduced-motion: reduce)").matches,
  set(m, dz) { this.eff = m; this.dz = dz; this.kick(); },
  build() {
    const big = WIDE.matches, q = this.q;
    const Q = { N: Math.round((big ? 4300 : 2400) * q), neck: Math.round((big ? 900 : 450) * q), free: Math.round((big ? 260 : 140) * q) };
    let sd = 7; const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
    const P = [], R = 150, N = Q.N, ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y0 = 1 - (i + 0.5) / N * 2, r = Math.sqrt(1 - y0 * y0), th = ga * i, x0 = Math.cos(th) * r, z0 = Math.sin(th) * r;
      let x = x0 * 0.74, y = y0, z = z0 * 0.86;
      if (y0 < -0.1) { const t = (-y0 - 0.1) / 0.9; x *= 1 - 0.5 * t * t; z *= 1 - 0.28 * t * t; if (z0 > 0) z += 0.1 * t * z0; }
      if (z0 < 0) { z *= 1.08; y += 0.04 * (-z0); }
      const back = z0 < -0.15 ? (-z0 - 0.15) / 0.85 : 0;
      if (back > 0 && rnd() < 0.62 * back) continue;
      const sc = back > 0 ? rnd() * 48 * back : 0;
      P.push({ x: x * R + x0 * sc, y: y * R + y0 * sc, z: z * R + z0 * sc, nx: x0, ny: y0, nz: z0, ph: rnd() * 6.28, sz: 0.7 + rnd() * 0.9, back, free: back > 0.3 && rnd() < 0.35, sp: rnd() });
    }
    for (let i = 0; i < Q.neck; i++) {
      const a = rnd() * 6.283, h = rnd(), rr = R * 0.3 * (1 + 0.35 * h * h);
      P.push({ x: Math.cos(a) * rr, y: -R * 0.62 - h * R * 0.95, z: Math.sin(a) * rr * 0.9 - 12, nx: Math.cos(a), ny: 0, nz: Math.sin(a), ph: rnd() * 6.28, sz: 0.6 + rnd() * 0.7, back: 0, fade: h, free: false, sp: rnd() });
    }
    for (let i = 0; i < Q.free; i++) {
      const a = rnd() * 6.283, b = (rnd() - 0.5) * 2.4, rr = R * (1.05 + rnd() * 0.9);
      P.push({ x: Math.sin(a) * rr * 0.9, y: b * R * 0.8, z: -Math.abs(Math.cos(a)) * rr, nx: 0, ny: 0.3, nz: -1, ph: rnd() * 6.28, sz: 0.5 + rnd() * 0.9, back: 1, free: true, loose: true, sp: rnd() });
    }
    this.P = P; this.big = big;
  },
  sprite(col) {
    if (this.spr[col]) return this.spr[col];
    const c = document.createElement("canvas"); c.width = c.height = 32;
    const g = c.getContext("2d"), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.28, col); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return (this.spr[col] = c);
  },
  kick() { if (!this.raf) this.raf = requestAnimationFrame((ts) => { this.raf = 0; this.frame(ts / 1000); }); },
  frame(t) {
    const cv = this.cv || (this.cv = $("nainaCanvas"));
    if (!cv || document.hidden || !cv.offsetParent) { this.tl = 0; setTimeout(() => this.kick(), 600); return; } // dikh nahi raha — ruk jao
    if (!this.P || this.big !== WIDE.matches) this.build();
    const t0 = performance.now();
    this.draw(t, cv);
    // Phone dheema pade to kan kam (do baar tak)
    this.ft.push(performance.now() - t0);
    if (this.ft.length >= 90) { const a = this.ft.reduce((x, y) => x + y, 0) / this.ft.length; this.ft = []; if (a > 14 && this.q > 0.4) { this.q *= 0.65; this.P = null; } }
    if (this.still) setTimeout(() => this.kick(), 1000); else this.kick();
  },
  draw(t, cv) {
    const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.globalCompositeOperation = "lighter";
    const e = this.eff, dz = this.dz;
    const cfg = [{ c1: "#22d3ee", c2: "#cffafe", spd: 0.35 }, { c1: "#34f5a0", c2: "#fde68a", spd: 0.9 }, { c1: dz ? "#fb7185" : "#67e8f9", c2: dz ? "#fecaca" : "#e0fbff", spd: 0.3 },
      { c1: dz ? "#fb923c" : "#fbbf24", c2: "#fff1c2", spd: 0 }, { c1: "#ff3b5c", c2: "#fb923c", spd: 0.12 }][e];
    const dt = this.tl ? Math.min(0.05, t - this.tl) : 0.016; this.tl = t;
    if (this.still) { /* hilna kam: sirf rang */ }
    else if (e === 3) { const d = ((Math.PI / 2 - this.yaw) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI; this.yaw += d * Math.min(1, dt * 3); }
    else this.yaw += cfg.spd * dt;
    const lv = Math.min(1, (typeof HUD !== "undefined" ? HUD.level : 0) * 3.5);
    const cyw = Math.cos(this.yaw), syw = Math.sin(this.yaw), cp = Math.cos(0.14), sp = Math.sin(0.14);
    const k = Math.min(W, H) / 470, cx = W / 2, cy = H * 0.44, D = 720, R = 150;
    const sA = this.sprite(cfg.c1), sB = this.sprite(cfg.c2), scanY = Math.sin(t * 1.8) * R * 1.05;
    const con = e === 4 ? 0.965 + Math.sin(t * 1.4) * 0.01 : 1;
    for (const p of this.P) {
      let x = p.x, y = p.y, z = p.z;
      if (p.free) { const f = ((t * 0.08 * (0.5 + p.sp)) + p.sp) % 1, m = (e === 4 ? 10 : 30) * (p.loose ? 1 : 0.6) * f; x += p.nx * m; y += (p.ny + 0.4) * m; z += p.nz * m; }
      if (e === 2) { const w = Math.sin(t * 11 - y * 0.06 + p.ph * 0.3) * (0.35 + 0.65 * Math.max(lv, 0.25 + 0.25 * Math.sin(t * 3.1))), a = 5 * w * (p.fade !== undefined ? 0.4 : 1); x += p.nx * a; y += p.ny * a; z += p.nz * a; }
      let lo = 0;
      if (e === 1 && p.sp < 0.12 && !p.loose) { lo = (t * 0.7 + p.ph) % 1; const m = 70 * lo; x += p.nx * m; y += p.ny * m + 20 * lo; z += p.nz * m; }
      x *= con; y *= con; z *= con;
      const xr = x * cyw + z * syw, zr = -x * syw + z * cyw, yr = y * cp - zr * sp, zr2 = y * sp + zr * cp;
      const s = D / (D - zr2 * k), X = cx + xr * k * s, Y = cy - yr * k * s;
      let dep = (zr2 + R * 1.4) / (R * 2.8); dep = dep < 0 ? 0 : dep > 1 ? 1 : dep;
      let al = (0.18 + 0.82 * dep) * (0.65 + 0.35 * Math.sin(t * 2 + p.ph));
      if (p.fade !== undefined) al *= 1 - p.fade * 0.85;
      if (p.back) al *= 1 - 0.4 * p.back;
      if (e === 4) al *= 0.75 + 0.25 * Math.sin(t * 1.4);
      if (lo) al *= 1 - lo;
      let spr = p.sp < 0.18 ? sB : sA, size = (2.2 + 2.6 * p.sz) * (0.6 + 0.6 * dep) * k * s;
      if (e === 3 && Math.abs(y - scanY) < 7) { spr = sB; al = Math.min(1, al * 2.2); size *= 1.6; }
      g.globalAlpha = al; g.drawImage(spr, X - size / 2, Y - size / 2, size, size);
    }
    if (e === 3) {
      for (let i = 0; i < 40; i++) {
        const f = ((t * 0.6) + i / 40) % 1, X = cx + (R * 0.85 * k) + f * (W / 2), Y = cy + Math.sin(i * 1.7) * f * 60 * k, size = (3 + 3 * (1 - f)) * k;
        g.globalAlpha = 0.8 * (1 - f); g.drawImage(sB, X - size / 2, Y - size / 2, size, size);
      }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  },
};
PART.kick();
WIDE.addEventListener ? WIDE.addEventListener("change", () => { PART.P = null; ccRender(); }) : null;

setInterval(() => { if (S.tab === "live" || WIDE.matches) renderLive(); }, 15000); // "kitni der pehle" taaza rakho
if ("serviceWorker" in navigator && !isAndroid) navigator.serviceWorker.register("/sw.js").catch(() => {});
start();
}
