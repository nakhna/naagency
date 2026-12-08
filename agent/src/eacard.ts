// v62: EA Card — Naina EA ko khud samajhti hai (bina Gemini): jo mile usi se.
// set file / chart ke inputs (hamesha) + code ke inputs aur comment (kabhi-kabhi) + trades ka bartaav (hamesha)
// -> har input ka matlab, EA ki jaat, aur setting vs asli bartaav ka farq (galti pakadna).
// Ye sab sirf andar ke kaam ke liye — client ko sirf nateeja, file/code kabhi nahi dikhaya jaata.

export interface CodeInput { name: string; type: string; def: string; comment: string; group: string }
export type Kism = "lot" | "mult" | "lotstep" | "step" | "firstgap" | "tp" | "sl" | "trail" | "be" | "maxtrades" | "target" | "risk"
  | "time" | "news" | "spread" | "magic" | "comment" | "slippage" | "days" | "onoff" | "other";
export interface InputMeaning { name: string; value: string; kism: Kism; matlab: string; pakka: boolean }

/** MT5 .set file: "Naam=Value" (optimizer wali "||" ke baad wala hissa chhodo); ";" wali line comment */
export function parseSetFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of String(text || "").replace(/^﻿/, "").split(/\r?\n/)) {
    const ln = raw.trim();
    if (!ln || ln.startsWith(";") || ln.startsWith("#")) continue;
    const i = ln.indexOf("=");
    if (i <= 0) continue;
    const k = ln.slice(0, i).trim();
    if (!/^[A-Za-z_]\w*$/.test(k)) continue;
    out[k] = ln.slice(i + 1).split("||")[0].trim();
    if (Object.keys(out).length >= 400) break;
  }
  return out;
}

/** MQL5 code ke input: naam, type, default, comment (banane wale ki apni bhasha), group */
export function parseCodeInputs(code: string): CodeInput[] {
  const out: CodeInput[] = [];
  let group = "";
  for (const raw of String(code || "").split(/\r?\n/)) {
    const g = raw.match(/^\s*input\s+group\s+"([^"]*)"/);
    if (g) { group = g[1].trim(); continue; }
    const m = raw.match(/^\s*(?:sinput|input)\s+([\w<>:]+)\s+(\w+)\s*=\s*([^;]*);\s*(?:\/\/\s*(.*))?$/);
    if (!m) continue;
    out.push({ type: m[1], name: m[2], def: m[3].trim().replace(/^"|"$/g, ""), comment: (m[4] || "").trim().slice(0, 160), group });
    if (out.length >= 300) break;
  }
  return out;
}

/** Naam ko shabdon mein todo: "InpTakeProfit" -> inp take profit, "BEPoints" -> be points, "SL_Trail" -> sl trail */
export function words(name: string): string[] {
  return String(name).replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").replace(/([A-Za-z])(\d)/g, "$1 $2")
    .split(/[\s_\-]+/).map((w) => w.toLowerCase()).filter(Boolean).filter((w, i) => !(i === 0 && /^(inp|input|in|ext|g|i)$/.test(w)));
}

/** EA ki aam bhasha: shabdon se kism (sabse khaas pehle) */
const RULES: Array<[Kism, (w: Set<string>, j: string) => boolean, string]> = [
  ["magic", (w) => w.has("magic"), "EA ki pehchaan ka number — isi se Naina is EA ki trades alag pehchaanti hai"],
  ["comment", (w) => w.has("comment"), "trade par likha jaane wala naam"],
  ["slippage", (w) => w.has("slippage") || w.has("slip") || w.has("deviation"), "bhav kitna khiske to bhi trade le le"],
  ["mult", (w) => ["multiplier", "mult", "multi", "exponent", "martingale", "martin", "koef", "coef"].some((x) => w.has(x)) || (w.has("lot") && w.has("factor")), "har nayi trade ka lot pichhli ka itna guna"],
  ["lotstep", (w) => (w.has("lot") || w.has("lots")) && ["step", "add", "inc", "increment", "linear"].some((x) => w.has(x)), "har nayi trade mein lot itna badhta hai"],
  ["maxtrades", (w) => (w.has("max") && ["trades", "trade", "orders", "order", "levels", "level", "positions", "pos", "steps"].some((x) => w.has(x))) || (["levels", "level"].some((x) => w.has(x)) && w.has("per")), "zyada se zyada kitni trade / level"],
  ["risk", (w) => w.has("risk"), "balance ka kitna hissa daav par"],
  ["lot", (w) => w.has("lot") || w.has("lots") || w.has("volume"), "trade ka lot"],
  ["firstgap", (w) => ["first", "initial", "start"].some((x) => w.has(x)) && ["gap", "distance", "dist", "step"].some((x) => w.has(x)), "pehli trade/level kitni doori par"],
  ["step", (w) => ["step", "grid", "gap", "distance", "dist", "spacing"].some((x) => w.has(x)), "do trade/level ke beech ki doori (points)"],
  ["trail", (w) => w.has("trail") || w.has("trailing"), "munafe mein aane par SL peechhe-peechhe chalta hai"],
  ["be", (w, j) => w.has("be") || w.has("breakeven") || j.includes("break even"), "munafe mein aane par SL entry par (nuksaan khatam)"],
  ["tp", (w, j) => w.has("tp") || j.includes("take profit"), "kitne munafe par band"],
  ["target", (w) => w.has("target") || w.has("goal") || (w.has("daily") && (w.has("cap") || w.has("profit"))), "munafa/cycle ka lakshya — itna hote hi band"],
  ["sl", (w, j) => w.has("sl") || j.includes("stop loss") || w.has("drawdown") || w.has("dd") || (w.has("max") && w.has("loss")), "kitne nuksaan par band / rok"],
  ["time", (w) => ["hour", "hours", "time", "session", "minute"].some((x) => w.has(x)), "kis samay chalega"],
  ["days", (w) => ["monday", "friday", "weekend", "days"].some((x) => w.has(x)), "kis din chalega"],
  ["news", (w) => w.has("news"), "news ke waqt rokna"],
  ["spread", (w) => w.has("spread"), "spread itne se zyada ho to trade nahi"],
];

