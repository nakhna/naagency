// Nakli news file: NFP 60 baar, CPI 60 baar
let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rows = []; const t0 = Math.floor(Date.now() / 1000) - 9 * 365 * 86400;
for (let i = 0; i < 60; i++) for (const [e, f] of [["Nonfarm Payrolls", 180000], ["CPI m/m", 0.3]]) {
  const a = f * (0.7 + rnd() * 0.6); const big = 150 + Math.round(rnd() * 400); const dn = a > f ? (rnd() < 0.75) : (rnd() < 0.3);
  const u = dn ? Math.round(big * 0.3) : big, d = dn ? big : Math.round(big * 0.3);
  rows.push({ e, c: "USD", t: t0 + i * 30 * 86400, a, f, p: f, m: { XAUUSD: [1, u / 3 | 0, d / 3 | 0, u / 2 | 0, d / 2 | 0, u, d, u, d, dn ? -d : u] } });
}
console.log(JSON.stringify({ v: 1, made: Math.floor(Date.now() / 1000), syms: ["XAUUSD"], rows }));
