// PPLE Monitor app — Version 1
// Ek hi page: browser, Windows (Edge app) aur Android app (WebView) teeno mein chalta hai.
// Android app mein awaaz aur notification Android khud deta hai (screen band ho tab bhi);
// browser/Windows mein yahi page bolta hai (page khula hona chahiye).
{
const APP_VERSION = 1;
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
  renderMode();
  connect();
  if (!isAndroid && S.mode === "voice") $("unlock").hidden = false;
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
      S.settings = m.settings; S.alerts = m.alerts; S.days = m.days; S.docs = m.docs; S.chat = m.chat; S.ai = m.ai || {};
      renderAll(); break;
    case "account": S.accounts.set(m.account.id, m.account); renderLive(); renderAccSelects(); break;
    case "alert":
      S.alerts.unshift(m.alert); if (S.alerts.length > 300) S.alerts.length = 300;
      renderAlerts(); announce(m.alert); break;
    case "settings": S.settings = m.settings; renderSettings(); renderLive(); break;
    case "docs": S.docs = m.docs; renderDocs(); break;
    case "summary": if (!S.days.includes(m.day)) { S.days.unshift(m.day); renderDays(); } break;
    case "report": renderReport(m.day, m.items); break;
    case "trades": renderTrades(m.day, m.rows); break;
    case "chat": S.chat.push(m); renderChat(); break;
    case "chat_cleared": S.chat = []; renderChat(); break;
    case "thinking": $("thinking").hidden = !m.on; break;
  }
}

// ---------- Alert: awaaz / notification (browser aur Windows) ----------
function announce(a) {
  if (isAndroid) return; // Android app khud bolta hai
  if (S.mode === "voice") speak(a.text);
  if (document.hidden && "Notification" in window && Notification.permission === "granted") {
    try { new Notification("PPLE Monitor", { body: a.text, tag: "a" + a.id, silent: S.mode === "voice" }); } catch { /* */ }
  }
}
function loadVoices() {
  if (!("speechSynthesis" in window)) return;
  S.voices = speechSynthesis.getVoices();
  const hi = S.voices.filter((v) => /^hi/i.test(v.lang));
  const inEn = S.voices.filter((v) => /-IN$/i.test(v.lang.replace("_", "-")) && !/^hi/i.test(v.lang));
  const list = [...hi, ...inEn];
  const saved = store.get("voice", "");
  $("voiceSel").innerHTML = list.length ? list.map((v) => `<option value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})</option>`).join("") : '<option value="">Koi Hindi awaaz nahi</option>';
  if (saved && list.some((v) => v.name === saved)) $("voiceSel").value = saved;
  $("noHindi").hidden = hi.length > 0 || S.voices.length === 0;
}
if ("speechSynthesis" in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; setTimeout(loadVoices, 900); }
function speak(text) {
  if (!("speechSynthesis" in window) || !S.voiceUnlocked) return;
  const u = new SpeechSynthesisUtterance(text);
  const v = S.voices.find((x) => x.name === $("voiceSel").value);
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "hi-IN";
  u.rate = Number(store.get("rate", "1"));
  try { speechSynthesis.speak(u); } catch { /* */ }
}
$("unlockBtn").onclick = () => {
  S.voiceUnlocked = true; $("unlock").hidden = true;
  speak("आवाज़ चालू हो गई");
  if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
};
$("voiceSel").onchange = () => store.set("voice", $("voiceSel").value);
$("rate").value = store.get("rate", "1"); $("rateV").textContent = Number($("rate").value).toFixed(1);
$("rate").oninput = () => { store.set("rate", $("rate").value); $("rateV").textContent = Number($("rate").value).toFixed(1); };
$("testVoice").onclick = () => {
  if (isAndroid) { safe(() => bridge.testVoice("Sell S3 लग गई, floating अभी minus 85 dollar है।")); return; }
  S.voiceUnlocked = true; $("unlock").hidden = true; speak("Sell S3 लग गई, floating अभी minus 85 dollar है।");
};

