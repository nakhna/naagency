// Naina — trade data ki gehri samajh (Version 26)
// "Cycle" = ek EA (account + magic + symbol) ki ek poori baari: jab koi trade khuli na ho aur pehli trade khule,
// tab se le kar jab us EA ki saari trades band ho jaayein (phir se khaali) tak. Misal: PPLE ne 10:02 par pehli Buy kholi,
// ladder mein 7 trades aur khuli, 11:40 par sab band — yeh ek cycle; 11:55 par nayi pehli trade = agli cycle.

export interface DealRow {
  account: string; ticket: number; ts: number; day: string; symbol: string; side: string; entry: string;
  volume: number; price: number; profit: number; swap: number; commission: number; magic: number; comment: string; position_id: number;
}

export interface Cycle {
  no: number;               // is EA ki kaunsi cycle (data mein shuru se gin kar)
  account: string; ea: string; magic: number; symbol: string;
  start: number; end: number | null;          // unix sec; end null = abhi chal rahi
  startDay: string; endDay: string | null;
  minutes: number;          // kitni der chali (chal rahi ho to ab tak)
  entries: number; buys: number; sells: number;
  exits: number;
  firstLot: number; biggestLot: number; totalLots: number;
  maxOpen: number;          // ek saath sabse zyada khuli trades
  maxOpenLots: number;      // ek saath sabse zyada khule lot
  lowPrice: number; highPrice: number; levels: number; // entry bhav ka daayra, kitne alag bhav par entry
  pnl: number;              // munafa/nuksaan (profit + swap + commission) — chal rahi ho to ab tak ka band hua hissa
  costs: number;            // swap + commission
  maxDrawdown: number | null; // cycle ke dauraan account ka sabse kam floating (account star par — ek account mein kai EA hon to milajula)
  status: "munafa" | "nuksaan" | "barabar" | "chal rahi";
  partial: boolean;         // shuru ka data nahi tha (Reporter beech mein laga) — ginti adhoori ho sakti hai
  closeNote: string;        // aakhri band hone wali trades ka comment (jaise tp / sl / EA ka likha)
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Saari deals se cycles banao. dayOf: unix sec -> din (user ke time zone mein). eaName: magic ka naam. */
export function computeCycles(deals: DealRow[], dayOf: (ts: number) => string, eaName: (magic: number) => string, nowSec: number): Cycle[] {
  const groups = new Map<string, DealRow[]>();
  for (const d of deals) {
    const k = `${d.account}|${d.magic}|${d.symbol}`;
    let g = groups.get(k); if (!g) groups.set(k, g = []);
    g.push(d);
  }
  const out: Cycle[] = [];
  for (const [, list] of groups) {
    list.sort((a, b) => a.ts - b.ts || a.ticket - b.ticket);
    const open = new Map<number, { vol: number; side: string }>();
    let cur: Cycle | null = null, no = 0, closeNotes: string[] = [];
    const startCycle = (d: DealRow, partial: boolean): Cycle => ({
      no: ++no, account: d.account, ea: eaName(d.magic), magic: d.magic, symbol: d.symbol,
      start: d.ts, end: null, startDay: dayOf(d.ts), endDay: null, minutes: 0,
      entries: 0, buys: 0, sells: 0, exits: 0, firstLot: d.volume, biggestLot: 0, totalLots: 0, maxOpen: 0, maxOpenLots: 0,
      lowPrice: Infinity, highPrice: -Infinity, levels: 0, pnl: 0, costs: 0, maxDrawdown: null, status: "chal rahi", partial, closeNote: "",
    });
    const prices = new Set<number>();
    const finish = (c: Cycle, endTs: number | null) => {
      c.end = endTs; c.endDay = endTs === null ? null : dayOf(endTs);
      c.minutes = Math.max(0, Math.round(((endTs ?? nowSec) - c.start) / 60));
      c.levels = prices.size; prices.clear();
      if (!isFinite(c.lowPrice)) { c.lowPrice = 0; c.highPrice = 0; }
      c.pnl = r2(c.pnl); c.costs = r2(c.costs); c.totalLots = r2(c.totalLots); c.maxOpenLots = r2(c.maxOpenLots);
      c.status = endTs === null ? "chal rahi" : c.pnl > 0.004 ? "munafa" : c.pnl < -0.004 ? "nuksaan" : "barabar";
      c.closeNote = [...new Set(closeNotes.filter(Boolean))].slice(0, 3).join(", ");
      closeNotes = [];
      out.push(c); // maxDrawdown baad mein (sirf jo cycles jawab mein jaayengi) — server floats se bharta hai
    };
    for (const d of list) {
      const money = (d.profit || 0) + (d.swap || 0) + (d.commission || 0);
      if (d.entry === "in") {
        if (!cur) cur = startCycle(d, false);
        open.set(d.position_id, { vol: (open.get(d.position_id)?.vol || 0) + d.volume, side: d.side });
        cur.entries++; if (d.side === "Buy") cur.buys++; else cur.sells++;
        cur.totalLots += d.volume; cur.biggestLot = Math.max(cur.biggestLot, d.volume);
        cur.lowPrice = Math.min(cur.lowPrice, d.price); cur.highPrice = Math.max(cur.highPrice, d.price); prices.add(d.price);
      } else {
        // out / out_by / inout: khuli trade (position) kam / band
        if (!cur) cur = startCycle(d, true); // iski khulne wali deal data mein nahi (Reporter baad mein laga)
        const p = open.get(d.position_id);
        if (p) {
          p.vol = r2(p.vol - d.volume);
          if (p.vol <= 0.0000001) open.delete(d.position_id);
        } else cur.partial = true;
        if (d.entry === "inout") { // ulat gayi: bacha hua hissa ulti taraf khula
          open.set(d.position_id, { vol: d.volume, side: d.side });
        }
        cur.exits++;
        if (d.comment) closeNotes.push(d.comment);
      }
      cur.pnl += money; cur.costs += (d.swap || 0) + (d.commission || 0);
      let lots = 0; for (const v of open.values()) lots += v.vol;
      cur.maxOpen = Math.max(cur.maxOpen, open.size); cur.maxOpenLots = Math.max(cur.maxOpenLots, lots);
      if (open.size === 0) { finish(cur, d.ts); cur = null; }
    }
    if (cur) finish(cur, null);
  }
  out.sort((a, b) => a.start - b.start);
  return out;
}

/** Cycles ka saar (ginti, munafa, sabse badi/lambi…) — EA ke hisaab se bhi */
export function cycleStats(cs: Cycle[]) {
  const done = cs.filter((c) => c.end !== null);
  const sum = (a: Cycle[], f: (c: Cycle) => number) => r2(a.reduce((x, c) => x + f(c), 0));
  const pick = (a: Cycle[], f: (c: Cycle) => number, max = true) => a.length ? a.reduce((b, c) => (max ? f(c) > f(b) : f(c) < f(b)) ? c : b) : null;
  const brief = (c: Cycle | null) => c && { no: c.no, account: c.account, ea: c.ea, symbol: c.symbol, start: c.start, end: c.end, minutes: c.minutes, entries: c.entries, pnl: c.pnl, maxDrawdown: c.maxDrawdown };
  const byEa = new Map<string, Cycle[]>();
  for (const c of cs) { const k = `${c.account} · ${c.ea} · ${c.symbol}`; let a = byEa.get(k); if (!a) byEa.set(k, a = []); a.push(c); }
  return {
    cycles: cs.length, poori: done.length, chalRahi: cs.length - done.length,
    munafa: done.filter((c) => c.status === "munafa").length, nuksaan: done.filter((c) => c.status === "nuksaan").length,
    kulPnl: sum(cs, (c) => c.pnl), kulKharcha: sum(cs, (c) => c.costs),
    ausatPnl: done.length ? r2(sum(done, (c) => c.pnl) / done.length) : 0,
    ausatMinute: done.length ? Math.round(done.reduce((x, c) => x + c.minutes, 0) / done.length) : 0,
    ausatTrades: done.length ? r2(done.reduce((x, c) => x + c.entries, 0) / done.length) : 0,
    sabseBadaMunafa: brief(pick(done, (c) => c.pnl)), sabseBadaNuksaan: brief(pick(done, (c) => c.pnl, false)),
    sabseLambi: brief(pick(done, (c) => c.minutes)), sabseZyadaTrades: brief(pick(cs, (c) => c.entries)),
    sabseGehraDrawdown: brief(pick(cs.filter((c) => c.maxDrawdown !== null), (c) => c.maxDrawdown as number, false)),
    eaWise: [...byEa.entries()].map(([k, a]) => ({ ea: k, cycles: a.length, pnl: sum(a, (c) => c.pnl), munafa: a.filter((c) => c.status === "munafa").length, nuksaan: a.filter((c) => c.status === "nuksaan").length, chalRahi: a.filter((c) => c.end === null).length })),
  };
}

/** Kisi bhi din-daayre ki trades ka hisaab: din-wise, EA-wise, symbol-wise, sabse badi jeet/haar, aakhri trades */
export function tradeStats(ds: DealRow[], eaName: (magic: number) => string) {
  const money = (d: DealRow) => (d.profit || 0) + (d.swap || 0) + (d.commission || 0);
  const group = (key: (d: DealRow) => string) => {
    const m = new Map<string, { khuli: number; band: number; lot: number; pnl: number; jeet: number; haar: number }>();
    for (const d of ds) {
      const k = key(d); let g = m.get(k); if (!g) m.set(k, g = { khuli: 0, band: 0, lot: 0, pnl: 0, jeet: 0, haar: 0 });
      if (d.entry === "in") { g.khuli++; g.lot += d.volume; } else { g.band++; const p = money(d); if (p > 0) g.jeet++; else if (p < 0) g.haar++; }
      g.pnl += money(d);
    }
    return [...m.entries()].map(([k, g]) => ({ k, ...g, lot: r2(g.lot), pnl: r2(g.pnl) }));
  };
  const outs = ds.filter((d) => d.entry !== "in");
  const top = (asc: boolean) => [...outs].sort((a, b) => asc ? money(a) - money(b) : money(b) - money(a)).slice(0, 3)
    .map((d) => ({ ts: d.ts, account: d.account, ea: eaName(d.magic), symbol: d.symbol, lot: d.volume, pnl: r2(money(d)), comment: d.comment }));
  return {
    kulDeals: ds.length, khuli: ds.filter((d) => d.entry === "in").length, band: outs.length,
    kulPnl: r2(ds.reduce((x, d) => x + money(d), 0)),
    dinWise: group((d) => d.day), eaWise: group((d) => `${d.account} · ${eaName(d.magic)}`), symbolWise: group((d) => d.symbol),
    sabseBadiJeet: top(false), sabseBadiHaar: top(true),
    aakhriTrades: [...ds].sort((a, b) => b.ts - a.ts).slice(0, 15).map((d) => ({ ts: d.ts, account: d.account, ea: eaName(d.magic), symbol: d.symbol, side: d.side, entry: d.entry, lot: d.volume, price: d.price, pnl: r2(money(d)), comment: d.comment })),
  };
}
