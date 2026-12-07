// v56: Account ki poori purani kahani — Reporter ek baar MT5 ki saari history bhejta hai (din-wise jod kar).
// Yahan: (1) us din-saar ko Naina ke apne saar jaisa banana, (2) kahani nikalna: deposit, khaali din, sabse neeche, kab se munafa.

export interface HistDay {
  o: number; ob: number; os: number; c: number; r: number; w: number; l: number; lots: number;
  m: Record<string, [number, number, number]>;                       // magic -> [khuli, band, munafa]
  s: Record<string, [number, number, number, number, number, number, number, number, number, number]>; // sym -> [o,c,buy,sell,w,l,r,best,worst,lots]
}
export type BalOp = [number, number, number, string]; // [ts, type, amount, comment] — type 2 deposit/withdraw, 3 credit, 4 charge, 5 correction, 6 bonus

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Reporter ka din -> Naina ke saar jaisa (report, din_saar sab isi se chalte hain) */
export function histToSummary(day: string, account: string, g: HistDay, nameOf: (magic: number) => string, base: (sym: string) => string) {
  const byStrategy: Record<string, { opens: number; closes: number; realized: number }> = {};
  for (const [mg, v] of Object.entries(g.m || {})) {
    const k = nameOf(Number(mg));
    const b = (byStrategy[k] ||= { opens: 0, closes: 0, realized: 0 });
    b.opens += v[0]; b.closes += v[1]; b.realized = r2(b.realized + v[2]);
  }
  type PairSum = { opens: number; closes: number; buys: number; sells: number; wins: number; losses: number; realized: number; bestWin: number; worstLoss: number; lots: number; eas: string[] };
  const bySymbol: Record<string, PairSum> = {};
  for (const [sym, v] of Object.entries(g.s || {})) {
    const k = base(sym) || sym;
    const b = (bySymbol[k] ||= { opens: 0, closes: 0, buys: 0, sells: 0, wins: 0, losses: 0, realized: 0, bestWin: 0, worstLoss: 0, lots: 0, eas: [] });
    b.opens += v[0]; b.closes += v[1]; b.buys += v[2]; b.sells += v[3]; b.wins += v[4]; b.losses += v[5];
    b.realized = r2(b.realized + v[6]); b.bestWin = Math.max(b.bestWin, v[7]); b.worstLoss = Math.min(b.worstLoss, v[8]); b.lots = r2(b.lots + v[9]);
  }
  return {
    hasData: true, day, account, src: "hist",
    opens: g.o, opensBuy: g.ob, opensSell: g.os, closes: g.c, realized: r2(g.r),
    maxLot: 0, maxFloat: null, maxFloatTs: 0, balanceStart: null, balanceEnd: null, equityEnd: null,
    errorCounts: {}, keywordHits: 0, alertCounts: [], byStrategy, bySymbol, wins: g.w, losses: g.l, logLines: 0,
  };
}

const plus = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const diffDays = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);

export interface Story {
  firstDay: string | null; days: number; tradeDays: number;
  deposits: Array<{ day: string; amount: number; kind: string }>; depositTotal: number; withdrawTotal: number; bonusTotal: number;
  firstDeposit: { day: string; amount: number } | null;
  gaps: Array<{ from: string; to: string; days: number }>;  // trade na hone wale lambe daur (3+ din)
  totalPnl: number;
  lowest: { day: string; cum: number } | null;          // jodta hua munafa sabse neeche kab
  recoveredOn: string | null;                            // neeche se wapas 0 ke upar kab aaya (aur upar raha)
  profitSince: string | null;                            // jis din se lagataar munafe ki raah (sabse neeche ke baad pehla munafe wala din)
  months: Array<{ m: string; pnl: number; trades: number }>;
  bestDay: { day: string; pnl: number } | null; worstDay: { day: string; pnl: number } | null;
  growthPct: number | null;                              // kul munafa / kul deposit
}

