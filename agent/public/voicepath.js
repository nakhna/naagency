// v61: Awaaz ka EK raasta — kaunsa raasta chalega, ye faisla sirf yahin hota hai.
// "live"  = seedhi baat (Gemini Live): sunna, sochna, bolna sab ek hi judaav mein
// "basic" = saadha raasta: awaaz -> likha -> jawab -> phone/laptop ki apni awaaz (Gemini band ho, had khatam ho, ya Live na chale)
// "off"   = awaaz band (feature band ya likh kar baat wala mode)
// Ek baat (convo) jis raaste shuru hui, khatam hone tak usi par rehti hai — beech mein raasta badal kar do awaazein nahi.
(function (root) {
  "use strict";
  const VP = {
    convoPath: null, // chalti baat ka raasta
    convoUntil: 0,   // baat chup ho jaaye to 60 sec baad raasta khula
    recent: [],      // haal mein boli gayi baatein: { key, at } — wahi baat dobara na bole
    DEDUPE_MS: 8000,

    /** Kaunsa raasta? c = { voiceFeat, autovoice, gemini, voiceMode, now, liveFailUntil, gemFailUntil, isAndroid, androidLive, unlocked, audioCtx } */
    choose(c) {
      if (!c.voiceFeat || !c.voiceMode) return "off";
      if (VP.convoPath && c.now < VP.convoUntil) { // baat chal rahi hai — wahi raasta
        if (VP.convoPath === "live" && c.now < (c.liveFailUntil || 0)) return VP.fallback(c.now);
        return VP.convoPath;
      }
      VP.convoPath = null;
      if (c.autovoice || !c.gemini) return "basic";
      if (c.now < (c.liveFailUntil || 0) || c.now < (c.gemFailUntil || 0)) return "basic";
      if (c.isAndroid) return c.androidLive ? "live" : "basic";
      return c.unlocked && c.audioCtx ? "live" : "basic";
    },
    /** Baat shuru — raasta pakka */
    begin(path, now) { VP.convoPath = path === "live" || path === "basic" ? path : null; VP.convoUntil = (now || Date.now()) + 60000; return VP.convoPath; },
    /** Baat chal rahi hai (har kuch second) — raasta pakka rahe */
    touch(now) { if (VP.convoPath) VP.convoUntil = (now || Date.now()) + 60000; },
    /** Live beech mein toota: baaki baat saadhe raaste par (dono saath nahi) */
    fallback(now) { VP.convoPath = "basic"; VP.convoUntil = (now || Date.now()) + 60000; return "basic"; },
    /** Baat khatam — agli baat phir se faisla */
    end() { VP.convoPath = null; VP.convoUntil = 0; },

    /** Ye baat abhi bolni chahiye? kind = "reply" (jawab) | "alert" | "other"; liveSpeaking = seedhi baat abhi chal rahi */
    shouldSpeak(text, kind, now, liveConvo) {
      const key = String(text || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 300);
      if (!key) return false;
      // Seedhi baat chal rahi ho to jawab wahi bolti hai — server ka likha jawab dobara nahi bolna
      if (kind === "reply" && liveConvo) return false;
      VP.recent = VP.recent.filter((r) => now - r.at < VP.DEDUPE_MS);
      if (VP.recent.some((r) => r.key === key)) return false; // abhi-abhi yahi bola — dohri awaaz nahi
      VP.recent.push({ key, at: now });
      return true;
    },
    /**
     * v67: jawab bante bante — agla bolne layak tukda kahan khatam hota hai? from = jitna bol chuke (akshar). -1 = abhi nahi.
     * Vakya poora hone ka intezaar nahi: pehla tukda poore vakya (20+ akshar) par, warna comma par (15+), warna ~5 shabd (30+ akshar)
     * aate hi aakhri poore shabd tak. Baad ke tukde vakya / comma (40+) par, ya bina viram 90+ akshar par shabd tak — tab tak pichhla
     * tukda bol hi raha hota hai. Misal: "Aaj aapka munafa 200 dollar raha aur" aate hi "Aaj aapka munafa 200 dollar raha" bolna shuru.
     * Bindu/comma ke baad khali jagah zaroori (1.5 ya 1,234 beech se nahi kat-te). .set file (```) wale jawab ko tukdon mein nahi bolte.
     */
    nextChunk(text, from) {
      const t = String(text || "");
      const f = Math.max(0, Number(from) || 0);
      if (t.includes("```")) return -1;
      const rest = t.slice(f);
      const first = f === 0;
      const re = /[।.!?\n](?=\s)/g;
      let m;
      while ((m = re.exec(rest))) { if (m.index + 1 >= 20) return f + m.index + 1; }
      const rc = /[,;:–—](?=\s)/g;
      while ((m = rc.exec(rest))) { if (m.index + 1 >= (first ? 15 : 40)) return f + m.index + 1; }
      const lim = first ? 30 : 90;
      if (rest.length > lim) {
        const cut = rest.lastIndexOf(" ");
        if (cut >= lim - 6) return f + cut;
      }
      return -1;
    },
    /** v65 naam (pehla tukda) — ab nextChunk(text, 0) */
    firstChunk(text) { return VP.nextChunk(text, 0); },
    label(path) { return path === "live" ? "LIVE BAAT" : path === "basic" ? "SAADHI AWAAZ" : "BAND"; },
  };
  root.VoicePath = VP;
  if (typeof module !== "undefined" && module.exports) module.exports = VP;
})(typeof window !== "undefined" ? window : globalThis);
