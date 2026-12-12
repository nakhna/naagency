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
     * v65: jawab bante bante — pehla bolne layak tukda kahan khatam hota hai? (-1 = abhi nahi)
     * Pehla poora vakya (kam se kam 20 akshar); bahut lamba vakya ho to ~180 par comma/space se.
     * .set file (```) wale jawab ko tukdon mein nahi bolte (-1).
     */
    firstChunk(text) {
      const t = String(text || "");
      if (t.includes("```")) return -1;
      const re = /[।.!?\n](?=\s)/g;
      let m;
      while ((m = re.exec(t))) { if (m.index + 1 >= 20) return m.index + 1; }
      if (t.length > 200) {
        const cut = Math.max(t.lastIndexOf(",", 180), t.lastIndexOf(" ", 180));
        return cut >= 60 ? cut + 1 : -1;
      }
      return -1;
    },
    label(path) { return path === "live" ? "LIVE BAAT" : path === "basic" ? "SAADHI AWAAZ" : "BAND"; },
  };
  root.VoicePath = VP;
  if (typeof module !== "undefined" && module.exports) module.exports = VP;
})(typeof window !== "undefined" ? window : globalThis);
