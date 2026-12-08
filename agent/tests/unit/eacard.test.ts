// v62: EA Card — Naina EA ko khud samajhti hai
import { parseSetFile, parseCodeInputs, meaningOf, words, eaKind, mismatches, overlap, cardText } from "../../src/eacard";
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const set = parseSetFile("; saved on 2026\r\nInpLotSize=0.01||0.01||0.01||0.10||N\r\nInpGridStep=300\r\n  \r\nBad line\r\nInpUseTrail=false||false||0||true||N\r\n");
ok(set.InpLotSize === "0.01" && set.InpGridStep === "300" && set.InpUseTrail === "false" && Object.keys(set).length === 3, "set file: naam=value, '||' ke baad hata, comment/kachra chhoda");
const code = [
  'input group "Entry"',
  "input double InpBaseLotSize = 0.01; // shuru ka lot",
  'input string InpTradeComment = "PPLE";',
  "input int    InpMaxTrades   = 8;",
  "sinput long  InpMagicNumber = 778101; // pehchaan",
  "void OnTick() { int x = 5; }",
].join("\n");
const ci = parseCodeInputs(code);
ok(ci.length === 4 && ci[0].group === "Entry" && ci[0].comment === "shuru ka lot" && ci[1].def === "PPLE" && ci[3].type === "long", "code ke inputs: group, comment, default, type");
ok(words("InpTakeProfit").join(" ") === "take profit" && words("BEPoints").join(" ") === "be points" && words("SL_Trail").join(" ") === "sl trail", "naam shabdon mein");
const k = (n: string, v = "1") => meaningOf(n, v).kism;
ok(k("InpLotSize") === "lot" && k("Lots") === "lot" && k("MaxLot") === "lot", "lot");
ok(k("LotMultiplier") === "mult" && k("LotExponent") === "mult" && k("InpMultiplierFactor") === "mult", "multiplier");
ok(k("InpLinearStep") === "step" || k("InpLotLinearStep") === "lotstep", "lot badhna (linear)");
ok(k("InpGridStep") === "step" && k("PipStep") === "step" && k("InpInitialLevelGap") === "firstgap", "doori");
ok(k("MaxTrades") === "maxtrades" && k("InpLevelsPerSide") === "maxtrades" && k("InpExpansionCount") === "other", "max trades (ExpansionCount galat nahi pakda)");
ok(k("TakeProfit") === "tp" && k("TP") === "tp" && k("StopLoss") === "sl" && k("SL") === "sl" && k("MaxDrawdown") === "sl", "TP / SL");
ok(k("TrailingStart") === "trail" && k("BreakEven") === "be" && k("BEPoints") === "be", "trail / BE");
ok(k("StartHour") === "time" && k("Trend") === "other" && k("InpCapacityThreshold") === "other", "samay ('Trend' mein 'end' nahi, 'Capacity' mein 'cap' nahi)");
ok(k("UseNewsFilter", "true") === "onoff" && k("InpDailyCap") === "target" && k("MaxSpread") === "spread", "chalu/band, daily cap, spread");
ok(meaningOf("Weird", "5", "har cycle ka lakshya $").matlab === "har cycle ka lakshya $" && meaningOf("Weird", "5", "x").pakka, "banane wale ka comment = pakka matlab");
ok(meaningOf("Xyz", "5").kism === "other" && !meaningOf("Xyz", "5").pakka, "anjaan naam: 'saaf nahi', pakka nahi");
const B = { cycles: 30, stepPoints: 300, mult: 2, baseLot: 0.01, medDepth: 3, maxDepth: 11, dual: false, winShare: 0.9, avgPnl: 5 };
const ins = Object.entries({ MaxTrades: "8", LotMultiplier: "1.5", GridStep: "300", Lot: "0.01" }).map(([n, v]) => meaningOf(n, v));
ok(/martingale/.test(eaKind(B, ins).jaat) && !!eaKind(B, ins).khatra, "EA ki jaat: martingale + khatra");
ok(/ladder|hedge/.test(eaKind({ ...B, dual: true }, ins).jaat) && /grid/.test(eaKind({ ...B, mult: 1 }, ins).jaat) && /ek trade/.test(eaKind({ ...B, maxDepth: 1, medDepth: 1 }, ins).jaat), "ladder / grid / ek trade");
ok(/pakka nahi/.test(eaKind({ ...B, cycles: 2 }, ins).jaat), "kam data: jaat pakki nahi");
const mm = mismatches(ins, B, 0.01);
ok(mm.some((x) => /MaxTrades = 8 hai.*11 trade/.test(x)) && mm.some((x) => /LotMultiplier = 1.5 hai.*~2 guna/.test(x)) && !mm.some((x) => /GridStep/.test(x)), "galti pakdi: 8 ki had par 11 trade, 1.5 par 2 guna; sahi doori par galti nahi");
ok(mismatches(ins, { ...B, cycles: 3 }, 0.01).length === 0, "kam data par galti ka ilzaam nahi");
ok(overlap(["A", "b", "C"], ["a", "B", "x", "y"]) === 2 / 3 && overlap([], ["a"]) === 0, "file kis chart ki hai (milaan)");
const t = cardText({ ea: "LadderEA", jaat: eaKind(B, ins), inputs: ins, mismatches: mm, kyaMila: [], kyaDaalein: "" });
ok(/LadderEA: martingale/.test(t) && /MaxTrades 8/.test(t) && /Gadbad dikhi/.test(t) && !/magic/i.test(t), "bolne layak saar");
console.log(fails ? `${fails} FAIL` : "SAB PASS");
process.exit(fails ? 1 : 0);