export function meaningOf(name: string, value: string, comment = ""): InputMeaning {
  const ws = words(name), w = new Set(ws), j = ws.join(" ");
  const isBool = /^(true|false)$/i.test(String(value).trim());
  for (const [k, test, matlab] of RULES) {
    if (!test(w, j)) continue;
    if (k === "lot" && w.has("max")) return { name, value, kism: "lot", matlab: comment || "lot ki upar ki had", pakka: !!comment };
    if (isBool) return { name, value, kism: "onoff", matlab: comment || matlab + " — chalu/band", pakka: !!comment };
    return { name, value, kism: k, matlab: comment || matlab, pakka: !!comment };
  }
  if (isBool) return { name, value, kism: "onoff", matlab: comment || "koi hissa chalu/band", pakka: !!comment };
  return { name, value, kism: "other", matlab: comment || "naam se matlab saaf nahi", pakka: !!comment };
}

export interface Behaviour { cycles: number; stepPoints: number; mult: number; baseLot: number; medDepth: number; maxDepth: number; dual: boolean; winShare: number; avgPnl: number }

/** EA ki jaat — bartaav se */
export function eaKind(b: Behaviour, inputs: InputMeaning[]): { jaat: string; khatra: string } {
  const has = (k: Kism) => inputs.some((x) => x.kism === k);
  if (b.cycles < 3) return { jaat: "abhi pakka nahi (kam trades dekhi hain)", khatra: "" };
  const deep = b.maxDepth >= 3;
  if (b.dual && deep) return { jaat: "dono taraf ki seedhi (ladder/hedge)", khatra: "dono taraf trade phansne par floating badhti hai" };
  if (deep && b.mult > 1.05) return { jaat: `martingale grid (ulta jaane par lot ~${b.mult} guna)`, khatra: "lambi ek taraf chaal mein lot tezi se badhta hai" };
  if (deep) return { jaat: "grid (barabar lot, tay doori par nayi trade)", khatra: "lambi ek taraf chaal mein trades jamaa hoti hain" };
  if (has("trail") || has("sl")) return { jaat: "ek trade wala (trend/scalper) — SL/TP ke saath", khatra: "" };
  return { jaat: "ek trade wala", khatra: "" };
}

/** Setting kya kehti hai vs EA ne asal mein kya kiya — farq = galti ya koi chhupa niyam */
export function mismatches(inputs: InputMeaning[], b: Behaviour, point: number): string[] {
  const out: string[] = [];
  const num = (v: string) => { const n = Number(String(v).trim()); return Number.isFinite(n) ? n : NaN; };
  if (b.cycles < 5) return out;
  for (const x of inputs) {
    const n = num(x.value);
    if (!Number.isFinite(n)) continue;
    if (x.kism === "maxtrades" && n >= 1 && n < 500 && b.maxDepth > n) out.push(`${x.name} = ${n} hai, par ek cycle mein ${b.maxDepth} trade tak khuli`);
    if (x.kism === "mult" && n > 1 && b.mult > 1 && Math.abs(b.mult - n) / n > 0.2) out.push(`${x.name} = ${n} hai, par lot ~${b.mult} guna badha`);
    if (x.kism === "step" && n > 0 && b.stepPoints > 0 && point > 0) {
      const asPts = [n, n * 10].some((c) => Math.abs(c - b.stepPoints) / b.stepPoints < 0.2);
      if (!asPts && n > 5) out.push(`${x.name} = ${n} hai, par trades ke beech ~${Math.round(b.stepPoints)} points ki doori rahi`);
    }
  }
  return out.slice(0, 5);
}

/** Do input-lists kitni milti hain (upload ki gayi set/code kis chart ki hai) — 0..1 */
export function overlap(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const B = new Set(b.map((x) => x.toLowerCase()));
  return a.filter((x) => B.has(x.toLowerCase())).length / Math.min(a.length, b.length);
}

/** Card se bolne layak chhota saar (Naina ka apna jawab) */
export function cardText(c: { ea: string; jaat: { jaat: string; khatra: string }; inputs: InputMeaning[]; mismatches: string[]; kyaMila: string[]; kyaDaalein: string }): string {
  // sabse zaroori pehle; chalu/band, pehchaan, samay jaisi cheezein bolne mein nahi (poochhne par tool mein sab hai)
  const order: Kism[] = ["lot", "mult", "lotstep", "step", "firstgap", "maxtrades", "sl", "tp", "target", "risk", "trail", "be"];
  const key = c.inputs.filter((x) => order.includes(x.kism)).sort((a, b) => order.indexOf(a.kism) - order.indexOf(b.kism)).slice(0, 4)
    .map((x) => `${x.name} ${x.value} (${x.matlab})`);
  const parts = [`${c.ea}: ${c.jaat.jaat}.`];
  if (key.length) parts.push(`Khaas setting: ${key.join("; ")}.`);
  if (c.jaat.khatra) parts.push(`Dhyan: ${c.jaat.khatra}.`);
  if (c.mismatches.length) parts.push(`Gadbad dikhi: ${c.mismatches[0]}.`);
  if (c.kyaDaalein) parts.push(c.kyaDaalein);
  return parts.join(" ");
}
