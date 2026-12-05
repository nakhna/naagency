// Naina — error pehchaan aur matlab
// Version 6

/** MT5 trade server retcodes ka matlab (English, kyunki alerts English mein). 10008/10009/10010 kamyabi hain, error nahi. */
export const RETCODE_EN: Record<string, string> = {
  "10004": "requote, the broker gave a new price and the order was not placed",
  "10006": "the broker rejected the order",
  "10007": "the order was cancelled",
  "10011": "error while processing the order",
  "10012": "the order timed out",
  "10013": "invalid order request",
  "10014": "invalid lot size, the broker does not accept this volume",
  "10015": "invalid price",
  "10016": "invalid stop loss or take profit",
  "10017": "trading is disabled for this symbol or account",
  "10018": "the market is closed",
  "10019": "not enough money, no free margin",
  "10020": "the price changed",
  "10021": "no price quotes",
  "10022": "invalid pending order expiry",
  "10023": "the order state changed",
  "10024": "too many requests, the broker is throttling",
  "10025": "no changes in the request",
  "10026": "auto trading is disabled by the broker",
  "10027": "AutoTrading is turned off in MT5",
  "10028": "the request is locked for processing",
  "10029": "the order or position is frozen, too close to the price",
  "10030": "invalid order filling type",
  "10031": "no connection to the broker",
  "10032": "this operation is allowed only on live accounts",
  "10033": "pending order limit reached",
  "10034": "volume limit for the symbol reached",
  "10035": "invalid or prohibited order type",
  "10036": "the position is already closed",
  "10038": "close volume is larger than the position",
  "10039": "a close order for this position already exists",
  "10040": "broker order and position limit reached, new pending orders cannot be placed",
  "10041": "pending order activation was rejected",
  "10042": "only buy orders are allowed on this symbol",
  "10043": "only sell orders are allowed on this symbol",
  "10044": "only closing positions is allowed on this symbol",
  "10045": "position close not allowed by the FIFO rule",
  "10046": "opposite (hedge) positions are not allowed",
};

const OK_CODES = new Set(["10008", "10009", "10010"]);

/** Journal ke bracket wale shabd, jaise "[Invalid volume]" */
const BRACKET: Array<[RegExp, string, string]> = [
  [/\[invalid volume\]/i, "10014", RETCODE_EN["10014"]],
  [/\[invalid stops\]/i, "10016", RETCODE_EN["10016"]],
  [/\[invalid price\]/i, "10015", RETCODE_EN["10015"]],
  [/\[no money\]|not enough money/i, "10019", RETCODE_EN["10019"]],
  [/\[market (is )?closed\]|market is closed/i, "10018", RETCODE_EN["10018"]],
  [/\[trade (is )?disabled\]|trade is disabled/i, "10017", RETCODE_EN["10017"]],
  [/\[too many (orders|requests)\]/i, "10040", RETCODE_EN["10040"]],
  [/\[requote\]/i, "10004", RETCODE_EN["10004"]],
  [/\[off quotes\]|\[no prices\]/i, "10021", RETCODE_EN["10021"]],
  [/\[frozen\]/i, "10029", RETCODE_EN["10029"]],
  [/\[rejected\]/i, "10006", RETCODE_EN["10006"]],
  [/\[timeout\]/i, "10012", RETCODE_EN["10012"]],
];

/** EA ke code ke runtime errors aur terminal ki galtiyan */
const OTHER: Array<[RegExp, string, string]> = [
  [/array out of range/i, "array", "EA code error (array out of range), MT5 has probably stopped the EA"],
  [/zero divide/i, "zerodiv", "EA code error (zero divide), MT5 has probably stopped the EA"],
  [/invalid pointer/i, "pointer", "EA code error (invalid pointer)"],
  [/stack overflow/i, "stack", "EA code error (stack overflow)"],
  [/critical (runtime )?error/i, "critical", "critical error in the EA, it has probably stopped"],
  [/connection to .* lost|connection lost/i, "conn", "connection to broker lost"],
  [/automated trading is disabled|autotrading (is )?disabled|automated trading disabled/i, "algo_off", "AutoTrading was turned off in MT5"],
  [/expert .* removed|expert removed/i, "ea_removed", "the EA was removed from the chart"],
  [/initialization failed|init failed|oninit .*failed/i, "init", "the EA failed to start (init failed)"],
  [/cannot load|failed to load/i, "load", "the EA or a file failed to load"],
  [/account .*disabled|invalid account|authorization failed/i, "auth", "account login problem"],
];

export interface DetectedError {
  key: string; // dedupe ke liye pehchaan, jaise "10040" ya "conn"
  meaning: string; // matlab (English, alert ke liye)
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
    if (RETCODE_EN[code]) {
      // "100xx" sirf tab maano jab line mein galti ka ishara ho, warna price/ticket bhi ho sakta hai
      const looksErr = /retcode|error|fail|reject|invalid|err\b|code/i.test(line);
      if (looksErr) return { key: code, meaning: RETCODE_EN[code] };
    }
  }
  // 2) Journal ka bracket wala reason
  if (/failed|error|rejected/i.test(line)) {
    for (const [re, key, m] of BRACKET) if (re.test(line)) return { key, meaning: m };
  }
  // 3) Baaki terminal/EA ki galtiyan
  for (const [re, key, m] of OTHER) if (re.test(line)) return { key, meaning: m };
  // 4) Aam "failed"/"error" line jo upar kisi mein nahi aayi
  if (/\b(failed|error)\b/i.test(line) && !/\berror\s*[:=]?\s*0\b|no error|errors?:\s*0/i.test(line)) {
    return { key: "other", meaning: "the log reports an error" };
  }
  return null;
}
