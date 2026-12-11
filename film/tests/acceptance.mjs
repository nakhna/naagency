// Acceptance tests for the scroll-controlled film (headless Chromium, real scrolling).
// Usage: node tests/acceptance.mjs http://127.0.0.1:8765/ out-dir
// Needs: npm i playwright-core @sparticuz/chromium   (run from a folder that has them)
import chromium from '@sparticuz/chromium';
import { chromium as pw } from 'playwright-core';
import fs from 'node:fs';

const URL_ = process.argv[2] || 'http://127.0.0.1:8765/';
const OUT = process.argv[3] || 'test-shots';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const ok = (name, pass, info = '') => { results.push({ name, pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? '  — ' + info : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(label, ctxOpts, touch) {
  const browser = await pw.launch({ executablePath: await chromium.executablePath(), args: [...chromium.args, '--autoplay-policy=user-gesture-required'], headless: true });
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  const st = () => page.evaluate(() => window.NAAFilm.state());
  const cdp = touch ? await ctx.newCDPSession(page) : null;

  // scroll by dy pixels: wheel on desktop, a real touch swipe gesture on mobile
  const scroll = async (dy, speed = 800) => {
    if (touch) { // real finger swipe: touchStart, moves, touchEnd (finger up = page scrolls down)
      const x = 200, y0 = dy > 0 ? 760 : 160, steps = speed > 3000 ? 4 : 12;
      const dist = Math.max(-600, Math.min(600, dy));
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
      for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 - dist * i / steps }] }); await sleep(16); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      if (Math.abs(dy) > 600) await scroll(dy - dist, speed);
    } else {
      const steps = Math.max(1, Math.round(Math.abs(dy) / 100));
      for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, Math.sign(dy) * 100); await sleep(Math.max(8, 100000 / speed / 10)); }
    }
  };
  const settle = async () => { await sleep(300); for (let i = 0; i < 40; i++) { const s = await st(); if (Math.abs(s.shown - Math.min(s.target, s.duration - 1 / 30)) < 0.04 && !s.seeking) return s; await sleep(100); } return st(); };

  const t0 = Date.now();
  await page.goto(URL_, { waitUntil: 'load' });
  await page.waitForSelector('#loader.done', { timeout: 60000 });
  const loadMs = Date.now() - t0;
  await page.mouse.move(200, 300);
  await sleep(900);
  let s = await st();
  const playBtn = await page.evaluate(() => !!document.querySelector('video[controls], button.play, button[aria-label*="play" i]'));
  await page.screenshot({ path: `${OUT}/${label}-1-open.png` });
  ok(`${label} T1 opens with no play button, film ready`, s.filmOK && !playBtn && s.paused, `loaded in ${loadMs} ms, cut=${s.cut}, src=${s.src.slice(0, 5)}`);

  // T2 slow scroll forward
  const times = [];
  for (let i = 0; i < 12; i++) { await scroll(160, 400); await sleep(180); times.push((await st()).shown); }
  s = await settle(); times.push(s.shown);
  const mono = times.every((v, i) => i === 0 || v >= times[i - 1] - 1e-3);
  await page.screenshot({ path: `${OUT}/${label}-2-forward.png` });
  ok(`${label} T2 slow scroll moves film forward`, mono && s.shown > 2, `t: 0 → ${s.shown.toFixed(2)} s, steps ${times.map((v) => v.toFixed(1)).join(' ')}`);

  // T3 stop: frame holds and matches scroll position
  const a = await st(); await sleep(1500); const b = await st();
  const shotA = await page.screenshot(); await sleep(800); const shotB = await page.screenshot();
  ok(`${label} T3 stop holds the exact frame`, a.shown === b.shown && b.paused && Buffer.compare(shotA, shotB) === 0 && Math.abs(b.shown - b.target) < 0.04,
    `t=${b.shown.toFixed(3)} s, target ${b.target.toFixed(3)} s, identical screenshots`);

  // T4 scroll up
  const up = [b.shown];
  for (let i = 0; i < 6; i++) { await scroll(-160, 400); await sleep(180); up.push((await st()).shown); }
  s = await settle(); up.push(s.shown);
  const monoDown = up.every((v, i) => i === 0 || v <= up[i - 1] + 1e-3);
  ok(`${label} T4 scroll up reverses film`, monoDown && s.shown < b.shown - 0.5, `t: ${b.shown.toFixed(2)} → ${s.shown.toFixed(2)} s`);

  // T5 fast scrolling, back and forth, plus jumps
  for (const d of [4000, -2500, 6000, -1500, 9000, -8000, 3000]) await scroll(d, 6000);
  s = await settle();
  const fastOK = Math.abs(s.shown - Math.min(s.target, s.duration - 1 / 30)) < 0.05 && !s.seeking;
  await page.screenshot({ path: `${OUT}/${label}-5-after-fast.png` });
  ok(`${label} T5 fast scroll stays stable and in sync`, fastOK, `after flicks: t=${s.shown.toFixed(2)} target ${s.target.toFixed(2)} scene ${s.scene}`);

  // Scene positions: each scene appears at its scroll position
  const scenePos = await page.evaluate(() => {
    const C = window.NAA, vh = innerHeight;
    return C.scenes.map((sc) => ({ n: sc.n, y: Math.round(sc.start * C.screensPerSecond * vh) }));
  });
  const sceneRes = [];
  for (const sp of scenePos) {
    await page.evaluate((y) => window.scrollTo(0, y + 5), sp.y); await sleep(200);
    const z = await settle(); sceneRes.push(sp.n + ':' + z.scene + '@' + z.shown.toFixed(2));
  }
  ok(`${label} scenes appear at their scroll positions`, sceneRes.every((r) => r.split(':')[0] === r.split(':')[1].slice(0, 2)), sceneRes.join('  '));

  // T7 reach the reveal and use the CTA
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await sleep(2500);
  s = await st();
  await page.screenshot({ path: `${OUT}/${label}-7-reveal.png` });
  await page.evaluate(() => { window.__opened = null; window.open = (u) => { window.__opened = u; return {}; }; });
  await page.click('#openConsult');
  await sleep(400);
  const dlgOpen = await page.evaluate(() => document.getElementById('consult').open);
  await page.click('#consultForm button[type=submit]');
  const errNote = await page.textContent('#cNote');
  await page.fill('#fName', 'Test Visitor'); await page.fill('#fPhone', '+91 90000 00000');
  await page.fill('#fBiz', 'Test Cafe'); await page.selectOption('#fNeed', 'AI voice assistant'); await page.fill('#fMsg', 'Voice ordering');
  await page.screenshot({ path: `${OUT}/${label}-7-form.png` });
  await page.click('#consultForm button[type=submit]');
  await sleep(300);
  const opened = await page.evaluate(() => window.__opened);
  const msg = opened ? decodeURIComponent(opened.split('text=')[1] || '') : '';
  await page.click('#closeConsult');
  ok(`${label} T7 reveal + consultation CTA`, s.scene === '06' && s.reveal > 0.95 && dlgOpen && /name/i.test(errNote) && /^https:\/\/wa\.me\/\d+\?text=/.test(opened || '') && msg.includes('Test Visitor') && msg.includes('AI voice assistant'),
    `scene ${s.scene}, reveal ${s.reveal.toFixed(2)}, dialog ${dlgOpen}, empty-form note "${errNote}", WhatsApp link ok=${!!opened}`);

  // Sound toggle
  await page.click('#sound'); await sleep(1500);
  const snd = await page.evaluate(() => ({ on: window.NAASound.isOn(), pressed: document.getElementById('sound').getAttribute('aria-pressed'), label: document.getElementById('soundLbl').textContent }));
  await page.click('#sound'); await sleep(300);
  const snd2 = await page.evaluate(() => window.NAASound.isOn());
  ok(`${label} sound on/off control`, snd.on && snd.pressed === 'true' && snd.label === 'SOUND ON' && !snd2, JSON.stringify(snd));

  // Back to top: film returns to its first frame
  await page.evaluate(() => window.scrollTo(0, 0)); s = await settle();
  ok(`${label} back to top returns to first frame`, s.shown < 0.05 && s.reveal < 0.01, `t=${s.shown.toFixed(3)}`);

  ok(`${label} no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}

// Fallback check: the film file fails to load
async function fallback() {
  const browser = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.route('**/assets/video/**', (r) => r.abort());
  await page.goto(URL_);
  await page.waitForSelector('#loader.done', { timeout: 30000 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await sleep(2500);
  const s = await page.evaluate(() => window.NAAFilm.state());
  const poster = await page.evaluate(() => getComputedStyle(document.getElementById('poster')).backgroundImage);
  await page.screenshot({ path: `${OUT}/fallback-reveal.png` });
  ok('Fallback when the film cannot load', !s.filmOK && s.scene === '06' && /poster/.test(poster), 'poster shown, reveal and CTA still work');
  await browser.close();
}

await run('desktop', { viewport: { width: 1440, height: 900 } }, false);
await run('android', {
  viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
}, true);
await fallback();
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
