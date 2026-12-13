// v74: Playwright — asli Chromium mein admin panel: client ki apni Groq chaabi ("Naya client" aur client ke page par).
// Jaanch: naye client mein chaabi / purane client mein daalo / bina chhede save = jaisi thi / "hatao" tick / poori chaabi page par kabhi nahi
import { chromium } from "playwright";
const PORT = process.env.NAINA_PORT || "8799"; const B = "http://127.0.0.1:" + PORT;
const post = async (p, b, t) => (await fetch(B + p, { method: "POST", headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const KA = "gsk_ui_raju_" + "q".repeat(30) + "UI11", KB = "gsk_ui_sonu_" + "r".repeat(30) + "UI22";

// admin: sune.mjs ne pehle bana diya ho to wahi, warna naya
let a = await post("/api/admin", { op: "login", email: "b73@test.com", password: "password123" });
if (!a.ok) a = await post("/api/admin", { op: "setup", hub: "TESTHUB_ADMINUI74", email: "b73@test.com", password: "password123" });
ok(a.ok && a.token, "admin ka login mila");
const list = async () => (await post("/api/admin", { op: "list" }, a.token)).clients || [];

const browser = await chromium.launch();
const page = await browser.newPage();
await page.addInitScript((t) => localStorage.setItem("naAdminTok", t), a.token);
await page.goto(B + "/admin/"); await page.waitForSelector("#vMain:not([hidden])", { timeout: 15000 });
// Save dabao aur naya "Save ho gaya" aane tak ruko (pichhla sandesh mita kar, warna turant aage badh jaata)
const save = async () => { await page.evaluate(() => { document.getElementById("cdMsg").textContent = ""; }); await page.click("#cdSave"); await page.waitForFunction(() => /Save ho gaya/.test(document.getElementById("cdMsg").textContent), null, { timeout: 10000 }); };
const noFull = async (k) => !(await page.content()).includes(k) && !(await page.evaluate((key) => [...document.querySelectorAll("input")].some((i) => i.value === key), k));

// 1. Naya client: Groq box Gemini wale ke neeche
ok(await page.isVisible("#ncQkey") && (await page.getAttribute("#ncQkey", "type")) === "password", "Naya client mein Groq API key ka box hai (chhupa hua, password jaisa)");
await page.fill("#ncName", "UI Raju"); await page.fill("#ncEmail", "uiraju74@test.com"); await page.fill("#ncQkey", KA);
await page.click("#ncGo"); await page.waitForFunction(() => /ban gaya/.test(document.getElementById("ncMsg").textContent), null, { timeout: 10000 });
let raju = (await list()).find((c) => c.email === "uiraju74@test.com");
ok(raju && raju.qset && raju.qtail === "UI11", "page se bana client apni Groq chaabi ke saath (…UI11)");
ok((await page.inputValue("#ncQkey")) === "" && (await noFull(KA)), "banne ke baad box khaali, poori chaabi page par kahin nahi");

// 2. client ka page: chaabi lagi hai (sirf aakhri 4), box khaali
await page.click(`li[data-id="${raju.id}"]`); await page.waitForSelector("#vClient:not([hidden])");
ok(/…UI11/.test(await page.textContent("#cdQinfo")) && (await page.inputValue("#cdQkey")) === "" && await page.isVisible("#cdQdelRow"), "client ke page par: 'chaabi lagi hai (…UI11)', box khaali, 'hatao' ka tick dikhta hai");
await page.fill("#cdName", "UI Raju Bhai"); await save();
raju = (await list()).find((c) => c.id === raju.id);
ok(raju.name === "UI Raju Bhai" && raju.qtail === "UI11", "sirf naam badal ke Save = Groq chaabi jaisi thi waisi");

// 3. purana client (bina chaabi) mein chaabi daalo
const sonuApi = await post("/api/admin", { op: "create", name: "UI Sonu", email: "uisonu74@test.com" }, a.token);
await page.reload(); await page.waitForSelector("#vMain:not([hidden])");
await page.click(`li[data-id="${sonuApi.client.id}"]`); await page.waitForSelector("#vClient:not([hidden])");
ok(/nahi/.test(await page.textContent("#cdQinfo")) && !(await page.isVisible("#cdQdelRow")), "bina chaabi wale client par: 'apni chaabi nahi', hatao ka tick nahi");
await page.fill("#cdQkey", KB); await save();
let sonu = (await list()).find((c) => c.id === sonuApi.client.id);
ok(sonu.qset && sonu.qtail === "UI22" && /…UI22/.test(await page.textContent("#cdQinfo")) && (await page.inputValue("#cdQkey")) === "" && (await noFull(KB)), "purane client mein chaabi daali (…UI22), save ke baad box khaali, poori chaabi page par nahi");

// 4. hatao
await page.check("#cdQdel"); await save();
sonu = (await list()).find((c) => c.id === sonuApi.client.id);
ok(!sonu.qset && /nahi/.test(await page.textContent("#cdQinfo")), "'hatao' tick + Save = client ki apni chaabi hati");

await browser.close(); process.exit(process.exitCode || 0);
