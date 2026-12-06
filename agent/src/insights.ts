// Naina — aage ka khatra aur EA ki samajh (Version 30)
// Yahan sirf hisaab (pure functions) hai — data server deta hai, alert server banata hai.
//  1. Stop-out tak doori: bhav kitna khilaaf jaaye to account stop-out (khule pending lagne samet, dono taraf)
//  5. EA ka "aam": pichhli band cycles se har EA ka normal (step, time, do cycles ke beech ka faasla)
//  6. Settings ka farq: ek hi EA + pair alag charts/accounts par alag setting
//  8. Account ki sehat: 0–100
//  + news ke liye: kis desh ki khabar kis pair ko hilaati hai; slippage ka hisaab

import type { Cycle } from "./analysis";

export interface SymInfo {
  name: string; bid: number; ask: number; spread: number; tick_time: number; point: number; digits: number;
  contract: number; tick_value: number; tick_size: number; swap_long: number; swap_short: number;
  atr_d1: number; margin_buy: number; margin_sell: number; trade_mode: number;
}
export interface PosLite { symbol: string; type: number; volume: number; price_open: number; profit: number; magic: number }
export interface OrderLite { symbol: string; type: number; volume: number; price: number; magic: number }
export interface AccLite { equity: number; margin: number; so_mode: number; so_level: number }

export interface SoSide { dist: number | null; points: number | null; ratio: number | null; price: number | null; pending: number }
export interface SoSym { symbol: string; down: SoSide; up: SoSide; side: "down" | "up" | null; ratio: number | null; points: number | null; price: number | null; pending: number; atr: number }

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Pair ka saaf naam (broker ke aage-peeche ke akshar hata kar): XAUUSDm -> XAUUSD, GOLD -> XAUUSD */
export function normSym(sym: string): string {
  const s = String(sym || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/XAU|GOLD/.test(s)) return "XAUUSD";
  if (/XAG|SILVER/.test(s)) return "XAGUSD";
  if (/BTC/.test(s)) return "BTCUSD";
  if (/ETH/.test(s)) return "ETHUSD";
  const m = s.match(/^[A-Z]{6}/);
  return m ? m[0] : s;
}
/** Crypto (Shanivaar-Itvaar bhi chalta hai)? */
export function isCrypto(sym: string): boolean {
  return /BTC|ETH|LTC|XRP|SOL|DOGE|ADA|BNB|CRYPTO/i.test(sym);
}

// ---------------------------------------------------------------- 1. Stop-out tak doori
/**
 * Har pair ke liye dono taraf (bhav neeche / upar) kitna chalne par stop-out hoga.
 * Raaste mein jo pending order lag jaayenge (buy limit / sell stop neeche, sell limit / buy stop upar) unka lot aur margin bhi jodte hain.
 * Andaza: baaki pair jahan hain wahin rahein; naye trade ka margin poora gina (hedge wali chhoot nahi) — yaani thoda saavdhaan hisaab.
 */
