// Naina — Admin register (Version 32, v74: har client ki apni Groq chaabi bhi; v73: Groq backup ki chaabi)
// Ek hi jagah: admin ka login, saare clients (naam, email = username, mobile, password, features ke tick),
// aur login ke "token" (ek lambi gupt chaabi jo app/Reporter ek baar login ke baad yaad rakhta hai).
// Client ko kabhi Hub Code ya server nahi dikhta — hub andar hi andar client se juda rehta hai.

import { DurableObject } from "cloudflare:workers";
import { routeAgentRequest } from "agents";
import { normQ, type QaItem } from "./qa";
import { cleanUpload } from "./newshist";

/** Features ki poori list — admin panel mein har ek ka tick. Naya client = sab par tick. */
export const FEATURES: Array<{ key: string; group: string; label: string }> = [
  { key: "live", group: "Screens", label: "Live accounts (floating, equity, khuli trades)" },
  { key: "alertlist", group: "Screens", label: "Alerts ki list" },
  { key: "report", group: "Screens", label: "Roz ki report (din ka saar)" },
  { key: "trades", group: "Screens", label: "Trades ki list" },
  { key: "s_stopout", group: "Screens", label: "Stop-out tak doori (Live kaard par)" },
  { key: "s_health", group: "Screens", label: "Account ki sehat ka number (0–100)" },
  { key: "r_setdiff", group: "Screens", label: "Settings ka farq (ek hi EA alag accounts par)" },
  { key: "a_open", group: "Alerts", label: "Trade lagi" },
  { key: "a_close", group: "Alerts", label: "Trade kati (partial close bhi)" },
  { key: "a_cycle", group: "Alerts", label: "Cycle band hui (step, samay, sabse bada lot, munafa)" },
  { key: "a_error", group: "Alerts", label: "Error" },
  { key: "a_float", group: "Alerts", label: "Floating had paar" },
  { key: "a_mt5", group: "Alerts", label: "MT5 band / data ruka / connection / AutoTrading" },
  { key: "a_keyword", group: "Alerts", label: "Log mein khaas shabd" },
  { key: "a_stopout", group: "Alerts", label: "Stop-out paas aane par" },
  { key: "a_news", group: "Alerts", label: "Badi news se pehle khuli trades ka khatra" },
  { key: "a_eaunusual", group: "Alerts", label: "EA ka anokha bartaav (step / time / chup)" },
  { key: "a_setdiff", group: "Alerts", label: "Settings mein farq milne par" },
  { key: "a_health", group: "Alerts", label: "Sehat laal (40 se neeche) hone par" },
  { key: "a_voice", group: "Alerts", label: "Alert awaaz mein bolna" },
  { key: "n_voice", group: "Naina", label: "Naina se awaaz mein baat" },
  { key: "n_text", group: "Naina", label: "Naina se likh kar baat" },
  { key: "n_wake", group: "Naina", label: "\"Naina\" naam se bulana" },
  { key: "n_welcome", group: "Naina", label: "App khulne par swagat" },
  { key: "n_voiceid", group: "Naina", label: "Awaaz pehchaan aur awaaz-lock" },
  { key: "n_faceid", group: "Naina", label: "Chehre se pehchaan (camera se — saamne kaun hai)" },
  { key: "n_notes", group: "Naina", label: "Baatein yaad rakhna (har insaan ki apni; 1 hafte baad apne aap mit)" },
  { key: "k_allnews", group: "Naina", label: "Saari news (economics, GDP, Indian business) — ek baar laakar, har baar nayi" },
  { key: "n_auto", group: "Naina", label: "Auto mode — Naina ka apna dimaag (aam sawal bina Gemini; default chalu)" },
  { key: "n_gemini", group: "Naina", label: "Gemini istemaal — band karo to is client ka koi kaam Gemini tak nahi jaata (sirf Naina ka apna dimaag + phone ki awaaz; default chalu)" },
  { key: "n_autovoice", group: "Naina", label: "Auto voice — awaaz bhi Naina ke apne dimaag se (phone ki awaaz; Gemini Live nahi; default band)" },
  { key: "n_piper", group: "Naina", label: "Laptop ki apni awaaz (Piper) — Naina ka jawab isi laptop par ladki ki awaaz mein bole (Hindi/English apne aap, baaki bhashayein settings se); band = Gemini/device ki awaaz" },
  { key: "n_laptop", group: "Naina", label: "Laptop ka dimaag (Ollama) — data ke seedhe sawal client ke laptop par (v68: pehle se chalu; jis laptop par Ollama nahi wahan apne aap Gemini)" },
  { key: "n_morning", group: "Naina", label: "Subah ki baat (din mein pehli baar app khulne par)" },
  { key: "k_brief", group: "Khabrein", label: "Subah ki headlines" },
  { key: "k_breaking", group: "Khabrein", label: "Din ki badi khabar" },
  { key: "k_calendar", group: "Khabrein", label: "Economic calendar ke aankde" },
  { key: "k_search", group: "Khabrein", label: "Koi bhi khabar dhundh kar batana" },
  { key: "h_setfile", group: "Madad", label: ".set file banana" },
  { key: "h_setcheck", group: "Madad", label: ".set file ki jaanch" },
  { key: "h_docs", group: "Madad", label: "Strategy files daalna (SSD / guide)" },
  { key: "h_doctor", group: "Madad", label: "Setting doctor — EA ki setting samajh kar behtar karne ki salah + bachne ki doori" },
  { key: "h_events", group: "Madad", label: "EA khud bataye — EA ki apni ghatnayein (kyun kaati, kyun nahi chala) pakki" },
  { key: "h_csv", group: "Madad", label: "EA ki apni diary (CSV) padhna — kisne kaati, kab kya ON/OFF; Naina wajah batati hai" },
  { key: "h_story", group: "Madad", label: "Account ki poori kahani — judte hi purana hisaab (deposit, khaali din, kab se munafa)" },
  { key: "k_newshist", group: "Khabrein", label: "News ka itihaas — badi news par kitna hil sakta hai, aankda aate hi kidhar" },
];
export const FEATURE_KEYS = FEATURES.map((f) => f.key);
/** Ye features apne aap chalu NAHI hote — admin tick lagaye tabhi (jinse kisi ki abhi wali aadat achanak badle) */
export const DEFAULT_OFF = new Set<string>(["n_autovoice"]); // v68: n_laptop ab pehle se chalu (user ka faisla, 13 Dec)
/** v51: band kiye gaye features — hamesha band (admin mein dikhte bhi nahi) */
export const RETIRED = ["r_broker"]; // broker ki nigrani (spread/slippage) — MT5 khud dikhata hai

