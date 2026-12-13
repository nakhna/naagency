// Naina Admin panel — Version 30
// Ek jagah se sab: clients banana (naam, email = username, mobile), password banana/dikhana,
// har client ke features ke tick, client band/chalu. Paisa/keemat ka hissa yahan nahi.
{
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k) { try { return localStorage.getItem(k) || ""; } catch { return ""; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
};
const A = { tok: store.get("naAdminTok"), features: [], clients: [], open: null };
const VIEWS = ["vSetup", "vLogin", "vForgot", "vPw", "vMain"];
function show(v) { for (const x of VIEWS) $(x).hidden = x !== v; const inMain = v === "vMain" || v === "vPw"; $("btnOut").hidden = !inMain; $("btnPw").hidden = v !== "vMain"; }
let toastT;
function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 2600); }
function msg(id, text, ok) { const el = $(id); el.textContent = text || ""; el.className = "msg " + (ok ? "okc" : "err"); }

async function api(op, data = {}) {
  let r;
  try {
    r = await fetch("/api/admin", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + A.tok }, body: JSON.stringify({ op, ...data }) });
  } catch { return { ok: false, error: "Internet / server se judaav nahi hua" }; }
  let j = {}; try { j = await r.json(); } catch { /* */ }
  if (r.status === 401 && j.error === "login") { A.tok = ""; store.del("naAdminTok"); show("vLogin"); return { ok: false, error: "Dobara login karo" }; }
  return j;
}

async function boot() {
  const st = await api("state");
  if (!st.ok) { show("vLogin"); msg("liMsg", st.error || "Server se judaav nahi hua"); return; }
  if (!st.setup) { show("vSetup"); return; }
  if (!A.tok) { show("vLogin"); $("liEmail").value = st.email || ""; return; }
  await loadMain();
}
async function loadMain() {
  const [f, l] = await Promise.all([api("features"), api("list")]);
  if (!l.ok) { if (!$("vLogin").hidden) return; show("vLogin"); return; }
  A.features = f.features || []; A.clients = l.clients || [];
  nhInfo(); // v56
  gqInfo(); // v73
  show("vMain"); renderList();
  const cur = $("qaClient").value;
  $("qaClient").innerHTML = '<option value="">Saare clients</option>' + A.clients.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
  $("qaClient").value = cur;
}

// ---------- Setup / login ----------
$("suGo").onclick = async () => {
  if ($("suPass").value !== $("suPass2").value) { msg("suMsg", "Dono password ek jaise nahi"); return; }
  $("suGo").disabled = true;
  const r = await api("setup", { hub: $("suHub").value.trim(), email: $("suEmail").value.trim(), password: $("suPass").value });
  $("suGo").disabled = false;
  if (!r.ok) { msg("suMsg", r.error); return; }
  A.tok = r.token; store.set("naAdminTok", r.token); toast("Admin ban gaya ✓"); await loadMain();
};
$("liGo").onclick = async () => {
  $("liGo").disabled = true;
  const r = await api("login", { email: $("liEmail").value.trim(), password: $("liPass").value });
  $("liGo").disabled = false;
  if (!r.ok) { msg("liMsg", r.error); return; }
  A.tok = r.token; store.set("naAdminTok", r.token); $("liPass").value = ""; msg("liMsg", ""); await loadMain();
};
$("liPass").onkeydown = (e) => { if (e.key === "Enter") $("liGo").click(); };