export function stopoutDistances(acc: AccLite, positions: PosLite[], orders: OrderLite[], syms: SymInfo[]): SoSym[] {
  const out: SoSym[] = [];
  if (!(acc.so_level > 0)) return out;
  const names = [...new Set([...positions.map((p) => p.symbol), ...orders.map((o) => o.symbol)])];
  for (const name of names) {
    const si = syms.find((x) => x.name === name);
    if (!si || !(si.tick_size > 0) || !(si.tick_value > 0) || !(si.bid > 0)) continue;
    const v = si.tick_value / si.tick_size; // 1 lot, bhav 1.0 khiske to kitna paisa
    const mid = (si.bid + si.ask) / 2 || si.bid;
    let n0 = 0;
    for (const p of positions) if (p.symbol === name) n0 += p.type === 0 ? p.volume : p.type === 1 ? -p.volume : 0;
    const marginOf = (lots: number) => Math.abs(lots) * ((lots > 0 ? si.margin_buy : si.margin_sell) || si.margin_buy || si.margin_sell || 0);
    const side = (dir: -1 | 1): SoSide => {
      const trig = orders.filter((o) => o.symbol === name && (dir < 0
        ? (o.type === 2 || o.type === 5) && o.price < mid && o.price > 0
        : (o.type === 3 || o.type === 4) && o.price > mid))
        .map((o) => ({ price: o.price, lots: o.type === 2 || o.type === 4 ? o.volume : -o.volume }))
        .sort((a, b) => Math.abs(a.price - mid) - Math.abs(b.price - mid));
      let E = acc.equity, M = acc.margin, N = n0, a = mid, used = 0;
      const T = () => (acc.so_mode === 1 ? acc.so_level : (M * acc.so_level) / 100);
      const done = (p: number): SoSide => {
        const dist = Math.abs(p - mid);
        return { dist, points: Math.round(dist / (si.point || 1)), ratio: si.atr_d1 > 0 ? r1(dist / si.atr_d1) : null, price: p, pending: used };
      };
      if (M > 0 && E <= T()) return done(mid);
      const bound = dir < 0 ? 0 : mid * 10;
      const stops = [...trig.map((t) => t.price), bound];
      for (let i = 0; i < stops.length; i++) {
        const b = stops[i];
        if (N !== 0 && (M > 0 || acc.so_mode === 1)) {
          const p = a + (T() - E) / (N * v);
          if ((dir < 0 && p <= a && p >= b) || (dir > 0 && p >= a && p <= b)) return done(p);
        }
        E += N * v * (b - a); a = b;
        if (i < trig.length) {
          N += trig[i].lots; M += marginOf(trig[i].lots); used++;
          if (M > 0 && E <= T()) return done(b);
        }
      }
      return { dist: null, points: null, ratio: null, price: null, pending: used };
    };
    const down = side(-1), up = side(1);
    const pick = down.dist === null ? (up.dist === null ? null : "up") : up.dist === null || down.dist <= up.dist ? "down" : "up";
    const w = pick === "down" ? down : pick === "up" ? up : null;
    out.push({ symbol: name, down, up, side: pick, ratio: w?.ratio ?? null, points: w?.points ?? null, price: w?.price ?? null, pending: w?.pending ?? 0, atr: si.atr_d1 });
  }
  return out.sort((a, b) => (a.ratio ?? 1e9) - (b.ratio ?? 1e9));
}
/** Doori -> chetavni ki seedhi: 0 theek, 1 chetavni (2 din ke aam hilne se kam), 2 khatra (1 din se kam), 3 turant (aadhe din se kam) */
export const SO_LIMITS = [Infinity, 2, 1, 0.5];
export function soStage(ratio: number | null): number {
  if (ratio === null) return 0;
  return ratio < 0.5 ? 3 : ratio < 1 ? 2 : ratio < 2 ? 1 : 0;
}
/** Pichhli seedhi se nayi: badhe to turant; ghate tab jab doori had se 25% upar chali jaaye (baar-baar na bole) */
export function soNextStage(prev: number, ratio: number | null): number {
  const now = soStage(ratio);
  if (now >= prev) return now;
  if (ratio === null) return 0;
  return ratio > SO_LIMITS[prev] * 1.25 ? now : prev;
}

