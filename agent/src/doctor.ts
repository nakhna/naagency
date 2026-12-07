// v56: Setting doctor — EA ki trades se uska tareeqa seekhna, setting se milaana, "samajh aayi ya nahi" ki 3 jaanch,
// purane bhav par "agar aisa hota" (andaza), aur badlaav se pehle/baad ka farq. Sirf hisaab — MT5 mein kuch nahi badalta.

/** Chhoti trade: [ts, symIdx, type(0 buy/1 sell), entry(0 in/1 out/2 inout/3 outby), lot, bhav, munafa(+swap+comm), magic, position] */
export type CDeal = [number, number, number, number, number, number, number, number, number];
export interface PxPath { digits: number; point: number; t: number[]; h: number[]; l: number[] } // M15 high/low (bhav × 10^digits)

export interface DCycle {
  magic: number; sym: string; start: number; end: number;
  entries: Array<{ t: number; p: number; v: number; side: 1 | -1 }>;
  pnl: number; depth: number; partial: boolean;
}

const med = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Trades se cycles: ek EA + pair par khuli trades 0 se upar gayi aur wapas 0 — ek cycle */
export function cyclesOf(rows: CDeal[], syms: string[]): DCycle[] {
  const groups = new Map<string, CDeal[]>();
  for (const d of rows) { const k = d[7] + "|" + d[1]; (groups.get(k) || groups.set(k, []).get(k)!).push(d); }
  const out: DCycle[] = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a[0] - b[0]);
    const open = new Map<number, number>(); // position -> bacha lot
    let cur: DCycle | null = null;
    for (const d of list) {
      const [t, si, type, entry, vol, price, pl, magic, pos] = d;
      if (entry === 0) {
        if (!cur) cur = { magic, sym: syms[si] || "?", start: t, end: t, entries: [], pnl: 0, depth: 0, partial: false };
        cur.entries.push({ t, p: price, v: vol, side: type === 0 ? 1 : -1 });
        open.set(pos, (open.get(pos) || 0) + vol);
      } else {
        if (!open.has(pos)) { if (cur) { cur.pnl += pl; } continue; } // shuru ka data nahi tha
        if (cur) cur.pnl += pl;
        const left = (open.get(pos) || 0) - vol;
        if (left <= 1e-9) open.delete(pos); else open.set(pos, left);
        if (cur && open.size === 0) { cur.end = t; cur.depth = cur.entries.length; cur.pnl = r2(cur.pnl); out.push(cur); cur = null; }
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

export interface Pattern {
  cycles: number; stepPrice: number; stepPoints: number; mult: number; baseLot: number; medDepth: number; maxDepth: number;
  medPnl: number; avgPnl: number; winShare: number; medMinutes: number; dual: boolean; valuePerLot: number;
  lotSeq: number[]; // aam taur par 1st, 2nd, 3rd... entry ka lot (gol hone ke baad jaisa asal mein laga)
}

/** EA ka tareeqa: do entry ke beech doori, lot kitna guna, pehla lot, gehraai */
export function patternOf(cy: DCycle[], point: number, valuePerLot: number): Pattern {
  const gaps: number[] = [], ratios: number[] = [], first: number[] = [];
  let dual = 0;
  for (const c of cy) {
    if (c.entries.length) first.push(c.entries[0].v);
    const sides = new Set(c.entries.map((e) => e.side)); if (sides.size > 1) dual++;
    for (const side of [1, -1] as const) {
      const e = c.entries.filter((x) => x.side === side);
      for (let i = 1; i < e.length; i++) {
        const g = Math.abs(e[i].p - e[i - 1].p); if (g > 0) gaps.push(g);
        if (e[i - 1].v > 0) ratios.push(e[i].v / e[i - 1].v);
      }
    }
  }
  // Lot ki seedhi: har jagah (1st, 2nd...) ka aam lot; guna = lambi seedhi se (chhote lot gol hone ki galti kam)
  const seqAt: number[][] = [];
  for (const c of cy) { const e = c.entries.filter((x) => x.side === c.entries[0]?.side); e.slice(0, 10).forEach((x, i) => (seqAt[i] ||= []).push(x.v)); }
  const lotSeq = seqAt.filter((a) => a.length >= 3).map((a) => med(a));
  const up = ratios.filter((r) => r > 1.001);
  let mult = up.length >= ratios.length * 0.3 ? med(up) : 1;
  if (mult > 1 && lotSeq.length >= 4 && lotSeq[0] > 0) mult = (lotSeq[lotSeq.length - 1] / lotSeq[0]) ** (1 / (lotSeq.length - 1));
  const stepPrice = med(gaps);
  return {
    cycles: cy.length, stepPrice, stepPoints: point > 0 ? Math.round(stepPrice / point) : 0, mult: Math.round(mult * 100) / 100,
    baseLot: med(first), medDepth: med(cy.map((c) => c.depth)), maxDepth: Math.max(0, ...cy.map((c) => c.depth)),
    medPnl: r2(med(cy.map((c) => c.pnl))), avgPnl: r2(cy.length ? cy.reduce((a, c) => a + c.pnl, 0) / cy.length : 0),
    winShare: cy.length ? Math.round((cy.filter((c) => c.pnl > 0).length / cy.length) * 100) : 0,
    medMinutes: Math.round(med(cy.map((c) => (c.end - c.start) / 60))), dual: cy.length > 0 && dual / cy.length > 0.3, valuePerLot, lotSeq,
  };
}

/** 1 lot, bhav 1.0 khiske to kitna paisa — band hui trades se (in/out ke bhav aur munafe se) */
export function valuePerLotOf(rows: CDeal[], si: number): number {
  const ins = new Map<number, { p: number; side: number }>();
  const vals: number[] = [];
  for (const d of rows) {
    if (d[1] !== si) continue;
    if (d[3] === 0) ins.set(d[8], { p: d[5], side: d[2] === 0 ? 1 : -1 });
    else { const i = ins.get(d[8]); if (!i || !(d[4] > 0)) continue; const mv = (d[5] - i.p) * i.side; if (Math.abs(mv) > 0) { const v = d[6] / (mv * d[4]); if (v > 0 && Number.isFinite(v)) vals.push(v); } }
  }
  return med(vals);
}

/** Cycle ke dauraan pehli entry ke ulat bhav sabse zyada kitna gaya (bhav mein), M15 se */
function maeOf(c: DCycle, px: PxPath): number | null {
  if (!px.t.length || c.start < px.t[0] || c.end > px.t[px.t.length - 1] + 900) return null;
  const k = 10 ** px.digits, p0 = c.entries[0].p, side = c.entries[0].side;
  let worst = 0, seen = false;
  for (let i = 0; i < px.t.length; i++) {
    if (px.t[i] + 900 < c.start) continue;
    if (px.t[i] > c.end) break;
    seen = true;
    const adv = side > 0 ? p0 - px.l[i] / k : px.h[i] / k - p0;
    if (adv > worst) worst = adv;
  }
  return seen ? worst : null;
}

/** Seedhi seedhi (ladder) se ek cycle: bhav ulat MAE tak gaya to kitni entry, aur us waqt floating kitni */
function ladder(mae: number, step: number, mult: number, base: number, value: number, cap: number) {
  let n = 0, fl = 0, lot = base;
  for (let k = 0; k < cap; k++) {
    const at = k * step;
    if (at > mae + 1e-12) break;
    n++; fl += lot * (mae - at) * value; lot *= mult;
  }
  return { n, fl: -fl };
}

export interface WhatIf { label: string; step: number; mult: number; worstFloat: number; medDepth: number; maxDepth: number; late: number; worstA: number; worstB: number; profit: number; profitA: number; profitB: number }

/** Purane bhav par: maujooda setting aur badli setting — sabse buri floating, gehraai, aur kitni cycles der se band hoti (andaza) */
export function whatIf(cy: DCycle[], px: PxPath, pat: Pattern): { rows: WhatIf[]; used: number } {
  const k = 10 ** px.digits;
  const usable = cy.map((c) => ({ c, mae: maeOf(c, px) })).filter((x) => x.mae !== null && x.c.entries.length > 0) as Array<{ c: DCycle; mae: number }>;
  if (!usable.length || !(pat.stepPrice > 0) || !(pat.valuePerLot > 0) || !(pat.baseLot > 0)) return { rows: [], used: 0 };
  const cap = Math.max(pat.maxDepth + 2, 4); // EA ki apni had (jitni gehri asal mein gayi) se thoda upar
  const opts: Array<{ label: string; step: number; mult: number }> = [{ label: "maujooda", step: pat.stepPrice, mult: pat.mult }];
  opts.push({ label: "step 25% zyada", step: pat.stepPrice * 1.25, mult: pat.mult });
  opts.push({ label: "step 50% zyada", step: pat.stepPrice * 1.5, mult: pat.mult });
  if (pat.mult > 1.15) opts.push({ label: `lot guna ${r2(pat.mult - 0.1)}`, step: pat.stepPrice, mult: r2(pat.mult - 0.1) });
  if (pat.mult > 1.25) opts.push({ label: `lot guna ${r2(pat.mult - 0.2)}`, step: pat.stepPrice, mult: r2(pat.mult - 0.2) });
  opts.push({ label: "step dugna", step: pat.stepPrice * 2, mult: pat.mult });
  if (pat.mult > 1.25) opts.push({ label: `step 50% zyada aur lot guna ${r2(pat.mult - 0.2)}`, step: pat.stepPrice * 1.5, mult: r2(pat.mult - 0.2) });
  const half = usable[Math.floor(usable.length / 2)]?.c.start ?? 0;
  // Cycle kitne bhav-faasle par band hoti hai (ausat bhav se): asli munafa / (kul lot × 1 lot ki keemat)
  const tp = med(usable.map(({ c }) => { const tl = c.entries.reduce((a, e) => a + e.v, 0); return tl > 0 ? c.pnl / (tl * pat.valuePerLot) : 0; }).filter((x) => x > 0));
  const rows: WhatIf[] = opts.map((o) => {
    let worst = 0, wa = 0, wb = 0, late = 0, prof = 0, pa = 0, pb = 0; const depths: number[] = [];
    for (const { c, mae } of usable) {
      const r = ladder(mae, o.step, o.mult, pat.baseLot, pat.valuePerLot, cap);
      depths.push(r.n); worst = Math.min(worst, r.fl);
      if (c.start < half) wa = Math.min(wa, r.fl); else wb = Math.min(wb, r.fl);
      // Der se band: entries ka ausat bhav door chala gaya — wapas aane ke liye zyada chalna padega. Cycle ke andar bhav itna wapas aaya?
      const lots: number[] = []; let lot = pat.baseLot; for (let i = 0; i < r.n; i++) { lots.push(lot); lot *= o.mult; }
      const tot = lots.reduce((a, b) => a + b, 0);
      const avgDist = tot > 0 ? lots.reduce((a, l, i) => a + l * i * o.step, 0) / tot : 0; // pehli entry se ausat bhav ki doori
      const side = c.entries[0].side, p0 = c.entries[0].p;
      const need = p0 - side * avgDist; // yahan tak wapas aana chahiye (barabar)
      let back = false;
      for (let i = 0; i < px.t.length && px.t[i] <= c.end; i++) {
        if (px.t[i] + 900 < c.start) continue;
        if (side > 0 ? px.h[i] / k >= need : px.l[i] / k <= need) { back = true; }
      }
      if (!back) late++;
      else { const p = tp * tot * pat.valuePerLot; prof += p; if (c.start < half) pa += p; else pb += p; } // der se band wali cycle ka munafa nahi gina
    }
    return { label: o.label, step: o.step, mult: o.mult, worstFloat: r2(worst), medDepth: med(depths), maxDepth: Math.max(0, ...depths),
      late: Math.round((late / usable.length) * 100), worstA: r2(wa), worstB: r2(wb), profit: r2(prof), profitA: r2(pa), profitB: r2(pb) };
  });
  return { rows, used: usable.length };
}

export interface Readiness { ready: boolean; checks: Array<{ name: string; ok: boolean; why: string }> }

/** Ye guna (n) lagane par lot ki seedhi waisi hi banti jaisi asal mein dikhi? (dono tareeqe: pichhle lot × n, ya pehla lot × n^k — phir gol) */
function lotSeqMatches(seq: number[], n: number): boolean {
  if (seq.length < 3 || !(seq[0] > 0)) return false;
  const k = Math.min(seq.length, 7), step = seq[0] < 0.1 ? 0.01 : 0.1, rd = (v: number) => Math.round(v / step) * step;
  const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(step * 1.01, b * 0.08);
  let A = seq[0], okA = true, okB = true;
  for (let i = 1; i < k; i++) { A = rd(A * n); if (!close(A, seq[i])) okA = false; if (!close(rd(seq[0] * n ** i), seq[i])) okB = false; }
  return okA || okB;
}

/** Setting ke number trades se milte hain? (step points/pips/bhav mein; lot guna; pehla lot) */
export function matchInputs(inputs: Record<string, string>, pat: Pattern, point: number) {
  const num = (v: string) => { const n = Number(String(v).split("||")[0].trim()); return Number.isFinite(n) ? n : NaN; };
  let step: string | null = null, mult: string | null = null, lot: string | null = null;
  for (const [k, v] of Object.entries(inputs)) {
    const n = num(v); if (!Number.isFinite(n) || n <= 0) continue;
    if (!step && pat.stepPrice > 0) {
      const cands = [n, n * point, n * point * 10];
      if (cands.some((c) => Math.abs(c - pat.stepPrice) / pat.stepPrice < 0.15)) step = k;
    }
    if (!mult && pat.mult > 1.001 && n > 1 && n < 5 && lotSeqMatches(pat.lotSeq, n)) mult = k;
    if (!lot && pat.baseLot > 0 && Math.abs(n - pat.baseLot) < 1e-6 && n < 100) lot = k;
  }
  return { step, mult, lot };
}

export function readinessOf(cy: DCycle[], pat: Pattern, m: { step: string | null; mult: string | null; lot: string | null }, hasInputs: boolean): Readiness {
  const checks: Readiness["checks"] = [];
  const understood = hasInputs && !!m.step && (pat.mult > 1.001 ? !!m.mult : !!m.lot || !!m.step);
  checks.push({ name: "setting ka matlab", ok: understood, why: !hasInputs ? "is EA ki setting abhi nahi mili" : understood ? "setting ke number trades se mil rahe hain" : "setting ke number abhi trades se pakke nahi mil rahe" });
  const bad = cy.length >= 20 && cy.some((c) => c.depth >= Math.max(4, Math.ceil(pat.medDepth * 1.5)));
  checks.push({ name: "bura waqt dekha", ok: bad, why: bad ? "gehri cycles bhi dekh li hain" : cy.length < 20 ? `abhi sirf ${cy.length} cycle dekhi hain` : "abhi koi gehri cycle nahi aayi" });
  const h = Math.floor(cy.length / 2), A = cy.slice(0, h), B = cy.slice(h);
  let same = false;
  if (A.length >= 8 && B.length >= 8) {
    const pa = med(A.map((c) => c.pnl)), pb = med(B.map((c) => c.pnl)), da = med(A.map((c) => c.depth)) || 1, db = med(B.map((c) => c.depth)) || 1;
    same = Math.sign(pa) === Math.sign(pb) && db / da >= 0.5 && db / da <= 2;
  }
  checks.push({ name: "do hisson mein ek jaisa", ok: same, why: same ? "pehle aur baad ke hisse mein bartaav ek jaisa hai" : "pehle aur baad ka bartaav abhi ek jaisa nahi (ya data kam)" });
  return { ready: checks.every((c) => c.ok), checks };
}

/** Sabse achha badlaav: sabse buri floating kam se kam 15% kam, munafa 25% se zyada na ghate, der se band cycles 10 se zyada na badhein,
 *  aur ye fayda data ke dono hisson mein dikhe. Inmein jo floating sabse zyada ghataye. */
export function bestOption(rows: WhatIf[], balance = 0): WhatIf | null {
  const cur = rows[0]; if (!cur) return null;
  // Pehle jaan bachao: maujooda setting par purane bure waqt mein floating balance ke 80% se zyada jaati (account doob sakta tha)
  if (balance > 0 && cur.worstFloat < -balance * 0.8) {
    const safe = rows.slice(1).filter((r) => r.worstFloat >= -balance * 0.8 && r.worstA >= -balance * 0.8 && r.worstB >= -balance * 0.8);
    if (safe.length) return safe.sort((a, b) => b.profit - a.profit)[0];               // bachne wale mein sabse zyada munafa
    const less = rows.slice(1).sort((a, b) => b.worstFloat - a.worstFloat)[0];          // koi nahi bachta — sabse kam nuksaan wala
    return less && less.worstFloat > cur.worstFloat ? less : null;
  }
  let best: WhatIf | null = null;
  for (const r of rows.slice(1)) {
    if (r.late > cur.late + 10) continue;
    if (!(r.worstA > cur.worstA && r.worstB > cur.worstB)) continue; // floating minus mein hai: bada = kam nuksaan
    if (cur.worstFloat < 0 && r.worstFloat < cur.worstFloat * 0.85) continue; // kam se kam 15% fayda (floating minus mein: -45 > -53)
    if (cur.profit > 0 && (r.profit < cur.profit * 0.75 || r.profitA < cur.profitA * 0.75 || r.profitB < cur.profitB * 0.75)) continue; // munafa 25% se zyada na ghate
    if (!best || r.worstFloat > best.worstFloat) best = r;
  }
  return best;
}

/** EA ki MQL5 file se input ke matlab: naam, maujooda/default, comment — sirf andar ke kaam ke liye (kabhi dikhana nahi) */
export function inputMeanings(code: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /^\s*(?:sinput|input)\s+[\w<>:]+\s+(\w+)\s*=\s*([^;]*);\s*(?:\/\/\s*(.*))?$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) && Object.keys(out).length < 200) out[m[1]] = (m[3] || "").trim().slice(0, 120);
  return out;
}

/** EA ki aage ki seedhi (agar EA pending nahi rakhta) — bachne ki doori ke liye nakli pending orders */
export function virtualLadder(pos: Array<{ type: number; volume: number; price_open: number }>, pat: Pattern, n = 12): Array<{ type: number; price: number; volume: number }> {
  if (!pos.length || !(pat.stepPrice > 0)) return [];
  const buys = pos.filter((p) => p.type === 0), sells = pos.filter((p) => p.type === 1);
  const side = buys.length >= sells.length ? buys : sells; if (!side.length) return [];
  const isBuy = side === buys;
  const last = side.reduce((a, p) => (isBuy ? (p.price_open < a.price_open ? p : a) : (p.price_open > a.price_open ? p : a)));
  let lot = Math.max(...side.map((p) => p.volume));
  const out: Array<{ type: number; price: number; volume: number }> = [];
  for (let k = 1; k <= n; k++) {
    lot = Math.round(lot * (pat.mult > 1 ? pat.mult : 1) * 100) / 100 || lot;
    out.push({ type: isBuy ? 2 : 3, price: last.price_open + (isBuy ? -1 : 1) * k * pat.stepPrice, volume: lot }); // buy limit neeche / sell limit upar
  }
  return out;
}