/** Saare features ka poora naksha: tick nahi (false) wale band, baaki chalu (naye feature apne aap chalu) — DEFAULT_OFF wale sirf tick par */
export function fullFeatures(f: Record<string, unknown> | null | undefined): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const k of FEATURE_KEYS) out[k] = DEFAULT_OFF.has(k) ? !!(f && f[k] === true) : !(f && f[k] === false);
  for (const k of RETIRED) out[k] = false;
  return out;
}

const HUB_RE = /^[A-Za-z0-9_-]{12,64}$/;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const PASS_ABC = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789"; // 0/O, 1/l/I jaise uljhan wale akshar nahi
const ADMIN_DAYS = 30; // admin ka login kitne din yaad rahe

/** v62: hub ka DO naam + jagah — sirf TEST Naina mein naya DO Europe mein (Gemini wahan chalta hai). Live: bilkul pehle jaisa */
export function hubPath(env: { NAINA_STAGE?: string }, hub: string): string { return env.NAINA_STAGE === "test" ? "eu-" + hub : hub; }
export function hubOpts(env: { NAINA_STAGE?: string }): { locationHint: "weur" } | undefined { return env.NAINA_STAGE === "test" ? { locationHint: "weur" } : undefined; }

interface RegEnv {
  MonitorHub: DurableObjectNamespace;
  NAINA_STAGE?: string;
  RESEND_API_KEY?: string; // admin ka password bhoolne par OTP email (Resend) — Cloudflare mein secret
  RESEND_API_URL?: string; // sirf jaanch ke liye (khaali = asli Resend)
}
type Row = Record<string, SqlStorageValue>;
const QKEY_RE = /^[\x21-\x7e]{20,200}$/; // Groq chaabi: 20-200 saaf akshar (v73 jaisa)
const QKEY_ERR = "Chaabi sahi nahi lagti — Groq ki poori chaabi (gsk_ se shuru) chipkao";
export interface ClientView {
  id: string; name: string; email: string; mobile: string; active: boolean; features: Record<string, boolean>;
  created: number; lastSeen: number; linkedOld: boolean; gkey: string;
  qset: boolean; qtail: string; // v74: client ki apni Groq chaabi lagi hai? (poori chaabi kabhi bahar nahi, sirf aakhri 4 akshar)
}
export interface Resolved { hub: string; features: Record<string, boolean>; name: string; email: string; clientId: string; gkey?: string; qkey?: string; qmodel?: string }
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string; status?: number };

