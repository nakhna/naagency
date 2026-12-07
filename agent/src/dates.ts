// v49: Sawal ke shabdon se din-daayra (Naina khud samjhe, Gemini ki zaroorat nahi)
// Misal (aaj 2026-12-07 Somvaar): "is hafte" -> 07 Dec..07 Dec, "pichhle hafte" -> 30 Nov..06 Dec,
// "pichhle mahine" -> 01 Nov..30 Nov, "5 december" -> 05 Dec, "pichhle 3 din" -> 04 Dec..07 Dec

export type DayRange = { from: string; to: string; label: string; today: boolean };

const MON: Array<[RegExp, number, string]> = [
  [/^(jan|january|janvari|janwari|जनवरी)$/, 1, "January"],
  [/^(feb|february|farvari|farwari|फरवरी)$/, 2, "February"],
  [/^(mar|march|मार्च)$/, 3, "March"],
  [/^(apr|april|aprail|अप्रैल)$/, 4, "April"],
  [/^(may|mai|मई)$/, 5, "May"],
  [/^(jun|june|joon|जून)$/, 6, "June"],
  [/^(jul|july|julai|जुलाई)$/, 7, "July"],
  [/^(aug|august|agast|अगस्त)$/, 8, "August"],
  [/^(sep|sept|september|सितंबर|सितम्बर)$/, 9, "September"],
  [/^(oct|october|aktubar|अक्टूबर)$/, 10, "October"],
  [/^(nov|november|navambar|नवंबर|नवम्बर)$/, 11, "November"],
  [/^(dec|december|disambar|दिसंबर|दिसम्बर)$/, 12, "December"],
];
const MON_WORD = "(jan|january|janvari|janwari|जनवरी|feb|february|farvari|farwari|फरवरी|mar|march|मार्च|apr|april|aprail|अप्रैल|may|mai|मई|jun|june|joon|जून|jul|july|julai|जुलाई|aug|august|agast|अगस्त|sep|sept|september|सितंबर|सितम्बर|oct|october|aktubar|अक्टूबर|nov|november|navambar|नवंबर|नवम्बर|dec|december|disambar|दिसंबर|दिसम्बर)";
const monOf = (w: string) => MON.find(([rx]) => rx.test(w));

const D = (s: string) => new Date(s + "T00:00:00Z");
const S = (d: Date) => d.toISOString().slice(0, 10);
const add = (s: string, n: number) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return S(d); };
const short = (s: string) => { const d = D(s); return `${d.getUTCDate()} ${MON[d.getUTCMonth()][2].slice(0, 3)}`; };
const lastDayOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1-12
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/**
 * q: chhote akshar, shabdon ke beech ek space, aage-peeche space (" is hafte ka profit ").
 * Lautata hai: daayra | null (koi samay-shabd nahi = aaj) | "bad" (samay ki baat hai par samajh nahi aayi -> Gemini/mana).
 */