// ---------- Password bhool gaye: admin email par OTP ----------
$("liForgot").onclick = () => { show("vForgot"); $("fgStep2").hidden = true; msg("fgMsg", ""); };
$("fgBack").onclick = () => show("vLogin");
$("fgSend").onclick = async () => {
  $("fgSend").disabled = true;
  const r = await api("forgot");
  $("fgSend").disabled = false;
  if (!r.ok) { msg("fgMsg", r.error); return; }
  msg("fgMsg", `OTP bhej diya: ${r.to} — 10 minute tak chalega`, true);
  $("fgSend").textContent = "OTP dobara bhejo"; $("fgStep2").hidden = false; $("fgOtp").focus();
};
$("fgGo").onclick = async () => {
  if ($("fgPass").value !== $("fgPass2").value) { msg("fgMsg", "Dono password ek jaise nahi"); return; }
  $("fgGo").disabled = true;
  const r = await api("reset_otp", { otp: $("fgOtp").value.trim(), password: $("fgPass").value });
  $("fgGo").disabled = false;
  if (!r.ok) { msg("fgMsg", r.error); return; }
  $("fgOtp").value = $("fgPass").value = $("fgPass2").value = "";
  A.tok = r.token; store.set("naAdminTok", r.token); toast("Password badal gaya ✓"); await loadMain();
};
$("btnOut").onclick = async () => { await api("logout"); A.tok = ""; store.del("naAdminTok"); show("vLogin"); };
$("btnPw").onclick = () => { show("vPw"); msg("pwMsg", ""); };
$("pwCancel").onclick = () => show("vMain");
$("pwGo").onclick = async () => {
  const r = await api("password", { old: $("pwOld").value, new: $("pwNew").value });
  if (!r.ok) { msg("pwMsg", r.error); return; }
  $("pwOld").value = $("pwNew").value = "";
  A.tok = ""; store.del("naAdminTok"); show("vLogin"); msg("liMsg", "Password badal gaya — naye password se login karo", true);
};