function rand(n: number, abc: string): string {
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  let s = ""; for (const b of a) s += abc[b % abc.length];
  return s;
}
function newPassword(): string { const p = rand(10, PASS_ABC); return p.slice(0, 5) + "-" + p.slice(5); }
function newToken(): string {
  const a = new Uint8Array(32); crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** Admin ka password (khud chuna hua) — PBKDF2 (dheema hash, taaki andaza lagana mushkil ho) */
async function slowHash(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 10000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** Client ka password humne banaya (10 akshar, lagbhag andaza-proof) — namak (salt) ke saath SHA-256 kaafi */
async function fastHash(password: string, salt: string): Promise<string> { return sha256(salt + "|" + password); }
function eqConst(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

export class Registry extends DurableObject<RegEnv> {
  private sql: SqlStorage;
  constructor(ctx: DurableObjectState, env: RegEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE, mobile TEXT, salt TEXT, hash TEXT,
      hub TEXT UNIQUE, features TEXT, active INTEGER, created INTEGER, updated INTEGER, linked_old INTEGER DEFAULT 0, gkey TEXT)`);
    try { this.sql.exec(`ALTER TABLE clients ADD COLUMN gkey TEXT`); } catch { /* pehle se hai */ } // purane table ke liye
    try { this.sql.exec(`ALTER TABLE clients ADD COLUMN qkey TEXT`); } catch { /* pehle se hai */ } // v74: client ki apni Groq chaabi
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sessions (th TEXT PRIMARY KEY, kind TEXT, client_id TEXT, created INTEGER, seen INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS fails (k TEXT PRIMARY KEY, n INTEGER, until INTEGER)`);
  }
  private kvGet(k: string): string | null { const r = this.sql.exec(`SELECT v FROM kv WHERE k = ?`, k).toArray(); return r.length ? String(r[0].v) : null; }
  private kvSet(k: string, v: string) { this.sql.exec(`INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`, k, v); }

  // ---------- Galat password ki had (10 galti = 15 min ruko) ----------
  private locked(k: string): boolean {
    const r = this.sql.exec(`SELECT n, until FROM fails WHERE k = ?`, k).toArray();
    return !!r.length && Number(r[0].until) > Date.now();
  }
  private fail(k: string) {
    const r = this.sql.exec(`SELECT n FROM fails WHERE k = ?`, k).toArray();
    const n = (r.length ? Number(r[0].n) : 0) + 1;
    this.sql.exec(`INSERT INTO fails (k, n, until) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET n = excluded.n, until = excluded.until`,
      k, n >= 10 ? 0 : n, n >= 10 ? Date.now() + 15 * 60000 : 0);
  }
  private clearFail(k: string) { this.sql.exec(`DELETE FROM fails WHERE k = ?`, k); }

  private async session(kind: string, clientId: string): Promise<string> {
    const token = newToken();
    this.sql.exec(`INSERT INTO sessions (th, kind, client_id, created, seen) VALUES (?, ?, ?, ?, ?)`, await sha256(token), kind, clientId, Date.now(), Date.now());
    return token;
  }
  private async sessionRow(token: string): Promise<Row | null> {
    if (!token || token.length > 100) return null;
    const r = this.sql.exec(`SELECT * FROM sessions WHERE th = ?`, await sha256(token)).toArray();
    return r.length ? (r[0] as Row) : null;
  }

  // ---------- Admin ----------
  async adminState(): Promise<{ setup: boolean; email: string }> {
    return { setup: !!this.kvGet("admin_hash"), email: this.kvGet("admin_email") || "" };
  }
  /** Pehli baar admin banana: pehchaan ke liye apna purana Hub Code (jis par accounts / data hai). Ek baar ke baad band. */
  async adminSetup(hubCode: string, email: string, password: string): Promise<Result<{ token: string }>> {
    if (this.kvGet("admin_hash")) return { ok: false, error: "Admin pehle se bana hua hai — login karo" };
    if (this.locked("setup")) return { ok: false, error: "Bahut galat koshish — 15 minute baad" };
    hubCode = String(hubCode || "").trim();
    if (!HUB_RE.test(hubCode) || !(await this.hubHasData(hubCode))) { this.fail("setup"); return { ok: false, error: "Yeh Hub Code nahi chala — wahi purana code daalo jisse aap pehle app kholte the" }; }
    email = String(email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return { ok: false, error: "Email sahi likho" };
    if (String(password || "").length < 8) return { ok: false, error: "Password kam se kam 8 akshar ka ho" };
    const salt = rand(16, PASS_ABC);
    this.kvSet("admin_email", email); this.kvSet("admin_salt", salt); this.kvSet("admin_hash", await slowHash(password, salt));
    return { ok: true, token: await this.session("admin", "") };
  }
  async adminLogin(email: string, password: string): Promise<Result<{ token: string }>> {
    const k = "admin";
    if (this.locked(k)) return { ok: false, error: "Bahut galat koshish — 15 minute baad phir try karo" };
    const salt = this.kvGet("admin_salt"), hash = this.kvGet("admin_hash");
    if (!salt || !hash) return { ok: false, error: "Admin abhi bana nahi — pehle setup karo" };
    const okEmail = String(email || "").trim().toLowerCase() === this.kvGet("admin_email");
    const okPass = eqConst(await slowHash(String(password || ""), salt), hash);
    if (!okEmail || !okPass) { this.fail(k); return { ok: false, error: "Email ya password galat" }; }
    this.clearFail(k);
    return { ok: true, token: await this.session("admin", "") };
  }
  private async isAdmin(token: string): Promise<boolean> {
    const s = await this.sessionRow(token);
    if (!s || s.kind !== "admin") return false;
    if (Date.now() - Number(s.created) > ADMIN_DAYS * 86400000) { this.sql.exec(`DELETE FROM sessions WHERE th = ?`, s.th); return false; }
    return true;
  }
  // ---------- Admin password bhool gaye: email par OTP (6 ank, 10 minute, 5 koshish) ----------
  private maskEmail(e: string): string {
    const [u, d] = e.split("@");
    return (u.length <= 2 ? u[0] + "*" : u.slice(0, 2) + "*".repeat(Math.min(6, u.length - 2))) + "@" + d;
  }
  async adminForgot(): Promise<Result<{ to: string }>> {
    const email = this.kvGet("admin_email");
    if (!email || !this.kvGet("admin_hash")) return { ok: false, error: "Admin abhi bana nahi — pehle setup karo" };
    if (!this.env.RESEND_API_KEY) return { ok: false, error: "Email bhejne wali service abhi judi nahi (Cloudflare mein RESEND_API_KEY daalna hai)" };
    let st: { last?: number; hour?: number; n?: number } = {};
    try { st = JSON.parse(this.kvGet("otp_rate") || "{}"); } catch { /* */ }
    const now = Date.now();
    if (st.last && now - st.last < 60000) return { ok: false, error: "Abhi OTP bheja gaya hai — 1 minute baad dobara mangwao" };
    if (st.hour && now - st.hour < 3600000 && (st.n || 0) >= 5) return { ok: false, error: "Ek ghante mein 5 OTP ho gaye — thodi der baad" };
    const otp = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
    const salt = rand(12, PASS_ABC);
    const r = await fetch((this.env.RESEND_API_URL || "https://api.resend.com") + "/emails", {
      method: "POST",
      headers: { authorization: "Bearer " + this.env.RESEND_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({
        from: "Naina Admin <onboarding@resend.dev>", to: [email],
        subject: `Naina admin OTP: ${otp}`,
        text: `Naina admin panel ka password badalne ka OTP: ${otp}\n\nYeh 10 minute tak chalega. Aapne nahi maanga to is email ko chhod dein — aapka password nahi badlega.\n— N.A. Agency`,
      }),
    }).catch(() => null);
    if (!r || !r.ok) {
      const t = r ? (await r.text()).slice(0, 200) : "";
      return { ok: false, error: r && r.status === 403 ? "Email nahi gaya — Resend account usi email se bana ho jo admin email hai" : `Email nahi gaya${r ? " (" + r.status + ")" : ""}${t ? ": " + t : ""}` };
    }
    this.kvSet("otp", JSON.stringify({ hash: await sha256(salt + "|" + otp), salt, exp: now + 10 * 60000, tries: 0 }));
    const fresh = !st.hour || now - st.hour >= 3600000;
    this.kvSet("otp_rate", JSON.stringify({ last: now, hour: fresh ? now : st.hour, n: fresh ? 1 : (st.n || 0) + 1 }));
    return { ok: true, to: this.maskEmail(email) };
  }
  async adminResetOtp(otp: string, newPass: string): Promise<Result<{ token: string }>> {
    let o: { hash: string; salt: string; exp: number; tries: number } | null = null;
    try { o = JSON.parse(this.kvGet("otp") || "null"); } catch { /* */ }
    if (!o || Date.now() > o.exp) return { ok: false, error: "OTP purana ho gaya — naya OTP mangwao" };
    if (o.tries >= 5) return { ok: false, error: "5 baar galat OTP — naya OTP mangwao" };
    if (!eqConst(await sha256(o.salt + "|" + String(otp || "").replace(/\D/g, "")), o.hash)) {
      o.tries++; this.kvSet("otp", JSON.stringify(o));
      return { ok: false, error: o.tries >= 5 ? "5 baar galat OTP — naya OTP mangwao" : `OTP galat (${5 - o.tries} koshish baaki)` };
    }
    if (String(newPass || "").length < 8) return { ok: false, error: "Naya password kam se kam 8 akshar ka ho" };
    const s2 = rand(16, PASS_ABC);
    this.kvSet("admin_salt", s2); this.kvSet("admin_hash", await slowHash(newPass, s2));
    this.sql.exec(`DELETE FROM kv WHERE k = 'otp'`);
    this.sql.exec(`DELETE FROM sessions WHERE kind = 'admin'`); // purane admin login band
    this.clearFail("admin");
    return { ok: true, token: await this.session("admin", "") };
  }

  async adminPassword(token: string, oldPass: string, newPass: string): Promise<Result<object>> {
    if (!(await this.isAdmin(token))) return { ok: false, error: "login", status: 401 };
    const salt = this.kvGet("admin_salt") || "", hash = this.kvGet("admin_hash") || "";
    if (!eqConst(await slowHash(String(oldPass || ""), salt), hash)) return { ok: false, error: "Purana password galat" };
    if (String(newPass || "").length < 8) return { ok: false, error: "Naya password kam se kam 8 akshar ka ho" };
    const s2 = rand(16, PASS_ABC);
    this.kvSet("admin_salt", s2); this.kvSet("admin_hash", await slowHash(newPass, s2));
    this.sql.exec(`DELETE FROM sessions WHERE kind = 'admin'`); // baaki jagah ke admin login band
    return { ok: true };
  }
  async logout(token: string): Promise<{ ok: true }> {
    if (token) this.sql.exec(`DELETE FROM sessions WHERE th = ?`, await sha256(token));
    return { ok: true };
  }

  // ---------- Clients (sirf admin) ----------
  private view(r: Row): ClientView {
    let f: Record<string, unknown> = {};
    try { f = JSON.parse(String(r.features || "{}")); } catch { /* */ }
    const seen = this.sql.exec(`SELECT MAX(seen) AS s FROM sessions WHERE client_id = ?`, r.id).toArray();
    return {
      id: String(r.id), name: String(r.name || ""), email: String(r.email || ""), mobile: String(r.mobile || ""),
      active: !!Number(r.active), features: fullFeatures(f), created: Number(r.created) || 0,
      lastSeen: Number(seen[0]?.s) || 0, linkedOld: !!Number(r.linked_old), gkey: String(r.gkey || ""),
      qset: !!String(r.qkey || ""), qtail: String(r.qkey || "").slice(-4),
    };
  }
  async features(): Promise<typeof FEATURES> { return FEATURES; }
  async listClients(token: string): Promise<Result<{ clients: ClientView[] }>> {
    if (!(await this.isAdmin(token))) return { ok: false, error: "login", status: 401 };
    return { ok: true, clients: this.sql.exec(`SELECT * FROM clients ORDER BY created DESC`).toArray().map((r) => this.view(r as Row)) };
  }
  async createClient(token: string, d: { name?: string; email?: string; mobile?: string; hub?: string; gkey?: string; qkey?: string }): Promise<Result<{ client: ClientView; password: string }>> {
    if (!(await this.isAdmin(token))) return { ok: false, error: "login", status: 401 };
    const name = String(d.name || "").trim().slice(0, 60);
    const email = String(d.email || "").trim().toLowerCase().slice(0, 120);
    const mobile = String(d.mobile || "").replace(/[^\d+]/g, "").slice(0, 16);
    const oldHub = String(d.hub || "").trim();
    if (!name) return { ok: false, error: "Naam likho" };
    if (!EMAIL_RE.test(email)) return { ok: false, error: "Email sahi likho (yahi username banega)" };
    if (this.sql.exec(`SELECT id FROM clients WHERE email = ?`, email).toArray().length) return { ok: false, error: "Is email ka client pehle se hai" };
    if (oldHub && !HUB_RE.test(oldHub)) return { ok: false, error: "Purana Hub Code galat hai" };
    if (oldHub && this.sql.exec(`SELECT id FROM clients WHERE hub = ?`, oldHub).toArray().length) return { ok: false, error: "Yeh Hub Code pehle se kisi client se juda hai" };
    const id = "c" + Date.now().toString(36) + rand(4, "abcdefghijkmnpqrstuvwxyz23456789");
    const hub = oldHub || "nc-" + rand(24, "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789");
    const password = newPassword(), salt = rand(16, PASS_ABC);
    const features = fullFeatures(null);
    const gkey = String(d.gkey || "").trim().slice(0, 200);
    const qkey = String(d.qkey || "").trim();
    if (qkey && !QKEY_RE.test(qkey)) return { ok: false, error: QKEY_ERR };
    this.sql.exec(`INSERT INTO clients (id, name, email, mobile, salt, hash, hub, features, active, created, updated, linked_old, gkey, qkey) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
      id, name, email, mobile, salt, await fastHash(password, salt), hub, JSON.stringify(features), Date.now(), Date.now(), oldHub ? 1 : 0, gkey, qkey);
    await this.push(hub, { features, active: true, name, gkey }, qkey);
    return { ok: true, client: this.view(this.sql.exec(`SELECT * FROM clients WHERE id = ?`, id).toArray()[0] as Row), password };
  }
  async updateClient(token: string, id: string, d: { name?: string; email?: string; mobile?: string; features?: Record<string, unknown>; gkey?: string; qkey?: string }): Promise<Result<{ client: ClientView }>> {
    if (!(await this.isAdmin(token))) return { ok: false, error: "login", status: 401 };
    const r = this.sql.exec(`SELECT * FROM clients WHERE id = ?`, id).toArray()[0] as Row | undefined;
    if (!r) return { ok: false, error: "Client nahi mila" };
    const name = d.name !== undefined ? String(d.name).trim().slice(0, 60) : String(r.name);
    const email = d.email !== undefined ? String(d.email).trim().toLowerCase().slice(0, 120) : String(r.email);
    const mobile = d.mobile !== undefined ? String(d.mobile).replace(/[^\d+]/g, "").slice(0, 16) : String(r.mobile);
    if (!name) return { ok: false, error: "Naam likho" };
    if (!EMAIL_RE.test(email)) return { ok: false, error: "Email sahi likho" };
    if (email !== r.email && this.sql.exec(`SELECT id FROM clients WHERE email = ?`, email).toArray().length) return { ok: false, error: "Is email ka client pehle se hai" };
    let features: Record<string, boolean>;
    try { features = fullFeatures(d.features !== undefined ? d.features : JSON.parse(String(r.features || "{}"))); } catch { features = fullFeatures(null); }
    const gkey = d.gkey !== undefined ? String(d.gkey).trim().slice(0, 200) : String(r.gkey || "");
    const qkey = d.qkey !== undefined ? String(d.qkey).trim() : String(r.qkey || ""); // v74: undefined = jaisi thi; "" = hatao
    if (qkey && d.qkey !== undefined && !QKEY_RE.test(qkey)) return { ok: false, error: QKEY_ERR };
    this.sql.exec(`UPDATE clients SET name = ?, email = ?, mobile = ?, features = ?, gkey = ?, qkey = ?, updated = ? WHERE id = ?`, name, email, mobile, JSON.stringify(features), gkey, qkey, Date.now(), id);
    await this.push(String(r.hub), { features, active: !!Number(r.active), name, gkey }, qkey);
    return { ok: true, client: this.view(this.sql.exec(`SELECT * FROM clients WHERE id = ?`, id).toArray()[0] as Row) };
  }
  /** Naya password (bhool gaya). Chalu devices log out nahi hote. */
  async resetPassword(token: string, id: string): Promise<Result<{ password: string }>> {
    if (!(await this.isAdmin(token))) return { ok: false, error: "login", status: 401 };
    const r = this.sql.exec(`SELECT id FROM clients WHERE id = ?`, id).toArray();
    if (!r.length) return { ok: false, error: "Client nahi mila" };
    const password = newPassword(), salt = rand(16, PASS_ABC);
    this.sql.exec(`UPDATE clients SET salt = ?, hash = ?, updated = ? WHERE id = ?`, salt, await fastHash(password, salt), Date.now(), id);
    this.clearFail("c:" + id);
    return { ok: true, password };
  }
  /** Band karo / Chalu karo. Band = har device aur Reporter turant band. */
  async setActive(token: string, id: string, active: boolean): Promise<Result<{ client: ClientView }>> {
    if (!(await this.isAdmin(token))) return { ok: false, error: "login", status: 401 };
    const r = this.sql.exec(`SELECT * FROM clients WHERE id = ?`, id).toArray()[0] as Row | undefined;
    if (!r) return { ok: false, error: "Client nahi mila" };
    this.sql.exec(`UPDATE clients SET active = ?, updated = ? WHERE id = ?`, active ? 1 : 0, Date.now(), id);
    let f: Record<string, unknown> = {};
    try { f = JSON.parse(String(r.features || "{}")); } catch { /* */ }
    await this.push(String(r.hub), { features: fullFeatures(f), active, name: String(r.name), gkey: String(r.gkey || "") }, String(r.qkey || ""));
    return { ok: true, client: this.view(this.sql.exec(`SELECT * FROM clients WHERE id = ?`, id).toArray()[0] as Row) };
  }

  // ---------- Client ka login (app / Reporter) ----------
  async clientLogin(email: string, password: string, kind: string): Promise<Result<{ token: string; name: string }>> {
    email = String(email || "").trim().toLowerCase();
    const r = this.sql.exec(`SELECT * FROM clients WHERE email = ?`, email).toArray()[0] as Row | undefined;
    const k = "c:" + (r ? r.id : email);
    if (this.locked(k)) return { ok: false, error: "Bahut galat koshish — 15 minute baad phir try karo" };
    if (!r || !eqConst(await fastHash(String(password || "").trim(), String(r.salt)), String(r.hash))) { this.fail(k); return { ok: false, error: "Username ya password galat" }; }
    this.clearFail(k);
    if (!Number(r.active)) return { ok: false, error: "Aapka login abhi band hai — N.A. Agency se sampark karein", status: 403 };
    return { ok: true, token: await this.session(kind === "reporter" ? "reporter" : "app", String(r.id)), name: String(r.name) };
  }
  /** Token se: kaun client, uska hub aur features. Band client = null (status 403) */
  async resolve(token: string, kind: string): Promise<Result<Resolved>> {
    const s = await this.sessionRow(token);
    if (!s || s.kind !== kind) return { ok: false, error: "login", status: 401 };
    const r = this.sql.exec(`SELECT * FROM clients WHERE id = ?`, s.client_id).toArray()[0] as Row | undefined;
    if (!r) return { ok: false, error: "login", status: 401 };
    if (!Number(r.active)) return { ok: false, error: "band", status: 403 };
    if (Date.now() - Number(s.seen) > 10 * 60000) this.sql.exec(`UPDATE sessions SET seen = ? WHERE th = ?`, Date.now(), s.th);
    let f: Record<string, unknown> = {};
    try { f = JSON.parse(String(r.features || "{}")); } catch { /* */ }
    return { ok: true, hub: String(r.hub), features: fullFeatures(f), name: String(r.name), email: String(r.email), clientId: String(r.id), gkey: String(r.gkey || ""), ...this.groq(String(r.qkey || "")) };
  }

  // ---------- Seekhne ke liye sawal: saare (ya ek) client ki baat-cheet se ----------
  /** v55: admin panel se sawal hatao — refs (client + chat line) ya "sab saaf" (ek client ya saare). Client ki baat-cheet nahi mitti */
  /** v56: News ka itihaas (MT5 calendar se bani file) — admin daalta hai, saare clients ke Naina padhte hain */
  async newsUpload(token: string, text: string): Promise<Result<{ rows: number; from: string; to: string }>> {
    if (!(await this.isAdmin(token))) return { ok: false, error: "login", status: 401 };
    const h = cleanUpload(String(text || ""));
    if (!h || !h.rows.length) return { ok: false, error: "File sahi nahi — NainaNewsData script se bani naina_news_history.json daalo" };
    const j = JSON.stringify(h), size = 900_000;
    const n = Math.ceil(j.length / size);
    for (let i = 0; i < n; i++) this.kvSet("news_hist:" + i, j.slice(i * size, (i + 1) * size));
    this.kvSet("news_hist_n", String(n)); this.kvSet("news_hist_ts", String(Date.now()));
    const ts = h.rows.map((r) => r.t);
    const d = (x: number) => new Date(x * 1000).toISOString().slice(0, 10);
    return { ok: true, rows: h.rows.length, from: d(Math.min(...ts)), to: d(Math.max(...ts)) };
  }
  /** Hub (Naina) ke liye: kab daala (ts) aur poora data — ts same ho to dobara mat bhejo */
  async newsGet(haveTs: number): Promise<{ ts: number; text: string | null }> {
    const ts = Number(this.kvGet("news_hist_ts") || 0);
    if (!ts || ts === haveTs) return { ts, text: null };
    const n = Number(this.kvGet("news_hist_n") || 0);
    let t = ""; for (let i = 0; i < n; i++) t += this.kvGet("news_hist:" + i) || "";
    return { ts, text: t };
  }
  async newsInfo(token: string): Promise<Result<{ ts: number; rows: number }>> {
    if (!(await this.isAdmin(token))) return { ok: false, error: "login", status: 401 };
    const ts = Number(this.kvGet("news_hist_ts") || 0);
    let rows = 0;
    if (ts) { const g = await this.newsGet(0); try { rows = (JSON.parse(g.text || "{}").rows || []).length; } catch { /* */ } }
    return { ok: true, ts, rows };
  }
  async adminQAHide(token: string, refs: Array<{ c?: unknown; id?: unknown }>, all: boolean, clientId: string): Promise<Result<{ hidden: number }>> {
    if (!(await this.isAdmin(token))) return { ok: false, error: "login", status: 401 };
    const cl = this.sql.exec(`SELECT id, hub FROM clients`).toArray() as Row[];
    const hubOf = new Map(cl.map((c) => [String(c.id), String(c.hub)]));
    const jobs = new Map<string, { ids: number[]; all: boolean }>();
    if (all) { for (const c of cl) if (!clientId || String(c.id) === clientId) jobs.set(String(c.hub), { ids: [], all: true }); }
    else for (const r of refs.slice(0, 5000)) {
      const hub = hubOf.get(String(r.c || "")); const id = Math.trunc(Number(r.id));
      if (!hub || !(id > 0)) continue;
      const j = jobs.get(hub) || { ids: [], all: false }; j.ids.push(id); jobs.set(hub, j);
    }
    if (!jobs.size) return { ok: false, error: "Koi sawal nahi chuna" };
    let hidden = 0;
    await Promise.all([...jobs].map(async ([hub, j]) => {
      try {
        const r = await routeAgentRequest(new Request(`https://naina.internal/agents/monitor-hub/${encodeURIComponent(hubPath(this.env, hub))}/qa-hide`, {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(j) }), this.env as unknown as Record<string, unknown>, hubOpts(this.env));
        if (r && r.ok) hidden += j.all ? 1 : j.ids.length;
      } catch { /* */ }
    }));
    return { ok: true, hidden };
  }
  async adminQA(token: string, clientId: string): Promise<Result<{ items: unknown[]; stats: Record<string, number>; clients: Array<{ id: string; name: string }> }>> {
    if (!(await this.isAdmin(token))) return { ok: false, error: "login", status: 401 };
    const all = this.sql.exec(`SELECT id, name, hub FROM clients ORDER BY name`).toArray() as Row[];
    const pick = clientId ? all.filter((c) => c.id === clientId) : all;
    const res = await Promise.all(pick.map(async (c) => {
      try {
        const r = await routeAgentRequest(new Request(`https://naina.internal/agents/monitor-hub/${encodeURIComponent(hubPath(this.env, String(c.hub)))}/qa`, { method: "POST" }),
          this.env as unknown as Record<string, unknown>, hubOpts(this.env));
        if (!r || !r.ok) return null;
        const j = (await r.json()) as { items: QaItem[]; total: number; secret: number };
        return { client: String(c.name), clientId: String(c.id), ...j };
      } catch { return null; }
    }));
    // Ek jaise sawal ek jagah (anokhe sawal): kitni baar, kin clients ne; sabse oonchi priority wala roop dikhe
    type Merged = QaItem & { count: number; clients: string[]; key: string; refs: Array<{ c: string; id: number }> };
    const map = new Map<string, Merged>();
    const stats = { sawal: 0, anokhe: 0, atki: 0, ea: 0, atkiEa: 0, khatra: 0, gopniya: 0 };
    for (const r of res) {
      if (!r) continue;
      stats.sawal += r.total; stats.gopniya += r.secret;
      for (const it of r.items) {
        const key = it.tags.includes("khatra") ? "k" + it.ts + r.clientId : normQ(it.q);
        const m = map.get(key);
        const ref = { c: r.clientId, id: it.id }; // v55: ek jaise sawal kai jagah — hatane par sab hatein
        if (!m) map.set(key, { ...it, count: 1, clients: [r.client], key, refs: [ref] });
        else {
          m.count++; if (!m.clients.includes(r.client)) m.clients.push(r.client); m.refs.push(ref);
          if (it.priority > m.priority || (it.priority === m.priority && it.ts > m.ts)) Object.assign(m, { ...it, count: m.count, clients: m.clients, key, refs: m.refs });
        }
      }
    }
    const items = [...map.values()].sort((a, b) => b.priority - a.priority || b.count - a.count || b.ts - a.ts).slice(0, 400);
    for (const it of map.values()) {
      if (it.tags.includes("atki")) stats.atki++;
      if (it.tags.includes("ea")) stats.ea++;
      if (it.tags.includes("atki") && it.tags.includes("ea")) stats.atkiEa++;
      if (it.tags.includes("khatra")) stats.khatra++;
    }
    stats.anokhe = map.size;
    return { ok: true, items, stats, clients: all.map((c) => ({ id: String(c.id), name: String(c.name) })) };
  }

  /** Hub par asli data hai? (naya / galat code khaali hota hai) */
  private async hubHasData(hub: string): Promise<boolean> {
    try {
      const r = await routeAgentRequest(new Request(`https://naina.internal/agents/monitor-hub/${encodeURIComponent(hubPath(this.env, hub))}/owner-check`, { method: "POST" }),
        this.env as unknown as Record<string, unknown>, hubOpts(this.env));
      if (!r || !r.ok) return false;
      return !!((await r.json()) as { has?: boolean }).has;
    } catch { return false; }
  }

  /** Client ke hub ko naye tick / band-chalu ki khabar (khule apps turant badal jaate hain) */
  /** v73: Groq backup ki chaabi aur model — sab clients ki ek (admin panel se).
   *  v74: client ki apni chaabi ho (cq) to wahi, warna sab wali. Model sab ka ek. */
  private groq(cq = ""): { qkey: string; qmodel: string } { return { qkey: cq || this.kvGet("groq_key") || "", qmodel: this.kvGet("groq_model") || "" }; }
  async groqGet(token: string): Promise<Result<{ set: boolean; tail: string; model: string }>> {
    if (!(await this.isAdmin(token))) return { ok: false, error: "login", status: 401 };
    const { qkey, qmodel } = this.groq();
    return { ok: true, set: !!qkey, tail: qkey ? qkey.slice(-4) : "", model: qmodel };
  }
  /** Chaabi lagao / hatao (khaali). Sab clients ke hub ko turant khabar — agle sawal se lagu */
  async groqSet(token: string, key: string, model?: string): Promise<Result<{ set: boolean; tail: string; model: string; pushed: number }>> {
    if (!(await this.isAdmin(token))) return { ok: false, error: "login", status: 401 };
    key = String(key || "").trim();
    if (key && !QKEY_RE.test(key)) return { ok: false, error: QKEY_ERR };
    if (key) this.kvSet("groq_key", key); else this.sql.exec(`DELETE FROM kv WHERE k = 'groq_key'`);
    if (model !== undefined) { const m = String(model).trim().slice(0, 80); if (m && !/^[\w.\/:-]+$/.test(m)) return { ok: false, error: "Model ka naam sahi nahi" }; if (m) this.kvSet("groq_model", m); else this.sql.exec(`DELETE FROM kv WHERE k = 'groq_model'`); }
    let pushed = 0;
    for (const r of this.sql.exec(`SELECT * FROM clients`).toArray() as Row[]) {
      let f: Record<string, unknown> = {}; try { f = JSON.parse(String(r.features || "{}")); } catch { /* */ }
      await this.push(String(r.hub), { features: fullFeatures(f), active: !!Number(r.active), name: String(r.name), gkey: String(r.gkey || "") }, String(r.qkey || "")); pushed++;
    }
    const g = this.groq();
    return { ok: true, set: !!g.qkey, tail: g.qkey ? g.qkey.slice(-4) : "", model: g.qmodel, pushed };
  }

  private async push(hub: string, plan: { features: Record<string, boolean>; active: boolean; name: string; gkey?: string }, cq = "") {
    plan = { ...plan, ...this.groq(cq) }; // v73: har push mein Groq chaabi bhi (hub ka plan poora badalta hai); v74: client ki apni pehle
    try {
      const req = new Request(`https://naina.internal/agents/monitor-hub/${encodeURIComponent(hubPath(this.env, hub))}/plan`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(plan),
      });
      await routeAgentRequest(req, this.env as unknown as Record<string, unknown>, hubOpts(this.env));
    } catch { /* agli baar judne par header se mil jaayega */ }
  }
}