// ---------------------------------------------------------------- 8. Account ki sehat (0–100)
export interface HealthIn {
  soRatio: number | null; marginLevel: number; margin: number; floating: number; balance: number;
  eaUnusual: string | null; newsSoon: string | null; stale: boolean; mt5Down: boolean; brokerOff: boolean; algoOff: boolean;
}
export interface HealthOut { score: number; level: "theek" | "dhyan" | "khatra"; reasons: Array<{ hi: string; en: string; pts: number }> }
export function healthScore(h: HealthIn): HealthOut {
  const rs: HealthOut["reasons"] = [];
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  if (h.soRatio !== null && h.soRatio < 3) {
    const pts = Math.round(45 * clamp((3 - h.soRatio) / 2.5));
    if (pts > 0) rs.push({ hi: `stop-out sirf ${h.soRatio} din ke aam hilne jitni door`, en: `stop-out only ${h.soRatio} days of normal movement away`, pts });
  }
  if (h.margin > 0 && h.marginLevel > 0 && h.marginLevel < 1000) {
    const pts = Math.round(15 * clamp((1000 - h.marginLevel) / 850));
    if (pts > 0) rs.push({ hi: `margin level ${Math.round(h.marginLevel)}%`, en: `margin level ${Math.round(h.marginLevel)}%`, pts });
  }
  if (h.floating < 0 && h.balance > 0) {
    const dd = (-h.floating / h.balance) * 100;
    const pts = Math.round(20 * clamp(dd / 30));
    if (pts > 0) rs.push({ hi: `floating balance ka ${r1(dd)}%`, en: `floating loss ${r1(dd)}% of balance`, pts });
  }
  if (h.eaUnusual) rs.push({ hi: h.eaUnusual, en: "unusual EA behaviour", pts: 10 });
  if (h.newsSoon) rs.push({ hi: h.newsSoon, en: "big news coming soon", pts: 10 });
  if (h.stale || h.mt5Down) rs.push({ hi: h.mt5Down ? "MT5 band" : "data ruka", en: h.mt5Down ? "MT5 stopped" : "no data", pts: 25 });
  else {
    if (h.brokerOff) rs.push({ hi: "broker se connection nahi", en: "broker connection lost", pts: 15 });
    if (h.algoOff) rs.push({ hi: "AutoTrading band", en: "AutoTrading off", pts: 10 });
  }
  rs.sort((a, b) => b.pts - a.pts);
  const score = Math.max(0, 100 - rs.reduce((s, r) => s + r.pts, 0));
  return { score, level: score >= 70 ? "theek" : score >= 40 ? "dhyan" : "khatra", reasons: rs };
}