export function parseRange(q: string, today: string): DayRange | null | "bad" {
  const [Y, M, Dd] = today.split("-").map(Number);
  const w = (...x: string[]) => x.some((t) => q.includes(" " + t + " "));
  const ago = w("pichhle", "pichle", "pichhli", "pichli", "last", "previous", "पिछले", "पिछली", "pichhla", "pichla", "पिछला");
  const range = (from: string, to: string, label: string): DayRange => {
    const multi = from !== to;
    return { from, to, label: multi ? `${label} (${short(from)} – ${short(to)})` : label, today: to === today };
  };
  let rest = q;

  // 1) "5 december" / "december 5" / "5 dec 2026"
  const m1 = q.match(new RegExp(` (\\d{1,2}) ${MON_WORD}(?: (\\d{4}))? `)) || null;
  const m2 = m1 ? null : q.match(new RegExp(` ${MON_WORD} (\\d{1,2})(?: (\\d{4}))? `));
  if (m1 || m2) {
    const day = Number(m1 ? m1[1] : m2![2]), mo = monOf(m1 ? m1[2] : m2![1])!;
    let y = Number((m1 ? m1[3] : m2![3]) || Y);
    if (!(m1 ? m1[3] : m2![3]) && (mo[1] > M || (mo[1] === M && day > Dd))) y--; // aage ki tareekh = pichhle saal ki
    if (day < 1 || day > lastDayOf(y, mo[1])) return "bad";
    rest = rest.replace((m1 || m2)![0], " ");
    if (/\d/.test(rest.replace(/ [a-z]+\d+[a-z0-9]* /g, " "))) return "bad"; // "1 se 5 december" jaisa -> samajh nahi
    const d = ymd(y, mo[1], day);
    return range(d, d, `${day} ${mo[2]}`);
  }
  // 2) "5 tareekh" (is mahine ki; aage ho to pichhle mahine ki)
  const m3 = q.match(/ (\d{1,2}) (tareekh|tarikh|tarik|tareek|तारीख|tarikh ko|date) /);
  if (m3) {
    const day = Number(m3[1]);
    let y = Y, mo = M;
    if (day > Dd) { mo--; if (mo < 1) { mo = 12; y--; } }
    if (day < 1 || day > lastDayOf(y, mo)) return "bad";
    rest = rest.replace(m3[0], " ");
    if (/\d/.test(rest.replace(/ [a-z]+\d+[a-z0-9]* /g, " "))) return "bad";
    const d = ymd(y, mo, day);
    return range(d, d, `${day} ${MON[mo - 1][2]}`);
  }
  // 3) "pichhle 3 din / hafte / mahine"
  const m4 = q.match(/ (\d{1,2}) (din|dino|dinon|days|day|दिन|hafte|hafton|hafta|weeks|week|हफ्ते|mahine|mahino|mahinon|months|month|महीने) /);
  if (m4) {
    const n = Number(m4[1]);
    rest = rest.replace(m4[0], " ");
    if (/\d/.test(rest.replace(/ [a-z]+\d+[a-z0-9]* /g, " "))) return "bad";
    if (n < 1 || n > 45 * 3) return "bad";
    const unit = m4[2];
    if (/^(din|dino|dinon|days|day|दिन)$/.test(unit)) return range(add(today, -n), today, `Pichhle ${n} din`);
    if (/^(hafte|hafton|hafta|weeks|week|हफ्ते)$/.test(unit)) return range(add(today, -7 * n), today, `Pichhle ${n} hafte`);
    let y = Y, mo = M - n; while (mo < 1) { mo += 12; y--; }
    return range(ymd(y, mo, Math.min(Dd, lastDayOf(y, mo))), today, `Pichhle ${n} mahine`);
  }
  // Bache hue ank (pair naam jaise US30 chhod kar) = koi aur tareekh -> samajh nahi
  if (/\d/.test(q.replace(/ [a-z]+\d+[a-z0-9]* /g, " "))) return "bad";

  // 4) hafta
  if (w("hafte", "hafta", "hafte ka", "week", "हफ्ते", "हफ़्ते", "हफ्ता")) {
    const dow = (D(today).getUTCDay() + 6) % 7; // Somvaar = 0
    const mon = add(today, -dow);
    if (ago) return range(add(mon, -7), add(mon, -1), "Pichhle hafte");
    return range(mon, today, "Is hafte");
  }
  // 5) mahina
  if (w("mahine", "mahina", "month", "महीने", "महीना")) {
    if (ago) { let y = Y, mo = M - 1; if (mo < 1) { mo = 12; y--; } return range(ymd(y, mo, 1), ymd(y, mo, lastDayOf(y, mo)), "Pichhle mahine"); }
    return range(ymd(Y, M, 1), today, "Is mahine");
  }
  // 6) saal
  if (w("saal", "sal", "year", "साल")) {
    if (ago) return range(ymd(Y - 1, 1, 1), ymd(Y - 1, 12, 31), "Pichhle saal");
    return range(ymd(Y, 1, 1), today, "Is saal");
  }
  // 7) aaj / kal / parson
  if (w("parson", "parso", "परसों")) { const d = add(today, -2); return range(d, d, "Parson"); }
  if (w("kal", "yesterday", "कल")) { const d = add(today, -1); return range(d, d, "Kal"); }
  if (ago) return "bad"; // "pichhle" kaha par kya pichhla — samajh nahi
  return null;
}