/** Din-wise munafa (realized, saar se) + balance ke len-den -> kahani */
export function accountStory(daily: Array<{ day: string; pnl: number; trades: number }>, ops: BalOp[], tz: number, today: string): Story {
  const dayOf = (ts: number) => new Date((ts + tz) * 1000).toISOString().slice(0, 10);
  const deps = ops.filter((o) => o[1] === 2 || o[1] === 6 || o[1] === 3).map((o) => ({
    day: dayOf(o[0]), amount: r2(o[2]), kind: o[1] === 2 ? (o[2] >= 0 ? "deposit" : "withdraw") : o[1] === 6 ? "bonus" : "credit",
  }));
  const depositTotal = r2(deps.filter((d) => d.kind === "deposit").reduce((a, d) => a + d.amount, 0));
  const withdrawTotal = r2(-deps.filter((d) => d.kind === "withdraw").reduce((a, d) => a + d.amount, 0));
  const bonusTotal = r2(deps.filter((d) => d.kind !== "deposit" && d.kind !== "withdraw").reduce((a, d) => a + d.amount, 0));
  const fd = deps.find((d) => d.kind === "deposit") || null;
  const tr = daily.filter((d) => d.trades > 0 || d.pnl !== 0).sort((a, b) => (a.day < b.day ? -1 : 1));
  const firstDay = [fd?.day, tr[0]?.day].filter(Boolean).sort()[0] || null;
  const gaps: Story["gaps"] = [];
  for (let i = 1; i < tr.length; i++) {
    const g = diffDays(tr[i - 1].day, tr[i].day) - 1;
    if (g >= 3) gaps.push({ from: plus(tr[i - 1].day, 1), to: plus(tr[i].day, -1), days: g });
  }
  if (tr.length) { const g = diffDays(tr[tr.length - 1].day, today) - 1; if (g >= 3) gaps.push({ from: plus(tr[tr.length - 1].day, 1), to: plus(today, -1), days: g }); }
  let cum = 0, lowest: Story["lowest"] = null;
  const curve: Array<{ day: string; cum: number }> = [];
  for (const d of tr) { cum = r2(cum + d.pnl); curve.push({ day: d.day, cum }); if (!lowest || cum < lowest.cum) lowest = { day: d.day, cum }; }
  let recoveredOn: string | null = null, profitSince: string | null = null;
  if (lowest && lowest.cum < 0) {
    const i0 = curve.findIndex((c) => c.day === lowest!.day);
    for (let i = i0 + 1; i < curve.length; i++) if (curve[i].cum >= 0 && curve.slice(i).every((c) => c.cum >= 0)) { recoveredOn = curve[i].day; break; }
    const nx = tr.slice(i0 + 1).find((d) => d.pnl > 0); profitSince = nx ? nx.day : null;
  } else if (curve.length) { const p = tr.find((d) => d.pnl > 0); profitSince = p ? p.day : null; }
  const mm = new Map<string, { pnl: number; trades: number }>();
  for (const d of tr) { const k = d.day.slice(0, 7); const x = mm.get(k) || { pnl: 0, trades: 0 }; x.pnl = r2(x.pnl + d.pnl); x.trades += d.trades; mm.set(k, x); }
  const months = [...mm.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-24).map(([m, v]) => ({ m, ...v }));
  let bestDay: Story["bestDay"] = null, worstDay: Story["worstDay"] = null;
  for (const d of tr) { if (!bestDay || d.pnl > bestDay.pnl) bestDay = { day: d.day, pnl: r2(d.pnl) }; if (!worstDay || d.pnl < worstDay.pnl) worstDay = { day: d.day, pnl: r2(d.pnl) }; }
  return {
    firstDay, days: firstDay ? diffDays(firstDay, today) + 1 : 0, tradeDays: tr.length,
    deposits: deps.slice(-30), depositTotal, withdrawTotal, bonusTotal, firstDeposit: fd ? { day: fd.day, amount: fd.amount } : null,
    gaps: gaps.sort((a, b) => b.days - a.days).slice(0, 6).sort((a, b) => (a.from < b.from ? -1 : 1)),
    totalPnl: r2(cum), lowest, recoveredOn, profitSince, months, bestDay, worstDay,
    growthPct: depositTotal > 0 ? r2((cum / depositTotal) * 100) : null,
  };
}

/** Bolne/likhne layak chhoti kahani (bina Gemini ke) */
export function storyText(s: Story, money: (n: number) => string): string {
  if (!s.firstDay) return "Is account ka purana hisaab abhi mere paas nahi aaya hai.";
  const p: string[] = [];
  p.push(`Account ${s.firstDay} se chal raha hai (${s.days} din, jinmein ${s.tradeDays} din trade hui).`);
  if (s.firstDeposit) p.push(`Pehla deposit ${s.firstDeposit.day} ko ${s.firstDeposit.amount} ka.`);
  if (s.depositTotal || s.withdrawTotal) p.push(`Kul deposit ${s.depositTotal}${s.withdrawTotal ? `, nikala ${s.withdrawTotal}` : ""}${s.bonusTotal ? `, bonus/credit ${s.bonusTotal}` : ""}.`);
  p.push(`Ab tak band hui trades se kul ${money(s.totalPnl)}${s.growthPct !== null ? ` (deposit ka ${s.growthPct}%)` : ""}.`);
  if (s.lowest && s.lowest.cum < 0) {
    p.push(`Sabse neeche ${s.lowest.day} ko gaya tha — tab tak ${money(s.lowest.cum)}.`);
    if (s.profitSince) p.push(`Wahan se ${s.profitSince} se upar aana shuru hua${s.recoveredOn ? `, aur ${s.recoveredOn} ko nuksaan poora hokar munafe mein aaya` : ", par abhi kul nuksaan poora nahi hua"}.`);
  }
  if (s.gaps.length) p.push(`Trade na hone wale lambe daur: ${s.gaps.slice(0, 3).map((g) => `${g.from} se ${g.to} (${g.days} din)`).join("; ")}.`);
  return p.join(" ");
}