// ---------------------------------------------------------------- 5. EA ka "aam" aur anokha
export interface EaBase {
  key: string; account: string; ea: string; magic: number; symbol: string;
  n: number; steps: number[]; minutes: number[]; gaps: number[]; // sab chhote se bade (sorted)
  lastEnd: number | null; lastActivity: number;
}
export function pct(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[i];
}
export function shareBelow(sorted: number[], x: number): number {
  if (!sorted.length) return 0;
  let c = 0; for (const v of sorted) if (v < x) c++;
  return Math.round((c / sorted.length) * 100);
}
/** Shanivaar/Itvaar (UTC) beech mein aaya? — gold/forex ka market band rehta hai, aisi cycle/faasle se "aam" nahi banate */
function spansWeekend(a: number, b: number): boolean {
  if (b - a > 6 * 86400) return true;
  for (let t = a; t <= b; t += 3600) { const d = new Date(t * 1000).getUTCDay(); if (d === 6 || d === 0) return true; }
  const d = new Date(b * 1000).getUTCDay(); return d === 6 || d === 0;
}
/** Band cycles se har EA (account + magic + pair) ka aam (pichhle 30 din) */
export function eaBaselines(cycles: Cycle[]): Map<string, EaBase> {
  const by = new Map<string, Cycle[]>();
  for (const c of cycles) {
    const k = `${c.account}|${c.magic}|${c.symbol}`;
    let g = by.get(k); if (!g) by.set(k, g = []);
    g.push(c);
  }
  const out = new Map<string, EaBase>();
  for (const [key, list] of by) {
    list.sort((a, b) => a.start - b.start);
    const crypto = isCrypto(list[0].symbol);
    const closed = list.filter((c) => c.end !== null && !c.partial);
    const steps = closed.map((c) => c.entries).sort((a, b) => a - b);
    const minutes = closed.filter((c) => crypto || !spansWeekend(c.start, c.end as number)).map((c) => c.minutes).sort((a, b) => a - b);
    const gaps: number[] = [];
    for (let i = 1; i < list.length; i++) {
      const pe = list[i - 1].end;
      if (pe === null || list[i - 1].partial) continue;
      if (!crypto && spansWeekend(pe, list[i].start)) continue;
      gaps.push(Math.max(0, Math.round((list[i].start - pe) / 60)));
    }
    gaps.sort((a, b) => a - b);
    const last = list[list.length - 1];
    out.set(key, {
      key, account: last.account, ea: last.ea, magic: last.magic, symbol: last.symbol, n: closed.length, steps, minutes, gaps,
      lastEnd: last.end, lastActivity: last.end ?? last.start,
    });
  }
  return out;
}
export interface EaFlag { kind: "steps" | "record" | "time" | "idle"; en: string; hi: string }
/** Chal rahi cycle (ya khaali EA) ko uske aam se milao. activeMin = sirf market khula rehne ke minute */
export function eaCheck(b: EaBase, running: { steps: number; activeMin: number } | null, idleActiveMin: number, label: string): EaFlag[] {
  const out: EaFlag[] = [];
  if (b.n < 10) return out; // kam se kam 10 band cycles ke baad hi "aam" pakka
  if (running) {
    const p95 = pct(b.steps, 0.95), max = b.steps[b.steps.length - 1];
    if (running.steps > max && running.steps >= 3) {
      out.push({ kind: "record", en: `Unusual: ${label} — this cycle has ${running.steps} steps, more than any cycle in the last 30 days (max ${max}).`,
        hi: `${label}: is cycle mein ${running.steps} step — pichhle 30 din mein kisi cycle mein itne nahi (sabse zyada ${max})` });
    } else if (running.steps > p95 && running.steps >= 3) {
      out.push({ kind: "steps", en: `Unusual: ${label} — this cycle has ${running.steps} steps; ${shareBelow(b.steps, running.steps)}% of cycles in the last 30 days closed with fewer steps.`,
        hi: `${label}: is cycle mein ${running.steps} step — pichhle 30 din ki ${shareBelow(b.steps, running.steps)}% cycles isse kam step mein band hui` });
    }
    if (b.minutes.length >= 10) {
      const tp = pct(b.minutes, 0.95);
      if (running.activeMin > tp && running.activeMin >= 30) {
        out.push({ kind: "time", en: `Unusual: ${label} — this cycle has been running for ${fmtMinEn(running.activeMin)}; ${shareBelow(b.minutes, running.activeMin)}% of cycles closed sooner.`,
          hi: `${label}: yeh cycle ${fmtMinHi(running.activeMin)} se chal rahi — ${shareBelow(b.minutes, running.activeMin)}% cycles isse pehle band hui` });
      }
    }
  } else if (b.gaps.length >= 10) {
    const lim = Math.max(pct(b.gaps, 0.95), 2 * pct(b.gaps, 0.5), 30);
    if (idleActiveMin > lim) {
      out.push({ kind: "idle", en: `Unusual: ${label} — no new cycle for ${fmtMinEn(idleActiveMin)} of open market; usually the next cycle starts within ${fmtMinEn(pct(b.gaps, 0.5))}.`,
        hi: `${label}: market khule rehte ${fmtMinHi(idleActiveMin)} se koi nayi cycle nahi — aam taur par ${fmtMinHi(pct(b.gaps, 0.5))} mein agli cycle shuru hoti hai` });
    }
  }
  return out;
}
export function fmtMinEn(m: number): string { const h = Math.floor(m / 60), mm = Math.round(m % 60); return h ? `${h} h ${mm} min` : `${mm} min`; }
export function fmtMinHi(m: number): string { const h = Math.floor(m / 60), mm = Math.round(m % 60); return h ? `${h} ghante ${mm} min` : `${mm} min`; }

