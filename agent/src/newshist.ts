// v56: News ka itihaas — MT5 ke calendar se bani file (NainaNewsData script) se har badi news ke baad ki halchal.
// Andaza: (1) news se pehle — kitna hil sakta hai (seema), (2) aankda aate hi — andaze se upar/neeche aaya to pehle aisi baar kidhar gaya.

export interface NewsRow { e: string; c: string; t: number; a: number | null; f: number | null; p: number | null; m: Record<string, number[]> } // m: sym -> [tf, u5,d5,u15,d15,u30,d30,u60,d60,c60] points
export interface NewsHist { v: number; made: number; syms: string[]; rows: NewsRow[] }

const norm = (s: string) => s.toLowerCase().replace(/\b(m\/m|y\/y|q\/q|mom|yoy|qoq|sa|nsa|prel(iminary)?|flash|final|adv(ance)?|\(.*?\))\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
const words = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 1 && !["the", "of", "and", "rate", "change", "index", "us", "u", "s"].includes(w)));
const ALIAS: Array<[RegExp, string]> = [
  [/non ?farm|nfp/, "nonfarm payrolls"], [/\bcpi\b|consumer price/, "cpi"], [/core cpi|core consumer price/, "core cpi"],
  [/interest rate decision|fed funds|fomc rate|rate decision/, "interest rate decision"], [/\bppi\b|producer price/, "ppi"],
  [/retail sales/, "retail sales"], [/\bgdp\b|gross domestic/, "gdp"], [/unemployment rate/, "unemployment rate"],
  [/ism manufacturing/, "ism manufacturing pmi"], [/ism (non|services)/, "ism services pmi"], [/jobless claims/, "jobless claims"],
  [/\bpce\b/, "pce"], [/adp/, "adp employment"], [/average hourly earnings/, "average hourly earnings"],
];
function key(title: string): string {
  const n = title.toLowerCase();
  const core = /core/.test(n);
  for (const [re, k] of ALIAS) if (re.test(n)) return core && (k === "cpi" || k === "ppi" || k === "pce" || k === "retail sales") ? "core " + k : k;
  return norm(title);
}

/** File ko jaanch kar chhota karo (bekaar line hatao) */
export function cleanUpload(txt: string): NewsHist | null {
  let j: NewsHist;
  try { j = JSON.parse(txt); } catch { return null; }
  if (!j || !Array.isArray(j.rows)) return null;
  const rows = j.rows.filter((r) => r && typeof r.e === "string" && Number(r.t) > 0 && r.m && typeof r.m === "object").map((r) => ({
    e: String(r.e).slice(0, 80), c: String(r.c || "").slice(0, 4), t: Math.floor(Number(r.t)),
    a: r.a === null || r.a === undefined ? null : Number(r.a), f: r.f === null || r.f === undefined ? null : Number(r.f), p: r.p === null || r.p === undefined ? null : Number(r.p),
    m: Object.fromEntries(Object.entries(r.m).filter(([, v]) => Array.isArray(v) && v.length >= 10).map(([k, v]) => [k.slice(0, 20), (v as number[]).slice(0, 10).map((x) => Math.round(Number(x) || 0))])),
  })).filter((r) => Object.keys(r.m).length);
  return { v: 1, made: Number(j.made) || 0, syms: (j.syms || []).map(String).slice(0, 10), rows };
}

const pct = (a: number[], q: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))]; };
const baseSym = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6);

export interface EventStats {
  event: string; sym: string; n: number; years: number;
  range30: { typ: number; p80: number; p90: number; max: number };   // 30 min ka poora daayra: upar + neeche (points)
  big: number;                                                        // kitni baar p90 se zyada
  above: { n: number; up: number; down: number; avg: number } | null; // asli > andaza: 60 min baad kitni baar upar/neeche, ausat chaal
  below: { n: number; up: number; down: number; avg: number } | null;
}

/** Ek news (myfxbook/MT5 naam) + ek pair ka hisaab */
export function eventStats(h: NewsHist, title: string, sym: string, cur?: string): EventStats | null {
  const k = key(title), ws = words(title), bs = baseSym(sym);
  const symKey = h.syms.find((s) => baseSym(s) === bs) || Object.keys(h.rows.find((r) => Object.keys(r.m).some((x) => baseSym(x) === bs))?.m || {}).find((x) => baseSym(x) === bs);
  if (!symKey) return null;
  let rows = h.rows.filter((r) => (!cur || !r.c || r.c === cur) && key(r.e) === k && r.m[symKey]);
  if (!rows.length) { // shabd milaan (kam se kam aadhe shabd)
    rows = h.rows.filter((r) => { if (cur && r.c && r.c !== cur) return false; const w = words(r.e); let n = 0; for (const x of ws) if (w.has(x)) n++; return ws.size > 0 && n / ws.size >= 0.6 && r.m[symKey]; });
  }
  if (rows.length < 6) return null;
  const r30 = rows.map((r) => r.m[symKey][5] + r.m[symKey][6]); // 30 min ka poora daayra (upar + neeche) — pehle se chal rahe hisaab jaisa
  const p90 = pct(r30, 0.9);
  const dir = (sel: NewsRow[]) => sel.length >= 5 ? {
    n: sel.length, up: sel.filter((r) => r.m[symKey][9] > 0).length, down: sel.filter((r) => r.m[symKey][9] < 0).length,
    avg: Math.round(sel.reduce((a, r) => a + Math.abs(r.m[symKey][9]), 0) / sel.length),
  } : null;
  const withF = rows.filter((r) => r.a !== null && r.f !== null);
  const ts = rows.map((r) => r.t);
  return {
    event: rows[rows.length - 1].e, sym: symKey, n: rows.length, years: Math.max(1, Math.round((Math.max(...ts) - Math.min(...ts)) / (365 * 86400))),
    range30: { typ: pct(r30, 0.5), p80: pct(r30, 0.8), p90, max: Math.max(...r30) }, big: r30.filter((x) => x > p90).length,
    above: dir(withF.filter((r) => (r.a as number) > (r.f as number))), below: dir(withF.filter((r) => (r.a as number) < (r.f as number))),
  };
}

/** Myfxbook ka "1.2K" / "0.3%" -> number */
export function numOf(s: string): number | null {
  const m = String(s || "").replace(/,/g, "").match(/-?\d+(\.\d+)?/); if (!m) return null;
  let n = Number(m[0]); const u = String(s).toUpperCase();
  if (/K\b/.test(u)) n *= 1e3; else if (/M\b/.test(u)) n *= 1e6; else if (/B\b/.test(u)) n *= 1e9;
  return Number.isFinite(n) ? n : null;
}