// ---------- Mode: Awaaz + notification / Sirf notification ----------
function setMode(m) {
  S.mode = m;
  if (isAndroid) safe(() => bridge.setMode(m)); else store.set("mode", m);
  if (m !== "voice" && "speechSynthesis" in window) speechSynthesis.cancel();
  if (!isAndroid) $("unlock").hidden = !(m === "voice" && !S.voiceUnlocked);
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
document.querySelector(".tabs").onclick = (e) => {
  const b = e.target.closest("button"); if (!b) return;
  S.tab = b.dataset.tab;
  for (const x of document.querySelectorAll(".tabs button")) x.classList.toggle("on", x === b);
  for (const s of document.querySelectorAll(".tab")) s.hidden = s.id !== "tab-" + S.tab;
  if (S.tab === "report") requestReport();
  if (S.tab === "chat") setTimeout(() => window.scrollTo(0, document.body.scrollHeight), 50);
};

// ---------- Render ----------
function renderAll() { renderAccSelects(); renderLive(); renderAlerts(); renderDays(); renderChat(); renderSettings(); renderDocs(); }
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
  const ai = S.ai || {};
  $("aiInfo").textContent = ai.gemini ? "AI: Gemini (free khatam hone par Workers AI)" : ai.workers ? "AI: Workers AI (Gemini key nahi lagi)" : "";
  $("msgs").innerHTML = S.chat.map((m, i) => {
    const parts = String(m.text).split(/```(?:set|ini)?\n?([\s\S]*?)```/g);
    const body = parts.map((p, j) => j % 2 ? `<pre>${esc(p.trim())}</pre><div class="setbtns"><button data-copyset="${i}:${j}">Copy</button><button data-saveset="${i}:${j}">.set file save karo</button></div>` : esc(p)).join("");
    const meta = m.role === "assistant" && m.model ? `<div class="meta">${esc(m.model)}${m.note ? " · " + esc(m.note) : ""}</div>` : "";
    return `<div class="msg ${m.role === "user" ? "user" : "assistant"}">${body}${meta}</div>`;
  }).join("") || '<p class="muted">Kuch bhi poochho — jaise "aaj ka hisaab batao", "kal floating kab sabse zyada tha?", ya "floating −200 se kam rakhne wali set file bana do".</p>';
  if (S.tab === "chat") window.scrollTo(0, document.body.scrollHeight);
}
function setBlock(ref) {
  const [i, j] = ref.split(":").map(Number);
  const parts = String(S.chat[i]?.text || "").split(/```(?:set|ini)?\n?([\s\S]*?)```/g);
  return (parts[j] || "").trim();
}
$("msgs").onclick = async (e) => {
  const c = e.target.closest("[data-copyset]"), sv = e.target.closest("[data-saveset]");
  if (c) { try { await navigator.clipboard.writeText(setBlock(c.dataset.copyset)); toast("Copy ho gaya"); } catch { toast("Copy nahi hua"); } }
  if (sv) saveFile(`PPLE_Monitor_${new Date().toISOString().slice(0, 10)}.set`, setBlock(sv.dataset.saveset));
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

// Bol kar poochhna
let rec = null;
$("micBtn").onclick = () => {
  if (isAndroid) { safe(() => bridge.startListening()); return; }
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) { toast("Is browser mein bol kar poochhna nahi chalta — Chrome/Edge use karo"); return; }
  if (rec) { rec.stop(); return; }
  rec = new R(); rec.lang = "hi-IN"; rec.interimResults = false;
  $("micBtn").classList.add("rec");
  rec.onresult = (ev) => { $("chatIn").value = ev.results[0][0].transcript; $("chatForm").requestSubmit(); };
  rec.onend = () => { $("micBtn").classList.remove("rec"); rec = null; };
  rec.onerror = () => toast("Awaaz samajh nahi aayi, phir bolo");
  rec.start();
};
window.onAndroidSpeech = (text) => { if (text) { $("chatIn").value = text; $("chatForm").requestSubmit(); } };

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

setInterval(() => { if (S.tab === "live") renderLive(); }, 15000); // "kitni der pehle" taaza rakho
if ("serviceWorker" in navigator && !isAndroid) navigator.serviceWorker.register("/sw.js").catch(() => {});
start();
}