// ---------------------------------------------------------------- 6. Settings ka farq
export interface ChartIn { account: string; accName: string; expert: string; symbol: string; file: string; inputs: Record<string, string> }
export interface SetDiff { expert: string; symbol: string; key: string; majority: string | null; majorityCount: number; total: number; values: Array<{ account: string; accName: string; file: string; value: string }> }
/** Magic number aur comment jaan-boojh kar alag rakhe jaate hain — inhe farq nahi maanna */
const SKIP_KEY = /magic|comment/i;
export function settingsDiff(charts: ChartIn[]): SetDiff[] {
  const by = new Map<string, ChartIn[]>();
  for (const c of charts) {
    if (!c.expert) continue;
    const k = `${c.expert.toLowerCase()}|${normSym(c.symbol)}`;
    let g = by.get(k); if (!g) by.set(k, g = []);
    g.push(c);
  }
  const out: SetDiff[] = [];
  for (const [, list] of by) {
    if (list.length < 2) continue;
    const keys = new Set<string>();
    for (const c of list) for (const k of Object.keys(c.inputs)) if (!SKIP_KEY.test(k)) keys.add(k);
    for (const key of keys) {
      const cnt = new Map<string, number>();
      for (const c of list) { const v = c.inputs[key] ?? "(nahi)"; cnt.set(v, (cnt.get(v) || 0) + 1); }
      if (cnt.size < 2) continue;
      const sorted = [...cnt.entries()].sort((a, b) => b[1] - a[1]);
      const majority = sorted[0][1] > sorted[1][1] ? sorted[0][0] : null;
      out.push({
        expert: list[0].expert, symbol: normSym(list[0].symbol), key, majority, majorityCount: sorted[0][1], total: list.length,
        values: list.filter((c) => majority === null || (c.inputs[key] ?? "(nahi)") !== majority)
          .map((c) => ({ account: c.account, accName: c.accName, file: c.file, value: c.inputs[key] ?? "(nahi)" })),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- 3. News: kis desh ki khabar kis pair par
export function currencyOfTitle(title: string): string | null {
  const m: Array<[RegExp, string]> = [
    [/^United States\b/, "USD"], [/^United Kingdom\b/, "GBP"], [/^(Euro Area|Germany|France|Italy|Spain)\b/, "EUR"],
    [/^Japan\b/, "JPY"], [/^India\b/, "INR"], [/^Australia\b/, "AUD"], [/^Canada\b/, "CAD"], [/^Switzerland\b/, "CHF"],
    [/^New Zealand\b/, "NZD"], [/^China\b/, "CNY"],
  ];
  for (const [re, c] of m) if (re.test(title)) return c;
  return null;
}
export function symbolCurrencies(sym: string): string[] {
  const s = String(sym || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/XAU|GOLD|XAG|SILVER|BTC|ETH|LTC|XRP|SOL|OIL|WTI|BRENT/.test(s)) return ["USD"];
  if (/US30|DJ|DOW|NAS|NDX|US100|US500|SPX|SP500/.test(s)) return ["USD"];
  if (/GER|DE30|DE40|DAX|EU50|STOXX/.test(s)) return ["EUR"];
  if (/UK100|FTSE/.test(s)) return ["GBP"];
  if (/JP225|JPN225|NIKKEI|N225/.test(s)) return ["JPY"];
  if (/NIFTY|SENSEX|IN50/.test(s)) return ["INR"];
  const m = s.match(/^([A-Z]{3})([A-Z]{3})/);
  if (m) return [m[1], m[2]];
  return s.includes("USD") ? ["USD"] : [];
}

// ---------------------------------------------------------------- 7. Slippage
/** Maange bhav se kitna point bura (+) ya achha (-) bhara. Buy: zyada bhav bura; Sell: kam bhav bura */
export function slipPoints(side: string, price: number, req: number, point: number): number | null {
  if (!(req > 0) || !(price > 0) || !(point > 0)) return null;
  const d = side === "Buy" ? price - req : req - price;
  return Math.round(d / point);
}

/** a se b tak market khula rehne ke minute (gold/forex: Shanivaar-Itvaar UTC nahi gine; crypto: sab). Ghante ki seedh se andaza */
export function activeMinutes(a: number, b: number, crypto: boolean): number {
  if (b <= a) return 0;
  if (crypto) return Math.round((b - a) / 60);
  let m = 0;
  for (let t = a; t < b; t += 3600) {
    const d = new Date(t * 1000).getUTCDay();
    if (d !== 6 && d !== 0) m += Math.min(3600, b - t) / 60;
  }
  return Math.round(m);
}
/** Calendar ke naam se mahina / tihaai hatao, taaki agle mahine wahi khabar pehchaani jaaye */
export function normTitle(t: string): string {
  return String(t || "").replace(/\s*\((Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Q[1-4])[^)]*\)/gi, "").replace(/\s+/g, " ").trim();
}
