/* Naina v66 — laptop ki apni ladki wali awaaz (Piper), browser ke andar, bina server.
 * Gemini sirf likhta hai; yeh file us likhe ko isi computer par awaaz banati hai.
 *  - Awaaz ke model (har bhasha ~60-75 MB) ek baar Hugging Face (rhasspy/piper-voices) se aate hain, phir browser cache mein.
 *  - Sirf ladki ki awaaz: har bhasha ke liye ek tay ladki wali awaaz (Google wale multi-speaker model mein "f" = female speaker).
 *  - Jis bhasha ki laptop par ladki ki awaaz nahi (pa, or, mr, bn) uske liye yeh file kuch nahi karti — app Gemini "Kore" se bolti hai.
 * window.Piper = { supported, voices, has, state, get, say, stop, haveList, prefetch }
 */
(function () {
  "use strict";
  const HF = "https://huggingface.co/rhasspy/piper-voices/resolve/main/";
  const CACHE = "naina-piper-1";
  // Har bhasha ki ladki wali awaaz (sirf yahi — koi mard ki awaaz is list mein nahi)
  const VOICES = {
    hi: { name: "Priyamvada", path: "hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium", mb: 63 },
    en: { name: "Amy", path: "en/en_US/amy/medium/en_US-amy-medium", mb: 63 },
    te: { name: "Padmavathi", path: "te/te_IN/padmavathi/medium/te_IN-padmavathi-medium", mb: 63 },
    ml: { name: "Meera", path: "ml/ml_IN/meera/medium/ml_IN-meera-medium", mb: 63 },
    gu: { name: "Google (ladki)", path: "gu/gu_IN/google/medium/gu_IN-google-medium", female: true, mb: 76 },
    kn: { name: "Google (ladki)", path: "kn/kn_IN/google/medium/kn_IN-google-medium", female: true, mb: 76 },
    ta: { name: "Google (ladki)", path: "ta/ta_IN/google/medium/ta_IN-google-medium", female: true, mb: 76 },
  };
  const SCRIPT = [ // likhe ki lipi se bhasha (Gemini kabhi bhasha ka code galat de)
    [/[஀-௿]/, "ta"], [/[ఀ-౿]/, "te"], [/[ഀ-ൿ]/, "ml"], [/[઀-૿]/, "gu"], [/[ಀ-೿]/, "kn"],
    [/[਀-੿]/, "pa"], [/[଀-୿]/, "or"], [/[ঀ-৿]/, "bn"],
  ];

  const P = {
    st: {}, // lang -> {s:"none"|"loading"|"ready"|"error", pct, cfg, key, sid, err}
    loading: {}, // lang -> Promise
    tts: null, ttsWait: new Map(), seq: 0,
    ph: null, phReady: null, phQ: Promise.resolve(),
    cur: null, // chal rahi awaaz {stop}
  };
  const supported = () => typeof WebAssembly === "object" && typeof Worker === "function" && "caches" in window && !/NainaAndroid/i.test(navigator.userAgent);

  function haveList() { try { return JSON.parse(localStorage.getItem("piperHave") || "[]").filter((l) => VOICES[l]); } catch { return []; } }
  function setHave(l, on) {
    const s = new Set(haveList()); if (on) s.add(l); else s.delete(l);
    try { localStorage.setItem("piperHave", JSON.stringify([...s])); } catch { /* */ }
  }
  function state(l) { return (P.st[l] && P.st[l].s) || (haveList().includes(l) ? "cached" : "none"); }
  function has(l) { const s = state(l); return s === "ready" || s === "cached"; }

  // ---------- Kaam karne wale (worker) ----------
  function ttsWorker() {
    if (P.tts) return P.tts;
    P.tts = new Worker("/piper/tts-worker.js");
    P.tts.onmessage = ({ data: m }) => {
      const k = m.t === "loaded" || (m.t === "err" && m.key) ? "L:" + m.key : "R:" + m.id;
      const w = P.ttsWait.get(k); if (!w) return;
      P.ttsWait.delete(k);
      if (m.t === "err") w.rej(new Error(m.error)); else w.res(m);
    };
    P.tts.onerror = (e) => { for (const w of P.ttsWait.values()) w.rej(new Error("tts worker: " + (e.message || "error"))); P.ttsWait.clear(); P.tts = null; };
    return P.tts;
  }
  function ttsCall(msg, key, transfer) {
    return new Promise((res, rej) => { P.ttsWait.set(key, { res, rej }); ttsWorker().postMessage(msg, transfer || []); });
  }
  function phonemizer() {
    if (P.phReady) return P.phReady;
    P.phReady = new Promise((res, rej) => {
      const w = new Worker("/piper/PhonemizeWebWorker.js", { type: "module" });
      const t = setTimeout(() => rej(new Error("phonemizer slow")), 60000);
      w.onerror = (e) => { clearTimeout(t); P.phReady = null; rej(new Error("phonemizer: " + (e.message || "error"))); };
      w.onmessage = () => { clearTimeout(t); w.onmessage = null; P.ph = w; res(w); };
      w.postMessage({ type: "constructor", data: { basePath: "/piper/" } });
      w.postMessage({ type: "loadModule", data: [] });
    });
    return P.phReady;
  }
  /** Ek waqt mein ek hi (worker ek hi jawab-pakad rakhta hai) */
  function phonemize(text, cfg) {
    const run = () => phonemizer().then((w) => new Promise((res, rej) => {
      const t = setTimeout(() => { w.onmessage = null; rej(new Error("phonemize timeout")); }, 8000);
      w.onmessage = ({ data }) => { clearTimeout(t); w.onmessage = null; res(data && data.phoneme_ids ? data.phoneme_ids : []); };
      w.postMessage({ type: "phonemize", data: [text, [cfg]] });
    }));
    const p = P.phQ.then(run, run);
    P.phQ = p.catch(() => {});
    return p;
  }

  // ---------- Download (ek baar) ----------
  async function fetchCached(url, onPct) {
    const c = await caches.open(CACHE);
    const hit = await c.match(url);
    if (hit) return hit.arrayBuffer();
    const r = await fetch(url, { mode: "cors" });
    if (!r.ok) throw new Error("download " + r.status);
    const total = Number(r.headers.get("content-length")) || 0;
    let buf;
    if (r.body && total && onPct) {
      const rd = r.body.getReader(); const parts = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onPct(Math.min(99, Math.round((got / total) * 100))); }
      const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
      buf = all.buffer;
    } else buf = await r.arrayBuffer();
    try { await c.put(url, new Response(buf.slice(0), { headers: { "content-type": url.endsWith(".json") ? "application/json" : "application/octet-stream" } })); } catch { /* jagah kam */ }
    return buf;
  }
  /** Bhasha ki awaaz taiyar karo (download + load). onPct(0..100) */
  function get(lang, onPct) {
    const v = VOICES[lang];
    if (!v || !supported()) return Promise.reject(new Error("no voice"));
    if (P.st[lang] && P.st[lang].s === "ready") return Promise.resolve(P.st[lang]);
    if (P.loading[lang]) return P.loading[lang];
    P.st[lang] = { s: "loading", pct: 0 };
    const pct = (n) => { P.st[lang].pct = n; if (onPct) onPct(n); };
    P.loading[lang] = (async () => {
      const cfgBuf = await fetchCached(HF + v.path + ".onnx.json");
      const cfg = JSON.parse(new TextDecoder().decode(cfgBuf));
      let sid = 0;
      const map = cfg.speaker_id_map || {};
      if (cfg.num_speakers > 1) {
        // Google wale model: naam "taf_..." = Tamil female. Sirf ladki — koi "f" speaker na mile to yeh awaaz nahi.
        const f = Object.keys(map).filter((k) => /^[a-z]{2}f_/.test(k)).sort();
        if (!f.length) throw new Error("no female speaker");
        sid = map[f[0]];
      }
      const model = await fetchCached(HF + v.path + ".onnx", pct);
      await phonemizer();
      const key = lang;
      await ttsCall({ t: "load", key, buf: model }, "L:" + key, [model]);
      P.st[lang] = { s: "ready", pct: 100, cfg, key, sid };
      setHave(lang, true);
      pct(100);
      return P.st[lang];
    })().catch((e) => { P.st[lang] = { s: "error", err: String(e && e.message || e) }; throw e; }).finally(() => { delete P.loading[lang]; });
    return P.loading[lang];
  }
  /** Pehli baar app khulte hi Hindi + English chupchaap taiyar (client ko kuch nahi karna) */
  function prefetch(langs) {
    if (!supported()) return;
    langs.reduce((p, l) => p.then(() => get(l).catch(() => {})), Promise.resolve());
  }

  // ---------- Likhe ko bolne layak banana ----------
  const SYM = { XAU: "Gold", XAG: "Silver", EUR: "Euro", USD: "Dollar", GBP: "Pound", JPY: "Yen", AUD: "Aussie", NZD: "Kiwi", CAD: "Canadian dollar", CHF: "Franc", BTC: "Bitcoin", ETH: "Ethereum" };
  const IDX = { US30: "Dow Jones", NAS100: "Nasdaq", USTEC: "Nasdaq", US500: "S and P", SPX500: "S and P", GER40: "DAX", UK100: "FTSE", JP225: "Nikkei" };
  function symbols(t) {
    t = t.replace(/\b(US30|NAS100|USTEC|US500|SPX500|GER40|UK100|JP225)(\.\w{1,4})?\b/gi, (m, a) => IDX[a.toUpperCase()] || m);
    return t.replace(/\b([A-Z]{3})([A-Z]{3})(\.?[a-z0-9]{0,4})?\b/g, (m, a, b) => {
      if (!SYM[a] || !SYM[b]) return m;
      if ((a === "XAU" || a === "XAG" || a === "BTC" || a === "ETH") && b === "USD") return SYM[a];
      return SYM[a] + " " + SYM[b];
    });
  }
  // Hinglish (roman) -> Devanagari: Hindi awaaz roman nahi padh paati. Jaane-pehchaane shabd shabdkosh se, baaki niyam se.
  const DICT = {
    hai: "है", hain: "हैं", ho: "हो", hoon: "हूँ", hun: "हूँ", hu: "हूँ", tha: "था", thi: "थी", the: "थे", main: "मैं", mai: "मैं", mein: "में", me: "में",
    aap: "आप", aapka: "आपका", aapki: "आपकी", aapke: "आपके", aapko: "आपको", mera: "मेरा", meri: "मेरी", mere: "मेरे", mujhe: "मुझे", hum: "हम",
    ka: "का", ki: "की", ke: "के", ko: "को", se: "से", par: "पर", pe: "पे", aur: "और", ya: "या", nahi: "नहीं", nahin: "नहीं", na: "ना", haan: "हाँ", han: "हाँ", ji: "जी",
    kya: "क्या", kyun: "क्यों", kyon: "क्यों", kab: "कब", kahan: "कहाँ", kaise: "कैसे", kaisi: "कैसी", kaun: "कौन", kitna: "कितना", kitni: "कितनी", kitne: "कितने",
    abhi: "अभी", aaj: "आज", kal: "कल", sab: "सब", sabhi: "सभी", kul: "कुल", koi: "कोई", kuch: "कुछ", kuchh: "कुछ", bhi: "भी", hi: "ही", to: "तो", toh: "तो",
    yeh: "यह", ye: "ये", woh: "वह", wo: "वो", is: "इस", us: "उस", inme: "इनमें", inmein: "इनमें", unme: "उनमें", isme: "इसमें", ismein: "इसमें", ek: "एक",
    teen: "तीन", char: "चार", paanch: "पाँच", wala: "वाला", wali: "वाली", wale: "वाले", khuli: "खुली", khule: "खुले", khula: "खुला", band: "बंद",
    hui: "हुई", hue: "हुए", hua: "हुआ", munafa: "मुनाफ़ा", munafe: "मुनाफ़े", nuksan: "नुकसान", nuksaan: "नुकसान", ghata: "घाटा", ghate: "घाटे",
    faida: "फ़ायदा", faide: "फ़ायदे", milakar: "मिलाकर", zyada: "ज़्यादा", jyada: "ज़्यादा", kam: "कम", sabse: "सबसे", chal: "चल", raha: "रहा", rahi: "रही",
    rahe: "रहे", sakti: "सकती", sakta: "सकता", sakte: "सकते", karo: "करो", kar: "कर", karna: "करना", karti: "करती", karta: "करता", karein: "करें", kare: "करे",
    bolo: "बोलो", bol: "बोल", theek: "ठीक", thik: "ठीक", achha: "अच्छा", accha: "अच्छा", acha: "अच्छा", bahut: "बहुत", thoda: "थोड़ा", thodi: "थोड़ी",
    dekh: "देख", dekho: "देखो", bataiye: "बताइए", batao: "बताओ", batati: "बताती", bataungi: "बताऊँगी", samay: "समय", din: "दिन", mahina: "महीना", mahine: "महीने",
    hafta: "हफ़्ता", hafte: "हफ़्ते", ghante: "घंटे", ghanta: "घंटा", minute: "मिनट", second: "सेकंड", namaste: "नमस्ते", shukriya: "शुक्रिया",
    dhanyavad: "धन्यवाद", pratishat: "प्रतिशत", dekhti: "देखती", dekhta: "देखता", chhota: "छोटा", chhoti: "छोटी", bada: "बड़ा", badi: "बड़ी", lekin: "लेकिन", magar: "मगर", kyunki: "क्योंकि", agar: "अगर", phir: "फिर", fir: "फिर", ab: "अब", jab: "जब", tab: "तब", jo: "जो",
    apna: "अपना", apni: "अपनी", apne: "अपने", liye: "लिए", lie: "लिए", saath: "साथ", sath: "साथ", baad: "बाद", pehle: "पहले", pahle: "पहले",
    upar: "ऊपर", neeche: "नीचे", andar: "अंदर", bahar: "बाहर", paisa: "पैसा", paise: "पैसे", rupaye: "रुपये", rupay: "रुपये", sona: "सोना", chandi: "चाँदी",
    khata: "खाता", khate: "खाते", bhav: "भाव", daam: "दाम", naina: "नैना", inka: "इनका", unka: "उनका", iska: "इसका", uska: "उसका", hoga: "होगा", hogi: "होगी",
    gaya: "गया", gayi: "गई", gaye: "गए", diya: "दिया", liya: "लिया", lagbhag: "लगभग", sirf: "सिर्फ़", bilkul: "बिल्कुल", zaroor: "ज़रूर", jaise: "जैसे",
    // trading ke angrezi shabd (Hindi awaaz mein Hindi uchcharan se)
    account: "अकाउंट", accounts: "अकाउंट्स", balance: "बैलेंस", equity: "इक्विटी", margin: "मार्जिन", level: "लेवल", profit: "प्रॉफ़िट", loss: "लॉस",
    floating: "फ़्लोटिंग", trade: "ट्रेड", trades: "ट्रेड्स", lot: "लॉट", lots: "लॉट", buy: "बाय", sell: "सेल", pending: "पेंडिंग", order: "ऑर्डर",
    orders: "ऑर्डर्स", magic: "मैजिक", ea: "ई ए", eas: "ई ए", bot: "बॉट", alert: "अलर्ट", alerts: "अलर्ट्स", minus: "माइनस", plus: "प्लस", total: "टोटल",
    pair: "पेयर", pairs: "पेयर्स", gold: "गोल्ड", silver: "सिल्वर", euro: "यूरो", dollar: "डॉलर", pound: "पाउंड", yen: "येन", bitcoin: "बिटकॉइन",
    report: "रिपोर्ट", status: "स्टेटस", online: "ऑनलाइन", offline: "ऑफ़लाइन", connected: "कनेक्टेड", mt5: "एम टी फ़ाइव", settings: "सेटिंग्स",
    setting: "सेटिंग", download: "डाउनलोड", voice: "वॉइस", hindi: "हिंदी", english: "इंग्लिश", percent: "प्रतिशत", ok: "ओके", okay: "ओके",
    open: "ओपन", close: "क्लोज़", closed: "क्लोज़्ड", drawdown: "ड्रॉडाउन", risk: "रिस्क", server: "सर्वर", computer: "कंप्यूटर", laptop: "लैपटॉप",
    phone: "फ़ोन", app: "ऐप", update: "अपडेट", stop: "स्टॉप",
  };
  const CONS = [["chh", "छ"], ["kh", "ख"], ["gh", "घ"], ["ch", "च"], ["jh", "झ"], ["th", "थ"], ["dh", "ध"], ["ph", "फ"], ["bh", "भ"], ["sh", "श"],
    ["k", "क"], ["g", "ग"], ["c", "क"], ["j", "ज"], ["t", "त"], ["d", "द"], ["n", "न"], ["p", "प"], ["b", "ब"], ["m", "म"], ["y", "य"], ["r", "र"],
    ["l", "ल"], ["v", "व"], ["w", "व"], ["s", "स"], ["h", "ह"], ["f", "फ़"], ["z", "ज़"], ["q", "क"], ["x", "क्स"]];
  const VOW = [["aa", "आ", "ा"], ["ai", "ऐ", "ै"], ["au", "औ", "ौ"], ["ee", "ई", "ी"], ["ii", "ई", "ी"], ["oo", "ऊ", "ू"], ["uu", "ऊ", "ू"],
    ["a", "अ", ""], ["i", "इ", "ि"], ["u", "उ", "ु"], ["e", "ए", "े"], ["o", "ओ", "ो"]];
  function ruleDeva(w) {
    const units = []; // {c: deva consonant} | {v: [indep, matra], raw}
    for (let i = 0; i < w.length;) {
      const v = VOW.find(([r]) => w.startsWith(r, i));
      if (v) { units.push({ v, raw: v[0] }); i += v[0].length; continue; }
      const c = CONS.find(([r]) => w.startsWith(r, i));
      if (c) { units.push({ c: c[1], raw: c[0] }); i += c[0].length; continue; }
      i++;
    }
    let out = "";
    units.forEach((u, i) => {
      const prev = units[i - 1], next = units[i + 1];
      if (u.c) {
        // n/m vowel ke baad aur consonant se pehle = anusvaar (band -> बंद)
        if ((u.raw === "n" || u.raw === "m") && prev && prev.v && next && next.c) { out += "ं"; return; }
        out += u.c;
        if (next && next.c) out += "्";
        return;
      }
      const last = i === units.length - 1;
      if (prev && prev.c) {
        let m = u.v[2];
        if (last && u.raw === "a") m = "ा"; // Hinglish mein aakhri "a" = aa (kitna = कितना)
        if (last && u.raw === "i") m = "ी";
        out += m;
      } else out += u.v[1];
    });
    return out;
  }
  const HINDI_LIKE = /(aa|ee|oo|kh|gh|chh|jh|bh|dh|ph)/;
  function hinglishToDeva(t) {
    return t.replace(/[A-Za-z][A-Za-z']*/g, (w) => {
      const k = w.toLowerCase().replace(/'/g, "");
      if (DICT[k]) return DICT[k];
      if (/^[A-Z0-9]{2,}$/.test(w)) return w; // naam/code (EA ka naam) — angrezi uchcharan hi theek
      if (HINDI_LIKE.test(k)) return ruleDeva(k);
      return w; // angrezi shabd: Hindi awaaz angrezi uchcharan se padh leti hai
    });
  }
  function normalize(text, lang) {
    let t = String(text || "").replace(/https?:\/\/\S+/g, " ").replace(/[*#_`|>~]/g, " ");
    t = symbols(t);
    t = t.replace(/([-−+]?)\$\s?(\d[\d,.]*)/g, "$1$2 dollar").replace(/([-−+]?)₹\s?(\d[\d,.]*)/g, lang === "en" ? "$1$2 rupees" : "$1$2 rupaye");
    t = t.replace(/(^|[\s(:,])[-−](?=\d)/g, "$1minus ").replace(/(^|[\s(:,])\+(?=\d)/g, "$1plus ");
    t = t.replace(/(\d),(?=\d{2,3}\b)/g, "$1"); // 1,234 -> 1234
    t = t.replace(/(\d)\s?%/g, lang === "hi" ? "$1 pratishat" : "$1 percent");
    if (lang === "hi") t = hinglishToDeva(t);
    return t.replace(/\s+/g, " ").trim();
  }
  function sentences(t) {
    const out = [];
    for (let s of t.split(/(?<=[।.!?\n])\s+/)) {
      s = s.trim(); if (!s) continue;
      while (s.length > 220) { let c = Math.max(s.lastIndexOf(",", 220), s.lastIndexOf(" ", 220)); if (c < 60) c = 220; out.push(s.slice(0, c + 1).trim()); s = s.slice(c + 1).trim(); }
      if (s) out.push(s);
    }
    // pehla tukda chhota = pehli awaaz jaldi (laptop par 1 sec awaaz banne mein ~0.25 sec lagte hain; lamba pehla vakya = der)
    if (out.length && out[0].length > 60) {
      const f = out[0];
      let c = f.indexOf(",", 15);
      if (c < 0 || c > 55) { c = -1; const sp = f.indexOf(" ", 30); if (sp > 0 && sp < 50 && f.length - sp > 15) c = sp; }
      if (c > 0) out.splice(0, 1, f.slice(0, c + 1).trim(), f.slice(c + 1).trim());
    }
    return out;
  }
  function voiceLang(text, lang) {
    for (const [re, l] of SCRIPT) if (re.test(text)) return l;
    if (/[ऀ-ॿ]/.test(text)) return "hi";
    return lang;
  }

  /**
   * Bolo. opt: {ctx (AudioContext), rate (0.6..1.4, 0.85 = aam), onStart(msTillAudio), onBuf(buf, at)}
   * Lautata hai Promise (bolna khatam) — awaaz taiyar na ho to turant reject("not_ready").
   */
  function say(text, lang, opt) {
    opt = opt || {};
    const l = voiceLang(text, lang);
    const v = P.st[l];
    if (!v || v.s !== "ready") return Promise.reject(Object.assign(new Error("not_ready"), { lang: l }));
    const ctx = opt.ctx;
    if (!ctx) return Promise.reject(new Error("no audio"));
    stop();
    const parts = sentences(normalize(text, l));
    if (!parts.length) return Promise.resolve(true);
    const inf = v.cfg.inference || {};
    const speed = Math.max(0.6, Math.min(1.6, (Number(opt.rate) || 0.85) / 0.85));
    const scales = [inf.noise_scale ?? 0.667, (inf.length_scale ?? 1) / speed, inf.noise_w ?? 0.8];
    const sr = (v.cfg.audio && v.cfg.audio.sample_rate) || 22050;
    let stopped = false, next = 0, started = false;
    const sources = new Set();
    const t0 = performance.now();
    const me = { stop() { stopped = true; sources.forEach((s) => { try { s.stop(); } catch { /* */ } }); sources.clear(); } };
    P.cur = me;
    return (async () => {
      let lastEnd = Promise.resolve();
      for (const part of parts) {
        if (stopped) break;
        const ids = await phonemize(part, v.cfg);
        if (stopped) break;
        if (!ids || ids.length < 2) continue;
        const id = ++P.seq;
        const r = await ttsCall({ t: "run", id, key: v.key, ids, sid: v.sid, scales }, "R:" + id);
        if (stopped) break;
        const pcm = r.pcm;
        const buf = ctx.createBuffer(1, pcm.length, sr);
        buf.copyToChannel(pcm, 0);
        const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
        const at = Math.max(ctx.currentTime + 0.03, next); next = at + buf.duration;
        if (opt.onBuf) try { opt.onBuf(buf, at); } catch { /* */ }
        if (!started) { started = true; if (opt.onStart) try { opt.onStart(Math.round(performance.now() - t0 + (at - ctx.currentTime) * 1000)); } catch { /* */ } }
        sources.add(src);
        lastEnd = new Promise((res) => { src.onended = () => { sources.delete(src); res(); }; });
        src.start(at);
      }
      await lastEnd;
      while (sources.size && !stopped) await new Promise((r) => setTimeout(r, 50));
      if (P.cur === me) P.cur = null;
      return !stopped;
    })();
  }
  function stop() { if (P.cur) { P.cur.stop(); P.cur = null; } }

  window.Piper = { supported, voices: VOICES, has, state, get, say, stop, haveList, prefetch, voiceLang, _normalize: normalize, _deva: hinglishToDeva, _sentences: sentences };
})();
