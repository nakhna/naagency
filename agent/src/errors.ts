// PPLE Monitor — error pehchaan aur Hindi matlab
// Version 1

/** MT5 trade server retcodes ka Hindi matlab. 10008/10009/10010 kamyabi hain, error nahi. */
export const RETCODE_HI: Record<string, string> = {
  "10004": "Requote — broker ne naya bhav diya, order nahi laga",
  "10006": "Broker ne order mana kar diya",
  "10007": "Order cancel ho gaya",
  "10011": "Order process karte waqt galti hui",
  "10012": "Order ka waqt khatam (timeout)",
  "10013": "Galat order request",
  "10014": "Galat lot size — broker yeh lot nahi le raha",
  "10015": "Galat price",
  "10016": "Galat SL ya TP — price ke bahut paas ya galat jagah",
  "10017": "Trading band hai (is symbol ya account par)",
  "10018": "Market band hai",
  "10019": "Paisa kam hai — margin nahi bacha",
  "10020": "Price badal gaya",
  "10021": "Bhav (quotes) nahi mil rahe",
  "10022": "Pending order ki expiry galat",
  "10023": "Order ki haalat badal gayi",
  "10024": "Bahut zyada requests — broker ne roka",
  "10025": "Request mein koi badlav nahi tha",
  "10026": "Broker ne auto trading band kar rakhi hai",
  "10027": "MT5 mein AutoTrading band hai",
  "10028": "Request lock hai, process ho rahi hai",
  "10029": "Order ya position freeze hai (price ke bahut paas)",
  "10030": "Galat fill type",
  "10031": "Broker se connection nahi hai",
  "10032": "Yeh kaam sirf real account par hota hai",
  "10033": "Pending orders ki had poori ho gayi",
  "10034": "Symbol par lot ki had poori ho gayi",
  "10035": "Galat ya mana kiya hua order type",
  "10036": "Position pehle hi band ho chuki hai",
  "10038": "Band karne ka lot position se zyada hai",
  "10039": "Is position ka close order pehle se hai",
  "10040": "Broker ki orders/positions ki had poori ho gayi — nayi pending nahi lag rahi",
  "10041": "Pending order activate karne ki request mana hui",
  "10042": "Is symbol par sirf Buy allowed hai",
  "10043": "Is symbol par sirf Sell allowed hai",
  "10044": "Is symbol par sirf position band karna allowed hai",
  "10045": "FIFO qaide ki wajah se band nahi hua",
  "10046": "Hedge (ulti position) allowed nahi hai",
};

const OK_CODES = new Set(["10008", "10009", "10010"]);

/** Journal ke bracket wale shabd, jaise "[Invalid volume]" */
const BRACKET_HI: Array<[RegExp, string, string]> = [
  [/\[invalid volume\]/i, "10014", RETCODE_HI["10014"]],
  [/\[invalid stops\]/i, "10016", RETCODE_HI["10016"]],
  [/\[invalid price\]/i, "10015", RETCODE_HI["10015"]],
  [/\[no money\]|not enough money/i, "10019", RETCODE_HI["10019"]],
  [/\[market (is )?closed\]|market is closed/i, "10018", RETCODE_HI["10018"]],
  [/\[trade (is )?disabled\]|trade is disabled/i, "10017", RETCODE_HI["10017"]],
  [/\[too many (orders|requests)\]/i, "10040", RETCODE_HI["10040"]],
  [/\[requote\]/i, "10004", RETCODE_HI["10004"]],
  [/\[off quotes\]|\[no prices\]/i, "10021", RETCODE_HI["10021"]],
  [/\[frozen\]/i, "10029", RETCODE_HI["10029"]],
  [/\[rejected\]/i, "10006", RETCODE_HI["10006"]],
  [/\[timeout\]/i, "10012", RETCODE_HI["10012"]],
];

/** EA ke code ke runtime errors aur terminal ki galtiyan */
const OTHER: Array<[RegExp, string, string]> = [
  [/array out of range/i, "array", "EA ke code mein galti (array out of range) — MT5 ne EA band kar diya hoga"],
  [/zero divide/i, "zerodiv", "EA ke code mein galti (zero divide) — MT5 ne EA band kar diya hoga"],
  [/invalid pointer/i, "pointer", "EA ke code mein galti (invalid pointer)"],
  [/stack overflow/i, "stack", "EA ke code mein galti (stack overflow)"],
  [/critical (runtime )?error/i, "critical", "EA mein critical error — EA ruk gaya hoga"],
  [/connection to .* lost|connection lost/i, "conn", "Broker se connection toot gaya"],
  [/automated trading is disabled|autotrading (is )?disabled|automated trading disabled/i, "algo_off", "MT5 mein AutoTrading band ho gaya"],
  [/expert .* removed|expert removed/i, "ea_removed", "EA chart se hat gaya"],
  [/initialization failed|init failed|oninit .*failed/i, "init", "EA shuru nahi ho paya (init failed)"],
  [/cannot load|failed to load/i, "load", "EA ya file load nahi hui"],
  [/account .*disabled|invalid account|authorization failed/i, "auth", "Account login mein dikkat"],
];

export interface DetectedError {
  key: string; // dedupe ke liye pehchaan, jaise "10040" ya "conn"
  hindi: string; // Hindi matlab
}

/**
 * Ek log line dekh kar batao ki usme error hai ya nahi.
 * Sirf asli galti pakdi jaati hai; kamyabi wale codes (10008/10009/10010) chhod diye jaate hain.
 */
export function detectError(line: string): DetectedError | null {
  // 1) Seedha retcode likha ho
  const m = line.match(/retcode\s*[=:]?\s*(\d{5})/i) || line.match(/\b(100[0-4]\d)\b/);
  if (m) {
    const code = m[1];
    if (OK_CODES.has(code)) return null;
    if (RETCODE_HI[code]) {
      // "100xx" sirf tab maano jab line mein galti ka ishara ho, warna price/ticket bhi ho sakta hai
      const looksErr = /retcode|error|fail|reject|invalid|err\b|code/i.test(line);
      if (looksErr) return { key: code, hindi: RETCODE_HI[code] };
    }
  }
  // 2) Journal ka bracket wala reason
  if (/failed|error|rejected/i.test(line)) {
    for (const [re, key, hi] of BRACKET_HI) if (re.test(line)) return { key, hindi: hi };
  }
  // 3) Baaki terminal/EA ki galtiyan
  for (const [re, key, hi] of OTHER) if (re.test(line)) return { key, hindi: hi };
  // 4) Aam "failed"/"error" line jo upar kisi mein nahi aayi
  if (/\b(failed|error)\b/i.test(line) && !/\berror\s*[:=]?\s*0\b|no error|errors?:\s*0/i.test(line)) {
    return { key: "other", hindi: "Log mein ek galti likhi hai" };
  }
  return null;
}