// ---------- Username + password dikhana (Copy / WhatsApp) ----------
function credsHtml(c, password) {
  const text = `Naina app login\nUsername: ${c.email}\nPassword: ${password}\n— N.A. Agency`;
  const num = (c.mobile || "").replace(/\D/g, "");
  const wa = "https://wa.me/" + (num.length === 10 ? "91" + num : num) + "?text=" + encodeURIComponent(text);
  return `<div class="creds"><div>Username: <code>${esc(c.email)}</code></div><div>Password: <code>${esc(password)}</code></div>
    <div class="row"><button data-copy="${esc(text)}">Copy</button><a href="${esc(wa)}" target="_blank" rel="noopener"><button>WhatsApp par bhejo</button></a></div>
    <p class="muted small">Yeh password abhi copy kar lo — dobara nahi dikhega (bhool jaaye to "Naya password banao").</p></div>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]"); if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); toast("Copy ho gaya"); } catch { toast("Copy nahi hua — haath se likh lo"); }
});

// ---------- Naya client ----------
$("ncGo").onclick = async () => {
  $("ncGo").disabled = true; $("ncCreds").innerHTML = "";
  const r = await api("create", { name: $("ncName").value.trim(), email: $("ncEmail").value.trim(), mobile: $("ncMobile").value.trim(), hub: $("ncHub").value.trim(), gkey: $("ncGkey").value.trim(), qkey: $("ncQkey").value.trim() });
  $("ncGo").disabled = false;
  if (!r.ok) { msg("ncMsg", r.error); return; }
  msg("ncMsg", `${r.client.name} ban gaya ✓ — saare features par tick laga hai; neeche list mein click karke badal sakte ho.`, true);
  $("ncCreds").innerHTML = credsHtml(r.client, r.password);
  $("ncName").value = $("ncEmail").value = $("ncMobile").value = $("ncHub").value = $("ncGkey").value = $("ncQkey").value = "";
  A.clients.unshift(r.client); renderList();
};

// ---------- Clients ki list ----------
const ago = (ms) => { if (!ms) return "abhi tak login nahi"; const s = Math.floor((Date.now() - ms) / 1000); return s < 3600 ? "aakhri baar: kuch der pehle" : s < 86400 ? `aakhri baar: ${Math.floor(s / 3600)} ghante pehle` : `aakhri baar: ${Math.floor(s / 86400)} din pehle`; };
function renderList() {
  $("cCount").textContent = `(${A.clients.length})`;
  $("cList").innerHTML = A.clients.map((c) => {
    const on = Object.values(c.features).filter(Boolean).length;
    return `<li data-id="${esc(c.id)}"><div class="grow"><div class="nm">${esc(c.name)}</div><div class="sub">${esc(c.email)}${c.mobile ? " · " + esc(c.mobile) : ""} · ${on}/${A.features.length} features · ${esc(ago(c.lastSeen))}</div></div>
      <span class="chip ${c.active ? "on" : "off"}">${c.active ? "Chalu" : "Band"}</span></li>`;
  }).join("") || '<li class="muted small" style="cursor:default">Abhi koi client nahi — upar se banao.</li>';
}
$("cList").onclick = (e) => { const li = e.target.closest("li[data-id]"); if (li) openClient(li.dataset.id); };

// ---------- Ek client ----------
function openClient(id) {
  const c = A.clients.find((x) => x.id === id); if (!c) return;
  A.open = c; $("vClient").hidden = false;
  $("cdTitle").textContent = c.name;
  $("cdName").value = c.name; $("cdEmail").value = c.email; $("cdMobile").value = c.mobile; $("cdGkey").value = c.gkey || "";
  $("cdQkey").value = ""; $("cdQdel").checked = false; $("cdQdelRow").hidden = !c.qset; // v74: poori chaabi kabhi page par nahi aati
  $("cdQinfo").textContent = c.qset ? `Is client ki apni Groq chaabi lagi hai (…${c.qtail}). Nayi chipkaoge to badal jaayegi.` : "Is client ki apni Groq chaabi nahi — Backup AI (Groq) wali chalegi.";
  $("cdState").textContent = c.active ? "Chalu" : "Band"; $("cdState").className = "chip " + (c.active ? "on" : "off");
  $("cdActive").textContent = c.active ? "Band karo" : "Chalu karo"; $("cdActive").className = c.active ? "bad" : "ok";
  $("cdInfo").textContent = `Bana: ${new Date(c.created).toLocaleDateString("en-IN")} · ${ago(c.lastSeen)}${c.linkedOld ? " · purane Hub Code se juda" : ""}`;
  const groups = [];
  for (const f of A.features) { let g = groups.find((x) => x.name === f.group); if (!g) groups.push(g = { name: f.group, items: [] }); g.items.push(f); }
  $("cdFeats").innerHTML = groups.map((g) => `<h3>${esc(g.name)}</h3>` + g.items.map((f) => `<label class="chk"><input type="checkbox" data-f="${esc(f.key)}" ${c.features[f.key] !== false ? "checked" : ""}> ${esc(f.label)}</label>`).join("")).join("");
  msg("cdMsg", ""); $("cdCreds").innerHTML = "";
  $("vClient").scrollIntoView({ behavior: "smooth", block: "start" });
}
$("cdClose").onclick = () => { $("vClient").hidden = true; A.open = null; };
$("cdAll").onclick = () => { for (const i of $("cdFeats").querySelectorAll("input")) i.checked = true; };
$("cdNone").onclick = () => { for (const i of $("cdFeats").querySelectorAll("input")) i.checked = false; };
function replace(c) { const i = A.clients.findIndex((x) => x.id === c.id); if (i >= 0) A.clients[i] = c; renderList(); }
$("cdSave").onclick = async () => {
  const c = A.open; if (!c) return;
  const features = {};
  for (const i of $("cdFeats").querySelectorAll("input")) features[i.dataset.f] = i.checked;
  $("cdSave").disabled = true;
  const r = await api("update", { id: c.id, name: $("cdName").value.trim(), email: $("cdEmail").value.trim(), mobile: $("cdMobile").value.trim(), features, gkey: $("cdGkey").value.trim(), ...qkeyField() });
  $("cdSave").disabled = false;
  if (!r.ok) { msg("cdMsg", r.error); return; }
  replace(r.client); openClient(r.client.id); msg("cdMsg", "Save ho gaya ✓ — client ke app mein turant badal jaayega", true);
};
// v74: Groq chaabi — khaali = jaisi thi; nayi = badlo; "hatao" tick = hatao
function qkeyField() {
  if ($("cdQdel").checked) return { qkey: "" };
  const k = $("cdQkey").value.trim();
  return k ? { qkey: k } : {};
}
$("cdReset").onclick = async () => {
  const c = A.open; if (!c) return;
  if (!confirm(`${c.name} ka naya password banana hai? Purana password kaam nahi karega (jo device pehle se login hain, woh chalte rahenge).`)) return;
  const r = await api("reset", { id: c.id });
  if (!r.ok) { msg("cdMsg", r.error); return; }
  msg("cdMsg", "Naya password ban gaya ✓", true);
  $("cdCreds").innerHTML = credsHtml({ email: $("cdEmail").value.trim() || c.email, mobile: c.mobile }, r.password);
};
$("cdActive").onclick = async () => {
  const c = A.open; if (!c) return;
  if (c.active && !confirm(`${c.name} ko band karna hai? Uske saare phone/laptop aur Reporter turant band ho jaayenge (data rahega, "Chalu karo" se wapas).`)) return;
  const r = await api("active", { id: c.id, active: !c.active });
  if (!r.ok) { msg("cdMsg", r.error); return; }
  replace(r.client); openClient(r.client.id); msg("cdMsg", r.client.active ? "Chalu ho gaya ✓" : "Band ho gaya", true);
};

// ---------- Seekhne ke liye sawal (clients ki baat-cheet se) ----------
const QA = { items: [], sel: new Set() };
$("qaLoad").onclick = async () => {
  $("qaLoad").disabled = true; $("qaStats").textContent = "Sawal jama ho rahe hain…"; $("qaList").innerHTML = "";
  const r = await api("qa", { id: $("qaClient").value });
  $("qaLoad").disabled = false;
  if (!r.ok) { $("qaStats").textContent = r.error || "Nahi mila"; return; }
  const st = r.stats || {};
  $("qaStats").textContent = `Kul sawal: ${st.sawal || 0} · anokhe: ${st.anokhe || 0} · Naina atki: ${st.atki || 0} (EA wale ${st.atkiEa || 0}) · EA ke sawal: ${st.ea || 0} · privacy khatra: ${st.khatra || 0} · gopniya poochhe (text nahi rakha): ${st.gopniya || 0}`;
  QA.items = r.items || []; QA.sel.clear(); renderQA();
};
$("qaType").onchange = () => { QA.sel.clear(); renderQA(); };
function renderQA() {
  const t = $("qaType").value;
  const ok = (it) => !t ? true : t === "khatra" ? it.tags.includes("khatra") : t === "atkiEa" ? it.tags.includes("atki") && it.tags.includes("ea")
    : t === "atki" ? it.tags.includes("atki") : t === "ea" ? it.tags.includes("ea") : !it.tags.some((x) => ["khatra", "atki", "ea"].includes(x));
  const chip = { khatra: '<span class="chip k">⚠ privacy khatra</span>', atki: '<span class="chip a">Naina atki</span>', ea: '<span class="chip e">EA</span>', plan: '<span class="chip">plan mein nahi</span>', gopniya: '<span class="chip">gopniya</span>' };
  const list = QA.items.filter(ok);
  QA.shown = list;
  $("qaBar").hidden = !QA.items.length;
  $("qaAll").checked = list.length > 0 && list.every((it) => QA.sel.has(it.key));
  $("qaDelSel").disabled = !QA.sel.size;
  $("qaDelSel").textContent = "🗑 Chune hue hatao" + (QA.sel.size ? ` (${QA.sel.size})` : "");
  $("qaList").innerHTML = list.map((it) => `<li class="p${it.priority}">
    <input type="checkbox" class="qa-ck" data-k="${esc(it.key)}"${QA.sel.has(it.key) ? " checked" : ""} aria-label="Chuno">
    <button class="qa-del" data-k="${esc(it.key)}" title="Ye sawal hatao" aria-label="Ye sawal hatao">🗑</button>
    <div class="qh">${it.tags.map((x) => chip[x] || "").join("")}<span class="muted small">${esc(it.clients.join(", "))} · ${new Date(it.ts * 1000).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · ${esc(it.mode)}${it.count > 1 ? ` · ${it.count} baar poochha` : ""}</span></div>
    <div class="qq">${esc(it.q)}</div>
    ${it.why && it.why.length ? `<div class="muted small">Kyun: ${esc(it.why.join("; "))}</div>` : ""}
    ${it.a ? `<details><summary class="muted small">Naina ka jawab</summary><div class="qa-a">${esc(it.a)}</div></details>` : '<div class="muted small">Jawab nahi aaya</div>'}
  </li>`).join("") || '<li class="muted small">Is chhanni mein koi sawal nahi.</li>';
}

// v55: sawal hatana — sirf is list se (client ki apni baat-cheet jaisi thi waisi rehti hai)
async function qaHide(items) {
  const refs = items.flatMap((it) => it.refs || []);
  if (!refs.length) return;
  $("qaMsg").textContent = "Hata raha hoon…";
  const r = await api("qa_hide", { refs });
  if (!r.ok) { $("qaMsg").textContent = r.error || "Nahi hua"; return; }
  const gone = new Set(items.map((it) => it.key));
  QA.items = QA.items.filter((it) => !gone.has(it.key)); for (const k of gone) QA.sel.delete(k);
  $("qaMsg").textContent = `${items.length} sawal hataye ✓`;
  renderQA();
}
$("qaList").onclick = (e) => {
  const ck = e.target.closest(".qa-ck");
  if (ck) { if (ck.checked) QA.sel.add(ck.dataset.k); else QA.sel.delete(ck.dataset.k); renderQA(); return; }
  const del = e.target.closest(".qa-del"); if (!del) return;
  const it = QA.items.find((x) => x.key === del.dataset.k); if (!it) return;
  if (!confirm(`Ye sawal list se hatana hai?\n\n"${it.q.slice(0, 120)}"${it.count > 1 ? `\n\n(${it.count} baar poochha gaya — sab hatenge)` : ""}`)) return;
  qaHide([it]);
};
$("qaAll").onchange = () => {
  for (const it of QA.shown || []) { if ($("qaAll").checked) QA.sel.add(it.key); else QA.sel.delete(it.key); }
  renderQA();
};
$("qaDelSel").onclick = () => {
  const items = QA.items.filter((it) => QA.sel.has(it.key)); if (!items.length) return;
  if (!confirm(`${items.length} chune hue sawal list se hatane hain?`)) return;
  qaHide(items);
};
$("qaClear").onclick = async () => {
  const who = $("qaClient").value ? $("qaClient").selectedOptions[0].textContent : "saare clients";
  if (!confirm(`${who} ke ab tak ke SAARE sawal list se hata dein?\n\nIske baad jo naye sawal poochhe jaayenge sirf wahi dikhenge. Wapas nahi aayenge.`)) return;
  $("qaMsg").textContent = "Saaf kar raha hoon…";
  const r = await api("qa_hide", { all: true, id: $("qaClient").value });
  if (!r.ok) { $("qaMsg").textContent = r.error || "Nahi hua"; return; }
  QA.items = []; QA.sel.clear(); renderQA();
  $("qaBar").hidden = false; $("qaMsg").textContent = "Sab saaf ✓"; $("qaStats").textContent = "";
};

// v56: News ka itihaas — MT5 script se bani file
async function nhInfo() {
  const r = await api("news_info");
  if (r.ok) $("nhMsg").textContent = r.ts ? `Abhi ${r.rows} news ka hisaab hai (daala: ${new Date(r.ts).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}).` : "Abhi koi file nahi daali.";
}
$("nhUp").onclick = async () => {
  const f = $("nhFile").files && $("nhFile").files[0];
  if (!f) { $("nhMsg").textContent = "Pehle file chuno"; return; }
  if (f.size > 25 * 1024 * 1024) { $("nhMsg").textContent = "File bahut badi hai"; return; }
  $("nhUp").disabled = true; $("nhMsg").textContent = "Daal raha hoon…";
  const text = await f.text();
  const r = await api("news_upload", { text });
  $("nhUp").disabled = false;
  $("nhMsg").textContent = r.ok ? `Ho gaya ✓ ${r.rows} news (${r.from} se ${r.to} tak). Naina ab inka hisaab batayegi.` : (r.error || "Nahi hua");
};

// v73: Backup AI (Groq) — chaabi sirf server par; yahan sirf aakhri 4 akshar dikhte hain
async function gqInfo() {
  const r = await api("groq_get");
  if (!r.ok) return;
  $("gqModel").value = r.model || "";
  $("gqMsg").textContent = r.set ? `Chaabi lagi hai (…${r.tail}). Gemini ruke to Groq jawab dega.` : "Abhi koi chaabi nahi — Gemini ruke to Workers AI jawab deta hai.";
}
$("gqSave").onclick = async () => {
  const key = $("gqKey").value.trim();
  if (!key && !confirm("Chaabi khaali hai — Groq backup band kar dein?")) return;
  $("gqSave").disabled = true; $("gqMsg").textContent = "Laga raha hoon…";
  const r = await api("groq_set", { key, model: $("gqModel").value.trim() });
  $("gqSave").disabled = false; $("gqKey").value = "";
  $("gqMsg").textContent = r.ok ? (r.set ? `Ho gaya ✓ Chaabi lagi (…${r.tail}), ${r.pushed} client tak pahunchi.` : "Groq backup band ✓") : (r.error || "Nahi hua");
};

boot();
}
