// v63: Live awaaz ke data-tools — app jo tool Gemini ko deta hai, server use jaanta ho aur app use server tak bheje.
// (Galti jo isse pakdi jaati hai: tool Live ko diya, par bhejne ki suchi mein naam nahi — Naina tool bulaye aur jawab kabhi na aaye.)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(here, "../../public/app.js"), "utf8");
const srv = readFileSync(join(here, "../../src/server.ts"), "utf8");

const a = app.indexOf("const DATA_TOOLS = ["), b = app.indexOf("const DATA_WAIT", a);
ok(a > 0 && b > a, "app.js mein DATA_TOOLS mila");
const names = [...app.slice(a, b).matchAll(/name: "([a-z_]+)"/g)].map((m) => m[1]);
ok(names.length >= 10, `Live data-tools gine (${names.length})`);

const s = srv.indexOf('case "data_query"'), e = srv.indexOf('case "news_search"', s);
ok(s > 0 && e > s, "server mein data_query mila");
const blk = srv.slice(s, e);
for (const n of names) ok(blk.includes(`"${n}"`), `server jaanta hai: ${n}`);

// App tool-call ko DATA_TOOLS ki suchi se bhejta hai (haath ki alag suchi nahi)
ok(/DATA_TOOLS\.some\(\(d\) => d\.name === fc\.name\)\)\s*\{\s*dataQueryReq\(/.test(app), "app har DATA_TOOLS tool ko server tak bhejta hai");
ok(names.includes("din_saar"), "Live ke paas din_saar (purane din ka hisaab)");
ok(/name: "din_saar"/.test(srv) && /this\.dinSaar\(a\)/.test(srv) && /this\.dinSaar\(args\)/.test(srv), "likhit aur Live dono ek hi dinSaar se");

if (fails) { console.log(`\n${fails} FAIL`); process.exit(1); }
