// v68: laptop ka Ollama (n_laptop) pehle se chalu — user ka faisla. Auto voice (n_autovoice) pehle jaisa band.
// (registry.ts cloudflare:workers maangta hai, isliye yahan source padh kar; asli chalna e2e 18 section 6 mein)
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const reg = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../src/registry.ts"), "utf8");
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const m = reg.match(/export const DEFAULT_OFF = new Set<string>\(\[([^\]]*)\]\)/);
ok(!!m && !/n_laptop/.test(m[1]), "n_laptop DEFAULT_OFF mein nahi (pehle se chalu)");
ok(!!m && /"n_autovoice"/.test(m[1]), "n_autovoice pehle jaisa band");
ok(/DEFAULT_OFF\.has\(k\) \? !!\(f && f\[k\] === true\) : !\(f && f\[k\] === false\)/.test(reg), "admin tick hataye (false) to band — niyam wahi");
console.log(fails ? `${fails} FAIL` : "SAB PASS");
process.exit(fails ? 1 : 0);
